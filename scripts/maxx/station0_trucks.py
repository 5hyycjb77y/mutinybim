"""Run the Station 0 truck study from the existing compiled vortex model."""
import argparse
from dataclasses import asdict, dataclass, replace
import json
from math import fsum, isclose
import os
from pathlib import Path
import sqlite3

from airflow_network import configure_network
from engine import run_case, series, write_json
from events import AREA, DEPARTURES, schedule
from thermal import BAY, OUT, RUN, base
from truck_node import (ICE_TO_WATER_J_KG, INITIAL_C, MELT_S, RETURN_HEAT_S, TRUCKS,
                        WATER_J_KG_K, TruckInputs, add_trucks, advance, decay_factor, request_output)

BASE = TruckInputs()
RANGES = {
    "capacity_mj_k": (4, 9), "area_m2": (80, 120),
    "inside_w_m2_k": (4, 8), "outside_w_m2_k": (15, 40),
    "engine_kw": (0, 20), "ice_kg": (0, 150),
}
PARKED_INPUTS = {"capacity_mj_k", "area_m2", "inside_w_m2_k"}
DOOR = "bifold"
DURATIONS = (20, 60, 120)
ARMS = ("absent", "parked", "deployed")


@dataclass(frozen=True)
class Case:
    airflow: str
    scenario: str
    out: int
    step: int
    arm: str
    variation: str = "base"

    @property
    def name(self):
        return f"trucks-{self.airflow}-{self.scenario}-{self.out}m-{self.step}m-{self.arm}-{self.variation}"

    @property
    def intervals(self):
        return [(t, t + self.out * 60) for t in DEPARTURES[self.scenario]]

    @property
    def inputs(self):
        inputs = BASE
        if self.variation != "base":
            field, level = self.variation.split("-")
            inputs = replace(BASE, **{field: RANGES[field][int(level == "high")]})
        return replace(inputs, engine_kw=0, ice_kg=0) if self.arm == "storage" else inputs

    @property
    def feasible(self):
        return self.arm not in ("deployed", "storage") or all(
            end <= start2 for (_, end), (start2, _) in zip(self.intervals, self.intervals[1:]))


def trace(case):
    weather = RUN / "weather"
    design_w = json.loads((OUT / "sizing.json").read_text())["bayW"]
    capacities = {"bay": 1.2 * design_w, "mau": 15000}
    document, _ = base(weather, capacities["bay"])
    tph = 60 // case.step
    document["Timestep"]["Timestep 1"]["number_of_timesteps_per_hour"] = tph
    door = schedule(document, DOOR, case.scenario, False,
                    json.loads((OUT / "doors.json").read_text()), .6, return_seconds=case.out * 60)
    front = configure_network(document, DOOR) if case.airflow == "afn" else None
    if case.arm != "absent":
        arrivals = case.intervals if case.arm in ("deployed", "storage") else []
        add_trucks(document, case.inputs, case.step * 60, dict.fromkeys(TRUCKS, arrivals))
    request_output(document, "MAU Coil", "Heating Coil Heating Energy")
    folder, diagnostic = run_case(case.name, document, weather / "vortex.epw")
    with sqlite3.connect(folder / "eplusout.sql") as db:
        minute = list(range(case.step, 72 * 60 + 1, case.step))

        def get(key, variable):
            rows = series(db, key, variable, 3)
            if [t for t, _ in rows] != minute:
                raise ValueError(f"{case.name}: invalid clock for {key} / {variable} ({len(rows)} samples)")
            return [value for _, value in rows]

        result = {
            "minute": minute,
            "air": get(BAY, "Zone Mean Air Temperature"),
            "bay_gas": get("Bay Gas Coil", "Heating Coil NaturalGas Energy"),
            "mau_gas": get("MAU Coil", "Heating Coil NaturalGas Energy"),
            "bay_heat": get("Bay Gas Coil", "Heating Coil Heating Energy"),
            "mau_heat": get("MAU Coil", "Heating Coil Heating Energy"),
        }
        if front:
            opening = get(front, "AFN Surface Venting Window or Door Opening Factor")
        else:
            opening = get("Door event", "Schedule Value")
        measured = sum(opening) * case.step * 60 * AREA
        if abs(measured - door["openAreaSeconds"]) > .15:
            raise ValueError(f"{case.name}: door area-time {measured} instead of {door['openAreaSeconds']}")
        if case.arm != "absent":
            result["outdoor"] = get("Environment", "Site Outdoor Air Drybulb Temperature")
            result["trucks"] = {}
            for truck in TRUCKS:
                truck_data = {term: get(f"{truck} {term}", "Other Equipment Total Heating Rate")
                              for term in ("Bay", "Engine", "Melt")}
                truck_data.update({term: get("EMS", f"{truck} {term}") for term in
                                   ("temperature", "away", "outdoor exchange", "ice remaining", "ice melted")})
                result["trucks"][truck] = truck_data
    return result, dict(area_seconds=measured, **diagnostic), capacities


J_PER_KWH = 3.6e6


def cases(scope):
    for airflow in ("simple", "afn"):
        if scope == "headline":
            for arm in ARMS:
                yield Case(airflow, "single", 60, 1, arm)
            continue
        for scenario in ("single", "three"):
            for step in (1, 2):
                for duration in DURATIONS:
                    for arm in ARMS:
                        yield Case(airflow, scenario, duration, step, arm)
            duration = 60 if scenario == "single" else 20
            for field in RANGES:
                for level in ("low", "high"):
                    variation = f"{field}-{level}"
                    if field in PARKED_INPUTS:
                        yield Case(airflow, scenario, duration, 1, "parked", variation)
                    yield Case(airflow, scenario, duration, 1, "deployed", variation)


def assert_close(actual, expected, label, *, rel=1e-8, absolute=1e-6):
    if not isclose(actual, expected, rel_tol=rel, abs_tol=absolute):
        raise ValueError(f"{label}: {actual} vs {expected}")


def truck_ledgers(case, data, stop):
    """Cross-check native actuator outputs and storage against independent integration."""
    inputs = case.inputs
    dt = case.step * 60
    deployments = dict(case.intervals) if case.arm in ("deployed", "storage") else {}
    returns = set(deployments.values())
    capacity = inputs.capacity
    indoor_decay = decay_factor(inputs, inputs.inside_w_m2_k, dt)
    outdoor_decay = decay_factor(inputs, inputs.outside_w_m2_k, dt)
    ledgers = {}
    for truck, trace in data.get("trucks", {}).items():
        temperature = INITIAL_C
        last_return = -RETURN_HEAT_S
        ice_remaining = 0
        step_melt_limit = inputs.ice_kg * dt / MELT_S
        storage, parked_storage, bay, outside, engine, melt, melted = ([] for _ in range(7))
        away_steps = []
        transitions = []
        departure, arrival = None, None
        previous_air = INITIAL_C
        for i in range(stop):
            now = i * dt
            if now in deployments:
                departure, arrival = now, deployments[now]
                transitions.append({"minute": now // 60, "event": "departure", "truck_c": temperature})
            if now in returns:
                last_return = now
                ice_remaining += inputs.ice_kg
                transitions.append({"minute": now // 60, "event": "return", "truck_c": temperature})
            away = departure is not None and departure <= now < arrival
            label = f"{case.name} {truck} minute {(now + dt) / 60:g}"
            assert_close(trace["away"][i], int(away), label + " away state")
            new_temperature = trace["temperature"][i]
            boundary = data["outdoor"][i] if away else previous_air
            decay = outdoor_decay if away else indoor_decay
            expected_t, expected_bay_w, expected_outside_w = advance(
                temperature, boundary, decay, capacity, dt, away)
            assert_close(new_temperature, expected_t, label + " temperature")
            assert_close(trace["Bay"][i], expected_bay_w, label + " native bay W")
            assert_close(trace["outdoor exchange"][i], expected_outside_w, label + " outdoor W")
            expected_engine_w = inputs.engine_kw * 1000 * max(
                0, 1 - (now + dt / 2 - last_return) / RETURN_HEAT_S)
            melted_kg = min(ice_remaining, step_melt_limit) if previous_air >= 0 else 0
            ice_remaining -= melted_kg
            expected_melt_w = -melted_kg * (ICE_TO_WATER_J_KG + WATER_J_KG_K * previous_air) / dt
            assert_close(trace["Engine"][i], expected_engine_w, label + " native engine W")
            assert_close(trace["Melt"][i], expected_melt_w, label + " native melt W")
            assert_close(trace["ice melted"][i], melted_kg, label + " melted kg")
            assert_close(trace["ice remaining"][i], ice_remaining, label + " remaining ice kg")
            delta = capacity * (new_temperature - temperature)
            storage.append(delta)
            if not away:
                parked_storage.append(delta)
            bay.append(-trace["Bay"][i] * dt)
            outside.append(trace["outdoor exchange"][i] * dt)
            engine.append(trace["Engine"][i] * dt)
            melt.append(-trace["Melt"][i] * dt)
            melted.append(trace["ice melted"][i])
            away_steps.append(away)
            temperature = new_temperature
            previous_air = data["air"][i]

        net_storage = capacity * (temperature - INITIAL_C)
        sum_bay = fsum(bay)
        sum_outside = fsum(outside)
        # Check contiguous parked spans separately so cycling cannot mask an error.
        boundaries = [0] + [i for i in range(1, stop) if away_steps[i] != away_steps[i - 1]] + [stop]
        parked_errors = []
        for first, end in zip(boundaries, boundaries[1:]):
            if away_steps[first]:
                continue
            t0 = INITIAL_C if first == 0 else trace["temperature"][first - 1]
            actual = capacity * (trace["temperature"][end - 1] - t0)
            received = fsum(bay[first:end])
            parked_errors.append(100 * abs(actual - received) / max(abs(actual), abs(received), 1))

        park_error = max(parked_errors, default=0)
        full_error = 100 * abs(net_storage - (sum_bay + sum_outside)) / max(
            abs(net_storage), abs(sum_bay + sum_outside), 1)
        assert_close(fsum(storage), net_storage, f"{case.name} {truck} integrated storage")
        if max(park_error, full_error) > 1:
            raise ValueError(f"{case.name} {truck}: ledger fails 1% ({park_error:g}, {full_error:g})")
        ledgers[truck] = dict(
            transitions=transitions, end_c=temperature, storage_kwh=net_storage / J_PER_KWH,
            bay_to_truck_kwh=sum_bay / J_PER_KWH, outdoor_to_truck_kwh=sum_outside / J_PER_KWH,
            parked_storage_kwh=fsum(parked_storage) / J_PER_KWH,
            engine_to_bay_kwh=fsum(engine) / J_PER_KWH, bay_to_melt_kwh=fsum(melt) / J_PER_KWH,
            melted_kg=fsum(melted), ice_remaining_kg=trace["ice remaining"][stop - 1],
            worst_parked_closure_percent=park_error, full_closure_percent=full_error)
    return ledgers


def gas(data, first, stop):
    return (fsum(data["bay_gas"][first:stop]) + fsum(data["mau_gas"][first:stop])) / J_PER_KWH


def capacity_minutes(data, first, stop, capacities, step):
    return {coil: step * sum(energy >= capacity * step * 60 * .999
                             for energy in data[coil + "_heat"][first:stop])
            for coil, capacity in capacities.items()}


def event_metrics(case, data, closed, last_minute, capacities):
    events = sorted((seconds // 60, call, event)
                    for call, interval in enumerate(case.intervals, 1)
                    for seconds, event in zip(interval, ("departure", "return")))
    combined = [a + b for a, b in zip(data["bay_heat"], data["mau_heat"])]
    control = [a + b for a, b in zip(closed["bay_heat"], closed["mau_heat"])]
    step = case.step
    results = []
    for (start, call, event), end in zip(events, [entry[0] for entry in events[1:]] + [last_minute]):
        first, stop = start // step, end // step
        samples = range(first, stop)
        low = min(samples, key=data["air"].__getitem__)
        recovers = next((i for i in range(low, stop) if data["air"][i] >= 14), None)
        # First 30-minute mean within 1% of the time-matched closed delivered load.
        count = 30 // step
        load = next((i for i in range(low, stop - count + 1)
                     if abs(fsum(combined[i:i + count]) - fsum(control[i:i + count]))
                     <= 0.01 * fsum(control[i:i + count])), None)
        results.append(dict(
            call=call, event=event, minute=start, next_event_or_horizon_minute=end,
            low_c=data["air"][low], low_minute=(low + 1) * step,
            to_14_min=None if recovers is None else (recovers + 1) * step - start,
            to_closed_load_h=None if load is None else ((load + count) * step - start) / 60,
            at_capacity_min=capacity_minutes(data, first, stop, capacities, step)))
    return results


def run_study(scope, output):
    cache = {}
    native_runs = {}
    audits = {}
    rows = []

    def fetch(case):
        if case not in cache:
            if not case.feasible:
                raise ValueError(f"Overlapping truck deployment in {case.name}")
            cache[case] = trace(case)
            native_runs[case.name] = cache[case][1]
            print(case.name, native_runs[case.name], flush=True)
        return cache[case][0], cache[case][2]

    def ledger(case, data, end):
        if (case, end) not in audits:
            audits[case, end] = truck_ledgers(case, data, end)
        return audits[case, end]

    for case in cases(scope):
        record = dict(id=case.name, **asdict(case), inputs=asdict(case.inputs))
        if not case.feasible:
            rows.append(dict(record, label="design", status="infeasible",
                             reason="Both trucks are already out at a later scheduled departure",
                             intervals_seconds=case.intervals))
            continue

        no_trucks = replace(case, arm="absent", variation="base")
        no_trucks_closed = replace(no_trucks, scenario="none", out=60)
        matched_variation = case.variation if case.variation.split("-")[0] in PARKED_INPUTS else "base"
        parked = replace(case, arm="parked", variation=matched_variation)
        parked_closed = replace(parked, scenario="none", out=60)
        data, capacities = fetch(case)
        bare_open, _ = fetch(no_trucks)
        bare_closed, _ = fetch(no_trucks_closed)
        closed = bare_closed
        first, last_return = case.intervals[0][0] // 60, case.intervals[-1][1] // 60
        last_minute = last_return + 24 * 60
        a, b = first // case.step, last_minute // case.step
        n = len(case.intervals)

        bare_door = (gas(bare_open, a, b) - gas(bare_closed, a, b)) / n
        parked_interaction = 0.0
        cold_soak = 0.0
        storage_only = 0.0
        return_terms = 0.0
        storage_ledgers = {}
        if case.arm != "absent":
            parked_open_data, _ = fetch(parked)
            closed, _ = fetch(parked_closed)
            parked_door = (gas(parked_open_data, a, b) - gas(closed, a, b)) / n
            parked_interaction = parked_door - bare_door
            # Audit the counterfactual and closed trucks through the same accounting window.
            ledger(parked, parked_open_data, b)
            ledger(parked_closed, closed, b)
            if case.arm == "deployed":
                storage_variation = case.variation
                if storage_variation.split("-")[0] in {"engine_kw", "ice_kg"}:
                    storage_variation = "base"
                storage = replace(case, arm="storage", variation=storage_variation)
                reference, _ = fetch(storage)
                storage_ledgers = ledger(storage, reference, b)
                cold_soak = (gas(data, a, b) - gas(parked_open_data, a, b)) / n
                storage_only = (gas(reference, a, b) - gas(parked_open_data, a, b)) / n
                return_terms = cold_soak - storage_only

        total = (gas(data, a, b) - gas(closed, a, b)) / n
        door = bare_door + parked_interaction
        assert_close(door + cold_soak, total, case.name + " gas attribution")
        rows.append(dict(
            record, label="ran", status="complete", start_minute=first, horizon_minute=last_minute,
            heater_capacity_w=capacities, at_capacity_min=capacity_minutes(data, a, b, capacities, case.step),
            events=event_metrics(case, data, closed, last_minute, capacities),
            gas_kwh_per_call=dict(total=total, door=door, cold_soak_net=cold_soak,
                                  bare_door=bare_door, parked_state_door_interaction=parked_interaction,
                                  storage_only=storage_only, engine_and_melt_interaction=return_terms),
            reference_ids=dict(absent_open=no_trucks.name, absent_closed=no_trucks_closed.name,
                               parked_open=parked.name if case.arm != "absent" else None,
                               parked_closed=parked_closed.name if case.arm != "absent" else None,
                               storage_only=storage.name if case.arm == "deployed" else None),
            trucks=ledger(case, data, b), storage_only_trucks=storage_ledgers))
    output.parent.mkdir(parents=True, exist_ok=True)
    pending = output.with_suffix(output.suffix + ".tmp")
    all_ledgers = [truck for entries in audits.values() for truck in entries.values()]
    write_json(pending, dict(
        cases=rows, native_runs=native_runs,
        severe_total=sum(run["severe"] for run in native_runs.values()),
        worst_parked_closure_percent=max(truck["worst_parked_closure_percent"] for truck in all_ledgers),
        worst_full_closure_percent=max(truck["full_closure_percent"] for truck in all_ledgers)))
    os.replace(pending, output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scope", choices=("headline", "full"), default="full")
    parser.add_argument("--output", type=Path, default=RUN / "station0-trucks.json")
    args = parser.parse_args()
    run_study(args.scope, args.output)
