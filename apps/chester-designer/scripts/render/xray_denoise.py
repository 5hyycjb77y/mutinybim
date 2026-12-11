"""Batch-denoise the noisy multilayer EXRs from xray_anim.py (--denoise batch) in one Blender run, with a soft glow.

    blender -b --factory-startup --python xray_denoise.py -- --in <exr dir> --out <png dir> [--glow 1]

The compositor's Denoise node (OIDN) with the frames' own Denoising Albedo / Normal passes, then a Glare node (fog
glow) so the circuits and ducts bloom a little. Same method as bookcases_denoise.py. Skips frames already done.
One short line per frame.
"""
import glob
import os
import sys
import time

import bpy


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    o = dict(zip([x.lstrip("-") for x in a[0::2]], a[1::2]))
    src, out, glow = os.path.abspath(o["in"]), os.path.abspath(o["out"]), o.get("glow", "1") != "0"
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.use_nodes = True
    nt = sc.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    img, den, comp = nt.nodes.new("CompositorNodeImage"), nt.nodes.new("CompositorNodeDenoise"), nt.nodes.new("CompositorNodeComposite")
    gl = nt.nodes.new("CompositorNodeGlare") if glow else None
    if gl is not None:
        for attr, val in (("glare_type", "FOG_GLOW"), ("quality", "HIGH"), ("threshold", 1.0), ("size", 7), ("mix", -0.6)):
            try:
                setattr(gl, attr, val)
            except Exception:
                pass
    sc.render.image_settings.file_format = "PNG"
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            sc.view_settings.view_transform = vt
            break
        except TypeError:
            continue
    for f in sorted(glob.glob(os.path.join(src, "*.exr"))):
        dst = os.path.join(out, os.path.splitext(os.path.basename(f))[0] + ".png")
        if os.path.exists(dst):
            continue
        t0 = time.time()
        im = bpy.data.images.load(f)
        img.image = im
        for l in list(nt.links):
            nt.links.remove(l)
        outs = {s.name: s for s in img.outputs if s.enabled}
        nt.links.new(outs.get("Image") or outs.get("Combined"), den.inputs["Image"])
        if "Denoising Albedo" in outs:
            nt.links.new(outs["Denoising Albedo"], den.inputs["Albedo"])
        if "Denoising Normal" in outs:
            nt.links.new(outs["Denoising Normal"], den.inputs["Normal"])
        if gl is not None:
            nt.links.new(den.outputs["Image"], gl.inputs["Image"])
            nt.links.new(gl.outputs["Image"], comp.inputs["Image"])
        else:
            nt.links.new(den.outputs["Image"], comp.inputs["Image"])
        sc.render.resolution_x, sc.render.resolution_y = im.size[0], im.size[1]
        sc.render.resolution_percentage = 100
        sc.render.filepath = dst
        bpy.ops.render.render(write_still=True)
        bpy.data.images.remove(im)
        print(f"XR-DENOISED {os.path.basename(dst)} {round(time.time() - t0, 1)} s", flush=True)


main()
