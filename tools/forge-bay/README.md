# The Forge Bay · Moves №177

**Choose Catch, then Run transfer.** The two ends of the lift both pass the 300 mm check. At 11 s, the crane switches to a close view of the exact counterexample inside the parked jib. Try reducing the cone to 2° and checking again. Select any check to visit its machine. Drag to orbit, wheel to zoom, or double-click to reset. The time slider is a viewer; scrubbing never extends the proof.

This is a standalone, synthetic night shift at a slipway toolroom. Open the generated HTML directly in a browser. The plate, structure, stencils and light maps are generated locally. WebGL 2 gives the 3D view; without it there is a simple XY plan and the same solver and receipts. No fetch, service worker or user account. No in-editor integration or field approval is implied.

## Integration

- Proposed private branch: `codex/moves-forge-bay` from fork `claude/moves-answer` at `99672179e7ae3288f2f5247f7e17f70c55f5b9db`. The handoff is add-only; no commits, sign-off, upstream PR or push.
- Apply the accompanying patch once **or** copy this source folder to `tools/forge-bay`. Do not apply both. The HTML and evidence are outputs, not required repository files. No index, kernel or census changes. Opus owns integration, including the seven optional toy links listed below.
- From the repository root, with its existing dependencies:

```sh
node tools/forge-bay/build.mjs forge-bay.html
node --import tsx tools/forge-bay/qa.mjs forge-bay.html forge-evidence --node-only
node node_modules/typescript/bin/tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --strict --noUncheckedIndexedAccess tools/forge-bay/*.ts
node node_modules/eslint/bin/eslint.js tools/forge-bay/*.ts tools/forge-bay/*.mjs
```

For the **full** QA pass, omit `--node-only` on a host with Playwright installed and a Chromium browser available. `CHROMIUM_BIN` can point to an existing browser executable. Node's module search path may supply Playwright; it is not a new project dependency. The gate opens the actual local HTML, exercises controls, compares every preset's wire to Node, tests denial and success using clipboard stubs, and writes the JPEGs and JSON report. Image hashes are for the specific browser run, not cross-platform goldens.

For a clean six-second press loop open `forge-bay.html?clip`. Set `?clip&frame=3.18` to freeze a timestamp **in seconds**, or request `frame=i/fps` (pass the computed number). The screw reaches full travel at 3.00 s. The camera, sparks and heat haze use the same clock. All animation runs from RAF and high-resolution time. Without a timestamp, the ordinary view respects reduced motion; the explicitly requested reel plays on its own.

## What was built

The 30 × 18 m bay has 400 mm square columns on 6 m bays and rails at 9 m. Positions below use metres in a right-handed Z-up frame. The fixtures keep the requested dimensions. The origins, schedule, 500 mm hook reserve, station clearances and transfer stand were chosen for this model. Side cranes work in separate windows; the hot stock on the screw press is a separate specimen. A transfer is not a simulated pour, and the machine does not run through the witnessed counterexample by default.

| Link to №177 | Existing basis at round 26 | Question exercised in this toy | Result |
|---|---|---|---|
| M096 | Paved chain; bridge, trolley, hoist | Three prismatic drivers, continuous lift and diagonal traverse; separate endpoint, boom-toe and hook-height checks | 2° clear; 6° blocked at 11 s; 4.63° not proven. Hook 700 mm ≥ 500 mm in presets. |
| M097 | Tier spatial row, arc and independent two-part fall | World-aligned die on R 4 m track, 0–100°, payout 2–5 m; all driver combinations | Clear, underside > 2 m. |
| M098 | Tier spatial row, slew + trolley + hoist | 1:2 slew, roller radius 0.25 m, two-part fall. Payload against declared neighbours for 96–180°, inside 0–270°; reach ≤ 5 m | Clear for die change. The parked boom is the other lift's obstruction. |
| M099 | Paved chain, R/R/plumb | Two arms, 3 m and 2.5 m, driven along two straight joint-space legs with independent fall | Clear, underside > 1.5 m. |
| M265 | Direct P and stop | Forming ram travels 420 mm ≤ 450 mm; face stays above 1.05 m bed | Met. |
| M266 | Two-command chain | Common stroke 200 mm and nonnegative right-cylinder lag, over a 3 m bed. Differential ≤ 0.5 mm | 0.2 and 0.5 mm met. 1.2 mm lag short. No backgauge or rolling-drive proof. |
| M267 | Helical chain | 2.2 m nominal flywheel, 120 mm/rev helical spindle; nonrotating follower. 560 mm command before the 600 mm stop | Met at 4⅔ turns, 40 mm nominal reserve. Axial position at closure within ±1 µm, not a solid-contact or force test. |

`tools/mechanisms/catalog.ts` reports all seven already covered. The base graph-census hand list compares M096 and M099 as paved-chain examples and M097/M098 as tier examples. Its two blocked chain fixtures are **not** the new bay. M265–267 are catalog entries, not extra graph-census results. These proposed links show a scoped use of each mechanism, not new physics or a change to the total.

## Replay and analytical controls

- The hook starts at (3, 3, 5.6), rises to 6.8 m in 2 s, translates to (23, 13) by 14 s and holds or lowers for 2 s. The hook limits are X 2–28 m, Y 2–16 m and Z 0.5–8 m. The nominal head datum is 6.1 m, not a claim that the pot passes above the whole press. At hook 6.600 m the outward interval straddles the equality; that check stays unknown.
- The upright cylindrical pot has radius 0.8 m and height 1.8 m. A 2 m bail pivoting through θ displaces it by **at most** 4 sin(θ/2) m. This is the circle chord identity (bisect the isosceles triangle at the pivot). Native interval inflation proves separation for any permitted azimuth. The 300 mm end tests use a further 0.3 m. Merely touching the inflated envelope is **not** evidence of collision.
- The mast centre is (23.43, 9.48). The nearest corner of the 5 m parked jib toe is (18.43, 9.64). The vector from the hook at 11 s is (0.43, −0.86), perpendicular to the (20, 10) traverse. By orthogonal projection and Pythagoras (Euclid, *Elements* I.47) the exact plan distance is √(0.43² + 0.86²). Vertical ranges overlap throughout 0–8° at this pose. The closed-form benchmark for that obstacle alone is therefore **distance − 0.8 − 2 sin θ**. At 4.63° the nominal margin is about +0.068 mm but the outer-ball control is about −0.064 mm. Native paving stops at depth 10 with clearance unresolved. The benchmark does not override it.
- For a counterexample a separate native request fixes the hook at (18, 10.5, 6.8) and shifts the pot in direction (1, −2)/√5 by 2 sin θ horizontally, raising it by 2(1 − cos θ). The reader requires a point strictly internal to both the cylinder and a 10 × 10 × 40 mm subsolid of the boom nose. The visible mark is centred at (18.436, 9.634, 3.9). The included 5° witness is admissible in every cone up to 8° whose limit is ≥ 5°. The larger cone can always choose the same pose. **11 s is not the first-contact time**. In the 6° preset the verified clear prefix ends at 10.8125 s; at 4.63° it ends at 10.91796875 s. An accepted single-pose contact may have an EMPTY clear prefix.
- For M267 the closed form is the lead definition in the supplied fixture: 560 / 120 revolutions, or 1680°. For M266 the two ram heights differ by the declared lag. The QA script compares each law with native evaluated joint origins at 101 stroke settings, independently of interval replay. Sliders, Three.js geometry, eased animation and sampled controls are not evidence for clearance.
- `model.ts` authors ten graph requests and two tier fixtures. `receipt.ts` calls the existing solvers and replays the serialized JSON against questions reconstructed from the current controls. No solver or new geometric checker is shipped. Native `joint-graph-witness.ts` reads its stock `mutiny.spatial/3` records; `tier-pave-witness.ts` reads stock `mutiny.spatial/2` records. Both are zero-import readers. The scene wrapper `moves.forge-bay/1` is not an additional kernel schema. Its declared digest covers the fixture, question digest and answer, not cell trees. A separate storage digest binds the entire packet. Neither is a signature. Copy JSON returns the exact checked wire. To replay an exported packet offline with the source, use the following with independently known controls, not controls trusted from that packet:

```sh
node --import tsx -e 'const {replay}=require("./tools/forge-bay/receipt.ts");const r=replay(JSON.parse(require("node:fs").readFileSync("forge-evidence/forge-catch.json","utf8")),{swing:6,lag:0.2,drop:6800}); console.log(r.status==="ok" ? r.receipt.answer : r.reason);if(r.status!=="ok")process.exitCode=1'
```

**Scope:** the load proofs cover the declared solids only: slab, columns, three machine boxes, hearth, transfer stand, die rack, mast, plus the parked boom for other cranes. No simultaneous activity, hooks or slings as colliding solids, truss clearance, tool racks beyond the declared one, self-contact, pendulum dynamics, pressure, braking, compliance, friction, forming loads or material response. No installation, lifting or safety verdict. The glow and flash are illustrations.
