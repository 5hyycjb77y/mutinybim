# Station 0 · Apparatus heat on a polar-vortex call

## Native results

**Ran** Base inputs, one 60-minute call, one-minute zone step. The return low and recovery refer to the return stroke. Capacity time covers the whole gas window. All energy figures in the table are gas per call. An em dash marks recovery past the event window.

| Airflow | Trucks | Departure low, °C | Return low, °C | Return to 14 °C, min | Return to closed load, h | Bay coil at capacity, min | Door / truck / total, kWh |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Simple | Absent | -19.1 | -19.6 | 122 | — | 226 | 60.9 / 0.0 / 60.9 |
| Simple | Parked | -18.7 | -19.1 | 138 | — | 288 | 68.7 / 0.0 / 68.7 |
| Simple | Deployed | -19.1 | -20.0 | 634 | — | 879 | 68.7 / 77.0 / 145.7 |
| AirflowNetwork | Absent | 2.4 | 2.3 | 37 | 7.3 | 88 | 29.4 / 0.0 / 29.4 |
| AirflowNetwork | Parked | 2.5 | 2.5 | 31 | 9.0 | 76 | 31.2 / 0.0 / 31.2 |
| AirflowNetwork | Deployed | 2.4 | 0.8 | 388 | — | 502 | 31.2 / 120.4 / 151.6 |

**Ran** The two base trucks returned at −26.2 °C after losing 137.2 kWh of stored heat outside. The bay put 137.1 kWh back into the pair in simple airflow and 137.2 kWh in AirflowNetwork by 24 hours. Net gas from the storage-only reference was 74.1 kWh in simple airflow and 115.8 kWh in AirflowNetwork. Engine heat added 3.3 thermal kWh to the bay. Melt took 11.6 and 11.9 thermal kWh, respectively. Together those terms changed incremental gas by 2.9 and 4.6 kWh, respectively. Both deployed runs passed 14 °C but remained above the closed-control heater load at 24 hours. AirflowNetwork reached 14 °C about four hours sooner and used 5.9 kWh more incremental gas.

**Ran** Other feasible deployments with base truck inputs. Repeated-call lows are the minimum across strokes of that kind. Recovery is from the last return.

| Airflow | Calls × time out | Zone step, min | Departure low, °C | Return low, °C | Last return to 14 °C, min | Last return to closed load, h | Bay coil at capacity, min | Door / truck / total, kWh per call |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Simple | 1 × 20 min | 1 | -19.1 | -20.6 | 422 | — | 584 | 62.6 / 47.3 / 109.9 |
| Simple | 1 × 20 min | 2 | -18.7 | -20.0 | 446 | — | 612 | 68.8 / 45.4 / 114.2 |
| Simple | 1 × 60 min | 2 | -18.7 | -19.9 | 638 | — | 882 | 68.4 / 77.4 / 145.7 |
| Simple | 1 × 120 min | 1 | -19.1 | -19.9 | 711 | — | 1033 | 71.9 / 90.1 / 162.0 |
| Simple | 1 × 120 min | 2 | -18.7 | -19.8 | 714 | — | 1036 | 71.5 / 90.5 / 162.0 |
| Simple | 3 × 20 min | 1 | -22.3 | -22.5 | 921 | — | 1346 | 45.1 / 15.1 / 60.3 |
| Simple | 3 × 20 min | 2 | -22.3 | -22.5 | 998 | — | 1452 | 49.6 / 11.5 / 61.2 |
| AirflowNetwork | 1 × 20 min | 1 | 2.4 | -0.3 | 220 | — | 304 | 29.5 / 72.1 / 101.6 |
| AirflowNetwork | 1 × 20 min | 2 | 2.6 | 0.1 | 222 | — | 306 | 29.1 / 72.7 / 101.8 |
| AirflowNetwork | 1 × 60 min | 2 | 2.6 | 1.1 | 390 | — | 504 | 30.7 / 121.0 / 151.8 |
| AirflowNetwork | 1 × 120 min | 1 | 2.4 | 0.4 | 451 | — | 569 | 31.5 / 139.0 / 170.5 |
| AirflowNetwork | 1 × 120 min | 2 | 2.6 | 0.8 | 454 | — | 572 | 30.9 / 139.7 / 170.6 |
| AirflowNetwork | 3 × 20 min | 1 | -4.7 | -4.3 | 452 | — | 637 | 26.1 / 37.3 / 63.4 |
| AirflowNetwork | 3 × 20 min | 2 | -4.5 | -4.5 | 460 | — | 644 | 25.8 / 38.3 / 64.0 |

**Ran** One-at-a-time deployment sensitivities at a one-minute step. The range spans the low and high perturbations of the six truck properties. The preceding table covers time out.

| Airflow | Calls × time out | Net truck gas range, kWh/call | Inputs at the minimum and maximum |
| --- | --- | ---: | --- |
| Simple | 1 × 60 min | 60.3–93.5 | low capacitance / high capacitance |
| Simple | 3 × 20 min | 13.0–16.4 | low ice mass / high ice mass |
| AirflowNetwork | 1 × 60 min | 91.3–151.8 | low capacitance / high capacitance |
| AirflowNetwork | 3 × 20 min | 29.5–47.3 | low capacitance / high ice mass |

### Checks

- **Ran** Simple one-to-two-minute base check. The return low moved by +0.03 °C, the return to 14 °C by +4 min and total incremental gas by +0.05 kWh/call. The one-minute case is the study result. The two-minute case checks sensitivity to how the solver samples the door strokes and truck exchange.
- **Ran** AirflowNetwork one-to-two-minute base check. The return low moved by +0.28 °C, the return to 14 °C by +2 min and total incremental gas by +0.12 kWh/call. The one-minute case is the study result. The two-minute case checks sensitivity to how the solver samples the door strokes and truck exchange.
- **Ran** In the simple three-call deployment, the two-minute step delayed last-return recovery to 14 °C by 77 min and changed total gas by +0.90 kWh/call. Recovery timing for closely spaced simple-airflow calls is more timestep-sensitive than the 60-minute headline.
- **Ran** The matrix produced 136 completed report cases and 8 marked infeasible entries. Its 204 unique native runs, including paired references, logged **0 severe errors**. The warning counts were two in each simple-airflow run and three in each AirflowNetwork run.
- **Ran** Truck storage was checked separately on each uninterrupted parked span against native bay actuator output, and from initialization through the horizon against integrated bay and outdoor energy. Maximum relative closure error was 0.0000371% for a parked span and 0.0000371% for a full ledger. The per-timestep audit also checked outdoor exchange and confirmed zero bay exchange while away. Engine and melt rates and melted mass were checked independently. The closure denominator is the larger magnitude of the compared terms with a 1 J floor for near-zero balances.
- **Ran** Five unit checks passed, including zero bay exchange outside, parked relaxation, energy conservation over an out-and-back step, the EMS integration coefficients and overlapping deployments.
- **Ran** The existing polar-vortex export suite passed all eight tests. The four original AirflowNetwork cases reproduced the pinned JSON byte for byte. The original simple one-call bifold case at 1.2× capacity reproduced all of its native metrics. Each of those five native regression runs had zero severe errors.
- **Ran** The native solver was EnergyPlus 26.1.0-6f2e40d102 on Linux x86_64 with Node 24.22.3 and Python 3.12.14. The synthetic weather SHA-256 is `c735d4465c6dd897b196842b4bba2c8cc31244f4bac7eed02ad8473b2a095f96`. The sizing run and closed ideal-loads preparation also logged zero severe errors.

**Design** The apparatus coefficients and return loads are assumptions for Station 0. The experiment covers the bifold at one heater size and one outdoor weather condition. It omits vehicle-specific geometry, separately measured engine heat and weather-dependent sweep points. The broader repository test suite and Node 22 remain unverified.

## Study setup

**Read** The starting point is `cbeef6f7d72dd718bd287548e10d62f3d5ba2abc`. The pinned study modeled the parked apparatus as a clearance box for the door sweep. Its thermal inputs had no apparatus heat storage. The new parked arm keeps the trucks in place as thermal nodes. [Polar-vortex study](REPORT.md) · [Rear-door regression](STATION0-REAR-DOORS.md)

**Design** Use the curtain-off bifold to match the original roughly 63 kWh simple-airflow comparator. Retain the existing Station 0 geometry and door travel, 90-second open dwell, synthetic −38 °C weather with 25 km/h wind, 15 °C bay setpoint, and the 1.2× sized bay gas coil. The 1.2× bay coil is rated at 35.03 kW. The make-up coil retains its 15 kW nominal capacity. Both trucks use separate temperatures and ledgers. Both leave at the departure stroke's opening and return at the return stroke's opening. First departure is at hour 30. Three-call departures start at hours 30:00, 30:40, and 31:20. The 72-hour native runs supply a pre-call period and 24 hours of results after the last return stroke starts.

**Design** Zone air volume stays at the authored 3,369.6 m³. Two clearance envelopes occupy about 4.2% of that volume, on the order of the 5% study estimate. Truck presence changes the thermal exchange only. The existing airflow models still apply the same opening area and leakage assumptions. The exterior coefficient represents wind and driving as one assumed effective coefficient.

| **Design** · Assumed input per truck | Low | Base | High |
| --- | ---: | ---: | ---: |
| Thermal capacitance, MJ/K | 4 | 6 | 9 |
| Exposed area, m² | 80 | 100 | 120 |
| Indoor coefficient, W/(m²·K) | 4 | 6 | 8 |
| Outdoor coefficient, W/(m²·K) | 15 | 25 | 40 |
| Time out, min | 20 | 60 | 120 |
| Initial engine and brake heat on return, kW | 0 | 10 | 20 |
| Ice arriving at −38 °C, kg | 0 | 50 | 150 |

**Design** Each node starts at 15 °C after EnergyPlus warmup. EMS samples bay mean air at the previous zone-step boundary and outdoor dry-bulb for the current zone step. With the boundary held over the step, integration gives `ΔT = (T_boundary − T_truck) × (1 − exp(−h A Δt/C))`. The timestep-average `−C ΔT/Δt` is sent to a signed `OtherEquipment` actuator while parked. The base time constants are 2.78 hours indoors and 40 minutes outdoors. Radiant fraction is 0% and convective fraction is 100%. Outside, the bay actuator is zero and the outdoor term applies to truck storage. The calculated exchange is held for the zone step while the native zone and HVAC solve advances. [EnergyPlus EMS application guide](https://energyplus.readthedocs.io/en/stable/ems-application-guide/ems-application-guide.html)

**Design** Engine and brake heat is a separate convective gain whose rate decays linearly to zero in 20 minutes. At the base input, this supplies 1.67 kWh per truck per return. Shed ice stays in the bay and is a separate convective load. It melts at the per-return mass divided by 60 minutes while the sampled bay air is at or above freezing. Pending ice carries forward, including into the next call. The sink uses 2.1 kJ/(kg·K) to warm ice from −38 °C to freezing, 334 kJ/kg to melt it, and 4.186 kJ/(kg·K) to warm the water to bay temperature. Both terms are separate from the truck storage ledger.

**Design** Both airflow models use the original opening-area curve. The simple model uses `ZoneVentilation:WindandStackOpenArea`. AirflowNetwork uses the study's detailed opening and front and rear cracks. Each base input set crosses the three truck arms, two airflow models, two call patterns, and three times out at one and two minutes. The 1-minute one-at-a-time sweeps use single/60 min and three/20 min. Parked sweeps cover capacitance, exposed area and indoor coefficient. Deployment sweeps cover every input, with duration already covered by the main matrix. The absent arm has no truck inputs.

**Design** Three/60 min and three/120 min with dispatch are infeasible for these two trucks. Both vehicles are still out at call 2. In the 120-minute schedule, both are also still out at call 3. These entries are marked infeasible at both timesteps. The absent and parked counterfactuals retain the specified door strokes for those schedules.

## Paired gas accounting

**Read** The inherited AirflowNetwork run disables the wing’s simple infiltration. The airflow models also use different closed-door leakage descriptions. [Polar-vortex study](REPORT.md)

**Design** All gas quantities are for the bay and make-up coils, from the first departure opening to 24 hours after the last return opening. Divide the incremental quantity by the number of calls. A closed reference uses the same airflow model, timestep, capacity and truck construction. The no-truck arm uses absent/closed. The parked and deployed arms use parked/closed. Fan electricity is outside this accounting.

| **Design** · Gas term | Calculation with time-matched cases |
| --- | --- |
| Bare door | Absent/open minus absent/closed |
| Parked-state door interaction | Parked/open minus parked/closed minus bare door |
| Door component with trucks | Bare door plus the parked-state door interaction |
| Net truck component | Deployed/open minus parked/open |
| Storage-only component | Deployed/open with both return terms zero, minus parked/open |
| Engine and melt effect | Deployed/open minus storage-only deployed/open |

**Design** The signed net truck component includes the removal of parked mass while the vehicles are out, the return load and the effect of both on door and HVAC response. The storage-only counterfactual measures that same interaction with the two return gains and sinks set to zero. The decomposition assigns changes caused by dispatch to the truck component and changes caused by the stationary trucks to the door component. The thermal ledger reports engine and melt separately. Their gas effect is reported jointly because the thermostat and capacity can couple the terms.

## How to read the case results

**Design** Each event window runs from the opening through the sample at the next event boundary or the end of the horizon. Recovery starts at the time of opening and records the first sample at or above 14 °C following the event minimum. Closed-load recovery records the end of the first 30-minute period after that minimum whose mean combined delivered coil heat is within 1% of the time-matched closed reference. The JSON uses `null` when an event window ends before the target is met. Capacity time counts sampled minutes whose average delivered coil power is at least 99.9% of the nominal rating. The model's shorter HVAC substeps can have extra brief saturation.

**Design** Read `cases[].events` for each departure and return minimum, recovery and heater capacity time. Read `cases[].gas_kwh_per_call` for the complete fuel split, `cases[].trucks` for each truck's transitions and ledger, and `native_runs` for exact diagnostics. `reference_ids` ties every comparison to its native run. Full native inputs, outputs and SQL live under `.maxx/runs/<id>/` on replay. [Complete case results and diagnostics](maxx-out/station0-trucks.json)

## Replay

**Design** From the repository root in Linux, use the study's release and weather setup and the Station 0 command. Set `MAXX_FORCE_RUN=1` to bypass the native result cache.

```sh
python3 scripts/maxx/test_truck_node.py
MAXX_FORCE_RUN=1 npm run maxx:station0-trucks -- --output .maxx/station0-trucks-replay.json
cmp maxx-out/station0-trucks.json .maxx/station0-trucks-replay.json
```
