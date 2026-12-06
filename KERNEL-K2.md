# K2 kernel restack

The proposal replays the four frozen slices onto fork PR1 at `715c9b7be50a7e0f78c09c71cf1b92720f6a7c87`. Its tested K1 merge is `2140428025a57c0064552ddf4e77e5fe7b1f0daa`, with upstream main at `855ebce397775d66f6c820b6ba0e45a7b7c21d86`. PR2 and the live PR1 have merge base `cc131f132747ee643618bc9e8a061f6ee8de78a3`. The first original PR2 commit is its direct child. The three subsequent original slice bases are the preceding frozen tips. K2 adds no dependency, lockfile, original feature or batch 3/4 change. The original `REPORT-STACK.md` is historical evidence carried by the PR5 slice.

## Replay

The first checkout came from `git clone --no-checkout --single-branch --branch dot/kernel-pr1-main https://github.com/5hyycjb77y/mutinybim.git /workspace/k2`. The fork was the sole Git remote. The original slices were fetched with `git fetch origin refs/heads/claude/kernel-pr{2,3,4,5}`. An initial Git fetch using a bracket pattern produced an invalid-refspec error and made no change. The remote heads were checked with `git ls-remote --heads origin 'refs/heads/claude/kernel-pr*' 'refs/heads/dot/kernel-pr*-main'`. The four destination names were available.

```sh
git merge-base 715c9b7be50a7e0f78c09c71cf1b92720f6a7c87 6072889c6365faea049f094f7598023b036d0d4c
git config user.name chump
git config user.email '291332255+5hyycjb77y@users.noreply.github.com'
git switch --discard-changes -c dot/kernel-pr2-main 715c9b7be50a7e0f78c09c71cf1b92720f6a7c87
git cherry-pick -x -s cc131f132747ee643618bc9e8a061f6ee8de78a3..6072889c6365faea049f094f7598023b036d0d4c
git worktree add -b dot/kernel-pr3-main /workspace/k2-pr3 dot/kernel-pr2-main
cd /workspace/k2-pr3
git cherry-pick -x -s 6072889c6365faea049f094f7598023b036d0d4c..21c7e10990ec621d70de72e6f305ebcbe4d6d686
git worktree add -b dot/kernel-pr4-main /workspace/k2-pr4 dot/kernel-pr3-main
cd /workspace/k2-pr4
git cherry-pick -x -s 21c7e10990ec621d70de72e6f305ebcbe4d6d686..a67b7c5546291e0b5cf11f44332565e789693e03
git worktree add -b dot/kernel-pr5-main /workspace/k2-pr5 dot/kernel-pr4-main
cd /workspace/k2-pr5
git cherry-pick -x -s a67b7c5546291e0b5cf11f44332565e789693e03..81935b28f11403e198348f9df1c79fe3e876a38c
```

The following comparison used `git rev-list --reverse BASE..TIP` on each pair of histories. For all 21 commits, author name, email, timestamp with offset and subject matched. Each replay names its full original commit in the message and ends with the requested chump sign-off.

| Slice | Original commit | Replayed commit |
| --- | --- | --- |
| PR2 | `5d56ac7d75684c7568feaf7c5547710c9ac1f69c` | `72f1c8f94c7faaf40a7ecdc8b5cef2dbfcba1c07` |
| PR2 | `192f6a6c3e31f6b6916e219dd9d72520d493fb6b` | `13d80167d1bfc6a73c2882e0361cf5f2fc2a1927` |
| PR2 | `88f0ff2f6db0bba26ff3e0446e57669b35fe20db` | `5dfa24b0e74cbf1d0877557c912e55da63b2b571` |
| PR2 | `f7e7a150a8a1840ea7f8c91150bcc109efe6cf9b` | `ea336bef5dab77bfb88130e05ba099a2bbf48136` |
| PR2 | `16afa3cbdd1d4a70418b23778104335622b689da` | `42038279c936768234086756c0c17791e086897e` |
| PR2 | `6072889c6365faea049f094f7598023b036d0d4c` | `573e0d36b5f049ce1ea68eee1d1981ec91497c24` |
| PR3 | `05a485579b9d710b275eda2fe07d5f3e04c247bc` | `2d8d494cdc063ff7dd75d848b855ddb19c42d70f` |
| PR3 | `653e6580dbd02efaef1acb5ee537b76bc4305b19` | `d107a87ec20b7376955e6c1575c1085f0db646ea` |
| PR3 | `5fdd9b0861c3855c8fb8c72497b454157c193424` | `df32e3afdb4ae6feca7c00b2e01ed1186aaf2e15` |
| PR3 | `0264b2bb865ae2f4fbdf18008b213af233ee1e1f` | `5397ecd99b4d8dbdb14eaa8e0ab83544d79202ca` |
| PR3 | `8e7affead37967465d5367b7cfd2c974deefb775` | `11f24148bc1e289a7a9bd5b2057e1b5e0eecff1f` |
| PR3 | `71d0d2d15d41d160da97920c9a42d79b1c34daa4` | `ae89adde5fa295dcb6854994a866209bc5edd851` |
| PR3 | `37787fe3b1103d649a9fc64b57157d7d429e48ee` | `f06c5fdd85753dc0ca1c648056eb0c7b97a3306d` |
| PR3 | `92397c13794e9b5c433049c389202a099c319fe3` | `5692387a22fe0c5cc8cfe2eaa54bc9433648f24f` |
| PR3 | `5120b84c5a4a4b3ccbea998611d72cce5354edb2` | `64a14f030f3a6e53d04b9f3c4c457403c5123066` |
| PR3 | `58e531d9fef19c7453703617b672e34375b5b244` | `d99f753745f487952a1d0acb8759d0a2f90d2a76` |
| PR3 | `a602563998994dd071de521373da0e0e529de31e` | `1d8bc8fe07980ede6b4d63557ee4783538cf2588` |
| PR3 | `21c7e10990ec621d70de72e6f305ebcbe4d6d686` | `f30641ad4f378094587ac6a180f208c2e6186634` |
| PR4 | `a67b7c5546291e0b5cf11f44332565e789693e03` | `15642e0b3b1b89aa42a1b917350741d89db02cd2` |
| PR5 | `7db790bbecd05263d709e821daf6c0a1b1ca64b1` | `c399c595728866976ca69a96fb1cc814e2e95c7f` |
| PR5 | `81935b28f11403e198348f9df1c79fe3e876a38c` | `2347eb7794d8b522c6371c67215a092b1e262fde` |

## Mechanical conflicts

| Original commit | Resolution and checks |
| --- | --- |
| `5d56ac7` | Appended `geometryPartMechanism1` to the K1 client and server feature lists in `packages/bim-sync/src/protocol-version.ts`. The source commit added exactly that one entry to each list. |
| `192f6a6` | Both parents inserted independent Showcase records before the return in `packages/bim-first-party/src/seed/showcase.ts`. Preserved the K1 takeoff schedule and CAD underlays, then applied the folding-door placement. Regenerated the docs index and examples page. |
| `88f0ff2` | In the same two source files, retained the Showcase records, applied the original one-line change to include the door positions and appended `partsPositionValues` to both peer lists. Regenerated the docs index, command reference and examples. A Node assertion confirmed that both lists equal the ordered K1 lists plus the two frozen feature IDs. The runtime advertises every listed entry once at protocol version 2, with 87 client and 85 server constants. |
| `05a4855` | `packages/bim-lint/__tests__/c6x-lint-order.test.ts` keeps the upstream junction group and orphaned fitting alongside the frozen motion group. Both filters omit exactly the applicable post-baseline groups. The historical expected rows were untouched. |
| `5fdd9b0` | Combined `junctions` and `motion` in the script kit and its type reference. Kept the upstream compact helper and its optional `subject`, added the frozen optional `motion` field to the helper and preserved incomplete-coverage reporting at every detail level. The reference entry retains junction guidance and the motion coverage text. A Node assertion checked both categories and both fields on the same compact finding. Rebuilt `docs/reference/script-kit/checks.md` and the plugin's generated skill module. The plugin generator imports its output at startup, so its first run stopped on conflict markers. Bootstrapped it with `git checkout --ours -- packages/bim-plugin/src/skill-files.ts` and reran the generator from the merged skill source. |
| `0264b2b` | Retained upstream's before/after changed-kind and document collection in `packages/bim-lint/src/block.ts` and set `pairsFrom` to the expanded placed-part IDs, as in the original. Combined the `elementsOfKind` import with upstream's formatting imports in `packages/bim-lint/src/engine.ts`. |
| `8e7affe` | In `packages/bim-script/src/reference-entries.ts`, kept the upstream junction filter description and applied the frozen update describing coverage propagation through array operations. Ran the generators for the index, examples and checks pages. |
| `71d0d2d` | Switched the first `scopeFor` argument to `moved`, the exact one-line source change, while retaining upstream changed-kind scheduling. |

For each content conflict, the source or regenerated result was staged with `git add`, then the sequence resumed with `GIT_EDITOR=true git cherry-pick --continue`. PR4 and PR5 applied without conflicts. The examples module, embedded plugin module and generated reference pages came from their repository generators.

## Gates and commands

Node `v22.23.5` and npm `10.9.11` ran from a temporary tool installation outside the repository. Each isolated checkout used its committed root and authority lockfiles. The following commands ran from the respective checkout. Jest used the repository's relative performance setting for shared CI hardware.

```sh
export MUTINYBIM_PERF_BUDGETS=relative
npm ci --no-audit --no-fund
npm --prefix services/bim-authority ci --no-audit --no-fund
node packages/bim-script/scripts/write-examples.mjs
node --import tsx packages/bim-plugin/scripts/write-files.ts
npm run docs
git diff --exit-code HEAD
npm run docs:check
npm run typecheck:authority
npm run typecheck
npm run lint
npm test -- --runInBand --runTestsByPath tools/docs/__tests__/docs-current.test.ts packages/bim-kernel/src/__tests__/import-layers.test.ts
# n is the proposal number (2, 3, 4 or 5).
npm test -- --maxWorkers=2 --json --outputFile="/tmp/k2-audit/pr$n/suites.json" 'packages/(bim-kernel|bim-lint|bim-sync|bim-plugin)/|services/bim-authority/'
# PR5 full suite
npm test -- --maxWorkers=2 --json --outputFile=/tmp/k2-audit/pr5/full.json
```

The first PR3 Jest run had one failure among 4,066 tests. The cold 10,000-row schedule measured 306.15 ms against its 300 ms ceiling while two Jest invocations shared the runner. An isolated rerun used the same commit, command, CI setting and test budgets. All results in the following table come from successful invocations. The focused import-layer and docs check ran two suites and passed all six tests on each tested tip.

| Run | Suites passed | Suites skipped | Tests passed | Tests skipped | Todo | Snapshots matched |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PR2 suites | 568 | 12 | 3974 | 33 | 1 | 6 |
| PR3 suites | 570 | 12 | 4032 | 33 | 1 | 6 |
| PR4 suites | 570 | 12 | 4035 | 33 | 1 | 6 |
| PR5 initial replay suites | 570 | 12 | 4035 | 33 | 1 | 6 |

## Publication and scope

The fork branches are published with an explicit SHA-to-ref push and verified with an independent remote ref read. At session start (08:04:54 UTC on December 6, 2026), issue comments, inline comments and review submissions on upstream [#439](https://github.com/permitzip/mutinybim/pull/439) all counted zero. Before each publication, the checks read the PR metadata and the issue-comment, review-comment and review endpoints. Any activity stops the publication.

```sh
git push origin "$tip:refs/heads/dot/kernel-pr$n-main"
git ls-remote origin "refs/heads/dot/kernel-pr$n-main"
```

| Branch | Verified remote SHA | #439 pre-push check (UTC) |
| --- | --- | --- |
| `dot/kernel-pr2-main` | `573e0d36b5f049ce1ea68eee1d1981ec91497c24` | 2026-12-06T08:24:57.199567+00:00, zero comments and reviews |
| `dot/kernel-pr3-main` (initial) | `f30641ad4f378094587ac6a180f208c2e6186634` | 2026-12-06T08:41:30.924134+00:00, zero comments and reviews |
| `dot/kernel-pr3-main` (final) | `e07d9f10c471a3cc722353ff47e09d6594e1390e` | 2026-12-06T09:40:46.798761+00:00, zero comments and reviews |
| `dot/kernel-pr4-main` (initial) | `15642e0b3b1b89aa42a1b917350741d89db02cd2` | 2026-12-06T08:52:34.839916+00:00, zero comments and reviews |
| `dot/kernel-pr4-main` (final) | `45b80307c0f034ed4864d75c045482ac084f51f9` | 2026-12-06T10:00:37.928058+00:00, zero comments and reviews |

The initial report at `1278d74918ac3e6488f93f719c060b8618ff4574` followed the final frozen replay at `2347eb7794d8b522c6371c67215a092b1e262fde`. Its unfiltered run found a deterministic failure outside the five-directory gate. With the combined example and kit lists, the default MCP reference index serialized to 10,021 characters against a strict limit below 10,000. After confirming a correction in an isolated checkout, that run was stopped and superseded.

### Reference index correction

The additional check used `npm test -- --runInBand --runTestsByPath packages/bim-mcp/__tests__/script-sent-once.test.ts -t "the reference index is short"`. The original PR2 proposal passed. The initial PR3 and PR4 proposals each measured 10,021. Commit `86785ea3ba8c31df53cf8dcd372aee44c2911ddd` shortens the part/layout instruction in the compact index by 29 characters, yielding 9,992 for this fixture. The response fields, example titles, namespace listings, API names and test limit are preserved. The complete affected suite passed all 11 tests on the corrected tree.

To carry this correction from its earliest affected slice through the stack, PR3 used `git cherry-pick -x -s 86785ea3ba8c31df53cf8dcd372aee44c2911ddd`, yielding `e07d9f10c471a3cc722353ff47e09d6594e1390e`. PR4 used `git merge --no-ff --no-commit e07d9f10c471a3cc722353ff47e09d6594e1390e`, followed by a signed-off merge commit, `45b80307c0f034ed4864d75c045482ac084f51f9`. This adds exactly the same one-line wording change to the original proposal. Both previously published refs advanced by fast-forward. Each corrected tip passed the complete 11-test MCP suite and all assigned K1 gates before publication.

PR5 already contained the correction. Its signed-off merge `1a82e9cf792eac8022f0ef4725f0712922c9ea04` used `git merge --no-ff --no-commit 45b80307c0f034ed4864d75c045482ac084f51f9`. Its tree is identical to its first parent. A byte comparison of `git diff --full-index` confirmed that the corrected PR4-to-PR3 delta exactly reproduces all four original PR4 path changes. The corrected PR5-to-PR4 delta exactly reproduces the two original PR5 commits when excluding this report. During five-directory runs at corrected PR4 and intermediate PR5, `packages/bim-sync/__tests__/parts-older-page-protocol.test.ts` observed two store-head reads where its epoch-reset case expected one. The original PR5 replay passed the same case. One isolated run at corrected PR4 and three consecutive isolated runs at corrected PR5 passed all 19 tests each without changes. The fixture counts calls on the general store head. The sequencer also reads that head through its 30 ms deferred point-index builder, so the count is timing-sensitive. Both the test case and the background read existed at the original PR2 branch point. The corrected PR4 five-directory gate was rerun in full. The full K1 gates and root Jest run are repeated on the final report commit, including that case. The final report update is documentation only. Publication requires both typechecks, docs/generators, lint, the focused tests and the full root Jest suite to pass. The session handoff records the final tested commit, pre-push discussion check, remote confirmation and full-suite counts.

## Full-suite Cloud runner verification

At `19aa425d2bf0e0f46c623ca6721a34770fc35401`, the first completed unfiltered root run discovered 1,231 suites. It passed 1,206, skipped 22 and failed three. All nine snapshots passed. Four process-cleanup assertions observed a still-visible exited child. The Cloud init process is `tail`, and `ps` showed defunct Node children parented to PID 1. A temporary Linux subreaper gave the tests normal orphan cleanup. The complete process suite then passed all four assertions. The other two suite failures were worker crashes at the V8 heap ceiling in the plumbing slope-tag and kernel Q7 performance suites. Jest's idle-memory setting recycles large workers between files. A focused run of the process and plumbing suites under a subreaper passed all six tests. The five-directory gate already exercised Q7 successfully at the initial replay.

The verification commands below retain the project's suite discovery, assertions, worker count and relative performance setting. The wrapper and logs live outside the checkout.

```sh
export MUTINYBIM_PERF_BUDGETS=relative
python /tmp/k2-audit/reap.py npm test -- --maxWorkers=2 --workerIdleMemoryLimit=1536MB --json --outputFile=/tmp/k2-audit/pr5/full.json
python /tmp/k2-audit/reap.py npm test -- --maxWorkers=2 --workerIdleMemoryLimit=1536MB --json --outputFile=/tmp/k2-audit/pr5/suites.json 'packages/(bim-kernel|bim-lint|bim-sync|bim-plugin)/|services/bim-authority/'
```

The wrapper launches the command and reaps orphan children until it can return the command's own exit status. Its complete contents follow.

```python
"""Run one test command with normal Linux reaping for its orphaned children."""
import ctypes
import os
import sys

libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(36, 1, 0, 0, 0) != 0:  # PR_SET_CHILD_SUBREAPER
    err = ctypes.get_errno()
    raise OSError(err, os.strerror(err))
child = os.fork()
if child == 0:
    os.execvp(sys.argv[1], sys.argv[1:])
while True:
    pid, status = os.waitpid(-1, 0)
    if pid == child:
        code = os.waitstatus_to_exitcode(status)
        sys.exit(code if code >= 0 else 128 - code)
```

### Full discovery and timing

The unfiltered rerun at `3a41635c3d59ae0ea1910536881e87ab2063941b` completed all 1,231 files with both Cloud runner adjustments. The process-cleanup suite and both prior memory failures passed. The only failure was an unchanged electrical photometrics benchmark measuring 313.47 ms against a 300 ms limit. It had passed in the preceding full run. An isolated repeat of the electrical file passed all 18 tests. The unfiltered run reported 1,208 suites passed, 22 skipped, 8,322 tests passed, 65 skipped, one todo and nine matching snapshots.

The final full gate uses four disjoint Jest shards on the same report tree. Each shard must exit successfully. The union of their JSON test-file lists is compared against the complete `jest --listTests --json` discovery of 1,231 files, and duplicate paths are rejected. This keeps every original threshold in force and records a separate exit status for each part of the run.

```sh
node_modules/.bin/jest --listTests --json --maxWorkers=2 > /tmp/k2-audit/full-test-files.json
for shard in 1 2 3 4; do
  python /tmp/k2-audit/reap.py npm test -- --shard="$shard/4" --maxWorkers=2 --workerIdleMemoryLimit=1536MB --json --outputFile="/tmp/k2-audit/pr5/shard-$shard.json" || exit 1
done
```

## Untested surfaces

The Jest gate uses the shared-runner relative setting. The table lists the skipped and todo cases reported across the unfiltered root run. Earlier tips exercised those directories and the focused docs test. The unfiltered root Jest run is the additional PR5 gate. Live deployed mixed-version peers, external PostgreSQL recovery, browser or hosted end-to-end sessions and calibrated absolute and million-element benchmarks require separate environments.

| File | Skipped or todo tests |
| --- | --- |
| `apps/mutinybim-web/__tests__/script-sandbox.test.ts` | 2 pending |
| `packages/bim-kernel/__tests__/a9-perf.test.ts` | 3 pending |
| `packages/bim-kernel/__tests__/c10-perf.test.ts` | 2 pending |
| `packages/bim-kernel/__tests__/f11-perf.test.ts` | 1 pending |
| `packages/bim-kernel/__tests__/j9-perf.test.ts` | 3 pending |
| `packages/bim-kernel/__tests__/k10-perf.test.ts` | 6 pending |
| `packages/bim-kernel/__tests__/k11-perf.test.ts` | 2 pending |
| `packages/bim-kernel/__tests__/l11-perf.test.ts` | 2 pending |
| `packages/bim-kernel/__tests__/o8-delta-perf.test.ts` | 1 pending |
| `packages/bim-kernel/__tests__/p10-perf.test.ts` | 1 pending |
| `packages/bim-kernel/__tests__/pipe-plus-tee.test.ts` | 1 todo |
| `packages/bim-kernel/__tests__/r5g-category-resolve-perf.test.ts` | 1 pending |
| `packages/bim-kernel/__tests__/s9-chain-verifies-signatures.test.ts` | 1 pending |
| `packages/bim-kernel/__tests__/s9-verify-vector.test.ts` | 1 pending |
| `packages/bim-kernel/__tests__/t8-tap-hosting-perf.test.ts` | 8 pending |
| `packages/bim-pack-electrical/__tests__/e12-perf.test.ts` | 1 pending |
| `packages/bim-pack-plumbing/__tests__/p12-perf.test.ts` | 1 pending |
| `packages/bim-pack/__tests__/a11-perf.test.ts` | 1 pending |
| `packages/bim-pack/__tests__/k8-switch-perf.test.ts` | 1 pending |
| `packages/bim-pack/__tests__/k9-perf.test.ts` | 1 pending |
| `packages/bim-script-runner/__tests__/container-sealed.test.ts` | 5 pending |
| `packages/bim-sync/__tests__/w11-perf.test.ts` | 1 pending |
| `scripts/perf/mutinybim/__tests__/c11-zones-clash-perf.test.ts` | 2 pending |
| `scripts/perf/mutinybim/__tests__/c5s-scale-perf.test.ts` | 10 pending |
| `scripts/perf/mutinybim/__tests__/g11-perf.test.ts` | 3 pending |
| `scripts/perf/mutinybim/__tests__/p9-speed-1m.test.ts` | 4 pending |
| `scripts/perf/mutinybim/__tests__/q12-reopen-first-edit.test.ts` | 1 pending |

## Original and proposal tree comparison

Every row compares a path's Git mode and object ID at the matching frozen and proposed tips. An absent path also counts as a difference. Use `git diff --no-renames --name-status ORIGINAL PROPOSAL` with the final original and replayed SHA from each slice above. For PR5 use the published branch, which adds this file to the last replayed commit. Comparing `git ls-tree -r` on the original branch point, proposed parent, frozen tips and proposed tips also confirmed that every path touched only by the frozen stack has the original content and mode. All dependency manifests and lockfiles match K1 across the four proposals.

| Code | Reason for the difference from the matching original tip |
| --- | --- |
| U | Inherited upstream change. The proposed blob or absence matches both pinned upstream main and K1 exactly. The original slice retained its older version. |
| K | Inherited K1 content. The frozen slice did not touch this path. K1 already combined fork changes with upstream changes. In the part editor this includes connector-service validation, in the sync hub it includes fresh-copy handling, and in PR2's embedded skills it includes both sources' existing guidance. |
| A | Independent edits to the same path in the original slice and in the new parent. A separate three-way comparison (`git merge-file -p K1_FILE ORIGINAL_BASE_FILE FROZEN_TIP_FILE`) reproduced the proposed blob byte-for-byte. All 13 such paths on PR2 and all 21 on each subsequent tip matched. |
| C | Combined upstream and frozen changes through a mechanical content resolution. The conflict table identifies the changes that were retained. |
| G | Generated file affected by both histories. The repo's examples, plugin or docs generator reproduced the proposed content. |
| M | The original and upstream changes merged automatically. The size-gate correction at PR3 and its descendants also shortens the part/layout instruction in the reference index. |
| R1 | K1's merge and test report, inherited at all four tips. |
| R2 | This K2 report, added after the final source replay. |
| · | Identical or absent in both trees. |

There are 712 differing paths at each of PR2, PR3 and PR4. The PR5 report makes 713 differences at the final branch. Each path appears once below, with its reason at each tip.
| Path | PR2 | PR3 | PR4 | PR5 |
| --- | --- | --- | --- | --- |
| `.github/workflows/ci.yml` | U | U | U | U |
| `.gitleaks.toml` | U | U | U | U |
| `AGENTS.md` | U | U | U | U |
| `CONTRIBUTING.md` | U | U | U | U |
| `KERNEL-K1.md` | R1 | R1 | R1 | R1 |
| `KERNEL-K2.md` | · | · | · | R2 |
| `NOTICE` | U | U | U | U |
| `README.md` | U | U | U | U |
| `ROADMAP.md` | U | U | U | U |
| `THIRD_PARTY_LICENSES.md` | U | U | U | U |
| `apps/mutinybim-web/__tests__/SHARING-PILOT.md` | U | U | U | U |
| `apps/mutinybim-web/__tests__/app.test.ts` | U | U | U | U |
| `apps/mutinybim-web/__tests__/assistant-mcp.test.ts` | U | U | U | U |
| `apps/mutinybim-web/__tests__/assistant-scripts.test.ts` | U | U | U | U |
| `apps/mutinybim-web/__tests__/model-files.test.ts` | U | U | U | U |
| `apps/mutinybim-web/__tests__/starter-preview.test.ts` | U | U | U | U |
| `apps/mutinybim-web/client/ApprovalNotices.tsx` | U | U | U | U |
| `apps/mutinybim-web/client/entry.tsx` | U | U | U | U |
| `apps/mutinybim-web/src/app.ts` | U | U | U | U |
| `apps/mutinybim-web/src/build-editor.ts` | U | U | U | U |
| `apps/mutinybim-web/src/editor-inputs.ts` | U | U | U | U |
| `apps/mutinybim-web/src/models.ts` | U | U | U | U |
| `apps/mutinybim-web/src/pages.tsx` | U | U | U | U |
| `benchmarks/station-9/LICENSE-DATA` | U | U | U | U |
| `benchmarks/station-9/README.md` | U | U | U | U |
| `benchmarks/station-9/answers.json` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/README.md` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/STEPS.txt` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/expected.json` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/run-chain.mts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/01-station9b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/02-opening-hosts-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/03-structure.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/04-electrical.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/05-neon-mep-stageb.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/06-civil-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/07-sprinklers-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/08-plumbing-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/09-mep-systems-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/10-fitout-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/11-arch-complete-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/13-electrical-systems-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/14-site-landscape-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/15-plumbing-connections-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/16-s9eq-equipment-specialties-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/17-finishes-doors-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/18-assemblies-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/19-structure-complete.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/20-stairs-guards-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/21-reads-apply-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/22-criteria-code-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/23-furnish-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/24-origin-apply-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/26-door-ratings-review-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/27-controls-points-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/28-plan-details-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/29-bay-elevations-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/chain/steps/30-bay-door-b.ts` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/README.md` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/check.py` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/colab-first-run.ipynb` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/compile.mts` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/expected.json` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/run.sh` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/test-check.py` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/test-run.py` | U | U | U | U |
| `benchmarks/station-9/heavy/energyplus/versions.json` | U | U | U | U |
| `benchmarks/station-9/model/SHA256SUMS` | U | U | U | U |
| `benchmarks/station-9/model/station9-c44-public.json.gz` | U | U | U | U |
| `benchmarks/station-9/run.mts` | U | U | U | U |
| `benchmarks/station-9/station9-in-your-browser.ipynb` | U | U | U | U |
| `benchmarks/station-9/tender-SHA256SUMS.txt` | U | U | U | U |
| `benchmarks/station-9/test-mutations.py` | U | U | U | U |
| `docs/CONNECT-AN-AGENT.md` | U | U | U | U |
| `docs/COST-RECONCILIATION.md` | U | U | U | U |
| `docs/CRYPTOGRAPHY.md` | U | U | U | U |
| `docs/DATA-HALL-ROUTING.md` | U | U | U | U |
| `docs/DELIVERABLE-MATRIX.md` | U | U | U | U |
| `docs/MEASURE-RUN-ENDS.md` | U | U | U | U |
| `docs/PACKAGE-SMOKE.md` | U | U | U | U |
| `docs/SCRIPTING.md` | U | U | U | U |
| `docs/guide/editor-tour.md` | U | U | U | U |
| `docs/guide/saved-as-built-comparison.md` | U | U | U | U |
| `docs/reference/README.md` | G | G | G | G |
| `docs/reference/add-ons.md` | U | U | U | U |
| `docs/reference/calcs.md` | U | U | U | U |
| `docs/reference/commands.md` | G | G | G | G |
| `docs/reference/examples.md` | G | G | G | G |
| `docs/reference/mcp-tools.md` | U | G | G | G |
| `docs/reference/reads.md` | U | U | U | U |
| `docs/reference/recipes.md` | U | U | U | U |
| `docs/reference/script-kit/building.md` | U | U | U | U |
| `docs/reference/script-kit/checks.md` | U | G | G | G |
| `docs/reference/script-kit/civil.md` | U | U | U | U |
| `docs/reference/script-kit/cost.md` | U | U | U | U |
| `docs/reference/script-kit/ctx.md` | U | U | U | U |
| `docs/reference/script-kit/documents.md` | U | U | U | U |
| `docs/reference/script-kit/electrical.md` | U | U | U | U |
| `docs/reference/script-kit/equipment.md` | G | G | G | G |
| `docs/reference/script-kit/mechanical.md` | U | U | U | U |
| `docs/reference/script-kit/part-builder.md` | G | G | G | G |
| `docs/reference/script-kit/parts.md` | U | U | U | U |
| `docs/reference/script-kit/routes.md` | U | U | U | U |
| `docs/reference/script-kit/schedule.md` | U | U | U | U |
| `jest.config.cjs` | U | U | U | U |
| `llms.txt` | U | U | U | U |
| `package-lock.json` | U | U | U | U |
| `package.json` | U | U | U | U |
| `packages/bim-` | U | U | U | U |
| `packages/bim-cad/LICENSE` | U | U | U | U |
| `packages/bim-cad/__tests__/cad-link-and-export.test.ts` | U | U | U | U |
| `packages/bim-cad/__tests__/underlay-alignment-whole-element.test.ts` | U | U | U | U |
| `packages/bim-cad/package.json` | U | U | U | U |
| `packages/bim-cad/src/export-cad.ts` | U | U | U | U |
| `packages/bim-cad/src/index.ts` | U | U | U | U |
| `packages/bim-cad/src/read-cad.ts` | U | U | U | U |
| `packages/bim-cad/src/read-pdf.ts` | U | U | U | U |
| `packages/bim-calc/__tests__/registry.test.ts` | U | U | U | U |
| `packages/bim-cli/README.md` | U | U | U | U |
| `packages/bim-cli/__tests__/fixtures/quantity-package.ts` | U | U | U | U |
| `packages/bim-cli/__tests__/fixtures/styled-gantt-layout.json` | U | U | U | U |
| `packages/bim-cli/__tests__/fixtures/styled-gantt-program.xlsx` | U | U | U | U |
| `packages/bim-cli/__tests__/fixtures/verify-quantity-package.py` | U | U | U | U |
| `packages/bim-cli/__tests__/quantity-package.test.ts` | U | U | U | U |
| `packages/bim-cli/__tests__/styled-gantt.test.ts` | U | U | U | U |
| `packages/bim-cli/bin/mutiny.mjs` | U | U | U | U |
| `packages/bim-cli/package.json` | U | U | U | U |
| `packages/bim-cli/src/cli.ts` | U | U | U | U |
| `packages/bim-cli/src/quantity-package.ts` | U | U | U | U |
| `packages/bim-cli/src/styled-gantt.ts` | U | U | U | U |
| `packages/bim-cli/src/workbook.ts` | U | U | U | U |
| `packages/bim-cli/src/xlsx-gantt-workbook.ts` | U | U | U | U |
| `packages/bim-devserver/__tests__/enlarged-plans-demo.test.ts` | U | U | U | U |
| `packages/bim-devserver/__tests__/local-drawing-sets.test.ts` | U | U | U | U |
| `packages/bim-devserver/src/enlarged-plans-demo.ts` | U | U | U | U |
| `packages/bim-devserver/src/server.ts` | U | U | U | U |
| `packages/bim-editor-host/src/data.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/add-underlay-dialog-tab.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/addon-schedule-cell-edits.test.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/coordination-coverage.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/document-tabs-ui.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/document-tabs.test.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/drawing-set-page-receipt.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/elevation-equipment-tag.test.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/export-3d-dialog.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/ifc-import-object-evidence.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/local-data.test.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/part-edit-blocked.test.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/quantity-change-list.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/quantity-handoff-panel.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/run-end-measurement.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/sheet-category.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/sheet-redline-review.test.ts` | U | U | U | U |
| `packages/bim-editor/__tests__/sheet-table-graphics-section.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/storybook-document-evidence.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/wall-revision-playback.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/ws7-editor-ux.test.tsx` | U | U | U | U |
| `packages/bim-editor/__tests__/ws7b-editor-ux-closeout.test.tsx` | U | U | U | U |
| `packages/bim-editor/demo/build.ts` | U | U | U | U |
| `packages/bim-editor/demo/entry.tsx` | U | U | U | U |
| `packages/bim-editor/demo/quantity-reference.ts` | U | U | U | U |
| `packages/bim-editor/demo/server.ts` | U | U | U | U |
| `packages/bim-editor/package.json` | U | U | U | U |
| `packages/bim-editor/src/contracts/bim/change-orders/delta-read.ts` | U | U | U | U |
| `packages/bim-editor/src/contracts/bim/cost-source/cost-source.ts` | U | U | U | U |
| `packages/bim-editor/src/contracts/bim/cost-source/schemas.ts` | U | U | U | U |
| `packages/bim-editor/src/contracts/bim/cost-source/types.ts` | U | U | U | U |
| `packages/bim-editor/src/contracts/bim/underlays/formats.ts` | U | U | U | U |
| `packages/bim-editor/src/contracts/building-model/ifc-import/contract.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/BuildingModelSurface.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/RunEndMeasurement.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/SurfaceRail.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/blocks/FieldBlockProperties.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/branches/BranchHeader.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/building-model-ribbon.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/calc-sheets/CalcBlockProperties.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/change-orders/ChangeOrdersDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/change-orders/NewChangeOrderDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/change-orders/QuantityDeltaList.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/checklist/ProvenanceStorybook.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/civil/civil-tab.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/civil/register.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/civil/workflow-host.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/construction/ConstructionStagesDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/contributions/first-party.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/contributions/types.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/coordination/CoordinationCoverage.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/coordination/CoordinationPane.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/coordination/review-evidence.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/coordination/use-coordination.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/electrical/electrical-tab.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/electrical/photometrics-heatmap.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/electrical/schedules/ScheduleProperties.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/electrical/schedules/schedule-plan.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/export-3d/Export3dDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/hub/ChangeOrdersHubSection.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/hub/CodesGovernanceHubSection.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/hub/InteractiveGantt.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/hub/ProjectHubSurface.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/hub/UnifiedStorybookBoard.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/ifc-import/ImportObjectEvidence.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/ifc-import/ProposeChangesDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/inspector/PartInspector.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/levels/ArchitectLevelsDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/levels/LevelTools.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/organization/ElementOrganizationFields.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/organization/OrganizationStatusBar.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/parts-list/part-edit.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/plumbing/PipeTypesDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/plumbing/PlumbingSystemsDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/route-like.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/schedules/ModelSchedulePane.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/schedules/PriceWith.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/schedules/QuantityHandoff.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/schedules/schedule-planner.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/AddUnderlayDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/CalibrateUnderlayDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/LinkedCopiesReview.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/ReferenceMeasurements.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/SpacesPanel.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/reference-pdf.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/use-spaces-tool.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/spaces/use-underlays.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/ventilation/ThermalLoadsPanel.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/ventilation/register.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/versions/VersionsDialog.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/versions/WallRevisionPlayback.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/view-input/LevelLinesLayer.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/view-input/ModelDrawingLayer.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/DocumentTabBar.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/DrawingCanvas.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/DrawingSetDialogs.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/MarkupProperties.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/PhotometricsFields.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/RedlineReview3D.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/SheetTableGraphicsSection.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/ViewPropertiesPanel.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/ViewsSheetsDialogs.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/ViewsSheetsPanel.tsx` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/annotation-tools.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/document-tabs.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/last-open-view.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/redline-review-3d.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/redline-review.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/sheet-category.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/types.ts` | U | U | U | U |
| `packages/bim-editor/src/editor/views-sheets/use-redline-review.ts` | U | U | U | U |
| `packages/bim-editor/src/host/local-data.ts` | U | U | U | U |
| `packages/bim-editor/src/host/local.ts` | U | U | U | U |
| `packages/bim-first-party/__tests__/showcase-demo.test.ts` | U | U | U | U |
| `packages/bim-first-party/__tests__/ws8-showcase-plumbing.test.ts` | U | U | U | U |
| `packages/bim-first-party/src/fire-protection.ts` | U | U | U | U |
| `packages/bim-first-party/src/seed/activity-map-showcase.ts` | U | U | U | U |
| `packages/bim-first-party/src/seed/showcase-budget-review.ts` | U | U | U | U |
| `packages/bim-first-party/src/seed/showcase-data-hall-parts.ts` | U | U | U | U |
| `packages/bim-first-party/src/seed/showcase-data-hall.ts` | U | U | U | U |
| `packages/bim-first-party/src/seed/showcase-deliverable-matrix.ts` | U | U | U | U |
| `packages/bim-first-party/src/seed/showcase.ts` | C | C | C | C |
| `packages/bim-formula/__tests__/formula.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/authored-glazing.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/beam-body-along-axis.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/beam-height-round-trip.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/data-hall-routes.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/door-window-enums.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/i9-report.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/import-column-footing-placement.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/import-object-evidence.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/import-opening-semantics.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/import-part-connectors.test.ts` | U | U | U | U |
| `packages/bim-ifc/__tests__/opening-bodies.test.ts` | U | U | U | U |
| `packages/bim-ifc/src/export.ts` | A | A | A | A |
| `packages/bim-ifc/src/geometry.ts` | A | A | A | A |
| `packages/bim-ifc/src/glazing-pset.ts` | U | U | U | U |
| `packages/bim-ifc/src/import/geometry.ts` | U | U | U | U |
| `packages/bim-ifc/src/import/read-products.ts` | U | U | U | U |
| `packages/bim-ifc/src/mapping.ts` | U | U | U | U |
| `packages/bim-ifc/src/properties.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/agent-ergonomics.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/analytical-boundaries.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/c5p-extension-points.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/construction-activity-map.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/coordination-trace.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/cost-integrity-and-bids.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/cost-reconciliation.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/d16b-printed-linked-dimensions.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/d8-disciplines.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/deliverable-matrix.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/document-evidence.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/drafting-callouts-feature.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/export-3d-mesh.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/formal-drawing-annotations.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/formal-kernel-integrity.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/formal-native-view-mesh.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/formal-space-index-rebuild.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/gantt-cpm.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/golden/one-line-warehouse.svg` | U | U | U | U |
| `packages/bim-kernel/__tests__/golden/riser-electrical-warehouse.svg` | U | U | U | U |
| `packages/bim-kernel/__tests__/group-assignment-review.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/k14-no-mechanical-kind-names.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/k14-stand-ins-gone.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/merge-phase-order.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/p10-old-models-open-identically.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/plan-annotation.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/providers.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/q7-takeoff-by-code-and-stage.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/quantity-change-evidence.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/quantity-handoff.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/r257-lengths-in-display-units.baseline.json` | U | U | U | U |
| `packages/bim-kernel/__tests__/r5s-service-registry.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/record-bedrock.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/reference/round9-network-index.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/route-geometry.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/routing-topology-and-cleanup.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/run-end-measurement.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/schedule-baseline-rebase.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/section-cut-inside-slab.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/sh15-keynote-legend.test.ts` | U | U | U | U |
| `packages/bim-kernel/__tests__/sheet-table-graphics.test.ts` | U | U | U | U |
| `packages/bim-kernel/src/__tests__/trade-terms.baseline.json` | U | U | U | U |
| `packages/bim-kernel/src/annotation/annotations.ts` | U | U | U | U |
| `packages/bim-kernel/src/annotation/detailing.ts` | U | U | U | U |
| `packages/bim-kernel/src/annotation/keynotes.ts` | U | U | U | U |
| `packages/bim-kernel/src/authorship/canonical.ts` | U | U | U | U |
| `packages/bim-kernel/src/blocks/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/blocks/schema.ts` | U | U | U | U |
| `packages/bim-kernel/src/blocks/table-block.ts` | U | U | U | U |
| `packages/bim-kernel/src/blocks/table-spec.ts` | U | U | U | U |
| `packages/bim-kernel/src/blocks/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/branches/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/branches/merge.ts` | U | U | U | U |
| `packages/bim-kernel/src/branches/saved-wall-comparison.ts` | U | U | U | U |
| `packages/bim-kernel/src/categories/registry.ts` | U | U | U | U |
| `packages/bim-kernel/src/ceilings/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/ceilings/structure.ts` | U | U | U | U |
| `packages/bim-kernel/src/change-orders/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/classification/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/commands/levels.ts` | U | U | U | U |
| `packages/bim-kernel/src/commands/views.ts` | U | U | U | U |
| `packages/bim-kernel/src/construction/activity-map.ts` | U | U | U | U |
| `packages/bim-kernel/src/construction/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/construction/gantt-cpm.ts` | U | U | U | U |
| `packages/bim-kernel/src/cost/integrity.ts` | U | U | U | U |
| `packages/bim-kernel/src/cost/price.ts` | U | U | U | U |
| `packages/bim-kernel/src/cost/reconciliation.ts` | U | U | U | U |
| `packages/bim-kernel/src/disciplines/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/deliverable-matrix.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/keynote-block.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/legend-block.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/projection.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/runs.ts` | A | A | A | A |
| `packages/bim-kernel/src/drawing/solids.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/table-blocks.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/table-graphics.ts` | U | U | U | U |
| `packages/bim-kernel/src/drawing/views.ts` | A | A | A | A |
| `packages/bim-kernel/src/elements/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/export/mesh-coordinates.ts` | U | U | U | U |
| `packages/bim-kernel/src/export/mesh-manifest.ts` | U | U | U | U |
| `packages/bim-kernel/src/export/mesh-scene.ts` | U | U | U | U |
| `packages/bim-kernel/src/export/mesh-targets.ts` | U | U | U | U |
| `packages/bim-kernel/src/export/mesh-writers.ts` | U | U | U | U |
| `packages/bim-kernel/src/export/target-point.ts` | U | U | U | U |
| `packages/bim-kernel/src/fields/pack-parameters.ts` | U | U | U | U |
| `packages/bim-kernel/src/formats.ts` | U | U | U | U |
| `packages/bim-kernel/src/geometry.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/coordination-trace.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/document-evidence.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/preview-edit.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/queries.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/record-bedrock.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/records.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/graph/unified-storybook.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/field-evidence.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/object-evidence.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/plan.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/rule-point.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/rules.ts` | U | U | U | U |
| `packages/bim-kernel/src/import/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/index.ts` | A | A | A | A |
| `packages/bim-kernel/src/kinds/rows.ts` | U | U | U | U |
| `packages/bim-kernel/src/network.ts` | U | U | U | U |
| `packages/bim-kernel/src/organization/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/organization/phase-order.ts` | U | U | U | U |
| `packages/bim-kernel/src/packs/first-party/manifests.ts` | U | U | U | U |
| `packages/bim-kernel/src/part-commands.ts` | A | A | A | A |
| `packages/bim-kernel/src/qto/delta-reads.ts` | U | U | U | U |
| `packages/bim-kernel/src/qto/delta.ts` | U | U | U | U |
| `packages/bim-kernel/src/qto/fields.ts` | U | U | U | U |
| `packages/bim-kernel/src/qto/handoff.ts` | U | U | U | U |
| `packages/bim-kernel/src/qto/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/qto/takeoff.ts` | U | U | U | U |
| `packages/bim-kernel/src/qto/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/questions/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/reference-geometry/linked-copies.ts` | U | U | U | U |
| `packages/bim-kernel/src/registry/element-kinds.ts` | U | U | U | U |
| `packages/bim-kernel/src/registry/kind-row-faces.ts` | U | U | U | U |
| `packages/bim-kernel/src/registry/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/connect-into.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/delete.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/end-measurement.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/fitting-commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/fittings/geometry.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/fittings/library.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/follow-core.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/route-angles.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/route-review.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/rules.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/stretch-commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/topology.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/routing/validate.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/baseline-rebase.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/bound-view-name.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/definition.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/engine/edit.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/engine/fields.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/engine/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/engine/v1.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/forms/evaluate.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/forms/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/forms/layout.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/forms/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/paper.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/schedule.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/styled-gantt.ts` | U | U | U | U |
| `packages/bim-kernel/src/schedules/templates/takeoff.ts` | U | U | U | U |
| `packages/bim-kernel/src/services/builtin.ts` | U | U | U | U |
| `packages/bim-kernel/src/services/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/services/registry.ts` | U | U | U | U |
| `packages/bim-kernel/src/services/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/services/write-gate.ts` | A | A | A | A |
| `packages/bim-kernel/src/spaces/analytical-boundaries.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/floor-coverage.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/reference-measurement.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/space-commands.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/space-index.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/underlay-alignment.ts` | U | U | U | U |
| `packages/bim-kernel/src/spaces/underlay-plane.ts` | U | U | U | U |
| `packages/bim-kernel/src/submittals/types.ts` | U | U | U | U |
| `packages/bim-kernel/src/validity/record-reliance.ts` | U | U | U | U |
| `packages/bim-kernel/src/view-mapping/body.ts` | U | U | U | U |
| `packages/bim-kernel/src/view-mapping/index.ts` | U | U | U | U |
| `packages/bim-kernel/src/view-mapping/mapping.ts` | U | U | U | U |
| `packages/bim-kernel/src/view-mapping/outline.ts` | U | U | U | U |
| `packages/bim-kernel/src/view-mapping/pick.ts` | U | U | U | U |
| `packages/bim-library/src/file-provider.ts` | U | U | U | U |
| `packages/bim-library/src/index.ts` | U | U | U | U |
| `packages/bim-library/src/items/decision-template.ts` | U | U | U | U |
| `packages/bim-library/src/schema.ts` | U | U | U | U |
| `packages/bim-library/src/validate.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/block.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/c6x-lint-order.test.ts` | U | C | C | C |
| `packages/bim-lint/__tests__/catalog-edit-scope.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/class-body-runs.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/f6-typicals-lint.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/finding-subject.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/junction-geometry.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/open-run-ends.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/opening-body-clash.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/rules.test.ts` | U | A | A | A |
| `packages/bim-lint/__tests__/slab-clash-shape.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/spatial-rules.test.ts` | U | U | U | U |
| `packages/bim-lint/__tests__/wall-junctions.test.ts` | U | U | U | U |
| `packages/bim-lint/src/block.ts` | U | C | C | C |
| `packages/bim-lint/src/engine.ts` | U | C | C | C |
| `packages/bim-lint/src/index-state.ts` | U | A | A | A |
| `packages/bim-lint/src/junction-geometry.ts` | U | U | U | U |
| `packages/bim-lint/src/rules/index.ts` | U | A | A | A |
| `packages/bim-lint/src/rules/packs/coordination.ts` | U | A | A | A |
| `packages/bim-lint/src/rules/packs/envelope.ts` | U | U | U | U |
| `packages/bim-lint/src/rules/packs/placement.ts` | U | U | U | U |
| `packages/bim-lint/src/rules/packs/spatial.ts` | U | A | A | A |
| `packages/bim-lint/src/rules/packs/systems.ts` | U | U | U | U |
| `packages/bim-lint/src/rules/packs/typicals.ts` | U | U | U | U |
| `packages/bim-lint/src/rules/packs/wall-junctions.ts` | U | U | U | U |
| `packages/bim-lint/src/rules/registry.ts` | U | A | A | A |
| `packages/bim-lint/src/shapes.ts` | U | A | A | A |
| `packages/bim-lint/src/types.ts` | U | A | A | A |
| `packages/bim-mcp-packs/src/coordination/lint.ts` | U | A | A | A |
| `packages/bim-mcp-packs/src/library/cut-sheet.ts` | U | U | U | U |
| `packages/bim-mcp-packs/src/library/firm-parts.ts` | U | U | U | U |
| `packages/bim-mcp-packs/src/parts/part-editor.ts` | K | K | K | K |
| `packages/bim-mcp-packs/src/parts/parts.ts` | U | U | U | U |
| `packages/bim-mcp-packs/src/views/views.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/examples-run.test.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/oss-local-end-to-end.test.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/script-export-3d.test.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/script-refusal-codes.test.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/script-scoped-roof-junctions.test.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/script-sent-once.test.ts` | U | U | U | U |
| `packages/bim-mcp/__tests__/source-inspect.test.ts` | U | U | U | U |
| `packages/bim-mcp/bin/mutinybim-example.mjs` | U | U | U | U |
| `packages/bim-mcp/package.json` | U | U | U | U |
| `packages/bim-mcp/src/examples.ts` | U | U | U | U |
| `packages/bim-mcp/src/index.ts` | U | U | U | U |
| `packages/bim-mcp/src/local/export-files.ts` | U | U | U | U |
| `packages/bim-mcp/src/local/host.ts` | U | U | U | U |
| `packages/bim-mcp/src/local/index.ts` | U | U | U | U |
| `packages/bim-mcp/src/reads/tools.ts` | U | U | U | U |
| `packages/bim-mcp/src/scripts/change-summary.ts` | U | U | U | U |
| `packages/bim-mcp/src/scripts/export-files.ts` | U | U | U | U |
| `packages/bim-mcp/src/scripts/previews.ts` | U | U | U | U |
| `packages/bim-mcp/src/scripts/source-inspect.ts` | U | U | U | U |
| `packages/bim-mcp/src/scripts/tools.ts` | U | M | M | M |
| `packages/bim-mcp/src/server.ts` | U | U | U | U |
| `packages/bim-pack-architecture/src/kinds.ts` | U | U | U | U |
| `packages/bim-pack-architecture/src/materials.ts` | U | U | U | U |
| `packages/bim-pack-architecture/src/parameters.ts` | U | U | U | U |
| `packages/bim-pack-architecture/src/schedules.ts` | U | U | U | U |
| `packages/bim-pack-civil/__tests__/c5v-pack.test.ts` | U | U | U | U |
| `packages/bim-pack-civil/__tests__/site-plan-deliverables.test.ts` | U | U | U | U |
| `packages/bim-pack-civil/package.json` | U | U | U | U |
| `packages/bim-pack-civil/src/esc.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/feature-lines.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/fields.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/form-schedules.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/grading-annotations.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/index.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/landscaping.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/materials.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/pack-reads.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/pack.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/schedules.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/site-layout.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/site-plan-overlay.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/site-zoning.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/surfaces.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/swept-path.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/tin-builder.ts` | U | U | U | U |
| `packages/bim-pack-civil/src/ui.ts` | U | U | U | U |
| `packages/bim-pack-electrical/__tests__/disconnect-rating-on-one-line.test.ts` | U | U | U | U |
| `packages/bim-pack-electrical/__tests__/e15-forms-from-addon.test.ts` | U | U | U | U |
| `packages/bim-pack-electrical/__tests__/exterior-photometrics.test.ts` | U | U | U | U |
| `packages/bim-pack-electrical/__tests__/panel-schedule-view-name.test.ts` | U | U | U | U |
| `packages/bim-pack-electrical/__tests__/panel-working-space.test.ts` | U | U | U | U |
| `packages/bim-pack-electrical/__tests__/photometrics.test.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/annotation/circuit-graphics.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/controls/values.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/diagrams/controls-diagram.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/diagrams/electrical-graph.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/disciplines.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/index.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/lint/photometrics.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/pack.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/builtin-ies.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/calc.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/calcs.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/exterior.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/index.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/materials.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/occlusion.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/parameters.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/plan-overlay.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/photometrics/schedules.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/schedules/distribution-forms.ts` | U | U | U | U |
| `packages/bim-pack-electrical/src/services/rows.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/__tests__/c6m-pack-contents.test.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/__tests__/k13-air-services-equal-fallback.test.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/__tests__/m15-air-device-schedule.test.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/__tests__/ventilation-multi-zone.test.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/package.json` | U | U | U | U |
| `packages/bim-pack-mechanical/src/blocks/envelope-assumptions-tables.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/blocks/thermal-loads-table.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/calc/thermal-loads-plugin.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/disciplines.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/fields/thermal.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/fields/ventilation.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/index.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/pack.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/schedules/templates.ts` | U | U | U | U |
| `packages/bim-pack-mechanical/src/ui.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/__tests__/p12-old-models-open-identically.test.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/__tests__/p12-services-from-addons.test.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/__tests__/p13-services-without-fallback.test.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/__tests__/sewer-walk-branches.test.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/__tests__/venting-followups.test.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/src/checks/venting.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/src/disciplines.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/src/pack.ts` | U | U | U | U |
| `packages/bim-pack-plumbing/src/services.ts` | U | U | U | U |
| `packages/bim-pack-structural/__tests__/c5x-simple-beam-calc.test.ts` | U | U | U | U |
| `packages/bim-pack-thermal/__tests__/envelope-summary.test.ts` | U | U | U | U |
| `packages/bim-pack-thermal/src/envelope-summary.ts` | U | U | U | U |
| `packages/bim-pack-thermal/src/epjson/compiler.ts` | U | U | U | U |
| `packages/bim-pack-thermal/src/index.ts` | U | U | U | U |
| `packages/bim-pack-thermal/src/internal-loads.ts` | U | U | U | U |
| `packages/bim-pack-thermal/src/solver/analytical-design-day.ts` | U | U | U | U |
| `packages/bim-pack/API-REPORT.md` | U | U | U | U |
| `packages/bim-pack/PACK-CONTRACT.md` | U | U | U | U |
| `packages/bim-pack/__tests__/c5p-pack-harness.test.ts` | U | U | U | U |
| `packages/bim-pack/src/runtime.ts` | U | U | U | U |
| `packages/bim-plugin/skills/mutinybim-model/SKILL.md` | U | U | U | U |
| `packages/bim-plugin/skills/mutinybim-views-sheets/SKILL.md` | U | U | U | U |
| `packages/bim-plugin/skills/mutinybim/SKILL.md` | U | A | A | A |
| `packages/bim-plugin/src/files.ts` | U | U | U | U |
| `packages/bim-plugin/src/skill-files.ts` | K | G | G | G |
| `packages/bim-script-runner/Dockerfile` | U | U | U | U |
| `packages/bim-script-runner/README.md` | U | U | U | U |
| `packages/bim-script-runner/__tests__/container-runner.test.ts` | U | U | U | U |
| `packages/bim-script-runner/__tests__/container-sealed.test.ts` | U | U | U | U |
| `packages/bim-script-runner/package.json` | U | U | U | U |
| `packages/bim-script-runner/src/container.ts` | U | U | U | U |
| `packages/bim-script-runner/src/index.ts` | U | U | U | U |
| `packages/bim-script/__tests__/cleanout-proposer-system.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/control-zone-pack-params.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/floor-room-coverage.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/part-connector-service-validation.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/reference-coverage.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/reference-declarations-complete.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/routing-teardown.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/script-refusal-codes.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/set-sheet-category.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/slice-bound-surface.test.ts` | U | U | U | U |
| `packages/bim-script/__tests__/view-detail-graphics.test.ts` | U | U | U | U |
| `packages/bim-script/examples/README.md` | U | U | U | U |
| `packages/bim-script/examples/budget-reconciliation.ts` | U | U | U | U |
| `packages/bim-script/examples/bulk-group-review.ts` | U | U | U | U |
| `packages/bim-script/examples/data-hall-route-review.ts` | U | U | U | U |
| `packages/bim-script/examples/deliverable-matrix.ts` | U | U | U | U |
| `packages/bim-script/examples/door-schedule-handing.ts` | U | U | U | U |
| `packages/bim-script/examples/drawing-evidence.ts` | U | U | U | U |
| `packages/bim-script/examples/fixtures/.gitattributes` | U | U | U | U |
| `packages/bim-script/examples/fixtures/g19-synthetic-clearances.csv` | U | U | U | U |
| `packages/bim-script/examples/fixtures/g19-synthetic-drawing.pdf` | U | U | U | U |
| `packages/bim-script/examples/quantity-handoff.ts` | U | U | U | U |
| `packages/bim-script/examples/schedule-baseline-rebase.ts` | U | U | U | U |
| `packages/bim-script/examples/sheet-table-graphics.ts` | U | U | U | U |
| `packages/bim-script/examples/stage-activity-map.ts` | U | U | U | U |
| `packages/bim-script/examples/styled-gantt-review.ts` | U | U | U | U |
| `packages/bim-script/examples/wall-junctions.ts` | U | U | U | U |
| `packages/bim-script/src/check.ts` | U | U | U | U |
| `packages/bim-script/src/context.ts` | U | U | U | U |
| `packages/bim-script/src/examples.generated.ts` | G | G | G | G |
| `packages/bim-script/src/examples.ts` | A | A | A | A |
| `packages/bim-script/src/index.ts` | U | U | U | U |
| `packages/bim-script/src/kit-building.ts` | A | A | A | A |
| `packages/bim-script/src/kit-checks.ts` | U | C | C | C |
| `packages/bim-script/src/kit-civil.ts` | U | U | U | U |
| `packages/bim-script/src/kit-cost.ts` | U | U | U | U |
| `packages/bim-script/src/kit-documents.ts` | U | U | U | U |
| `packages/bim-script/src/kit-electrical.ts` | U | U | U | U |
| `packages/bim-script/src/kit-mechanical.ts` | U | U | U | U |
| `packages/bim-script/src/kit-parts.ts` | A | A | A | A |
| `packages/bim-script/src/kit-plumbing.ts` | U | U | U | U |
| `packages/bim-script/src/kit-routes.ts` | U | U | U | U |
| `packages/bim-script/src/kit-schedule.ts` | U | U | U | U |
| `packages/bim-script/src/output.ts` | U | U | U | U |
| `packages/bim-script/src/reference-entries.ts` | A | C | C | C |
| `packages/bim-script/src/reference.ts` | A | C | C | C |
| `packages/bim-script/src/runner.ts` | U | U | U | U |
| `packages/bim-script/src/self-clash.ts` | U | U | U | U |
| `packages/bim-script/src/slice.ts` | U | U | U | U |
| `packages/bim-sheets/__tests__/ifc-plan.test.ts` | U | U | U | U |
| `packages/bim-sheets/__tests__/issued-set-receipt.test.ts` | U | U | U | U |
| `packages/bim-sheets/package.json` | U | U | U | U |
| `packages/bim-sheets/src/ifc-plan.ts` | U | U | U | U |
| `packages/bim-sync/__tests__/drafting-callouts-feature.test.ts` | U | U | U | U |
| `packages/bim-sync/__tests__/formal-client-recovery.test.ts` | U | U | U | U |
| `packages/bim-sync/__tests__/parts-older-page-protocol.test.ts` | A | A | A | A |
| `packages/bim-sync/__tests__/saved-wall-comparison.test.ts` | U | U | U | U |
| `packages/bim-sync/src/agent-reads.ts` | U | U | U | U |
| `packages/bim-sync/src/branches/index.ts` | U | U | U | U |
| `packages/bim-sync/src/branches/saved-wall-comparison.ts` | U | U | U | U |
| `packages/bim-sync/src/client.ts` | U | U | U | U |
| `packages/bim-sync/src/hub.ts` | K | K | K | K |
| `packages/bim-sync/src/protocol-version.ts` | C | C | C | C |
| `packages/bim-sync/src/schedules/kernel-evaluator.ts` | U | U | U | U |
| `packages/bim-units/__tests__/conversion-laws.test.ts` | U | U | U | U |
| `packages/bim-units/__tests__/units.test.ts` | U | U | U | U |
| `packages/bim-units/src/parse.ts` | U | U | U | U |
| `packages/bim-viewer-3d/__tests__/class-body-runs.test.ts` | U | U | U | U |
| `packages/bim-viewer-3d/__tests__/model-pack-class-body.test.ts` | U | U | U | U |
| `packages/bim-viewer-3d/__tests__/viewer-colors.test.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/index.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/live-display.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/native-geometry.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/scene-lighting.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/vector-underlays.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/viewer-colors.ts` | U | U | U | U |
| `packages/bim-viewer-3d/src/viewer.ts` | U | U | U | U |
| `packages/tsconfig.bim.json` | U | U | U | U |
| `services/bim-authority/Dockerfile` | U | U | U | U |
| `services/bim-authority/drills/group-commit-recovery-live.ts` | U | U | U | U |
| `services/bim-authority/drills/group-commit-recovery.md` | U | U | U | U |
| `services/bim-authority/drills/group-commit-recovery.py` | U | U | U | U |
| `services/bim-authority/drills/group-commit-recovery.ts` | U | U | U | U |
| `services/bim-authority/src/__tests__/i9-import-on-branch.test.ts` | U | U | U | U |
| `services/bim-authority/src/__tests__/import-lands-what-it-can.test.ts` | U | U | U | U |
| `services/bim-authority/src/import/convert.ts` | U | U | U | U |
| `services/bim-authority/src/import/land.ts` | U | U | U | U |
| `services/bim-authority/src/import/service.ts` | U | U | U | U |
| `services/bim-authority/stage.sh` | U | U | U | U |
| `services/bim-authority/tsconfig.json` | U | U | U | U |
| `tools/docs/generate.ts` | U | U | U | U |
| `tools/formal-verification/README.md` | U | U | U | U |
| `tools/formal-verification/claim-registry.mjs` | U | U | U | U |
| `tools/formal-verification/claims.json` | U | U | U | U |
| `tools/formal-verification/coverage.mjs` | U | U | U | U |
| `tools/formal-verification/relationships/opening-hosts.als` | U | U | U | U |
| `tools/formal-verification/report.mjs` | U | U | U | U |
| `tools/formal-verification/report.test.mjs` | U | U | U | U |
| `tools/formal-verification/run-alloy.mjs` | U | U | U | U |
| `tools/formal-verification/run-report-tests.mjs` | U | U | U | U |
| `tools/formal-verification/sharing/sharing.als` | U | U | U | U |
| `tools/release/smoke-package-probe.mjs` | U | U | U | U |
| `tools/release/smoke-package.mjs` | U | U | U | U |
