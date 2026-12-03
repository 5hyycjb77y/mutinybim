# SPDX-License-Identifier: Apache-2.0
"""Mutation tests for check.py's severe-error checks, on made-up EnergyPlus outputs. Standard library only.

  python3 benchmarks/station-9/heavy/energyplus/test-check.py

Each case writes a fake out-dir (compile summary, eplusout.end/.err/.eio), runs check.py on it and asserts the
outcome of the two severe rows only; the other rows are not under test here. Exit 0 when every case behaves.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess
import sys

HERE = Path(__file__).resolve().parent
EXPECTED = json.loads((HERE / "expected.json").read_text())
RECORDED = next(c for c in EXPECTED["checks"] if c["id"] == "eplus.severe-messages")["allowed"][0]
VERSION = next(c for c in EXPECTED["checks"] if c["id"] == "eplus.version")["expect"]
failures = 0


def run(severes):
    with TemporaryDirectory() as d:
        out = Path(d)
        (out / "compile-summary.json").write_text(json.dumps({
            "modelSha256": "0" * 64, "epJsonSha256": "0" * 64, "validateOk": True, "zones": 55,
            "surfaces": 364, "fenestration": 88, "doors": 46, "bayDoorsInEpJson": 1, "bayZone": "Z"}))
        (out / "eplusout.end").write_text(f"EnergyPlus Completed Successfully-- 0 Warning; {len(severes)} Severe Errors; Elapsed Time=00hr 00min  1.00sec\n")
        err = [f"Program Version,{VERSION}, YMD=2026.12.03 21:37"]
        for s in severes:
            err += [f"   ** Severe  ** {s}", "   **   ~~~   ** a continuation line, not a new severe"]
        err += [f"   ************* EnergyPlus Completed Successfully-- 0 Warning; {len(severes)} Severe Errors"]
        (out / "eplusout.err").write_text("\n".join(err) + "\n")
        (out / "eplusout.eio").write_text("")
        p = subprocess.run([sys.executable, "-I", str(HERE / "check.py"), str(out), "--json", str(out / "r.json")], capture_output=True, text=True)
        r = json.loads((out / "r.json").read_text())
        return {x["id"]: x["outcome"] for x in r["results"]}, r.get("severeLines"), p.returncode


def case(name, severes, want_count, want_messages):
    global failures
    rows, lines, rc = run(severes)
    bad = [f"{k} {rows.get(k)}, wanted {v}" for k, v in (("eplus.severe", want_count), ("eplus.severe-messages", want_messages)) if rows.get(k) != v]
    if lines is None or len(lines) != len(severes):
        bad.append(f"results.json severeLines {lines!r}")
    failures += bool(bad)
    print(f"{'ok  ' if not bad else 'FAIL'} {name}" + (f": {'; '.join(bad)}" if bad else ""))


case("the recorded severe", [RECORDED], "PASS", "PASS")
case("no severe", [], "PASS", "PASS")
case("a different severe at the same count", ["GetSurfaceData: Surface X has a zero-area polygon."], "PASS", "FAIL")
case("the recorded severe plus another", [RECORDED, "SizingManager: a zone has no design day."], "FAIL", "FAIL")
case("the recorded severe twice", [RECORDED, RECORDED], "FAIL", "FAIL")
case("the recorded text with a changed count", [RECORDED.replace("There are 1 ", "There are 2 ")], "PASS", "FAIL")

print("\nall check.py cases behave as expected" if not failures else f"\n{failures} check.py case(s) misbehaved")
sys.exit(1 if failures else 0)
