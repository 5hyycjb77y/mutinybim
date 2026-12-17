# Fork-only paired screens

**Dormant.** This branch has no manual dispatch event and no workflow caller. Its single job is also disabled. All three entries in approved.json are closed. No candidate or qualifier ships in this preparation commit. Keep the harness out of upstream changes.

The reference is `4d33d169ff344c1d11a22afe84a83efd3d66baa9`. In a future approved screen the runner checks the pilot and copies the measurement code outside the checkout, switches to the pinned stock tree, then installs the locked dependencies. Each series runs stock, candidate, candidate, stock on one hosted Linux machine. The same root and install serve both arms. Each arm starts with its own empty Jest directory and fresh processes.

| Lane | Candidate scope | Workloads | Ceiling |
|---|---|---|---|
| B | Jest transformer | Five ordinary files, plus a grid fault and repair | 30 min |
| I | One IFC test file per variant | Fittings or inline, scored independently | 45 min |
| S | Showcase rule settings test | Full rule settings file | 30 min |

## Offline checks

Run `python3 -B .github/scripts/hill-pilots/check.py` with Python 3.10+ and Git. This checks the locked registry, simulated ordering, edits, expected diagnostics, case counts and scoring. The durations are invented fixtures. No project install or application execution is involved.

## Integration requirements

Before activation review the entire proposed diff, runner costs, test controls, artifacts and branch triggers. Only a separately authorized change can introduce a manual event and remove the explicit false guard. Retain repository, exact branch, head, attempt, input and hosted environment checks. Keep read-only permissions, pinned actions, the serial concurrency group and the time ceilings. Review checkout depth if the pilot moves more than seven commits beyond the base.

Each approved lane needs a Python qualifier named qualify-L.py with L replaced by the lane letter and one or more ID.patch files. Use unmodified Git-compatible unified diffs against the pin. Define the lane entry with a qualifier SHA-256 and variants. Each variant has id (lane letter and one or two digits), workloads (both ordinary and fault for B, exactly one of fittings or inline for I, settings for S), sha256 of the patch and arm_seconds as a conservative whole-arm estimate. Do not use arbitrary URLs, runner arguments or code from form fields.

The qualifier receives the absolute patch and result paths. It must exercise the agreed independent controls, restore stock, and write JSON containing pin, patch digest under patch, passed, checks and oracles. See qualify() in screen.py for required check names. Add treatment-specific controls. Preserve sanitized proof for each control in a reviewed evidence extension before activation. A Boolean alone cannot qualify a change.

Build the oracle from independent stock evidence. Use observe.inventory and observe.hash_json. Each workload has green hashes keyed by A and B. The fault workload also needs red hashes and the observed stock source column for the line-15 grid error. Require identical B-lane fingerprints. For edited test files, independently map only legitimate location shifts before computing the expected candidate hash. Case multiplicity, names, invocation counts, assertion counts, statuses and snapshots must agree. The common observer separately rejects changes in any of those outcomes.

The clock starts at launch for normal commands and at the completed bad save for the fault loop. The first correct red requires a grid failure, the sentinel and the right source frame. Repaired exit includes the failing process, repair and successful rerun. Absolute paths are validated before normalization. Keep timing instrumentation separate from diagnostics. The child resource high-water mark is cumulative for the harness process.

The artifact contains numeric observations, relative test paths, hashed identities, integrity data and per-metric scores. Timing gates are advisory. Missing evidence or a failed control blocks a recommendation. Review the raw records and all guard metrics before proposing any next phase.
