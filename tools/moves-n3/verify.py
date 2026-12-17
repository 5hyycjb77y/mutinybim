"""Offline validation of a pair of single-case dig observations. No solver imports."""
import hashlib
import json
import runpy
import sys
from pathlib import Path

reconstruct = runpy.run_path(str(Path(__file__).with_name("reconstruct.py")))["reconstruct"]
SOLVES = [("met", 3, "met"), ("short", 3, "short"), ("coarse", 3, "not_proven"),
          ("fine", 4, "met"), ("outside", 2, "not_proven")]
TEST = "packages/bim-moves/__tests__/pave-chain.test.ts"


def need(ok, why):
    if not ok:
        raise ValueError(why)


def read(p):
    return json.loads(p.read_bytes())


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def review(folder, arm, manifest):
    here = folder / arm
    raw = read(here / "jest.json")
    need(raw["success"] and not raw["wasInterrupted"] and raw["numFailedTests"] == 0
         and raw["numTotalTests"] == 28 and raw["numPendingTests"] == 27 and raw["numPassedTests"] == 1
         and raw["numRuntimeErrorTestSuites"] == 0 and raw["numTodoTests"] == 0, "selection or terminal")
    suite, = raw["testResults"]
    need(suite["name"].endswith("/" + TEST) and suite["status"] == "focused", "suite mismatch")
    inventory = [(x["fullName"], x["status"], x.get("numPassingAsserts")) for x in suite["assertionResults"]]
    case, = [r for r in inventory if r[1] == "passed"]
    need(case == (manifest["fullName"], "passed", 10), "wrong case or assertions")
    payload = read(here / "phases.json")
    eager = read(here / "collection.json")
    need(payload["initial"] == 2 and len(payload["reports"]) == 7 and eager == payload["reports"][:2]
         and [x["level"] for x in eager] == [3, 2], "unexpected collection work")
    phases = payload["phases"]
    # Both EDGE witnesses are produced before either independent read.
    expected = [("met","solve"), ("met","reader"), ("short","solve"), ("short","reader"),
                ("coarse","solve"), ("fine","solve"), ("coarse","reader"), ("fine","reader"),
                ("outside","solve")]
    need([(p["name"], p["phase"]) for p in phases] == expected, "wrong phase order")
    by_name = {p["name"]: p for p in phases if p["phase"] == "solve"}
    hashes, counts, times = {}, {}, {}
    readers = {p["name"]: p for p in phases if p["phase"] == "reader"}
    for i, (name, level, status) in enumerate(SOLVES):
        phase = by_name[name]
        report = phase["report"]
        file = here / (name + ".json")
        ans = read(file)
        witness = ans["witness"]
        cells = witness["cells"]
        grid = witness["inputs"]["grid"]
        need(grid == [4, 6, 8] and phase["level"] == report["level"] == witness["inputs"]["maxLevel"] == level,
             "wrong fixture")
        need(report == payload["reports"][i+2] and phase["row"] == witness["row"]["status"] == status
             and phase["digest"] == report["digest"] == witness["digest"] and "problem" not in ans,
             "wrong solve or row")
        need(phase["evaluated"] == report["evaluated"] == ans["stats"]["evaluated"]
             and sum(witness["count"].values()) == len(cells), "wrong traversal")
        pred = reconstruct({"keys": [x["key"] for x in cells], "maxLevel": level,
                            "grid": grid, "evaluated": report["evaluated"]})
        need(pred["bypass"] == 0, "unexpected wide axis")
        need(report["calls"] == pred["stockCalls"], "evaluation mismatch " + name)
        for k in ("hits", "misses", "bypass"):
            need(report[k] == 0, "counter mismatch " + name + " " + k)
        hashes[name] = [digest(file), phase["numericSha"], phase["numbers"]]
        counts[name] = {k:pred[k] for k in ("roots","leaves","splits","visits","stockCalls")}
        counts[name].update(actual=report["calls"], rowCalls=report["rowCalls"])
        t = {k: int(report[k+"Ns"])/1e9 for k in ("traversal", "row", "seal")}
        t["solve"] = int(phase["ns"])/1e9
        if name != "outside":
            reader = readers[name]
            f = here / (name+"-reader.json")
            result = read(f)
            need(result == reader["result"] and result["status"] == "ok" and result["row"] == status, "reader")
            hashes[name+"-reader"] = [digest(f), reader["numericSha"], reader["numbers"]]
            t["reader"] = int(reader["ns"])/1e9
        times[name] = t
    need(len({by_name[x]["inputsDigest"] for x in ("met", "short", "coarse")}) == 1, "level-3 mismatch")
    return dict(inventory=inventory, hashes=hashes, counts=counts, seconds=times,
                eager_seconds=sum(int(p["totalNs"]) for p in eager)/1e9,
                eager_digests=[p["digest"] for p in eager],
                case_seconds=next(x["duration"] for x in suite["assertionResults"] if x["status"] == "passed")/1000)


def compare(folder, manifest):
    s, n = [review(folder, a, manifest) for a in ("stock", "N3")]
    for key in ("inventory", "hashes", "eager_digests", "counts"):
        need(s[key] == n[key], "parity failed: " + key)
    for key, expected in manifest["oracle"].items():
        need(s[key] == expected, "saved stock mismatch: " + key)
    for name in s["hashes"]:
        need((folder/"stock"/(name+".json")).read_bytes() == (folder/"N3"/(name+".json")).read_bytes(),
             "different bytes: " + name)
    return {"status":"diagnostic-complete", "speed_score":None, "stock":s, "N3":n}


if __name__ == "__main__":
    print(json.dumps(compare(Path(sys.argv[1]), read(Path(__file__).with_name("manifest.json"))), indent=2))
