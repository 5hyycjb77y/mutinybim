"""Read-only check and allowlisted publication boundary for the stock-only pilot."""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

APP = "2aedd37c00dc5f63eb275bc7772eb43ff894ae34"
REPO = "5hyycjb77y/mutinybim"
BRANCH = "refs/heads/codex/fresh-worktree-1216"
EXPECTED = {"GITHUB_REPOSITORY":REPO,"GITHUB_REF":BRANCH,"GITHUB_EVENT_NAME":"workflow_dispatch","GITHUB_ACTIONS":"true","FRESH_RUNNER_CLASS":"github-hosted"}
SHA=re.compile(r"(?:[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{64})\Z")
WORD=re.compile(r"[A-Za-z][A-Za-z0-9_.-]{0,69}\Z")
VERSION=re.compile(r"v?\d+(?:\.\d+){1,3}(?:[-.][A-Za-z0-9]+)*\Z")
REL=re.compile(r"(?:packages|tools|node_modules)/[A-Za-z0-9_@./-]{1,230}\Z")
GIB=1024**3

def env():
    if any(os.getenv(k)!=v for k,v in EXPECTED.items()):
        raise SystemExit("Wrong host, repository, branch or event")
    work=Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    temp=Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    if work==temp or work in temp.parents or temp in work.parents:
        raise SystemExit("Work and temporary path alias")
    return work,temp

def git(work,*args):
    return subprocess.check_output(["git","-C",str(work),*args],text=True).strip()

def preflight():
    work,temp=env()
    head=os.environ.get("EXPECTED_HEAD","")
    if not re.fullmatch(r"[a-f0-9]{40}",head) or head!=os.getenv("GITHUB_SHA") or head!=git(work,"rev-parse","HEAD"):
        raise SystemExit("Expected head was not confirmed")
    if git(work,"rev-list","--parents","-n1","HEAD").split()!=[head,APP]:
        raise SystemExit("Not a single commit on the exact application parent")
    changes=set(git(work,"diff","--name-only",APP,"HEAD").splitlines())
    expected = {".github/workflows/ci.yml"} | {
        ".github/scripts/fresh-worktree/" + n
        for n in ("workflow_guard.py","attribution.py","trace.cjs","fixed.cjs","stock.json")
    }
    if changes != expected:
        raise SystemExit("Pilot commit path inventory is not the approved one")
    post=("fresh-worktree","fresh-worktree-evidence","fresh-worktree-public","fresh-worktree-private.log","fresh-worktree-status.txt")
    if any((temp/name).exists() or (temp/name).is_symlink() for name in post):
        raise SystemExit("Scratch paths already exist")
    if shutil.disk_usage(temp).free < 8*GIB:
        raise SystemExit("Need 8 GiB free initial runner disk")
    print("Stock-only phase, exact repository/branch/head/parent, blank scratch")
    print("Application pin",APP)

def check_public(v,depth=0):
    if depth>12:
        raise ValueError("Too deeply nested")
    if v is None or isinstance(v,bool):
        return
    if isinstance(v,(int,float)) and math.isfinite(v) and abs(v)<10**15:
        return
    if isinstance(v,str):
        if not any(x.fullmatch(v) for x in (SHA,WORD,VERSION,REL)) or any(e in {".",".."} for e in v.split("/")):
            raise ValueError("Out-of-contract public string")
        return
    if isinstance(v,list) and len(v)<=20000:
        for item in v: check_public(item,depth+1)
        return
    if isinstance(v,dict) and len(v)<=4000:
        for k,value in v.items():
            check_public(k,depth+1)
            check_public(value,depth+1)
        return
    raise ValueError("Out-of-contract public value")

def receipt():
    _,temp=env()
    d=temp/"fresh-worktree-public"
    d.mkdir(mode=0o700)
    out=temp/"fresh-worktree-evidence"
    src=out/"public-summary.json"
    status_path=temp/"fresh-worktree-status.txt"
    status=status_path.read_text().strip() if status_path.is_file() and not status_path.is_symlink() else ""
    n=int(status) if re.fullmatch(r"[0-9]{1,3}",status) else None
    result={"kind":"stock-attribution-only","application":APP,"exit_code":n,"summary":"unavailable","raw_evidence":"not_uploaded"}
    if out.is_symlink() or src.is_symlink():
        raise SystemExit("Unsafe receipt source")
    if src.is_file() and src.stat().st_size<=2_000_000:
        raw=src.read_bytes()
        try:
            v=json.loads(raw)
            if not isinstance(v,dict): raise ValueError("Summary must be object")
            check_public(v)
        except (ValueError,TypeError,OverflowError):
            result["summary"]="rejected"
        else:
            result["summary"]="sanitized"
            result["summary_sha256"]=hashlib.sha256(raw).hexdigest()
            (d/"public-summary.json").write_text(json.dumps(v,sort_keys=True,separators=(",",":"))+"\n")
    (d/"run-status.json").write_text(json.dumps(result,sort_keys=True)+"\n")
    if result["summary"]=="rejected" or (n==0 and result["summary"]!="sanitized"):
        raise SystemExit("No admissible validated public summary")

if __name__=="__main__":
    if sys.argv[1:]==["preflight"]: preflight()
    elif sys.argv[1:]==["receipt"]: receipt()
    else: raise SystemExit("Expected preflight or receipt")
