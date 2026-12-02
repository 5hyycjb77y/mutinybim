"""Run the Station 0 rear-door regression with native EnergyPlus.

Run scripts/maxx-setup.sh and install npm dependencies first, then pass a new
directory for the models, solver logs and results.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts/maxx"


def run_variant(output, bays, rear_doors):
    case = output / f"{bays}-bays-rear-{'on' if rear_doors else 'off'}"
    work = case / ".maxx"
    work.mkdir(parents=True)
    (case / "scripts").symlink_to(ROOT / "scripts", target_is_directory=True)
    for name in ("weather", "energyplus"):
        (work / name).symlink_to(ROOT / ".maxx" / name, target_is_directory=True)
    # The example CLI uses declared defaults. Set them in a scratch copy.
    source = (ROOT / "packages/bim-script/examples/station-0.ts").read_text()
    for old, new in (
        ("max: 20, default: 5", f"max: 20, default: {bays}"),
        ('"Provide rear doors", default: true', f'"Provide rear doors", default: {str(rear_doors).lower()}'),
    ):
        if source.count(old) != 1:
            raise ValueError(f"Station 0 parameter default changed: {old}")
        source = source.replace(old, new)
    variant = case / "station-0.ts"
    variant.write_text(source)

    steps = [["node", ROOT / "packages/bim-mcp/bin/mutinybim-example.mjs", variant, "--out", work]]
    steps.extend(["node", "--import", ROOT / "node_modules/tsx/dist/loader.mjs", SCRIPTS / f"{step}.ts"]
                 for step in ("inspect", "doors", "compile"))
    steps.extend([sys.executable, SCRIPTS / step] for step in ("sizing.py", "airflow_network.py"))
    log_path = case / "run.log"
    with log_path.open("w") as log:
        for step in steps:
            subprocess.run(step, cwd=case, stdout=log, stderr=subprocess.STDOUT, check=True,
                           env={**os.environ, "MAXX_FORCE_RUN": "1", "PYTHONDONTWRITEBYTECODE": "1"})

    model = json.loads((work / "station.epJSON").read_text())
    openings = model["FenestrationSurface:Detailed"]
    if sum("_rear-" in name for name in openings) != (bays if rear_doors else 0):
        raise AssertionError("Unexpected rear door count")
    runs = json.loads((case / "maxx-out/airflow-network.json").read_text())
    expected = {(door, scenario) for door in ("bifold", "sectional") for scenario in ("none", "single")}
    if len(runs) != len(expected) or {(r["door"], r["scenario"]) for r in runs} != expected:
        raise AssertionError("Expected a closed reference and single call for each door type")
    if any(run["severe"] or (run["openingAreaSeconds"] > 0) != (run["scenario"] == "single") for run in runs):
        raise AssertionError("Expected zero severe errors and a moving aperture only in single calls")
    for door, scenario in expected:
        document = json.loads((work / f"runs/afn-{door}-{scenario}/study.epJSON").read_text())
        surfaces = document["AirflowNetwork:MultiZone:Surface"]
        cracks = {s["surface_name"] for s in surfaces.values() if s["leakage_component_name"] == "Background crack"}
        if len(cracks) != 2:
            raise AssertionError("Expected two distinct walls with background leakage")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output.resolve()
    output.mkdir()
    cases = [(bays, rear) for bays in (3, 5, 7) for rear in (False, True)]
    failed = False
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [(bays, rear, pool.submit(run_variant, output, bays, rear)) for bays, rear in cases]
        for bays, rear, job in jobs:
            try:
                job.result()
            except (AssertionError, subprocess.CalledProcessError, ValueError) as error:
                print(f"FAIL {bays} bays, rearDoors={rear}: {error}", flush=True)
                failed = True
            else:
                print(f"PASS {bays} bays, rearDoors={rear}", flush=True)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
