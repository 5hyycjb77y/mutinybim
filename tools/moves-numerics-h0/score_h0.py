"""Fail-closed H0-only scorer. Never returns a timing, admission, or product verdict."""
import argparse
import hashlib
import json
import math
import re
import sys
from pathlib import Path

BASE = "14daf3c5d1379132c1ce0ade5710247b84f1003f"
TREE = "2f26095519d68f49f99fb5ded8878b2850e50769"
LOCK = "e9fb2b120c34561c2e76ec730a3b59b6ab9c1c93"
REF = "refs/heads/codex/moves-numerics-h0-v2"
REPO = "5hyycjb77y/mutinybim"
DIR = "packages/bim-moves/__tests__/"
PATH = DIR + "h0-qualification-sentinel.test.js"
COLLISION = DIR + "h0-qualification-collision.js"
ANCESTRY = ["H0 public qualification"]
N = "native reader arithmetic and IEEE edges"
P = "one cell generated and independently read or refused"
U = "unrelated module keeps its local Infinity"
F = "reduced separate-copy protocol stays lazy and detaches nested edits"
COUNTS = {N: 7, P: 9, U: 2, F: 5}
CAPTURE = re.compile(r"const\s*\{\s*Math\s*,\s*Number\s*,\s*Infinity\s*\}\s*=\s*globalThis")
FAIL_TEXT = {
    "fault": (U, r"Expected:\s*41[\s\S]*?Received:\s*40"),
    "drop": (U, r"Expected two assertions to be called but received one assertion call"),
    "eager": (F, r"Expected:\s*0[\s\S]*?Received:\s*1"),
}


class Rejected(Exception):
    pass


def need(ok, fault):
    if not ok:
        raise Rejected(fault)


def hexstr(s, n):
    return isinstance(s, str) and re.fullmatch("[0-9a-f]{" + str(n) + "}", s) is not None


def digest(b):
    return hashlib.sha256(b).hexdigest()


def load_bounded(path):
    need(path.is_file() and not path.is_symlink() and path.stat().st_size <= 96_000, "missing-or-oversize-artifact:" + path.name)
    return path.read_bytes()


def pairs(items):
    obj = {}
    for k, v in items:
        need(k not in obj, "duplicate-json-key:" + k)
        obj[k] = v
    return obj


def invalid_constant(_):
    raise Rejected("nonfinite-json")


def as_json(b):
    return json.loads(b, object_pairs_hook=pairs, parse_constant=invalid_constant)


def host_checks(r, m, manifest_sha, head, run_id, host_preflight):
    need(r["version"] == "moves-numerics-h0-v1" and r["qualification_only"] is True and
         r["benchmarks"] == "not-run" and r["blind_inputs"] == "not-produced-or-staged", "wrong-scope")
    completed = r["terminal"]["state"] == "qualified"
    need(completed or (host_preflight and r["terminal"]["state"] == "qualification-ready-to-score"), "terminal")
    need(hexstr(head, 40) and re.fullmatch(r"[1-9][0-9]{0,19}", run_id) and r["run"] == {
         "id": run_id, "attempt": 1, "sha": head, "ref": REF, "repository": REPO,
         "workflow": ".github/workflows/cli-login.yml", "event": "workflow_dispatch", "runner": "github-hosted",
    }, "wrong-ref-or-run")
    need(r["application"] == m["application"] == {"commit": BASE, "tree": TREE, "lock_blob": LOCK}, "wrong-base")
    need(r["manifest_sha256"] == manifest_sha and hexstr(r["workflow_file_sha256"], 64), "wrong-manifest")
    phases = r["checks"]
    need(all(phases.get(k) is True for k in ("exact_app_and_workflow_payload", "same_base_noop_and_patch_order",
                                             "S_clean_install", "N_clean_install", "q_public_trip_complete",
                                             "stock_mislabeled_n_rejected")), "missing-required-control")
    if completed:
        need(phases.get("scorer_negative_controls") is True and
             r["steps"]["strict-score"]["status"] == "exited" and r["steps"]["strict-score"]["exit"] == 0,
             "strict-score-not-completed")
    for a in ("S", "N"):
        need(phases.get(a + "_discovery") == [PATH], "wrong-discovery")
    host = r["host"]
    need(host["budget"] == "relative" and host["workers"] == "in-band (qualification only)" and
         all(isinstance(host[k], str) and host[k] for k in ("platform", "image", "image_version", "arch", "host_memory", "cache_policy", "warmup"))
         and type(host["cpu_affinity"]) is int and host["cpu_affinity"] > 0
         and host["node_options"] is None and host["uv_threadpool_size"] is None
         and host["numerical_modules"] == list(m["numerical_sources"]), "host-identity")
    for a in ("S", "N"):
        need(host["arm_versions"][a] == {"node": "22.23.5", "jest": "30.5.2", "controls": {
             k: m["unchanged_controls"][k] for k in ("jest.config.cjs", "tools/jest/esbuild-transform.cjs")}}, "wrong-runtime")
    mats = r["materialization"]
    need(set(mats) == {"S", "N", "F", "NF", "FN"} and mats["S"]["tree"] == TREE and mats["NF"] == mats["FN"],
         "materialization-order")
    for a, o in mats.items():
        expected = (list(m["numerical_sources"]) if "N" in a else []) + ([m["fixture_path"]] if "F" in a else [])
        need(o["paths"] == sorted(expected) and o["lock_blob"] == LOCK and hexstr(o["tree"], 40)
             and (a == "S" or o["tree"] != TREE), "wrong-arm-tree")
    need(len({mats[a]["tree"] for a in ("S", "N", "F", "NF")}) == 4, "arm-trees-not-distinct")
    need(r["checks"]["S_discovery"] == r["checks"]["N_discovery"] == [PATH], "wrong-target-discovery")


def validate_q(q):
    need(q["schema"] == "moves-q-trip-results/1" and q["synthetic"] is q["goodParity"] is q["goodClean"] is True and
         q["heldBackInputsUsed"] is False and q["eligibleForSpeedScoring"] is False and q["matchedFailureRemainsOpen"] is True, "q-trip")
    expected = {"case-identity", "assertions", "witness-dimension", "witness-raw-numeric", "reader-invocation", "terminal",
                "witness-bytes", "pair", "target-failure", "case-status", "coverage", "reader-mutation"}
    tests = q["negativeControls"]
    need(len(tests) == 13 and len({t["control"] for t in tests}) == 13 and {t["expectedFailure"] for t in tests} == expected and
         all(t["expectedFailure"] == t["observed"]["code"] for t in tests), "q-trip-missing-negative")


def inspect_raw(raw, spec, run):
    label = spec["id"]
    fault = spec.get("reject")
    test_results = raw["testResults"]
    need(len(test_results) == 1 and test_results[0]["name"] == run["test_path"]
         and run["test_path"].endswith("/" + PATH), "test-path:" + label)
    file = test_results[0]
    need(raw["wasInterrupted"] is False and raw["numRuntimeErrorTestSuites"] == 0 and
         raw["numTotalTestSuites"] == 1 and type(raw["success"]) is bool and raw["success"] is (fault is None) and
         file["status"] == ("failed" if fault else "focused" if spec.get("filter") else "passed"),
         "jest-terminal:" + label)
    results = file["assertionResults"]
    need(len(results) == len(COUNTS) and raw["numTotalTests"] == len(COUNTS), "inventory-size:" + label)
    expected_by_case = {t: ("pending" if spec.get("filter") not in (None, ANCESTRY[0] + " " + t) else "passed")
                        for t in COUNTS}
    if fault:
        target, marker = FAIL_TEXT[fault]
        expected_by_case[target] = "failed"
    counts = dict.fromkeys(("failed", "passed", "pending"), 0)
    seen = set()
    for row in results:
        t = row["title"]
        identity = ANCESTRY[0] + " " + t
        need(t not in seen and t in COUNTS and row["ancestorTitles"] == ANCESTRY and row["fullName"] == identity and
             type(row["location"]["line"]) is int and row["location"]["line"] > 0, "case-identity:" + label)
        seen.add(t)
        s = row["status"]
        need(s == expected_by_case[t], "case-status:" + label)
        counts[s] += 1
        if s == "passed":
            need(type(row["numPassingAsserts"]) is int and row["numPassingAsserts"] == COUNTS[t] and
                 row["failureMessages"] == [], "assertion-count:" + label)
        elif s == "failed":
            msg = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", "\n".join(row["failureMessages"]))
            need(t == target and re.search(marker, msg), "wrong-fault:" + label)
    need([counts[k] for k in ("failed", "passed", "pending")] == [raw[k] for k in
         ("numFailedTests", "numPassedTests", "numPendingTests")], "jest-summary:" + label)
    need(raw["numTodoTests"] == 0 and raw["snapshot"]["total"] == 0, "extra-contract:" + label)


def validation(r, m, manifest_sha, head, run_id, artifacts, host_preflight=False):
    host_checks(r, m, manifest_sha, head, run_id, host_preflight)
    validate_q(as_json(artifacts("Q-public-trip.json")))
    observations, witness = {}, {}
    expected = {s["id"] for s in m["runs"]}
    need(set(r["runs"]) == expected, "missing-or-extra-run")
    prior_start = -1
    group_ids, node_ids = set(), set()
    for spec in m["runs"]:
        label, arm = spec["id"], spec["arm"]
        phase = spec["phase"]
        run = r["runs"][label]
        clock = r["steps"][label]
        exp = 1 if spec.get("reject") else 0
        for key in ("start_s", "wall_s", "budget_s"):
            need(type(clock[key]) in (int, float) and math.isfinite(clock[key]) and clock[key] >= 0, "invalid-clock:" + label)
        need(clock["status"] == "exited" and clock["exit"] == run["exit"] == exp and clock["start_s"] > prior_start and
             clock["wall_s"] > 0 and clock["wall_s"] <= clock["budget_s"] + 2, "process-terminal:" + label)
        need(run["arm"] == arm and run["phase"] == phase and run["cache"] == spec["cache"] and
             run["peer"] == spec.get("peer") and run["filter"] == spec.get("filter"), "wrong-run-identity:" + label)
        prior_start = clock["start_s"]
        pid = clock["process_group_owner_pid"]
        need(type(pid) is int and pid > 0 and pid not in group_ids, "reused-process-group:" + label)
        group_ids.add(pid)
        resource = clock["resources"]
        need(isinstance(resource, dict) and type(resource["max_rss_kib"]) is int and resource["max_rss_kib"] > 0 and
             all(type(resource[k]) in (int, float) and math.isfinite(resource[k]) and resource[k] >= 0
                 for k in ("wall_s_gnu", "user_s", "system_s")), "missing-process-counters:" + label)
        expected_argv = ["node", "node_modules/jest/bin/jest.js", "--config", "jest.config.cjs", "--runInBand",
                         "--runTestsByPath", PATH, "--ci", "--cacheDirectory", "<runner-scratch>/cache/" + spec["cache"],
                         "--json", "--testLocationInResults", "--outputFile", "<runner-scratch>/observations/" + label + "/jest.json"]
        if spec.get("filter"):
            expected_argv += ["--testNamePattern", "^" + re.escape(spec["filter"]) + "$"]
        need(clock["argv"] == expected_argv, "wrong-argv:" + label)
        raw = as_json(artifacts(label + ".jest.json"))
        inspect_raw(raw, spec, run)
        o = as_json(artifacts(label + ".observed.json"))
        observations[label] = o
        node_pid = o["pid"]
        need(type(node_pid) is int and node_pid > 0 and node_pid not in node_ids and node_pid != pid,
             "reused-or-unobserved-jest-process:" + label)
        node_ids.add(node_pid)
        need(o["collectionBuilds"] == (1 if phase == "eager" else 0), "collection-leak:" + label)
        if phase in ("cold", "repeat"):
            need(o["fixtureBuilds"] == 1 and o["fixtureGets"] == 2 and
                 set(o["observed"]) == {"numeric", "paving", "collision", "fixture", "witnessSha256", "peerSha256"},
                 "missing-sentinel-control:" + label)
            wb = artifacts(label + ".witness.json")
            witness[label] = wb
            peer = spec.get("peer")
            need(digest(wb) == o["observed"]["witnessSha256"] and
                 digest(witness[peer] if peer else wb) == o["observed"]["peerSha256"], "witness-cross-read:" + label)
            captures = run["transforms"]
            need(set(captures) == set(m["numerical_sources"]) | {COLLISION}, "transform-inventory:" + label)
            for module, att in captures.items():
                lexical = int(arm == "N" and module != COLLISION)
                source = m["files"]["collision.js"] if module == COLLISION else m["numerical_sources"][module][arm]
                need(att["source_sha256"] == source and att["captures"] == lexical and
                     hexstr(att["emitted_sha256"], 64) and hexstr(att["map_sha256"], 64) and
                     len(att["capture_text"]) == lexical and all(CAPTURE.fullmatch(x) for x in att["capture_text"]),
                     "wrong-arm-transform:" + label)
        elif phase == "eager":
            need(o["fixtureBuilds"] == o["fixtureGets"] == 1 and not o["observed"], "eager-control-not-isolated")
        else:
            need(o["fixtureBuilds"] == o["fixtureGets"] == 0, "filtered-unused-fixture-built:" + label)
            need(set(o["observed"]) == ({"collision"} if phase in ("filtered", "repair", "drop") else set()),
                 "unrelated-control:" + label)

    base_observed = observations["s-cold"]["observed"]
    base_witness = witness["s-cold"]
    for label in ("n-cold", "s-repeat", "n-repeat"):
        need(witness[label] == base_witness and observations[label]["observed"] == base_observed,
             "public-semantic-parity:" + label)
    for a in ("s", "n"):
        need(r["runs"][a + "-cold"]["transforms"] == r["runs"][a + "-repeat"]["transforms"], "arm-cache-changed:" + a)
    for module in m["numerical_sources"]:
        need(r["runs"]["n-cold"]["transforms"][module]["emitted_sha256"] !=
             r["runs"]["s-cold"]["transforms"][module]["emitted_sha256"], "candidate-emission-matches-stock")
    need(observations["s-repair"]["observed"] == observations["s-filter"]["observed"], "fault-repair-changed-contract")
    return {"h0": "qualified" if r["terminal"]["state"] == "qualified" else "qualified-observations-await-host-finalize",
            "qualification_only": True, "speed_score": None, "evidence_level": "diagnostic", "run_id": run_id}


def options(p):
    p.add_argument("--manifest", required=True, type=Path)
    p.add_argument("--head", required=True, help="reviewed workflow commit from independent release record")
    p.add_argument("--run-id", required=True, help="exact GitHub Actions run ID from release record")


def read_inputs(directory, manifest):
    b = load_bounded(manifest)
    return as_json(load_bounded(directory / "receipt.json")), as_json(b), digest(b), lambda n: load_bounded(directory / n)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--receipt-dir", required=True, type=Path)
    p.add_argument("--host-preflight", action="store_true", help="runner-internal pre-upload only; not completion")
    options(p)
    a = p.parse_args()
    try:
        r, m, md, getter = read_inputs(a.receipt_dir, a.manifest)
        print(json.dumps(validation(r, m, md, a.head, a.run_id, getter, a.host_preflight), sort_keys=True))
    except (Rejected, OSError, TypeError, KeyError, AttributeError, ValueError) as e:
        print(json.dumps({"h0": "hold", "reason": str(e)[:220], "speed_score": None}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
