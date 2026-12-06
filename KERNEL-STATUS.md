# Parametric kernel loop

K0 passed the batch-2 content check. K1 is in progress. K2, K3, K4 and K5 have not started. The loop has used 2 of 10 agent sessions.

## Evidence

**Ran.** Compared all five pinned fork tips with the accepted batch using Git ancestry, stable patch IDs, pickaxe history and tip contents. The production edits from PR3 through PR5 match the accepted batch across all nine affected source files.

**Read.** PR4 contains 2.1, both cache tests and the example-parity test. The parity test moved from `part-model.test.ts` to `part-positions-motion.test.ts`. It checks the same three example models at coarse, medium and fine detail and adds an empty-issues assertion. PR5 carries 2.4 with inline `crossLength` and no kernel barrel re-export of `IDENTITY_MAT4`. All five tips exclude 2.2, 2.3 and their nine new tests.

**Read.** The open draft conflicts with pinned upstream main. At this checkpoint it has zero conversation comments, review comments and reviews. In the previously inspected CI run, `docs-current` was the only failing test. [Upstream PR #439](https://github.com/permitzip/mutinybim/pull/439)

**Design.** K0 establishes content and provenance. Build, test and merge readiness remain open. Batches 3 and 4 remain frozen.

## Pinned tips

| Repository and ref | Commit |
|---|---|
| Upstream `permitzip/mutinybim main` | `855ebce397775d66f6c820b6ba0e45a7b7c21d86` |
| Fork `claude/kernel-pr1` | `07d70db7d6617ee7d13ac310856b3e83c5f7e0ea` |
| Fork `claude/kernel-pr2` | `6072889c6365faea049f094f7598023b036d0d4c` |
| Fork `claude/kernel-pr3` | `21c7e10990ec621d70de72e6f305ebcbe4d6d686` |
| Fork `claude/kernel-pr4` | `a67b7c5546291e0b5cf11f44332565e789693e03` |
| Fork `claude/kernel-pr5` | `81935b28f11403e198348f9df1c79fe3e876a38c` |
| Fork `astra/bd02-r6b` (accepted batch 2) | `9501108b1a496cfd9c33437e4fadb9dfb8af53fe` |

Fork refs above belong to `5hyycjb77y/mutinybim`.
