#!/usr/bin/env python3
"""Run independent Jest invocations and retain one evidence row per attempt."""
import argparse
import datetime
import json
import os
from pathlib import Path
import subprocess
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TARGETS = {
    "note": ("packages/bim-kernel/__tests__/rich-text-notes.test.ts", ("a 500-word note",)),
    "photo": ("packages/bim-pack-electrical/__tests__/photometrics.test.ts", ("evaluates a 20-room office building",)),
    "process": ("tools/mutinybench/__tests__/mutinybench-agent-process.test.ts", ("",)),
    "e12": ("packages/bim-pack-electrical/__tests__/e12-perf.test.ts", ("answers within 4 / 8 ms",)),
}


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scope", choices=[*TARGETS, "shard-1", "shard-2"])
    parser.add_argument("label", help="unique name for this series of invocations")
    parser.add_argument("--out", type=Path, required=True, help="root directory for raw results and caches")
    parser.add_argument("--count", type=int, default=1)
    parser.add_argument("--modes", nargs="+", choices=["unset", "relative"], default=["unset", "relative"])
    parser.add_argument("--plain", action="store_true", help="use the repository's unmodified transform")
    parser.add_argument("--reaper", action="store_true", help="use the separate Linux subreaper control")
    parser.add_argument("--sentinel", choices=["note", "patch", "cavity", "e12"])
    parser.add_argument("--cold", action="store_true", help="fresh Jest transform and history cache each time")
    return parser.parse_args()


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds")


def relative_path(name):
    return name.removeprefix(f"{ROOT}/")


def summarize(data):
    target_paths = dict(TARGETS.values())
    cases, failures = [], []
    for suite in data.get("testResults", []):
        name = relative_path(suite["name"])
        for test in suite["assertionResults"]:
            row = {"file": name, "test": test["title"], "status": test["status"], "jest_duration_ms": test.get("duration")}
            if any(fragment in test["title"] for fragment in target_paths.get(name, ())):
                cases.append(row)
            if test["status"] == "failed":
                messages = [line.strip() for message in test.get("failureMessages", []) for line in message.splitlines()]
                details = [line for line in messages if line.startswith(("Expected", "Received"))]
                failures.append({**row, "detail": details[:4] or messages[:4]})
        if suite["status"] == "failed" and not suite["assertionResults"]:
            failures.append({"file": name, "detail": (suite.get("message") or "").splitlines()[:6]})
    counts = {key: data[key] for key in data if key.startswith("num")}
    return {"counts": counts, "cases": cases, "failures": failures}


def run_one(args, series, iteration, mode):
    tag = f"{iteration:02d}-{mode}"
    run = series / tag
    run.mkdir()
    output = run / "jest.json"
    observations = run / "observations.ndjson"
    env = os.environ.copy()
    env.pop("MUTINYBIM_PERF_BUDGETS", None)
    env.pop("E12_PERF", None)
    env.pop("FLAKES_SENTINEL", None)
    env.update(CI="true", FLAKES_OBSERVATIONS=str(observations))
    if mode == "relative":
        env["MUTINYBIM_PERF_BUDGETS"] = mode
    if args.sentinel:
        env["FLAKES_SENTINEL"] = args.sentinel
    if args.scope == "e12":
        env["E12_PERF"] = "1"
    observed = not args.plain
    cache = run / "cache" if args.cold else args.out / f"cache-{'observed' if observed else 'plain'}-{args.scope}"
    cmd = ["npx", "--no-install", "jest", "--maxWorkers=2", f"--cacheDirectory={cache}",
           "--json", "--testLocationInResults", f"--outputFile={output}"]
    if args.scope in TARGETS:
        cmd.extend(["--runTestsByPath", TARGETS[args.scope][0]])
    else:
        cmd.append(f"--shard={args.scope[-1]}/2")
    if observed:
        transform = {r"^.+\.(c|m)?[jt]sx?$": str(HERE / "observe.cjs")}
        cmd.append(f"--transform={json.dumps(transform, separators=(',', ':'))}")
    if args.reaper:
        cmd = ["python3", str(HERE / "reap.py"), *cmd]
    print(f"start {args.label}/{tag}", flush=True)
    started = utc_now()
    clock = time.monotonic()
    with (run / "jest.log").open("w") as log:
        status = subprocess.run(cmd, cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT).returncode
    row = {"series": args.label, "scope": args.scope, "iteration": iteration, "mode": mode,
           "instrumented": observed, "subreaper_control": args.reaper, "sentinel": args.sentinel,
           "cold_cache": args.cold, "started_utc": started, "wall_seconds": round(time.monotonic() - clock, 3),
           "exit": status, "command": [arg.replace(str(args.out), "$OUT").replace(str(ROOT), "$ROOT") for arg in cmd]}
    if output.exists():
        row.update(summarize(json.loads(output.read_text())))
    else:
        row["runner_error"] = (run / "jest.log").read_text().splitlines()[-12:]
    if args.reaper:
        row["reaper_waits"] = [line for line in (run / "jest.log").read_text().splitlines() if line.startswith("subreaper waited ")]
    row["observations"] = [json.loads(line) for line in observations.read_text().splitlines()] if observations.exists() else []
    with (series / "ledger.ndjson").open("a") as ledger:
        ledger.write(json.dumps(row, separators=(",", ":")) + "\n")
    print(f"done {args.label}/{tag} exit={status} wall_seconds={row['wall_seconds']}", flush=True)


def main():
    args = parse_args()
    args.out = args.out.resolve()
    series = args.out / args.label
    series.mkdir(parents=True, exist_ok=False)
    for iteration in range(1, args.count + 1):
        modes = args.modes if iteration % 2 else reversed(args.modes)
        for mode in modes:
            run_one(args, series, iteration, mode)


if __name__ == "__main__":
    main()
