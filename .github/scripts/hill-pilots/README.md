# Fork-only paired screens

Manual only, on codex/hill-pilots-1216 at the supplied immutable head. One initial screen per authorized lane, no retries or confirmation. Controls and treatment diffs are inert outside the hosted job. A low-yield S1 hold is recorded without scoring. Keep all benchmark files out of upstream.

The reference is `4d33d169ff344c1d11a22afe84a83efd3d66baa9`. In each screen the runner checks the pilot and copies the measurement code outside the checkout, switches to the pinned stock tree, then installs the locked dependencies. Each series runs stock, candidate, candidate, stock on one hosted Linux machine. The same root and install serve both arms. Each arm starts with its own empty Jest directory and fresh processes.

| Lane | Candidate scope | Workloads | Ceiling |
|---|---|---|---|
| B | Jest transformer | Five ordinary files, plus a grid fault and repair | 30 min |
| I | One IFC test file per variant | Fittings or inline, scored independently | 45 min |
| S | Showcase rule settings test | Full rule settings file | 30 min |

The JSON arrays preserve unified diff context lines. The registry pins the original diff bytes after decoding and restoring the final newline. Only a single allowlisted target is materialized from each patch in a disposable stock checkout.

## Offline checks

Run `python3 -B .github/scripts/hill-pilots/check.py` with Python 3.10+ and Git. This checks the registry, simulated ordering, edits, expected diagnostics, case counts and scoring. The durations are invented fixtures. No project install or application execution is involved.
