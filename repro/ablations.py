#!/usr/bin/env python3
"""Remove one carried change at a time in a disposable Station 0 checkout."""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import subprocess
import sys


COMPILER = Path("packages/bim-pack-thermal/src/epjson/compiler.ts")
EXTRACTOR = Path("packages/bim-kernel/src/spaces/analytical-boundaries.ts")
WASM = Path("packages/bim-pack-thermal/src/solver/wasm-worker.ts")
PIN = "e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891"
BEFORE = "d61f48b4afdefc859f34bf605d79c8912860436b"


def git_file(ref, path):
    return subprocess.check_output(["git", "show", f"{ref}:{path}"], text=True)


def swap(source, old, new):
    if source.count(old) != 1:
        raise ValueError(old)
    return source.replace(old, new)


def block(source, first, next_):
    start = source.index(first)
    return source[start:source.index(next_, start + 1)]


@contextmanager
def temporary_file(path, content):
    original = path.read_bytes()
    try:
        path.write_text(content)
        yield
    finally:
        path.write_bytes(original)


def command(args):
    proc = subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if proc.returncode:
        raise RuntimeError(proc.stdout.strip())
    return proc.stdout


def read_json(path):
    return json.loads(Path(path).read_text())


def sizing_result():
    sys.path.insert(0, str(Path("scripts/maxx").resolve()))
    from sizing import sizing
    summary = sizing()
    return {key: summary[key] for key in ("bayW", "diagnostic", "weatherDiagnostic", "geometry")}


def study(steps):
    result = {}
    for step in steps:
        try:
            if step == "entry":
                command(["npm", "run", "maxx:polar-vortex"])
            elif step == "example":
                command(["npm", "run", "example", "--", "station-0", "--out", ".maxx"])
            elif step == "sizing":
                result[step] = sizing_result()
            elif step == "calls":
                import simulate
                from airflow_network import afn
                ref = simulate.simulate(("bifold", "none", 1.2, False, 60, .6, 25, 1))
                call = simulate.simulate(("bifold", "single", 1.2, False, 60, .6, 25, 1))
                afr, afc = afn("bifold", "none"), afn("bifold", "single")
                result[step] = {"simpleMinC": call["minimumC"], "simpleExtraKWh": call["gasKWh"]-ref["gasKWh"],
                                "afnMinC": afc["minimumC"], "afnExtraKWh": afc["gasKWh"]-afr["gasKWh"],
                                "severe": [ref["severe"], call["severe"], afr["severe"], afc["severe"]]}
            else:
                command(["node", "--import", "tsx", f"scripts/maxx/{step}.ts"])
                if step == "compile":
                    doc = read_json(".maxx/station.epJSON")
                    result["northAxis"] = next(iter(doc["Building"].values()))["north_axis"]
            result.setdefault(step, "ok")
        except Exception as error:
            result["stoppedAt"] = step
            result["error"] = str(error)
            break
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scratch_checkout", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    os.chdir(args.scratch_checkout)
    if command(["git", "rev-parse", "HEAD"]).strip() != PIN or command(["git", "diff", "--name-only", "HEAD"]).strip():
        raise ValueError("Expected a clean disposable checkout at the pinned SHA")
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
    current = COMPILER.read_text()
    original = git_file(BEFORE, COMPILER)
    current_extract = EXTRACTOR.read_text()
    base_extract = git_file(BEFORE, EXTRACTOR)
    build = ("example", "inspect", "doors", "compile", "sizing")
    solve = ("compile", "sizing", "calls")
    report = {}

    def record(label, results):
        report[label] = results
        output.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        print(label, results.get("stoppedAt", "completed"), flush=True)

    def probe(label, path, content, steps):
        with temporary_file(path, content):
            record(label, study(steps))

    record("control", study(build + ("calls",)))
    # Restore the pre-patch collinear extractor while keeping the separately carried roof/deck changes.
    pre_collinear = git_file("0312dfa^", EXTRACTOR)
    # The same functions are present before #335 with the same boundaries for these two local edits.
    old_material = block(base_extract, "function materialLayerSetIdOf(", "\n}\n")
    new_material = block(current_extract, "function materialLayerSetIdOf(", "\n}\n")
    old_line = next(line for line in base_extract.splitlines() if line.startswith("  const topElId ="))
    new_top = block(current_extract, "  // The ceiling of a lower room", "  const topEl =")
    collinear_revert = swap(pre_collinear, old_material, new_material)
    collinear_revert = swap(collinear_revert, old_line, new_top.rstrip("\n"))
    probe("335-collinear-joins", EXTRACTOR, collinear_revert, build)
    probe("roof-layer-lookup", EXTRACTOR, swap(current_extract, new_material, old_material), build)
    probe("shared-deck-lookup", EXTRACTOR, swap(current_extract, new_top, old_line + "\n"), build)
    # Restore the control model and its output after the extractor probes.
    record("restored-extractor", study(("example", "inspect")))

    old_name = block(original, "function makeUniqueName(", "\n}\n")
    new_name = block(current, "function makeUniqueName(", "\n}\n")
    probe("case-folded-and-bounded-names", COMPILER, swap(current, new_name, old_name), solve)
    old_pair = "      if (sameSource || (opposing && d < 600)) {"
    new_pair = ("      const areaDelta = Math.abs(ps.surface.grossAreaM2 - cand.surface.grossAreaM2);\n"
                "      if (opposing && areaDelta < 0.001 && (sameSource || d < 600)) {")
    probe("equal-and-opposing-pairs", COMPILER, swap(current, new_pair, old_pair), solve)
    bounds = block(current, "      if (!sub.withinHostBounds)", "      const fenName")
    probe("opening-bounds", COMPILER, swap(current, bounds, ""), solve)
    winding = swap(current, 'surfaceTypeOf(surface.category) === "Wall" ? upperLeftFirst(surface.verticesMm) : surface.verticesMm', "surface.verticesMm")
    winding = swap(winding, "const orderedVertices = upperLeftFirst(sub.verticesMm);", "const orderedVertices = sub.verticesMm;")
    probe("upper-left-order", COMPILER, winding, solve)
    probe("inverse-north", COMPILER, swap(current, "roundN(-site.trueNorthDeg, 4)", "roundN(site.trueNorthDeg, 4)"), solve)
    run_period = next(line for line in current.splitlines(keepends=True) if "opts.runWeatherFilePeriod ? { RunPeriod:" in line)
    probe("annual-run-period", COMPILER, swap(current, run_period, ""), solve)
    system = swap(current, '        do_system_sizing_calculation: "No",', '        do_system_sizing_calculation: "Yes",')
    sizing_var = next(line for line in original.splitlines(keepends=True) if "const sizingSystemObj:" in line)
    sizing_zone = next(line for line in current.splitlines(keepends=True) if "const sizingZoneObj:" in line)
    sizing_spread = next(line for line in original.splitlines(keepends=True) if "Object.keys(sizingSystemObj)" in line)
    marker = "  const coolingSetpointC ="
    system = swap(system, sizing_zone, sizing_zone + sizing_var)
    system = swap(system, marker, block(original, "  // System-level sizing object", marker) + marker)
    system = swap(system, run_period, sizing_spread + run_period)
    probe("real-air-loop-sizing", COMPILER, system, solve)
    probe("reported-latent-only", WASM, git_file(BEFORE, WASM), solve)

    # Remove the prerequisites at the entry paths that consume them.
    pack = Path("packages/bim-pack-thermal")
    hidden = pack.with_name("bim-pack-thermal.x2-hidden")
    pack.rename(hidden)
    try:
        record("355-thermal-pack-absent", study(("compile",)))
    finally:
        hidden.rename(pack)
    motion = Path("packages/bim-kernel/src/part-model/motion.ts")
    hidden = motion.with_suffix(".x2-hidden")
    motion.rename(hidden)
    try:
        record("r4f-motion-module-absent", study(("doors",)))
    finally:
        hidden.rename(motion)
    root_package = Path("package.json")
    probe("station-entry-absent", root_package, git_file(BEFORE, root_package), ("entry",))
    if command(["git", "diff", "--name-only", "HEAD"]).strip():
        raise ValueError("Tracked files were not restored")


if __name__ == "__main__":
    main()
