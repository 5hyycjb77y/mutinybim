# Fork-only paired screens

Manual only, on codex/hill-pilots-1216 at the supplied immutable head. Each screen or confirmation needs its own authorization. No retries. Controls and treatment diffs are inert outside the hosted job. A low-yield S1 hold is recorded without scoring. Keep all benchmark files out of upstream.

The reference is `4d33d169ff344c1d11a22afe84a83efd3d66baa9`. In each screen the runner checks the pilot and copies the measurement code outside the checkout, switches to the pinned stock tree, then installs the locked dependencies. Each series runs stock, candidate, candidate, stock on one hosted Linux machine. The same root and install serve both arms. Each arm starts with its own empty Jest directory and fresh processes.

| Lane | Candidate scope | Workloads | Ceiling |
|---|---|---|---|
| B | Jest transformer | Five ordinary files, plus a grid fault and repair | 30 min |
| I | One IFC test file per variant | Fittings or inline, scored independently | 45 min |
| C | Fresh confirmation of screened I1 only | Fittings in BA, AB, BA, AB order with A stock and B candidate. Score separately from I. | 45 min |
| S | Showcase rule settings test | Full rule settings file | 30 min |

The JSON arrays preserve unified diff context lines. The registry pins the original diff bytes after decoding and restoring the final newline. Only a single allowlisted target is materialized from each patch in a disposable stock checkout.

## Offline checks

Run `python3 -B .github/scripts/hill-pilots/check.py` with Python 3.10+ and Git. This checks the registry, simulated ordering, edits, expected diagnostics, case counts and scoring. The durations are invented fixtures. No project install or application execution is involved.

## Stock document lint profile

Run `python3 -B .github/scripts/hill-pilots/profile_checks.py` from the checkout root for offline controls. The second instrumented process also samples CPU stacks. Only relative application paths and aggregate frame counts leave the runner. A sample is charged to one deepest application frame. Inclusive counts can overlap. Zero attributable samples are inconclusive.

P is a separate manual diagnostic on the same stock tree, capped at 15 minutes. It never applies the S1 treatment or produces a speed score. One unmodified test run precedes two pairs of reference and timed observations in opposite orders. Diagnostic overlays are temporary in the detached runner only. Each invocation has its own process and empty Jest cache. Keep the three checks in their original order. Compare ordered findings and multiplicities, including the expected stale severity difference. Counters are inclusive. View subphases nest inside sheet proof and must never be summed on top of it. Reference checks bound perturbation. Do not claim a saving from a sampled hotspot.
