# Kernel stack

**Ran** records a command or check executed in this Cloud workspace. **Read** attributes a fact to the task brief or source history. **Design** describes an implementation choice or fallback.

## Verdict

- **Ran** The required per-tip gates passed on all five tested tips after the recorded reruns. The full PR 5 suite exited nonzero. Its exact case-by-case comparison appears below. The focused PR 2 and required workspace evidence supported the separate mechanism boundary.

## Scope and revisions

- **Read** The pinned upstream base was `43d4e9113112a7a07e3f3240b96ffe8e5db1281e`. The fork's pinned source was `f1b2fc4e5cbee349dd5a590106b641fce00ad3c7`, with the R7B fix at `85d669a1e7214d8e6cb8c8dd27753329b4122bd1`.
- **Ran** Git reported the pinned source SHA for `refs/heads/dot/bd02-r7b-main43d`. The five candidates form a linear stack above the pinned base with 2, 6, 12, 1 and 1 implementation commits.
- **Ran** Library denied materialization of both original attachments, `ProPRPlan.md` and `FOR-SOL-KERNEL-STACK.md`, in this task's context. **Read** The delegated brief supplied the Director corrections, all 24 source hashes, branch boundaries, and the required gates.
- **Ran** The implementation commits use the requested committer identity. Cherry-picked commits retain their source authors. The two squashes and delivery report use the requested author and committer. All newly written commits are signed off.

## Tree equivalence

- **Ran** Removing only `REPORT-R7.md` and `REPORT-R7B.md` from the pinned source's index produced tree `e5cb6c0b6f7e341c048ea5d8495d8ab81cc8b46d`. The PR 5 implementation tip has the same tree SHA.
- **Ran** The path-level diff from the pinned source to the PR 5 implementation tip contains exactly those two report deletions. This delivery adds only `REPORT-STACK.md` to that implementation tree. The base-to-tip diff has no manifest or lockfile changes. `git diff --check` passed.
- **Read** R7 (blob `8f8c2cda23a915c6c750a25f2ce1bbebe4c6e20d`) identified five devserver and authority assertions that regressed after the rebase. R7B (blob `fac904ab121c050986cf9f072fd0e71d1b27d046`) recorded their successful reruns, a clean kernel browser import graph, and a full-suite exit that still included child-process liveness and an absolute-cutoff failure. [REPORT-R7.md](https://github.com/5hyycjb77y/mutinybim/blob/d2c4156b025da1f74730dcc7af9f322870c02989/REPORT-R7.md) · [REPORT-R7B.md](https://github.com/5hyycjb77y/mutinybim/blob/f1b2fc4e5cbee349dd5a590106b641fce00ad3c7/REPORT-R7B.md)

## R7B hunk map

| Evidence | Source hunk | Stacked commit |
| --- | --- | --- |
| Ran | `geometry-type-only.test.ts`, the import guard | PR 1 `d9fd352` |
| Ran | `part-model/mat4.ts`, local affine and bounds helpers | PR 2 `190a87b` |
| Ran | `mat4.test.ts`, parity with the geometry implementation | PR 2 `190a87b` |
| Ran | `part-model/resolve-2.ts`, `applyMat4` and `mulMat4` | PR 2 `190a87b` |
| Ran | `part-model/resolve-3.ts`, `IDENTITY_MAT4 as IDENTITY` | PR 2 `190a87b` |
| Ran | `part-model/engine.ts`, `IDENTITY_MAT4` and `meshBounds` | PR 3 `118d15e` |

- **Ran** Path-scoped `git log -S` queries located the two resolver declarations at `47b1f266` and the mixed engine declaration at `0234054a`. The copied matrix and test files match the R7B blobs.
- **Design** The resolver hunk kept the names in scope at PR 2. The later shared-vector squash added its own imports while retaining the local matrices. The detail-blind squash removed the original cache imports from the engine while retaining the local identity and bounds imports.
- **Ran** The escaped-mesh patch applied in PR 2 after `ae8451e5`. The pre-coordination branch already had the rest-mesh provider, shape-derived cache keys, and the conservative reach path required by that correction.

## Four-PR fallback

- **Design** If PR 2 has a gate failure that can be attributed to splitting the mechanism and motion work, use the following four comparison ranges. `43d4e911..dot/bd02-pr1`, `dot/bd02-pr1..dot/bd02-pr3`, `dot/bd02-pr3..dot/bd02-pr4`, and `dot/bd02-pr4..dot/bd02-pr5`. The second range combines mechanism, IFC, travel-sweep and motion coordination work and retains the escaped-mesh correction and the kernel import boundary. Recheck the combined range's tip gate evidence before presenting it as ready. Retain both raw exits and the exact failed cases for any baseline-parity result.

## Tip checks

- **Ran** The Cloud shell used Node `24.22.3` and npm `11.19.1`. Installs used the pinned root and authority lockfiles. Jest used `CI=true`, `MUTINYBIM_PERF_BUDGETS=relative` and two workers for the workspace runs and both full-suite shards.

| Evidence | Branch | Tested commit | Docs generate/check | Root/authority typecheck | ESLint | Browser trace | Workspace Jest / recheck |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ran | `dot/bd02-pr1` | `d9fd3526e226a844d7b17b10742a67de823e6f28` | 0 / 0 | 0 / 0 | 0 | 0 | 1 / 0 |
| Ran | `dot/bd02-pr2` | `e5534df1571c360b32a18dc8423a8c9bf3ac2a69` | 0 / 0 | 0 / 0 | 0 | 0 | 1 / 0 |
| Ran | `dot/bd02-pr3` | `44984834686598c7f53c3a65a0438d31aa35cff5` | 0 / 0 | 0 / 0 | 0 | 0 | 0 |
| Ran | `dot/bd02-pr4` | `4e423442d7d7803ad88d6f775ada562692c0588b` | 0 / 0 | 0 / 0 | 0 | 0 | 0 |
| Ran | `dot/bd02-pr5` | `62666f5b4942b4b47a30ec8bf95b7ed49b98b8ca` | 0 / 0 | 0 / 0 | 0 | 0 | 0 |

**Ran** The table gives workspace suite counts by package as passed / failed / skipped.

| Evidence | Tip | Kernel | Lint | Devserver | Authority | Tests passed / failed / skipped / todo | Viewer kernel inputs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ran | PR 1 | 435 / 2 / 11 | 27 / 0 / 0 | 5 / 0 / 0 | 18 / 0 / 0 | 3415 / 1 / 32 / 1 | 608 |
| Ran | PR 2 | 441 / 1 / 11 | 28 / 0 / 0 | 5 / 0 / 0 | 18 / 0 / 0 | 3548 / 1 / 32 / 1 | 615 |
| Ran | PR 3 | 442 / 0 / 11 | 30 / 0 / 0 | 5 / 0 / 0 | 18 / 0 / 0 | 3607 / 0 / 32 / 1 | 615 |
| Ran | PR 4 | 442 / 0 / 11 | 30 / 0 / 0 | 5 / 0 / 0 | 18 / 0 / 0 | 3610 / 0 / 32 / 1 | 615 |
| Ran | PR 5 | 442 / 0 / 11 | 30 / 0 / 0 | 5 / 0 / 0 | 18 / 0 / 0 | 3610 / 0 / 32 / 1 | 615 |

- **Ran** PR 5’s workspace column uses the kernel, lint, devserver and authority results from the two full-suite shards. The other rows use a dedicated workspace invocation.
- **Ran** Each docs generator verified 25 generated files and left its checkout clean. Each browser trace built `packages/bim-viewer/src/main.ts` with the devserver's browser, ESM, ES2022 and TypeScript settings, with no externals added. The traced closure of every viewer-reachable kernel input contained zero geometry package inputs and zero paths to `manifold-3d` or `node:module`.
- **Ran** PR 1 initial workspace failure in `packages/bim-kernel/__tests__/i9-import-apply.test.ts` · i9-import-apply joined records that outnumber the chunk size land whole, and a long chain is grouped in near-linear time
- **Ran** PR 1 initial workspace failure in `packages/bim-kernel/__tests__/q7-qto-perf.test.ts` · Suite failed to execute
- **Ran** PR 1 separately reran the files reported above. Exit 0. 14 tests passed and 0 failed.
- **Ran** PR 1 reran all suites in `packages/bim-kernel/`. Exit 0. Suites 437 / 0 / 11. Tests 3036 / 0 / 32 / 1.
- **Ran** PR 2 initial workspace failure in `packages/bim-kernel/__tests__/rich-text-notes.test.ts` · layout engine a 500-word note lays out in well under a frame (16 ms)
- **Ran** PR 2 separately reran the files reported above. Exit 0. 20 tests passed and 0 failed.
- **Ran** PR 2 reran all suites in `packages/bim-kernel/`. Exit 0. Suites 442 / 0 / 11. Tests 3162 / 0 / 32 / 1.
- **Ran** PR 2 passed 108 targeted tests covering the moved escaped-mesh reach correction, rigid-body and IFC behavior, the import guard, and geometry parity. The escaped-mesh cases exercise conservative reach and the absence of a finite reach when the mesh provider throws.
- **Ran** PR 1 older-page protocol suite exited 0 with 14 passing and 0 failing tests.
- **Ran** PR 2 older-page protocol suite exited 0 with 17 passing and 0 failing tests.

- **Ran** The initial concurrent test jobs encountered Cloud cgroup out-of-memory kills. PR 1's quantity-takeoff suite and the upstream batch-contract suite each reported a Jest worker SIGKILL. I stopped the initial PR 3 workspace invocation and limited the remaining workspace runs to one runner at a time. Before it stopped, PR 3 reported an absolute-cutoff failure in the room-grid incremental validation case.

### Live Showcase and MCP

- **Ran** PR 1 served the feasibility page and client bundle with HTTP 200. Through HTTP MCP, `inverse-formula` passed reference, check, preview, apply and model readback. Revision 1018 held through preview and advanced to 1019 after apply.
- **Ran** PR 2 served the feasibility page and client bundle with HTTP 200. Through HTTP MCP, `folding-door-positions` passed reference, check, preview, apply and model readback. Revision 1019 held through preview and advanced to 1020 after apply.
- **Ran** PR 3 served the feasibility page and client bundle with HTTP 200. Through HTTP MCP, `folding-door-motion` passed reference, check, preview, apply and model readback. Revision 1020 held through preview and advanced to 1021 after apply. The preview contained a motion clash.
- **Ran** PR 4 served the feasibility page and client bundle with HTTP 200. Through HTTP MCP, `folding-door-motion` passed reference, check, preview, apply and model readback. Revision 1020 held through preview and advanced to 1021 after apply. The preview contained a motion clash.
- **Ran** PR 5 served the feasibility page and client bundle with HTTP 200. Through HTTP MCP, `folding-door-motion` passed reference, check, preview, apply and model readback. Revision 1020 held through preview and advanced to 1021 after apply. The preview contained a motion clash.

- **Ran** The first PR 1 live script was refused by Showcase's strict provenance gate. Adding a public note to the local smoke script resolved it. The first PR 3 smoke did not reach server readiness. Its repeat completed the same flow.

## Full-suite comparison

**Ran** Both revisions ran both Jest shards with the R7 CI reporter command, preserving the recorded exits and exact failed cases.

| Evidence | Revision | Shard | Exit | Suites passed / failed / skipped | Tests passed / failed / skipped / todo |
| --- | --- | --- | --- | --- | --- |
| Ran | `43d4e911` | 1/2 | 1 | 556 / 6 / 10 | 3952 / 9 / 32 / 0 |
| Ran | `43d4e911` | 2/2 | 1 | 558 / 2 / 11 | 3657 / 5 / 28 / 1 |
| Ran | PR 5 | 1/2 | 1 | 567 / 1 / 10 | 4078 / 3 / 32 / 0 |
| Ran | PR 5 | 2/2 | 1 | 565 / 1 / 11 | 3777 / 4 / 28 / 1 |

#### Both revisions

- **Ran** `packages/bim-script/__tests__/x11-runner-conformance.test.ts` · x11-runner-conformance a runner that allows the network fails it
- **Ran** `packages/bim-script/__tests__/x11-runner-conformance.test.ts` · x11-runner-conformance a runner that meets the contract passes every check
- **Ran** `packages/bim-script/__tests__/x11-runner-conformance.test.ts` · x11-runner-conformance the memory cap holds when the host runs with a raised heap
- **Ran** `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts` · agent processes stop with the runner SIGINT to the runner stops the agent and its child, and still stops the runner
- **Ran** `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts` · agent processes stop with the runner SIGTERM to the runner stops the agent and its child, and still stops the runner
- **Ran** `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts` · agent processes stop with the runner a child left behind by an agent that exited is stopped when the agent's run ends
- **Ran** `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts` · agent processes stop with the runner stopAllAgents stops a running agent and the child it started

#### Upstream only

- **Ran** `packages/bim-devserver/__tests__/firm-part-restart.test.ts` · admits one winner when two independent server processes publish different edits from the same base
- **Ran** `packages/bim-devserver/__tests__/firm-part-restart.test.ts` · declines colliding size IDs, clears the browser intent, and accepts the corrected family
- **Ran** `packages/bim-devserver/__tests__/firm-part-restart.test.ts` · recovers the original receipt after a lost reply, server restart, and another publish
- **Ran** `packages/bim-devserver/__tests__/local-drawing-sets.test.ts` · prints and issues from the saved model, with the same PDF and history available after a restart
- **Ran** `packages/bim-kernel/__tests__/batch-contracts.test.ts` · Suite failed to execute
- **Ran** `packages/bim-kernel/src/__tests__/trade-terms.test.ts` · trade terms in packages/bim-kernel (shrink-only) no term's total rises and no new file uses one
- **Ran** `packages/bim-pack-civil/__tests__/c5v-landxml-cutfill.test.ts` · grading surfaces in the model uses the 2D spatial grid to evaluate a 2,048 x 2,048 face site TIN accurately and quickly
- **Ran** `packages/bim-pack-electrical/__tests__/photometrics.test.ts` · Performance benchmark: 20-room building on 2 ft grid evaluates a 20-room office building with walls and 40 luminaires fast in both cavity-bounce and 4-bounce patch radiosity modes

#### PR 5 only

- **Ran** No failed cases in this group.

- **Ran** The initial upstream shard reported server-startup failures in the firm-part and drawing-set tests and a Jest worker SIGKILL in the batch-contract suite. Those exits remain in the comparison.
- **Ran** On Node 24, the upstream and PR 5 script-runner conformance suites reported the same three failed cases and the same child heap-limit rejection. On the original R7 Node version, Node 22.22.0, that complete suite passed all four tests on both the pinned upstream and the PR 5 implementation tip. The paired full-suite runs use the Cloud image's Node 24 and retain their original exits.
- **Ran** All seven failed PR 5 cases also failed upstream. PR 5 passed the firm-part restart, local drawing-set and authority image-package suites that cover the five historical R7 regressions.
- **Ran** The isolated child-process suite under a local Linux child reaper exited 0 on pinned upstream and 0 on PR 5. The full-suite process checks retain their original Cloud exits.

## Commit map

| Evidence | PR | Source | Stacked commit |
| --- | --- | --- | --- |
| Ran | 1 | `16d9d61a` | `cd729cc` |
| Ran | 1 | `5bede47b` | `d9fd352` |
| Ran | 2 | `654e17b9` | `676f693` |
| Ran | 2 | `7d7a03d5` | `b25b65d` |
| Ran | 2 | `47b1f266` | `190a87b` |
| Ran | 2 | `b99bbafd` | `f88382d` |
| Ran | 2 | `ae8451e5` | `9311498` |
| Ran | 2 | `a59bf9b6` | `e5534df` |
| Ran | 3 | `0234054a` | `118d15e` |
| Ran | 3 | `ad696953` | `57aef13` |
| Ran | 3 | `6d7690cb` | `35c5513` |
| Ran | 3 | `3beba66f` | `86dbfab` |
| Ran | 3 | `371beaee` | `e5b7bfb` |
| Ran | 3 | `09b4795c` | `a8c6f89` |
| Ran | 3 | `49e5487a` | `4d3065a` |
| Ran | 3 | `c0c0ef8d` | `f64a17e` |
| Ran | 3 | `7e201f57` | `232004f` |
| Ran | 3 | `bd3eceb3` | `eeeb735` |
| Ran | 3 | `8c55ccd6` | `59dce80` |
| Ran | 3 | `8faa359c` | `4498483` |
| Ran | 4 | `233ac7b7` | `4e42344` |
| Ran | 4 | `7e9c833e` | `4e42344` |
| Ran | 5 | `9a9148ef` | `62666f5` |
| Ran | 5 | `dff33bf7` | `62666f5` |

**Read** Source commits `d2c4156b` and `f1b2fc4e` are the historical reports. The R7B implementation is mapped by hunk above.

## Fork receipts

- **Ran** `git ls-remote origin dot/bd02-pr1` returned `d9fd3526e226a844d7b17b10742a67de823e6f28  refs/heads/dot/bd02-pr1` (exit 0). Push exited 0.
- **Ran** `git ls-remote origin dot/bd02-pr2` returned `e5534df1571c360b32a18dc8423a8c9bf3ac2a69  refs/heads/dot/bd02-pr2` (exit 0). Push exited 0.
- **Ran** `git ls-remote origin dot/bd02-pr3` returned `44984834686598c7f53c3a65a0438d31aa35cff5  refs/heads/dot/bd02-pr3` (exit 0). Push exited 0.
- **Ran** `git ls-remote origin dot/bd02-pr4` returned `4e423442d7d7803ad88d6f775ada562692c0588b  refs/heads/dot/bd02-pr4` (exit 0). Push exited 0.
- **Ran** `git ls-remote origin dot/bd02-pr5` initially returned `62666f5b4942b4b47a30ec8bf95b7ed49b98b8ca  refs/heads/dot/bd02-pr5` for the published code-only tip.
- **Design** PR 5's tested SHA appears in the checks table. The delivery commit adds this report as its child. Its literal delivery SHA and independent `git ls-remote origin dot/bd02-pr5` output are in the delivery receipt, since a commit cannot embed its own SHA.

## Checks outside this run

- **Read** The original attachments could not be compared with the built branches from this Cloud seat.
- **Design** Station 9, benchmark measurements, live PostgreSQL, a built or deployed authority image, and interactive browser rendering are outside this verification. The authority Jest suite covers the store simulation and image-dependency assertion. The live Showcase check covers the actual HTTP and WebSocket-backed MCP entry points.
