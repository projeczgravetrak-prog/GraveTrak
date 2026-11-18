"""offices / mayor / serializers implementation."""
from datetime import datetime
from django.utils import timezone
from rest_framework import serializers
from api.models import BurialApplication, BurialDocument, InterviewSchedule
from api.offices.cpdo.serializers import BurialPlotDetailSerializer
from api.shared.serializers import FamilyCompositionMemberSerializer
from api.shared.serializers import StatusAuditLogSerializer


class BurialDocumentUploadSerializer(serializers.ModelSerializer):
    class Meta:
        model = BurialDocument
        fields = ['document_type', 'document_file']

    def validate_document_file(self, value):
        max_size = 10 * 1024 * 1024
        if value.size > max_size:
            raise serializers.ValidationError('File too large. Maximum size is 10 MB.')
        return value


class BurialDocumentSerializer(serializers.ModelSerializer):
    document_type_display = serializers.CharField(source='get_document_type_display', read_only=True)
    document_file = serializers.SerializerMethodField()
    verified_by = serializers.StringRelatedField(read_only=True, allow_null=True)
    cause_of_death = serializers.SerializerMethodField()

    class Meta:
        model = BurialDocument
        fields = ['id', 'document_type', 'document_type_display', 'document_file', 'file_name', 'file_size', 'mime_type', 'file_version', 'verified', 'verification_status', 'verification_note', 'verified_by', 'verified_at', 'uploaded_at', 'cause_of_death']
        read_only_fields = fields

    def get_cause_of_death(self, obj):
        from api.shared.roles import is_mayor
        request = self.context.get('request')
        if (obj.document_type != BurialDocument.DocumentType.DEATH_CERTIFICATE
                or not request or not is_mayor(request.user)):
            return None
        from .cause_of_death import serialize_cause
        return serialize_cause(obj)

    def get_document_file(self, obj):
        request = self.context.get('request')
        if obj.document_file:
            url = f'/api/burial-documents/{obj.pk}/download/'
            if request is not None:
                return request.build_absolute_uri(url)
            return url
        return None


class AutoInterviewInputSerializer(serializers.Serializer):
    location = serializers.CharField(max_length=255)
    notes = serializers.CharField(required=False, allow_blank=True, default='')


class BurialScheduleInputSerializer(serializers.Serializer):
    burial_date = serializers.DateField()
    burial_time = serializers.TimeField()
    burial_location = serializers.CharField(max_length=255)

    def validate(self, data):
        application = self.context['application']
        if data['burial_date'] < application.deceased_date_of_death:
            raise serializers.ValidationError({'burial_date': 'Burial cannot be scheduled before the date of death.'})
        scheduled_at = timezone.make_aware(datetime.combine(data['burial_date'], data['burial_time']),
                                           timezone.get_current_timezone())
        if scheduled_at <= timezone.now():
            raise serializers.ValidationError({'burial_date': 'Choose a future burial date and time.'})
        return data


class InterviewScheduleSerializer(serializers.ModelSerializer):
    created_by = serializers.StringRelatedField(read_only=True, allow_null=True)
    
    class Meta:
        model = InterviewSchedule
        fields = ['id', 'scheduled_date', 'scheduled_time', 'duration_minutes', 'location', 'notes', 'required_documents', 'status', 'completed', 'completed_at', 'completion_notes', 'cancelled_at', 'cancellation_reason', 'created_by', 'created_at', 'updated_at']
        read_only_fields = ['id', 'status', 'completed', 'completed_at', 'cancelled_at', 'cancellation_reason', 'created_by', 'created_at', 'updated_at']


class BurialApplicationMayorSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    assigned_plot_info = BurialPlotDetailSerializer(source='assigned_plot', read_only=True)
    interview_info = InterviewScheduleSerializer(source='interview_schedule', read_only=True)
    documents = BurialDocumentSerializer(many=True, read_only=True)
    status_history = StatusAuditLogSerializer(many=True, read_only=True)
    reviewed_by = serializers.StringRelatedField(read_only=True, allow_null=True)
    document_completeness = serializers.ReadOnlyField()
    family_members = FamilyCompositionMemberSerializer(many=True, read_only=True)

    class Meta:
        model = BurialApplication
        fields = [
            'id',
            'application_id',
            'status',
            'status_display',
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
            'assigned_plot_info',
            'interview_info',
            'burial_date',
            'burial_time',
            'burial_location',
            'burial_executed_date',
            'burial_notes',
            'reviewed_by',
            'rejection_reason',
            'action_required_reason',
            'documents',
            'document_completeness',
            'status_history',
            'submitted_at',
            'approved_at',
            'completed_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields
