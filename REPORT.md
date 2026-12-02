# PR #355 · EnergyPlus 26.1.0

**ran** All six unmodified exports passed the PR’s validator and then exited 1 in EnergyPlus. The office control hit a dangling `Sizing:System`, which also stopped F2–F5. F1 stopped earlier on two unlinked interzone doors. Real runs confirmed the unequal shared-wall warning, F2’s door containment warning, F4’s loss of four doors, and F5’s missing annual run period. In diagnostic office runs, reversing the north axis moved the window’s solar peak from late afternoon to morning. The parser ignored native JSON sizing tables and added 243.28 W of latent load when reading the sensible-only CSV.

## Setup

- **ran** Tested [PR #355](https://github.com/permitzip/mutinybim/pull/355) at `7c4c92f3dca85ac9f074505317bd75edd1fccd78` in a separate Debian 13 x86_64 checkout. Upstream `main` resolved to `bd888e90166e85b39e9d499e2690d1be12ba01a8` at start.
- **ran** Verified the SHA-256 against GitHub’s release digest and ran `EnergyPlus, Version 26.1.0-6f2e40d102`. Asset `EnergyPlus-26.1.0-6f2e40d102-Linux-Ubuntu24.04-x86_64.tar.gz`, SHA-256 `b651f4197bfc147a0f66dc92c58895d1748bdadb7a0288145fa9d50375edfbca`. [Official release](https://github.com/NatLabRockies/EnergyPlus/releases/tag/v26.1.0)
- **ran** Used `-D` without weather for F0–F4. F5 used `-w` with the release-bundled public `USA_VA_Sterling-Washington.Dulles.Intl.AP.724030_TMY3.epw`.
- **ran** Plain `npm ci` rejected the pinned lockfile because `@permitzip/bim-pack-thermal@0.2.0` was missing. I refreshed the lockfile in scratch with `npm install --no-audit --no-fund`, ran `npm ci --no-audit --no-fund`, and restored the pinned lockfile before testing. The thermal Jest suite passed 8/8, including the [fixture runner](packages/bim-pack-thermal/__tests__/energyplus-pr355.test.ts). Focused ESLint passed. The full package typecheck was killed (exit 137).

## Unmodified exports · ran

All rows used `compileModelToEpJson` on models built with the kernel’s `executeCommand`. The validator returned zero errors and zero warnings for every file. Warning counts below are EnergyPlus’s final totals. The peaks are maxima from EnergyPlus’s partial `epluszsz.csv` files written during zone sizing before the fatal exit. Loads are calculated sensible watts, before sizing factors. F1 stopped before producing a sizing CSV.

| Fixture and input | EnergyPlus log | Warnings | Completed | Zone cooling / heating [W] |
| --- | --- | ---: | --- | --- |
| [F0 Office](energyplus-evidence/F0.epJSON) | [.err](energyplus-evidence/F0.err) | 3 | No | Office 1,216.405 / 344.5288 |
| [F1 Unequal shared wall](energyplus-evidence/F1.epJSON) | [.err](energyplus-evidence/F1.err) | 2 | No | Unavailable |
| [F2 Door outside parent](energyplus-evidence/F2.epJSON) | [.err](energyplus-evidence/F2.err) | 4 | No | A 1,053.534 / 345.1434 |
| [F3 True north](energyplus-evidence/F3.epJSON) | [.err](energyplus-evidence/F3.err) | 3 | No | Office 1,641.518 / 344.687 |
| [F4 Five bay doors](energyplus-evidence/F4.epJSON) | [.err](energyplus-evidence/F4.err) | 4 | No | Warehouse 16,233.23 / 749.4087 |
| [F5 Annual requested](energyplus-evidence/F5.epJSON) | [.err](energyplus-evidence/F5.err) | 4 | No | Office 1,216.405 / 344.5288 |

**ran** F0, F2, F3, F4 and F5 emitted these same severe and fatal lines. The linked logs also contain the final per-run summaries with elapsed times.

```text
   ** Severe  ** Sizing:System: AIRLOOP_DEFAULT references unknown AirLoopHVAC
   **  Fatal  ** Errors found in Sizing:System input
   ************* Fatal error -- final processing.  Program exited before simulations began.  See previous error messages.
```

**ran** F1 emitted these severe and fatal lines.

```text
   ** Severe  ** FenestrationSurface:Detailed="ZONE_A_SP-A_SP-A:WALL:1_DOOR-1", invalid blank outside_boundary_condition_object
   ** Severe  ** FenestrationSurface:Detailed="ZONE_B_SP-B_SP-B:WALL:3_DOOR-1", invalid blank outside_boundary_condition_object
   **  Fatal  ** GetSurfaceData: Errors discovered, program terminates.
   ************* Fatal error -- final processing.  Program exited before simulations began.  See previous error messages.
```

## Diagnostic runs

**ran** The following copies remove `Sizing:System` and set `do_system_sizing_calculation` to `No`. All completed with zero severe or fatal errors and passed the PR validator. The F3 copy that changed only `north_axis` to 270° still aborted with the same three warnings and sizing fatal. [F3 axis-only log](energyplus-evidence/F3-axis270.err)

| Diagnostic | Warnings | Calculated / user design cooling [W] | Calculated / user design heating [W] |
| --- | ---: | --- | --- |
| [F0 Zone only, native JSON enabled](energyplus-evidence/F0-zone-only.err) | 3 | 1,216.40 / 1,398.87 | 344.53 / 430.66 |
| [F1 Reciprocal door links added](energyplus-evidence/F1-linked-doors.err) | 4 | A 976.57 / 1,123.05, B 659.97 / 758.97 | A 73.63 / 92.03, B 125.49 / 156.86 |
| [F2 Zone only](energyplus-evidence/F2-zone-only.err) | 4 | 1,053.53 / 1,211.56 | 345.14 / 431.43 |
| [F3 90°, solar output enabled](energyplus-evidence/F3-axis90-solar.err) | 3 | 1,641.52 / 1,887.75 | 344.69 / 430.86 |
| [F3 270°, solar output enabled](energyplus-evidence/F3-axis270-solar.err) | 3 | 1,493.99 / 1,718.08 | 343.74 / 429.68 |
| [F4 Zone only](energyplus-evidence/F4-zone-only.err) | 4 | 16,233.23 / 18,668.22 | 749.41 / 936.76 |
| [F5 Zone only, weather requested](energyplus-evidence/F5-zone-only.err) | 4 | 1,216.40 / 1,398.87 | 344.53 / 430.66 |

- **ran** F1’s shared faces measured 18 m² and 12 m² in the export. After linking the doors, EnergyPlus warned `GetSurfaceData: InterZone Surface Areas do not match as expected and might not satisfy conservation of energy:`.
- **ran** F2’s door spans x = 0.2–1.2 m and its south wall starts at x = 0.5 m. EnergyPlus reported `Base surface does not surround subsurface (CHKSBS), Overlap Status=No-Overlap` in both runs. F4 exported only `door-1` from the five hosted doors and also produced that warning for its sole exported door.
- **read** The kernel’s angle is clockwise from plan north to true north. EnergyPlus’s axis is clockwise from true north to building north in relative coordinates. The equivalent of a kernel angle of +90° is 270°. [Kernel command](https://github.com/permitzip/mutinybim/blob/7c4c92f3dca85ac9f074505317bd75edd1fccd78/packages/bim-kernel/src/commands/site.ts#L105-L109) · [EnergyPlus North Axis](https://bigladdersoftware.com/epx/docs/26-1/input-output-reference/group-simulation-parameters.html#field-north-axis)
- **ran** F3 exported 90°. On each of the two summer design days, the window transmitted **11.063798 MJ** at 90° (15-minute peak ending **17:45**) and **11.062552 MJ** at 270° (peak ending **08:45**), in design-day local time. Both winter totals were 0 J. [90° raw ESO](energyplus-evidence/F3-axis90-solar.eso) · [270° raw ESO](energyplus-evidence/F3-axis270-solar.eso)
- **ran** F5 exported weather simulation enabled with no `RunPeriod`. EnergyPlus warned `CheckEnvironmentSpecifications: SimulationControl specified doing weather simulations, but no run periods for weather file specified.  No annual results produced.` The same warning remained after clearing the sizing fatal. Shared warnings included missing thermal mass and ground temperature input. EnergyPlus fell back to 18 °C ground temperature.

## Result parser

**ran** Unmodified F0 wrote partial sizing time series and no tabular CSV or JSON. The F0 zone-only copy produced real EnergyPlus 26.1 CSV and JSON. Feeding them directly into `parseEnergyPlusSummaryOutput` gave these results.

- **ran** CSV or CSV plus JSON matched `sp-101` and read the calculated sensible loads (1,216.40 W cooling, 344.53 W heating) and 0.090 m³/s calculated supply airflow. The same table contains user design loads of 1,398.87 / 430.66 W and user cooling airflow of 0.103 m³/s. The parser added 243.28 W latent (20%) and returned 1,459.68 W total cooling. The sensible tables have no latent column and the separate latent sizing series was zero. The parser also returned 0 m³/s outdoor air with 0.010 m³/s minimum outdoor air in the table.
- **ran** JSON alone returned no spaces or warnings. The native report is inside the top-level `TabularReports` array under `HVACSizingSummary`. The parser output is committed. [Parser results](energyplus-evidence/F0-zone-only-parser.json)

**design** To reproduce from the fixture runner, set `ENERGYPLUS_BIN`, `ENERGYPLUS_EPW` and `ENERGYPLUS_EVIDENCE_DIR` to the binary, bundled weather file and an output directory, then run `npm test -- --runInBand packages/bim-pack-thermal`.
