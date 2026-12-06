# Parametric kernel loop

**HOLD PR2 and downstream handoff.** K4 independently reproduced two high-severity correctness failures on the verified PR2 proposal, `573e0d36b5f049ce1ea68eee1d1981ec91497c24`.

1. Without a mesh provider, both a certified sweep box and an uncertain travel’s finite fallback box can exclude part of the actual solid.
2. The clearance check can miss a real mid-travel intersection. In the reviewed case, the parked part produced no clearance finding, while the midpoint pose confirmed a clash.

**Ran (K4).** All 183 baseline tests passed. The independent evidence suite produced eight intentional failures and six passing controls. [PR2 mechanics review and reproduction commands](https://github.com/5hyycjb77y/mutinybim/blob/a9570b2c809baed396b528cf0a1f7f3f18f4c43a/REVIEW-PR2.md)

**Design.** **Program stopped after 4 of 10 agent sessions.** All five fork proposals passed their required gates, and K4 delivered its independent review. This meets the stop condition. PR2 and downstream handoff remain on hold. No follow-on jobs are scheduled.

| Job | Status | Result |
|---|---|---|
| K0 | Done | Batch-2 content verified. The full provenance report is private. |
| K1 | Done | [Fork proposal](https://github.com/5hyycjb77y/mutinybim/tree/dot/kernel-pr1-main) · [Merge and test report](https://github.com/5hyycjb77y/mutinybim/blob/715c9b7be50a7e0f78c09c71cf1b92720f6a7c87/KERNEL-K1.md) |
| K2 | Done | Mechanical restack published and required gates passed. [K2 report and verification scope](https://github.com/5hyycjb77y/mutinybim/blob/91fa1b022b6c0463f986b552bc8a51ece7b7e670/KERNEL-K2.md) |
| K3 | Not started | Public benchmark parity remains unverified. |
| K4 | Done | Independent PR2 mechanics review completed. Two high-severity findings block handoff. |
| K5 | Not triggered | At final verification, upstream main still matched the pinned base. |

## Evidence

**Ran.** Compared all five pinned fork tips with the accepted batch using Git ancestry, stable patch IDs, pickaxe history and tip contents. The production edits from PR3 through PR5 match the accepted batch across all nine affected source files.

**Read.** PR4 contains 2.1, both cache tests and the example-parity test. The parity test moved from `part-model.test.ts` to `part-positions-motion.test.ts`. It checks the same three example models at coarse, medium and fine detail and adds an empty-issues assertion. PR5 carries 2.4 with inline `crossLength` and no kernel barrel re-export of `IDENTITY_MAT4`. All five tips exclude 2.2, 2.3 and their nine new tests.

**Read.** The open draft conflicts with pinned upstream main. Independent final verification found zero conversation comments, review comments, submitted reviews and review threads. In the previously inspected CI run, `docs-current` was the only failing test. [Upstream PR #439](https://github.com/permitzip/mutinybim/pull/439)

**Ran (K1).** On merge `2140428025a57c0064552ddf4e77e5fe7b1f0daa`, 562 suites and 3,841 tests passed across kernel, lint, sync, plugin and authority. Twelve suites and 33 tests were skipped, with one existing kernel todo. The historical `docs-current` test, docs checks, package and authority typechecks, ESLint and import-layer checks passed. The proposal tip adds only the verification report to the tested merge.

**Read (K1).** The only conflict was in `packages/bim-sync/src/protocol-version.ts`. Both client and server retained the union of the parents’ advertisements, including `parts:formula_inverse_trig_1`, `routing:profile_paths` and `underlays:cad_3d_placement` exactly once each. Both retained protocol version 2.

**Design.** K1 is a fork proposal. The loop has taken no upstream action on #439. Batches 3 and 4 remain frozen.

**Ran (K2).** The restacked proposals passed the required generation, docs, typecheck, lint, import-layer and scoped test gates on the same upstream base, `855ebce397775d66f6c820b6ba0e45a7b7c21d86`. The final full PR5 run covered each of 1,231 discovered test files exactly once across four successful shards. In total, 1,209 suites and 8,323 tests passed, 65 tests were skipped, and one existing todo remained. The cloud runner used worker recycling and a temporary child-process reaper. [K2 report and commands](https://github.com/5hyycjb77y/mutinybim/blob/91fa1b022b6c0463f986b552bc8a51ece7b7e670/KERNEL-K2.md)

## Published proposal tips

| Slice | Fork branch | Published tip | Scoped tests passed |
|---|---|---|---:|
| PR1 | `dot/kernel-pr1-main` | `715c9b7be50a7e0f78c09c71cf1b92720f6a7c87` | 3,841 |
| PR2 | `dot/kernel-pr2-main` | `573e0d36b5f049ce1ea68eee1d1981ec91497c24` | 3,974 |
| PR3 | `dot/kernel-pr3-main` | `e07d9f10c471a3cc722353ff47e09d6594e1390e` | 4,032 |
| PR4 | `dot/kernel-pr4-main` | `45b80307c0f034ed4864d75c045482ac084f51f9` | 4,035 |
| PR5 | `dot/kernel-pr5-main` | `91fa1b022b6c0463f986b552bc8a51ece7b7e670` | 4,035 |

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
