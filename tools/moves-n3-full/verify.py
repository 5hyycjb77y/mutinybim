"""Check one unfiltered paving file against the frozen C inventory."""
import hashlib
import json
import sys
from pathlib import Path

TEST = "packages/bim-moves/__tests__/pave-chain.test.ts"


def need(ok, label):
    if not ok:
        raise ValueError(label)


def read(p):
    return json.loads(p.read_bytes())


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def review(folder, arm, manifest):
    data = read(folder / arm / "jest.json")
    need(data["success"] is True and data["wasInterrupted"] is False, "Jest terminal status")
    counters = dict(numFailedTestSuites=0, numFailedTests=0, numPassedTestSuites=1,
                    numPassedTests=28, numPendingTests=0, numPendingTestSuites=0,
                    numRuntimeErrorTestSuites=0, numTodoTests=0, numTotalTests=28, numTotalTestSuites=1)
    need(all(data.get(k) == v for k, v in counters.items()), "incomplete file")
    suite, = data["testResults"]
    need(suite["name"].endswith("/" + TEST) and suite["status"] == "passed"
         and not suite.get("message") and not suite.get("failureMessage"), "wrong suite")
    expected = manifest["cases"]
    need(len(expected) == len({c["name"] for c in expected}) == 28 and
         sum(c["assertions"] for c in expected) == 32512, "wrong frozen inventory")
    actual = suite["assertionResults"]
    need([x["fullName"] for x in actual] == [c["name"] for c in expected], "name/order drift")
    durations = {}
    for row, case in zip(actual, expected):
        need(row["status"] == "passed" and row["invocations"] == 1 and not row.get("failing")
             and not row.get("failureMessages") and not row.get("retryReasons"), "failure or retry")
        need(type(row["numPassingAsserts"]) is int and row["numPassingAsserts"] == case["assertions"],
             "assertion drift " + case["name"])
        need(type(row["duration"]) is int and row["duration"] >= 0, "missing timing")
        durations[str(case["line"])] = row["duration"]
    elapsed = suite["endTime"] - suite["startTime"]
    need(elapsed > 0, "missing suite clock")
    return dict(tests=len(actual), assertions=sum(x["numPassingAsserts"] for x in actual),
                file_ms=elapsed, cases_ms=sum(durations.values()), by_line_ms=durations)


def compare(folder, manifest):
    arms = {a:review(folder, a, manifest) for a in ("N3","stock")}
    need(arms["stock"]["file_ms"] > 0 and arms["N3"]["file_ms"] > 0, "missing file timing")
    return dict(status="full-file-complete", **arms)


if __name__ == "__main__":
    print(json.dumps(compare(Path(sys.argv[1]), read(Path(__file__).with_name("manifest.json"))), indent=2))
