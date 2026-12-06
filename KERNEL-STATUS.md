# Parametric kernel loop

**HOLD PR2 and downstream handoff.** K4 independently reproduced two high-severity correctness failures on the verified PR2 proposal, `573e0d36b5f049ce1ea68eee1d1981ec91497c24`.

1. Without a mesh provider, both a certified sweep box and an uncertain travel’s finite fallback box can exclude part of the actual solid.
2. The clearance check can miss a real mid-travel intersection. In the reviewed case, the parked part produced no clearance finding, while the midpoint pose confirmed a clash.

**Ran (K4).** All 183 baseline tests passed. The independent evidence suite produced eight intentional failures and six passing controls. [PR2 mechanics review and reproduction commands](https://github.com/5hyycjb77y/mutinybim/blob/a9570b2c809baed396b528cf0a1f7f3f18f4c43a/REVIEW-PR2.md)

**Design.** K2 may finish the mechanical restack to collect evidence. The landing decision remains on hold. The loop has used **4 of 10 agent sessions**.

| Job | Status | Result |
|---|---|---|
| K0 | Done | Batch-2 content verified. The full provenance report is private. |
| K1 | Done | [Fork proposal](https://github.com/5hyycjb77y/mutinybim/tree/dot/kernel-pr1-main) · [Merge and test report](https://github.com/5hyycjb77y/mutinybim/blob/715c9b7be50a7e0f78c09c71cf1b92720f6a7c87/KERNEL-K1.md) |
| K2 | In progress | Mechanical restack for evidence. Exact K2 gate counts await its report. |
| K3 | Waiting | Requires a verified PR5 proposal. |
| K4 | Done | Independent PR2 mechanics review completed. Two high-severity findings block handoff. |
| K5 | Not started | Downstream handoff held. |

## Evidence

**Ran.** Compared all five pinned fork tips with the accepted batch using Git ancestry, stable patch IDs, pickaxe history and tip contents. The production edits from PR3 through PR5 match the accepted batch across all nine affected source files.

**Read.** PR4 contains 2.1, both cache tests and the example-parity test. The parity test moved from `part-model.test.ts` to `part-positions-motion.test.ts`. It checks the same three example models at coarse, medium and fine detail and adds an empty-issues assertion. PR5 carries 2.4 with inline `crossLength` and no kernel barrel re-export of `IDENTITY_MAT4`. All five tips exclude 2.2, 2.3 and their nine new tests.

**Read.** The open draft conflicts with pinned upstream main. At the K4 pre-publication check it had zero conversation comments, review comments and reviews. In the previously inspected CI run, `docs-current` was the only failing test. [Upstream PR #439](https://github.com/permitzip/mutinybim/pull/439)

**Ran (K1).** On merge `2140428025a57c0064552ddf4e77e5fe7b1f0daa`, 562 suites and 3,841 tests passed across kernel, lint, sync, plugin and authority. Twelve suites and 33 tests were skipped, with one existing kernel todo. The historical `docs-current` test, docs checks, package and authority typechecks, ESLint and import-layer checks passed. The proposal tip adds only the verification report to the tested merge.

**Read (K1).** The only conflict was in `packages/bim-sync/src/protocol-version.ts`. Both client and server retained the union of the parents’ advertisements, including `parts:formula_inverse_trig_1`, `routing:profile_paths` and `underlays:cad_3d_placement` exactly once each. Both retained protocol version 2.

**Design.** K1 is a fork proposal. The loop has taken no upstream action on #439. Batches 3 and 4 remain frozen.

## Proposed tips

| Slice | Fork branch | Proposed tip | Comparison base |
|---|---|---|---|
| PR1 | `dot/kernel-pr1-main` | `715c9b7be50a7e0f78c09c71cf1b92720f6a7c87` | `855ebce397775d66f6c820b6ba0e45a7b7c21d86` |
| PR2 | `dot/kernel-pr2-main` | `573e0d36b5f049ce1ea68eee1d1981ec91497c24` | `715c9b7be50a7e0f78c09c71cf1b92720f6a7c87` (PR1) |
| PR3 | Pending | Pending | — |
| PR4 | Pending | Pending | — |
| PR5 | Pending | Pending | — |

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
