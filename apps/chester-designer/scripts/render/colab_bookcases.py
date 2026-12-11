"""Colab runner for the 519 Chester bookcase animations (gpu-pkg). Do not run on the Mac.

In a Colab cell (GPU runtime; check `nvidia-smi -l 5` in Colab's Terminal that the GPU is busy), with Drive mounted:

    !python /content/drive/MyDrive/chester-render/bookcases/colab_bookcases.py \
        --pkg /content/drive/MyDrive/chester-render/bookcases --options 1,A,B,C --workers 2 --out /content/drive/MyDrive/chester-render/bookcases/out

Per option: W Blender workers on the one GPU (odd/even frames, own temp dirs, same seed), each copying its frames to
Drive from a background thread; then a check that no frame is missing; then one batch-denoise pass; then ffmpeg into
bookcases-<k>-cycles.mp4 (H.264, yuv420p). Re-running resumes: finished frames are skipped.
MEASURE FIRST (Mike's notes, 4 Dec): run --options 1 --last 19 with --workers 1, then 2, then 3, and compare the
frames/hour lines this prints before rendering everything. Prints one short line per frame and per stage, nothing else.
"""
import argparse
import glob
import os
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER_URL = "https://download.blender.org/release/Blender4.2/blender-4.2.3-linux-x64.tar.xz"


def find_blender():
    for b in [os.environ.get("BLENDER"), "/content/blender/blender", shutil.which("blender")]:
        if b and os.path.exists(b):
            return b
    print("installing Blender 4.2 LTS into /content/blender (about a minute)", flush=True)
    tmp = "/content/blender.tar.xz"
    urllib.request.urlretrieve(BLENDER_URL, tmp)
    with tarfile.open(tmp) as t:
        t.extractall("/content")
    top = next(p for p in glob.glob("/content/blender-4.2*") if os.path.isdir(p))
    os.rename(top, "/content/blender")
    os.remove(tmp)
    return "/content/blender/blender"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--pkg", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--options", default="1")
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--samples", default="64")
    p.add_argument("--res", default="1280x720")
    p.add_argument("--first", default=None)
    p.add_argument("--last", default=None)
    a = p.parse_args()
    blender = find_blender()
    os.makedirs(os.path.join(a.out, "logs"), exist_ok=True)
    for k in a.options.split(","):
        raw, fin = os.path.join(a.out, f"{k}-exr"), os.path.join(a.out, f"{k}-png")
        t0 = time.time()
        procs = []
        for w in range(a.workers):
            cmd = [blender, "-b", "--factory-startup", "--python", os.path.join(HERE, "bookcases_anim.py"), "--",
                   "--pkg", a.pkg, "--option", k, "--out", raw, "--worker", str(w), "--workers", str(a.workers),
                   "--samples", a.samples, "--res", a.res, "--denoise", "batch", "--seed", "7"]
            if a.first:
                cmd += ["--first", a.first]
            if a.last:
                cmd += ["--last", a.last]
            procs.append(subprocess.Popen(cmd, stdout=open(os.path.join(a.out, "logs", f"{k}-w{w}.log"), "w"), stderr=subprocess.STDOUT))
        for pr in procs:
            pr.wait()
        frames = sorted(glob.glob(os.path.join(raw, "*.exr")))
        hours = (time.time() - t0) / 3600
        print(f"option {k}: {len(frames)} frames in {round(hours * 60, 1)} min with {a.workers} worker(s) = {round(len(frames) / max(hours, 1e-6))} frames/hour", flush=True)
        import json
        n = len(json.load(open(os.path.join(a.pkg, "motion.json")))["timeline"])
        lo, hi = int(a.first or 0), int(a.last or n - 1)
        missing = [i for i in range(lo, hi + 1) if not os.path.exists(os.path.join(raw, f"{k}-{i:04d}.exr"))]
        if missing:
            print(f"option {k}: MISSING frames {missing[:20]}{'...' if len(missing) > 20 else ''}; re-run to resume", flush=True)
            continue
        subprocess.call([blender, "-b", "--factory-startup", "--python", os.path.join(HERE, "bookcases_denoise.py"), "--", "--in", raw, "--out", fin],
                        stdout=open(os.path.join(a.out, "logs", f"{k}-denoise.log"), "w"), stderr=subprocess.STDOUT)
        mp4 = os.path.join(a.out, f"bookcases-{k}-cycles.mp4")
        subprocess.call(["ffmpeg", "-loglevel", "error", "-y", "-framerate", "24", "-start_number", str(lo), "-i", os.path.join(fin, f"{k}-%04d.png"),
                         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", mp4])
        print(f"option {k}: {mp4}", flush=True)


if __name__ == "__main__":
    main()
