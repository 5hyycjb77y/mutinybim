# K1 kernel merge proposal

**ran** — Tested merge `2140428025a57c0064552ddf4e77e5fe7b1f0daa` on the fork branch `dot/kernel-pr1-main`. Its first parent is `claude/kernel-pr1` at `07d70db7d6617ee7d13ac310856b3e83c5f7e0ea`. Its second parent is `permitzip/mutinybim:main` at `855ebce397775d66f6c820b6ba0e45a7b7c21d86`. The common ancestor is `92e7dfcf127c8cf0743b17986ba39aa08d5ed8b8`. Git preserved both histories.

**ran** — Before checkout, the GitHub discussion timeline for [upstream #439](https://github.com/permitzip/mutinybim/pull/439) returned zero issue comments, inline comments and review submissions. The separate review query also returned zero. Remote reads confirmed the fork source SHA, the PR head and upstream main, and found the proposal branch name available. The merge command was `git merge --no-ff --no-commit 855ebce397775d66f6c820b6ba0e45a7b7c21d86`.

**read** — K0 identified the accepted batch-2 content and confirmed that dropped items 2.2 and 2.3 were absent. The handoff identified `tools/docs/__tests__/docs-current.test.ts` as the sole historical #439 CI failure. This proposal carries the accepted source tip. Batches 3 and 4 remain frozen.

## Conflict resolution

**ran** — Git marked only `packages/bim-sync/src/protocol-version.ts` conflicted. It emitted two conflict blocks.

1. **Feature definitions, lines 266–269.** Each parent appended its feature after `siteLocation`. Kept upstream’s `underlaysCad3d` and its description of plane placement, vector geometry and layers. Kept the proposal’s `partsFormulaInverseTrig` and its description of how older peers handle formulas. The associated imports and upstream’s `routingProfilePaths` definition merged cleanly.
2. **Client and server advertisements, lines 296 and 299.** Each array occupied one source line, so Git grouped the two arrays in one conflict. Kept upstream’s `routingProfilePaths` in its routing position and `underlaysCad3d` at the end of its list, then appended the proposal’s `partsFormulaInverseTrig` to each array. Compared each result to the union of the corresponding parent arrays. The client has 85 unique entries and the server has 83. Both unions matched exactly. A runtime assertion using Node with `--import tsx` called `clientProtocol()` and `serverProtocol()`. Both returned version 2, and each advertised `parts:formula_inverse_trig_1`, `routing:profile_paths` and `underlays:cad_3d_placement` exactly once.

**design** — The parent additions use distinct keys and already specify which peers advertise them. The resolution preserves both parents’ choices. It introduces no protocol version bump or new compatibility rule.

**ran** — The only other file changed by both parents was the generated `packages/bim-plugin/src/skill-files.ts`. Git merged it automatically, and the plugin generator reproduced it without a diff. Before this report, the delta against upstream covered the same 17 paths as the original proposal. All 15 files changed only by the proposal matched its parent byte-for-byte. All 260 files changed only by upstream matched upstream, including the root lockfile. The authority lockfile also matched upstream.

## Verification

**read** — The root npm workspaces are `packages/*`. The authority is a separate npm project with its own lockfile. Root Jest discovers the five requested package/service directories. The import-layer suite also checks the import-cycle baseline.

**ran** — Commands below used Node `v22.23.5` and npm `10.9.11`. Commands ran from the repository root except the authority install. The temporary Node/npm installation and npm cache were outside the checkout.

| Command | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` | Passed. Installed 918 packages. npm reported Babel peer-dependency and deprecation warnings. |
| `npm ci --no-audit --no-fund` in `services/bim-authority` | Passed. Installed 11 packages. |
| `node packages/bim-script/scripts/write-examples.mjs` | The generated example sources were current. |
| `node --import tsx packages/bim-plugin/scripts/write-files.ts` | Regenerated plugin files. Output matched the merge. |
| `npm run docs` | Wrote 0 and removed 0 of 27 generated files. |
| `npm run docs:check` | Passed for all 27 files. |
| `npm run typecheck:authority` | Passed. |
| `npm run lint` | ESLint and the boundary/license script passed. The script checked 38 Apache-2.0 packages. |
| `npm test -- --runInBand --runTestsByPath tools/docs/__tests__/docs-current.test.ts packages/bim-kernel/src/__tests__/import-layers.test.ts` | Both suites passed, including the historical #439 test. All 6 tests passed. |
| `npm run typecheck` | Passed for the package TypeScript project. |

**ran** — The five-directory Jest invocation used the shared-runner setting from CI.

```sh
MUTINYBIM_PERF_BUDGETS=relative npm test -- --maxWorkers=2 --json --outputFile=/tmp/k1-suites.json 'packages/(bim-kernel|bim-lint|bim-sync|bim-plugin)/|services/bim-authority/'
```

**ran** — Jest exited 0 in 684.346 seconds. It discovered 574 suites. Of these, 562 passed and 12 were skipped. Across 3,875 tests, 3,841 passed, 33 were skipped and one was marked todo. All six snapshots passed. Jest reported that one worker needed a forced exit during teardown.

| Directory | Suites passed / discovered | Tests passed | Skipped | Todo |
| --- | ---: | ---: | ---: | ---: |
| `packages/bim-kernel` | 459 / 470 | 3,166 | 32 | 1 |
| `packages/bim-lint` | 33 / 33 | 226 | 0 | 0 |
| `packages/bim-sync` | 51 / 52 | 227 | 1 | 0 |
| `packages/bim-plugin` | 1 / 1 | 22 | 0 | 0 |
| `services/bim-authority` | 18 / 18 | 200 | 0 | 0 |

## Untested paths

**read** — The 33 skips are opt-in performance cases. In the kernel they cover A9, C10, F11, J9, K10, K11, L11, O8, P10, R5G, T8 and the S9 signature/chain timing cases. In sync they cover W11. The kernel’s existing todo in `pipe-plus-tee.test.ts` concerns a 1/8 bend becoming a wye at 45°. The authority checks include in-memory Postgres stand-ins. Live PostgreSQL recovery, deployed mixed-version clients, browser end-to-end behavior, calibrated benchmarks and Jest suites outside the requested directories and the explicit docs check were untested.
