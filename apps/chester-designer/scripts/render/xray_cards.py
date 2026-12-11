"""Lay the text cards over the denoised frames: plain Python with Pillow (Colab has it), no Blender.

    python3 xray_cards.py --pkg <gpu-pkg dir> --in <png dir> --out <png dir>

The cards are the PNGs in <pkg>/cards/ (1920x1080, transparent), drawn by the app's driver from xray-scene.json, so
the words are the ones the preview showed. Each frame's alpha per card comes from the scene's timeline. Frames of any
size are handled (the cards are scaled to fit). Skips frames already done. One short line per 50 frames.
"""
import argparse
import glob
import json
import os
import re

from PIL import Image


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--pkg", required=True)
    p.add_argument("--in", dest="src", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    S = json.load(open(os.path.join(a.pkg, "xray-scene.json")))
    cards = {c["id"]: Image.open(os.path.join(a.pkg, "cards", f"{c['id']}.png")).convert("RGBA") for c in S["cards"]}
    os.makedirs(a.out, exist_ok=True)
    scaled = {}
    done = 0
    for f in sorted(glob.glob(os.path.join(a.src, "xray-*.png"))):
        dst = os.path.join(a.out, os.path.basename(f))
        if os.path.exists(dst):
            continue
        i = int(re.search(r"(\d+)\.png$", f).group(1))
        im = Image.open(f).convert("RGBA")
        for cid, alpha in S["timeline"][i]["cards"].items():
            if alpha <= 0.001:
                continue
            key = (cid, im.size)
            if key not in scaled:
                scaled[key] = cards[cid].resize(im.size, Image.LANCZOS)
            c = scaled[key]
            if alpha < 0.999:
                c = c.copy()
                c.putalpha(c.getchannel("A").point(lambda v: int(v * alpha)))
            im = Image.alpha_composite(im, c)
        im.convert("RGB").save(dst)
        done += 1
        if done % 50 == 0:
            print(f"XR-CARDS {done} frames", flush=True)
    print(f"XR-CARDS done {done} frames", flush=True)


if __name__ == "__main__":
    main()
