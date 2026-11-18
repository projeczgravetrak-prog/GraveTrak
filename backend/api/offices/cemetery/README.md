# Cemetery Office backend

| File | Laman |
|---|---|
| [views.py](views.py) | `GraveViewSet` at `CemeteryApplicationActions.mark_completed` para sa actual burial confirmation |
| [serializers.py](serializers.py) | Grave representation at occupancy details |
| [burial_records.py](burial_records.py) | Burial records API, reservation/verification, at protection ng confirmed records; may sariling serializers |
| [maintenance_reports.py](maintenance_reports.py) | Maintenance request workflow at validation |
| [plot_maintenance.py](plot_maintenance.py) | Paglalagay at pag-alis ng maintenance status |
| [staff_reports.py](staff_reports.py) | Cemetery operations statistics |
| [burial_reporting.py](burial_reporting.py) | Confirmed-burial data para sa reports |

Shared models sa [models.py](../../models.py): `BurialRecord`,
`BurialVerificationEvent`, `Grave`, `BurialPlot`, `ColumbariumSlot`,
`MaintenanceReport`, at `BurialApplication`.

Nasa [shared/operations_reports.py](../../shared/operations_reports.py) ang report
submission/review workflow na ginagamit ng maraming office; nasa
[shared/reports.py](../../shared/reports.py) ang common analytics endpoint.
Ang application confirmation action ay ikinakabit sa shared application viewset
sa [shared/applications.py](../../shared/applications.py).
