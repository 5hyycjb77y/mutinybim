# 519 Chester · Furniture review

Reviewed fork checkpoints `6c2ea935`, `b829132c` and `bda88c7ff37982775275111554d1c2229bd599cc` over `69ed537d`. Review branch `codex/chester-next-furnish-review` carries regression tests only, plus this record.

## Done

- Ran `jest --runInBand apps/chester-designer/src/__tests__/furnish` before adding probes. All nine tests in three suites passed. They exercise local solid dimensions, invalid sizes, wall and rug snapping, twist math, distinct plan checks, and saved travel on a synthetic bookcase.
- Ran `jest --runInBand apps/chester-designer/src/__tests__/furnish-review.test.ts`. All four new tests failed on the reviewed commit. The failures below are at the geometry API boundary. They do not establish how often the editor supplies those inputs.
- Inspected changed source and tests. No house data, mesh files, site information or real element IDs added. No new Share or snapshot output at this checkpoint. Catalogue sizes and threshold strings indicate assumptions. Status vocabulary includes pass, fail and not proven.

## Findings and next

- An empty obstacle outline produces a footprint pass. Treat incomplete geometry as not proven.
- Counting a stored TV stroke twice produces a travel pass without a book stroke. Require both distinct leaves.
- A nonintersecting uncertain door arc produces a pass. Preserve the missing evidence.
- A drop near the edge of a synthetic 1.96 m rug snaps outside the rug. Keep the nearest grid point on the rug and preserve the snap on a repeated drop.

Sent all four cases to the implementation track for repair and replay. Keep positive controls for valid evidence.

## Needs a human

This checkpoint has no new interactive screen. Check labels on the final controls and schedule, touch placement and rotation at 375 px, light and dark contrast, print totals, and frame rate on the target tablet. Screen appearance and device performance remain unproven.
