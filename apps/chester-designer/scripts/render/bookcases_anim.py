"""519 Chester bookcases: a short Cycles open/close animation of one option, from the scene package (gpu-pkg).

    blender -b --factory-startup --python bookcases_anim.py -- \
        --pkg <unzipped gpu-pkg dir> --option 1|A|B|C --out <frames dir> \
        [--worker 0 --workers 1] [--samples 64] [--res 1280x720] [--denoise batch|oidn|none] [--seed 7] [--first N --last M]

Run it on Colab (or any GPU box), never on the fanless Mac. It never saves a .blend.

The package holds, per option, room-<k>.glb (the house without the moving leaves, exported from the app's own viewer)
and leaf-<k>-<n>.glb (each moving leaf alone), plus motion.json: for each leaf its world move (slide: direction and
travel in metres) or turn (swing: pivot point and degrees), and the timeline (open -> closed -> open, eased) the
Mutiny checks were run on. glTF lands in model metres (X east, Y north, Z up), as render_job.py's notes say.

Workers: frames are split odd/even (frame % workers == worker); each worker renders into its own temp dir and a
background thread copies each finished frame to --out, so a slow Drive mount never stalls the GPU. Same --seed in
every worker. With --denoise batch the frames are noisy multilayer EXRs with denoising passes (albedo, normal), and
colab_bookcases.py denoises them in one pass at the end; never mix batch- and per-frame-denoised frames in one cut.
Prints one line per frame and nothing else (the colab bridge dies on big output).
"""
import json
import math
import os
import queue
import shutil
import sys
import tempfile
import threading
import time

import bpy
from mathutils import Matrix, Vector


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    o = {"pkg": None, "option": "1", "out": None, "worker": "0", "workers": "1", "samples": "64", "res": "1280x720",
         "denoise": "batch", "seed": "7", "first": None, "last": None, "device": "GPU"}
    for i in range(0, len(a), 2):
        o[a[i].lstrip("-")] = a[i + 1]
    return o


def enum_ids(owner, prop):
    return [i.identifier for i in owner.bl_rna.properties[prop].enum_items]


def set_input(node, names, value):
    for n in ([names] if isinstance(names, str) else names):
        if n in node.inputs:
            node.inputs[n].default_value = value
            return True
    return False


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [ob for ob in bpy.data.objects if ob not in before]
    for ob in list(new):  # the viewer's own lights and shadow catcher stay out of a path-traced scene
        if ob.type in ("LIGHT", "CAMERA") or "ground-shadow" in ob.name.lower() or "light-emitter" in ob.name.lower():
            bpy.data.objects.remove(ob, do_unlink=True)
            new.remove(ob)
    return new


def rig(objs, name):
    """Parent a leaf's imported objects to one empty, so one transform moves it."""
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    for ob in objs:
        if ob.parent is None:
            ob.parent = e
    return e


def gpu(sc, o):
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    dev = "CPU"
    if o["device"].upper() == "GPU":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA", "METAL", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = backend
            except TypeError:
                continue
            prefs.get_devices()
            if any(d.type == backend for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == backend
                cy.device = "GPU"
                dev = backend
                break
    cy.samples = int(o["samples"])
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.03
    cy.seed = int(o["seed"])
    cy.use_animated_seed = False  # same noise pattern in every worker and frame: no shimmer between odd and even
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.sample_clamp_indirect = 8.0
    batch = o["denoise"] == "batch"
    cy.use_denoising = o["denoise"] == "oidn"
    if cy.use_denoising and "OPENIMAGEDENOISE" in enum_ids(cy, "denoiser"):
        cy.denoiser = "OPENIMAGEDENOISE"
    vl = sc.view_layers[0]
    if batch:
        vl.cycles.denoising_store_passes = True  # Denoising Albedo / Normal for the batch pass
        sc.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
        sc.render.image_settings.color_depth = "16"
        sc.render.image_settings.exr_codec = "DWAA"
    else:
        sc.render.image_settings.file_format = "PNG"
    w, h = (int(v) for v in o["res"].split("x"))
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            sc.view_settings.view_transform = vt
            break
        except TypeError:
            continue
    return dev


def world_and_light(sc, room):
    world = bpy.data.worlds.new("sky")
    sc.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    set_input(bg, "Color", (0.55, 0.68, 0.85, 1.0))
    bg.inputs["Strength"].default_value = 0.6
    sd = bpy.data.lights.new("sun", "SUN")
    sd.energy = 3.0
    sd.angle = math.radians(0.53)
    so = bpy.data.objects.new("sun", sd)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), 0, math.radians(200))
    # a warm ceiling panel over the living room (stand-in: the model has no light fixtures)
    ld = bpy.data.lights.new("room", "AREA")
    ld.shape = "DISK"
    ld.size = 1.0
    ld.energy = 160
    ld.color = (1.0, 0.8, 0.6)
    lo = bpy.data.objects.new("room", ld)
    lo.location = tuple(room["light"])
    sc.collection.objects.link(lo)


def camera(sc, cam):
    cd = bpy.data.cameras.new("cam")
    cd.sensor_fit = "VERTICAL"
    cd.angle = math.radians(cam["fovDegVertical"])
    ob = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(ob)
    eye, tgt = Vector(cam["eye"]), Vector(cam["target"])
    ob.location = eye
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = (eye - tgt).to_track_quat("Z", "Y")
    sc.camera = ob


def pose(rigs, leaves, s):
    for e, lf in zip(rigs, leaves):
        if lf["kind"] == "slide":
            e.matrix_world = Matrix.Translation(Vector(lf["dir"]) * lf["travelM"] * s)
        else:
            p = Vector(lf["pivot"])
            e.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(math.radians(lf["turnDeg"] * s), 4, "Z") @ Matrix.Translation(-p)


def main():
    o = args()
    pkg, k = os.path.abspath(o["pkg"]), o["option"]
    motion = json.load(open(os.path.join(pkg, "motion.json")))
    opt = motion["options"][k]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    import_glb(os.path.join(pkg, opt["room"]))
    rigs = [rig(import_glb(os.path.join(pkg, lf["glb"])), lf["mark"]) for lf in opt["leaves"]]
    world_and_light(sc, motion)
    camera(sc, motion["camera"])
    dev = gpu(sc, o)
    tl = motion["timeline"]
    first, last = int(o["first"] or 0), int(o["last"] or len(tl) - 1)
    mine = [i for i in range(first, last + 1) if i % int(o["workers"]) == int(o["worker"])]
    out = os.path.abspath(o["out"])
    os.makedirs(out, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix=f"bc-{k}-w{o['worker']}-", dir="/dev/shm" if os.path.isdir("/dev/shm") else None)
    q = queue.Queue()

    def upload():
        while True:
            item = q.get()
            if item is None:
                return
            src, dst = item
            shutil.copy2(src, dst + ".part")
            os.replace(dst + ".part", dst)
            os.remove(src)

    th = threading.Thread(target=upload, daemon=True)
    th.start()
    ext = ".exr" if o["denoise"] == "batch" else ".png"
    for i in mine:
        dst = os.path.join(out, f"{k}-{i:04d}{ext}")
        if os.path.exists(dst):  # resume after a reclaimed runtime
            continue
        pose(rigs, opt["leaves"], tl[i])
        sc.render.filepath = os.path.join(tmp, f"{k}-{i:04d}{ext}")
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        q.put((sc.render.filepath, dst))
        print(f"BC-FRAME {k} {i} {round(time.time() - t0, 1)} s {dev}", flush=True)
    q.put(None)
    th.join()
    print(f"BC-WORKER-DONE {k} worker {o['worker']}/{o['workers']} frames {len(mine)}", flush=True)


main()
