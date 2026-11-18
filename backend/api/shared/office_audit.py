"""Office-scoped, read-only audit views and server-side mutation recording."""
import csv
import logging

from django.core.paginator import EmptyPage, Paginator
from django.http import HttpResponse
from django.utils import timezone
from django.utils.cache import patch_cache_control, patch_vary_headers
from rest_framework import authentication, permissions, serializers
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from api.models import OfficeAuditEvent
from api.shared.permissions import get_role

logger = logging.getLogger(__name__)
OFFICES = dict(OfficeAuditEvent.OFFICE_CHOICES)
RESOURCES = {
    'mayor-record-archives': 'Mayor record archive',
    'users': 'user', 'graves': 'grave', 'columbariums': 'niche',
    'cemeteries': 'cemetery', 'cemetery-sections': 'cemetery section',
    'cemetery-pathways': 'pathway', 'burial-plots': 'burial plot',
    'burial-applications': 'burial application', 'burial-records': 'burial record',
    'burial-documents': 'burial document', 'interview-schedules': 'appointment',
    'maintenance-requests': 'maintenance request', 'citizen-requests': 'citizen request',
    'operations-reports': 'operations report', 'applications': 'application',
    'system-settings': 'system setting',
}


def record_event(user, office, action, **fields):
    return OfficeAuditEvent.objects.create(
        office=office, actor=user,
        actor_name=(user.get_full_name().strip() or user.get_username())[:255],
        action=action[:160], **fields,
    )


class OfficeAuditMiddleware:
    """Record successful business mutations, never passwords or request bodies.

    Capture the authenticated office BEFORE the view can change an account role.
    Permission checks remain the responsibility of the actual API view. Tokens
    are authenticated, not merely decoded or taken from client-supplied role data.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        parts = request.path_info.strip('/').split('/')
        resource = parts[1] if len(parts) > 1 and parts[0] == 'api' else ''
        actor = None
        office = None
        if request.method in ('POST', 'PUT', 'PATCH', 'DELETE') and resource in RESOURCES:
            try:
                token = authentication.TokenAuthentication().authenticate(request)
                candidate = token[0] if token else getattr(request, 'user', None)
                if candidate is not None and candidate.is_authenticated:
                    candidate_office = get_role(candidate)
                    if candidate_office in OFFICES:
                        actor, office = candidate, candidate_office
            except APIException:
                pass  # Let the view produce the normal authentication response.
        response = self.get_response(request)
        if actor is not None and 200 <= response.status_code < 300:
            match = getattr(request, 'resolver_match', None)
            target = str((getattr(match, 'kwargs', {}) or {}).get('pk', ''))[:128]
            if not target and request.method == 'POST' and len(parts) == 2:
                result = getattr(response, 'data', {})
                if isinstance(result, dict):
                    target = str(result.get('id', ''))[:128]
            operation = parts[-1] if len(parts) > 2 and parts[-1] != target else ''
            verb = {'POST': 'Created', 'PUT': 'Updated', 'PATCH': 'Updated', 'DELETE': 'Deleted'}[request.method]
            action = f'{RESOURCES[resource].capitalize()}: {operation.replace("-", " ")}' if operation else f'{verb} {RESOURCES[resource]}'
            try:
                record_event(actor, office, action, resource=resource, target_id=target,
                             details=f'{request.method} {RESOURCES[resource]}' + (f' · Record {target}' if target else ''))
            except Exception:
                # A logging failure must not turn a committed business mutation
                # into a misleading failure/retry. Operational logs surface it.
                logger.exception('Could not record office audit event for %s', resource)
        return response


class OfficeAuditAccess(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and get_role(request.user) in OFFICES


def own_office(request):
    office = get_role(request.user)
    requested = request.query_params.get('office')
    if requested and requested != office:
        raise PermissionDenied('Audit logs are restricted to your own office.')
    return office


def private_response(response):
    patch_cache_control(response, private=True, no_store=True)
    patch_vary_headers(response, ['Authorization', 'Cookie'])
    return response


class AuditPage(serializers.Serializer):
    page = serializers.IntegerField(default=1, min_value=1)


class OfficeAuditLogsView(APIView):
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [OfficeAuditAccess]

    def get(self, request):
        office = own_office(request)
        query = AuditPage(data=request.query_params)
        query.is_valid(raise_exception=True)
        paginator = Paginator(OfficeAuditEvent.objects.filter(office=office), 25)
        try:
            page = paginator.page(query.validated_data['page'])
        except EmptyPage:
            raise serializers.ValidationError({'page': 'Page is out of range.'})
        rows = [{
            'id': event.pk, 'office': event.office, 'actor_id': event.actor_id,
            'user': event.actor_name, 'action': event.action, 'details': event.details,
            'resource': event.resource, 'target_id': event.target_id,
            'created_at': event.created_at.isoformat(),
        } for event in page.object_list]
        return private_response(Response({
            'office': office, 'office_label': OFFICES[office], 'results': rows,
            'count': paginator.count, 'page': page.number,
            'page_size': 25, 'total_pages': paginator.num_pages,
        }))


def csv_cell(value):
    text = str(value)
    return "'" + text if text.lstrip().startswith(('=', '+', '-', '@')) or text.startswith(('\t', '\r')) else text


class OfficeAuditExportView(APIView):
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [OfficeAuditAccess]

    def get(self, request):
        office = own_office(request)
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="{office}-audit-logs-{timezone.localdate().isoformat()}.csv"'
        writer = csv.writer(response)
        writer.writerow(['Office', 'Date & Time (Asia/Manila)', 'User', 'Action', 'Details'])
        for event in OfficeAuditEvent.objects.filter(office=office).iterator(chunk_size=500):
            writer.writerow([csv_cell(value) for value in [OFFICES[office], timezone.localtime(event.created_at).isoformat(), event.actor_name, event.action, event.details]])
        record_event(request.user, office, 'Exported office audit logs', resource='office-audit-logs')
        return private_response(response)
