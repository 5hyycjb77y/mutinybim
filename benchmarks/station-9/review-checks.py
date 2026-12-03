# SPDX-License-Identifier: Apache-2.0
"""Exercise the pinned Station 9 predicates on an invented, geometry-free model."""
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import gzip
import json
import re
import shutil
import subprocess

root = Path.cwd()
source = root / "benchmarks/station-9"
cli = root / "node_modules/tsx/dist/cli.mjs"
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    shutil.copy(source / "run.mts", work)
    (work / "node_modules").symlink_to(root / "node_modules", target_is_directory=True)
    answers = json.loads((source / "answers.json").read_text())
    model = {"elements": {}}
    elements = model["elements"]
    doors = [{"mark": f"F{i}", "widthMm": 2000, "heightMm": 2000} for i in range(5)]
    answers["answers"]["bay.space"]["value"]["number"] = "fixture"
    answers["answers"]["bay.doors"]["value"] = doors
    elements["other"] = {"id": "other", "kind": "space"}
    elements["room"] = {"id": "room", "kind": "space"}
    for door in doors:
        mark = door["mark"]
        elements[mark] = {"id": mark, "kind": "opening", "mark": mark, "width": 2000, "height": 2000}
    for i in (1, 2):
        mark = f"ERV-{i}"
        answers["answers"][f"erv.{mark}"]["value"]["outdoorCfm"] = i * 100
        elements[mark] = {"id": mark, "kind": "part", "mark": mark, "values": {"outdoor_cfm": i * 100}}
    blob = gzip.compress(json.dumps(model).encode(), mtime=0)
    (work / "fixture.gz").write_bytes(blob)
    kinds = {"space": 2, "opening": 5, "part": 2}
    answers["export"].update(file="fixture.gz", sha256=sha256(blob).hexdigest(), elements=len(elements), kinds=kinds)
    room = {
        "spaceId": "room", "spaceNumber": "fixture", "watertight": True, "closureFluxM2": 0,
        "exteriorWallGrossAreaM2": 100, "exteriorWallNetAreaM2": 96,
        "surfaces": [{"category": "floor"}, {"category": "roof"},
                     {"category": "exterior_wall", "subSurfaces": [{"elementId": "F0"}]}],
    }
    envelope = {"kinds": kinds, "boundaries": {"spaces": [room, {"spaceId": "other", "surfaces": [{"category": "floor"}]}]},
                "audit": {"openingGeometryIssues": [{"elementId": "F0"}]}}

    def run(case, edit=lambda a, e, r: None):
        a, e = deepcopy(answers), deepcopy(envelope)
        edit(a, e, e["boundaries"]["spaces"][0])
        (work / "answers.json").write_text(json.dumps(a))
        (work / "envelope.json").write_text(json.dumps(e))
        proc = subprocess.run(["node", str(cli), str(work / "run.mts"), "--output", str(work / "envelope.json")],
                              capture_output=True, text=True)
        rows = re.findall(r"^\s*(PASS|FAIL|XPASS|XFAIL|TODO|SKIP)\s+(\S+)", proc.stdout, re.M)
        print(case, proc.returncode, " ".join(f"{check}={outcome}" for outcome, check in rows if outcome != "PASS"), flush=True)
        assert len(rows) == 12, "runner did not reach all fast decisions"
        assert "threw:" not in proc.stdout, "a predicate threw before its comparison"
        return proc.returncode, dict((check, outcome) for outcome, check in rows)

    def all_five(a, e, r):
        r["surfaces"][2]["subSurfaces"] = [{"elementId": d["mark"]} for d in doors]

    def gross_less_doors(a, e, r):
        r["exteriorWallNetAreaM2"] = 100 - 5 * (2 * 2)

    def unmark(check):
        def edit(a, e, r):
            next(c for c in a["checks"] if c["id"] == check).pop("expected")
        return edit

    code, control = run("control")
    assert code == 0
    assert list(control.values()).count("PASS") == 8
    assert list(control.values()).count("XFAIL") == 2
    assert list(control.values()).count("TODO") == 2
    for check, edit in [
        ("export.integrity", lambda a, e, r: a["export"].update(sha256="0" * 64)),
        ("cross.spaces", lambda a, e, r: r.update(spaceId="missing")),
        ("cross.floors", lambda a, e, r: e["boundaries"]["spaces"][1]["surfaces"].clear()),
        ("cross.openings", lambda a, e, r: r["surfaces"][2]["subSurfaces"].append({"elementId": "missing"})),
        ("cross.issues", lambda a, e, r: e["audit"]["openingGeometryIssues"].append({"elementId": "missing"})),
        ("bay.watertight", lambda a, e, r: r.update(closureFluxM2=1)),
        ("bay.door-sizes", lambda a, e, r: a["answers"]["bay.doors"]["value"][0].update(widthMm=2001)),
        ("m7.erv-airflow", lambda a, e, r: a["answers"]["erv.ERV-1"]["value"].update(outdoorCfm=101)),
        ("bay.doors-in-envelope", unmark("bay.doors-in-envelope")),
        ("bay.net-wall-area", unmark("bay.net-wall-area")),
    ]:
        code, status = run(check, edit)
        assert code == 1 and status == {**control, check: "FAIL"}
    for check, edit in [("bay.doors-in-envelope", all_five), ("bay.net-wall-area", gross_less_doors)]:
        code, status = run("correct " + check, edit)
        assert code == 2 and status == {**control, check: "XPASS"}
    for case, edit in [
        ("missing audit and kinds", lambda a, e, r: (e.pop("audit"), e.pop("kinds"))),
        ("truncated size key", lambda a, e, r: a["answers"]["bay.doors"].update(value=doors[:1])),
        ("floor prefix", lambda a, e, r: r["surfaces"][0].update(category="floor-invented")),
    ]:
        code, status = run(case, edit)
        if case == "truncated size key":
            assert code == 2 and status == {**control, "bay.net-wall-area": "XPASS"}
        else:
            assert code == 0 and status == control
