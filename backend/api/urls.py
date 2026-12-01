from django.urls import include, path
from rest_framework.routers import DefaultRouter
from api.citizen.saved_graves import SavedGraveViewSet
from api.citizen.citizen_requests import CitizenRequestViewSet
from api.shared.operations_reports import OperationsReportViewSet
from api.shared.account_settings import preferences_view, change_password_view
from api.shared.password_reset import confirm_password_reset, request_password_reset
from api.offices.mayor.notification_logs import NotificationLogsView
from api.shared.office_audit import OfficeAuditLogsView, OfficeAuditExportView
from api.offices.cemetery.maintenance_reports import MaintenanceReportViewSet
from api.offices.cemetery.burial_records import BurialRecordViewSet

from api.offices.cemetery.views import GraveViewSet
from api.offices.cpdo.views import CemeteryViewSet, CemeterySectionViewSet, CemeteryPathwayViewSet, ColumbariumViewSet, BurialPlotViewSet
from api.offices.mayor.views import BurialDocumentViewSet, InterviewScheduleViewSet
from api.shared.accounts import login_view, logout_view, profile_view, register_view, user_detail_view, user_list_view
from api.shared.applications import BurialApplicationViewSet
from api.shared.reports import report_analytics_view
from api.shared.views import NotificationViewSet, SystemSettingsViewSet, ApplicationViewSet

from api.offices.mayor.mayor_archive import MayorRecordArchiveViewSet

router = DefaultRouter()
router.register('mayor-record-archives', MayorRecordArchiveViewSet, basename='mayor-record-archive')
router.register('burial-records', BurialRecordViewSet, basename='burial-record')
router.register('maintenance-requests', MaintenanceReportViewSet, basename='maintenance-request')
router.register('citizen-requests', CitizenRequestViewSet, basename='citizen-request')
router.register('operations-reports', OperationsReportViewSet, basename='operations-report')
router.register('saved-graves', SavedGraveViewSet, basename='saved-grave')
router.register('graves', GraveViewSet, basename='grave')
router.register('columbariums', ColumbariumViewSet, basename='columbarium')
router.register('cemeteries', CemeteryViewSet, basename='cemetery')
router.register('cemetery-sections', CemeterySectionViewSet, basename='cemeterysection')
router.register('cemetery-pathways', CemeteryPathwayViewSet, basename='cemeterypathway')
router.register('applications', ApplicationViewSet, basename='application')
router.register('burial-applications', BurialApplicationViewSet, basename='burialapplication')
router.register('burial-plots', BurialPlotViewSet, basename='burialplot')
router.register('burial-documents', BurialDocumentViewSet, basename='burialdocument')
router.register('interview-schedules', InterviewScheduleViewSet, basename='interviewschedule')
router.register('notifications', NotificationViewSet, basename='notification')
router.register('system-settings', SystemSettingsViewSet, basename='systemsettings')

from api.shared.email_verification import request_email_verification, confirm_email_verification

urlpatterns = [
    path('office-audit-logs/', OfficeAuditLogsView.as_view(), name='office-audit-logs'),
    path('office-audit-logs/export/', OfficeAuditExportView.as_view(), name='office-audit-export'),
    path('notification-logs/', NotificationLogsView.as_view(), name='notification-logs'),
    path('profile/email-verification/request/', request_email_verification, name='request-email-verification'),
    path('profile/email-verification/confirm/', confirm_email_verification, name='confirm-email-verification'),
    path('', include(router.urls)),

    path(
        'cemetery-sections/',
        CemeterySectionViewSet.as_view({'get': 'list', 'post': 'create'}),
        name='api-cemetery-sections',
    ),
    path(
        'cemetery-sections/<int:pk>/',
        CemeterySectionViewSet.as_view({'get': 'retrieve', 'patch': 'partial_update', 'put': 'update', 'delete': 'destroy'}),
        name='api-cemetery-section-detail',
    ),
    path('login/', login_view, name='api-login'),
    path('password-reset/request/', request_password_reset, name='api-password-reset-request'),
    path('password-reset/confirm/', confirm_password_reset, name='api-password-reset-confirm'),
    path('logout/', logout_view, name='api-logout'),
    path('register/', register_view, name='api-register'),
    path('profile/', profile_view, name='api-profile'),
    path('profile/preferences/', preferences_view, name='api-profile-preferences'),
    path('profile/change-password/', change_password_view, name='api-change-password'),
    path('users/', user_list_view, name='api-users'),
    path('users/<int:pk>/', user_detail_view, name='api-user-detail'),
    path('reports/analytics/', report_analytics_view, name='api-report-analytics'),
]
