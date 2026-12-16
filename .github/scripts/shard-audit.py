"""Fork diagnostic. Keep identical, complete discovery and outcome records for every arm."""
import hashlib
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

if not __debug__:
    raise SystemExit("Assertions must be enabled")
BASE = "655883284a83d4a9bedc878fc1791bcdfab18d3e"
CANDIDATE = "e3dc8d2f878a0dfad8ff00d4b609bf1fdfaaaf9b"
KERNEL = "packages/bim-kernel/__tests__/scale-equivalence.test.ts"
HEAVY = [KERNEL, "packages/bim-mcp/__tests__/examples-run.test.ts",
         "apps/mutinybim-web/__tests__/assistant-scripts.test.ts"]
EXTRA = "--testSequencer=./tools/jest/ci-sequencer.cjs"
ROOT = Path.cwd()


def digest(v):
    return hashlib.sha256(json.dumps(v, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def check_source():
    assert run("git", "rev-parse", "HEAD") == CANDIDATE
    assert run("git", "rev-parse", "HEAD^") == BASE
    assert not run("git", "status", "--porcelain")
    assert run("node", "--version") == "v22.23.5"
    assert run("node", "node_modules/jest/bin/jest.js", "--version") == "30.5.2"


def save(name, data):
    out = Path(os.environ["RUNNER_TEMP"]) / "receipts"
    out.mkdir(exist_ok=True)
    (out / (name + ".json")).write_text(json.dumps(data, sort_keys=True, separators=(",", ":")))


def paths(args):
    p = json.loads(run("node", "node_modules/jest/bin/jest.js", "--runInBand", "--listTests",
                       "--json", *args))
    return sorted(str(Path(x).relative_to(ROOT)) for x in p)


def discover():
    check_source()
    all_tests = paths([])
    assert len(all_tests) == len(set(all_tests)) and all(t in all_tests for t in HEAVY)
    plan = {"all": all_tests}
    for arm in "AB":
        for shard in "12":
            plan[arm + shard] = paths(["--shard=" + shard + "/2"] + ([EXTRA] if arm == "B" else []))
        assert sorted(plan[arm+"1"] + plan[arm+"2"]) == all_tests
    assert all(t in plan["A2"] for t in HEAVY), "The original collision is absent"
    assert sorted(plan["A1"] + [KERNEL]) == plan["B1"]
    assert sorted(plan["B2"] + [KERNEL]) == plan["A2"]
    print("Path counts", {k: len(v) for k, v in plan.items()}, "union", digest(all_tests))
    save("inventory", plan)


def collect():
    name = os.environ["LABEL"]
    data = json.loads((Path(os.environ["RUNNER_TEMP"]) / "ci-artifacts/jest-results.json").read_text())
    suites = {}
    for suite in data["testResults"]:
        path = str(Path(suite["name"]).relative_to(ROOT))
        assert path not in suites
        rows = []
        for case in suite["assertionResults"]:
            rows.append([digest(case["fullName"]), case["status"], case.get("numPassingAsserts"),
                         case.get("invocations"), case.get("location")])
        suites[path] = {"status": suite["status"], "count": len(rows),
                        "cases": digest(sorted(rows, key=lambda x: json.dumps(x, sort_keys=True))),
                        "ms": suite["endTime"] - suite["startTime"]}
    totals = {k: v for k, v in data.items() if k.startswith("num") and isinstance(v, int)}
    assert len(suites) == data["numTotalTestSuites"]
    assert sum(i["count"] for i in suites.values()) == data["numTotalTests"]
    save(name, {"candidate": CANDIDATE, "label": name, "sha": os.environ["GITHUB_SHA"],
                "run": os.environ["GITHUB_RUN_ID"], "attempt": os.environ["GITHUB_RUN_ATTEMPT"],
                "node": run("node", "--version"), "jest": "30.5.2",
                "success": data["success"] and not data["wasInterrupted"], "totals": totals,
                "suites": suites, "snapshots": {k: v for k, v in data["snapshot"].items()
                                                if isinstance(v, (bool, int))}})
    print(name, totals)


def audit(folder, count):
    plan = json.loads((folder / "inventory.json").read_text())
    assert len(set(plan["all"])) == len(plan["all"])
    assert sorted(plan["A1"] + [KERNEL]) == plan["B1"] and sorted(plan["B2"] + [KERNEL]) == plan["A2"]
    assert all(t in plan["A2"] for t in HEAVY)
    reference = None
    context = set()
    differences = []
    for i in range(1, count + 1):
        for arm in "AB":
            combined, totals, snaps = {}, Counter(), Counter()
            for shard in "12":
                key = f"p{i}-{arm}-{shard}"
                record = json.loads((folder / (key + ".json")).read_text())
                assert record["label"] == key and record["candidate"] == CANDIDATE and record["success"]
                context.add(tuple(record[k] for k in ("run", "attempt", "sha", "node", "jest")))
                assert sorted(record["suites"]) == plan[arm+shard], key
                totals.update(record["totals"])
                snaps.update(record["snapshots"])
                for path, row in record["suites"].items():
                    assert path not in combined, path
                    combined[path] = [row["status"], row["count"], row["cases"]]
            assert sorted(combined) == plan["all"]
            print(i, arm, dict(totals), "outcome digest", digest(combined))
            if reference is None:
                reference = combined, totals, snaps
            differences.extend((i, arm, k) for k in combined if reference[0][k] != combined[k])
            if reference[1:] != (totals, snaps):
                differences.append((i, arm, "totals/snapshots"))
    assert len(context) == 1
    assert not differences, differences[:30]
    print("Combined inventory and outcomes match.")


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "discover":
        discover()
    elif mode == "collect":
        collect()
    elif mode == "audit":
        audit(Path(sys.argv[2]), int(sys.argv[3]))
    else:
        raise SystemExit("Unknown operation")
