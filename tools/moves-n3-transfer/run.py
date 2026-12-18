"""One manually guarded serial pair, full file, no diagnostic overlays."""
import base64
import hashlib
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
OUT = Path(os.environ["RUNNER_TEMP"]) / "transfer-evidence"
V = runpy.run_path(str(TOOLS / "verify.py"))
need, read, digest = V["need"], V["read"], V["digest"]
M = read(TOOLS / "manifest.json")
C = M["base"]
SUITE = os.environ["N3_SUITE"]
SPEC = V["selection"](M, SUITE)
HEAD = os.environ["GITHUB_SHA"]
REF = "refs/heads/codex/moves-n3-transfer"
REPO = "5hyycjb77y/mutinybim"
WF = ".github/workflows/cli-login.yml"
LIMIT = time.monotonic() + min(3140, 3290 - max(0, time.time() - float((OUT / "start.txt").read_text())))
record = dict(suite=SUITE, head=HEAD, base=C, run=os.environ["GITHUB_RUN_ID"], attempt=os.environ["GITHUB_RUN_ATTEMPT"],
              order=["N3", "stock"], status="incomplete", steps={}, trees={}, image=os.environ.get("ImageVersion"),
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


NUM_CAPTURE = re.compile(r"\b(?:const|let|var)\s*\{\s*Math\s*,\s*Number\s*,\s*Infinity\s*\}\s*=\s*globalThis\b")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def attest_transforms(wd, cache, captures):
    result = {}
    matcher = re.compile(rb"sourceMappingURL=data:application/json(?:;charset=[^;]+)?;base64,([A-Za-z0-9+/=]+)")
    files = [SPEC["module"]]
    for rel in files:
        src = wd / rel
        matches = []
        for transform in cache.glob("jest-transform-cache-*/**/" + src.stem.replace("-", "") + "_*"):
            if transform.suffix in (".map", ".tmp") or not transform.is_file() or transform.stat().st_size > 2_000_000:
                continue
            b = transform.read_bytes()
            raw_map = None
            # Jest may persist the mapping sidecar or leave C's Babel base64 map in the compiled body.
            sidecar = Path(str(transform) + ".map")
            if sidecar.is_file() and sidecar.stat().st_size <= 2_000_000:
                raw_map = sidecar.read_bytes()
            elif (match := matcher.search(b)):
                raw_map = base64.b64decode(match.group(1), validate=True)
            if raw_map is None:
                continue
            source_map = json.loads(raw_map)
            content = source_map.get("sourcesContent") or []
            if src.read_text() not in content:
                continue
            need(len(content) == 1 and len(source_map.get("sources", [])) == 1, "non-single-source transform")
            source_name = source_map["sources"][0]
            need(isinstance(source_name, str) and source_name.endswith(src.name), "transformed map source mismatch")
            # Locked Jest 30.5.2 cache prefix: first 32 hex chars of SHA-1 of emitted body.
            marker, sep, emitted = b.partition(b"\n")
            need(sep and re.fullmatch(rb"[0-9a-f]{32}", marker) and
                 marker == hashlib.sha1(emitted, usedforsecurity=False).hexdigest()[:32].encode(), "Jest cache checksum mismatch")
            annotations = NUM_CAPTURE.findall(emitted.decode("utf-8"))
            expect_n = captures
            need(len(annotations) == int(expect_n), "wrong arm implementation in executed transform: " + rel)
            need(b"__coverage__" not in emitted and not re.search(rb"\bcov_[a-zA-Z0-9]+\s*\(", emitted),
                 "unexpected coverage instrumentation")
            matches.append({"source_sha256": sha(src.read_bytes()), "emitted_sha256": sha(emitted),
                            "map_sha256": sha(raw_map), "captures": len(annotations),
                            "capture_text": [re.sub(r"\s+", " ", item) for item in annotations]})
        need(len(matches) == 1, "missing or ambiguous C transform cache entry: " + rel)
        result[rel] = matches[0]
    return result


def main(tmp):
    env.update(HOME=str(tmp), TMPDIR=str(tmp))
    for k, v in dict(GITHUB_REPOSITORY=REPO, GITHUB_REF=REF, GITHUB_WORKFLOW_SHA=HEAD,
                     GITHUB_WORKFLOW_REF=REPO+"/"+WF+"@"+REF, GITHUB_EVENT_NAME="workflow_dispatch",
                     GITHUB_ACTOR="5hyycjb77y", GITHUB_TRIGGERING_ACTOR="5hyycjb77y", GITHUB_RUN_ATTEMPT="1",
                     RUNNER_ENVIRONMENT="github-hosted", RUNNER_OS="Linux", RUNNER_ARCH="X64").items():
        need(os.environ.get(k) == v, "execution fence " + k)
    need(git("rev-list","--parents","-n","1","HEAD") == HEAD+" "+C, "unexpected parent")
    need(git("rev-parse",C+"^{tree}") == M["stockTree"] and git("rev-parse",C+":package-lock.json") == M["lock"], "base")
    expected = {WF, "tools/moves-n3-transfer/manifest.json"} | {"tools/moves-n3-transfer/"+k for k in M["files"]}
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
        if arm == "N3":
            apply("N3.patch")
        tree = git("write-tree",cwd=wd)
        need(tree == M["trees"][arm], "unobserved tree "+arm)
        record["trees"][arm] = tree
        need(digest(wd/SPEC["test"]) == SPEC["test_sha256"], "test changed")
        save()
        need(digest(wd/SPEC["module"]) == SPEC["module_sha256"][arm], "witness changed")
        run(arm+"-install", ["npm","ci","--no-audit","--no-fund"], wd, 180, NPM_CONFIG_CACHE=str(tmp/(arm+"-npm")))
        need(not git("diff","--name-only",cwd=wd) and git("write-tree",cwd=wd) == tree, "install drift")
        runtime = subprocess.check_output(["node","-p","process.versions.node+' '+require('jest/package.json').version"],
                                          cwd=wd, env=env, timeout=12).decode().strip()
        need(runtime == "22.23.5 30.5.2", "runtime")
        record[arm+"_runtime"] = runtime
        args = ["node","node_modules/jest/bin/jest.js","--config","jest.config.cjs","--runInBand",
                "--runTestsByPath",SPEC["test"],"--ci","--cacheDirectory",str(tmp/(arm+"-jest")),
                "--json","--testLocationInResults","--outputFile",str(dest/"jest.json")]
        run(arm+"-file", args, wd, 3100)
        need(not git("diff","--name-only",cwd=wd) and git("write-tree",cwd=wd) == tree, "test drift")
        record[arm+"_transforms"] = attest_transforms(wd, tmp/(arm+"-jest"), arm == "N3")
        save()
        checked = V["review"](OUT, arm, M, SUITE)
        (dest/"checked.json").write_text(json.dumps(checked, indent=2))
        print(arm, "validated", checked["tests"], checked["assertions"], checked["file_ms"], flush=True)
    summary = V["compare"](OUT,M,SUITE)
    (OUT/"comparison.json").write_text(json.dumps(summary, indent=2))
    record["status"] = summary["status"]
    save()
    lines = ["## N3 and stock / " + SUITE, "",
             "Arm | Tests | Assertions | Command seconds | File seconds | Case seconds",
             "--- | ---: | ---: | ---: | ---: | ---:"]
    for arm in record["order"]:
        a = summary[arm]
        lines.append(f"{arm} | {a['tests']} | {a['assertions']} | {a['command_s']:.3f} | "
                     f"{a['file_ms']/1000:.3f} | {a['cases_ms']/1000:.3f}")
    lines += ["", "One unfiltered pair on one host. Command excludes installation. Times overlap."]
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as handle:
        handle.write("\n".join(lines)+"\n")
    print("Verified N3/stock full file cases and assertions", flush=True)


if __name__ == "__main__":
    save()
    try:
        with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"],prefix="transfer-") as scratch:
            main(Path(scratch))
    except Exception as e:
        record.update(status="hold", reason=str(e)[:500])
        save()
        raise
