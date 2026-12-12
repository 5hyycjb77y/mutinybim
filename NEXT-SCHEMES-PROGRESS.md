# Whole-house schemes · 519 Chester

Pinned baseline `69ed537df38af78335fc1ba93cc614bd654e9756`. Each entry records the prior local commit. See the return manifest for the final tip and corresponding fork trees.

## S1 · Semantic selectors

- Done on the pinned baseline. Resolve uses, shared spaces and the opening on a particular partition. Reject missing, ambiguous and detached targets.
- Ran focused Jest in band (two tests passed) and a private Node replay against the supplied house. All targets resolved, and missing and duplicate controls were refused.
- The family room and kitchen are one space here. Open plan targets the door-bearing divider to Living / dining. The Living / dining to Entry / hall opening is a separate bookcase target.
- Next up are the ordered recipes, stored checks, kernel replay, Share, gallery and viewpoint switch.
- Needs a human to confirm the intended partition before any real work. No structural assessment is implied.

## S2 · Ordered recipes and named forks

- Prior selector commit `c4751ed` local, `476e45a` on the fork.
- Done with four starters, a strict ordered list of semantic choices, independent editable copies and validated local storage. Free text is limited to the local name.
- Ran focused Jest in band. Both suites passed, four tests. App typecheck started.
- Next up are scheme-specific evidence, staging, Share and comparison.
- Needs a human to review design assumptions, including appliance selection and the breaker notes.

## S3 · Share compatibility

- Prior recipe commit `a076ef2` local, `8288195` on the fork.
- Added optional, strictly validated choices to the existing view-only format. Legacy files and links remain readable. Personal fork names are replaced with “Custom design”.
- Ran Share and scheme Jest suites in band. All eight suites and eighteen tests passed. The S2 app typecheck emitted no diagnostics.
- Next up are stored results and kernel replay, then connecting the active scheme to Share.
- Needs a human to check the intended recipient before sharing. Existing opt-in tape notes may contain personal text.

## S4 · Stored scheme checks

- Prior Share commit `95f2bdc` local, `e5cbbf8` on the fork.
- Reused house load, ceiling and clearance checks. Added Openings exit and hardware rules for designated doors. Heat loss compares estimates under identical assumed conditions. Missing inputs and a missing Moves receipt stay “not proven”.
- Ran the four focused scheme suites in band. All eight tests passed, including an empty model and a missing-result control.
- Next up are atomic kitchen, wall, furniture, laundry, bookcase and finish replay.
- Needs a human to confirm design conditions, exit assignments and mechanical travel. No whole-route egress verdict.

## S5 · Reviewer controls

- Prior evidence commit `cc00807` local, `9b81c31` on the fork.
- The reviewer found two false positives. Sampling just the centre could skip a slit or miss a second destination. Split each opening at every room edge on the two face lines and check ownership throughout its width. Clarified the modelled kitchen label in Share.
- Reran the two reviewer failures, their positive control and all eight scheme tests in band. All eleven passed. The supplied house still resolves. Reviewer tests remain on the independent review branch.
- Next up is replaying the complete edit list on the baseline.
- Needs a human if an opening genuinely leads to two rooms. This selector deliberately refuses that ambiguity.

## S6 · Atomic replay on the real house

- Prior geometry fix `763bd10` local, `61177f2` on the fork.
- Staged finishes, fitted kitchen island, checked two-room wall removal, native bookcase leaves, furniture and laundry on a separate House. The breaker note stays a design choice. The original opening stays intact even when the measured study differs. Furniture uses an optional event with the staged house and has a local size proxy.
- Ran ten focused Jest suites in band. All twenty-three tests passed. Replayed each private starter, confirmed the intended divider and kitchen, evaluated all six badges and verified exact undo. The separate furnishing adapter also placed each starter arrangement.
- In each case the service estimate passed and clearances failed. Ceiling height, designated exits, bookcase travel and a complete thermal estimate were not proven. Measured opening 56½ × 80 in differs from modelled 48 × 84 in.
- Next up are a gallery, local persistence, crossfade and app integration.
- Needs a human to reconcile the opening, modelled clearances and physical supports. Sizing is a study, including the top track minimum at wheel lift, not a design load.

## S7 · Session, restore and invalidation

- Prior native replay commit `4fd4141` local, `12077bc` on the fork.
- Added a comparison session that remembers the original working copy and its applied tape while browsing. Cached checks are bound to actual staged states. Edits, reloads and circuit changes invalidate the affected evidence.
- Ran six focused suites and thirteen tests in band. Verified return to the working copy and back via Undo and Redo, refusal of an empty model and a quota failure.
- Next up are the gallery, cutaways, comparison controls and native app hooks.
- Needs a human to confirm comfortable touch targets on the designer’s devices.

## S8 · Home gallery and same-spot comparison

- Prior session commit `02fe849` local, `e0d1f4f` on the fork.
- Mounted a touch-first gallery on Rooms with axonometric model cutaways, a labelled check summary, evidence details, a fork editor and a return to My house. Walking gets a compact scheme switcher. A temporary frame fades out over the same camera without creating another WebGL context. Reduced motion skips the fade.
- Saved viewpoints and furnishing use optional adapters. Share carries the active recipe without custom names. Local saves remember the previous house during comparison.
- Ran twelve focused suites and twenty-seven tests in band, including editing a copy in both themes. Native app smoke, build and final typecheck pending.
- Next up is private interaction validation, performance and integration review.
- Needs a human to verify the actual fade, touch comfort and GPU frame rate on an iPad.

## S9 · Existing cards and controls

- Prior gallery commit `d78e69b` local, `8ac1f63` on the fork.
- Carried the island label through cabinet readback, the selected leaf version into Bookcases and the laundry layout and breaker note into Circuits. Kept the manual breaker map unchanged. Separated optional furniture guidance from native clash counts.
- Ran seventeen in-band suites. All 105 tests passed. The prior private build passed its privacy check. Private jsdom smoke exercised all fourteen tabs, four designs, undo, a named fork, Share and the return to the original working copy. WebGL and canvas were stubbed, so this did not measure layout or frame rate.
- Next up is final validation, including the connected cards.
- Needs a human to inspect the cutaways and crossfade on hardware, and review the outstanding findings.

## S10 · Reload and check freshness

- Prior card commit `61424c4` local, `e93b251` on the fork.
- Persist manual edits to non-current designs alongside local working data, separate from Share. Recheck restored edits via a detached furniture view and discard old checks. Unchanged designs rebuild from recipes. Skip cold background work for unused personal copies.
- Ran seventeen targeted suites and 106 tests in band, including rehydration and a negative furniture result. The S9 private build passed privacy and the fourteen-tab jsdom replay confirmed the island, stacked laundry, breaker note and version selection.
- Next up is integration by the receiving team. The Walk interface uses named poses. Furniture receives place and check events. Light receives the public design label.
- Needs a human to test touch, dark mode, the GPU budget and the fade with all four tracks integrated. No iPad measurement or real WebGL screenshot from this run.
