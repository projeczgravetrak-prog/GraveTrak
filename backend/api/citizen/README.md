# Citizen / public backend

| File | Laman |
|---|---|
| [views.py](views.py) | `CitizenApplicationActions`: submission, replacement documents, at cancellation |
| [serializers.py](serializers.py) | Burial application submission at resubmission input |
| [citizen_requests.py](citizen_requests.py) | Citizen request submission at office processing |
| [saved_graves.py](saved_graves.py) | Account-specific saved grave locations |

Ang application actions ay ginagamit ng [shared/applications.py](../shared/applications.py).
Ang public map ay bumabasa rin sa inventory endpoints sa [offices/cpdo/](../offices/cpdo/).
Nasa [shared/accounts.py](../shared/accounts.py) ang login at registration dahil
ginagamit ng lahat ng roles ang account system.

Shared models sa [models.py](../models.py): `BurialApplication`, `BurialDocument`,
`FamilyCompositionMember`, `CitizenRequest`, at `SavedGrave`.
