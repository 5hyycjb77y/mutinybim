# Overnight timing matrix continuation

**Read.** Source pin [b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71](https://github.com/permitzip/mutinybim/commit/b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71). The original report and 93-invocation ledger remain in the [verified starting receipt](https://github.com/5hyycjb77y/mutinybim/commit/76e23741541178835878a904e2900e8cbf81285b).

**Ran.** The original Codex Cloud checkout and Node v22.22.0 installation ran the same observer and warm per-shard caches. Each new invocation used the full native shard with `CI=true`, `MUTINYBIM_PERF_BUDGETS=relative`, and `--maxWorkers=2`. The two shard series overlapped. A run qualifies when the native suite count, target assertions, and requested observations are present. Target failures and full-shard exit 1 are retained.

| Native shard | Starting receipt | New qualifying | Total qualifying | Remaining |
|---|---:|---:|---:|---:|
| 1/2 | 2 | 3 | 5/5 | 0 |
| 2/2 | 2 | 2 | 4/5 | 1 |

| New invocation | Jest exit | Suites / expected | Target passes / observed | Qualifying |
|---|---:|---:|---:|---|
| native-shard-1-continuation/01-relative | 0 | 575/575 | 1/1 | Yes |
| native-shard-2-continuation/01-relative | 1 | 574/574 | 0/5 | Yes |
| native-shard-1-continuation/02-relative | 1 | 575/575 | 1/1 | Yes |
| native-shard-2-continuation/02-relative | 1 | 574/574 | 0/5 | Yes |
| native-shard-1-continuation/03-relative | 0 | 575/575 | 1/1 | Yes |

## Timing assertions

**Ran.** These distributions combine the qualifying relative-mode full shard runs in the starting receipt and continuation. Values are in ms. p95 uses nearest rank. The cavity timer is reached after the patch assertion passes.

| Metric | Case passes / observed | Values below cutoff / observed | n | Min | Median | p95 | Max |
|---|---:|---:|---:|---:|---:|---:|---:|
| `note_ms < 16` | 5/5 | 5/5 | 5 | 7.427 | 8.775 | 14.480 | 14.480 |
| `patch_ms < 800` | 0/4 | 3/4 | 4 | 458.885 | 646.339 | 1744.135 | 1744.135 |
| `cavity_ms < 300` | 0/4 | 0/3 | 3 | 356.273 | 358.724 | 383.906 | 383.906 |

## Process lifecycle

**Ran.** The timing columns here describe the cleanup wait. The final-state counts describe the separate PID observation.

| Case | Passes / observed | n (waits) | Min ms | Median ms | p95 ms | Max ms | Final Z and PPID 1 / snapshots |
|---|---:|---:|---:|---:|---:|---:|---:|
| SIGINT to the runner stops the agent and its child, and still stops the runner | 0/4 | 4 | 10023.364 | 10034.251 | 10043.877 | 10043.877 | 4/4 |
| SIGTERM to the runner stops the agent and its child, and still stops the runner | 0/4 | 4 | 10000.405 | 10013.545 | 10049.846 | 10049.846 | 4/4 |
| a child left behind by an agent that exited is stopped when the agent's run ends | 0/4 | 4 | 10001.994 | 10040.393 | 10045.656 | 10045.656 | 4/4 |
| stopAllAgents stops a running agent and the child it started | 0/4 | 4 | 10010.328 | 10039.497 | 10051.008 | 10051.008 | 4/4 |

**Unchecked.** Hosted GitHub Actions and calibrated perf execution. This continuation covers the remaining relative-mode full shard repeats.
