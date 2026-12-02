"""citizen / serializers implementation."""
import json
import logging
from concurrent.futures import ThreadPoolExecutor, wait
from pathlib import PurePath
from threading import local
from uuid import NAMESPACE_URL, uuid5

from django.conf import settings
from django.core.files.storage import storages
from django.db import DatabaseError, IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers
from api.shared.title_case_serializers import TitleCaseModelSerializer
from api.models import BurialApplication, FamilyCompositionMember, BurialDocument
from api.shared.serializers import FamilyCompositionMemberSerializer


logger = logging.getLogger(__name__)
cloud_uploads = ThreadPoolExecutor(max_workers=3, thread_name_prefix='burial-document')
cloud_storage = local()

APPLICATION_DOCUMENT_TYPES = {
    'funeral_contract': BurialDocument.DocumentType.FUNERAL_CONTRACT,
    'death_certificate': BurialDocument.DocumentType.DEATH_CERTIFICATE,
    'deceased_valid_id': BurialDocument.DocumentType.DECEASED_VALID_ID,
    'indigency': BurialDocument.DocumentType.INDIGENCY,
    'list_permit': BurialDocument.DocumentType.LIST_PERMIT,
    'valid_id': BurialDocument.DocumentType.VALID_ID,
}


def save_application_documents(uploads, field):
    storage_config = settings.STORAGES['default']
    if storage_config['BACKEND'] != 'storages.backends.s3.S3Storage':
        for document, upload in uploads:
            document.document_file = field.storage.save(document.document_file.name, upload, max_length=field.max_length)
        return

    def save(document, upload):
        if getattr(cloud_storage, 'config', None) is not storage_config:
            cloud_storage.backend = storages.create_storage(storage_config)
            cloud_storage.config = storage_config
        document.document_file = cloud_storage.backend.save(document.document_file.name, upload, max_length=field.max_length)

    futures = [cloud_uploads.submit(save, document, upload) for document, upload in uploads]
    # Wait for the whole batch before cleanup can run.
    wait(futures)
    for future in futures:
        future.result()


def application_submission_key(user, key):
    return uuid5(NAMESPACE_URL, f'gravetrak:application-submission:{user.pk}:{key}')


class BurialApplicationCreateSerializer(TitleCaseModelSerializer):
    submission_key = serializers.UUIDField(write_only=True, required=False)
    family_members = serializers.CharField(write_only=True, required=False, default='[]')

    class Meta:
        model = BurialApplication
        fields = [
            'application_id',
            'submission_key',
            'deceased_name',
            'deceased_date_of_birth',
            'place_of_birth',
            'deceased_date_of_death',
            'deceased_age',
            'deceased_gender',
            'applicant_name',
            'applicant_relationship',
            'applicant_contact_email',
            'applicant_contact_phone',
            'applicant_address',
            'client_age',
            'client_gender',
            'client_civil_status',
            'client_educational_attainment',
            'client_occupation',
            'client_income',
            'client_address',
            'funeral_home',
            'family_members',
        ]

        read_only_fields = ('application_id',)
        extra_kwargs = {
            'deceased_date_of_birth': {'required': True, 'allow_null': False},
            'place_of_birth': {'required': True, 'allow_null': False, 'allow_blank': False},
            'deceased_gender': {'required': True, 'allow_null': False},
            'funeral_home': {'required': True, 'allow_null': False, 'allow_blank': False},
            'client_age': {'required': True, 'allow_null': False},
            'client_gender': {'required': True, 'allow_null': False},
            'client_civil_status': {'required': True, 'allow_blank': False},
            'client_educational_attainment': {'required': True, 'allow_blank': False},
            'client_occupation': {'required': True, 'allow_blank': False},
            'client_income': {'required': True, 'allow_blank': False},
            'client_address': {'required': True, 'allow_blank': False},
        }

    def validate_client_age(self, value):
        if value > 130:
            raise serializers.ValidationError('Age must be between 0 and 130.')
        return value

    def validate(self, data):
        raw_family_members = data.get('family_members', '[]')
        try:
            family_members = json.loads(raw_family_members) if isinstance(raw_family_members, str) else raw_family_members
        except (TypeError, ValueError) as exc:
            raise serializers.ValidationError({'family_members': 'Family composition must be valid JSON.'}) from exc
        if not isinstance(family_members, list):
            raise serializers.ValidationError({'family_members': 'Family composition must be a list.'})
        member_serializer = FamilyCompositionMemberSerializer(data=family_members, many=True)
        member_serializer.is_valid(raise_exception=True)
        data['family_members'] = member_serializer.validated_data

        request = self.context.get('request')
        if data.get('submission_key') and not request.user.is_authenticated:
            raise serializers.ValidationError({'submission_key': 'Sign in before submitting with a retry key.'})
        missing = [field for field in APPLICATION_DOCUMENT_TYPES if field not in request.FILES]
        if missing:
            raise serializers.ValidationError({'documents': f'Missing required documents: {", ".join(missing)}'})

        if data.get('deceased_date_of_death') and data['deceased_date_of_death'] > timezone.now().date():
            raise serializers.ValidationError({'deceased_date_of_death': 'Date of death cannot be in the future.'})

        if data.get('deceased_date_of_birth') and data['deceased_date_of_birth'] > timezone.now().date():
            raise serializers.ValidationError({'deceased_date_of_birth': 'Date of birth cannot be in the future.'})

        if data.get('deceased_date_of_birth') and data.get('deceased_date_of_death') and data['deceased_date_of_birth'] > data['deceased_date_of_death']:
            raise serializers.ValidationError({'deceased_date_of_birth': 'Date of birth cannot be after the date of death.'})

        if data.get('funeral_home', '').strip().lower() == 'others':
            raise serializers.ValidationError({'funeral_home': 'Enter the actual funeral home name.'})

        return data

    def create(self, validated_data):
        request = self.context.get('request')
        family_members = validated_data.pop('family_members', [])
        if request and request.user.is_authenticated:
            validated_data['submitted_by'] = request.user

        client_key = validated_data.pop('submission_key', None)
        if client_key:
            key = application_submission_key(request.user, client_key)
            duplicate = BurialApplication.objects.filter(submitted_by=request.user, submission_key=key).first()
            if duplicate:
                return duplicate
            validated_data['submission_key'] = key

        from api.shared.workflow import NotificationEngine

        application = BurialApplication(**validated_data)
        document_field = BurialDocument._meta.get_field('document_file')
        uploads = []
        for field_name, document_type in APPLICATION_DOCUMENT_TYPES.items():
            upload = request.FILES[field_name]
            document = BurialDocument(
                application=application, document_type=document_type,
                file_name=upload.name, file_size=upload.size, mime_type=upload.content_type or '',
                uploaded_by=validated_data.get('submitted_by'),
            )
            # A unique key lets rollback clean up completed or ambiguous uploads.
            filename = document.file_version.hex + PurePath(upload.name).suffix
            document.document_file = document_field.generate_filename(document, filename)
            uploads.append((document, upload))

        try:
            save_application_documents(uploads, document_field)
            with transaction.atomic():
                application.save()
                FamilyCompositionMember.objects.bulk_create([
                    FamilyCompositionMember(application=application, **member) for member in family_members
                ])
                BurialDocument.objects.bulk_create([document for document, _ in uploads])
                NotificationEngine.send_status_notification(application, application.status)
        except Exception as failure:
            if application.pk is not None and isinstance(failure, DatabaseError):
                # A lost commit acknowledgement can leave the application
                # saved. Keep its files until we know whether it committed.
                try:
                    saved = BurialApplication.objects.filter(
                        pk=application.pk, application_id=application.application_id,
                    ).first()
                except DatabaseError:
                    logger.warning('Submission outcome could not be verified. Staged files were retained.')
                    raise failure
                if saved:
                    return saved
            for document, _ in uploads:
                try:
                    document_field.storage.delete(document.document_file.name)
                except Exception:
                    logger.warning('Could not clean up a staged burial document after submission failed.')
            if client_key and isinstance(failure, IntegrityError):
                duplicate = BurialApplication.objects.filter(
                    submitted_by=request.user, submission_key=application.submission_key,
                ).first()
                if duplicate:
                    return duplicate
            raise

        return application


class BurialApplicationResubmitSerializer(serializers.Serializer):
    new_documents = serializers.ListField(child=serializers.FileField(), required=True)
    notes = serializers.CharField(required=False, allow_blank=True)
