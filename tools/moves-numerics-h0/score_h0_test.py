"""H0 hosted private-proposal scorer controls; run only in the authorized job."""
import argparse
import copy
import importlib.util
import json
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("h0_fixed_scorer", Path(__file__).with_name("score_h0.py"))
q = importlib.util.module_from_spec(spec)
spec.loader.exec_module(q)


def run_checks(directory, manifest, head, run_id):
    r, m, md, observe = q.read_inputs(directory, manifest)
    q.validation(r, m, md, head, run_id, observe, True)
    failures = {}

    def reject(name, expected, mutate=None, raw_mutate=None, missing=None):
        subject = copy.deepcopy(r)
        if mutate:
            mutate(subject)

        def supply(name):
            if name == missing:
                raise q.Rejected("missing-or-oversize-artifact:" + name)
            b = observe(name)
            if raw_mutate and name == raw_mutate[0]:
                data = q.as_json(b)
                raw_mutate[1](data)
                return json.dumps(data).encode()
            return b

        try:
            q.validation(subject, m, md, head, run_id, supply, True)
        except q.Rejected as e:
            if str(e) != expected:
                raise AssertionError(f"{name} failed for wrong reason: {e}") from e
            failures[name] = str(e)
        else:
            raise AssertionError(f"{name} unexpectedly qualified")

    reject("interrupted receipt called done", "terminal", lambda x: x["terminal"].update(state="hold"))
    reject("wrong application pin", "wrong-base", lambda x: x["application"].update(commit="0" * 40))
    reject("different branch", "wrong-ref-or-run", lambda x: x["run"].update(ref="refs/heads/main"))
    reject("rerun", "wrong-ref-or-run", lambda x: x["run"].update(attempt=2))
    reject("candidate bypass", "wrong-arm-transform:n-cold", lambda x: x["runs"]["n-cold"].update(
        transforms=copy.deepcopy(x["runs"]["s-cold"]["transforms"])))
    reject("dropped assertion", "assertion-count:n-cold", raw_mutate=("n-cold.jest.json", lambda j: j["testResults"][0]
           ["assertionResults"][0].update(numPassingAsserts=6)))

    def duplicated(j):
        rows = j["testResults"][0]["assertionResults"]
        rows[0] = copy.deepcopy(rows[1])

    reject("duplicate and missing case preserve row count", "case-identity:n-cold", raw_mutate=("n-cold.jest.json", duplicated))
    reject("missing raw receipt", "missing-or-oversize-artifact:n-cold.observed.json", missing="n-cold.observed.json")
    reject("interrupted Jest", "jest-terminal:n-cold", raw_mutate=("n-cold.jest.json", lambda j: j.update(wasInterrupted=True)))
    reject("peer witness replay missing", "witness-cross-read:n-cold", raw_mutate=("n-cold.observed.json", lambda j:
           j["observed"].update(peerSha256="0" * 64)))
    reject("repeat silently uses other arm cache", "wrong-run-identity:n-repeat", lambda x:
           x["runs"]["n-repeat"].update(cache=x["runs"]["s-cold"]["cache"]))
    reject("false Q release", "q-trip", raw_mutate=("Q-public-trip.json", lambda j: j.update(heldBackInputsUsed=True)))
    print(json.dumps({"negative_controls_rejected": failures, "synthetic_mutation_source": "actual H0 receipt copy (not product)"},
                     sort_keys=True))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--receipt-test", required=True, type=Path)
    q.options(parser)
    args = parser.parse_args()
    try:
        run_checks(args.receipt_test, args.manifest, args.head, args.run_id)
    except Exception as e:
        print(f"H0 scorer negative control failed: {e}", file=sys.stderr)
        sys.exit(1)
