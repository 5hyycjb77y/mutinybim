# MutinyBIM observations

| Evidence | What blocked the study | Workaround or correction | Engine issue |
| --- | --- | --- | --- |
| Ran · P0 | Clean install rejected the missing thermal workspace link. | Regenerated the workspace lockfile and repeated `npm ci`. | Packaging |
| Ran · P1 | The physical add-on roof had a layer set, but every analytical roof returned no layer set. Lower support ceilings pointed at that same roof. | Read the authored layer value on add-on surface elements. For an inter-storey ceiling, use the upper zone's floor at the shared elevation. The extractor now returns the roof and deck assemblies. | Yes |
| Read · P1 | The public note on a kit run is run-wide. | Every station edit also records a uniquely keyed Storybook determination with its target id and public rationale. | Per-step provenance is a kit opportunity |
| Ran · P2 | The motion checker flagged possible bifold leaf-to-leaf contact between samples. For the sectional it cannot certify nonlinear piecewise joint angles. | Logged the native findings and independently bounded the distance to the parked apparatus using transformed panel bounds and maximum travel to the nearest sample. The apparatus clearance claim applies to the specified box. | Yes, certification coverage |
