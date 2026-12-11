"""Colab runner for Render this view: render job files from the app, drafts first, then finals.

In a Colab cell (GPU runtime, T4 is plenty), with Drive mounted:

    !python /content/drive/MyDrive/chester-render/colab_render.py \
        --jobs /content/drive/MyDrive/chester-render/jobs --out /content/drive/MyDrive/chester-render/stills

Every job (.glb saved by Render this view) gets a draft (600x400, 32 samples, seconds) per mood, then a final
(2400x1600, up to 1024 adaptive samples, minutes) per mood. Jobs that share a pair key (Render before and after)
also get a side-by-side before | after image per mood and quality.

Prints one short line per still and nothing else: the colab-mcp bridge dies on big cell output, so images and logs
stay in files. Blender's own log for each still goes to <out>/logs/.
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER_URL = "https://download.blender.org/release/Blender4.2/blender-4.2.3-linux-x64.tar.xz"


def find_blender(want):
    for b in [want, os.environ.get("BLENDER"), "/content/blender/blender", shutil.which("blender")]:
        if b and os.path.exists(b):
            return b
    dest = "/content/blender"
    print("installing Blender 4.2 LTS into /content/blender (about a minute)", flush=True)
    tmp = "/content/blender.tar.xz"
    urllib.request.urlretrieve(BLENDER_URL, tmp)
    with tarfile.open(tmp) as t:
        t.extractall("/content")
    top = next(p for p in glob.glob("/content/blender-4.2*") if os.path.isdir(p))
    if os.path.exists(dest):
        shutil.rmtree(dest)
    os.rename(top, dest)
    os.remove(tmp)
    return dest + "/blender"


def job_meta(path):
    import struct
    with open(path, "rb") as f:
        _m, _v, _t, jlen, _jt = struct.unpack("<IIIII", f.read(20))
        return json.loads(f.read(jlen))["asset"]["extras"]["chesterRenderJob"]


def render(blender, job, mood, quality, out, device, note):
    logs = os.path.join(out, "logs")
    os.makedirs(logs, exist_ok=True)
    stem = f"{os.path.splitext(os.path.basename(job))[0]}-{mood}-{quality}"
    cmd = [blender, "-b", "--factory-startup", "--python", os.path.join(HERE, "render_job.py"), "--",
           "--job", job, "--mood", mood, "--quality", quality, "--out-dir", out, "--device", device, "--note", note]
    t0 = time.time()
    with open(os.path.join(logs, stem + ".log"), "w") as log:
        rc = subprocess.call(cmd, stdout=log, stderr=subprocess.STDOUT)
    done = None
    with open(os.path.join(logs, stem + ".log")) as log:
        for line in log:
            if line.startswith("CHESTER-RENDER-DONE"):
                done = json.loads(line.split(" ", 1)[1])
    if rc or not done:
        print(f"FAILED {stem} (exit {rc}); see logs/{stem}.log", flush=True)
        return None
    print(f"{done['image']}: render {done['renderSeconds']} s, wall {round(time.time() - t0, 1)} s, {done['device']} {done['gpu']}", flush=True)
    return done


def side_by_side(out, pairs):
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return
    for key, sides in pairs.items():
        if "before" not in sides or "after" not in sides:
            continue
        for png in sorted(glob.glob(os.path.join(out, sides["before"] + "-*.png"))):
            tail = png[len(os.path.join(out, sides["before"])):]
            other = os.path.join(out, sides["after"] + tail)
            if not os.path.exists(other):
                continue
            a, b = Image.open(png).convert("RGB"), Image.open(other).convert("RGB")
            gap = max(8, a.width // 100)
            sheet = Image.new("RGB", (a.width * 2 + gap, a.height), (246, 242, 234))
            sheet.paste(a, (0, 0))
            sheet.paste(b, (a.width + gap, 0))
            d = ImageDraw.Draw(sheet)
            for x, t in ((gap, "Before"), (a.width + 2 * gap, "After")):
                d.text((x, gap), t, fill=(255, 255, 255))
            name = os.path.join(out, f"pair-{key}{tail}")
            sheet.save(name)
            print(f"pair: {os.path.basename(name)}", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", required=True, help="a folder of job .glb files, or one file")
    ap.add_argument("--out", required=True)
    ap.add_argument("--moods", default="day,dusk,lights-on")
    ap.add_argument("--qualities", default="draft,final")
    ap.add_argument("--device", default="GPU")
    ap.add_argument("--blender", default=None)
    ap.add_argument("--note", default="")
    a = ap.parse_args()
    jobs = sorted(glob.glob(os.path.join(a.jobs, "*.glb"))) if os.path.isdir(a.jobs) else [a.jobs]
    if not jobs:
        sys.exit(f"no job files in {a.jobs}")
    blender = find_blender(a.blender)
    os.makedirs(a.out, exist_ok=True)
    pairs = {}
    for j in jobs:
        meta = job_meta(j)
        if meta.get("pair"):
            pairs.setdefault(meta["pair"]["key"], {})[meta["pair"]["side"]] = os.path.splitext(os.path.basename(j))[0]
    print(f"{len(jobs)} job(s), moods {a.moods}, {a.qualities}; Blender at {blender}", flush=True)
    for quality in a.qualities.split(","):  # every draft first: framing is checked before anyone waits on a final
        for j in jobs:
            for mood in a.moods.split(","):
                render(blender, j, mood, quality, a.out, a.device, a.note)
        side_by_side(a.out, pairs)


main()
