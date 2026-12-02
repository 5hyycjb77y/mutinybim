#!/usr/bin/env python3
"""Run Station 0 variant probes from an unchanged, built checkout."""
import argparse
from concurrent.futures import ProcessPoolExecutor, as_completed
import json
import os
from pathlib import Path
import subprocess
import sys


def read_json(path):
    return json.loads(path.read_text())


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def run(command, log):
    subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, check=True)


def variant(root, scratch, spec, base_watts):
    bays, rear, rotation, thin = spec
    name = f"{bays}-{'rear' if rear else 'no-rear'}-rot{rotation}{'-thin' if thin else ''}"
    case = scratch / name
    case.mkdir()
    os.chdir(case)
    run_dir = case / ".maxx"
    run_dir.mkdir()
    out = case / "maxx-out"
    out.mkdir()
    scripts = root / "scripts/maxx"
    (case / "scripts").symlink_to(root / "scripts", target_is_directory=True)
    for path in ("weather", "energyplus"):
        (run_dir / path).symlink_to(root / ".maxx" / path, target_is_directory=True)

    if str(scripts) not in sys.path:
        sys.path.insert(0, str(scripts))
    import airflow_network
    import simulate
    from sizing import sizing

    source = (root / "packages/bim-script/examples/station-0.ts").read_text()
    changes = {"max: 20, default: 5": f"max: 20, default: {bays}",
               "Provide rear doors\", default: true": f"Provide rear doors\", default: {str(rear).lower()}",
               "angleDeg: 15": f"angleDeg: {15 + rotation}"}
    for old, new in changes.items():
        if source.count(old) != 1:
            raise ValueError(old)
        source = source.replace(old, new)
    variant_source = case / "station-0.ts"
    variant_source.write_text(source)
    baseline_file = out / "sizing.json"
    result = dict(bays=bays, rear=rear, rotation=rotation, thin=thin)

    with (case / "build.log").open("w") as log:
        run(["node", str(root / "packages/bim-mcp/bin/mutinybim-example.mjs"),
             str(variant_source), "--out", str(run_dir)], log)
        for step in ("inspect", "doors", "compile"):
            run(["node", "--import", str(root / "node_modules/tsx/dist/loader.mjs"), str(scripts / f"{step}.ts")], log)

    model_path = run_dir / "station.epJSON"
    doc = read_json(model_path)
    if thin:
        wall = doc["Construction"]["Const_LayerSet_station.wall"]
        layer = next(key for key, value in wall.items() if "insulation" in value)
        material = doc["Material"][wall[layer]]
        before = material["thickness"]
        wall[layer] = "X2 thinner exterior wall insulation"
        doc["Material"]["X2 thinner exterior wall insulation"] = {**material, "thickness": before * .8}
        result.update(originalInsulationM=before, variantInsulationM=before * .8)
        write_json(model_path, doc)

    metrics = sizing()
    result.update(bayW=metrics["bayW"], volumeM3=metrics["bayVolumeM3"],
                  design=metrics["diagnostic"], closedIdeal=metrics["weatherDiagnostic"],
                  geometry=metrics["geometry"], northAxis=next(iter(doc["Building"].values()))["north_axis"])
    result["heaterW"] = 1.2 * (base_watts if thin else metrics["bayW"])
    # Compare insulation at identical heater nameplate. Sizing retains the native variant result.
    if thin:
        write_json(baseline_file, {**metrics, "bayW": base_watts})

    def calls():
        jobs = [(door, "single", 1.2, False, 60, .6, 25, 1) for door in ("bifold", "sectional")]
        ref = simulate.simulate(("bifold", "none", 1.2, False, 60, .6, 25, 1))
        result = {"closed": ref}
        for job in jobs:
            call = simulate.simulate(job)
            result[job[0]] = {**call, "extraGasKWh": call["gasKWh"] - ref["gasKWh"]}
        return result

    def pressure():
        result = {}
        for door in ("bifold", "sectional"):
            try:
                ref = airflow_network.afn(door, "none")
                call = airflow_network.afn(door, "single")
                result[door] = {**call, "extraGasKWh": call["gasKWh"] - ref["gasKWh"],
                                "closedDiagnostic": {key: ref[key] for key in ("warnings", "severe")}}
            except StopIteration:
                # Confirm the pre-solver failure is specifically the rear fenestration lookup.
                openings = read_json(model_path)["FenestrationSurface:Detailed"]
                if rear or any(key.endswith("_rear-1") for key in openings):
                    raise
                result[door] = {"error": "StopIteration selecting rear-1 before native run"}
        return result

    result["simple"] = calls()
    write_json(case / "metrics.json", result)
    result["pressure"] = pressure()
    write_json(case / "metrics.json", result)

    if rear and (rotation or bays != 5):
        fixed_schedule = simulate.schedule
        fixed_put = airflow_network.put
        fixed_simple_run = simulate.run_case
        fixed_pressure_run = airflow_network.run_case

        def rotated_schedule(document, *args):
            event = fixed_schedule(document, *args)
            document["ZoneVentilation:WindandStackOpenArea"]["Active front door"]["effective_angle"] = (165 - rotation) % 360
            return event

        def rotated_put(document, kind, name, **fields):
            if kind == "AirflowNetwork:SimulationControl":
                fields["azimuth_angle_of_long_axis_of_building"] = (75 - rotation) % 180
                fields["ratio_of_building_width_along_short_axis_to_width_along_long_axis"] = 17935 / (9000 + 4880 * bays)
            return fixed_put(document, kind, name, **fields)

        simulate.schedule = rotated_schedule
        airflow_network.put = rotated_put
        simulate.run_case = lambda name, *args: fixed_simple_run(name + "-aligned", *args)
        airflow_network.run_case = lambda name, *args: fixed_pressure_run(name + "-aligned", *args)
        if rotation:
            result["simpleAligned"] = calls()
        result["pressureAligned"] = pressure()
        write_json(case / "metrics.json", result)
    return name, result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scratch", type=Path)
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    scratch = args.scratch.resolve()
    scratch.mkdir()
    base_watts = read_json(root / "maxx-out/sizing.json")["bayW"]
    geometry = [(bays, rear, 0, False) for bays in (3, 5, 7) for rear in (False, True)]
    cases = geometry + [(5, True, 90, False), (5, True, 0, True)]
    summary = {}
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        jobs = {pool.submit(variant, root, scratch, spec, base_watts): spec for spec in cases}
        for job in as_completed(jobs):
            try:
                name, metrics = job.result()
                summary[name] = metrics
                print(name, "done", flush=True)
            except Exception as error:
                name = str(jobs[job])
                summary[name] = {"error": str(error)}
                print(name, str(error), flush=True)
            write_json(scratch / "summary.json", summary)
    if any("error" in row for row in summary.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
