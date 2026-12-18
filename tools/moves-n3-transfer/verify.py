"""Score one full, unfiltered N3 comparison against the frozen C case inventory."""
import hashlib
import json
import sys
from pathlib import Path

TARGETS = {
    "front-trailer": ("move-vehicle-front-trailer.test.ts", "path-witness.ts", 4, 20),
    "diaphragm": ("diaphragm.test.ts", "diaphragm-witness.ts", 48, 112),
}


def need(ok, label):
    if not ok:
        raise ValueError(label)


def read(p):
    return json.loads(p.read_bytes())


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def selection(manifest, suite):
    need(suite in TARGETS and set(manifest["suites"]) == set(TARGETS), "unknown suite")
    file, witness, count, assertions = TARGETS[suite]
    spec = manifest["suites"][suite]
    need(spec["test"] == "packages/bim-moves/__tests__/" + file and
         spec["module"] == "packages/bim-moves/src/geometry/" + witness, "wrong path or witness")
    cases = spec["cases"]
    need(len(cases) == len({c["name"] for c in cases}) == count and
         sum(c["assertions"] for c in cases) == assertions, "invalid case inventory")
    return spec


def review(folder, arm, manifest, suite):
    spec = selection(manifest, suite)
    expected = spec["cases"]
    count = len(expected)
    data = read(folder / arm / "jest.json")
    need(data["success"] is True and data["wasInterrupted"] is False, "Jest terminal status")
    counters = dict(numFailedTestSuites=0, numFailedTests=0, numPassedTestSuites=1,
                    numPassedTests=count, numPendingTests=0, numPendingTestSuites=0,
                    numRuntimeErrorTestSuites=0, numTodoTests=0, numTotalTests=count, numTotalTestSuites=1)
    need(all(data.get(k) == v for k, v in counters.items()), "incomplete file")
    result, = data["testResults"]
    need(result["name"].endswith("/" + spec["test"]) and result["status"] == "passed"
         and not result.get("message") and not result.get("failureMessage"), "wrong suite")
    rows = result["assertionResults"]
    need([x["fullName"] for x in rows] == [c["name"] for c in expected], "name/order drift")
    durations = {}
    for row, case in zip(rows, expected):
        need(row["status"] == "passed" and row["invocations"] == 1 and not row.get("failing")
             and not row.get("failureMessages") and not row.get("retryReasons")
             and not row.get("retryMessages"), "failure or retry")
        need(type(row["numPassingAsserts"]) is int and row["numPassingAsserts"] == case["assertions"],
             "assertion drift " + case["name"])
        need(type(row["duration"]) is int and row["duration"] >= 0, "missing timing")
        # A parameterized test can register several distinct cases at one source line.
        durations[case["name"]] = row["duration"]
    elapsed = result["endTime"] - result["startTime"]
    need(elapsed > 0, "missing file timing")
    return dict(tests=len(rows), assertions=sum(x["numPassingAsserts"] for x in rows),
                file_ms=elapsed, cases_ms=sum(durations.values()), by_name_ms=durations)


def compare(folder, manifest, suite):
    spec = selection(manifest, suite)
    record = read(folder / "receipt.json")
    need(record["suite"] == suite and record["order"] == ["N3", "stock"], "wrong suite/order")
    need(record["trees"] == manifest["trees"] and record["base"] == manifest["base"], "tree drift")
    need(list(record["steps"]) == ["N3-install","N3-file","stock-install","stock-file"], "wrong steps")
    need(all(x["exit"] == 0 and not x["timeout"] for x in record["steps"].values()), "failed step")
    arms = {}
    for arm in record["order"]:
        need(record[arm + "_runtime"] == "22.23.5 30.5.2", "runtime drift")
        transformed = record[arm + "_transforms"]
        need(set(transformed) == {spec["module"]}, "wrong transform")
        proof = transformed[spec["module"]]
        need(proof["captures"] == int(arm == "N3") and
             proof["source_sha256"] == spec["module_sha256"][arm], "wrong bindings")
        arms[arm] = review(folder, arm, manifest, suite)
        arms[arm]["command_s"] = record["steps"][arm + "-file"]["wall_s"]
        need(arms[arm]["command_s"] > 0, "missing command time")
    return dict(status="full-file-complete", suite=suite, **arms)


if __name__ == "__main__":
    root = Path(sys.argv[1])
    print(json.dumps(compare(root, read(Path(__file__).with_name("manifest.json")), sys.argv[2]), indent=2))
