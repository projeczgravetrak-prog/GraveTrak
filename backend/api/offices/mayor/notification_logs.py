"""Read-only access to recorded notification outboxes for the Mayor's Office."""
from datetime import datetime, time
from zoneinfo import ZoneInfo

from django.core.paginator import Paginator
from django.db.models import Q
from django.utils.cache import patch_cache_control
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from api.models import EmailOutbox, Notification, SmsOutbox
from api.shared.email_notifications import email_configuration_issues
from api.shared.permissions import HasGraveTrakRole


class MayorLogAccess(HasGraveTrakRole):
    roles = ('mayor',)


class LogFilters(serializers.Serializer):
    channel = serializers.ChoiceField(choices=['email', 'sms'], default='email')
    status = serializers.CharField(required=False, allow_blank=True, max_length=32)
    search = serializers.CharField(required=False, allow_blank=True, max_length=200)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    page = serializers.IntegerField(default=1, min_value=1)

    def validate(self, data):
        if data.get('date_from') and data.get('date_to') and data['date_from'] > data['date_to']:
            raise serializers.ValidationError('From date must not be later than To date.')
        model = EmailOutbox if data['channel'] == 'email' else SmsOutbox
        if data.get('status') and data['status'] not in dict(model._meta.get_field('status').choices):
            raise serializers.ValidationError({'status': 'Choose a valid status for this channel.'})
        return data


class NotificationLogsView(APIView):
    permission_classes = [permissions.IsAuthenticated, MayorLogAccess]
    http_method_names = ['get', 'head', 'options']

    def get(self, request):
        filters = LogFilters(data=request.query_params)
        filters.is_valid(raise_exception=True)
        values = filters.validated_data
        email = values['channel'] == 'email'
        model = EmailOutbox if email else SmsOutbox
        queryset = model.objects.select_related(
            'notification__recipient', 'notification__application'
        ) if email else model.objects.select_related('recipient', 'application', 'notification')
        if values.get('status'):
            queryset = queryset.filter(status=values['status'])
        # UI dates and timestamps use Philippine local time on every server.
        manila = ZoneInfo('Asia/Manila')
        if values.get('date_from'):
            queryset = queryset.filter(created_at__gte=datetime.combine(values['date_from'], time.min, manila))
        if values.get('date_to'):
            end = datetime.combine(values['date_to'], time.max, manila)
            queryset = queryset.filter(created_at__lte=end)
        term = values.get('search', '').strip()
        if term:
            fields = (['recipient_email', 'subject', 'body', 'notification__application__application_id',
                       'notification__recipient__first_name', 'notification__recipient__last_name'] if email else
                      ['recipient_number', 'message', 'application__application_id',
                       'recipient__first_name', 'recipient__last_name'])
            condition = Q()
            for field in fields:
                condition |= Q(**{f'{field}__icontains': term})
            queryset = queryset.filter(condition)
        paginator = Paginator(queryset.order_by('-created_at', '-pk'), 10)
        page = paginator.get_page(values['page'])
        event_labels = dict(Notification.NOTIFICATION_TYPE)
        records = []
        for row in page:
            notice = row.notification
            user = notice.recipient if email else row.recipient
            application = notice.application if email else row.application
            kind = notice.notification_type if email else row.notification_type
            records.append({
                'id': f'{values["channel"]}-{row.pk}', 'channel': values['channel'],
                'recipient': row.recipient_email if email else row.recipient_number,
                'recipient_name': user.get_full_name() or user.username if user else '',
                'application_id': application.application_id if application else None,
                'event': event_labels.get(kind, kind.replace('_', ' ').title()),
                'subject': row.subject if email else (notice.title if notice else event_labels.get(kind, kind)),
                'message': row.body if email else row.message,
                'status': row.status, 'status_label': row.get_status_display(),
                'created_at': row.created_at,
                'attempted_at': row.attempted_at if email else None,
                'sent_at': None if email else row.sent_at,
                'provider_message_id': row.provider_message_id,
                'error_message': row.error_message,
            })
        response = Response({
            'count': paginator.count, 'page': page.number, 'page_size': paginator.per_page,
            **({'email_configuration_issues': email_configuration_issues()} if email else {}),
            'total_pages': paginator.num_pages, 'results': records,
            'status_choices': [{'value': code, 'label': label} for code, label in model._meta.get_field('status').choices],
        })
        patch_cache_control(response, private=True, no_store=True)
        return response
