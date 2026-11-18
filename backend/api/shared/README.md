# Shared backend

Dito ang code na ginagamit ng maraming office. Iisang database record ang
pinapasa sa application review, assignment, at actual burial confirmation.

| Bahagi | Files |
|---|---|
| Shared application endpoint | [applications.py](applications.py): `BurialApplicationViewSet` combines Mayor, Cemetery, at Citizen actions with the existing query/permission rules |
| Common application output | [application_serializers.py](application_serializers.py): list/detail output used across roles |
| Common account/data serializers | [serializers.py](serializers.py) |
| Login, session, at user management | [accounts.py](accounts.py) |
| Profile/password/preferences | [account_settings.py](account_settings.py), [user_preferences.py](user_preferences.py), [email_verification.py](email_verification.py) |
| Permissions at roles | [permissions.py](permissions.py), [roles.py](roles.py) |
| Application state transitions | [workflow.py](workflow.py) |
| Report endpoints at date ranges | [reports.py](reports.py), [operations_reports.py](operations_reports.py), [reporting.py](reporting.py) |
| Notifications at delivery | [notifications.py](notifications.py), [email_notifications.py](email_notifications.py), [sms_provider.py](sms_provider.py), [email_templates.py](email_templates.py) |
| Office audit | [office_audit.py](office_audit.py) |
| Common inventory filters | [inventory_visibility.py](inventory_visibility.py) |
| Input formatting | [title_case.py](title_case.py), [title_case_serializers.py](title_case_serializers.py) |
| Remaining common viewsets | [views.py](views.py): notifications, system settings, at legacy application records |

Ang database model definitions ay nasa [models.py](../models.py). Ang folder
structure ay hindi bagong Django apps o bagong database tables; nananatiling
`api` ang Django app label at pareho ang API URLs sa [urls.py](../urls.py).
