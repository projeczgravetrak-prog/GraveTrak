"""shared / serializers implementation."""
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from rest_framework import serializers
from api.shared.title_case_serializers import TitleCaseInputMixin, TitleCaseModelSerializer
from api.shared.title_case import MODEL_TITLE_CASE_FIELDS
from api.models import UserProfile, Application, FamilyCompositionMember, StatusAuditLog, Notification, SystemSettings

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(read_only=True)
    role = serializers.SerializerMethodField()
    contact_number = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    preferences = serializers.SerializerMethodField()
    preferences_initialized = serializers.SerializerMethodField()
    notification_channels = serializers.SerializerMethodField()
    email_verification = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'email', 'first_name', 'last_name', 'role', 'contact_number', 'permissions', 'is_superuser', 'is_staff', 'is_active', 'last_login', 'preferences', 'preferences_initialized', 'notification_channels', 'email_verification']

    def get_email_verification(self, obj):
        from api.shared.email_verification import verification_state
        return verification_state(obj)

    def get_preferences(self, obj):
        from api.shared.user_preferences import get_preferences
        return get_preferences(obj)

    def get_preferences_initialized(self, obj):
        return bool(getattr(getattr(obj, 'profile', None), 'preferences', {}))

    def get_notification_channels(self, obj):
        from api.shared.notifications import normalize_ph_mobile
        from api.shared.sms_provider import sms_available
        from api.shared.email_notifications import email_available
        number = normalize_ph_mobile(self.get_contact_number(obj))
        local = '0' + number[3:] if number else ''
        return {'sms_available': sms_available(), 'email_available': email_available(), 'announcements_available': False,
                'sms_destination': local[:4] + '*****' + local[-2:] if local else ''}

    def get_role(self, obj):
        try:
            if hasattr(obj, 'profile') and obj.profile:
                return obj.profile.role
        except Exception:
            pass
        if obj.is_superuser:
            return 'admin'
        if obj.is_staff:
            return 'planning'
        return 'user'
        
    def get_contact_number(self, obj):
        try:
            if hasattr(obj, 'profile') and obj.profile:
                return getattr(obj.profile, 'contact_number', '')
        except Exception:
            pass
        return ''

    def get_permissions(self, obj):
        profile = getattr(obj, 'profile', None)
        return profile.permissions if profile else []


class UserUpdateSerializer(TitleCaseModelSerializer):
    email = serializers.EmailField(source='username', required=False, max_length=150)
    role = serializers.ChoiceField(choices=UserProfile.ROLE_CHOICES, required=False)
    contact_number = serializers.CharField(required=False, allow_blank=True, max_length=20)
    permissions = serializers.ListField(
        child=serializers.ChoiceField(choices=UserProfile.PERMISSION_CHOICES),
        required=False,
        allow_empty=True,
    )

    class Meta:
        model = User
        fields = ['email', 'first_name', 'last_name', 'role', 'contact_number', 'permissions', 'is_active']
        extra_kwargs = {
            'first_name': {'required': False, 'allow_blank': True},
            'last_name': {'required': False, 'allow_blank': True},
            'is_active': {'required': False},
        }

    def validate_email(self, value):
        value = value.strip().lower()
        others = User.objects.filter(Q(username__iexact=value) | Q(email__iexact=value))
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        if self.instance and request and self.instance.pk == request.user.pk:
            if attrs.get('is_active') is False:
                raise serializers.ValidationError({'is_active': 'You cannot deactivate your own account.'})
            from api.shared.permissions import DEFAULT_PERMISSIONS, get_role
            profile = getattr(self.instance, 'profile', None)
            role = attrs.get('role', get_role(self.instance))
            overrides = attrs.get('permissions', getattr(profile, 'permissions', []))
            capabilities = set(overrides) if overrides else DEFAULT_PERMISSIONS.get(role, set())
            if 'manage_users' not in capabilities:
                raise serializers.ValidationError({'permissions': 'You cannot remove your own user-management access.'})
        return attrs

    @transaction.atomic
    def update(self, instance, validated_data):
        instance = User.objects.select_for_update().get(pk=instance.pk)
        if 'username' in validated_data:
            from api.shared.email_verification import invalidate_email_verification, normalized_email
            if normalized_email(instance.email) != normalized_email(validated_data['username']):
                invalidate_email_verification(instance.pk)
        profile_data = {}
        if 'role' in validated_data:
            profile_data['role'] = validated_data.pop('role')
        if 'contact_number' in validated_data:
            profile_data['contact_number'] = validated_data.pop('contact_number')
        if 'permissions' in validated_data:
            profile_data['permissions'] = validated_data.pop('permissions')

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if 'username' in validated_data:
            instance.email = validated_data['username']

        instance.save()

        if profile_data:
            UserProfile.objects.update_or_create(
                user=instance,
                defaults=profile_data,
            )

        return instance


class AdminUserCreateSerializer(UserUpdateSerializer):
    email = serializers.EmailField(source='username', max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    class Meta(UserUpdateSerializer.Meta):
        fields = UserUpdateSerializer.Meta.fields + ['password']

    def validate(self, attrs):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        attrs = super().validate(attrs)
        candidate = User(username=attrs['username'], email=attrs['username'],
                         first_name=attrs.get('first_name', ''), last_name=attrs.get('last_name', ''))
        try:
            validate_password(attrs['password'], candidate)
        except ValidationError as exc:
            raise serializers.ValidationError({'password': exc.messages})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        profile_data = {key: validated_data.pop(key) for key in ('role', 'contact_number', 'permissions') if key in validated_data}
        user = User.objects.create_user(email=validated_data['username'], **validated_data)
        UserProfile.objects.create(user=user, **profile_data)
        return user


class RegisterSerializer(TitleCaseInputMixin, serializers.Serializer):
    title_case_fields = MODEL_TITLE_CASE_FIELDS['auth.User']
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    first_name = serializers.CharField(required=False, allow_blank=True)
    last_name = serializers.CharField(required=False, allow_blank=True)
    contact_number = serializers.CharField(required=False, allow_blank=True)

    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data['email'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
        )
        UserProfile.objects.create(
            user=user, 
            role='user', 
            contact_number=validated_data.get('contact_number', '')
        )
        return user

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(Q(username__iexact=value) | Q(email__iexact=value)).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return value


class OccupancySerializerMixin:
    def validate(self, attrs):
        instance = self.instance
        if instance and hasattr(instance, 'burial_record'):
            for field in ('status', 'name', 'assigned_to', 'occupied_by_application', 'cemetery_map', 'section', 'floor', 'col', 'cemetery', 'section_record'):
                if field in attrs and attrs[field] != getattr(instance, field, None):
                    raise serializers.ValidationError({field: 'Use Burial Confirmation to verify occupancy, or the transfer/maintenance workflow.'})
        elif attrs.get('status') == 'reserved':
            raise serializers.ValidationError({'status': 'Assign a location through the application workflow.'})
        return super().validate(attrs)

    @transaction.atomic
    def create(self, validated_data):
        item = super().create(validated_data)
        from api.offices.cemetery.burial_records import track_legacy_occupancy
        track_legacy_occupancy(item)
        item._state.fields_cache.pop('burial_record', None)
        return item

    @transaction.atomic
    def update(self, instance, validated_data):
        # Recheck under a lock; an assignment may have arrived after form load.
        instance = type(instance).objects.select_for_update().get(pk=instance.pk)
        self.instance = instance
        self.validate(validated_data)
        item = super().update(instance, validated_data)
        from api.offices.cemetery.burial_records import track_legacy_occupancy
        track_legacy_occupancy(item)
        item._state.fields_cache.pop('burial_record', None)
        return item


class ApplicationSerializer(TitleCaseModelSerializer):
    class Meta:
        model = Application
        fields = '__all__'


class StatusAuditLogSerializer(serializers.ModelSerializer):
    changed_by = serializers.StringRelatedField(read_only=True, allow_null=True)
    
    class Meta:
        model = StatusAuditLog
        fields = ['id', 'old_status', 'new_status', 'changed_by', 'changed_at', 'reason']
        read_only_fields = fields


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ['id', 'application', 'notification_type', 'title', 'message', 'read', 'read_at', 'sent', 'sent_at', 'created_at']
        read_only_fields = fields


class SystemSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSettings
        fields = ['setting_key', 'setting_value', 'description', 'value_type', 'updated_at']
        read_only_fields = ['setting_key', 'description', 'value_type', 'updated_at']


class FamilyCompositionMemberSerializer(TitleCaseModelSerializer):
    class Meta:
        model = FamilyCompositionMember
        fields = ['id', 'name', 'age', 'sex', 'civil_status', 'educational_attainment', 'occupation', 'income', 'relationship']
        read_only_fields = ['id']

    def validate_age(self, value):
        if value is not None and value > 130:
            raise serializers.ValidationError('Age must be between 0 and 130.')
        return value
