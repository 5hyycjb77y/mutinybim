# Moves · round 20 · spatial mechanisms

The integration branch is `codex/moves-3d-round20` on the 5hyycjb77y fork. Its base is `claude/moves-answer` at `2926e0c379290be18cf8245efca75f37a0a5d507`. The census remains unchanged for Opus. Mike retains DCO sign-off.

## Census recommendation

**33 of the 35 requested rows** have a checked rigid-motion interpretation. Hold M146 and M147 for FLEX-PAVE. Also hold M256, a related row outside the list, for CAM-FORCE. M225 has two drivers in the corpus. It does not require DOF3+.

Use the same narrow interpretation as the catalog's PAVED_CHAIN decisions. Each recommendation applies to the kinematics and readings listed below. Independent actuator settings, rigid parts, specified assemblies and ideal transmissions are assumptions. Give these entries row-specific decisions. Keep broader capability flags open where they imply arbitrary paths, collision between moving bodies, or general loop and transmission solvers.

The production census contains no fixture dimensions. All dimensions here are synthetic. **Every default fixture returned Clear, every declared requirement was met and the independent reader accepted all 36 witnesses.** The three holds also have useful rigid results. Those results say nothing about the remaining flex or force requirements. This is a motion check, with no load rating or safety certification.

The table gives the actual drivers, tested scope and decision. T denotes driven spatial frames, N denotes planar trees with lifts and S denotes one specified loop assembly. The fixture for each T or N example is selected by its row ID. The S fixture is selected by its model name. Distances use metres, angles use degrees and squared distances use m².

| Row | Model | Scope checked over the full declared box | Decision |
|---|---|---|---|
| M087 | N · 3 | Mobile scissor lift. Aisle travel, heading and three tied stages. Deck and rails against post and beam. The arm guard only proves clearance. | Covered |
| M088 | T · 4 | Rolling base, geared slew, luff and two-part cable extension. Boom and level basket against slab. | Covered |
| M089 | T · 5 | Rolling base, geared slew, luff, knuckle and extension. Both arms and counter-rotated basket. | Covered |
| M097 | T · 2 | Trolley on a circular monorail arc and an independent plumb two-part fall. Hook block. | Covered |
| M098 | T · 3 | Jib slew, no-slip trolley and independently reeved hoist. Hook block. | Covered |
| M100 | T · 3 | Geared slew, rolling trolley and compensated payout. Jib, car and load against roof. Load underside strictly above roof. | Covered |
| M101 | T · 3 | Geared slew, luff and plumb hoist. Boom and suspended load. | Covered |
| M102 | T · 5 | Truck travel, geared slew, luff, telescope and plumb hoist. Boom and load. | Covered |
| M104 | T · 4 | Roof-car travel, slew, luff and hoist. Boom and gondola load. | Covered |
| M107 | T · 4 | Roof car, slew, symmetric parallelogram opening and hoist. Equal mirror links reduce to a moving tip. Gondola only. | Covered |
| M128 | N · 4 | Parking tower aisle, lift, turntable and shuttle. Carriage, platen and loaded tray against beam and rack. | Covered |
| M142 | T · 4 | Travel station, independent steer pivot, mast tilt and reeved fork lift. Check hub and forks at stations. No driven-route claim. | Covered |
| M146 | T · 5 | Travel, rotunda slew, tunnel tilt, extension and screw jack. Rigid cabin only. | Hold · FLEX-PAVE |
| M147 | N · 3 | Skid translation in two directions and yaw. Rigid plate against stop. | Hold · FLEX-PAVE |
| M184 | S · 1 | One rigid Miura vertex, positive folded branch. Out-of-plane fold depth. | Covered |
| M186 | N · 3 | Seismic bearing plate translation and yaw against stop. | Covered |
| M209 | T · 2 | Disc rotation and translation. Hot and cold circular port pairs each checked shut by squared centre separation. No flow-rate result. | Covered |
| M225 | T · 2 | Full hub turn and independent axial collar. Three radial vanes with a constant-lead pitch cam. | Covered |
| M244 | T · 2 | Powered dog and free carrier at independent positions on a helical rail. No engagement or release sequence. | Covered |
| M246 | T · 6 | Six local geared rotations about z, y, y, x, y, x. Link and tool boxes against slab, tool centre height. | Covered |
| M247 | N · 4 | SCARA shoulder, elbow, vertical quill and wrist. Two arms, shaft and offset tool against bench and screen. | Covered |
| M249 | S · 3 | Delta with three independent crank angles in [−1, 1] and parallel forearms. Height on the lower assembly. | Covered |
| M250 | S · 6 | Stewart with independent leg lengths within 0.1 mm of three 1 m and three 1.25 m lengths. Height on one local assembly. | Covered |
| M251 | T · 3 | Geared swivel, screw lift and radial slide. Gripper height and clearance. | Covered |
| M255 | T · 5 | Three screw slides and two trunnion rotations. Stock and spindle against slab, squared span between tool tip and stock datum. No cutter engagement result. | Covered |
| M256 | T · 2 | Additional catalog row. Swing and coaxial plunge only. | Hold · CAM-FORCE |
| M280 | N · 4 | Guided forklift aisle station, offset, heading and fork lift. Truck, mast and loaded forks against beam and bollard. | Covered |
| M281 | N · 4 | Guided scissor deck with travel, heading, one tied stage and roller transfer. Chassis, guard, deck and crate. | Covered |
| M290 | T · 2 | Carried vertical pivot and horizontal fold. Gate and panel boxes against slab. | Covered |
| M292 | T · 2 | Independent crossing hinge axes for gate and leaf. Both pieces against slab. | Covered |
| M305 | T · 2 | Cylindrical sleeve turn and slide with a linked tablet fold. Writing surface. | Covered |
| M317 | T · 5 | Shoulder, elbow, equivalent post rise, screen tilt and pivot. Screen envelope only. Spring force is separate. | Covered |
| M333 | S · 1 | Orthogonal equal-arm Sarrus, outward branch. Deck height for 30° through 60°. | Covered |
| M347 | S · 1 | Six ideal ball centres in the bisector cage of a Rzeppa joint at 40° bend. Signed input plunge through a full turn. Cage actuation, boot and forces excluded. | Covered |
| M350 | T · 2 | Carrier C and difference D, equal bevel outputs C±D and carried spider spin −2D. Flanges and planet pin. | Covered |
| M360 | N · 3 | Flat stage translating in x and y and rotating in plan against stop. | Covered |

## Integration and limits

- `2eb1cf8` adds `paveTier`, `checkTierWitness`, `tierFixture`, `towerCrane` and `tierPoseAt`. T supports up to 12 independent drives, 64 frames, 40 binary splits per path and 8192 leaves. Rigid rotations are right-handed local principal axes. P slides, gear ratios, lead screws, rolling, compensated reeving, plumb drops and linear pitch cams have explicit laws. This is a separate solver. The scripted `carried.ts` contract and its intentional refusals are unchanged.
- `9380631` adds `paveNd`, `checkPaveNdWitness` and `paveNdFixture`. N uses 1–12 independent R/P/L drivers, up to 4096 roots, 12 levels per driver and 16384 leaves. A request may be a sub-box. Whole-box travel and a sub-box row can disagree. A scissor lift driver uses dimensionless tan(θ/2).
- `7982d3f` adds `checkSpatialLoop`, `checkSpatialLoopWitness` and `spatialLoopFixture`. S uses three analytic reductions and two parallel robot equation systems. Both parallel models require one Krawczyk inclusion and an infinity-norm contraction over the entire assembly before any limit subdivision. The independent reader differentiates the equations again using dual numbers. At most 256 leaves. Other assemblies, general spatial loop graphs, joint cones, forces and body clearance remain outside these readings.
- `121688d` extends only the existing `SpatialKind` type union and the package exports. No existing solver, checker or catalog definition changed.
- `b80dd98` adds the offline page sources and a sequential replay command in PLAY.

Every new reader has zero imports. The four SHA-256 seals follow `mutiny.spatial/2`. The declared digests identify the question and reported answer. Tree layout, stored enclosures, preconditioners and failure locations belong to the stored seal. Trig uses reduced series with an explicit remainder, with outward rounding in the proof. T uses world-axis separation against static boxes and strict centre penetration. Grazing and inconclusive cells can remain unknown. The verified T prefix is in left-first tree order. It is neither a path nor a fraction of volume. N reports exact integer volume units. S reports closure separately from its limit row. In every case the reader can accept a genuine unresolved result.

## Tideglass and replay

From the repository root with locked dependencies installed, run the following commands.

```sh
node PLAY/build-moves.mjs /tmp/Tideglass-Moves.html
node --import tsx PLAY/check-moves.mjs /tmp/moves-witnesses
node_modules/.bin/jest --runInBand --runTestsByPath packages/bim-lint/__tests__/tier-pave.test.ts packages/bim-lint/__tests__/pave-nd.test.ts packages/bim-lint/__tests__/spatial-loop.test.ts
```

Open the built page offline. The machine selector switches between six editable examples. Each row below lists the settings in slider order. The JSON fallback is the exact string parsed by the reader. Slider edits flag the old result as stale and disable copying until the new check. The drawings are schematic. They never participate in the proof.

| № | Machine and controls | Met | Witnessed failure | Not proven |
|---|---|---|---|---|
| 80 | Crane · roof m, payout m, slew ±°, depth | 4, 6, 30, 6 | 6.4, 6, 30, 6 | 4.7, 6, 30, 6 gives a two-cell clear prefix. Depth 0 gives EMPTY. |
| 81 | SCARA · bench m, minimum quill m, level | 0.03, 0.12, 2 | 0.55, 0.12, 1 | 0.04, 0.12, 0 |
| 82 | Sarrus · ceiling m, start °, end ° | 0.95, 30, 60 | 0.7, 30, 60 | 0.95, 0, 60 |
| 83 | Mill · minimum span² m², screw ±°, depth | 0.002, 1800, 4 | 0.2, 180, 4 | 0.04, 1800, 0 |
| 84 | Arm · minimum height m, motor ±°, depth | 0.6, 30, 4 | 2.8, 20, 4 | 1.8, 30, 0 |
| 85 | Stewart · upper stop m, strut spread ±mm | 1.001, 0.1 | 0.999, 0.1 | 1.001, 5 |

The replay writes one JSON witness per machine plus 19 preset witnesses and `timings.csv`. Preset suffixes 0 through 3 mean met, failure, not proven and empty, respectively. The CSV reports independent milliseconds for solving with seals and reading the parsed receipt. One sequential pass on Node 24.22.3 in Linux covered 56 leaves. Median solve time was 1.241 ms and median read time 2.229 ms across 36 defaults. Totals were 74.0 and 95.9 ms. These are small fixture timings including first calls, with no large sweep.

## Verification and open gates

- 163 new Jest cases passed in 7.235 s. The three readers rejected 81 re-sealed alterations (30 T, 26 N, 25 S) and 12 direct digest edits. Three additional checks rejected stale inputs. Benchmarks include the two-part crane fall, six-axis product of rotations, screw lead, differential, SCARA, symmetric scissors, Miura geometry, Sarrus height, bisector ball centres, sphere intersection and Stewart inverse lengths. References appear beside the tests.
- 43 existing readings and spatial digest cases passed in 14.545 s. A broader 12-suite regression run was stopped to keep probes short. No complete legacy or repository-wide Jest result is claimed.
- The packages TypeScript check and lint of the changed sources passed. No development server, live MCP, Showcase, PR or upstream changes. The fork did not include the private WORKSHOP-DESIGN trail or an earlier PLAY page. This page follows the supplied checklist and repository theme.
- Headless Chromium checked all 19 presets and slider edits at 1440 × 900 in light and 390 × 900 in dark, with networking disabled, no page or console errors and no horizontal overflow. The clipboard test captured the payload and compared it with the selected fallback. Browser policy blocked direct file navigation, so the test loaded the built HTML bytes into an offline document.
