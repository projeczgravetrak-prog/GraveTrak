# GraveTrak code guide

Nakaayos na ang backend ayon sa office. Kapag hinanap ang backend ng Mayor's
Office, magsimula sa `backend/api/offices/mayor/`. Actual handlers, serializers,
at helpers ang laman ng bawat office folder.

## Office folders

| Bahagi | Folder | Code na makikita |
|---|---|---|
| Mayor's Office / CMO | [offices/mayor/](../backend/api/offices/mayor/) | Document review, approval/rejection, plot assignment, interviews, burial scheduling, archives, notification logs |
| City Planning / CPDO | [offices/cpdo/](../backend/api/offices/cpdo/) | Cemetery/section/pathway/plot/niche endpoints, layouts, GIS validation |
| Cemetery Office | [offices/cemetery/](../backend/api/offices/cemetery/) | Actual burial confirmation, burial records, maintenance, operations statistics |
| Citizen/public | [citizen/](../backend/api/citizen/) | Submission, corrected documents, cancellation, requests, saved graves |
| Common functionality | [shared/](../backend/api/shared/) | Accounts, permissions, notifications, status workflow, common reports |

Bawat folder ay may README na may eksaktong file list. Sa office `views.py`,
pindutin ang `Ctrl+Shift+O` sa VS Code para makita ang classes at methods.

## Halimbawa: backend ng Mayor's Office

| Hinahanap | Buksan |
|---|---|
| Approval, rejection, review completion, at scheduling actions | [mayor/views.py](../backend/api/offices/mayor/views.py): `MayorApplicationActions` |
| Document review/download | [mayor/views.py](../backend/api/offices/mayor/views.py): `BurialDocumentViewSet` |
| Interview retrieval, reschedule, cancellation | [mayor/views.py](../backend/api/offices/mayor/views.py): `InterviewScheduleViewSet` |
| Mayor application output at schedule/document validation | [mayor/serializers.py](../backend/api/offices/mayor/serializers.py) |
| Approval at pag-assign ng napiling location | [application_assignment.py](../backend/api/offices/mayor/application_assignment.py) |
| Available slots at booking rules | [appointment_scheduler.py](../backend/api/offices/mayor/appointment_scheduler.py) |
| Archive at restore | [mayor_archive.py](../backend/api/offices/mayor/mayor_archive.py) |
| Notification delivery logs | [notification_logs.py](../backend/api/offices/mayor/notification_logs.py) |
| Application data para sa reports | [report_applications.py](../backend/api/offices/mayor/report_applications.py) |

## Bakit may shared folder at models.py pa rin?

Iisang burial application ang sinusumite ng citizen, nire-review ng Mayor's
Office, at kinukumpleto ng Cemetery Office. Kaya common ang database definitions,
authentication, permissions, at status transitions. Iisang model definition ang
pinanggagalingan ng parehong record sa lahat ng office.

Ang [shared/applications.py](../backend/api/shared/applications.py) ang manipis na
common `BurialApplicationViewSet`. Ikinakabit nito ang `MayorApplicationActions`,
`CemeteryApplicationActions`, at `CitizenApplicationActions` mula sa kani-kanilang
folders. Nananatili ang existing URL at query/permission rules; ang actual action
methods ay nasa office na responsable sa kanila.

Ang mga folder ay bahagi pa rin ng Django app na `api`. Pareho ang model names,
database tables, at API URLs. Nasa [urls.py](../backend/api/urls.py) ang registrations
at [shared/permissions.py](../backend/api/shared/permissions.py) ang access rules.

## Saan ang bawat model?

Lahat ng 28 application model classes ay nasa
[backend/api/models.py](../backend/api/models.py). Sa VS Code, pindutin ang
`Ctrl+Shift+O` sa file para makita ang listahan ng classes, o `Ctrl+F` at hanapin
ang `class BurialApplication`, halimbawa.

| Bahagi ng system | Model classes | Gamit |
|---|---|---|
| Accounts | `UserProfile`, `EmailVerification` | Role, account preferences, contact details, at email verification |
| Cemetery at mapa | `Cemetery`, `CemeterySection`, `RetiredCemeterySection`, `CemeteryPathway` | Cemetery data, sections, retired sections, at pathways |
| Grave at niche inventory | `Grave`, `BurialPlot`, `ColumbariumSlot`, `NicheLayoutEvent` | Libingan, plot/niche locations, availability, at layout events |
| Burial application | `Application`, `BurialApplication`, `FamilyCompositionMember`, `BurialDocument` | Application records, family details, at uploaded requirements |
| Burial records | `BurialRecord`, `BurialVerificationEvent` | Burial records at verification history |
| Scheduling at status | `InterviewSchedule`, `StatusAuditLog` | Interview schedule at application status history |
| Citizen services | `SavedGrave`, `CitizenRequest`, `MaintenanceReport` | Saved locations, citizen requests, at maintenance reports |
| Notifications | `Notification`, `SmsOutbox`, `EmailOutbox` | In-app notifications at queued SMS/email records |
| Office reports at audit | `OperationsReport`, `MayorRecordArchive`, `OfficeAuditEvent` | Submitted reports, mayor archives, at office activity history |
| System configuration | `SystemSettings` | Configurable system settings |

Ang Django authentication user ay mula sa built-in auth app; ang project-specific
role at preferences ay nasa `UserProfile`. Makikita ang relationships sa model
fields gaya ng `ForeignKey` at `OneToOneField`.

## Paano susundan ang isang feature?

Halimbawa, kapag hinanap ang approval flow:

```text
frontend/src/components/admin/mayor/MayorApprovals.jsx
  -> frontend/src/api.js
  -> backend/api/urls.py
  -> shared/applications.py: BurialApplicationViewSet
  -> offices/mayor/views.py: MayorApplicationActions.approve
  -> shared/workflow.py: ApplicationWorkflowEngine
  -> models.py: BurialApplication / StatusAuditLog
```

Para sa actual burial confirmation, ang corresponding action ay
`CemeteryApplicationActions.mark_completed` sa
[cemetery/views.py](../backend/api/offices/cemetery/views.py), na gumagamit ng
[cemetery/burial_records.py](../backend/api/offices/cemetery/burial_records.py).

## Ibang madaling hanapin

| Hinahanap | Lokasyon |
|---|---|
| Login/register/profile at user management | [shared/accounts.py](../backend/api/shared/accounts.py) |
| Profile/password/preferences | [shared/account_settings.py](../backend/api/shared/account_settings.py) |
| Reports endpoint para sa Mayor at Cemetery Office | [shared/reports.py](../backend/api/shared/reports.py) |
| Operations report submission/review | [shared/operations_reports.py](../backend/api/shared/operations_reports.py) |
| Email, SMS, at in-app notifications | [shared/README.md](../backend/api/shared/README.md) |
| Office audit logs | [shared/office_audit.py](../backend/api/shared/office_audit.py) |
| React startup at role routing | [main.jsx](../frontend/src/main.jsx), [App.jsx](../frontend/src/App.jsx) |
| Frontend API calls | [api.js](../frontend/src/api.js) |
| Frontend office components | [admin/](../frontend/src/components/admin/) under `mayor/`, `cpdo/`, at `cemetery/` |
| Automated backend tests | [backend/api/tests/](../backend/api/tests/) |
| Frontend helpers and tests by role | [frontend/src/utils/README.md](../frontend/src/utils/README.md): `user/`, `cmo/`, `cpdo/`, `cemetery-staff/`, and `shared/`; run `npm test` from `frontend/` |
| Schema history | [backend/api/migrations/](../backend/api/migrations/) |
| Project settings | [backend/gravetrak_backend/](../backend/gravetrak_backend/) |
| Manual utilities | [scripts/](../scripts/) |

## Pagdagdag ng bagong code

1. Piliin ang office folder na responsable sa feature. Kung maraming office ang
   gumagamit ng parehong behavior, ilagay ito sa `shared/`.
2. Ilagay ang endpoint sa office `views.py` o sa malinaw na feature module; ang
   request/output validation ay sa office `serializers.py` o kasama sa feature.
3. I-register ang endpoint sa `api/urls.py` gamit ang explicit imports.
4. I-update ang office README at idagdag ang regression test sa `api/tests/`.
5. Patakbuhin ang existing tests, Django checks, at migration dry-run.

Ang optional [GraveTrak.code-workspace](../GraveTrak.code-workspace) ay nagtatago sa
Explorer/search ng dependencies, local uploads/backups, caches, at generated
reports. Nasa disk pa rin ang mga ito.

Nasa [OFFICE_ORGANIZATION.md](OFFICE_ORGANIZATION.md) ang verification at local
rollback snapshot para sa paglipat na ito.

Ang project editor settings ay may parehong Explorer filters kahit ordinary folder
ang buksan. Tingnan ang [CLEANUP_REPORT.md](CLEANUP_REPORT.md) para sa tinanggal na
unused files, archived reports, at verification.
