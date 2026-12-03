# Heavy tier: five bay doors through EnergyPlus

This job compiles the Station 9 public export with MutinyBIM's thermal compiler, then sizes every zone with EnergyPlus 26.1 (`-D`, design days only). It checks the result against `expected.json`. Its inputs are the public export and the pinned EnergyPlus release, nothing else.

```bash
npm ci                                                         # once, Node 22
bash benchmarks/station-9/heavy/energyplus/run.sh --dry-run    # compile and check the epJSON: any OS, seconds
bash benchmarks/station-9/heavy/energyplus/run.sh /tmp/s9h     # full run: Linux x86_64, seconds after the download
```

The first full run downloads EnergyPlus 26.1.0-6f2e40d102 (Linux x86_64, about 200 MB) to `$EPLUS_DIR` (default: `.cache/eplus-26.1.0` under your home folder) and checks its sha256 against `versions.json`. Exit codes are the fast tier's: 0 ok or failed as recorded, 1 fail, 2 known gap now passes, 3 setup error.

## On Colab

Open `colab-first-run.ipynb` in Colab and run its one cell (CPU runtime). It installs Node 22 (sha256 checked against nodejs.org's list), clones this branch or unpacks an uploaded `git archive` of it, runs `run.sh`, and downloads `station9-heavy-results.json`: the checks, the compile counts, the EnergyPlus version and end line, and the severe-error lines. No secrets and no sign-in. About 5 to 10 minutes, most of it `npm ci`.

`run.sh` also writes `results.json` to the output folder on any platform (`check.py --json`).

## Files

- `compile.mts`: export → `station9.epJSON` + `compile-summary.json` (counts, bay doors found by element id, validator result).
- `check.py`: the checks, standard-library Python.
- `run.sh`: compile, fetch the pinned EnergyPlus, run it, check.
- `expected.json`: the recorded values and tolerances.
- `versions.json`: the pins.
- `colab-first-run.ipynb`: the one-cell Colab run.

## What each check proves, and where its expected value comes from

| Check | Proves | Expected | Label of the expected value |
|---|---|---|---|
| `compile.validator` | The epJSON passes MutinyBIM's own validator | ok | ran (Mac, 3 Dec 2026, `43d4e911`) |
| `compile.zones` | One thermal zone per space | 55 | ran (Mac) |
| `compile.counts` | Surfaces / fenestration / doors | 364 / 88 / 46 on main; 414 / 133 / 78 once the gap closes | ran (Mac, both) |
| `compile.bay-doors` | The five bay doors reach the epJSON | target 5; main gives 1 (known gap) | ran (Mac) |
| `eplus.version` | The pinned build ran | 26.1.0-6f2e40d102 | pin |
| `eplus.completed` | The sizing run completes | Completed Successfully | ran (Colab, 3 Dec 2026, `43d4e911` via the fork at `5e7898d7`; same on the L4 at `df52e3e`) |
| `eplus.severe` | No new severe errors | at most 1 (the room 107 sliver wall) | ran (Colab, both runs) |
| `eplus.zones-sized` | Every zone sized for heating and cooling | 110 rows | ran (Colab, both runs) |
| `eplus.bay-heating-load` | Apparatus bay design heating load, ±1 % | 5,949 W on main; 9,029 W once the gap closes | ran (Colab, both runs) |

- **The design days are the compiler's defaults** (winter −10 °C dry bulb), not Winnipeg's. The heating load is a comparison between versions, not a sizing for the building.
- **Where the EnergyPlus values come from.** They ran on a Colab L4 from a chain rebuild of candidate 44 at upstream `df52e3e`. On this repository's main (`43d4e911`), the public export compiles to the same counts and the same 126 compiler warnings, and to an epJSON byte-identical to the full model's. **First end-to-end run (ran, Colab, 3 Dec 2026):** the notebook cloned the fork at `5e7898d7` (engine `43d4e911`), compiled the export (sha `52aeeba5…`) and ran EnergyPlus 26.1.0 in 52 s on 2 CPUs. Job exit 0; 8 pass, 1 known gap (1 of 5 bay doors); every value matches the L4 run. The `gapClosed` values are still from the L4 run at `df52e3e` plus the fix.
- **Known gap:** doors on collinear drawn walls drop at the analytical boundary (see `../../answers.json`, `bay.doors-in-envelope`). When it closes, three checks report `XPASS` and the job exits 2. Then move the `gapClosed` values to `expect`.

**Admitted context, not compared.** The project owner admitted eight Colab EnergyPlus runs of the Station 9 P6 bay study on 3 Dec 2026. They show the same pinned build completing 8 of 8 runs with 0 severe errors on Colab. That study builds its own single-zone bay model, so none of its energy numbers apply to this compile.
