"""Frozen hosted-only H0 coordinator. Never run on a workstation or in local CI."""
import base64
import hashlib
import json
import os
import platform
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REPO = "5hyycjb77y/mutinybim"
BRANCH = "refs/heads/codex/moves-numerics-h0-v2"
C = "14daf3c5d1379132c1ce0ade5710247b84f1003f"
C_TREE = "2f26095519d68f49f99fb5ded8878b2850e50769"
C_LOCK = "e9fb2b120c34561c2e76ec730a3b59b6ab9c1c93"
PREFIX = "tools/moves-numerics-h0/"
CARRIER = ".github/workflows/cli-login.yml"
TESTDIR = "packages/bim-moves/__tests__/"
TEST = TESTDIR + "h0-qualification-sentinel.test.js"
COLLISION = TESTDIR + "h0-qualification-collision.js"
OVERLAY = {TEST: "sentinel.test.js", COLLISION: "collision.js", TESTDIR + "h0-qualification-wire.mjs": "wire.mjs"}
NODE = "22.23.5"
JEST = "30.5.2"
LIMIT_LOG = 24_000
LIMIT_JSON = 96_000
LIMIT_ARTIFACT = 700_000
HEX = r"[0-9a-f]"
NUM_CAPTURE = re.compile(r"\b(?:const|let|var)\s*\{\s*Math\s*,\s*Number\s*,\s*Infinity\s*\}\s*=\s*globalThis\b")


class Hold(Exception):
    pass


def need(ok, why):
    if not ok:
        raise Hold(why)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load(p, limit=LIMIT_JSON):
    need(p.is_file() and not p.is_symlink(), f"missing bounded JSON: {p.name}")
    need(p.stat().st_size <= limit, f"oversized JSON: {p.name}")
    return json.loads(p.read_bytes(), object_pairs_hook=unique)


def unique(pairs):
    result = {}
    for k, v in pairs:
        need(k not in result, f"duplicate key: {k}")
        result[k] = v
    return result


def write_json(p, data):
    b = json.dumps(data, sort_keys=True, allow_nan=False, separators=(",", ":")).encode() + b"\n"
    need(len(b) <= LIMIT_JSON, f"oversized output: {p.name}")
    p.write_bytes(b)


def small_text(p, limit=240):
    try:
        with p.open("r", encoding="utf8") as f:
            return f.read(limit).strip()
    except OSError:
        return None


def verification_context():
    e = os.environ
    for key, expected in {
        "GITHUB_REPOSITORY": REPO, "GITHUB_REF": BRANCH, "GITHUB_EVENT_NAME": "workflow_dispatch",
        "GITHUB_RUN_ATTEMPT": "1", "GITHUB_ACTOR": "5hyycjb77y", "GITHUB_TRIGGERING_ACTOR": "5hyycjb77y",
        "RUNNER_ENVIRONMENT": "github-hosted", "RUNNER_OS": "Linux", "RUNNER_ARCH": "X64",
        "MUTINYBIM_PERF_BUDGETS": "relative",
    }.items():
        need(e.get(key) == expected, f"execution fence failed: {key}")
    head = e.get("GITHUB_WORKFLOW_SHA", "")
    need(re.fullmatch(HEX + "{40}", head) is not None and head == e.get("GITHUB_SHA"), "workflow/ref commit mismatch")
    need(e.get("GITHUB_WORKFLOW_REF") == f"{REPO}/{CARRIER}@{BRANCH}", "workflow carrier/ref mismatch")
    need(re.fullmatch(r"[1-9][0-9]{0,19}", e.get("GITHUB_RUN_ID", "")), "missing run identity")
    need(bool(e.get("ImageOS")) and bool(e.get("ImageVersion")), "host image identity missing")
    root = Path(e["GITHUB_WORKSPACE"]).resolve()
    evidence = Path(e["RUNNER_TEMP"]).resolve() / "moves-numerics-h0-evidence"
    need(root == Path.cwd().resolve() and evidence.is_dir(), "unexpected scope or missing evidence")
    event = load(Path(e["GITHUB_EVENT_PATH"]), 128_000)
    need(event.get("inputs") in ({}, None) and event.get("ref") in (BRANCH, BRANCH.removeprefix("refs/heads/")),
         "nonempty inputs or different dispatch ref")
    return root, evidence, head


class Trial:
    def __init__(self, root, dest, head, tmp):
        self.root, self.dest, self.head, self.tmp = root, dest, head, tmp
        self.payload = root / PREFIX
        self.record = {"version": "moves-numerics-h0-v1", "qualification_only": True,
                       "benchmarks": "not-run", "blind_inputs": "not-produced-or-staged",
                       "terminal": {"state": "incomplete", "reason": "preflight incomplete"},
                       "application": {"commit": C, "tree": C_TREE, "lock_blob": C_LOCK},
                       "run": {"id": os.environ["GITHUB_RUN_ID"], "attempt": 1, "sha": head,
                               "ref": BRANCH, "repository": REPO, "workflow": CARRIER,
                               "event": "workflow_dispatch", "runner": "github-hosted"},
                       "host": {}, "manifest_sha256": None, "materialization": {}, "checks": {},
                       "runs": {}, "steps": {}}
        first_step_epoch = float((dest / "job-start.txt").read_text())
        elapsed = max(0, time.time() - first_step_epoch)
        self.start = time.monotonic()
        self.end = self.start + max(0, min(460, 12 * 60 - elapsed))
        for d in ("home", "process-temp", "timing", "raw", "cache"):
            (tmp / d).mkdir(mode=0o700)
        # No GitHub, Actions, GH, npm registry, or cloud token environment variables reach application/test children.
        self.env = {"PATH": os.environ["PATH"], "HOME": str(tmp / "home"), "CI": "true", "TZ": "UTC",
                    "LC_ALL": "C.UTF-8", "MUTINYBIM_PERF_BUDGETS": "relative",
                    "TMPDIR": str(tmp / "process-temp"), "NPM_CONFIG_USERCONFIG": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}
        self.flush()

    def flush(self):
        p = self.dest / "receipt.next"
        write_json(p, self.record)
        p.replace(self.dest / "receipt.json")

    def bounded(self, label, argv, cwd, max_sec, *, env=None, stdin=None, timed=False):
        need(label not in self.record["steps"], "duplicate step")
        remaining = min(max_sec, self.end - time.monotonic() - 8)
        need(remaining >= 1, "clock guard reached, stopping to leave an artifact window")
        stamp = time.monotonic() - self.start
        start = time.monotonic()
        timing = self.tmp / "timing" / label
        args = [str(a) for a in argv]
        actual = (["/usr/bin/time", "-f", "%e,%U,%S,%M", "-o", str(timing), "--"] + args) if timed else args
        raw = self.tmp / "raw" / label
        try:
            raw.mkdir(mode=0o700)
            with (raw / "stdout").open("wb") as out, (raw / "stderr").open("wb") as err:
                p = subprocess.Popen(actual, cwd=cwd, env={**self.env, **(env or {})},
                                     stdout=out, stderr=err, stdin=subprocess.PIPE, start_new_session=True)
                try:
                    p.communicate(stdin, timeout=remaining)
                    state = "exited"
                except subprocess.TimeoutExpired:
                    state = "timeout"
                    if p.poll() is None:
                        os.killpg(p.pid, signal.SIGTERM)
                    try:
                        p.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        os.killpg(p.pid, signal.SIGKILL)
                        p.wait(timeout=2)
        except OSError as e:
            raise Hold(f"{label}: could not start bounded process ({type(e).__name__})") from e
        counters = small_text(timing)
        fields = counters.splitlines()[-1].split(",") if counters else []
        accounting = ({"wall_s_gnu": float(fields[0]), "user_s": float(fields[1]), "system_s": float(fields[2]),
                       "max_rss_kib": int(fields[3])}
                      if len(fields) == 4 and all(re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", x) for x in fields) else None)
        step = {"status": state, "exit": p.returncode, "process_group_owner_pid": p.pid, "start_s": round(stamp, 3),
                "wall_s": round(time.monotonic() - start, 3), "budget_s": round(remaining, 3),
                "resources": accounting, "reason_no_resources": None if accounting is not None else (
                    "process killed or GNU time did not return counters" if timed else "identity step not resource-profiled"),
                "argv": [a.replace(str(self.tmp), "<runner-scratch>").replace(str(self.root), "<checkout>") for a in args]}
        self.record["steps"][label] = step
        if timed or state == "timeout" or p.returncode != 0:
            current_artifact_bytes = sum(f.stat().st_size for f in self.dest.iterdir() if f.is_file())
            for stream in ("stdout", "stderr"):
                src = raw / stream
                n = src.stat().st_size
                with src.open("rb") as f:
                    if n > LIMIT_LOG:
                        first = f.read(LIMIT_LOG // 2)
                        f.seek(-LIMIT_LOG // 2, 2)
                        content = first + b"\n[H0-log-clipped]\n" + f.read()
                    else:
                        content = f.read()
                save = current_artifact_bytes + len(content) < LIMIT_ARTIFACT - 200_000
                if content and save:
                    (self.dest / f"{label}.{stream}.log").write_bytes(content)
                    current_artifact_bytes += len(content)
                step[stream + "_bytes"] = n
                step[stream + "_clipped"] = n > LIMIT_LOG
                step[stream + "_saved"] = bool(content and save)
        self.flush()
        need(state != "timeout", f"{label}: timeout; not a completed result")
        return p.returncode, raw / "stdout"

    def checked(self, label, argv, cwd=None, timeout=20, **kw):
        code, stdout = self.bounded(label, argv, cwd or self.root, timeout, **kw)
        need(code == 0, f"{label}: exit {code}")
        need(stdout.stat().st_size <= LIMIT_JSON, f"{label}: stdout exceeds control bound")
        return stdout.read_text().strip()

    def git(self, label, *args, cwd=None, **kw):
        return self.checked(label, ["git", "-c", "core.hooksPath=/dev/null", *args], cwd, **kw)

    def approved_inputs(self):
        digest = sha((self.payload / "manifest.json").read_bytes())
        need(digest == os.environ["H0_MANIFEST_SHA256"], "manifest hash differs from reviewed workflow")
        m = load(self.payload / "manifest.json")
        need(m["repo"] == REPO and m["ref"] == BRANCH and m["application"] == self.record["application"],
             "manifest cannot select app, branch or fork")
        need(set(m["files"]) == set(OVERLAY.values()) | {"N.patch", "F.patch", "run_h0.py", "score_h0.py",
                                                            "score_h0_test.py", "receipt.schema.json", "oracle.mjs", "qualify-trip.mjs"}, "payload file list changed")
        need(self.git("head-parent", "rev-list", "--parents", "-n", "1", "HEAD") == f"{self.head} {C}",
             "workflow commit must be a single exact C child")
        need(self.git("c-tree", "rev-parse", f"{C}^{{tree}}") == C_TREE, "stock tree changed")
        need(self.git("c-lock", "rev-parse", f"{C}:package-lock.json") == C_LOCK, "stock lock changed")
        expected = {PREFIX + f for f in m["files"]} | {PREFIX + "manifest.json", CARRIER}
        actual = set(self.git("workflow-diff", "diff", "--name-only", "--no-renames", C, self.head).splitlines())
        need(actual == expected, "unexpected branch diff path or missing payload")
        need(not self.git("workflow-clean", "status", "--porcelain", "--untracked-files=all"), "workflow checkout not clean")
        tree = self.git("workflow-tree-entry", "ls-tree", "-r", self.head, "--", CARRIER, PREFIX)
        need(len(tree.splitlines()) == len(expected) and all(line.startswith("100644 blob ") for line in tree.splitlines()),
             "carrier/payload entries must be ordinary files")
        for path, h in m["files"].items():
            record = self.payload / path
            need(record.is_file() and not record.is_symlink() and sha(record.read_bytes()) == h,
                 "payload did not match approved digest: " + path)
        self.record["manifest_sha256"] = digest
        self.record["workflow_file_sha256"] = sha((self.root / CARRIER).read_bytes())
        self.record["checks"]["exact_app_and_workflow_payload"] = True
        self.flush()
        return m

    def prepare_arms(self, m):
        work = {}
        paths_n, f = set(m["numerical_sources"]), m["fixture_path"]
        for name in ("S", "N", "F", "NF", "FN"):
            d = self.tmp / name
            self.git(f"materialize-{name}", "worktree", "add", "--detach", str(d), C, timeout=42)
            for patch in name:
                if patch != "S":
                    cand = self.payload / (patch + ".patch")
                    self.git(name + "-" + patch + "-dry", "apply", "--check", "--index", str(cand), cwd=d)
                    self.git(name + "-" + patch + "-apply", "apply", "--index", str(cand), cwd=d)
            if name == "S":
                self.git("stock-noop-check", "apply", "--check", "--index", "--allow-empty", "-", cwd=d, stdin=b"")
                self.git("stock-noop-apply", "apply", "--index", "--allow-empty", "-", cwd=d, stdin=b"")
            expected = (paths_n if "N" in name else set()) | ({f} if "F" in name else set())
            touched = set(self.git(name + "-paths", "diff", "--cached", "--name-only", "--no-renames", C, cwd=d).splitlines())
            need(touched == expected, f"{name}: wrong changed paths")
            porcelain = self.git(name + "-stage-verify", "status", "--porcelain", "--untracked-files=all", cwd=d)
            need({line[3:] for line in porcelain.splitlines()} == expected and
                 all(line.startswith("M  ") for line in porcelain.splitlines()), f"{name}: unstaged/untracked edit")
            for p, hashes in m["numerical_sources"].items():
                need(sha((d / p).read_bytes()) == hashes["N" if "N" in name else "S"], f"{name}: wrong numerical bytes")
            need(sha((d / f).read_bytes()) == m["fixture_sources"]["F" if "F" in name else "S"], f"{name}: wrong fixture bytes")
            for p, h in m["unchanged_controls"].items():
                target = d / p
                need(target.is_file() and not target.is_symlink() and sha(target.read_bytes()) == h,
                     f"{name}: unchanged control diverged: {p}")
            blob = self.git(name + "-lock", "hash-object", "package-lock.json", cwd=d)
            need(blob == C_LOCK, f"{name}: on-disk lock changed")
            tree = self.git(name + "-tree", "write-tree", cwd=d)
            self.record["materialization"][name] = {"tree": tree, "paths": sorted(touched), "lock_blob": blob}
            work[name] = d
            self.flush()
        need(self.record["materialization"]["S"]["tree"] == C_TREE, "no-op changed pristine stock tree")
        need(self.record["materialization"]["NF"] == self.record["materialization"]["FN"], "NF/FN apply order diverged")
        self.record["checks"]["same_base_noop_and_patch_order"] = True
        self.flush()
        return work

    def install(self, arm, wd):
        env = {"NPM_CONFIG_CACHE": str(self.tmp / "cache" / (arm + "-npm"))}
        self.checked(arm + "-install", ["npm", "ci", "--no-audit", "--no-fund"], wd, 120, env=env, timed=True)
        need(not self.git(arm + "-post-install-unstaged", "diff", "--name-only", cwd=wd) and
             self.git(arm + "-post-install-tree", "write-tree", cwd=wd) == self.record["materialization"][arm]["tree"] and
             self.git(arm + "-post-install-lock", "hash-object", "package-lock.json", cwd=wd) == C_LOCK,
             f"{arm}: install touched the tracked application")
        self.record["checks"][arm + "_clean_install"] = True
        expected = [NODE, JEST]
        found = self.checked(arm + "-runtime", ["node", "-p", "JSON.stringify([process.versions.node,require('jest/package.json').version])"], wd)
        need(json.loads(found) == expected, f"{arm}: wrong Node/Jest version")
        transform = {p: sha((wd / p).read_bytes()) for p in ("jest.config.cjs", "tools/jest/esbuild-transform.cjs")}
        self.record["host"]["arm_versions"][arm] = {"node": NODE, "jest": JEST, "controls": transform}
        # Overlays start only after stock/candidate identities and clean installs are checked.
        for new, original in OVERLAY.items():
            path = wd / new
            need(not path.exists(), "diagnostic overlays must not replace product or existing tests")
            path.write_bytes((self.payload / original).read_bytes())
        self.flush()

    def attest_transforms(self, wd, cache, captures, require_collision=True):
        result = {}
        matcher = re.compile(rb"sourceMappingURL=data:application/json(?:;charset=[^;]+)?;base64,([A-Za-z0-9+/=]+)")
        files = self.record["host"]["numerical_modules"] + ([COLLISION] if require_collision else [])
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
                expect_n = rel != COLLISION and captures
                need(len(annotations) == int(expect_n), "wrong arm implementation in executed transform: " + rel)
                if rel == COLLISION:
                    need(re.search(rb"\bconst Infinity = 41\b", emitted) is not None,
                         "unrelated lexical Infinity did not survive compiler")
                matches.append({"source_sha256": sha(src.read_bytes()), "emitted_sha256": sha(emitted),
                                "map_sha256": sha(raw_map), "captures": len(annotations),
                                "capture_text": [re.sub(r"\s+", " ", item) for item in annotations]})
            need(len(matches) == 1, "missing or ambiguous C transform cache entry: " + rel)
            result[rel] = matches[0]
        return result

    def execute_jest(self, m, work):
        result_path = self.tmp / "observations"
        result_path.mkdir(mode=0o700)
        test_abs = {a: str(work[a] / TEST) for a in ("S", "N")}
        bin_args = ["node", "node_modules/jest/bin/jest.js"]
        standard = ["--config", "jest.config.cjs", "--runInBand", "--runTestsByPath", TEST, "--ci"]
        # Discovery is not a benchmark or evidence for C's default full discovery.
        for arm in ("S", "N"):
            cache = self.tmp / "cache" / f"{arm}-discovery"
            stdout = self.checked(f"{arm}-discovery", bin_args + standard +
                                  ["--cacheDirectory", str(cache), "--listTests", "--json"], work[arm], 32, timed=True)
            need(json.loads(stdout) == [test_abs[arm]], f"{arm}: exact targeted discovery failed")
            self.record["checks"][arm + "_discovery"] = [TEST]
        self.flush()
        for spec in m["runs"]:
            name, arm, phase = (spec[k] for k in ("id", "arm", "phase"))
            wd = work[arm]
            cache = self.tmp / "cache" / spec["cache"]
            folder = result_path / name
            folder.mkdir(mode=0o700)
            if phase == "cold":
                need(not cache.exists(), "cold cache reused")
            elif phase == "repeat":
                need(cache.is_dir(), "repeat lost own cold cache")
            env = {"H0_OBSERVATION_DIR": str(folder)}
            if spec.get("peer"):
                peer = result_path / spec["peer"] / "witness.json"
                need(peer.is_file(), "peer arm failed to issue a witness")
                env["H0_PEER_WITNESS"] = str(peer)
            changed = None
            if phase == "fault":
                changed = wd / COLLISION
                old, new = b"const Infinity = 41;", b"const Infinity = 40;"
            elif phase == "drop":
                changed = wd / TEST
                old, new = b"    expect(x.globalInfinite).toBe(true); // H0-DROP-ASSERTION", b"    // Deliberate dropped assertion."
            elif phase == "eager":
                env["H0_EAGER_CONTROL"] = "yes"
            if changed:
                orig = changed.read_bytes()
                need(orig.count(old) == 1, "mutation anchor changed")
                changed.write_bytes(orig.replace(old, new))
            raw = folder / "jest.json"
            args = bin_args + standard + ["--cacheDirectory", str(cache), "--json", "--testLocationInResults", "--outputFile", str(raw)]
            if spec.get("filter"):
                args.extend(["--testNamePattern", r"^" + re.escape(spec["filter"]) + r"$"])
            try:
                code, _ = self.bounded(name, args, wd, 50, env=env, timed=True)
            finally:
                if changed:
                    changed.write_bytes(orig)
                # Preserve any bounded raw output on timeout too; never call it complete.
                for bname in ("jest.json", "observed.json", "witness.json"):
                    p = folder / bname
                    if p.is_file() and p.stat().st_size <= LIMIT_JSON:
                        need(sum(f.stat().st_size for f in self.dest.iterdir() if f.is_file()) +
                             p.stat().st_size < LIMIT_ARTIFACT - 140_000, f"{name}: total artifact cap")
                        shutil.copyfile(p, self.dest / (name + "." + bname))
                    elif p.exists():
                        raise Hold(f"{name}: artifact too large: {bname}")
            self.record["runs"][name] = {"arm": arm, "phase": phase, "cache": spec["cache"], "peer": spec.get("peer"),
                                         "filter": spec.get("filter"), "exit": code, "test_path": test_abs[arm],
                                         "transforms": {}}
            self.flush()
            need(code == (1 if spec.get("reject") else 0), f"{name}: unexpected Jest exit {code}")
            if phase in ("cold", "repeat"):
                self.record["runs"][name]["transforms"] = self.attest_transforms(wd, cache, arm == "N")
                # The same label on a real stock transform must be rejected, not guessed from argv.
                if name == "s-cold":
                    try:
                        self.attest_transforms(wd, cache, True)
                    except Hold as e:
                        need(str(e).startswith("wrong arm implementation in executed transform"), "wrong bypass failure")
                        self.record["checks"]["stock_mislabeled_n_rejected"] = True
                    else:
                        raise Hold("N label accepted stock output")
                self.flush()

    def run(self):
        m = self.approved_inputs()
        self.record["host"] = {
            "platform": platform.platform(), "image": os.environ["ImageOS"], "image_version": os.environ["ImageVersion"],
            "arch": platform.machine(), "cpu_logical": os.cpu_count(), "cpu_affinity": len(os.sched_getaffinity(0)),
            "cpu_max": small_text(Path("/sys/fs/cgroup/cpu.max")),
            "host_memory": (small_text(Path("/proc/meminfo")) or "unavailable").split("\n")[0],
            "memory_max": small_text(Path("/sys/fs/cgroup/memory.max")),
            "cpu_model": next((line.split(":", 1)[-1].strip() for line in
                               Path("/proc/cpuinfo").read_text().splitlines() if line.startswith("model name")), None),
            "budget": "relative", "workers": "in-band (qualification only)", "node_options": None, "uv_threadpool_size": None,
            "cache_policy": "fresh per-arm cold; same-arm repeat; separate discovery, controls and npm caches",
            "warmup": "none ahead of each cold; repeat begins after its arm's cold invocation",
            "arm_versions": {}, "numerical_modules": list(m["numerical_sources"]),
        }
        arms = self.prepare_arms(m)
        q = self.checked("Q-public-synthetic-trip", ["node", str(self.payload / "qualify-trip.mjs")], self.root, 22, timed=True)
        write_json(self.dest / "Q-public-trip.json", json.loads(q, object_pairs_hook=unique))
        self.record["checks"]["q_public_trip_complete"] = True
        self.flush()
        for a in ("S", "N"):
            self.install(a, arms[a])
        self.execute_jest(m, arms)
        self.record["terminal"] = {"state": "qualification-ready-to-score", "reason": "bounded observations captured; not a timing result"}
        self.flush()
        self.checked("scorer-negative-controls", [sys.executable, "-B", "-I", str(self.payload / "score_h0_test.py"),
                         "--receipt-test", str(self.dest), "--manifest", str(self.payload / "manifest.json"),
                         "--head", self.head, "--run-id", os.environ["GITHUB_RUN_ID"]], timed=True)
        self.record["checks"]["scorer_negative_controls"] = True
        self.flush()
        need(sum(f.stat().st_size for f in self.dest.iterdir() if f.is_file()) <= LIMIT_ARTIFACT, "artifact byte cap exceeded")
        self.checked("strict-score", [sys.executable, "-B", "-I", str(self.payload / "score_h0.py"),
                         "--receipt-dir", str(self.dest), "--host-preflight", "--manifest", str(self.payload / "manifest.json"),
                         "--head", self.head, "--run-id", os.environ["GITHUB_RUN_ID"]], timed=True)
        self.record["terminal"] = {"state": "qualified", "reason": "public sentinel and qualification controls only"}
        self.flush()


def main():
    t = None
    dest = None
    try:
        root, dest, head = verification_context()
        with tempfile.TemporaryDirectory(prefix="moves-h0-", dir=os.environ["RUNNER_TEMP"]) as tmp:
            t = Trial(root, dest, head, Path(tmp))
            t.run()
        (dest / "terminal.txt").write_text("Qualified: H0 public diagnostics only. No speed or integration claim.\n")
        return 0
    except Exception as e:
        detail = str(e)[:380] if isinstance(e, Hold) else f"internal harness error: {type(e).__name__}"
        if t is not None:
            t.record["terminal"] = {"state": "hold", "reason": detail}
            t.flush()
        if dest is not None:
            (dest / "terminal.txt").write_text(f"HOLD: {detail}\n")
        print(f"HOLD: {detail}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
