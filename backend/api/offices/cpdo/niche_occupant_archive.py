from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import APIException
from rest_framework.response import Response

from api.models import BurialRecord, ColumbariumSlot, NicheOccupantArchive
from api.offices.cemetery.burial_records import track_legacy_occupancy
from api.shared.inventory_visibility import active_niches
from api.shared.office_audit import private_response


class NicheRecordConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = 'niche_record_conflict'


class NicheOccupantUpdate(serializers.Serializer):
    expected_updated_at = serializers.DateTimeField()


class SaveNicheOccupants(NicheOccupantUpdate):
    name = serializers.CharField(max_length=255)

    def validate_name(self, value):
        if value == '— Available —':
            raise serializers.ValidationError('Enter the occupant name.')
        return value


class ArchiveNicheOccupants(NicheOccupantUpdate):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')


class NicheOccupantArchiveSerializer(serializers.ModelSerializer):
    class Meta:
        model = NicheOccupantArchive
        fields = ['id', 'niche_id', 'cemetery_map', 'section', 'floor', 'col', 'slot_index',
                  'name', 'reason', 'archived_at', 'restored_at']


LOCATION_FIELDS = ('cemetery_map', 'section', 'floor', 'col', 'slot_index')


def has_niche_occupants(slot):
    return (slot.name or '').strip() not in ('', '— Available —')


def lock_editable_niche(pk, expected_updated_at):
    slot = get_object_or_404(active_niches(ColumbariumSlot.objects.select_for_update()), pk=pk)
    if slot.updated_at != expected_updated_at:
        raise NicheRecordConflict('This niche changed. Reopen the record and try again.')
    if BurialRecord.objects.filter(niche=slot).exists():
        raise NicheRecordConflict('This niche has a protected burial record. Use Burial Confirmation or the transfer workflow.')
    return slot


class NicheOccupantArchiveMixin:
    @action(detail=True, methods=['post'], url_path='save-occupants')
    @transaction.atomic
    def save_occupants(self, request, pk=None):
        payload = SaveNicheOccupants(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        slot = lock_editable_niche(pk, data['expected_updated_at'])
        if slot.status not in ('available', 'occupied') or (slot.status == 'available' and has_niche_occupants(slot)):
            raise NicheRecordConflict('This niche is unavailable for occupant updates.')
        serializer = self.get_serializer(slot, data={'name': data['name'], 'status': 'occupied'}, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return private_response(Response(serializer.data))

    @action(detail=False, methods=['get'], url_path='occupant-archives')
    def occupant_archives(self, request):
        rows = NicheOccupantArchive.objects.filter(restored_at__isnull=True)
        return private_response(Response(NicheOccupantArchiveSerializer(rows, many=True).data))

    @action(detail=True, methods=['post'], url_path='archive-occupants')
    @transaction.atomic
    def archive_occupants(self, request, pk=None):
        payload = ArchiveNicheOccupants(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        slot = lock_editable_niche(pk, data['expected_updated_at'])
        if slot.status != 'occupied' or not has_niche_occupants(slot):
            raise NicheRecordConflict('Only occupied niches with names can be archived.')

        entry = NicheOccupantArchive.objects.create(
            niche_id=slot.pk, niche_created_at=slot.created_at, name=slot.name,
            archived_by=request.user, reason=data['reason'],
            **{field: getattr(slot, field) for field in LOCATION_FIELDS},
        )
        slot.status = 'available'
        slot.name = ''
        slot.save(update_fields=['status', 'name', 'updated_at'])
        return self.occupant_archive_response(entry, slot, status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], url_path=r'occupant-archives/(?P<archive_id>[0-9]+)/restore')
    @transaction.atomic
    def restore_occupants(self, request, archive_id=None):
        entry = get_object_or_404(NicheOccupantArchive.objects.select_for_update(), pk=archive_id)
        if entry.restored_at:
            raise NicheRecordConflict('This archive entry has already been restored.')

        slot = active_niches(ColumbariumSlot.objects.select_for_update()).filter(pk=entry.niche_id).first()
        if (slot is None or slot.created_at != entry.niche_created_at
                or any(getattr(slot, field) != getattr(entry, field) for field in LOCATION_FIELDS)):
            raise NicheRecordConflict('The original niche is no longer available at this location.')
        if slot.status != 'available' or has_niche_occupants(slot) or BurialRecord.objects.filter(niche=slot).exists():
            raise NicheRecordConflict('The original niche must be empty and available before you can restore this record.')

        slot.status = 'occupied'
        slot.name = entry.name
        slot.save(update_fields=['status', 'name', 'updated_at'])
        track_legacy_occupancy(slot)
        entry.restored_at = timezone.now()
        entry.restored_by = request.user
        entry.save(update_fields=['restored_at', 'restored_by'])
        return self.occupant_archive_response(entry, slot)

    def occupant_archive_response(self, entry, slot, response_status=status.HTTP_200_OK):
        return private_response(Response({
            'archive': NicheOccupantArchiveSerializer(entry).data,
            'niche': self.get_serializer(slot).data,
        }, status=response_status))
