# The Sky Ring · Moves №190

Offline model study for Night Works III. The synthetic rooftop floor ring turns around its fixed core; one deliberately misplaced planter passes through a representative perimeter column. The opener starts on the witnessed mid-turn pose. Choose **Rooftop** for the skyline, **Façade** for the screen and ideal fold, or **Play reel** for arrival, strike and the inset repair. `?clip` plays automatically (except with reduced motion). The camera, decorative neighbours and animation never control the proof inputs.

## Compare the checks without conflating them

- **0° and 30° parked:** graph reader verifies each against a rectangular obstacle padded by **2.5 m**; independent planar SAT finds a 2.681925 m gap on the limiting projection. This is scoped to the selected pair, not restaurant fit.
- **Catch, planter radius 13,600 mm:** graph solver supplies a strict overlap at **15°**, independent reader accepts it with an **EMPTY prefix**. A separate graph prefix run proves **0–11.262°** clear. Neither claim is a first-touch bracket.
- **Native `checks.move`, same two boxes:** **11.26281738–11.26373291°** first-contact bracket, ~0.100 mm penetration at the native sample. The standalone closed form gives **11.26331835°** first touch and **18.73668165°** exit by symmetry. Column corner touches the rotating planter's local tangential face first, not planter corner to column edge.
- **Inset, radius 13,300 mm:** proof clears the entire 0–30° requested motion against the named column.
- **Missing bounds:** an explicit guard withholds the answer, despite illustrative geometry still being drawn.
- Check Main's separate schema-3 Stop at contact using `evidence/xcheck.json`; that integration replay was not run here. All xcheck lengths and placements are in mm. Positive z axis with a −15° part yaw; pivot is 13,600 mm out along negative local x.

## Per row for census handoff

| Row | Attach №190? | Evidence and limits |
| --- | --- | --- |
| M182 | Yes, scoped | Existing CHAIN, GEAR, ROLL, WRAP basis remains. Graph proof covers one orthogonal planter/column pair with an ideal ring and 30° stroke. 8.5 m effective-radius perimeter speed 0.0148353 m/s by circumference/time for a declared 1 turn/hour; no slip or traction claim. Concentric 8.0/8.5 m edges make the 500 mm joint constant, within its 450–550 mm fixture band. |
| M183 | Yes, scoped | Existing CHAIN, ROLL, WRAP basis remains. One 3 m slide passes one fixed fin; 160 mm normal gap meets a 50 mm reserve; advancing fin from 300 to 440 mm gives 20 mm (short). One declared 3 m opening of a 6 m bay (50%). Other fins and drives not in the check. |
| M184 | Yes, fold depth only | Existing SPATIAL-ROW Miura fixture basis. Independent pinned spatial-loop reader accepts positive ideal branch over 1–13°, about 292.220 mm at the endpoint (≤300); extending to 19° produces short. Exact-flat 0° is singular in the underlying solver; adjacent moving-panel collision and panel thickness are Not proven. |
| M186 | Optional declared link, not a new proof | Existing E-PLANAR and Pave ND row outside the toy stays intact. The fixture declares ±400 mm translation inside ±450 mm moat. Coupled 3-DOF bearing/yaw is Not proven by the toy. |

The fork's census recount is 348 physics + 12 declared = 360; no catalog edits. The skin is Mutiny UI. Scenic glazing, chairs, adjacent columns, exterior prop lighting and roof structure are not proof bodies. No real site, load case, controls, service-life or installation claim.

## Replay from integrated root

```sh
node packages/bim-script/scripts/write-examples.mjs
node --import tsx tools/nw3-sky-ring/native-qa.mjs > native.json
node --import tsx tools/nw3-sky-ring/qa.mjs native.json graph-catch.json > proof.json
node tools/nw3-sky-ring/build.mjs Sky-Ring-190.html
mkdir -p evidence && cp graph-catch.json evidence/
CHROME_BIN=/path/to/chromium node tools/nw3-sky-ring/browser-qa.mjs Sky-Ring-190.html evidence
```

Graph proof/packet checks: 28 tampered packets rejected, two endpoint reserves, four requirement and premise controls, 2,402 independent discrete comparisons, plus the analytical/native first-contact comparison. Browser replay is offline, exercise Clipboard API and textarea fallback including packet equality, fixture stale, known-clear and unknown presets, default dark/light and mobile width/reduced motion. Physical Safari/iOS and a hosted editor were not run.
