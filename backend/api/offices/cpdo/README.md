# City Planning / CPDO backend

| File | Laman |
|---|---|
| [views.py](views.py) | `CemeteryViewSet`, `CemeterySectionViewSet`, `CemeteryPathwayViewSet`, `ColumbariumViewSet`, at `BurialPlotViewSet` |
| [serializers.py](serializers.py) | Cemetery, section, pathway, columbarium slot, at burial plot validation/output |
| [niche_layouts.py](niche_layouts.py) | Individual niche layout editing at protection ng occupied/assigned locations |
| [gis_validation.py](gis_validation.py) | Polygon, pathway, at boundary geometry validation |

Shared models sa [models.py](../../models.py): `Cemetery`, `CemeterySection`,
`RetiredCemeterySection`, `CemeteryPathway`, `ColumbariumSlot`, `BurialPlot`, at
`NicheLayoutEvent`.

Ang inventory endpoints ay binabasa rin ng public map at ibang office. Ang
maintenance at burial-record protections na ginagamit nila ay mula sa
[Cemetery Office](../cemetery/); ang existing permissions ang nagtatakda kung sino
ang puwedeng gumawa ng bawat action. Nasa [urls.py](../../urls.py) ang API routes.
