# 519 Chester · Light and materials

Base `69ed537df38af78335fc1ba93cc614bd654e9756` · `codex/chester-next-light`.
Each entry identifies the previous checkpoint. Run `git log --oneline 69ed537d..HEAD` for the current tip.

## 1 · Solar time

- Done — one validated solar time, date and direction calculation for the scene and room daylight estimates. The four seasonal presets use approximate calendar dates in the solver's fixed year.
- Ran — focused Jest in band, light-time and room-daylight, 9 passed. Diff whitespace check passed.
- Next — projected sun patches on the finished floor and cached ambient light for phones.
- Needs a human — time is solar time. Confirm a design view on the target iPad before relying on frame rate.

## 2 · Clip estimated window light to the modelled room and bake phone ambient

- Done — Window samples trace through exterior shade, interior returns and the actual finished floor. Soft room decals are reusable across camera moves. Phone ambient is baked once per model, using room edges and glazing.
- Ran — Focused Jest in band, 12 passed. Private model probe resolved all rooms and exterior window geometry. App typecheck queued.
- Next — Connect modelled fixture bodies and directional shadows to the native viewer.
- Needs a human — Confirm furnishings, blinds and tree shade in person. The patches estimate wall and roof shade only.
- Previous checkpoint — local `5a18f59570`, fork `77ac021cc8`.

## 3 · Drive native shadows and modelled luminaires from the solar solver

- Done — A single directional key follows the solar vector in orbit and walk. Dusk activates real fixture bodies with assumed optical properties and switchable tint. Draft quality disables real-time shadows. The scene adapter is ready for the controls.
- Ran — Focused Jest in band, 14 passed. The first app typecheck found two implicit return paths. Both are explicit now and the repeat is running.
- Next — Apply the finish palette to the renderer, including counters and delayed furniture meshes.
- Needs a human — Confirm fixture colour and brightness visually. Preview output cannot establish illumination levels.
- Previous checkpoint — local `58c16ebf59`, fork `866735dd8c`.

## 4 · Correct offset lenses and keep finish edits on individual pieces

- Done — The independent review caught lens placement at the mesh insertion. The new bounds calculation follows elevated and rotated lenses. The finish adapter adds an instance material parameter to generic pieces via kernel commands, preserves siblings and binds PBR maps to native counters and delayed furniture. Existing wall, wood and tile maps use the registered palette.
- Ran — Focused Jest in band, 8 passed across the corrected scene and finish tests plus all three reviewer tests. Reproduced the pre-existing material.id command refusal before changing to a declared instance parameter. No reviewer test files copied into this branch.
- Next — Prepare high-resolution snapshots with a private caption and an explicit Share action.
- Needs a human — Check real luminaires and finishes on the device. The browser renderer still needs verification.
- Previous checkpoint — local `37897947e4`, fork `ebe1333eba`.

## 5 · Render a captioned picture without exporting model metadata

- Done — The picture helper draws the active camera to a larger buffer, restores it synchronously and exports a PNG. Only starter names and known palette names can appear in captions. Custom names remain local and are shown as Custom scheme in exports.
- Ran — Focused Jest in band, 3 passed for captions, sizing and restoration after render failure.
- Next — Wire the controls, current scheme and native share sheet into the app.
- Needs a human — Confirm image quality and Web Share on the target device. The PNG uses the live geometry without the viewer post-processing pass.
- Previous checkpoint — local `2f454712a8`, fork `666b55cd89`.

## 6 · Add a touch light study and walk drawer with explicit image sharing

- Done — A shared control surface handles date, seasonal presets, full-day solar scrub, dusk colour, walk finish changes and image preparation. A second gesture opens native Share for the preview or saves a PNG locally.
- Ran — Focused Jest in band, 3 passed including 375 px DOM hosts in both themes, missing geometry, day clamp, dusk, failed capture and walk interactions. DOM width is a test input, not a measured browser layout.
- Next — Mount controls in the editor and exercise private model edits.
- Needs a human — Confirm touch reach and native file sharing on hardware.
- Previous checkpoint — local `2902a12911`, fork `a377cb64c7`.

## 7 · Connect the light study to the house, walk mode and native finish edits

- Done — The study now follows the editor and model changes, supplies solar time to Render this view, and uses the active scheme name when available. Walking exposes a compact drawer with wall and floor swaps at the camera. Shared presets are never mutated.
- Ran — Real house build, 364 model elements, 13 meshes, privacy check passed. Private jsdom smoke passed all 14 tabs. Seven room layers, two receiving simulated morning sun. Solar movement, four elevated fixtures, tint, restored image buffer and native finish undo passed. WebGL, canvas and sharing were simulated. The in-flight typecheck flagged a feature test already corrected before checkpoint 6.
- Next — Final app typecheck, fixture regression and device budget review.
- Needs a human — Verify on phone and iPad. No hardware FPS or browser pixels were measured.
- Previous checkpoint — local `5bfab84c04`, fork `6e1fc93ab6`.

## 8 · Keep selected finishes visible and reduce phone scrub work

- Done — The viewer highlight no longer covers a replacement finish. Small screens use larger touch targets and a smaller sun grid. Rise and set estimates are cached by day. Camera movement alone does not trace window rays.
- Ran — Focused Jest in band, 6 passed. Private probe assigned and undid a furniture mesh finish and a counter finish independently, with no sibling changes. Measured 64 standard solar geometry steps at project zero in this CPU environment, median 13.98 ms and p95 31.91 ms. This excludes drawing, presentation and GPU time.
- Next — Final app checks and the independent reviewer replay. See the return logs for results and the final fork SHA.
- Needs a human — Measure frame cadence on iPad hardware. Confirm seasonal colours, share and portrait layout in a real browser. System time may differ from solar time.
- Previous checkpoint — local `e91f414331`, fork `dc76a39206`.
