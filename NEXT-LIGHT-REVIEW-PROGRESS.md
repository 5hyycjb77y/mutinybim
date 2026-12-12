# 519 Chester · Light review

Fork checkpoint `ebe1333eba0527534f7b181aed864db498477fc9` over `69ed537df38af78335fc1ba93cc614bd654e9756`.
The review branch is `codex/chester-next-light-review`. Its tip is available with `git rev-parse HEAD`.

## Fixture geometry

- Done — Reviewed the solar solver, window projection, phone lighting budget and fixture placement. Added synthetic ceiling, wall and empty-house cases through the actual script builder, kernel placement, mesh provider and scene adapter.
- Evidence — Existing tests exercise seasonal angles, sampled shade, dusk selection and shadow flags on an isolated directional light. The lamp unit test starts with an already centred body, skipping the native mesh conversion. A mesh solid carries a placement origin with local vertices. Using that origin as the physical centre can put a ceiling light below the floor or displace a wall glow.
- Privacy and labels — This checkpoint adds no visible controls, Share fields or snapshot output. Fixture identity stays in the scene. The added tests use synthetic geometry and contain no house records. The final caption, honesty labels and privacy of exports still need review.
- Next — Derive the local lens centre from vertex bounds, apply yaw and insertion, then re-run the regressions on the implementation branch. Keep this branch as the failing control.
- Needs a human — Verify dusk illumination, warm/cool appearance, low-detail mode, 375 px touch layout, both themes and sustained frame rate on a physical iPad. No GPU measurement was made here.

## Reproduction

- Ran — `jest --runInBand 'apps/chester-designer/src/__tests__/(light-|room-daylight)'` before adding this suite. All 14 tests passed across four suites.
- Ran — `jest --runInBand --runTestsByPath apps/chester-designer/src/__tests__/light-review.test.ts`. Two failures reproduced on the pinned checkpoint. The empty model passed. The test uses app boot for a single pack registration.
- Modelled synthetic values — Ceiling source elevation was 268 mm instead of 2,598 mm. The rotated wall lamp position missed by 100 mm on its first horizontal axis. No measured house dimensions enter these tests.
