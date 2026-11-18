# Mayor's Office / CMO backend

Dito magsimula kapag hinanap ang backend ng Mayor's Office.

| File | Laman |
|---|---|
| [views.py](views.py) | `MayorApplicationActions`: document-review completion, request-action, manual notifications, approval/rejection, assignment, interview slots, interview scheduling, at burial scheduling; kasama ang `BurialDocumentViewSet` at `InterviewScheduleViewSet` |
| [serializers.py](serializers.py) | Mayor application detail, document upload/output, interview at burial schedule validation |
| [application_assignment.py](application_assignment.py) | Transactional approval at pag-assign ng napiling grave/niche |
| [appointment_scheduler.py](appointment_scheduler.py) | Available slots, booking, rescheduling, at collision rules |
| [mayor_archive.py](mayor_archive.py) | Archive at restore ng eligible closed records |
| [notification_logs.py](notification_logs.py) | Mayor notification delivery logs |
| [report_applications.py](report_applications.py) | Application at appointment data para sa reports |

Ang `MayorApplicationActions` ay ginagamit ng
[shared/applications.py](../../shared/applications.py) para manatili ang iisang
`/api/burial-applications/` endpoint na may hiwalay na office actions.
Nasa [shared/reports.py](../../shared/reports.py) ang reports endpoint na ginagamit
ng Mayor at Cemetery Office.

Shared models: `BurialApplication`, `BurialDocument`, `InterviewSchedule`,
`MayorRecordArchive`, `StatusAuditLog`, at `Notification` sa
[models.py](../../models.py). Parehong record ang ginagamit ng magkakaibang office.
Nasa [urls.py](../../urls.py) ang registrations at
[shared/permissions.py](../../shared/permissions.py) ang common access rules.
