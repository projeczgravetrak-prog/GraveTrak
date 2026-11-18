"""offices / cemetery / serializers implementation."""
from rest_framework import serializers
from api.shared.title_case_serializers import TitleCaseModelSerializer
from api.models import Grave
from api.shared.serializers import OccupancySerializerMixin


class GraveSerializer(OccupancySerializerMixin, TitleCaseModelSerializer):
    burial_verification = serializers.CharField(source='burial_record.verification', read_only=True, default=None)
    class Meta:
        model = Grave
        fields = ['id', 'grave_id', 'name', 'dates', 'location', 'status', 'latitude', 'longitude', 'notes', 'created_by', 'created_at', 'updated_at', 'burial_verification']
        read_only_fields = ['created_by', 'created_at', 'updated_at']
