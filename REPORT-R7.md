# Kernel series R7

**Ran** marks a command, test, or inspection performed in this Codex Cloud container. **Read** marks a fact from source, history, or the brief. **Design** marks a resolution, rationale, or expected behavior.

## Revisions and diff size

| Evidence | Input | Commit SHA | Tree SHA |
| --- | --- | --- | --- |
| Ran | Fork source `astra/bd02-r6` at intake | `5d71802166726f9adeb9194d2749009657471efa` | `831cb7f40a8f5ca89b671e351cdde96393f0396b` |
| Ran | Trimmed branch `dot/bd02-r7` | `97857cb51b2f962ce9687e1866e662de290d2450` | `d1a42e13ec9f673a362eb759308ef478fa9ecfd6` |
| Ran | Rebased code on `dot/bd02-r7-main43d` | `dff33bf78969b6b270af804a0e28e6496c4ad264` | `858c532187a4756951f39aea0291f3e3d38285ce` |
| Ran | Pinned upstream comparison | `43d4e9113112a7a07e3f3240b96ffe8e5db1281e` | `d8b5142ede8498938189e5a43c4cc3e22aedeb82` |

- **Design** The rebased row identifies the exact tested code. The delivery commit adds this report and has that commit as its parent. Git cannot embed a commit's own SHA or tree SHA in a file in that tree.
- **Ran** `git diff --shortstat 731c1bb dot/bd02-r7` reported 94 files, 9,978 insertions and 463 deletions. The tested rebase against `43d4e911` reported 93 files, 9,859 insertions and 459 deletions. With this report the branch diff contains 94 files, 9,958 insertions and 459 deletions.
- **Ran** Comparing package manifests and lockfiles to each branch's base showed no changes. `git diff --check` passed on the rebased series. A range-diff paired all 24 commits with the trimmed series. The rebase used `git rebase --onto 43d4e9113112a7a07e3f3240b96ffe8e5db1281e 70042d0a` with per-commit documentation checks on the feature commits and the final code commit.
- **Read** Upstream `7dbb224` contains the squash for #358. The cutoff `70042d0a` excluded its two source commits from the replay. Upstream #404's `name === "keynote"` exception is present in the rebased `packages/bim-kernel/src/parts.ts`.
- **Ran** Batch 2.1 (`aea9de48`) and 2.4 (`5d718021`) retained their original authors. Batch 2.2 (`67909193`) and 2.3 (`15eb9c12`) were omitted. Git applied 2.4 without an unmerged path. I inspected the overlapping motion code against the source patch and confirmed that it kept the 2.4 changes without importing the single-pass sweep from 2.3.
- **Design** The final trim restores component-wise `Math.hypot` in `crossLength` and `dist` so those calls avoid constructing intermediate arrays. Lint keeps its private `IDENTITY_MAT4`, and the kernel entry point drops the geometry re-export. Shared rigid and box math and vector operations in the solvers stay in 2.4.

## Rebase conflicts

**Ran** Git stopped on eight commits with 15 conflicted file occurrences across 11 paths. The resolutions below are labelled **Design**. The batch 1 and retained batch 2 commits replayed cleanly.

| Incoming commit | File | Resolution |
| --- | --- | --- |
| `bd2775e` | `packages/bim-sync/src/protocol-version.ts` | **Design** Kept the upstream features and added `partsFormulaInverseTrig` to the feature registry and both client and server capability lists. |
| `dbbc053` | `packages/bim-sync/src/protocol-version.ts` | **Design** Kept the upstream features and added `geometryPartMechanism1` to the feature registry and both client and server capability lists. |
| `b5f68fa` | `docs/reference/README.md` | **Design** Regenerated the merged reference index from both upstream and folding-door sources. |
| `b5f68fa` | `packages/bim-script/src/examples.generated.ts` | **Design** Rebuilt from `examples/*.ts`, retaining `export-3d-object` and adding `folding-door-mechanism`. |
| `1bcc02d` | `packages/bim-sync/src/protocol-version.ts` | **Design** Kept the upstream features and added `partsPositionValues` to the feature registry and both client and server capability lists. |
| `1bcc02d` | `docs/reference/README.md` | **Design** Regenerated the reference index for the combined upstream and motion features. |
| `1bcc02d` | `docs/reference/commands.md` | **Design** Regenerated from the merged command definitions including set_part_position. |
| `1bcc02d` | `packages/bim-kernel/src/command-core.ts` | **Design** Kept both upstream refreshValidationMessages and the series placedPoseIssue import. |
| `1bcc02d` | `packages/bim-script/src/reference-entries.ts` | **Design** Preserved upstream building site and thermal entries alongside equipment.setPosition. |
| `419375c` | `packages/bim-lint/__tests__/c6x-lint-order.test.ts` | **Design** Excluded the motion IDs alongside upstream open-run-end and envelope IDs in both historical-order filters. |
| `419375c` | `packages/bim-lint/__tests__/rules.test.ts` | **Design** Expected all four unavailable motion rules alongside the upstream envelope rules in the empty-model fixture. |
| `7b0b3a3` | `packages/bim-plugin/src/skill-files.ts` | **Design** Regenerated the bundled skill module from the merged skill Markdown, retaining upstream guidance and the motion finding read. |
| `59a6280` | `packages/bim-lint/src/engine.ts` | **Design** Kept upstream levelElevationOf and loadPointPosition and added elementsOfKind for scoped motion reach. |
| `10520bd` | `docs/reference/README.md` | **Design** Regenerated the index to include the folding-door motion example and preserve upstream entries. |
| `10520bd` | `packages/bim-first-party/src/seed/showcase.ts` | **Design** Merged the upstream utility handoff imports with partDefinition for the parked cabinet next to FD-1. |

- **Ran** `npm run docs` rebuilt the reference at each generated-document conflict. The repo's example generator rebuilt the bundled examples and verified the later folding-door additions. The plugin workspace's `build:files` regenerated the skill bundle from the merged Markdown. Review of the batch diff showed implementation and test changes only. The final rebased `npm run docs:check` passed with 25 files.

## Detail-blind regression test

- **Design** The test iterates all three source examples. For every candidate accepted by `isDetailBlind` it calls `resolvePartModel` independently at coarse, medium and fine detail. It checks for clean resolution and uses `toStrictEqual` on the programs and bodies. It also checks that at least one example qualified. The examples currently accepted are the floor drain and folding leaves. The `isDetailBlind` docstring now states that it returns true only when every detail level builds the same solid.
- **Ran** The new test passed before mutation. I changed only the classifier to accept a model containing `panel_recess`, which incorrectly classified the rooftop unit as detail-blind. The isolated Jest run exited 1 on the program equality assertion. Its diff showed the extra `panel_recess` cut at medium detail. I restored the classifier, and the same test passed in the finished trimmed branch's focused run.

## Trimmed branch checks

- **Ran** The ten explicitly selected spatial, mechanism, part-model and motion suites passed all 223 tests. `npm run typecheck` passed. `npm run docs:check` passed with 24 files.
- **Ran** An initial `--findRelatedTests` run followed imports into MCP and editor. I stopped that run and used the named kernel and lint files for the focused check. Before it stopped, `script-sent-once.test.ts` recorded a reference size assertion failure (10,021 against a strict 10,000-character ceiling).
- **Ran** The isolated trim rerun of `script-sent-once.test.ts` reproduced that assertion failure, with 10 passing and one failing test. The complete kernel and lint run passed 459 suites and 3,323 tests, with 11 skipped suites, 32 skipped tests and one todo.
- **Ran** GitHub returned `97857cb51b2f962ce9687e1866e662de290d2450` for the newly created fork ref `refs/heads/dot/bd02-r7`.

## Rebased and upstream CI suite

- **Ran** Both revisions ran in separate checkouts in this Cloud container with Node 22.22.0 and npm 11.19.1. Each checkout used `npm ci --no-audit --no-fund` at the root and in `services/bim-authority`. For each revision I ran both CI shards with the workflow's relative perf flag and two Jest workers.

```bash
CI=true MUTINYBIM_PERF_BUDGETS=relative node .github/scripts/ci-report.cjs run \
  --kind jest --name Jest --json "$RUNNER_TEMP/ci-artifacts/jest-results.json" -- \
  npx jest --shard="$shard/2" --maxWorkers=2 --json --testLocationInResults \
  --outputFile="$RUNNER_TEMP/ci-artifacts/jest-results.json"
```

- **Ran** I also ran `npm run example -- folding-door-motion --out <ledger-dir>` through the project CLI. It applied five edits in one approval and produced a model with two parts, two part types, one level, and one determination.
- **Ran** The rebased root typecheck also passed. Both the rebased and pinned upstream isolated runs of `script-sent-once.test.ts` passed all 11 tests. The reference-size failure above is specific to the trimmed branch in these runs.

| Evidence | Run | Exit | Suites (passed / failed / skipped) | Tests (passed / failed / skipped / todo) |
| --- | --- | ---: | --- | --- |
| Ran | Rebased, shard 1/2 | 1 | 565 / 2 / 10 | 4,066 / 4 / 32 / 0 |
| Ran | Rebased, shard 2/2 | 1 | 563 / 2 / 11 | 3,773 / 5 / 28 / 1 |
| Ran | **Rebased, total** | | 1,128 / 4 / 21 | 7,839 / 9 / 60 / 1 |
| Ran | Pinned upstream, shard 1/2 | 0 | 562 / 0 / 10 | 3,965 / 0 / 32 / 0 |
| Ran | Pinned upstream, shard 2/2 | 1 | 558 / 2 / 11 | 3,657 / 5 / 28 / 1 |
| Ran | **Pinned upstream, total** | | 1,120 / 2 / 21 | 7,622 / 5 / 60 / 1 |

### Failure-by-failure comparison

| Evidence | File | Classification | Rebased full → alone | Upstream full → alone | Diagnosis |
| --- | --- | --- | --- | --- | --- |
| Ran | `packages/bim-devserver/__tests__/firm-part-restart.test.ts` | New relative to pinned upstream | 3 failed → 1 passed, 3 failed | passed → 4 passed | Lost-receipt recovery, size-ID collision recovery, and competing publishers all stop at server startup. Browser esbuild cannot resolve Manifold's dynamic `node:module` import. |
| Ran | `packages/bim-devserver/__tests__/local-drawing-sets.test.ts` | New relative to pinned upstream | 1 failed → 1 failed | passed → 1 passed | The print, issue and restart scenario stops at server startup on the same browser-bundle error. |
| Ran | `packages/bim-pack-electrical/__tests__/photometrics.test.ts` | Pre-existing, observed only on upstream in the full runs | passed → 18 passed | 1 failed → 17 passed, 1 failed | The 20-room photometrics case exceeded an absolute threshold in upstream's full run. The assertion is present in the same file on both revisions. |
| Ran | `services/bim-authority/__tests__/image-packages.test.ts` | New relative to pinned upstream | 1 failed → 1 passed, 1 failed | passed → 2 passed | The reachable-package assertion finds `bim-geometry` missing from `stage.sh` and the Dockerfile. The TypeScript path mapping is already present. |
| Ran | `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts` | Pre-existing | 4 failed → 4 failed | 4 failed → 4 failed | The `stopAllAgents`, exited-agent child, SIGINT and SIGTERM cases all fail the child-liveness assertion. The sampled child PIDs were zombies under PID 1, so the signal-0 probe still found a PID. |

- **Ran** The rebase had five new failing tests in three files. The other four rebased failures matched upstream and reproduced in isolation. The sole upstream-only failure was the photometrics threshold, which also failed when run alone upstream. The corresponding rebased file passed both runs.
- **Ran** Isolated runs used `CI=true MUTINYBIM_PERF_BUDGETS=relative npx jest --maxWorkers=2 --runTestsByPath <file> --json --testLocationInResults`, with a separate output file for each run. The run ledger retains the four shard commands, JSON results, isolated logs and conflict decisions.
- **Ran** A browser bundle trace using the devserver's viewer entry and esbuild settings showed runtime imports of `@permitzip/bim-geometry` from the series' kernel resolver and engine code. They reach `manifold-3d` and then `node:module`. The bundle succeeded under the same settings upstream. The runtime dependency also explains the authority image-package guard failure.
- **Ran** `schedule-engine-v2.test.ts` passed all 19 tests on both revisions. No other absolute-threshold assertion failed in either full suite. The PostgreSQL store simulation passed all three tests on both revisions.

## Checks outside this run

- **Read** The fork lacks the Station 9 model. Its parity run and performance measurement are reserved for the later Mac or Colab session.
- **Design** The old 727 total should be re-baselined because upstream added six envelope lint rules and `open-run-end`. The expected motion comparison remains 44 findings and 48 pairs.
- **Ran** This container had no PostgreSQL server listening on port 5432 or PostgreSQL executable available. The Jest test for recreating a stored part ID uses an in-memory SQL simulation. Live database behavior and the model-server Docker build remain unchecked. The viewer bundle failure blocked the affected devserver end-to-end flows. The folding-door CLI check completed independently.
