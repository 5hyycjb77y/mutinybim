# The Linkspan · Moves №179

**Start at +0.60 m.** Both parked poses are clear. The 1.50 m lip would have 500 mm of overlap if it could seat, but the ferry knuckle gets in the way. Choose **Knuckle → Replay drop** to see the exact witness. Then change only the knuckle setback, from 320 to 500 mm, and run the check. The full tide × swing box now clears. Choose **Grazing** for the third outcome.

## Run and capture

Base: `claude/moves-answer` at `99672179e7ae3288f2f5247f7e17f70c55f5b9db`. Lane: `codex/moves-linkspan`. No kernel, catalog, dependency or app changes. The HTML is generated, not committed.

From the pinned repository root with its normal dependencies installed:

```sh
node tools/linkspan/build.mjs Linkspan-179.html
node --import tsx tools/linkspan/qa.mjs
# Optional: a locally available Playwright + Chromium, not an application dependency
CHROMIUM_BIN=/path/to/chromium node --import tsx tools/linkspan/browser-qa.mjs Linkspan-179.html evidence
```

Open the file directly. All shaders, drawing primitives, type-independent proofs and readers are bundled. No network requests. Real WebGL 2, with a scaled side section if unavailable. Drag to orbit; double-click to reset. Freight gives three additional close-ups. Editing any slider invalidates the whole prior receipt: rerun explicitly. Station buttons select and rerun in one step. Copy JSON copies precisely the string parsed for replay; a read-only textarea works if clipboard access is denied.

- `?clip`: autonomous 18 s loop. Low seat at 2.1 s, passenger lift and travel at 4.1 s, witness at 9.2 s, high seat at 16.9 s. The jump from high to low is a deliberate editorial cut.
- `?clip&clean`: no text. `?clip&clean&frame=9200`: hold at that millisecond. With a held frame, wait for `window.linkspan.ready`, then call `window.linkspan.frameAt(ms)` to render any time. The renderer uses a seeded scene and a supplied clock, not wall-clock physics.
- The clip interpolates the prescribed tide and approach motion **for illustration**. The three drops use checked stations. Only the individual drop and all-tide collision boxes are proof questions. No tide rate, impact, rollback or first-touch timing is asserted.

## Fixture and decisions for Opus

Synthetic metres and degrees; input settings in integer mm. We kept the brief's lengths and ranges. The shore hinge is at +0.60 m. The prescribed destination is a vertical-only ferry motion, with the stub deck at x = 21 m and the outboard knuckle centre 640 mm above it. The knuckle slider measures from the landing edge to the boss centre. An additional shore rail and lift make a rigid passenger floor feasible over the 5 m tide change. Without a lift a 20 m floor cannot bridge the full range at 1:12 from a single fixed level. No real terminal or physical approval is represented.

All seven entries are already **fully** covered in the supplied catalog. Link each to №179 as an additional example; do not change physics coverage. At the pin, the shared graph census reported 348 fully / 12 declared and M146's individual tier replay Clear → Clear, reader OK. The other six are identified through catalog `statusOf`, not claimed as separate spatial-tier replays. The QA runner checks their current basis.

| Row | Model, limits and result | Basis and link scope |
| --- | --- | --- |
| M136 | 20 m approach + 1.50 × 4.20 × 0.12 m independently hinged plate; 72° fall. Conditional bearing ≥300 mm at every tide. 320 mm boss setback: low and high seat, intermediate collision. | CHAIN, ideal flip-lip kinematics. Not spring sizing. |
| M146 | Prescribed rail and lift, rotunda slew, tunnel tilt, axial extension. Across all tides: squared 1:12 utilization ≤0.669, length enclosed by [15.268,18.332] m within [12,20], angles within [10,30]° and [−6,6]°. | Existing 3D-K / spatial row, rigid tier only. No canopy load, seam or independent screw-jack design claim here. |
| M132 | Door 1: 1.25 m deck + 375 mm level lip; grade ≤1:5, bearing ≥208.8 mm vs ≥180. Separate native torsion walk-down and transfer control met. | CHAIN, CAM, DOF2, ROW-PROOF. The reference control is not a force proof at other bed poses. |
| M134 | Door 2: 2.40 m deck + 300 mm lip; grade ≤1:8, bearing ≥171.6 mm vs ≥150. Separate native 0–5° bellows control clear. | CHAIN, FLEX, DOF2, ROW-PROOF. No pressure or seal claim at every bed angle. |
| M135 | Door 3: 2 m deck stows at 90°, 400 mm telescoping lip within 420 mm. Grade ≤1:8, bearing ≥209.9 mm vs ≥180. | CHAIN, DOF2. Prescribed storage and travel, not deployment clashes or hydraulics. |
| M137 | Door 1: lever rotates to horizontal, throat 300 mm from the pivot. ICC line at x = 1.42 m, 570 mm below bed. Nominal engagement lift 70–470 mm inside 20–520. | CHAIN. Target reach and alignment, not capture or holding force. |
| M138 | Door 2: 320 mm arm on 80 mm shoe rotates upright to tyre tangent. Wheel station shifts 0.30 m per metre bed change. Nominal engagement rail travel 140–260 mm inside 80–380. | CHAIN. Target reach and alignment, not tyre or restraint loading. |

Freight bounds refer to all bed heights 1.00–1.40 m against a 1.20 m dock, not just the five table rows. Door deck horizontal runs are the positive roots of L² − (bed − 1.2)². Landings begin 1.40 / 2.52 / 2.18 m from the door pivots respectively. The alignment limits for M137 and M138 are 1 mm (squared error ≤10⁻⁶ m²). Engagement minima apply at the final target, not the parked zero position.

## Independent read, presets and mathematical control

`engine.mjs` asks the existing native graph solver; `linkspan-witness.mjs` has no imports and reconstructs questions from the independently supplied fixture. Trusted entry points provide native graph, M132 and M134 readers and the repository hash. A normal preset includes 25 graph receipts plus the two reference assemblies. The outer `mutiny.spatial/2` declared seal covers kind, schema, fixture and answers only. The proof has its own seal. Native `mutiny.spatial/3` graph evidence stays unchanged inside. Reading is independent of the solver search and graphics. No renderer trigonometry enters the proof.

| Setback | At +0.60 m | Across −2 to +3 m |
| --- | --- | --- |
| 320 mm · catch | Blocked, strict interior point [21.32,1.95,0.64] m in the ferry frame, fall 49.5° (22.5° above level). EMPTY clear prefix. | Blocked. Low −2 m and high +3 m independently clear with 330.3 and 355.5 mm bearing respectively, rounded. |
| 500 mm · met | Clear, fall 0–72° | Clear over the entire product box. |
| 420 mm · grazing | Not proven, clearance unresolved. Accepted clear prefix only [0,53.066162109375]°. | Not proven, leaf budget reached; verified only [0,36]° × [−2,3] m. Remaining sweep and attained bearing unknown. |

The 80 × 240 × 80 mm knuckle is checked in full. A narrow interior plug, 0.30 × 200 × 0.30 mm, is centred 0.20 mm inside its near and lower faces, allowing a native centre-point probe to witness shallow overlaps. The full pair is still required to clear; an interior hit is a hit on the real boss. In the default catch, the **full boss centre** itself is the witness. No cabin, handrail or other unlisted pair inherits this clearance.

The QA oracle uses **Euclid, Elements I.47 (Pythagorean theorem)** and the planar rotation matrix, independent of the graph. Write X = √(20² − (h − 0.60)²), the lip pivot's x position. The horizontal overlap **if seated** is X + 1.50 − 21. For setback s, the radial margin is

```
hypot(21 + s − 0.04 − X, 0.60) − hypot(1.50, 0.12).
```

The knuckle overlaps the plate in width. The angle to its nearest corner minus atan(0.12 / 1.50) lies strictly within the swing for this fixture. Positive margin excludes a hit; negative margin places a nearby interior point inside the rotating plate. At 420 mm and +0.60 m, 1.38² + 0.60² = 1.50² + 0.12²: exact nominal tangency. It is not a strict separation or an interior-contact witness. The independent calculation never overwrites an inconclusive native verdict.

For the gangway put d = h − 0.60. Shore pivot [6 + 0.65d, −11.5, 4.7 + 0.60d]; ferry door [21.6, −5.5, 4.1 + h]. Thus plan run = hypot(15.6 − 0.65d, 6), rise = 0.40d. The proof checks squared (12 × rise / run) ≤ 1 and isolates the yaw and tilt roots; QA compares with an independent hypot and atan2 calculation.

## Verification on this return

- Node 24.24.0, one local run: catch / met / grazing solve + read 302.5 / 395.5 / 378.0 ms; separate replays 84.7 / 101.2 / 114.1 ms. Not a cross-machine speed claim.
- 32 tamper trials rejected, including 30 with repaired outer seals. Raw fixture, abbreviated prefix, clipping, altered target, removed evidence, forged contact and native inclusion controls are in `qa.mjs`.
- All 2,727 selectable tide × setback combinations replayed (101 × 27). **1,806 Clear, 904 Blocked, 17 Not proven. No wrong definitive calls** against the radial control. The 17 comprise one exact tangency and 16 true shallow overlaps (0.825–2.234 mm negative radial margin, rounded) the native budget could not certify. Do not treat them as Clear. The evidence JSON names each. Independent comparison also covered 41 bed values and 2,802 bound checks.
- Chromium 143 / software WebGL 2: 31 checks, offline file entry, seven views, 390 px desktop emulation, stale and recheck, no-WebGL fallback, live clip, stills, same-runtime frame replay and exported receipt replayed in Node. Clipboard grant and denial used controlled shims. No physical phone, hosted app, production integration, field test or full monorepo suite claimed.
