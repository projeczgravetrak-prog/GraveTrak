"""shared / application_serializers implementation."""
from rest_framework import serializers
from api.models import BurialApplication
from api.offices.mayor.serializers import BurialDocumentSerializer
from api.offices.cpdo.serializers import BurialPlotSerializer
from api.shared.serializers import FamilyCompositionMemberSerializer
from api.offices.mayor.serializers import InterviewScheduleSerializer


class BurialApplicationListSerializer(serializers.ModelSerializer):
    cancellation_reason = serializers.CharField(read_only=True)
    cancelled_at = serializers.DateTimeField(read_only=True)
    can_cancel = serializers.ReadOnlyField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    assigned_plot_info = BurialPlotSerializer(source='assigned_plot', read_only=True)
    interview_info = InterviewScheduleSerializer(source='interview_schedule', read_only=True)
    documents = BurialDocumentSerializer(many=True, read_only=True)
    document_completeness = serializers.ReadOnlyField()

    class Meta:
        model = BurialApplication
        fields = ['id', 'application_id', 'deceased_name', 'deceased_date_of_birth', 'place_of_birth', 'deceased_date_of_death', 'deceased_age', 'deceased_gender', 'funeral_home', 'applicant_name', 'applicant_address', 'applicant_contact_phone', 'applicant_contact_email', 'status', 'status_display', 'action_required_reason', 'rejection_reason', 'assigned_plot_info', 'interview_info', 'documents', 'document_completeness', 'burial_date', 'burial_time', 'burial_location', 'burial_executed_date', 'submitted_at', 'approved_at', 'completed_at', 'created_at']
        fields += ['cancellation_reason', 'cancelled_at', 'can_cancel']
        read_only_fields = fields


class BurialApplicationWorkspaceSerializer(BurialApplicationListSerializer):
    """Queue and dashboard data; document review loads the detail endpoint."""

    class Meta(BurialApplicationListSerializer.Meta):
        fields = [field for field in BurialApplicationListSerializer.Meta.fields
                  if field not in {'documents', 'document_completeness'}]
        read_only_fields = fields


class BurialApplicationDetailSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    assigned_plot_info = BurialPlotSerializer(source='assigned_plot', read_only=True)
    interview_info = InterviewScheduleSerializer(source='interview_schedule', read_only=True)
    documents = BurialDocumentSerializer(many=True, read_only=True)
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
            'burial_date',
            'burial_time',
            'burial_location',
            'burial_executed_date',
            'burial_notes',
            'action_required_reason',
            'rejection_reason',
            'interview_info',
            'documents',
            'document_completeness',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields
