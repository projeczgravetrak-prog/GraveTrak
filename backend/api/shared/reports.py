"""shared / reports implementation."""
from django.db.models import Count
from django.utils import timezone
from rest_framework import authentication, permissions, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.response import Response
from api.models import ColumbariumSlot, Grave, BurialApplication, BurialDocument, BurialPlot, InterviewSchedule
from api.shared.inventory_visibility import active_niches, active_plots
from api.shared.reporting import get_report_date_range
from api.shared.permissions import get_role, has_capability


@api_view(['GET'])
@authentication_classes([authentication.TokenAuthentication])
@permission_classes([permissions.IsAuthenticated])
def report_analytics_view(request):
    role = get_role(request.user)
    if role not in ('mayor', 'staff') or not has_capability(request.user, 'generate_reports'):
        return Response({'detail': 'You do not have permission to view reports.'}, status=status.HTTP_403_FORBIDDEN)

    date_range = get_report_date_range(
        request.query_params.get('period', 'month'),
        request.query_params.get('from'),
        request.query_params.get('to'),
    )
    start = date_range['start_datetime']
    end = date_range['end_datetime_exclusive']
    start_date = date_range['start_date']
    end_date = date_range['end_date']

    if role == 'staff':
        if date_range['period'] == 'custom' and end_date > timezone.localdate():
            return Response({'detail': 'Future report dates are not allowed.'}, status=status.HTTP_400_BAD_REQUEST)
        from api.offices.cemetery.staff_reports import staff_report_payload
        return Response(staff_report_payload(start_date, min(end_date, timezone.localdate()), date_range['period']))

    submitted = BurialApplication.objects.filter(submitted_at__gte=start, submitted_at__lt=end)
    approved = BurialApplication.objects.filter(approved_at__gte=start, approved_at__lt=end)
    rejected = BurialApplication.objects.filter(rejected_at__gte=start, rejected_at__lt=end)
    documents = BurialDocument.objects.filter(verified_at__gte=start, verified_at__lt=end)
    appointments = InterviewSchedule.objects.filter(scheduled_date__range=(start_date, end_date))
    burials = BurialApplication.objects.filter(status='completed', burial_executed_date__range=(start_date, end_date))

    scope = 'mayor' if role == 'mayor' else 'cemetery'
    rows_qs = submitted.order_by('-submitted_at') if scope == 'mayor' else burials.order_by('-burial_executed_date')
    rows = [{
        'id': item.application_id,
        'deceased_name': item.deceased_name,
        'funeral_home': item.funeral_home or 'Not recorded',
        'status': item.get_status_display(),
        'event_date': timezone.localtime(item.submitted_at).date().isoformat() if scope == 'mayor' else item.burial_executed_date.isoformat(),
    } for item in rows_qs[:250]]
    funeral_home_breakdown = list(
        submitted
        .values('funeral_home')
        .annotate(count=Count('id'))
        .order_by('-count', 'funeral_home')
    )
    funeral_home_breakdown = [
        {'funeral_home': item['funeral_home'] or 'Not recorded', 'count': item['count']}
        for item in funeral_home_breakdown
    ]

    from api.offices.mayor.report_applications import application_report_details
    from api.offices.cemetery.staff_reports import staff_operations_report
    from api.offices.cemetery.burial_reporting import completed_burials
    confirmed_burials = completed_burials(start_date, end_date)
    if scope != 'mayor':
        rows = [{'id': row['reference'], 'deceased_name': row['deceased'], 'funeral_home': row['funeral_home'],
                 'event_date': row['date'], 'status': row['status']} for row in confirmed_burials[:250]]
    return Response({
        **({'staff_operations': staff_operations_report(start_date, end_date)} if scope == 'cemetery' else {}),
        **application_report_details(start_date, end_date),
        'scope': scope,
        'period': date_range['period'],
        'from': start_date.isoformat(),
        'to': end_date.isoformat(),
        'metrics': {
            'applications_submitted': submitted.count(),
            'applications_approved': approved.count(),
            'applications_rejected': rejected.count(),
            'documents_verified': documents.count(),
            'appointments_scheduled': appointments.count(),
            'burials': len(confirmed_burials),
        },
        'current_snapshot': {
            'available_graves': Grave.objects.filter(status='available').count(),
            'occupied_graves': Grave.objects.filter(status='occupied').count(),
            'available_plots': active_plots(BurialPlot.objects.filter(status='available')).count(),
            'occupied_plots': active_plots(BurialPlot.objects.filter(status='occupied')).count(),
            'available_columbarium_slots': active_niches(ColumbariumSlot.objects.filter(status='available')).count(),
            'occupied_columbarium_slots': active_niches(ColumbariumSlot.objects.filter(status='occupied')).count(),
        },
        'records': rows,
        'funeral_home_breakdown': funeral_home_breakdown,
    })
