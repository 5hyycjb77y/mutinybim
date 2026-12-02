# MutinyBIM observations

| Evidence | What blocked the study | Workaround or correction | Engine issue |
| --- | --- | --- | --- |
| Ran · P0 | Clean install rejected the missing thermal workspace link. | Regenerated the workspace lockfile and repeated `npm ci`. | Packaging |
| Ran · P1 | The physical add-on roof had a layer set, but every analytical roof returned no layer set. Lower support ceilings pointed at that same roof. | Read the authored layer value on add-on surface elements. For an inter-storey ceiling, use the upper zone's floor at the shared elevation. The extractor now returns the roof and deck assemblies. | Yes |
| Read · P1 | The public note on a kit run is run-wide. | Every station edit also records a uniquely keyed Storybook determination with its target id and public rationale. | Per-step provenance is a kit opportunity |
| Ran · P2 | The motion checker flagged possible bifold leaf-to-leaf contact between samples. For the sectional it cannot certify nonlinear piecewise joint angles. | Logged the native findings and independently bounded the distance to the parked apparatus using transformed panel bounds and maximum travel to the nearest sample. The apparatus clearance claim applies to the specified box. | Yes, certification coverage |

## The #355 export, tested in P3

| Evidence | Finding and case | Treatment | Reproduction in `polar-vortex-export.test.ts` |
| --- | --- | --- | --- |
| Ran | The Office fixture requested sizing for a nonexistent air loop and stopped. | The compiler exports zone sizing only for its ideal-loads equipment. | `emits only sizing systems with a real air loop` |
| Ran | Station shares a 7.7 m bay wall with two 3.85 m support floors. EnergyPlus warned that opposing areas differed. | Rejected invalid pairs in the compiler. The station adapter tiled coincident rectangles, preserved every source area, and checked 26 reciprocal pairs. | `does not pair the entire tall wall to half its area` |
| Ran | The original north axis was +15° for a +15° site rotation. | Wrote −15° to EnergyPlus. | `uses the inverse site rotation in EnergyPlus` |
| Ran | The weather-run flag emitted no annual RunPeriod. | Added Jan 1–Dec 31 when weather is requested. The station substitutes Jan 1–3. | `includes a full-year RunPeriod when weather simulation is requested` |
| Ran | The oversized fixture door extended above its host. Station's ten doors fit numerically, yet EnergyPlus reported ten partial overlaps in solar clipping. | Omit out-of-bounds geometry with a warning. Wrote upper-left-first vertices, preserving winding. In isolated runs, canonical ordering alone and a 1 mm threshold offset alone each eliminated all ten warnings. The station adapter uses both and preserves each opening's area. | `reports and omits a door that extends beyond the host` and `starts a flush door at the declared upper-left corner` |
| Ran | Two fixture space IDs differing only by case mapped to duplicate EnergyPlus zone keys. Station names were distinct. | Deduplicate generated names using EnergyPlus's case-insensitive convention. | `disambiguates zone identifiers after EnergyPlus case folding` |
| Ran | A fixture reporting 1000 W sensible cooling yielded 1200 W total without a latent measurement. | Use reported sensible only when latent is absent and record this omission in parser warnings. Heating results in this study use native SQLite. | `preserves a sensible-only cooling report without invented latent energy` |

**Design** — Slab centre uses a fixed 4 °C soil boundary. The 100 mm edge insulation extending 1.2 m is represented by an assumed residual linear transmittance of 0.10 W/(m·K). The negative convective edge load uses the design temperature difference. Its applicability is limited to this constant vortex. The registered insulation's conductivity is a thermal surrogate for rigid below-grade board.

**Ran · P4** — The airflow-network actuator reproduced the integrated opening area for each mechanism. EnergyPlus disables simple infiltration throughout the model when the multizone network is active. The network uses its own exterior cracks for the bay. Its paired closed run isolates call energy, while the support wing's background infiltration differs from the simple model. This is a model-comparison limitation.

**Ran · P5** — The solver integrates the scheduled area, yet a 10-minute zone step spreads a short door passage across the reporting interval. The bifold single-call minimum moved from −21.0 °C at one minute to −10.2 °C at ten minutes. Kept area-time constant and published all three time grids. This is a numerical and model-form limitation; the exported geometry did not change.

**Ran · P5 schedule control** — Enabled EnergyPlus's native `Schedule Value` output and checked its integral against the commanded clear area-time in every simple-model scenario and sensitivity run. The uncovered single bifold call delivered 3,471.85 m²·s on all three convergence grids. The temperature spread therefore persisted with equal delivered area-time.
