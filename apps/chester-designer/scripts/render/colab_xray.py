"""Colab runner for the 519 Chester x-ray film (gpu-pkg). Do not run on the Mac.

In a Colab cell (GPU runtime; check `nvidia-smi -l 5` in Colab's Terminal that the GPU is busy), with Drive mounted:

    !python /content/drive/MyDrive/chester-render/xray/colab_xray.py \
        --pkg /content/drive/MyDrive/chester-render/xray --out /content/drive/MyDrive/chester-render/xray/out --workers 2

W Blender workers on the one GPU (frames split by index, own temp dirs, same seed), each copying its frames to Drive
from a background thread; then a check that no frame is missing; then one batch-denoise pass (with a soft glow); then
the text cards (Pillow); then ffmpeg into chester-xray-cycles.mp4 (H.264, yuv420p, 24 fps). Re-running resumes:
finished frames are skipped at every stage.
MEASURE FIRST: --last 19 with --workers 1, then 2, then 3 (each into its own --out); compare the frames/hour lines.
DRAFT: --draft renders every 4th frame at 960x540, 16 samples, into <out>/draft, for a look at the light before the
full run. Prints one short line per stage, nothing else (the bridge dies on big cell output).
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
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
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--samples", default="64")
    p.add_argument("--res", default="1920x1080")
    p.add_argument("--first", default=None)
    p.add_argument("--last", default=None)
    p.add_argument("--step", default="1")
    p.add_argument("--exposure", default="0")
    p.add_argument("--xray", default="0.35", help="glow strength of the glass edges")
    p.add_argument("--draft", action="store_true", help="every 4th frame, 960x540, 16 samples, into <out>/draft")
    a = p.parse_args()
    if a.draft:
        a.out, a.res, a.samples, a.step = os.path.join(a.out, "draft"), "960x540", "16", "4"
    blender = find_blender()
    os.makedirs(os.path.join(a.out, "logs"), exist_ok=True)
    raw, den, fin = (os.path.join(a.out, d) for d in ("exr", "denoised", "final"))
    n = len(json.load(open(os.path.join(a.pkg, "xray-scene.json")))["timeline"])
    lo, hi, step = int(a.first or 0), int(a.last or n - 1), int(a.step)
    want = list(range(lo, hi + 1, step))
    t0 = time.time()
    procs = []
    for w in range(a.workers):
        cmd = [blender, "-b", "--factory-startup", "--python", os.path.join(HERE, "xray_anim.py"), "--",
               "--pkg", a.pkg, "--out", raw, "--worker", str(w), "--workers", str(a.workers), "--samples", a.samples,
               "--res", a.res, "--denoise", "batch", "--seed", "7", "--first", str(lo), "--last", str(hi), "--step", str(step),
               "--exposure", a.exposure, "--xray", a.xray]
        procs.append(subprocess.Popen(cmd, stdout=open(os.path.join(a.out, "logs", f"w{w}.log"), "a"), stderr=subprocess.STDOUT))
    for pr in procs:
        pr.wait()
    have = [i for i in want if os.path.exists(os.path.join(raw, f"xray-{i:04d}.exr"))]
    hours = (time.time() - t0) / 3600
    print(f"render: {len(have)}/{len(want)} frames on disk, {round(hours * 60, 1)} min this run with {a.workers} worker(s) "
          f"= {round(len(have) / max(hours, 1e-6))} frames/hour (counts resumed frames too: measure on an empty --out)", flush=True)
    missing = [i for i in want if i not in set(have)]
    if missing:
        print(f"MISSING frames {missing[:20]}{'...' if len(missing) > 20 else ''}; re-run to resume (logs in {a.out}/logs)", flush=True)
        return
    subprocess.call([blender, "-b", "--factory-startup", "--python", os.path.join(HERE, "xray_denoise.py"), "--", "--in", raw, "--out", den],
                    stdout=open(os.path.join(a.out, "logs", "denoise.log"), "a"), stderr=subprocess.STDOUT)
    print(f"denoise: {len(glob.glob(os.path.join(den, '*.png')))} frames", flush=True)
    subprocess.call(["python3", os.path.join(HERE, "xray_cards.py"), "--pkg", a.pkg, "--in", den, "--out", fin],
                    stdout=open(os.path.join(a.out, "logs", "cards.log"), "a"), stderr=subprocess.STDOUT)
    # ffmpeg reads a numbered sequence: link the (possibly stepped) frames as 0..k-1
    seq = os.path.join(a.out, "seq")
    shutil.rmtree(seq, ignore_errors=True)
    os.makedirs(seq)
    for k, i in enumerate(want):
        os.symlink(os.path.join(fin, f"xray-{i:04d}.png"), os.path.join(seq, f"s{k:04d}.png"))
    mp4 = os.path.join(a.out, "chester-xray-cycles.mp4" if not a.draft else "chester-xray-draft.mp4")
    rate = str(24 // step) if 24 % step == 0 else "24"
    subprocess.call(["ffmpeg", "-loglevel", "error", "-y", "-framerate", rate, "-i", os.path.join(seq, "s%04d.png"),
                     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", mp4])
    print(f"done: {mp4}", flush=True)


if __name__ == "__main__":
    main()
