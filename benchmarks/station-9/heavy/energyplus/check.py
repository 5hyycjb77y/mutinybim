#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Check a Station 9 heavy-tier run against expected.json. Standard library only.

  python3 check.py <out-dir> [--compile-only]

<out-dir> holds compile-summary.json (from compile.mts) and, unless --compile-only, the EnergyPlus outputs
eplusout.end, eplusout.err and eplusout.eio.

Exit codes, as the fast tier: 0 every check passed or failed as recorded; 1 a check failed that should pass;
2 a recorded known gap now passes (update expected.json and ../../answers.json); 3 setup error.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
args = [a for a in sys.argv[1:] if not a.startswith("--")]
compile_only = "--compile-only" in sys.argv
if not args:
    print(__doc__)
    sys.exit(3)
out = Path(args[0])
expected = json.loads((HERE / "expected.json").read_text())
try:
    summary = json.loads((out / "compile-summary.json").read_text())
except OSError as e:
    print(f"SETUP ERROR: {e}")
    sys.exit(3)


def eplus_files():
    try:
        return ((out / "eplusout.end").read_text(errors="replace"), (out / "eplusout.err").read_text(errors="replace"),
                (out / "eplusout.eio").read_text(errors="replace"))
    except OSError as e:
        print(f"SETUP ERROR: EnergyPlus outputs missing ({e})")
        sys.exit(3)


end = err = eio = ""
if not compile_only:
    end, err, eio = eplus_files()


def sizing_rows():
    """Zone Sizing Information rows as dicts keyed by the eio header's column names."""
    header = None
    rows = []
    for line in eio.splitlines():
        if line.startswith("! <Zone Sizing Information>"):
            header = [h.strip() for h in line.split(",")[1:]]
        elif line.strip().startswith("Zone Sizing Information,") and header:
            cells = [c.strip() for c in line.split(",")[1:]]
            rows.append(dict(zip(header, cells)))
    return rows


def measure(cid):
    """Return the measured value for a check id."""
    if cid == "compile.validator":
        return summary["validateOk"]
    if cid == "compile.zones":
        return summary["zones"]
    if cid == "compile.counts":
        return {k: summary[k] for k in ("surfaces", "fenestration", "doors")}
    if cid == "compile.bay-doors":
        return summary["bayDoorsInEpJson"]
    if cid == "eplus.version":
        m = re.search(r"EnergyPlus, Version [0-9.]+-[0-9a-f]+", err)
        return m.group(0) if m else None
    if cid == "eplus.completed":
        return "Completed Successfully" if "Completed Successfully" in end else end.strip()[:80]
    if cid == "eplus.severe":
        m = re.search(r"(\d+) Severe Errors", end)
        return int(m.group(1)) if m else None
    if cid == "eplus.zones-sized":
        return len(sizing_rows())
    if cid == "eplus.bay-heating-load":
        zone = str(summary.get("bayZone") or "").upper()
        for r in sizing_rows():
            if r.get("Zone Name", "").upper() == zone and r.get("Load Type") == "Heating":
                return float(r["Calc Des Load {W}"])
        return None
    raise KeyError(cid)


def same(a, b, c):
    if isinstance(b, float) and a is not None:
        return abs(a - b) <= c.get("relTol", 0) * abs(b)
    return a == b


results = []
for c in expected["checks"]:
    cid = c["id"]
    if compile_only and cid.startswith("eplus."):
        results.append((cid, "SKIP", "compile-only run"))
        continue
    got = measure(cid)
    if "target" in c:  # a known gap: the target is what should be true, expect is what main gives today
        if got == c["target"]:
            outcome = "XPASS"
        elif got == c["expect"]:
            outcome = "XFAIL"
        else:
            outcome = "FAIL"
        detail = f"{got} (target {c['target']}, recorded {c['expect']}; known gap)"
    elif "max" in c:
        outcome = "PASS" if got is not None and got <= c["max"] else "FAIL"
        detail = f"{got} (max {c['max']})"
    else:
        if same(got, c["expect"], c):
            outcome = "PASS"
        elif "gapClosed" in c and same(got, c["gapClosed"], c):
            outcome = "XPASS"
        else:
            outcome = "FAIL"
        detail = f"{got} (expected {c['expect']}" + (f", or {c['gapClosed']} once the gap closes" if "gapClosed" in c else "") + ")"
    results.append((cid, outcome, detail))

print(f"\nStation 9 heavy tier, EnergyPlus job{' (compile only)' if compile_only else ''}; model {summary['modelSha256'][:12]}, epJSON {summary['epJsonSha256'][:12]}\n")
for cid, o, d in results:
    print(f"  {o:5s} {cid:24s} {d}")
n = {k: sum(1 for r in results if r[1] == k) for k in ("PASS", "XFAIL", "FAIL", "XPASS", "SKIP")}
print(f"\n  {n['PASS']} pass, {n['XFAIL']} known gaps, {n['FAIL']} fail, {n['XPASS']} gaps now passing, {n['SKIP']} skipped\n")
sys.exit(1 if n["FAIL"] else 2 if n["XPASS"] else 0)
