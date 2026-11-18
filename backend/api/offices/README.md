# Office backend folders

| Office | Start here | Main responsibilities |
|---|---|---|
| Mayor's Office / CMO | [mayor/](mayor/) | Document review, application decisions, plot assignment, interviews, burial scheduling, notification logs, archives |
| City Planning / CPDO | [cpdo/](cpdo/) | Cemetery maps, sections, pathways, niches, plot layout, GIS validation |
| Cemetery Office | [cemetery/](cemetery/) | Actual burial confirmation, burial records, inventory maintenance, operations statistics |

These folders contain the actual implementations. Each office README identifies
its handlers, serializers, helper modules, and relevant shared models.

The [citizen folder](../citizen/) contains applicant/public features. The
[shared folder](../shared/) contains authentication, permissions, notifications,
and other code used across offices. All 28 database model definitions remain in
[models.py](../models.py), under the existing Django app `api`.

All API URLs are registered in [urls.py](../urls.py). Folder ownership identifies
where code is maintained; request authorization still follows the existing
permission checks in the handlers and [shared/permissions.py](../shared/permissions.py).
