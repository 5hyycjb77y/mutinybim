"""Render the field report from the study's verified JSON and model outputs."""
import csv
import json
from pathlib import Path

from thermal import OUT, RUN


def load(path):
    return json.loads(path.read_text())


def table(columns, rows):
    def cells(row):
        return "| " + " | ".join(str(value) for value in row) + " |"

    return "\n".join([cells(columns), cells(["---"] * len(columns)), *(cells(row) for row in rows)])


def display(value, digits=1):
    return f"{value:.{digits}f}".replace("-", "−")


def report():
    building, doors, sizing, calls, network, checks = (
        load(OUT / (name + ".json"))
        for name in ("building", "doors", "sizing", "calls", "airflow-network", "validation")
    )
    model = load(RUN / "station-0.model.json")
    zones = load(RUN / "zones.json")
    names = {zone.upper(): model["elements"][key]["name"] for key, zone in zones.items()}
    def case(door="bifold", scenario="single", factor=1.2, curtain=False):
        return next(row for row in calls if (row["door"], row["scenario"], row["factor"], row["curtain"]) ==
                    (door, scenario, factor, curtain))

    single, sectional, curtain = case(), case("sectional"), case(curtain=True)
    afn = {row["door"]: row for row in network if row["scenario"] == "single"}
    active = [row for row in calls if row["n"]]
    bay_kw = sizing["bayW"] / 1000
    f = display
    lines = [
        "# Station 0 in a polar vortex",
        f"- **Ran · Closed doors** — {bay_kw:.2f} kW bay heating load at −38 °C. Independent heat balance {sizing['handW']/1000:.2f} kW.",
        f"- **Ran · One bifold call** — With {1.2*bay_kw:.1f} kW of bay heat, air fell from {single['preCallC']:.0f} to {f(single['minimumC'])} °C and reached 14 °C {single['recoveryMin']:.0f} min after final closure. Extra gas was {single['incrementalGasKWhPerCall']:.1f} kWh.",
        f"- **Ran · Door choice** — The sectional used {sectional['incrementalGasKWhPerCall']-single['incrementalGasKWhPerCall']:.1f} kWh more and took {sectional['recoveryMin']-single['recoveryMin']:.0f} min longer to recover in that simple-model case.",
        f"- **Ran · Model uncertainty** — The pressure-network version of the same bifold call reached {f(afn['bifold']['minimumC'],2)} °C and used {afn['bifold']['incrementalGasKWhPerCall']:.1f} extra kWh.",
        f"- **Ran · Holding temperature** — {sum(r['holds1K'] for r in active)} of {len(active)} simple-model call cases stayed at or above 14 °C, including the cases with a curtain.",
    ]
    parts = [lines[0], "\n".join(lines[1:])]
    parts += [
        "## What to do with the result",
        f"**Design · Heater.** Use {bay_kw:.1f} kW as the closed-door check for this envelope and this weather. Specify a recovery target separately. At 1.2× capacity, the uncurtained bifold took {case(scenario='night')['recoveryMin']/60:.1f} hours to recover after the last of twelve calls. Compare recovery against the actual dispatch interval before selecting equipment.",
        f"**Design · Door.** Favor shorter travel when dwell and aperture are comparable. **Ran** — Both airflow models ranked the bifold first. One departure and return exposed the bay to {single['openAreaSeconds']:,.0f} m²·s with the bifold and {sectional['openAreaSeconds']:,.0f} m²·s with the sectional.",
        f"**Design · Air curtain.** Test the proposed curtain in crosswind at this opening. **Ran** — Assuming a 50% effective-area reduction moved the single bifold minimum to {f(curtain['minimumC'])} °C and reduced incremental gas to {curtain['incrementalGasKWhPerCall']:.1f} kWh. Curtain fan electricity, heater energy and measured effectiveness are outside the simulation.",
        "## P1 · The station",
        f"**Ran** — The default script produced {building['totals']['watertightCount']}/{building['totals']['spaceCount']} watertight zones, {len(building['openings'])} hosted vehicle doors and {sizing['bayVolumeM3']:,.1f} m³ of bay air. The envelope audit returned empty lists for unclosed, nonconvex and ambiguous spaces, legacy thermal values and opening geometry issues. The script records a public determination for each geometry or settings edit. [Station script](packages/bim-script/examples/station-0.ts) · [Boundary audit and layers](maxx-out/building.json)",
        "**Read** — Station 0 is a synthetic hall sized like Station 9's apparatus bay (a public open-data model of a real fire hall). The default bay has five drive-through lanes at 4.880 m centres, a depth of 17.935 m and a clear height of 7.700 m. The square door frames are 4.267 m on each side. **Design** — The two-storey wing has twelve rooms. Bay count, rear doors and mechanism are parameters.",
        "**Ran** — Assembly U-values in W/(m²·K). The registered wall, roof and ground stacks respectively gave "
        + ", ".join(f"{building['assemblies']['station.'+k]['uValueWPerM2K']:.3f}" for k in ("wall","roof","ground"))
        + ". **Design** — Closed door U = 1.4. Slab centre uses 4 °C soil. The 100 mm edge insulation extends 1.2 m and uses residual ψ = 0.10 W/(m·K). The below-grade insulation uses the catalog insulation conductivity. [Layer thicknesses and material IDs](scripts/maxx/assemblies.json)",
        "## P2 · Door motion and clearance",
        "**Ran** — Each schema-3 part supplied Closed, Half and Open positions and 61 solved travel states. Each alternative model placed the mechanism at every hosted door. The columns below show elapsed opening time, free area and free height. [All states as CSV](maxx-out/door-travel.csv) · [Native coordination findings](maxx-out/doors.json)",
    ]
    parts.append(table(("Travel", "Bifold · s / m² / m", "Sectional · s / m² / m"), [
        (f"{i*25}%", *(" / ".join((f"{r['seconds']:g}", f"{r['areaM2']:.2f}", f"{r['freeHeightM']:.2f}"))
                       for r in (doors[k]["rows"][i*15] for k in ("bifold", "sectional"))))
        for i in range(5)]))
    parts += [
        f"**Ran** — The swept bounds leave at least {doors['bifold']['clearanceLowerBoundMm']/1000:.3f} m for the bifold and {doors['sectional']['clearanceLowerBoundMm']/1000:.3f} m for the sectional against the parked 2.60 × 8.20 × 3.35 m box, 2.10 m inside the first jamb. The check subtracts between-sample travel from the sampled gaps. **Design** — The bifold uses two equal-link hinge pairs on fixed head tracks. Six hinged panels approximate the sectional track. Native coordination left possible bifold leaf-to-leaf contact and intervals of sectional travel uncertified. The clearance bound covers the specified parked box only.",
        "## P3 · Closed-door sizing",
        f"**Ran** — Native EnergyPlus 26.1 completed the winter design day with {sizing['diagnostic']['severe']} severe errors and {sizing['diagnostic']['warnings']} warnings. Thirteen were zero winter cooling loads, one concerned the soil temperature and one unused constructions. The closed 72-hour weather run had {sizing['weatherDiagnostic']['severe']} severe and {sizing['weatherDiagnostic']['warnings']} warnings. Its {sizing['closedWeather']['samples']:,} ideal-loads minute records held {sizing['closedWeather']['minC']:.1f} °C. [Sizing results](maxx-out/sizing.json) · [Closed trace](maxx-out/closed-72h.csv)",
        "**Design** — Synthetic three-day weather uses −38 °C, NW wind at 25 km/h and zero solar. Bay and support setpoints are 15 and 20 °C. Assumed background leakage is 0.15 and 0.20 air changes per hour. Standby occupancy, plug loads and lighting are zero. Balanced gas make-up supplies 0.15 m³/s at 12 °C. Both fuel coils use 85% efficiency. Support spaces use ideal heat.",
        "**Ran** — Zone winter peaks, in kW. Both columns use the same design day.",
    ]
    peaks = [(names[key], f"{value/1000:.2f}") for key,value in sizing["peaksW"].items()]
    parts.append(table(("Lower / bay", "kW", "Upper", "kW"), [
        (*peaks[i], *(peaks[i+7] if i+7 < len(peaks) else ("", ""))) for i in range(7)]))
    terms = sizing["handTermsW"]
    parts += [
        f"**Ran · Bay heat balance.** Wall {terms['wall']/1000:.2f} + roof {terms['roof']/1000:.2f} + closed doors {terms['closedDoors']/1000:.2f} + slab {terms['slab']/1000:.2f} + edge {terms['insulatedEdge']/1000:.2f} + leakage {terms['leakage']/1000:.2f} + tempered make-up {terms['temperedMakeup']/1000:.2f} − heat from wing {abs(terms['fromWing'])/1000:.2f} = **{sizing['handW']/1000:.2f} kW**, {sizing['handDifferencePercent']:.1f}% above EnergyPlus. Terms use UAΔT, ψLΔT or ṁcₚΔT. Rounded terms may differ from the total.",
        f"**Ran · Export.** The station adapter divided {sizing['geometry']['originalFaces']} source faces into {sizing['geometry']['tiledFaces']} patches while preserving the area of every source face, obtained {sizing['geometry']['reciprocalPairs']} reciprocal pairs and checked containment of {sizing['geometry']['containedOpenings']} openings. The original Office fixture stopped at a nonexistent air loop. All eight export regression tests failed on pinned integration d61f48b and passed with the fixes. [Failure-by-failure record](MUTINY-LOG.md) · [Repro tests](packages/bim-pack-thermal/__tests__/polar-vortex-export.test.ts)",
        "## P4 · Calls and recovery",
        "**Design** — Each departure and return cycles one front door and holds it fully open for 90 seconds, plus travel in each direction. The return starts 20 min after departure. Repeated departures start 40 min apart. Twelve calls span 7 h 20 min between first and last departures. Each case starts its calls after 30 hours of standby. Only the active front door moves. The simple model uses a fixed wind-effectiveness coefficient of 0.30. The pressure network calculates exterior pressures from wind direction and building exposure.",
        f"**Ran** — For {1.2*bay_kw:.2f} kW (1.2×), the table gives minimum bay °C, minutes from final closure to first reaching 14 °C, and incremental gas kWh per call. Each 72-hour result subtracts a capacity-matched closed-door run and divides by the number of calls. Fuel includes the bay heater and make-up coil. Fan electricity is excluded.",
    ]
    scenarios = (("single","1 call"),("three","3 calls"),("night","12 calls"))
    def triplet(row):
        return f"{f(row['minimumC'])} / {row['recoveryMin']:.0f} / {row['incrementalGasKWhPerCall']:.1f}"
    parts.append(table(("Calls / curtain", "Bifold · °C / min / kWh", "Sectional · °C / min / kWh"), [
        (label+(" / 50%" if c else " / off"), *(triplet(case(k,s,curtain=c)) for k in ("bifold","sectional")))
        for s,label in scenarios for c in (False,True)]))
    parts += [
        "**Ran** — Heater capacity and recovery across all twelve door, call and curtain combinations per capacity.",
        table(("Capacity", "Closed minimum °C", "Held 14 °C during calls", "Recovered by 72 h"), [
            (f"{factor:g}× · {bay_kw*factor:.2f} kW", f(case(scenario="none", factor=factor)["minimumC"]),
             f"{sum(r['holds1K'] for r in active if r['factor']==factor)}/12",
             f"{sum(r['recoveryMin'] is not None for r in active if r['factor']==factor)}/12")
            for factor in (.8,1,1.2)]),
        "**Ran** — The 0.8× heater was already at capacity with the door shut, so each incremental fuel result was zero despite a temperature drop. The 1.0× heater also approached continuous operation. Its small 72-hour fuel difference and the lower per-call fuel on busy nights reflect saturation and a finite accounting window. Stored heat and recovery can carry past that window.",
        "![Ran · Minute-by-minute air temperature during one call](maxx-out/single-call.png)",
        "![Ran · Incremental fuel by mechanism, call count and curtain](maxx-out/gas-per-call.png)",
        f"**Ran** — All {len(active)} cases and {len(calls)-len(active)} no-call references completed with two warnings and zero severe errors each. Each has 4,320 minute samples. [All scenario metrics](maxx-out/scenarios.csv) · [All traces, gzip CSV](maxx-out/scenario-traces.csv.gz)",
        f"**Ran · AirflowNetwork.** At 1.2×, single call and curtain off, the bifold reached {f(afn['bifold']['minimumC'],2)} °C and used {afn['bifold']['incrementalGasKWhPerCall']:.1f} extra kWh. The sectional reached {f(afn['sectional']['minimumC'],2)} °C and used {afn['sectional']['incrementalGasKWhPerCall']:.1f} extra kWh. Each EMS actuator reproduced the simple model’s area-time integral. Four network runs, including matching closed references, each returned three warnings and zero severe errors. EnergyPlus disabled simple infiltration in the wing. The network used assumed front and rear leakage cracks in the bay. [Pressure-network results](maxx-out/airflow-network.json)",
        "## P5 · What the checks establish",
        f"**Ran** — For one uncovered bifold call at 1.2×, the zone step changed both the recorded minimum and the recovery. The solver's own reported schedule integrated to {checks['convergence'][0]['solverAreaSeconds']:,.2f} m²·s at each grid.",
        table(("Zone step", "Minimum °C", "Recovery min", "Gas kWh/call"), [
            (f"{60/r['tph']:g} min", f(r["minimumC"]), f"{r['recoveryMin']:.0f}", f"{r['incrementalGasKWhPerCall']:.1f}") for r in checks["convergence"]]),
    ]
    a = checks["airflow"]
    parts += [
        f"**Ran · First opening minute.** Integrating the solved bifold travel gives A = {a['areaM2']:.3f} m². The previous bay air was {a['previousBayC']:.2f} °C and local outdoor air {f(a['outdoorC'],3)} °C. The solver's local wind was {a['localWindMS']:.3f} m/s. For Cw = {a['cw']:.2f}, wind flow = {a['cw']:.2f} × {a['areaM2']:.3f} × {a['localWindMS']:.3f} = {a['windM3s']:.2f} m³/s. For Cd = {a['cd']:.2f}, stack flow = {a['cd']:.2f} × {a['areaM2']:.3f} × √(2 × 9.81 × {a['headM']:.4f} × {a['previousBayC']-a['outdoorC']:.3f} / {a['previousBayC']+273.15:.2f}) = {a['stackM3s']:.2f} m³/s.",
        f"**Ran** — Combining flows in quadrature gives {a['combinedM3s']:.2f} m³/s. At 95 kPa dry-air density is {a['rhoKgM3']:.4f} kg/m³, giving {a['predictedKgS']:.3f} kg/s against EnergyPlus {a['observedKgS']:.3f} kg/s ({f(a['differencePercent'],4)}%). This checks schedule, units and implementation against the simple orifice equation. **Read** — EnergyPlus documents the wind/stack combination and its zone-air mixing convention. [EnergyPlus Engineering Reference](https://bigladdersoftware.com/epx/docs/26-1/engineering-reference/infiltration-ventilation.html#ventilation-by-wind-and-stack-with-open-area) · [Independent calculation](scripts/maxx/validation.py)",
        "**Ran** — One factor varied at a time. Ranked by span of the minimum air temperature, at fixed heater nameplate and with a matched closed reference for each input.",
        table(("Input span", "Minimum span K", "Recovery span min", "Gas span kWh"), [
            ({"wind":"Wind 10–40 km/h","cd":"Discharge 0.50–0.65","wallUFactor":"Wall U −25% to +25%"}[r["input"]],
             f"{r['minTemperatureSpanK']:.2f}", f"{r['recoverySpanMin']:.0f}", f"{r['gasSpanKWh']:.2f}")
            for r in checks["ranking"]]),
        "**Design · Confidence.** Use the closed-door load, checked by a separate heat balance, as a sizing reference under the stated assumptions. Use the door ordering and wind sensitivity to prioritize measurements. The extrema and recovery times move with the zone timestep and the airflow formulation. A single well-mixed temperature cannot establish floor-level conditions, temperatures at equipment, or freeze damage. Door timing, curtain performance, leakage, hourly weather and operating loads await field measurements. [All sensitivity pairs](maxx-out/checks.json) · [Validation results](maxx-out/validation.json)",
        "## Three engine requests",
        "1. **Ran · Conserve shared-face areas.** A double-height bay exposed a full-height / half-height pairing. Split and transfer subfaces in the analytical engine. Repro `does not pair the entire tall wall to half its area`.\n2. **Ran · Validate exported openings.** Report an oversized door with its parent ID and canonicalize vertices for valid flush doors. Repros `reports and omits a door that extends beyond the host` and `starts a flush door at the declared upper-left corner`.\n3. **Ran · Size only equipment that exists.** The raw Office smoke stopped at AIRLOOP_DEFAULT. Repro `emits only sizing systems with a real air loop`. [All eight executable repros](packages/bim-pack-thermal/__tests__/polar-vortex-export.test.ts)",
        "## Five ideas to take forward",
        "1. **Design · Conserve analytical face patches.** Share one decomposition between adjacent zones. Verify paired areas and reassign openings before export.\n2. **Design · Make the solved opening an analysis input.** Return free area and height with every rigid-body sweep state so operational events can drive a solver directly.\n3. **Design · Compare airflow formulations from one event.** Display the divergence and identify which site measurements would reduce it.\n4. **Design · Trace every thermal face to its assembly.** Expose source element, material layers, boundary condition and any fallback in one audit entry.\n5. **Design · Preserve motion in the #357 export.** One glTF node per rigid body, the pivot at its node origin, with the travel sweep written as a glTF animation. [Evidence and first steps](MUTINY-IDEAS.md)",
        "## Reproduction evidence and limits",
        "**Ran** — All three source histories merged. The full station, both native sweeps and the EnergyPlus binary ran. Station-specific rectangular retiling, a 1 mm thermal sill and an independent bound on parked-apparatus clearance supplied the workarounds. **Design** — The sectional guide is approximate, assumed leakage and curtain effectiveness are uncalibrated, and the pressure network covers the single-call comparison only. The study uses synthetic weather and operating conditions. [Integration and smoke evidence](SETUP.md) · [Workarounds and native findings](MUTINY-LOG.md)",
    ]
    with (OUT / "hinge-wind.csv").open() as stream:
        wind_rows = list(csv.DictReader(stream))
    def wind_row(travel, side):
        return next(row for row in wind_rows if float(row["travel"]) == travel and row["jamb"] == side)

    left, right = (wind_row(.5, side) for side in ("left", "right"))
    parts += [
        "## Stretch · Wind on the bifold hinges",
        f"**Ran** — Half-open at 45°, the left jamb leaf saw {float(left['netPressurePa']):.1f} Pa and {float(left['normalForceN']):.0f} N normal force. Its wind moment was {abs(float(left['openingMomentNm'])):.0f} N·m toward closed. The right jamb leaf saw {float(right['netPressurePa']):.1f} Pa, {float(right['normalForceN']):.0f} N and {abs(float(right['openingMomentNm'])):.1f} N·m toward closed. The two orientations present different areas to the same wind.",
        "**Design** — Uniform 25 km/h reference wind from 315°, 95 kPa and −38 °C, applied directly to each isolated leaf. The simulated front faces 165° true. For each solved yaw, signed normal pressure is ½ρV² × 1.2 × cos(θ)|cos(θ)|, where θ is the angle between air velocity and the outward leaf normal. Force is pressure times the 1.06675 × 4.267 m area. Moment about the vertical jamb is that force times half the leaf width. Positive moment opens the leaf. Holding torque has the opposite sign. The coefficient is assumed. Shelter, gusts, adjacent leaves, linkage load transfer, inertia and individual hardware reactions require separate analysis. [Dynamic-pressure definition](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/dynamic-pressure/) · [All solved-angle loads](maxx-out/hinge-wind.csv)",
        table(("Travel", "Left · N·m", "Right · N·m"), [
            (f"{travel:.0%}", *(f(float(wind_row(travel, side)["openingMomentNm"])) for side in ("left","right")))
            for travel in (0,.25,.5,.75,1)]),
        "## Rebuild the study",
        "**Read** — From a Linux checkout with the repository’s Node version, Python 3.10+ and setup internet access, run `npm run maxx:polar-vortex`. It rebuilds the station and regenerates the cases, checks, charts, hinge table and this report. Verified EnergyPlus cases are cached by input digest. Append `-- --fresh` to run the binary again for every case. A Python environment with Matplotlib is used when available. Otherwise the command installs it in a local virtual environment. [Study runner](scripts/maxx/run.sh) · [Pinned downloads](SETUP.md)",
    ]
    Path("REPORT.md").write_text("\n\n".join(parts) + "\n")


if __name__ == "__main__":
    report()
