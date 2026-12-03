# Kernel R7B

**Ran** records work executed in this Codex Cloud environment. **Read** attributes evidence to source, history, or the earlier R7 report. **Design** explains the implementation and check scope.

## Verdict and revisions

- **Ran** All five R7 regressions reproduced independently on the exact parent and passed independently on the fix. The devserver and authority workspace suites passed on the fix. The feasibility viewer loaded and rendered in Chromium through the Showcase devserver.
- **Ran** The pinned parent was `d2c4156b025da1f74730dcc7af9f322870c02989` on the fork's `dot/bd02-r7-main43d`. The full Jest run used source commit `85d669a1e7214d8e6cb8c8dd27753329b4122bd1` on `dot/bd02-r7b-main43d`.
- **Ran** The delivery tip is the report-only child of the tested source. Resolve it with `git log -1 --format=%H dot/bd02-r7b-main43d -- REPORT-R7B.md` in the delivery checkout. The detached copy of the report and the delivery receipt record the literal SHA, which a tracked file cannot include in its own commit. Both new commits use `chump <291332255+5hyycjb77y@users.noreply.github.com>`.

## Cause and introducing commits

- **Ran** At upstream `43d4e9113112a7a07e3f3240b96ffe8e5db1281e`, `git grep -n '@permitzip/bim-geometry' <revision> -- packages/bim-kernel/src` found five imports, all declared `import type`. The same inspection at `b96116da8d1a9046a1e91abda52b7b34afc7bb74` and the R7 parent found the same three mixed value/type declarations in the table below.
- **Ran** For each row, I ran `git log --format='%H %s' -S'<needle>' <revision> -- <file>` in both histories. Paths in the table are under `packages/bim-kernel/src/part-model/`.

| Evidence | File | Pickaxe needle | Introduced on R7 | Before the rebase, through `b96116da` |
| --- | --- | --- | --- | --- |
| Ran | `engine.ts` | `IDENTITY_MAT4, meshBounds` | `0234054a83a83223b7aec3d8a46b8e60134aca8f` | `419375cc0d9582afd883bbe70d1894e52c985a29` |
| Ran | `resolve-2.ts` | `applyMat4 as apply` | `47b1f266ad18b5e472b53d1192f16eec98aaf833` | `1bcc02dbac6957242278cc2bff8e2da36a9c99e0` |
| Ran | `resolve-3.ts` | `IDENTITY_MAT4 as IDENTITY` | `47b1f266ad18b5e472b53d1192f16eec98aaf833` | `1bcc02dbac6957242278cc2bff8e2da36a9c99e0` |

- **Read** The engine import arrived in `feat(lint): motion in the coordination check`. Both resolver imports arrived in `feat(kernel): positions name parameter values, and travel sweeps a range`. The geometry root re-exports the Manifold engine, whose loader uses `import("manifold-3d")`. Manifold's implementation dynamically imports `node:module`. The authority image scanner follows the same kernel value imports as reachable package edges. Its tsconfig already maps the geometry types to `program.ts`, and its staging script and Dockerfile both omit the geometry runtime.
- **Design** `part-model/mat4.ts` holds the four kernel-local helpers and imports only the geometry types. The three callers use relative value imports from this file. The original `resolve-2.ts` aliases are retained, and the helpers stay internal. The source diff is confined to the three callers, this module, and two tests. Package manifests, lockfiles, geometry exports, authority staging and Dockerfile are outside that diff.

## Guard and parity

- **Design** `geometry-type-only.test.ts` parses kernel source with the TypeScript AST. It enforces declaration-level `import type` and `export type` and catches literal runtime imports, including re-exports, side-effect imports, dynamic `import()`, `require()` and import-equals syntax. It skips tests. Computed runtime module specifiers are outside this source guard's scope.
- **Ran** I copied the guard into a temporary `git archive` of `d2c4156b` and ran it there with the root install. Jest exited **1** and identified exactly `part-model/engine.ts:1`, `part-model/resolve-2.ts:1` and `part-model/resolve-3.ts:1` as runtime imports. Both runs executed the same guard with `--runInBand --runTestsByPath packages/bim-kernel/src/__tests__/geometry-type-only.test.ts`. The archived production source stayed at the exact parent and the guard's SHA-256 matched the file in the fix.
- **Ran** The guard and parity suites on the fix exited **0**, with 2 suites and 14 tests passing. The parity tests compare with the original `bim-geometry/src/program.ts` using strict equality. They cover identity, translation, rotation, reflection and scaling, all 16 pairwise matrix products, and empty, single-vertex, multi-vertex and partial-vertex bounds inputs. A separate TypeScript AST comparison confirmed the four declarations are text-identical. The copied bounds function uses a private object with the original empty bounds.

## The five cases

**Ran** These are new R7B runs. Each row uses `npx jest --maxWorkers=2 --runTestsByPath <file> -t '^<full name>$' --json --testLocationInResults` with a separate output file. `REPORT-R7.md` supplies earlier file-level results and the upstream baseline.

| Evidence | File | Exact Jest case name | R7B parent exit | R7B fix exit |
| --- | --- | --- | ---: | ---: |
| Ran | `firm-part-restart.test.ts` | recovers the original receipt after a lost reply, server restart, and another publish | 1 | 0 |
| Ran | `firm-part-restart.test.ts` | declines colliding size IDs, clears the browser intent, and accepts the corrected family | 1 | 0 |
| Ran | `firm-part-restart.test.ts` | admits one winner when two independent server processes publish different edits from the same base | 1 | 0 |
| Ran | `local-drawing-sets.test.ts` | prints and issues from the saved model, with the same PDF and history available after a restart | 1 | 0 |
| Ran | `image-packages.test.ts` | bim-authority image packages every package the server reaches is staged, copied and mapped | 1 | 0 |

- **Ran** The four devserver cases stopped at startup on the parent with esbuild's `Could not resolve "node:module"` at `node_modules/manifold-3d/manifold.js:1:326`. The authority guard returned `["bim-geometry"]` for the missing reachable packages on the parent.
- **Ran** The complete devserver workspace on the parent exited **1** with 3 passing and 2 failing suites and 4 passing and 4 failing tests. The complete authority workspace exited **1** with 17 passing and 1 failing suite and 184 passing and 1 failing test. On the fix, devserver exited **0** with 5 suites and 8 tests passing. Authority exited **0** with 18 suites and 185 tests passing.

## Viewer entry trace

- **Ran** I rebuilt `packages/bim-viewer/src/main.ts` with `bundleClient()`'s esbuild settings from `packages/bim-devserver/src/server.ts`. The build used browser platform, ESM, ES2022, inline source maps, `packages/tsconfig.bim.json`, and kept output in memory. Enabling the esbuild metafile supplied the import graph.
- **Ran** The parent trace exited **1**. A second diagnostic build externalized only `node:module` to expose the graph. The viewer reached the kernel through `main.ts → app.ts → bim-kernel/src/index.ts`. From there, `part-model/index.ts` reaches the engine and `parts.ts` reaches the resolvers. All three paths continued via `bim-geometry/src/index.ts → manifold-engine.ts → manifold-3d/manifold.js → node:module`.
- **Ran** The fix trace exited **0** with the original settings and an empty external list. The entire viewer graph, including the transitive closure of its 615 kernel inputs, contained zero geometry source files and zero paths to either `manifold-3d` or `node:module`.
- **Ran** Through `npm run demo`, `/feasibility` and `/feasibility/client.js` both returned HTTP 200. Headless Chromium 156 loaded the route, reached `Live` over the local WebSocket, and rendered both the plan and sheet SVGs. The four repaired integration cases exercised the real server and local publish, restart and print/issue routes. The `npm run example -- folding-door-motion` CLI check exited **0**, applied five edits in one approval, and produced two parts, two part types, one level and one determination.

## Full suite and comparison with the pinned upstream result

- **Ran** The Cloud runner used Debian 13.7 on Linux x86-64, Node 22.22.0, npm 11.19.1, the root and authority `npm ci --no-audit --no-fund` installs, `CI=true`, `MUTINYBIM_PERF_BUDGETS=relative` and two Jest workers. The fixed suite ran once in two sequential shards using the command below, with a separate `results` path for each shard.
- **Read** R7 recorded the same software versions and worker count. This task used a fresh Cloud instance, so host load and process state can differ. The upstream and rebased results below are transcribed from `REPORT-R7.md`. R7's tested rebase was `dff33bf78969b6b270af804a0e28e6496c4ad264`, the source parent of `d2c4156b`.

```bash
CI=true MUTINYBIM_PERF_BUDGETS=relative node .github/scripts/ci-report.cjs run \
  --kind jest --name Jest --json "$results" -- \
  npx jest --shard="$shard/2" --maxWorkers=2 --json --testLocationInResults --outputFile="$results"
```

| Evidence | Run | Exit | Suites (passed / failed / skipped) | Tests (passed / failed / skipped / todo) |
| --- | --- | ---: | --- | --- |
| Read | Pinned upstream 1/2 | 0 | 562 / 0 / 10 | 3,965 / 0 / 32 / 0 |
| Read | Pinned upstream 2/2 | 1 | 558 / 2 / 11 | 3,657 / 5 / 28 / 1 |
| Read | **Pinned upstream total** | — | 1,120 / 2 / 21 | 7,622 / 5 / 60 / 1 |
| Read | **R7 rebased total** | 1 / 1 | 1,128 / 4 / 21 | 7,839 / 9 / 60 / 1 |
| Ran | R7B 1/2 | 0 | 568 / 0 / 10 | 4,081 / 0 / 32 / 0 |
| Ran | R7B 2/2 | 1 | 564 / 2 / 11 | 3,776 / 5 / 28 / 1 |
| Ran | **R7B total** | — | 1,132 / 2 / 21 | 7,857 / 5 / 60 / 1 |

- **Ran** All five R7 cases passed in the fixed full run. Compared with the pinned upstream results, R7B passed 12 more suites and 235 more tests. Both runs recorded five failures. Four were the same agent-process cases. The fifth was the upstream photometrics threshold in R7's baseline and the kernel room-grid threshold in R7B. All 18 photometrics tests passed on R7B.
- **Read** R7 recorded four failures in `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts` on both upstream and its rebased code. **Ran** R7B repeated the four child-liveness failures in `stopAllAgents`, the exited-agent case, SIGINT and SIGTERM. All four sampled child PIDs appeared as zombies under PID 1. The tests use signal 0 to probe whether a PID exists, which still finds a zombie.
- **Ran** Shard 2 also failed `w8 validate.incremental perf › lane F's room grid with 21,760 heads of a missing type: no issue-by-issue matching` in `packages/bim-kernel/__tests__/w8-incremental-validate-perf.test.ts`. The case exceeded its absolute cutoff. The test file has the same Git blob at the pinned upstream, R7 parent and R7B source. It passed in the dedicated kernel and lint run and in a named isolated rerun, which exited **0**. The full-suite result retains the failure.
- **Ran** `schedule-engine-v2.test.ts` passed all 19 tests. `script-sent-once.test.ts` passed all 11 tests. The fixed run retains the Jest logs and JSON results for each shard.

- **Ran** The dedicated kernel and lint Jest run exited **0** with 472 passing suites and 3,417 passing tests, 11 skipped suites, 32 skipped tests and one todo. Root typecheck, authority typecheck, ESLint and the docs check each exited **0**. The docs check verified 25 generated files. Jest emitted worker teardown warnings in the full and dedicated runs.

## Outside this run

- **Read** `REPORT-R7.md` records previous live database and image-build limitations. **Ran** This run exercised the model-server workspace, including its image package assertion, and the repository's simulated store tests. **Design** Live PostgreSQL, a built authority Docker image, a deployed authority and browser interaction beyond the feasibility smoke and the existing Jest flows were outside scope.
- **Design** Station 9 and performance claims were outside scope. The full-suite comparison preserves recorded process and threshold failures separately from the five R7 regressions.
