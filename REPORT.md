# Station 0 in a polar vortex

- **Ran · Closed doors** — 29.19 kW bay heating load at −38 °C. Independent heat balance 29.65 kW.
- **Ran · One bifold call** — With 35.0 kW of bay heat, air fell from 15 to −21.0 °C and reached 14 °C 123 min after final closure. Extra gas was 62.6 kWh.
- **Ran · Door choice** — The sectional used 6.4 kWh more and took 11 min longer to recover in that simple-model case.
- **Ran · Model uncertainty** — The pressure-network version of the same bifold call reached −0.02 °C and used 28.9 extra kWh.
- **Ran · Holding temperature** — 0 of 36 simple-model call cases stayed at or above 14 °C, including the cases with a curtain.

## What to do with the result

**Design · Heater.** Use 29.2 kW as the closed-door check for this envelope and this weather. Specify a recovery target separately. At 1.2× capacity, the uncurtained bifold took 26.2 hours to recover after the last of twelve calls. Compare recovery against the actual dispatch interval before selecting equipment.

**Design · Door.** Favor shorter travel when dwell and aperture are comparable. **Ran** — Both airflow models ranked the bifold first. One departure and return exposed the bay to 3,472 m²·s with the bifold and 4,337 m²·s with the sectional.

**Design · Air curtain.** Test the proposed curtain in crosswind at this opening. **Ran** — Assuming a 50% effective-area reduction moved the single bifold minimum to −10.1 °C and reduced incremental gas to 42.4 kWh. Curtain fan electricity, heater energy and measured effectiveness are outside the simulation.

## P1 · The station

**Ran** — The default script produced 13/13 watertight zones, 10 hosted vehicle doors and 3,369.6 m³ of bay air. The envelope audit returned empty lists for unclosed, nonconvex and ambiguous spaces, legacy thermal values and opening geometry issues. The script records a public determination for each geometry or settings edit. [Station script](packages/bim-script/examples/station-0.ts) · [Boundary audit and layers](maxx-out/building.json)

**Read** — Station 0 is a synthetic hall sized like Station 9's apparatus bay (a public open-data model of a real fire hall). The default bay has five drive-through lanes at 4.880 m centres, a depth of 17.935 m and a clear height of 7.700 m. The square door frames are 4.267 m on each side. **Design** — The two-storey wing has twelve rooms. Bay count, rear doors and mechanism are parameters.

**Ran** — Assembly U-values in W/(m²·K). The registered wall, roof and ground stacks respectively gave 0.161, 0.116, 0.282. **Design** — Closed door U = 1.4. Slab centre uses 4 °C soil. The 100 mm edge insulation extends 1.2 m and uses residual ψ = 0.10 W/(m·K). The below-grade insulation uses the catalog insulation conductivity. [Layer thicknesses and material IDs](scripts/maxx/assemblies.json)

## P2 · Door motion and clearance

**Ran** — Each schema-3 part supplied Closed, Half and Open positions and 61 solved travel states. Each alternative model placed the mechanism at every hosted door. The columns below show elapsed opening time, free area and free height. [All states as CSV](maxx-out/door-travel.csv) · [Native coordination findings](maxx-out/doors.json)

| Travel | Bifold · s / m² / m | Sectional · s / m² / m |
| --- | --- | --- |
| 0% | 0 / 0.00 / 0.00 | 0 / 0.00 / 0.00 |
| 25% | 2.5 / 1.26 / 4.27 | 7.5 / 4.55 / 1.07 |
| 50% | 5 / 5.09 / 4.27 | 15 / 9.10 / 2.13 |
| 75% | 7.5 / 10.92 / 4.27 | 22.5 / 13.66 / 3.20 |
| 100% | 10 / 17.87 / 4.27 | 30 / 18.04 / 4.23 |

**Ran** — The swept bounds leave at least 1.026 m for the bifold and 0.782 m for the sectional against the parked 2.60 × 8.20 × 3.35 m box, 2.10 m inside the first jamb. The check subtracts between-sample travel from the sampled gaps. **Design** — The bifold uses two equal-link hinge pairs on fixed head tracks. Six hinged panels approximate the sectional track. Native coordination left possible bifold leaf-to-leaf contact and intervals of sectional travel uncertified. The clearance bound covers the specified parked box only.

## P3 · Closed-door sizing

**Ran** — Native EnergyPlus 26.1 completed the winter design day with 0 severe errors and 15 warnings. Thirteen were zero winter cooling loads, one concerned the soil temperature and one unused constructions. The closed 72-hour weather run had 0 severe and 2 warnings. Its 4,320 ideal-loads minute records held 15.0 °C. [Sizing results](maxx-out/sizing.json) · [Closed trace](maxx-out/closed-72h.csv)

**Design** — Synthetic three-day weather uses −38 °C, NW wind at 25 km/h and zero solar. Bay and support setpoints are 15 and 20 °C. Assumed background leakage is 0.15 and 0.20 air changes per hour. Standby occupancy, plug loads and lighting are zero. Balanced gas make-up supplies 0.15 m³/s at 12 °C. Both fuel coils use 85% efficiency. Support spaces use ideal heat.

**Ran** — Zone winter peaks, in kW. Both columns use the same design day.

| Lower / bay | kW | Upper | kW |
| --- | --- | --- | --- |
| Apparatus bay | 29.19 | Kitchen | 0.85 |
| Office | 0.84 | Day room | 1.01 |
| Gear storage | 1.03 | Bunk A | 0.71 |
| Decon | 0.66 | Bunk B | 0.86 |
| Mechanical | 0.85 | Bunk C | 0.85 |
| Workshop | 0.84 | Washroom | 1.00 |
| Laundry | 1.03 |  |  |

**Ran · Bay heat balance.** Wall 2.83 + roof 2.69 + closed doors 13.51 + slab 1.36 + edge 0.35 + leakage 8.60 + tempered make-up 0.52 − heat from wing 0.21 = **29.65 kW**, 1.6% above EnergyPlus. Terms use UAΔT, ψLΔT or ṁcₚΔT. Rounded terms may differ from the total.

**Ran · Export.** The station adapter divided 88 source faces into 91 patches while preserving the area of every source face, obtained 26 reciprocal pairs and checked containment of 10 openings. The original Office fixture stopped at a nonexistent air loop. All eight export regression tests failed on pinned integration d61f48b and passed with the fixes. [Failure-by-failure record](MUTINY-LOG.md) · [Repro tests](packages/bim-pack-thermal/__tests__/polar-vortex-export.test.ts)

## P4 · Calls and recovery

**Design** — Each departure and return cycles one front door and holds it fully open for 90 seconds, plus travel in each direction. The return starts 20 min after departure. Repeated departures start 40 min apart. Twelve calls span 7 h 20 min between first and last departures. Each case starts its calls after 30 hours of standby. Only the active front door moves. The simple model uses a fixed wind-effectiveness coefficient of 0.30. The pressure network calculates exterior pressures from wind direction and building exposure.

**Ran** — For 35.03 kW (1.2×), the table gives minimum bay °C, minutes from final closure to first reaching 14 °C, and incremental gas kWh per call. Each 72-hour result subtracts a capacity-matched closed-door run and divides by the number of calls. Fuel includes the bay heater and make-up coil. Fan electricity is excluded.

| Calls / curtain | Bifold · °C / min / kWh | Sectional · °C / min / kWh |
| --- | --- | --- |
| 1 call / off | −21.0 / 123 / 62.6 | −23.4 / 134 / 69.0 |
| 1 call / 50% | −10.1 / 84 / 42.4 | −13.0 / 96 / 48.6 |
| 3 calls / off | −22.5 / 236 / 48.0 | −24.8 / 264 / 52.1 |
| 3 calls / 50% | −12.3 / 158 / 34.3 | −15.1 / 180 / 38.5 |
| 12 calls / off | −24.5 / 1574 / 25.2 | −26.7 / 1766 / 25.2 |
| 12 calls / 50% | −14.7 / 834 / 22.8 | −17.6 / 1082 / 24.0 |

**Ran** — Heater capacity and recovery across all twelve door, call and curtain combinations per capacity.

| Capacity | Closed minimum °C | Held 14 °C during calls | Recovered by 72 h |
| --- | --- | --- | --- |
| 0.8× · 23.35 kW | 8.6 | 0/12 | 0/12 |
| 1× · 29.19 kW | 15.0 | 0/12 | 6/12 |
| 1.2× · 35.03 kW | 15.0 | 0/12 | 12/12 |

**Ran** — The 0.8× heater was already at capacity with the door shut, so each incremental fuel result was zero despite a temperature drop. The 1.0× heater also approached continuous operation. Its small 72-hour fuel difference and the lower per-call fuel on busy nights reflect saturation and a finite accounting window. Stored heat and recovery can carry past that window.

![Ran · Minute-by-minute air temperature during one call](maxx-out/single-call.png)

![Ran · Incremental fuel by mechanism, call count and curtain](maxx-out/gas-per-call.png)

**Ran** — All 36 cases and 3 no-call references completed with two warnings and zero severe errors each. Each has 4,320 minute samples. [All scenario metrics](maxx-out/scenarios.csv) · [All traces, gzip CSV](maxx-out/scenario-traces.csv.gz)

**Ran · AirflowNetwork.** At 1.2×, single call and curtain off, the bifold reached −0.02 °C and used 28.9 extra kWh. The sectional reached −2.69 °C and used 33.8 extra kWh. Each EMS actuator reproduced the simple model’s area-time integral. Four network runs, including matching closed references, each returned three warnings and zero severe errors. EnergyPlus disabled simple infiltration in the wing. The network used assumed front and rear leakage cracks in the bay. [Pressure-network results](maxx-out/airflow-network.json)

## P5 · What the checks establish

**Ran** — For one uncovered bifold call at 1.2×, the zone step changed both the recorded minimum and the recovery. The solver's own reported schedule integrated to 3,471.85 m²·s at each grid.

| Zone step | Minimum °C | Recovery min | Gas kWh/call |
| --- | --- | --- | --- |
| 1 min | −21.0 | 123 | 62.6 |
| 3 min | −16.9 | 143 | 70.0 |
| 10 min | −10.2 | 158 | 67.2 |

**Ran · First opening minute.** Integrating the solved bifold travel gives A = 15.955 m². The previous bay air was 15.00 °C and local outdoor air −38.015 °C. The solver's local wind was 4.035 m/s. For Cw = 0.30, wind flow = 0.30 × 15.955 × 4.035 = 19.31 m³/s. For Cd = 0.60, stack flow = 0.60 × 15.955 × √(2 × 9.81 × 2.1335 × 53.015 / 288.15) = 26.57 m³/s.

**Ran** — Combining flows in quadrature gives 32.84 m³/s. At 95 kPa dry-air density is 1.4075 kg/m³, giving 46.228 kg/s against EnergyPlus 46.230 kg/s (−0.0037%). This checks schedule, units and implementation against the simple orifice equation. **Read** — EnergyPlus documents the wind/stack combination and its zone-air mixing convention. [EnergyPlus Engineering Reference](https://bigladdersoftware.com/epx/docs/26-1/engineering-reference/infiltration-ventilation.html#ventilation-by-wind-and-stack-with-open-area) · [Independent calculation](scripts/maxx/validation.py)

**Ran** — One factor varied at a time. Ranked by span of the minimum air temperature, at fixed heater nameplate and with a matched closed reference for each input.

| Input span | Minimum span K | Recovery span min | Gas span kWh |
| --- | --- | --- | --- |
| Wind 10–40 km/h | 7.35 | 35 | 12.12 |
| Discharge 0.50–0.65 | 2.27 | 8 | 4.57 |
| Wall U −25% to +25% | 0.08 | 16 | 1.58 |

**Design · Confidence.** Use the closed-door load, checked by a separate heat balance, as a sizing reference under the stated assumptions. Use the door ordering and wind sensitivity to prioritize measurements. The extrema and recovery times move with the zone timestep and the airflow formulation. A single well-mixed temperature cannot establish floor-level conditions, temperatures at equipment, or freeze damage. Door timing, curtain performance, leakage, hourly weather and operating loads await field measurements. [All sensitivity pairs](maxx-out/checks.json) · [Validation results](maxx-out/validation.json)

## Three engine requests

1. **Ran · Conserve shared-face areas.** A double-height bay exposed a full-height / half-height pairing. Split and transfer subfaces in the analytical engine. Repro `does not pair the entire tall wall to half its area`.
2. **Ran · Validate exported openings.** Report an oversized door with its parent ID and canonicalize vertices for valid flush doors. Repros `reports and omits a door that extends beyond the host` and `starts a flush door at the declared upper-left corner`.
3. **Ran · Size only equipment that exists.** The raw Office smoke stopped at AIRLOOP_DEFAULT. Repro `emits only sizing systems with a real air loop`. [All eight executable repros](packages/bim-pack-thermal/__tests__/polar-vortex-export.test.ts)

## Five ideas to take forward

1. **Design · Conserve analytical face patches.** Share one decomposition between adjacent zones. Verify paired areas and reassign openings before export.
2. **Design · Make the solved opening an analysis input.** Return free area and height with every rigid-body sweep state so operational events can drive a solver directly.
3. **Design · Compare airflow formulations from one event.** Display the divergence and identify which site measurements would reduce it.
4. **Design · Trace every thermal face to its assembly.** Expose source element, material layers, boundary condition and any fallback in one audit entry.
5. **Design · Preserve motion in the #357 export.** One glTF node per rigid body, the pivot at its node origin, with the travel sweep written as a glTF animation. [Evidence and first steps](MUTINY-IDEAS.md)

## Reproduction evidence and limits

**Ran** — All three source histories merged. The full station, both native sweeps and the EnergyPlus binary ran. Station-specific rectangular retiling, a 1 mm thermal sill and an independent bound on parked-apparatus clearance supplied the workarounds. **Design** — The sectional guide is approximate, assumed leakage and curtain effectiveness are uncalibrated, and the pressure network covers the single-call comparison only. The study uses synthetic weather and operating conditions. [Integration and smoke evidence](SETUP.md) · [Workarounds and native findings](MUTINY-LOG.md)

## Stretch · Wind on the bifold hinges

**Ran** — Half-open at 45°, the left jamb leaf saw 38.0 Pa and 173 N normal force. Its wind moment was 92 N·m toward closed. The right jamb leaf saw 2.7 Pa, 12 N and 6.6 N·m toward closed. The two orientations present different areas to the same wind.

**Design** — Uniform 25 km/h reference wind from 315°, 95 kPa and −38 °C, applied directly to each isolated leaf. The simulated front faces 165° true. For each solved yaw, signed normal pressure is ½ρV² × 1.2 × cos(θ)|cos(θ)|, where θ is the angle between air velocity and the outward leaf normal. Force is pressure times the 1.06675 × 4.267 m area. Moment about the vertical jamb is that force times half the leaf width. Positive moment opens the leaf. Holding torque has the opposite sign. The coefficient is assumed. Shelter, gusts, adjacent leaves, linkage load transfer, inertia and individual hardware reactions require separate analysis. [Dynamic-pressure definition](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/dynamic-pressure/) · [All solved-angle loads](maxx-out/hinge-wind.csv)

| Travel | Left · N·m | Right · N·m |
| --- | --- | --- |
| 0% | −74.2 | −74.2 |
| 25% | −97.2 | −36.6 |
| 50% | −92.2 | −6.6 |
| 75% | −62.2 | 1.7 |
| 100% | −24.7 | 24.7 |

## Rebuild the study

**Read** — From a Linux checkout with the repository’s Node version, Python 3.10+ and setup internet access, run `npm run maxx:polar-vortex`. It rebuilds the station and regenerates the cases, checks, charts, hinge table and this report. Verified EnergyPlus cases are cached by input digest. Append `-- --fresh` to run the binary again for every case. A Python environment with Matplotlib is used when available. Otherwise the command installs it in a local virtual environment. [Study runner](scripts/maxx/run.sh) · [Pinned downloads](SETUP.md)
