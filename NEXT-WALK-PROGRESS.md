# 519 Chester · Walk

Base `69ed537df38af78335fc1ba93cc614bd654e9756`. Checkpoints list the previous SHA because each entry ships in the commit it describes. Use `git log --oneline 69ed537d..HEAD` for the final SHA. Tests below use focused Jest with `--runInBand` under `apps/chester-designer/src/__tests__/walk-`.

## W1 · Doorways and collision

- Done after `69ed537d` — an indexed, swept camera envelope that keeps slit walls solid, clips passable door openings only on their host, checks ground support and slides on contact.
- Ran 9 tests. All passed after moving the test cache off the full working volume. Synthetic cases include the D-18a slit, a 56½ × 80 in opening in the bookcase wall, reversed diagonal hosts, thresholds and a step sequence.
- Next — local viewpoints, routing, input, viewer integration and door animation.
- Needs a human — measure frame rate on an iPad. These camera constraints do not evaluate accessibility or egress.

## W2 · Stand here

- Done after local `152cb6ce` / fork `b5c2188f` — local-only named views preserve heading, pitch and position. The saved record stores no model, element or site metadata.
- Ran 12 tests across two suites. All passed, including reload, malformed data and denied storage.
- Next — find walkable routes to floor taps and room names.
- Needs a human — confirm the preferred names for frequently used views.

## W3 · Floor and room routing

- Done after local `adb4db68` / fork `9b5f2c37` — bounded grid search and swept shortcuts find paths to taps. Steps follow the highest finish layer on the modelled storey. Extra overlapping storeys disable this single-level map.
- Ran 16 tests across three suites. Also routed between all 11 room seeds on the private model, both directions. All 110 routes passed their swept checks. This probes walls and floors only. Loose furnishings are outside the camera constraint.
- Next — animate model door operations on approach, bind touch and keyboard input to the viewer.
- Needs a human — verify the camera feel on hardware. The provided model has one level and no stairs.

## W4 · Door operation previews

- Done after local `69879131` / fork `ebd51cce` — split the existing Architecture door body into its original glazing, frame and leaf prisms for walking. Animate around the resolved hinge and host side, slide pockets, fold paired panels or lift the rolling door on approach. Restore authored meshes on exit.
- Ran 19 tests across four suites. All passed. The app typecheck is queued with the other tracks.
- Next — address the reviewer’s stairwell and viewpoint cases.
- Needs a human — confirm assumed door handing where the model falls back to the architecture default. These are presentation motions only.

## W5 · Independent review fixes

- Done after local `f66cc5c8` / fork `15d8cc82` — subtract inner floor rings and refuse a write when the existing viewpoints cannot be read. A lower support surface may still carry a walk through a finish-layer cutout.
- Ran 23 tests including the four reviewer cases, all passed. The three cases that previously failed are green. The review branch owns these tests.
- Next — bind the controls and route through the viewer.
- Needs a human — try switching tabs while storage is limited on the target device.

## W6 · Independent movement and look

- Done after local `0e432693` / fork `0c27310c` — bind separate captured pointers to the movement stick and look surface. Release on cancellation, blur and exit. Ignore movement shortcuts in text fields.
- Ran 22 track tests across five suites. All passed, including concurrent thumb gestures in a synthetic 375 px host and keyboard release. This is listener coverage, not a rendered layout check.
- Next — connect camera motion, named views and the walking panel.
- Needs a human — try simultaneous gestures on an iPad.

## W7 · Walk in the existing viewer

- Done after local `aff19d73` / fork `4d57ed91` — use exclusive viewer camera motion at 1.6 m above the modelled finish. Enter with Walk through or Walk in. Use the left stick and drag elsewhere to look, or WASD and mouse drag. Tap a visible floor or Go to for a room. Stand here names a local viewpoint. The optional window.chester.walk adapter exposes capture, saved and restore. A blocked restore refuses the move.
- Ran 24 focused tests in six suites. The private build passed its privacy check with 13 mesh files. All 15 door groups animated over 4,500 simulated approaches with synthetic native mesh holders and the actual model. Original meshes recovered and the model stayed byte-identical. The earlier queued app typecheck passed. DOM harness still needs canvas support.
- Next — phone quality, frustum culling and live frame measurement.
- Needs a human — verify gestures, dark mode and true rendered speed on the target device.

## W8 · Phone rendering and a frame meter

- Done after local `39e4fbb6` / fork `e22762b1` — request draft quality in compact walk viewports, prepare authored mesh bounds for frustum culling and return to the prior quality on exit. Label room counts and floor areas as modelled. Walking entry buttons have taller touch targets.
- Ran 29 tests in seven focused suites. All passed. The W7 private jsdom replay booted 11 rooms and opened 14 tabs. Walk in → Stand here → save → visit another room → recall returned to the exact pose. WebGL and canvas were stubbed. The replay verifies event flow only.
- Next — final typecheck, private bake and review of the suite run.
- Needs a human — on the iPad use Walk in → Go to → Measure frame rate and keep moving for more than three seconds. Read the measured scene render rate in the lower right. The test compares to 30 fps on this device only. Stationary, hidden, stalled or missing draws return to not proven. No hardware result has been inferred.

## W9 · Concave room destinations

- Done after local `1c9a3e06` / fork `7c5a4270` — a private replay of the app’s actual walk entry points exposed a pre-existing fallback. One crowded, concave room placed its camera outside its outline when no point met the furniture preference. Use the app’s interior-point routine instead of averaging the corners.
- Ran the entry-point replay twice. Inside the intended room improved from 10 of 11 to 11 of 11. All 110 directed trips passed across 25,371 simulated motion steps. This counts geometry steps, not rendered frames.
- Next — verify the final app build and hand off the independent walk branch.
- Needs a human — check views near furnishings in tight rooms. The floor and wall checks do not prevent crossing furniture.

## W10 · Verification and phone layout

- Done after local `1cd8429d` / fork `4d4c8a96` — stack the two walk buttons at 480 px and below to leave room for other view controls. Parsing the CSS gives a 124 px right edge at 375 px. This is a layout calculation, not a screenshot.
- The app typecheck passed at W9. The private build passed its privacy gate, and jsdom with the WebGL viewer and canvas stubbed opened all 14 tabs and exercised enter, save, glide and recall. The full Chester suite at W7 passed 331 tests in 53 suites. W8 focused coverage passed 29 tests including the meter. The repository-wide suite was not run.
- Replayed all 15 doors against 19 native mesh buffers produced by the viewer’s elementSolids. In a Three scene without rasterization, the closed envelope differed by less than 0.001 mm, each door moved, frames stayed fixed, and all native meshes were restored without model changes.
- Next — Opus can integrate the branch. The optional window.chester.walk view adapter has no dependency on the other tracks.
- Needs a human — hardware frame rate, touch comfort and rendered contrast remain not proven. Test both appearance settings on phone and tablet. Follow W8 for live timing. Furniture avoidance, overlapping storeys and physical door travel certification are outside this walk preview.

## W11 · Leave and reopen a saved view

- Done after local `815bd76b` / fork `f30105b8`. A pending notice could try to redraw a closed walk panel in the simulated browser. Schedule and cancel with the same window. Ignore callbacks after disposal and after a newer notice replaces them.
- Ran the new test against the old panel and reproduced an unmounted React root. All three panel tests then passed, as did the private build and privacy check. The W10 app suite passed 340 tests including the reviewer cases.
- In a separate interface test with a simulated viewer, Walk preserved the saved camera position and target across four scheme selections. The gallery restored the view after exit. This exercises the public interfaces while keeping the branches independent.
- Next — see the return logs for the final full app replay. Opus integrates.
- Needs a human — repeat save, switch design, exit and reopen with touch on a real device. Frame rate and visual transitions still need device evidence.
