# Timing and process checks at pinned main

**Ran.** Baseline source was upstream `permitzip/mutinybim` at `b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71`. The checkout used the public upstream and the `dot/timing-flakes` branch of `5hyycjb77y/mutinybim`. The run began on 2026-12-03 UTC. All measurements are from this Codex Cloud container.

**Ran.** The container reported Debian 13, Linux `6.18.64` x86-64, Xeon Platinum 8573C, five visible logical CPUs, a cgroup CPU allowance of `400000 100000` (four CPUs), and a memory limit of `17179869184` bytes. PID 1 was `tail`. Tools were Node `v22.22.0`, npm `10.9.4`, Jest `30.5.2`, Python `3.12.14`, and Git `2.56.1`. The Node distribution tarball matched published SHA-256 `9aa8e9d2298ab68c600bd6fb86a6c13bce11a4eca1ba9b39d79fa021755d7c37`. The first `npm ci` hit `ENOENT` on the default npm cache. Retrying with a writable cache let the root and `services/bim-authority` installs both finish. The tracked lockfiles stayed at the pin. Installs and Jest invocations used Node 22. Preliminary observer syntax checks used the container’s default Node 24, and the syntax checks were repeated with Node 22. [Node distribution checksums](https://nodejs.org/dist/v22.22.0/SHASUMS256.txt)

## Placement and protocol

**Read.** The unit job installs both dependency trees, then sets `MUTINYBIM_PERF_BUDGETS=relative` and invokes Jest with `--shard=N/2 --maxWorkers=2`. The root Jest config supplies jsdom by default, the esbuild/Babel transformer, and the repository setup files. The installed default sequencer hashes the POSIX path relative to `rootDir` with SHA-1, sorts the hashes, and slices the shard before scheduling tests. The workflow reporter passes its inherited environment to Jest and consumes the JSON output. The hosted unit job has a 30-minute job timeout. [Unit job](.github/workflows/ci.yml#L106) · [Root Jest config](jest.config.cjs) · [Reporter](.github/scripts/ci-report.cjs#L322)

**Ran.** `jest --listTests` at the pin found 575 suites in shard 1 and 574 in shard 2. The note belongs to shard 1. Photometrics and all four process cases belong to shard 2, so one invocation of that shard covers both. [Shard placement evidence](evidence/timing-flakes/placement.tsv)

**Ran.** The repeated isolated unit was a complete target file, selected by `--runTestsByPath` in a fresh Jest invocation, with ten attempts under each flag setting. The two modes ran in pairs with the order reversed on alternate rounds. The native series uses the full slice with the hosted `relative` setting, targeting five qualifying attempts per distinct shard. The tables give the completed denominators. Unset full-shard comparisons are counted separately. Both used `CI=true` and `--maxWorkers=2`. The distinct series overlapped on the same container to complete the matrix. An isolated command selects only its suite and can still share CPU with other invocations. At `21:12:28Z`, the cgroup reported 3,488 throttled periods out of 4,989 cumulative periods. That is a container-wide counter. All repetitions used fresh Jest processes. The first invocation of each scope populated an empty disk cache and repeats reused that cache, including Jest's scheduling history. No separate application warm-up was added. I stopped both initial full-shard attempts after observing a setup error. The qualifying full-shard runs reused the partially populated caches. Local shard invocations ran to Jest’s exit so they could retain complete JSON after crossing the configured hosted job timeout. Timings reflect this cache and container scheduling policy.

**Ran.** The untouched reference runs used the repository transformer. The measured runs used the same transformer through an external wrapper that inserts observations in memory. Timing writes happen after each measured expression. For photometrics the patch observation write comes before the cavity timer starts. For process tests the observer samples `/proc/<pid>/stat` after the original signal-zero probe, logs changes, and records the original poll's outcome. Tracked tests and product code stayed at the pin. The deliberate sentinels replace only the measured values in the wrapper. The Linux subreaper is a separate process control. [Run harness](evidence/timing-flakes/run.py) · [Observer](evidence/timing-flakes/observe.cjs) · [Recorder](evidence/timing-flakes/record.cjs) · [Subreaper](evidence/timing-flakes/reap.py)

## Baseline and measurements

**Ran.** The session was interrupted after two qualifying full-shard repetitions per shard. The raw ledger and report were saved locally at that point. The three remaining repetitions per shard and both unset full-shard comparisons are outstanding.

**Ran.** The isolated note and photometrics calls produced the following measurements. The case can fail at either photometrics timing assertion. The metric pass fraction shows the recorded values below the threshold.

| Scope | Flag | Metric and ceiling | Case pass / observed | Metric below ceiling / observed | n | Min | Median | p95 | Max |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| Note isolated | unset | `note_ms < 16` | 6/10 | 6/10 | 10 | 5.381 | 14.914 | 22.432 | 22.432 |
| Note isolated | relative | `note_ms < 16` | 7/10 | 7/10 | 10 | 7.088 | 15.599 | 21.630 | 21.630 |
| Shard 1 | relative | `note_ms < 16` | 2/2 | 2/2 | 2 | 8.171 | 11.325 | 14.480 | 14.480 |
| Shard 1 control | unset | `note_ms < 16` | 0/0 | 0/0 | 0 | — | — | — | — |
| Photometrics isolated | unset | `patch_ms < 800` | 2/10 | 4/10 | 10 | 546.770 | 843.714 | 1551.411 | 1551.411 |
| Photometrics isolated | unset | `cavity_ms < 300` | 2/10 | 2/4 | 4 | 253.286 | 336.952 | 694.325 | 694.325 |
| Photometrics isolated | relative | `patch_ms < 800` | 1/10 | 3/10 | 10 | 522.658 | 936.416 | 1383.386 | 1383.386 |
| Photometrics isolated | relative | `cavity_ms < 300` | 1/10 | 1/3 | 3 | 279.526 | 520.486 | 676.432 | 676.432 |
| Shard 2 | relative | `patch_ms < 800` | 0/2 | 1/2 | 2 | 789.810 | 1266.972 | 1744.135 | 1744.135 |
| Shard 2 | relative | `cavity_ms < 300` | 0/2 | 0/1 | 1 | 383.906 | 383.906 | 383.906 | 383.906 |
| Shard 2 control | unset | `patch_ms < 800` | 0/0 | 0/0 | 0 | — | — | — | — |
| Shard 2 control | unset | `cavity_ms < 300` | 0/0 | 0/0 | 0 | — | — | — | — |

**Ran.** With the untouched transformer, the note passed 1/1 unset and 0/1 relative. Photometrics passed 0/1 unset and 0/1 relative. Jest printed 17.059 ms for the relative note failure, 443.539 ms at the unset cavity check, and 1378.267 ms at the relative patch check. These runs used the untouched transformer and had no observation hook.

| Full shard series | Flag | Complete qualifying invocations | Exit 0 | Exit 1 | Other exits |
|---|---|---:|---:|---:|---:|
| 1/2 | relative | 2 | 0 | 2 | 0 |
| 1/2 | unset | 0 | 0 | 0 | 0 |
| 2/2 | relative | 2 | 0 | 2 | 0 |
| 2/2 | unset | 0 | 0 | 0 | 0 |

**Ran.** The ledger contains 93 invocations including 71 nonzero exits and 12 setup-invalid attempts. The original observer looked up a CommonJS export directly. The pinned transformer exposes that export as the default, which the replacement observer uses. The invalid attempts remain in the ledger and their repeated executions supply the qualifying denominators. The full-shard exit covers every suite on the slice and the `failures` field records the individual causes.

**Ran.** Each assertion pass fraction uses the number of completed observations of that assertion. Missing assertions and observer setup errors are separately accounted for. `n` is the number of measured values for that metric. Median averages the two middle values when needed. p95 is the nearest rank `ceil(0.95 × n)`. Timings are milliseconds. The archive retains command, time, mode, exit status, suite counts, relevant Jest assertions, failure details, unrounded measurements, and PID transitions for each invocation. [Raw ledger](evidence/timing-flakes/results.ndjson)

## What the relative flag controls

**Read.** The note case does one warm-up layout, averages 20 calls across widths 86–90, and checks `<16` unconditionally. Its number is ms per call. The 20-room case times patch first and cavity second. The first call checks 20 spaces, 40 fixtures, and at least 700 grid points before the unconditional `<800` ms check. The second call checks 20 spaces and `<300` ms. A failed patch check prevents a cavity observation. The cache key includes the radiosity method, so those are two result keys; both calls can share model-level extraction and occlusion work. The process cases use a 15 s PID-file discovery allowance and a separate 10 s disappearance poll with 50 ms sleeps. The flag is absent from all three target suites and the common Jest setup. [Note case](packages/bim-kernel/__tests__/rich-text-notes.test.ts#L283) · [20-room case](packages/bim-pack-electrical/__tests__/photometrics.test.ts#L491) · [Process cases](tools/mutinybench/__tests__/mutinybench-agent-process.test.ts#L67)

**Read.** A tracked-source search found Jest readers in kernel `a9`, `c10`, `f11`, `j9`, `k10`, `l11`, `o8-delta`, and `p10`; electrical `e12`; and pack `a11`, `k8-switch`, and `k9` performance suites. Each guards selected absolute assertions using `process.env.MUTINYBIM_PERF_BUDGETS !== "relative"`. Their other assertions and opt-in conditions have their own scopes. The perf-suites driver validates and forwards the mode. The standalone perf gate has its own mode policy. Workflow comments describe the intended policy. Individual checks follow their own source. [Perf-suites driver](tools/perf/run-perf-suites.cjs#L61) · [Standalone gate](scripts/perf/mutinybim/run.ts#L239)

**Ran.** Each sentinel used the same injected value under both flag settings. E12 was explicitly enabled with `E12_PERF=1`. Its relative result is the positive control for the flag.

| Case | Forced measurement | Unset | Relative |
|---|---|---:|---:|
| 500-word note | 17 ms | failed | failed |
| Photometrics patch | 801 ms | failed | failed |
| Photometrics cavity | 301 ms with patch forced to 799 ms | failed | failed |
| E12 grip hover | 99 ms at both checked percentiles | failed | passed |

## PID lifecycle and control

**Read.** The fixture starts a shell-launched, detached agent group and has the fake agent write its child's PID. On POSIX, `killTree` sends `SIGKILL` to the group. The implementation also cleans the group after the shell closes. The test's `alive` uses signal zero, which answers whether the PID exists and is signalable. A zombie can retain that identity until a parent reaps it. [Agent implementation](tools/mutinybench/agent-process.ts) · [Test](tools/mutinybench/__tests__/mutinybench-agent-process.test.ts)

**Ran.** The fresh, untouched process suite failed all four cases at `until(() => !alive(pid), 10_000)`. Forcing the budget flag is unnecessary to trigger the failure. Every observed test result in the main process matrix uses the original poll and assertion.

### Disappearance poll times

| Scope | Flag | Case | Pass / observed | n | Min | Median | p95 | Max |
|---|---|---|---:|---:|---:|---:|---:|---:|
| Isolated | unset | `stopAllAgents()` | 0/10 | 10 | 10000.122 | 10030.537 | 10048.107 | 10048.107 |
| Isolated | unset | Agent exits | 0/10 | 10 | 10005.209 | 10036.409 | 10048.998 | 10048.998 |
| Isolated | unset | `SIGINT` | 0/10 | 10 | 10002.111 | 10039.460 | 10071.452 | 10071.452 |
| Isolated | unset | `SIGTERM` | 0/10 | 10 | 10002.553 | 10031.879 | 10056.790 | 10056.790 |
| Isolated | relative | `stopAllAgents()` | 0/10 | 10 | 10000.845 | 10028.050 | 10080.970 | 10080.970 |
| Isolated | relative | Agent exits | 0/10 | 10 | 10005.314 | 10034.365 | 10051.117 | 10051.117 |
| Isolated | relative | `SIGINT` | 0/10 | 10 | 9996.217 | 10019.008 | 10065.807 | 10065.807 |
| Isolated | relative | `SIGTERM` | 0/10 | 10 | 10009.805 | 10038.084 | 10094.322 | 10094.322 |
| Shard 2 | relative | `stopAllAgents()` | 0/2 | 2 | 10010.328 | 10030.668 | 10051.008 | 10051.008 |
| Shard 2 | relative | Agent exits | 0/2 | 2 | 10001.994 | 10023.825 | 10045.656 | 10045.656 |
| Shard 2 | relative | `SIGINT` | 0/2 | 2 | 10034.334 | 10039.105 | 10043.877 | 10043.877 |
| Shard 2 | relative | `SIGTERM` | 0/2 | 2 | 10000.405 | 10025.125 | 10049.846 | 10049.846 |
| Shard 2 control | unset | `stopAllAgents()` | 0/0 | 0 | — | — | — | — |
| Shard 2 control | unset | Agent exits | 0/0 | 0 | — | — | — | — |
| Shard 2 control | unset | `SIGINT` | 0/0 | 0 | — | — | — | — |
| Shard 2 control | unset | `SIGTERM` | 0/0 | 0 | — | — | — | — |
| Subreaper control | unset | `stopAllAgents()` | 1/1 | 1 | 0.196 | 0.196 | 0.196 | 0.196 |
| Subreaper control | unset | Agent exits | 1/1 | 1 | 0.117 | 0.117 | 0.117 | 0.117 |
| Subreaper control | unset | `SIGINT` | 1/1 | 1 | 71.587 | 71.587 | 71.587 | 71.587 |
| Subreaper control | unset | `SIGTERM` | 1/1 | 1 | 0.315 | 0.315 | 0.315 | 0.315 |
| Subreaper control | relative | `stopAllAgents()` | 1/1 | 1 | 62.304 | 62.304 | 62.304 | 62.304 |
| Subreaper control | relative | Agent exits | 1/1 | 1 | 53.121 | 53.121 | 53.121 | 53.121 |
| Subreaper control | relative | `SIGINT` | 1/1 | 1 | 0.191 | 0.191 | 0.191 | 0.191 |
| Subreaper control | relative | `SIGTERM` | 1/1 | 1 | 0.113 | 0.113 | 0.113 | 0.113 |

### Recorded child states

| Scope | Flag | Final PID snapshots | Z and PPID 1 | ENOENT |
|---|---|---:|---:|---:|
| Isolated | unset | 40 | 40 | 0 |
| Isolated | relative | 40 | 40 | 0 |
| Shard 2 | relative | 8 | 8 | 0 |
| Shard 2 control | unset | 0 | 0 | 0 |
| Subreaper control | unset | 4 | 0 | 4 |
| Subreaper control | relative | 4 | 0 | 4 |

**Ran.** In `isolated-process/04-unset`, `stopAllAgents()` saw child 2174 running under parent 2167 at ~130 ms into the case. After the agent shell reported `SIGKILL`, `kill(2174, 0)` succeeded while `/proc/2174/stat` showed `Z`, parent 1, and the same process start tick `34184`. The 10 s disappearance poll returned false. In the normal-exit case the shell had already reported exit code 0 by the first PID sample and the child was already `Z`. For the `SIGINT` and `SIGTERM` fixtures, the runner exited with the requested signal and each child moved from a live state to `Z` with parent 1. The child identities, group IDs, and session IDs are retained in the ledger.

**Ran.** An external `/proc/<pid>/stat` check at `2026-12-03T21:15:13Z` found each of those same children still `Z` and adopted by PID 1. The `(PID, start_ticks)` pairs were `(2174, 34184)`, `(2301, 35231)`, `(2333, 36362)`, and `(2394, 37502)`. In the subreaper control, the supervisor waited the recorded child PIDs with status `-9`. Each instrumented disappearance check saw `ESRCH` and an absent `/proc` entry. The untouched transformer also passed all four cases in each mode under that supervisor. These results tie the failures in this container to the difference between child exit and reaping.

## Design options

- **Design. Note.** Keep the exact long-note fixture in ordinary Jest and assert deterministic layout outputs such as the line breaks, visible height, and overflow state. If an algorithmic regression guard is needed, assert bounded work per glyph or per line using a narrow counter with this fixture and a scaled fixture. Exercise the frame budget on a calibrated runner with explicit warm-up, fresh-process sampling, and a reported distribution. Keep the 16 ms goal as a benchmark requirement.
- **Design. Photometrics.** Keep room, fixture, and grid invariants and add stable expected illuminance probes for both solver modes. Choose fresh equivalent models for independently cold paths, or measure a named second-call scenario on the same model. A calibrated benchmark can assert the existing budgets in the two modes and report cold and warm cache distributions independently. A deterministic guard can bound the grid sample and patch-work counts for the fixed fixture. A same-run ratio needs a meaningful control and a variance study because the two solver modes do different work.
- **Design. Process lifecycle.** Run the fixture under an explicit Linux reaper when testing disappearance via `ESRCH`. Validate child identity via PID plus start ticks and have the fixture signal readiness before shutdown. If the contract is that descendants stop executing, assert that state separately from reaping, with Linux `/proc` and an appropriate readiness or lifecycle mechanism on other POSIX systems. Assert the runner's exit signal where applicable. Extending the existing deadline would continue to wait on an adopted zombie in this container.

## Reproduce

**Ran.** From the evidence commit in a checkout with the pin as its parent, use Node 22 and an output directory outside the repo. For a fresh copy of the evidence and source, fetch the report branch and confirm its parent with `git rev-parse HEAD^`. The source used by Jest must match the pin.

```sh
node --version
npm --version
export npm_config_cache=/tmp/mutinybim-flakes-npm-cache
npm ci --no-audit --no-fund
(cd services/bim-authority && npm ci --no-audit --no-fund)

export CI=true
out=$(mktemp -d /tmp/mutinybim-flakes.XXXXXX)
for i in 1 2; do
  MUTINYBIM_PERF_BUDGETS=relative npx --no-install jest \
    --listTests --json --shard="$i/2" --maxWorkers=2 > "$out/shard-$i.json"
done

runner=evidence/timing-flakes/run.py
python3 "$runner" process baseline-process --out "$out" --plain --cold --modes unset
for scope in note photo process; do
  python3 "$runner" "$scope" "isolated-$scope" --out "$out" --count 10
done
for i in 1 2; do
  python3 "$runner" "shard-$i" "native-shard-$i" --out "$out" --count 5 --modes relative
  python3 "$runner" "shard-$i" "unset-shard-$i" --out "$out" --modes unset
done
for scope in note photo; do
  python3 "$runner" "$scope" "plain-$scope" --out "$out" --plain
done
python3 "$runner" process control-reaper --out "$out" --reaper
python3 "$runner" process plain-reaper --out "$out" --reaper --plain
python3 "$runner" note sentinel-note --out "$out" --sentinel note
for sentinel in patch cavity; do
  python3 "$runner" photo "sentinel-$sentinel" --out "$out" --sentinel "$sentinel"
done
python3 "$runner" e12 sentinel-e12 --out "$out" --sentinel e12
python3 evidence/timing-flakes/summarize.py "$out" --archive "$out/results.ndjson"
```

**Ran.** The reproduction commands show the cohorts serially for readability. In the recorded run, the two native shards, process repeats, one sequential note/photometrics series, and short controls shared the container. `run.py` sets or unsets the mode per invocation and keeps full Jest JSON and stderr/stdout locally, including deliberate nonzero exits. The archive keeps the selected case data and every nonzero Jest exit. Use a new `--out` for each reproduction or a unique series name. The original-observer setup errors are retained in the archived experiment and the reproduction uses the corrected observer.

## Unchecked

**Ran.** Outside the check were any GitHub Actions execution on hosted runners, the private reference laptop, Mac and Windows process behavior, calibrated performance gates, and whole-project lint or typecheck. No extrapolation of this container's timings was made.
