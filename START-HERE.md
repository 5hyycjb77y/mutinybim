# The Linkage Workshop

**Start with № 113, A lantern finds its way.** Open `Linkage-Workshop.html` from the return packet in a modern browser. Choose the lantern, press **Ask Moves to prove**, then play or drag the timeline. Everything runs locally. No server, account, network or build is needed for the workshop.

A 400 mm lantern starts at (−2.5, 0) m. The direct crossing meets the tower. The search finds three straight legs via (−2.5, 2.086) and (2.5, 2.086) to (2.5, 0). The reader checks the entire corridor with ±20 mm allowed independently on each rail. Add the departure post with **Witnessed failure**. Now even the start is blocked. **Not proven** makes the tower longer. A failed route search leaves open the possibility of another way through.

Try **Build a linkage** at the foot of the page. Add hinges or slides, set a ceiling and load the design. This small builder checks tip height over a driver box. The picture follows one diagonal. Edit the JSON for the full graph language, including branches, closures, solids and tested pairs. Editing clears the old result. **Save proof JSON** exports the accepted receipt. **Copy JSON** copies the question, with a selectable text fallback.

| Study | What to try | Proof boundary |
| --- | --- | --- |
| № 110 · The folded tide | Lower the deck ceiling through 0.866 m. | Orthogonal hinge packs and the selected assembly. Deck height only. |
| № 111 · The lantern keeper | Raise the floor under a six-axis arm. | Listed links against the raised floor along a quadratic path. |
| № 112 · Three notes in brass | Set the stroke limit exactly at the high dwell. | Hermite rise, high dwell, return and rest. Marginal enclosures may stay unresolved. |
| № 113 · A lantern finds its way | Compare the three-leg corridor with a blocked departure. | Declared bodies and tolerance tube. No general proof of disconnection. |
| № 114 · A load above the breakwater | Change the declared allowance around the hanging load. | Staged straight travel, bevel-driven boom, plumb load, three body pairs and a supplied guide limit. |

## What landed

The new `mutiny.spatial/3` joint graph sits alongside the previous readers. No old receipt was reinterpreted. The public entry points are in `@permitzip/bim-lint`. For scripts, use `checks.jointGraph(request)`. See `packages/bim-script/examples/lantern-crossing.ts` for a complete executable question. Lengths in the graph are metres, rotations are degrees and the receiving drawing uses millimetres.

- **G1** stores a frame forest and extra equality edges. It supports R, P, C, U, S, H and E, fixed mounts and a plumb attachment. Square implicit systems use interval dual numbers, strict Krawczyk inclusion, a seed assembly and checked face inclusions. Relative rotation closure works across an absolute half-turn. Declared spherical and planar reductions must pass structural checks. The five spatial examples include a higher-pair groove model for Rzeppa.
- **G2** compares convex supports in a local frame below the lowest common ancestor. The receipt names the tested pairs and adjacency policy. A strict gap clears a cell. Collision needs a point strictly inside both actual solids throughout a cell or at a checked setting in an explicit box. Contact of inflation bands alone is inconclusive.
- **G3** restricts Bernstein control polygons to each time interval and includes componentwise tolerance. Each segment takes one time unit. Search tries a direct corridor and ranked one-axis detours. Only a proved endpoint obstruction can block reachability. Branch joins are checked across segment boundaries too.
- **G4** adds signed gear and bevel ratios, interval lash, screws, one-dimensional rolling, analytic and Hermite cams, and external tangent lengths for an open belt on two parallel sheaves. The tension interval is supplied. General multi-sheave routing and surface rolling remain outside the graph language.
- **G5** supplies per-cell inflation and external requirements. The crane uses stubs for the load allowance and guide travel. It proves geometry for the stated program only. No steering, force, stability or elastic response is inferred. The separate IFC entry point binds an independent question and receiving GlobalIds and checks both directions of a vertex comparison at the initial verified pose. It currently needs one bounded convex polyhedron per body. The STEP test uses synthetic carriers and separately supplied receiving solids.

## How to read the answers

Clear covers the whole declared question, including every stated uncertainty. Blocked identifies a witnessed collision or a violated requirement. Not proven preserves the checked prefix and a reason. A receipt accepted by the reader can have any of the three verdicts. Never use an animation sample as proof. Unlisted geometry is outside the question.

`solveGraph` proposes the proof. `readGraph(receipt, expectedQuestion)` replays it from data. `inspectGraph` reports checked cells and reading bounds. On a stopped multidimensional box, consult the cell list for the actual prefix. The displayed range is deliberately conservative. The standalone 819-line TypeScript reader has no imports and uses no host transcendental functions. Search also uses its interval evaluator, so a defect in that common arithmetic could affect both. Tests compare older engines, change geometry, switch branches and tamper with witnesses. This is a research implementation.

## Reproduce

From the unpacked packet, with Node 22 or later, run these commands.

```sh
shasum -a 256 -c SHA256SUMS
node Replay.mjs
node Replay.mjs evidence/custom-proof.json
```

The second command rechecks all 58 census receipts, 15 workshop presets and the custom design. For your own files run `node Replay.mjs saved-proof.json original-request.json`. The optional second file binds the proof to a separately supplied question. Without it the reader checks the embedded question only. `Reader.mjs` is a standalone transpilation of `joint-graph-witness.ts`. The CLI handles files.

The Git bundle requires commit `81328fbe41e381f00d38131bef044a8f80c42812`. From a repository containing that commit, `git bundle verify /path/to/Moves-General.bundle` checks the prerequisite. `PIN.txt` gives the exact local tip. Nothing was pushed. No integration branch, package manifest, lockfile, parallel mechanics lane or catalog was changed.

In the checkout with its existing dependencies, run these commands.

```sh
npm run example -- lantern-crossing
node --import tsx tools/mechanisms/graph-census.ts
node --import tsx tools/mechanisms/tideglass/benchmark.ts
node tools/mechanisms/tideglass/build.mjs dist/Linkage-Workshop.html
```

Both benchmark commands also accept `--receipts` for a JSON object keyed by study. The default census exits unsuccessfully on a missing replay, a changed comparative verdict, a new unresolved study, divergent counts or a timing cap. Run `npm run demo` for the native Showcase drawing and search for **G-441**. It illustrates this script input in plan. Changing its parts does not update the script's declared solids.

## What remains open

All 36 spatial entries agree on their exercised questions. The 50 comparisons below also include ten paved chains, the swing clamp, two Cardan questions and the barrel cam. Eight paved-chain settings are new synthetic examples run in both engines. They establish agreement on those inputs only. For the single Cardan, the bore clears and the speed band fails. The combined question is Blocked.

Eight narrower studies retain their old basis. M084 omits rail contact and forces. M204 omits pressure and sealing. M222 omits elastomer behavior. M258 omits clamp handoff. M260 omits jaw grip. M271 omits roller handover and dwell locking. M272 omits proof of spring seating. M354 omits self-locking. The strict and compose totals already matched on this base. The work does not authorize retiring any hand list or marking a general need built.

Next I would connect the two external hooks to independently checked upstream results, exercise contact handoffs on the indexer and pick lever, then add multi-axis detours and interval refinements for slow Cardan and origami cells. Keep the old and new questions side by side until each scope agrees.

See `GENERAL-CAPABILITIES.md` for the contract and `DECISIONS.md` for the design choices.

## Checks on this Mac

- **349 Jest tests passed in 18 suites** in 430.5 seconds. This includes the old paving and spatial regressions, catalog, graph and atlas, Script API declarations, Showcase and six IFC suites. The six IFC suites also passed separately after the missing-question and duplicate-ID checks. See the two Jest logs. Jest printed its configured force-exit notice.
- All 31 generated documentation files were current. Type checks passed for the monorepo, mechanism tools, workshop engine and benchmark. The later moving-pair benchmark also passed the mechanism type check.
- **74 receipts replayed identically** in Node and Apple JavaScriptCore, including stop reasons and verified prefixes. Enlarging the tower in an unchanged route proof led to rejection of its separating plane. To repeat the second runtime check on this Mac, use `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -m Replay-JSC.mjs` from the packet folder.
- The isolated live Showcase and MCP servers ran on localhost ports 32179 and 33179. The server exposed ten core tools. All ten searches found the graph example after adding the backlash term. The example reported Clear. A test variant created a level conditional on that result, applied the preview, and read the level and G-441 route mark back. The temporary model was in memory. Both servers were stopped. This checkout has the requested answer base only, with no `origin/main` ref to compare.
- Chrome opened the actual Showcase sheet and all five workshop stations. All 15 presets gave the expected verdict and an accepted check. Playback, reset, editing, stale results, manual copy fallback, adding and removing links, proof download and an edited ceiling were exercised. The 390, 812 and 1440 pixel checks reported zero horizontal overflow and no page or console errors. Screenshots and logs are under `evidence/` in the packet.
- The timings below are local runs, including normal system load. The 7.29 second census and the 430.5 second Jest suite are different workloads. The largest measured workshop run was 218.46 ms in the fixture benchmark and 231 ms from clicking the browser control.

For a local editor review from the checkout, run the following command and search the project browser for G-441.

```sh
cd "$(git rev-parse --show-toplevel)" && BIM_DEV_PORT=32179 BIM_DEV_BIND_HOST=127.0.0.1 npm run demo
```

The six moving-pair cases below are separate from the row census. Run `node --import tsx tools/mechanisms/graph-pairs.ts` to repeat them. Each case also checks that replacing one collar with a 10 m sphere invalidates the old separator.

## Moving pair check

Two extra spherical collars of radius 10 mm on separate moving frames. The only collision question is this pair. Existing graph constraints and readings remain in force. These test pieces are synthetic. This benchmark does not extend any catalog claim.

| Fixture | Frames | Verdict | Leaves | JSON bytes | Solve ms | Replay ms |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| sarrus | 1, 4 | clear | 47 | 30757 | 91.46 | 28.63 |
| origami | 1, 5 | clear | 216 | 88115 | 906.92 | 153.51 |
| rzeppa | 0, 3 | clear | 8 | 10131 | 59.36 | 12.38 |
| delta | 4, 6 | clear | 1 | 2197 | 1.45 | 0.83 |
| stewart | 2, 3 | clear | 1 | 3056 | 1.54 | 0.91 |
| M246 | 1, 5 | clear | 1 | 1903 | 0.31 | 0.24 |

## Tideglass replay timings

One run per preset. Time covers fixture generation, solve, JSON replay and verified range inspection. Playback samples are outside the timer.

| Study | Verdict | Reader | Verified cells / total | Proof bytes | ms | Stop |
| --- | --- | --- | ---: | ---: | ---: | --- |
| № 110 · The paired lift | clear | ok | 47 / 47 | 30238 | 152.07 | — |
| № 110 · The paired lift | blocked | ok | 26 / 57 | 37125 | 218.17 | limit |
| № 110 · The paired lift | not_proven | ok | 53 / 55 | 35033 | 218.46 | unresolved: height maximum |
| № 111 · The saltglass wrist | clear | ok | 1 / 1 | 2565 | 2.26 | — |
| № 111 · The saltglass wrist | blocked | ok | 8 / 37 | 7929 | 44.05 | contact |
| № 111 · The saltglass wrist | not_proven | ok | 0 / 1 | 2583 | 1.11 | clearance unresolved |
| № 112 · The singing barrel | clear | ok | 4 / 4 | 1221 | 2.31 | — |
| № 112 · The singing barrel | blocked | ok | 4 / 17 | 2926 | 10.52 | limit |
| № 112 · The singing barrel | not_proven | ok | 6 / 64 | 8627 | 37.91 | leaf-budget: unresolved: stroke |
| № 113 · The night crossing | clear | ok | 3 / 3 | 978 | 3.38 | — |
| № 113 · The night crossing | blocked | ok | 0 / 32 | 4731 | 4.98 | contact |
| № 113 · The night crossing | not_proven | ok | 4 / 22 | 3284 | 25.05 | clearance unresolved |
| № 114 · The high-water crane | clear | ok | 22 / 22 | 5529 | 36.15 | — |
| № 114 · The high-water crane | blocked | ok | 0 / 2 | 1638 | 2.52 | limit |
| № 114 · The high-water crane | not_proven | ok | 30 / 35 | 7901 | 53.54 | clearance unresolved |

## Joint-graph census and replay

Graph time includes a solve, JSON round trip and independent replay. A dash in the old column means there is no directly comparable older question. The old basis stays in force. The ten paved chains compare the same geometry in both solvers. Eight are new synthetic settings. Cardan comparisons include the old independent speed and phase rows in the verdict.

- Rows in the named hand lists: 58
- Row fixtures replayed by the graph reader: 58
- Matching comparisons on the stated questions (including synthetic settings): 50
- Timed corpus including earlier engines and recount: 7.29 s. Slowest graph and replay: M346 at 2420.93 ms.
- Legacy strict counts: 329 fully, 8 declared, 22 partly, 1 not
- Legacy compose counts: 329 fully, 8 declared, 22 partly, 1 not
- Strict and compose totals match on the current catalog: yes
- The catalog counts remain legacy hand-list results. They do not establish general graph coverage until the entire required row corpus is exact and reader-verified.

### Row table

| Row | Mechanism | Lists | Fixture source | Old verdict | Graph verdict | Reader | Old ms | Graph ms | Comparison | Remaining gap |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: | --- | --- |
| M084 | Inclined curved-rail stairway platform lift | TIER_3D, JUDGED_3D | Curved rail with constant pitch. No roller contact or drive forces. | — | clear | ok | — | 0.16 | new kinematic study | Old basis retained |
| M087 | Multi-tier self-propelled mobile scissor lift (MEWP) | SPATIAL_COVERED | ND fixture | clear | clear | ok | 2.08 | 99.12 | same verdict | Covered for this question |
| M088 | Telescopic straight-boom aerial lift (MEWP) | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 1.90 | 2.44 | same verdict | Covered for this question |
| M089 | Articulating knuckle-boom aerial lift (MEWP) | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.47 | 0.96 | same verdict | Covered for this question |
| M096 | Top-running double-girder overhead bridge crane | PAVED_CHAIN, TIER_3D, JUDGED_3D | paved chain fixture | blocked | blocked | ok | 660.84 | 0.97 | same verdict | Covered for this question |
| M097 | Underhung monorail trolley hoist | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.23 | 0.29 | same verdict | Covered for this question |
| M098 | Floor-mounted pillar slewing jib crane | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.18 | 0.30 | same verdict | Covered for this question |
| M099 | Articulating wall-mounted jib crane | PAVED_CHAIN, TIER_3D, JUDGED_3D | paved chain fixture | blocked | blocked | ok | 474.58 | 3.92 | same verdict | Covered for this question |
| M100 | Top-slewing hammerhead tower crane | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.22 | 0.40 | same verdict | Covered for this question |
| M101 | Luffing-jib tower crane | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.22 | 0.38 | same verdict | Covered for this question |
| M102 | Mobile telescopic hydraulic truck crane | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.23 | 0.42 | same verdict | Covered for this question |
| M103 | Rail-mounted portal gantry crane | PAVED_CHAIN, TIER_3D, JUDGED_3D | synthetic chain, both engines | clear | clear | ok | 0.21 | 0.17 | same verdict | Covered for this question |
| M104 | Roof-track traversing luffing-boom BMU gondola | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.21 | 0.46 | same verdict | Covered for this question |
| M105 | Twin-davit roof-socket suspended scaffold | PAVED_CHAIN, TIER_3D, JUDGED_3D | synthetic chain, both engines | clear | clear | ok | 0.08 | 0.16 | same verdict | Covered for this question |
| M107 | Pantograph roof-car articulating BMU | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.22 | 0.38 | same verdict | Covered for this question |
| M128 | Automated rack-and-rail robotic parking tower | SPATIAL_COVERED | ND fixture | clear | clear | ok | 0.78 | 0.51 | same verdict | Covered for this question |
| M142 | Counterbalance forklift steer, lift and mast tilt | SPATIAL_COVERED | individual tier fixture replay | clear | clear | ok | 0.25 | 0.39 | same verdict | Covered for this question |
| M146 | Airport telescoping passenger boarding bridge | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.19 | 0.48 | same verdict | Covered for this question |
| M147 | Air-caster planar rigging skid for heavy equipment | SPATIAL_COVERED, READ_E | ND fixture | clear | clear | ok | 0.29 | 0.27 | same verdict | Covered for this question |
| M166 | Concentric dual-ring revolving stage with inner lift | PAVED_CHAIN | synthetic chain, both engines | clear | clear | ok | 0.10 | 0.17 | same verdict | Covered for this question |
| M184 | Folding kinetic origami facade shading skin | SPATIAL_COVERED, TIER_3D, JUDGED_3D | specialized loop baseline replay | clear | clear | ok | 1.06 | 1053.54 | same verdict | Covered for this question |
| M186 | PTFE flat-plate structural seismic isolation bearing | SPATIAL_COVERED, READ_E | ND fixture | clear | clear | ok | 0.22 | 0.21 | same verdict | Covered for this question |
| M204 | Ball check backflow valve | READ_S | Ball centre lift only. No pressure, seal or seat-load proof. | — | clear | ok | — | 0.10 | new kinematic study | Old basis retained |
| M209 | Single-lever ceramic-disc mixing faucet valve | SPATIAL_COVERED, READ_E | individual tier fixture replay | clear | clear | ok | 2.48 | 0.78 | same verdict | Covered for this question |
| M222 | Progressing-cavity helical-rotor stator pump | READ_S | Rotor orbit only. Stator strain, seal and service life stay with the pump solver. | — | clear | ok | — | 0.07 | new kinematic study | Old basis retained |
| M225 | Variable-pitch-in-motion vaneaxial fan | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.49 | 1.42 | same verdict | Covered for this question |
| M244 | Overhead power-and-free trolley chain conveyor | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.26 | 0.71 | same verdict | Covered for this question |
| M246 | Six-axis serial articulated industrial robot arm | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.47 | 2.01 | same verdict | Covered for this question |
| M247 | Four-axis SCARA selective-compliance assembly robot | SPATIAL_COVERED, TIER_3D, JUDGED_3D | ND fixture | clear | clear | ok | 0.52 | 0.60 | same verdict | Covered for this question |
| M248 | Three-axis Cartesian gantry pick-and-place robot | PAVED_CHAIN, TIER_3D, JUDGED_3D | synthetic chain, both engines | clear | clear | ok | 0.07 | 0.14 | same verdict | Covered for this question |
| M249 | Three-DOF parallel delta high-speed picking robot | SPATIAL_COVERED, TIER_3D, READ_S, JUDGED_3D | specialized loop baseline replay | clear | clear | ok | 1.20 | 2.53 | same verdict | Covered for this question |
| M250 | Six-DOF Stewart-Gough hexapod parallel platform | SPATIAL_COVERED, TIER_3D, READ_S, JUDGED_3D | specialized loop baseline replay | clear | clear | ok | 0.55 | 2.85 | same verdict | Covered for this question |
| M251 | Cylindrical-coordinate industrial handling robot | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.20 | 0.53 | same verdict | Covered for this question |
| M254 | Three-axis vertical CNC machining center | PAVED_CHAIN, TIER_3D, JUDGED_3D | synthetic chain, both engines | clear | clear | ok | 0.06 | 0.13 | same verdict | Covered for this question |
| M255 | Five-axis trunnion-table CNC machining center | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.32 | 0.83 | same verdict | Covered for this question |
| M256 | Swing-arm double-gripper automatic tool changer | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.18 | 0.36 | same verdict | Covered for this question |
| M258 | Rotary two-pallet CNC machining shuttle changer | TIER_3D, JUDGED_3D | Declared lift and half-turn. No clamp handoff. | — | clear | ok | — | 0.46 | new kinematic study | Old basis retained |
| M260 | Leadscrew-actuated CNC machine vise | READ_S | Screw advance and jaw swivel. No grip or friction. | — | clear | ok | — | 0.11 | new kinematic study | Old basis retained |
| M269 | Pneumatic swing-clamp workholding cylinder | TIER_C | Two-stage clamp against locating post and workpiece. | clear | clear | ok | 5.08 | 1.40 | same verdict | Covered for this question |
| M271 | Roller-gear globoidal cam rotary indexer | TIER_3D, JUDGED_3D, CAM_CROSSED | Eight spline indexes. No rib handover or dwell-lock proof. | — | clear | ok | — | 1.69 | new kinematic study | Old basis retained |
| M272 | Barrel-cam linear pick-and-place transfer unit | TIER_3D, JUDGED_3D, CAM_CROSSED | Two cycloidal tracks, 90° azimuth and implicit rocker. No seated-follower force proof. | — | clear | ok | — | 8.98 | new kinematic study | Old basis retained |
| M275 | Pop-up right-angle chain/belt conveyor transfer | PAVED_CHAIN, TIER_3D, JUDGED_3D | synthetic chain, both engines | clear | clear | ok | 0.04 | 0.12 | same verdict | Covered for this question |
| M280 | Fork-mast automated guided forklift AGV | SPATIAL_COVERED | ND fixture | clear | clear | ok | 0.20 | 0.67 | same verdict | Covered for this question |
| M281 | Roller-deck scissor-lift transfer AGV | SPATIAL_COVERED | ND fixture | clear | clear | ok | 0.19 | 18.04 | same verdict | Covered for this question |
| M287 | Pull-out under-desk sliding keyboard tray | PAVED_CHAIN | synthetic chain, both engines | clear | clear | ok | 0.10 | 0.17 | same verdict | Covered for this question |
| M290 | Pivot-and-slide revolving bookcase wall bed | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.19 | 13.84 | same verdict | Covered for this question |
| M292 | Hinged drop-leaf table with swing gate-leg | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.27 | 0.37 | same verdict | Covered for this question |
| M298 | Ergonomic task chair gas-lift and swivel column | PAVED_CHAIN, TIER_C | synthetic chain, both engines | clear | clear | ok | 0.05 | 0.12 | same verdict | Covered for this question |
| M305 | Tablet-arm folding lecture-hall writing surface | SPATIAL_COVERED, TIER_C | individual tier fixture replay | clear | clear | ok | 0.21 | 0.29 | same verdict | Covered for this question |
| M317 | Articulating gas-spring multi-link monitor arm | SPATIAL_COVERED | individual tier fixture replay | clear | clear | ok | 0.23 | 0.38 | same verdict | Covered for this question |
| M333 | Sarrus spatial six-hinge exact straight-line linkage | SPATIAL_COVERED, TIER_3D, JUDGED_3D | specialized loop baseline replay | clear | clear | ok | 0.12 | 172.67 | same verdict | Covered for this question |
| M345 | Single Cardan (Hooke) universal shaft joint | TIER_3D, JUDGED_3D | Single Hooke phase, speed and ear clearance. Speed row fails. | blocked | blocked | ok | 21.13 | 2247.63 | same verdict | Covered for this question |
| M346 | Double Cardan constant-velocity shaft coupling | TIER_3D, JUDGED_3D | In-phase double Hooke coupling, speed, phase and ear clearance. | clear | clear | ok | 19.22 | 2420.93 | same verdict | Covered for this question |
| M347 | Rzeppa ball-type constant-velocity (CV) joint | SPATIAL_COVERED, TIER_3D, READ_S, JUDGED_3D | specialized loop baseline replay | clear | clear | ok | 0.31 | 5.67 | same verdict | Covered for this question |
| M350 | Automotive bevel-gear open differential | SPATIAL_COVERED, TIER_3D, JUDGED_3D | individual tier fixture replay | clear | clear | ok | 0.25 | 0.46 | same verdict | Covered for this question |
| M352 | Cylindrical barrel/drum groove cam follower | TIER_3D, JUDGED_3D, CAM_CROSSED | Cycloidal groove, 29.5 mm minimum excursion and strict end-stop clearance. | clear | clear | ok | 11.55 | 0.88 | same verdict | Covered for this question |
| M354 | Self-locking worm and worm-wheel drive | TIER_3D, JUDGED_3D | Crossed axes and gear ratio. No self-locking claim. | — | clear | ok | — | 0.49 | new kinematic study | Old basis retained |
| M360 | Planar three-DOF flat-on-flat sliding bearing stage | SPATIAL_COVERED, READ_E | ND fixture | clear | clear | ok | 0.19 | 0.23 | same verdict | Covered for this question |

The solver checks only the declared parts and rows. No evidence is admitted and no hand list is retired.
