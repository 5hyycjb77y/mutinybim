# SPDX-License-Identifier: Apache-2.0
"""Mutation tests for the Station 9 fast tier: each case changes one input and asserts the runner notices.

  python3 benchmarks/station-9/test-mutations.py        (from the repository root, after npm ci)

The runner is copied, with answers.json and a link to the model folder, into a temporary folder for each case, so
the committed files are never touched. The engine runs once (--write-output); the cases then check edited copies of
that result with --output, plus a few engine-mode and setup cases. Exit 0 when every case behaves as expected.
After the method of the external review of this folder (synthetic probes, one change at a time).
"""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import re
import shutil
import subprocess
import sys

ROOT = Path.cwd()
SRC = ROOT / "benchmarks/station-9"
CLI = ROOT / "node_modules/tsx/dist/cli.mjs"
if not CLI.exists():
    sys.exit("run from the repository root after npm ci")
ROW = re.compile(r"^\s*(PASS|FAIL|XPASS|XFAIL|TODO|SKIP)\s+(\S+)", re.M)
failures = 0

with TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    base_answers = json.loads((SRC / "answers.json").read_text())

    def run(args, answers=None, output=None):
        work = Path(tmp) / "w"
        if work.exists():
            shutil.rmtree(work)
        work.mkdir()
        shutil.copy(SRC / "run.mts", work)
        (work / "model").symlink_to(SRC / "model", target_is_directory=True)
        (work / "node_modules").symlink_to(ROOT / "node_modules", target_is_directory=True)
        (work / "answers.json").write_text(json.dumps(answers or base_answers))
        extra = []
        if output is not None:
            (work / "out.json").write_text(json.dumps(output))
            extra = ["--output", str(work / "out.json")]
        p = subprocess.run(["node", str(CLI), str(work / "run.mts"), *args, *extra], capture_output=True, text=True, cwd=ROOT)
        return p.returncode, {c: o for o, c in ROW.findall(p.stdout)}, p.stdout + p.stderr

    # The engine's own result, once.
    env_file = tmp / "engine-output.json"
    rc, rows, text = run(["--write-output", str(env_file)])
    assert rc == 0, f"baseline engine run exited {rc}:\n{text[-800:]}"
    ENV = json.loads(env_file.read_text())
    bay_no = base_answers["answers"]["bay.space"]["value"]["number"]
    bay_i = next(i for i, s in enumerate(ENV["boundaries"]["spaces"]) if str(s["spaceNumber"]) == bay_no)

    def case(name, want_rc, want=None, args=(), answers=None, output=None, absent=None):
        global failures
        rc, rows, text = run(list(args), answers, output)
        bad = []
        if rc != want_rc:
            bad.append(f"exit {rc}, wanted {want_rc}")
        for cid, o in (want or {}).items():
            if rows.get(cid) != o:
                bad.append(f"{cid} {rows.get(cid)}, wanted {o}")
        if absent and absent in text:
            bad.append("output shows a value it should not")
        failures += bool(bad)
        print(f"{'ok  ' if not bad else 'FAIL'} {name}" + (f": {'; '.join(bad)}" if bad else ""))

    def ans(edit):
        a = deepcopy(base_answers)
        edit(a["answers"])
        return a

    def out(edit):
        e = deepcopy(ENV)
        edit(e, e["boundaries"]["spaces"][bay_i])
        return e

    # Baselines.
    case("engine output checked as --output", 0, {"bay.door-sizes": "PASS", "bay.doors-in-envelope": "XFAIL", "bay.net-wall-area": "XFAIL"}, output=ENV)

    # Section 2: checks that passed on incomplete evidence.
    case("four door rows removed", 1, {"bay.door-sizes": "FAIL", "bay.doors-in-envelope": "FAIL", "bay.net-wall-area": "FAIL"},
         answers=ans(lambda A: A["bay.doors"].update(value=A["bay.doors"]["value"][:1])), output=ENV)
    case("a door mark repeated", 1, {"bay.door-sizes": "FAIL"},
         answers=ans(lambda A: A["bay.doors"]["value"][1].update(mark=A["bay.doors"]["value"][0]["mark"])), output=ENV)
    case("door count lowered to 4", 1, {"bay.door-sizes": "FAIL", "bay.doors-in-envelope": "FAIL"},
         answers=ans(lambda A: A["bay.doors"].update(count=4)), output=ENV)
    case("gross area anchor removed", 1, {"bay.net-wall-area": "FAIL"},
         answers=ans(lambda A: A.pop("bay.exteriorWallGross")), output=ENV)

    def shift_gross(e, b):
        door_m2 = sum(d["widthMm"] * d["heightMm"] / 1e6 for d in base_answers["answers"]["bay.doors"]["value"])
        b["exteriorWallGrossAreaM2"] = 10000
        b["exteriorWallNetAreaM2"] = 10000 - door_m2
    case("gross and net shifted together", 1, {"bay.net-wall-area": "FAIL"}, output=out(shift_gross))
    case("output without audit", 1, output=out(lambda e, b: e.pop("audit")))
    case("output without kinds", 1, output=out(lambda e, b: e.pop("kinds")))
    case("made-up floor category", 1, output=out(lambda e, b: b["surfaces"][0].update(category="floor_fake")))
    case("sub-surface id not a string", 1,
         output=out(lambda e, b: next(s for s in b["surfaces"] if s.get("subSurfaces"))["subSurfaces"][0].update(elementId=7)))
    case("issue id is a space, not an opening", 1, {"cross.issues": "FAIL"},
         output=out(lambda e, b: e["audit"]["openingGeometryIssues"].append({"elementId": b["spaceId"]})))

    # The known gap closing still reports XPASS (exit 2), from a result with all five doors and the right net.
    def close_gap(e, b):
        model_ids = {}
        import gzip
        model = json.loads(gzip.decompress((SRC / base_answers["export"]["file"]).read_bytes()))
        for el in model["elements"].values():
            if el.get("kind") == "opening" and el.get("mark"):
                model_ids[el["mark"]] = el["id"]
        wall = next(s for s in b["surfaces"] if s["category"] == "exterior_wall")
        have = {x["elementId"] for s in b["surfaces"] for x in s.get("subSurfaces", [])}
        for d in base_answers["answers"]["bay.doors"]["value"]:
            if model_ids[d["mark"]] not in have:
                wall.setdefault("subSurfaces", []).append({"elementId": model_ids[d["mark"]]})
        door_m2 = sum(d["widthMm"] * d["heightMm"] / 1e6 for d in base_answers["answers"]["bay.doors"]["value"])
        b["exteriorWallNetAreaM2"] = base_answers["answers"]["bay.exteriorWallGross"]["value"]["m2"] - door_m2
    case("gap closed in the result", 2, {"bay.doors-in-envelope": "XPASS", "bay.net-wall-area": "XPASS"}, output=out(close_gap))

    case("ERV leaving air moved off the schedule", 1, {"m7.erv-leaving-air": "FAIL"},
         answers=ans(lambda A: A["erv.ERV-1"]["value"].update(leavingC=20)))

    # Section 7: exit codes and CI output.
    case("export digest mismatch", 3, answers={**base_answers, "export": {**base_answers["export"], "sha256": "0" * 64}})
    case("unknown tier", 3, args=["--tier", "fas"])
    case("tier with no executable check", 3, args=["--tier", "heavy"])
    case("--ci prints no door marks", 0, args=["--ci"], output=ENV, absent=base_answers["answers"]["bay.doors"]["value"][0]["mark"])

print("\nall mutation cases behave as expected" if not failures else f"\n{failures} mutation case(s) misbehaved")
sys.exit(1 if failures else 0)
