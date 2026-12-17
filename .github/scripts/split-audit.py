"""Fork only. Compare the pinned MCP split with its exact parent baseline."""
import hashlib
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

if not __debug__:
    raise SystemExit("Assertions must be enabled")
BASE = "bd29b050b9c8eb1cde5f67dc97f2381861cffa76"
CANDIDATE = "fb39ff9a72bf01bb47d7acdf9e2f41fa5f5f734a"
ROOT = Path.cwd()
MCP = "packages/bim-mcp/__tests__/"
ORIGINAL = MCP + "examples-run.test.ts"
PARTS = [MCP + f"examples-run-starter-part-{n}.test.ts" for n in (1, 2, 3)]
BOUNDARY = sorted(["packages/bim-script/__tests__/stair-flights.test.ts",
                   "packages/bim-sync/__tests__/routing-sync.test.ts"])
HEAVY = [ORIGINAL, "packages/bim-kernel/__tests__/scale-equivalence.test.ts",
         "apps/mutinybim-web/__tests__/assistant-scripts.test.ts"]
GUARD = ("examples: the starter-model check is split without gaps "
         "every example is in exactly one part, and each part has one test file")


def digest(v):
    return hashlib.sha256(json.dumps(v, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def save(name, data):
    out = Path(os.environ["RUNNER_TEMP"]) / "receipts"
    out.mkdir(exist_ok=True)
    (out / (name + ".json")).write_text(json.dumps(data, sort_keys=True, separators=(",", ":")))


def paths(args):
    p = json.loads(run("node", "node_modules/jest/bin/jest.js", "--runInBand", "--listTests",
                       "--json", *args))
    return sorted(str(Path(x).relative_to(ROOT)) for x in p)


def expected_cases(names):
    assert len(names) == len(set(names)) == 67
    expected = {}
    for name in names:
        h = 2166136261
        for byte in name.encode("ascii"):
            h = ((h ^ byte) * 16777619) & 0xffffffff
        title = ("examples: every showcase script runs through the core tools "
                 + name + " also runs on a new model, using the Level 1 it starts with")
        expected[digest(title)] = PARTS[h % 3]
    assert Counter(expected.values()) == dict(zip(PARTS, [26, 22, 19]))
    return expected


def check_plan(plan):
    for arm in "AB":
        inventory = plan[arm]
        assert len(inventory) == len(set(inventory))
        assert sorted(plan[arm+"1"] + plan[arm+"2"]) == inventory
        assert all(path in plan[arm+"2"] for path in HEAVY)
    assert not set(PARTS).intersection(plan["A"])
    assert sorted(plan["A"] + PARTS) == plan["B"]
    assert set(PARTS) <= set(plan["B1"])
    assert sorted(set(plan["A1"]) - set(plan["B1"])) == BOUNDARY
    assert sorted(plan["A2"] + BOUNDARY) == plan["B2"]
    expected_cases(plan["names"])


def check_source(arm):
    assert run("git", "rev-parse", "HEAD") == (BASE if arm == "A" else CANDIDATE)
    assert run("node", "--version") == "v22.23.5"
    assert run("node", "node_modules/jest/bin/jest.js", "--version") == "30.5.2"


def discover():
    changed = run("git", "diff", "--name-only", BASE, CANDIDATE).splitlines()
    assert sorted(changed) == sorted([ORIGINAL, MCP+"fixtures/examples-starter.ts"] + PARTS)
    assert run("git", "rev-parse", CANDIDATE+"^^") == BASE
    plan = {"names": sorted(p.stem for p in Path("packages/bim-script/examples").glob("*.ts"))}
    for arm in "AB":
        if arm == "B":
            run("git", "switch", "--detach", CANDIDATE)
        check_source(arm)
        assert not run("git", "status", "--porcelain", "--untracked-files=no")
        plan[arm] = paths([])
        for shard in "12":
            plan[arm+shard] = paths(["--shard="+shard+"/2"])
    check_plan(plan)
    print("Path counts", {k:len(v) for k,v in plan.items()}, "unchanged files moving to shard 2", BOUNDARY)
    save("inventory", plan)


def collect():
    name = os.environ["LABEL"]
    check_source(name.split("-")[1])
    data = json.loads((Path(os.environ["RUNNER_TEMP"]) / "ci-artifacts/jest-results.json").read_text())
    suites = {}
    for suite in data["testResults"]:
        path = str(Path(suite["name"]).relative_to(ROOT))
        assert path not in suites
        rows = []
        for case in suite["assertionResults"]:
            rows.append([digest(case["fullName"]), case["status"], case["numPassingAsserts"],
                         case["invocations"], case.get("location")])
        suites[path] = {"status": suite["status"], "count": len(rows),
                        "cases": digest(sorted(rows, key=lambda x: json.dumps(x, sort_keys=True))),
                        "ms": suite["endTime"] - suite["startTime"]}
        if path in [ORIGINAL] + PARTS:
            suites[path]["rows"] = rows
    totals = {k: v for k, v in data.items() if k.startswith("num") and isinstance(v, int)}
    assert len(suites) == data["numTotalTestSuites"]
    assert sum(i["count"] for i in suites.values()) == data["numTotalTests"]
    save(name, {"source": run("git", "rev-parse", "HEAD"), "label": name, "sha": os.environ["GITHUB_SHA"],
                "run": os.environ["GITHUB_RUN_ID"], "attempt": os.environ["GITHUB_RUN_ATTEMPT"],
                "node": run("node", "--version"), "jest": "30.5.2",
                "success": data["success"] and not data["wasInterrupted"], "totals": totals,
                "suites": suites, "snapshots": {k: v for k, v in data["snapshot"].items()
                                                if isinstance(v, (bool, int))}})
    print(name, totals)


def normalize(combined, arm, expected):
    paths_here = [ORIGINAL] + (PARTS if arm == "B" else [])
    original_rows, seen, guard = [], Counter(), 0
    for path in paths_here:
        row = combined.pop(path)
        assert row["status"] == "passed", path
        assert row["count"] == len(row["rows"])
        assert row["cases"] == digest(sorted(row["rows"], key=lambda x: json.dumps(x, sort_keys=True)))
        for case, status, assertions, invocations, location in row["rows"]:
            if case == digest(GUARD):
                assert arm == "B" and path == PARTS[0] and status == "passed"
                assert assertions == 5 and invocations == 1
                guard += 1
                continue
            if case in expected:
                assert path == (ORIGINAL if arm == "A" else expected[case]), (path,case)
                assert (status, assertions, invocations) == ("passed", 1, 1)
                seen[case] += 1
                location = None  # this declaration moved into the shared fixture
            else:
                assert path == ORIGINAL
                if arm == "B" and location and location["line"] >= 69:
                    location = dict(location, line=location["line"]+6)
            original_rows.append([case, status, assertions, invocations, location])
    assert seen == Counter(expected.keys()) and guard == int(arm == "B")
    normalized = {k: [r["status"], r["count"], r["cases"]] for k,r in combined.items()}
    normalized[ORIGINAL] = sorted(original_rows, key=lambda x: json.dumps(x, sort_keys=True))
    return normalized


def audit(folder):
    plan = json.loads((folder / "inventory.json").read_text())
    check_plan(plan)
    expected = expected_cases(plan["names"])
    reference, context, raw = None, set(), {}
    for key in ("p1-A", "p1-B", "p2-B", "p2-A"):
        arm = key[-1]
        combined, totals, snaps = {}, Counter(), Counter()
        for shard in "12":
            label = key + "-" + shard
            record = json.loads((folder / (label+".json")).read_text())
            assert record["label"] == label and record["success"] and record["attempt"] == "1"
            assert record["source"] == (BASE if arm == "A" else CANDIDATE)
            context.add(tuple(record[k] for k in ("run", "attempt", "sha", "node", "jest")))
            assert sorted(record["suites"]) == plan[arm+shard], label
            assert not combined.keys() & record["suites"].keys()
            combined.update(record["suites"])
            totals.update(record["totals"])
            snaps.update(record["snapshots"])
        assert sorted(combined) == plan[arm]
        assert len(combined) == totals["numTotalTestSuites"]
        assert sum(row["count"] for row in combined.values()) == totals["numTotalTests"]
        fingerprint = {k: [r["status"], r["count"], r["cases"]] for k,r in combined.items()}
        assert raw.setdefault(arm, fingerprint) == fingerprint, "Repeated arm changed"
        canonical = normalize(combined, arm, expected)
        print(key, dict(totals), "normalized cases", digest(canonical))
        if arm == "B":
            for k in ("numTotalTests", "numPassedTests"):
                totals[k] -= 1
            for k in ("numTotalTestSuites", "numPassedTestSuites"):
                totals[k] -= 3
        if reference is None:
            reference = canonical, totals, snaps
        assert reference[0] == canonical, [k for k in canonical if canonical[k] != reference[0][k]][:20]
        assert reference[1:] == (totals, snaps), (totals, snaps)
    assert len(context) == 1
    print("All original cases matched. Each split arm added one passing guard and three suites.")


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "discover":
        discover()
    elif mode == "collect":
        collect()
    elif mode == "audit":
        audit(Path(sys.argv[2]))
    else:
        raise SystemExit("Unknown operation")
