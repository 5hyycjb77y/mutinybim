#!/usr/bin/env python3
"""Compare every gate door and seeded synthetic cases through the public lint entry."""
from argparse import ArgumentParser
from collections import Counter, defaultdict
from itertools import combinations
import json
from pathlib import Path
import subprocess

from classify import CATEGORIES, classify, tally
from corpus import corpus, fixture_case, mutate
from twin import SEVERITIES, evaluate

TOOL = Path(__file__).resolve().parent
ROOT = TOOL.parent.parent


def node(mode, cases=None):
    result = subprocess.run(
        ["node", str(ROOT / "node_modules/tsx/dist/cli.mjs"), str(TOOL / "driver.ts"), mode],
        input=json.dumps(cases, allow_nan=False) if cases is not None else None,
        capture_output=True, text=True, check=False, cwd=ROOT,
    )
    if result.returncode:
        raise SystemExit(f"Node driver {mode} failed ({result.returncode})\n{result.stderr}")
    return json.loads(result.stdout)


def signatures(findings):
    return Counter((f["rule"], f["severity"], f["id"]) for f in findings)


def discrepancy(case_id, changes, expected, actual, error=None):
    if expected == actual and error is None:
        return None
    return {
        "case": case_id, "changes": changes,
        "twin_only": sorted((expected - actual).elements()),
        "add_on_only": sorted((actual - expected).elements()),
        "add_on_error": error,
    }



def delta_items(diff):
    if diff is None:
        return Counter()
    items = Counter((side, *finding) for side in ("twin_only", "add_on_only") for finding in diff[side])
    if diff["add_on_error"] is not None:
        items[("add_on_error", diff["add_on_error"])] += 1
    return items


def minimize(base, bank, diffs):
    """Find a smallest reproducing subset of each generated case's mutations."""
    generated = [diff for diff in diffs if diff["changes"]]
    subsets = {}
    for diff in generated:
        labels = tuple(sorted(diff["changes"]))
        subsets[diff["case"]] = [choice for size in range(len(labels) + 1)
                                 for choice in combinations(labels, size)]
    unique = sorted({choice for choices in subsets.values() for choice in choices})
    cases = [mutate(base, bank, choice, str(index)) for index, choice in enumerate(unique)]
    outputs = node("cases", cases)
    if [out["id"] for out in outputs] != [case["id"] for case in cases]:
        raise SystemExit("Invalid driver response while minimizing differences.")
    observed = {
        choice: delta_items(discrepancy(case["id"], choice, evaluate(case),
                                     signatures(output.get("findings", [])), output.get("error")))
        for choice, case, output in zip(unique, cases, outputs, strict=True)
    }
    counts = Counter()
    for diff in generated:
        for item, count in delta_items(diff).items():
            witness = next(choice for choice in subsets[diff["case"]] if observed[choice][item] >= count)
            counts[(witness, item)] += 1
            family = classify(witness, item)
            diff.setdefault("minimal_differences", []).append({
                "changes": witness, "difference": item, "family": family, "disposition": CATEGORIES.get(family),
            })
    return [{"changes": choice, "difference": item, "cases": count}
            for (choice, item), count in sorted(counts.items())]


def verdict(counter):
    if not counter:
        return "clean"
    return max((severity for _, severity, _ in counter), key=["info", "warning", "error"].index)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=lambda value: int(value, 0), default=0x437)
    parser.add_argument("--count", type=int, default=4096, help="number of random cases, plus fixed cases")
    parser.add_argument("--replay", action="append", help="run only named generated cases (repeatable)")
    parser.add_argument("--mutate", action="append", help="replay one door with these mutation labels")
    parser.add_argument("--minimize", action="store_true", help="attach minimum reproducing subsets to JSON")
    parser.add_argument("--json", type=Path, help="write summary and every discrepancy")
    args = parser.parse_args()
    if args.count < 0:
        parser.error("--count must be nonnegative")

    fixtures = node("fixtures")
    base, bank, planned = corpus(fixtures, args.seed, args.count)
    if args.replay and args.mutate:
        parser.error("--replay and --mutate are mutually exclusive")
    if args.minimize and not args.json:
        parser.error("--minimize requires --json")
    replay = bool(args.replay or args.mutate)
    if args.mutate:
        for name in args.mutate:
            if name not in bank:
                parser.error(f"unknown mutation {name!r}")
        planned = {"+".join(args.mutate): tuple(args.mutate)}
    elif args.replay:
        for name in args.replay:
            if name not in planned:
                parser.error(f"unknown case {name!r}")
        planned = {name: planned[name] for name in args.replay}
    cases = [mutate(base, bank, labels, name) for name, labels in planned.items()]
    outputs = node("cases", cases)
    if [out["id"] for out in outputs] != list(planned):
        raise SystemExit("Node driver returned missing, duplicate or reordered case IDs.")

    diffs = []
    verdict_diffs = 0
    fixture_failures = []
    coverage = {"twin": set(), "add_on": set()}
    if not replay:
        fixture_findings = defaultdict(list)
        fixture_ids = {door["id"] for door in fixtures["doors"]}
        for finding in node("gate"):
            owners = fixture_ids.intersection(finding["elementIds"])
            if len(owners) != 1:
                raise SystemExit(f"Expected one fixture owner for {finding['id']}.")
            fixture_findings[owners.pop()].append(finding)
        for door in fixtures["doors"]:
            expected = evaluate(fixture_case(door, fixtures), door["id"], door["wallId"])
            actual = signatures(fixture_findings[door["id"]])
            oracle = [door["expected"]] if door["expected"] else []
            twin_rules = sorted(rule for rule, _, _ in expected.elements())
            add_on_rules = sorted(rule for rule, _, _ in actual.elements())
            if twin_rules != oracle or add_on_rules != oracle:
                fixture_failures.append({"case": door["id"], "fixture": oracle,
                                         "twin": twin_rules, "add_on": add_on_rules})
            diff = discrepancy(door["id"], (), expected, actual)
            if diff:
                diffs.append(diff)
            verdict_diffs += verdict(expected) != verdict(actual)
            coverage["twin"].update(twin_rules)
            coverage["add_on"].update(add_on_rules)

    for case, output in zip(cases, outputs, strict=True):
        expected, actual = evaluate(case), signatures(output.get("findings", []))
        diff = discrepancy(case["id"], planned[case["id"]], expected, actual, output.get("error"))
        if case["id"] == "baseline" and (diff or expected):
            raise SystemExit(f"Both sides must be clean on the generated baseline: {diff}")
        if diff:
            diffs.append(diff)
        verdict_diffs += output.get("error") is not None or verdict(expected) != verdict(actual)
        coverage["twin"].update(rule for rule, _, _ in expected)
        coverage["add_on"].update(rule for rule, _, _ in actual)
        if replay:
            print(json.dumps({"input": case, "twin": sorted(expected.elements()), **output}, indent=2))

    summary = {
        "seed": args.seed, "fixture_doors": 0 if replay else len(fixtures["doors"]),
        "generated_cases": len(cases), "disagreeing_cases": len(diffs), "verdict_differences": verdict_diffs,
        "driver_errors": sum(diff["add_on_error"] is not None for diff in diffs),
        "expected_fixture_failures": fixture_failures,
        "rules_observed": {side: sorted(ids) for side, ids in coverage.items()},
    }
    if not replay:
        all_rules = {f"openings.{name}" for name in SEVERITIES}
        if any(ids != all_rules for ids in coverage.values()):
            raise SystemExit(f"Expected coverage of all {len(all_rules)} rule IDs on both sides.")
    if args.json:
        result = {"summary": summary, "differences": diffs}
        if args.minimize:
            witnesses = minimize(base, bank, diffs)
            result["minimal_differences"] = witnesses
            summary["classified_difference_counts"] = tally(witnesses)
            summary["unclassified_witnesses"] = sum(witness["family"] is None for witness in witnesses)
        args.json.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(summary, indent=2))
    return int(bool(diffs or fixture_failures))


if __name__ == "__main__":
    raise SystemExit(main())
