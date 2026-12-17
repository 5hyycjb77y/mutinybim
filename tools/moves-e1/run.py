"""One manually guarded serial pair, diagnostic only."""
import json
import os
import platform
import re
import runpy
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]
OUT = Path(os.environ["RUNNER_TEMP"]) / "dig-evidence"
V = runpy.run_path(str(TOOLS / "verify.py"))
need, read, digest = V["need"], V["read"], V["digest"]
M = read(TOOLS / "manifest.json")
C = M["base"]
HEAD = os.environ["GITHUB_SHA"]
REF = "refs/heads/codex/moves-e1-diagnostic-v2"
REPO = "5hyycjb77y/mutinybim"
WF = ".github/workflows/cli-login.yml"
LIMIT = time.monotonic() + min(2250, 2480 - max(0, time.time() - float((OUT / "start.txt").read_text())))
record = dict(head=HEAD, base=C, run=os.environ["GITHUB_RUN_ID"], attempt=os.environ["GITHUB_RUN_ATTEMPT"],
              order=["stock", "E1"], status="incomplete", steps={}, trees={}, image=os.environ.get("ImageVersion"),
              platform=platform.platform(), cpus=len(os.sched_getaffinity(0)), manifest=digest(TOOLS / "manifest.json"),
              cpu_model=next((x for x in Path("/proc/cpuinfo").read_text().splitlines() if x.startswith("model name")), None))
env = dict(PATH=os.environ["PATH"], CI="true", TZ="UTC", LC_ALL="C.UTF-8", NPM_CONFIG_USERCONFIG="/dev/null",
           MUTINYBIM_PERF_BUDGETS="relative", GIT_CONFIG_NOSYSTEM="1")


def save():
    tmp = OUT / "receipt.next"
    tmp.write_text(json.dumps(record, indent=2))
    tmp.replace(OUT / "receipt.json")


def git(*args, cwd=ROOT):
    return subprocess.check_output(["git", *args], cwd=cwd, env=env, timeout=40).decode().strip()


def run(label, args, cwd, cap, **extra):
    print("Starting", label, flush=True)
    start = time.monotonic()
    secs = min(cap, LIMIT-start)
    need(secs > 5, "deadline before " + label)
    stats = OUT / (label+".resources")
    with (OUT / (label+".log")).open("wb") as log:
        p = subprocess.Popen(["/usr/bin/time", "-f", "%e,%U,%S,%M", "-o", str(stats), "--", *args],
                             cwd=cwd, env={**env, **extra}, start_new_session=True, stdout=log, stderr=log)
        timedout = False
        try:
            p.wait(timeout=secs)
        except subprocess.TimeoutExpired:
            timedout = True
            os.killpg(p.pid, signal.SIGKILL)
            p.wait()
    record["steps"][label] = dict(exit=p.returncode, timeout=timedout, wall_s=time.monotonic()-start,
                                  resources=stats.read_text().strip() if stats.exists() else None)
    save()
    need(not timedout and p.returncode == 0, "failed or timed out: " + label)
    print("Completed", label, flush=True)


def main(tmp):
    env.update(HOME=str(tmp), TMPDIR=str(tmp))
    for k, v in dict(GITHUB_REPOSITORY=REPO, GITHUB_REF=REF, GITHUB_WORKFLOW_SHA=HEAD,
                     GITHUB_WORKFLOW_REF=REPO+"/"+WF+"@"+REF, GITHUB_EVENT_NAME="workflow_dispatch",
                     GITHUB_ACTOR="5hyycjb77y", GITHUB_TRIGGERING_ACTOR="5hyycjb77y", GITHUB_RUN_ATTEMPT="1",
                     RUNNER_ENVIRONMENT="github-hosted", RUNNER_OS="Linux", RUNNER_ARCH="X64").items():
        need(os.environ.get(k) == v, "execution fence " + k)
    need(git("rev-list","--parents","-n","1","HEAD") == HEAD+" "+C, "unexpected parent")
    need(git("rev-parse",C+"^{tree}") == M["stockTree"] and git("rev-parse",C+":package-lock.json") == M["lock"], "base")
    expected = {WF, "tools/moves-e1/manifest.json"} | {"tools/moves-e1/"+k for k in M["files"]}
    need(set(git("diff","--name-only",C,HEAD).splitlines()) == expected and not git("status","--porcelain"), "payload")
    for k, v in M["files"].items():
        need(digest(TOOLS/k) == v and not (TOOLS/k).is_symlink(), "hash "+k)
    save()
    for arm in record["order"]:
        wd, dest = tmp/arm, OUT/arm
        dest.mkdir()
        git("worktree","add","--detach",str(wd),C)
        def apply(name):
            git("apply","--check","--index",str(TOOLS/name),cwd=wd)
            git("apply","--index",str(TOOLS/name),cwd=wd)
        if arm == "E1":
            apply("E1.patch")
        tree = git("write-tree",cwd=wd)
        need(tree == M["trees"][arm], "unobserved tree "+arm)
        apply("observe-"+arm+".patch")
        apply("observe-test.patch")
        overlay = git("write-tree",cwd=wd)
        record["trees"][arm] = {"before":tree, "instrumented":overlay}
        save()
        need(overlay == M["overlayTrees"][arm], "wrong overlay tree")
        for k,v in M["layouts"][arm].items():
            need(digest(wd/k) == v, "overlay mismatch")
        need(digest(wd/"packages/bim-moves/src/geometry/pave-chain-witness.ts") == M["reader"], "reader changed")
        run(arm+"-install", ["npm","ci","--no-audit","--no-fund"], wd, 180, NPM_CONFIG_CACHE=str(tmp/(arm+"-npm")))
        need(not git("diff","--name-only",cwd=wd) and git("write-tree",cwd=wd) == overlay, "install drift")
        runtime = subprocess.check_output(["node","-p","process.versions.node+' '+require('jest/package.json').version"],
                                          cwd=wd, env=env, timeout=12).decode().strip()
        need(runtime == "22.23.5 30.5.2", "runtime")
        record[arm+"_runtime"] = runtime
        args = ["node","node_modules/jest/bin/jest.js","--config","jest.config.cjs","--runInBand",
                "--runTestsByPath",V["TEST"],"--ci","--cacheDirectory",str(tmp/(arm+"-jest")),
                "--json","--testLocationInResults","--outputFile",str(dest/"jest.json"),
                "--testNamePattern","^"+re.escape(M["fullName"])+"$"]
        run(arm+"-dig", args, wd, 1160, DIG_OUT=str(dest))
        need(not git("diff","--name-only",cwd=wd) and git("write-tree",cwd=wd) == overlay, "test drift")
        checked = V["review"](OUT, arm, M)
        (dest/"checked.json").write_text(json.dumps(checked, indent=2))
        print(arm, "validated", checked["counts"], flush=True)
    summary = V["compare"](OUT,M)
    (OUT/"comparison.json").write_text(json.dumps(summary, indent=2))
    record["status"] = summary["status"]
    save()
    print("Diagnostic calls", summary["stock_calls"], summary["E1_calls"], flush=True)


if __name__ == "__main__":
    save()
    try:
        with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"],prefix="dig-") as scratch:
            main(Path(scratch))
    except Exception as e:
        record.update(status="hold", reason=str(e)[:500])
        save()
        raise
