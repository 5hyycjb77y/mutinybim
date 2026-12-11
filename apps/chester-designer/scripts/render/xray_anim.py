"""519 Chester x-ray film: renders frames of the timeline in xray-scene.json with Cycles, from the GPU package.

    blender -b --factory-startup --python xray_anim.py -- \
        --pkg <unzipped gpu-pkg dir> --out <frames dir> \
        [--worker 0 --workers 1] [--samples 64] [--res 1920x1080] [--denoise batch|oidn|none] [--seed 7]
        [--first N --last M] [--step 1] [--exposure 0] [--xray 0.35]

Run it on Colab (or any GPU box), never on the fanless Mac. It never saves a .blend.

The package holds the house as four GLBs exported from the app's own viewer (glTF lands in model metres, X east,
Y north, Z up): xray-shell.glb (walls, roofs, ceilings, windows, doors, the house's outside parts: it fades to glass),
xray-interior.glb (floors, furniture, kitchen, pipes), xray-site.glb (paving, lawn, fences) and xray-equip.glb (the
heat-pump unit, pad, disconnect, line-set cover and the bump-out: they stay solid). xray-scene.json (from
xray-scene.mts) holds the overlays as orthogonal polylines, the two findings, and one row per frame: the camera, the
glass amount, how far each circuit and duct has grown, the dims and the card alphas. The cards are composited later
(xray_cards.py), so this script renders no text.

Workers: frames are split by index (frame % workers == worker); each worker renders into its own temp dir and a
background thread copies each finished frame to --out. Same --seed everywhere. With --denoise batch the frames are
noisy multilayer EXRs with denoising passes, and xray_denoise.py denoises them in one pass at the end.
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
from mathutils import Vector


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    o = {"pkg": None, "out": None, "worker": "0", "workers": "1", "samples": "64", "res": "1920x1080", "denoise": "batch",
         "seed": "7", "first": None, "last": None, "step": "1", "exposure": "0", "xray": "0.35", "device": "GPU"}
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


def hex_rgb(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb) + (1.0,)


# ---------------------------------------------------------------- the house

def import_layer(path):
    """Import one layer GLB. Checked on the exported files: every mesh sits under a node carrying the twin's elementId
    (or, for furniture, under a "visual-asset:<part>" node in the interior layer); the viewer's helpers are not
    exported as meshes. Its lights and cameras are dropped; line primitives (edge outlines) import as loose edges and
    don't render."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [ob for ob in bpy.data.objects if ob not in before]
    keep = []
    for ob in new:
        if ob.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(ob, do_unlink=True)
        else:
            keep.append(ob)
    return [ob for ob in keep if ob.type == "MESH"]


def own_materials(objs):
    """Single-user copies, so a change to the shell's look never reaches a material another layer shares."""
    mats = []
    for ob in objs:
        for slot in ob.material_slots:
            if slot.material is not None:
                slot.material = slot.material.copy()
                mats.append(slot.material)
    return mats


def glass_patch(mats, strength):
    """material -> mix(own surface, x-ray) driven by one Mix factor per material; the x-ray look is a mostly transparent
    surface with a soft cool glow at grazing angles (edges read, faces vanish). Returns the Mix nodes to drive."""
    mixes = []
    for mat in mats:
        if not mat.use_nodes:
            mat.use_nodes = True
        nt = mat.node_tree
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) or \
            next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if out is None or not out.inputs["Surface"].is_linked:
            continue
        src = out.inputs["Surface"].links[0].from_socket
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.2
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (0.42, 0.72, 1.0, 1.0)
        em.inputs["Strength"].default_value = strength
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        xr = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lw.outputs["Facing"], xr.inputs[0])
        nt.links.new(tr.outputs[0], xr.inputs[1])
        nt.links.new(em.outputs[0], xr.inputs[2])
        mix = nt.nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = 0.0
        nt.links.new(src, mix.inputs[1])
        nt.links.new(xr.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
        mixes.append(mix)
    return mixes


def fix_glass():
    """Transmissive window glass passes shadow rays (caustics are off), as in render_job.py."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        tw = next((bsdf.inputs[n] for n in ("Transmission Weight", "Transmission") if n in bsdf.inputs), None)
        if tw is None or tw.is_linked or tw.default_value < 0.3 or not bsdf.outputs[0].is_linked:
            continue
        to = bsdf.outputs[0].links[0].to_socket
        lp = nt.nodes.new("ShaderNodeLightPath")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs[0])
        nt.links.new(bsdf.outputs[0], mix.inputs[1])
        nt.links.new(tr.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], to)


# ---------------------------------------------------------------- overlays

def glow_material(name, hexcol):
    """Emission mixed with transparency: Fac 0 = invisible, 1 = full glow. Returns (material, mix, emission)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = hex_rgb(hexcol)
    em.inputs["Strength"].default_value = 6.0
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return {"mat": m, "mix": mix, "em": em}


def tube(name, pts, radius, g):
    """One polyline as a beveled curve; it grows from its first point with bevel_factor_end (0..1 of its length)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    cu.use_fill_caps = True
    modes = enum_ids(cu, "bevel_factor_mapping_end")
    for want in ("SPLINE", "SEGMENTS", "RESOLUTION"):
        if want in modes:
            cu.bevel_factor_mapping_end = want
            break
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (q[0], q[1], q[2], 1.0)
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    cu.materials.append(g["mat"])
    return ob


def box(name, lo, hi, g):
    me = bpy.data.meshes.new(name)
    x0, y0, z0 = lo
    x1, y1, z1 = hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me.from_pydata(v, [], f)
    me.update()
    me.materials.append(g["mat"])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def cube_at(name, c, size, g):
    return box(name, [c[j] - size[j] / 2 for j in range(3)], [c[j] + size[j] / 2 for j in range(3)], g)


def show(ob, on):
    ob.hide_render = not on
    ob.hide_viewport = not on


def grow(ob, f):
    show(ob, f > 0.001)
    ob.data.bevel_factor_end = max(0.001, min(1.0, f))


# ---------------------------------------------------------------- light, camera, Cycles

def dusk(sc, rooms):
    """A clear dusk: sun 2 degrees up in the south-west (stand-in: the film is not tied to a date or place), a sky model,
    one warm ceiling disc per room (the model has no fixtures). Returns the room lights to dim under the glass."""
    elev, az = 2.0, 235.0
    a, e = math.radians(az), math.radians(elev)
    sv = Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
    sd = bpy.data.lights.new("sun", "SUN")
    sd.angle = math.radians(0.53)
    sd.energy = 1.2
    sd.color = (1.0, 0.6, 0.35)
    so = bpy.data.objects.new("sun", sd)
    sc.collection.objects.link(so)
    so.rotation_mode = "QUATERNION"
    so.rotation_quaternion = sv.to_track_quat("Z", "Y")
    world = bpy.data.worlds.new("sky")
    sc.world = world
    world.use_nodes = True
    wnt = world.node_tree
    bg = next(n for n in wnt.nodes if n.type == "BACKGROUND")
    sky = wnt.nodes.new("ShaderNodeTexSky")
    types = enum_ids(sky, "sky_type")
    for want in ("NISHITA", "MULTIPLE_SCATTERING", "SINGLE_SCATTERING", "HOSEK_WILKIE", "PREETHAM"):
        if want in types:
            sky.sky_type = want
            break
    for attr, val in (("sun_disc", False), ("sun_elevation", e), ("sun_rotation", math.atan2(sv.x, sv.y)), ("altitude", 0.0),
                      ("air_density", 1.0), ("dust_density", 2.0), ("ozone_density", 1.0)):
        if hasattr(sky, attr):
            try:
                setattr(sky, attr, val)
            except Exception:
                pass
    if sky.sky_type in ("HOSEK_WILKIE", "PREETHAM"):
        sky.sun_direction = sv
    wnt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.35
    lights = []
    for r in rooms:
        ld = bpy.data.lights.new(f"room:{r['name']}", "AREA")
        ld.shape = "DISK"
        ld.size = max(0.3, min(1.2, math.sqrt(r["area"]) * 0.18))
        ld.energy = 10.0 * max(1.0, r["area"])
        ld.color = (1.0, 0.72, 0.46)
        ob = bpy.data.objects.new(ld.name, ld)
        ob.location = tuple(r["centre"])
        sc.collection.objects.link(ob)
        lights.append((ld, ld.energy))
    # ground beyond the site slabs
    m = bpy.data.materials.new("stand-in:ground")
    m.use_nodes = True
    bsdf = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    set_input(bsdf, "Base Color", (0.05, 0.08, 0.04, 1.0))
    set_input(bsdf, "Roughness", 0.95)
    me = bpy.data.meshes.new("ground")
    s = 200.0
    me.from_pydata([(-s, -s, -0.03), (s, -s, -0.03), (s, s, -0.03), (-s, s, -0.03)], [], [(0, 1, 2, 3)])
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new("ground", me))
    return lights


def cycles(sc, o):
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
    cy.use_animated_seed = False
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.sample_clamp_indirect = 8.0
    cy.max_bounces = 6
    cy.transparent_max_bounces = 64  # under the glass a ray crosses many walls: too few bounces turns them black
    sc.render.use_persistent_data = True  # only materials, curves and the camera change per frame
    batch = o["denoise"] == "batch"
    cy.use_denoising = o["denoise"] == "oidn"
    if cy.use_denoising and "OPENIMAGEDENOISE" in enum_ids(cy, "denoiser"):
        cy.denoiser = "OPENIMAGEDENOISE"
    vl = sc.view_layers[0]
    if batch:
        vl.cycles.denoising_store_passes = True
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
    sc.view_settings.exposure = float(o["exposure"])
    return dev


def make_camera(sc):
    cd = bpy.data.cameras.new("cam")
    cd.sensor_fit = "VERTICAL"
    cd.clip_start = 0.05
    cd.clip_end = 400
    ob = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(ob)
    ob.rotation_mode = "QUATERNION"
    sc.camera = ob
    return ob


def aim(ob, cam):
    eye, tgt = Vector(cam["eye"]), Vector(cam["target"])
    ob.location = eye
    ob.rotation_quaternion = (eye - tgt).to_track_quat("Z", "Y")
    ob.data.angle = math.radians(cam["fov"])  # sensor_fit VERTICAL: this is the vertical fov, as in the viewer


# ---------------------------------------------------------------- build + per-frame state (mirrors xray-driver.js apply)

def build(pkg, S, o):
    sc = bpy.context.scene
    layers = {k: import_layer(os.path.join(pkg, f"xray-{k}.glb")) for k in ("shell", "interior", "site", "equip")}
    fix_glass()
    shell_mix = glass_patch(own_materials(layers["shell"]), float(o["xray"]))
    lights = dusk(sc, S["rooms"])
    B = {"shell_mix": shell_mix, "lights": lights, "circ": [], "off": []}
    for k, c in enumerate(S["circuits"]):
        g = glow_material(f"circuit:{c['key']}", c["color"])
        runs = [tube(f"wire:{c['key']}:{i}", r, 0.012, g) for i, r in enumerate(c["runs"])]
        dev = [cube_at(f"device:{d['id']}", d["at"], (0.08, 0.08, 0.08), g) for d in c["devices"]]
        B["circ"].append({"g": g, "runs": runs, "dev": dev})
    B["offg"] = glow_material("off", "#667080")
    B["off"] = [cube_at(f"off:{d['id']}", d["at"], (0.12, 0.12, 0.12), B["offg"]) for d in S["off"]]
    B["panelg"] = glow_material("panel", "#ffffff")
    p = S["panel"]
    B["panel"] = cube_at("panel", p["at"], p["size"], B["panelg"])
    hv = S["hvac"]
    B["supg"], B["retg"], B["cug"], B["ahug"] = glow_material("supply", "#ff9f5a"), glow_material("return", "#5ad1ff"), \
        glow_material("lineset", "#d8894a"), glow_material("ahu", "#ffd9b0")
    B["lineset"] = [tube(f"lineset:{i}", r, 0.02, B["cug"]) for i, r in enumerate(hv["lineset"])]
    B["ahus"] = [cube_at(f"ahu:{a['key']}", a["at"], a["size"], B["ahug"]) for a in hv["ahus"]]
    B["sup"] = [(d["ahu"], tube(f"supply:{i}", d["run"], 0.075, B["supg"]), cube_at(f"register:{i}", d["run"][-1], (0.3, 0.15, 0.03), B["supg"]))
                for i, d in enumerate(hv["supplies"])]
    B["ret"] = [(tube(f"return:{i}", d["run"], 0.12, B["retg"]), cube_at(f"grille:{i}", d["run"][-1], (0.5, 0.3, 0.03), B["retg"]))
                for i, d in enumerate(hv["returns"])]
    z = S["findings"]["hp"]
    B["zoneg"], B["ovg"] = glow_material("zone", "#ff2a2a"), glow_material("overlap", "#ff2a2a")
    B["zone"] = box("zone:valve-side-14in", z["zone"]["min"], z["zone"]["max"], B["zoneg"])
    B["ov"] = box("zone:bump-out-overlap", [v - 0.005 for v in z["overlap"]["min"]], [v + 0.005 for v in z["overlap"]["max"]], B["ovg"])
    return B


def glow(g, opacity, strength):
    g["mix"].inputs[0].default_value = max(0.0, min(1.0, opacity))
    g["em"].inputs["Strength"].default_value = strength


def apply(B, f):
    gl = f["glass"]
    for m in B["shell_mix"]:
        m.inputs[0].default_value = gl
    for ld, e0 in B["lights"]:
        ld.energy = e0 * (1 - 0.6 * gl)
    for k, c in enumerate(B["circ"]):
        r, dim = f["circ"][k], f["circDim"]
        glow(c["g"], dim, 4.0 + 6.0 * max(0.0, 1 - abs(r - 0.9) * 4))
        for ob in c["runs"]:
            grow(ob, r if dim > 0.01 else 0)
        for ob in c["dev"]:
            show(ob, r > 0.98 and dim > 0.01)
    glow(B["offg"], 0.8 * f["circDim"], 1.0)
    for ob in B["off"]:
        show(ob, f["circ"][0] > 0 and f["circDim"] > 0.01)
    show(B["panel"], f["panel"] > 0.01)
    glow(B["panelg"], f["panel"], 4.0 + 10.0 * f["panelPulse"])
    d, dd = f["duct"], f["ductDim"]
    for ob in B["lineset"]:
        grow(ob, d["lineset"] if dd > 0.01 else 0)
    for ob in B["ahus"]:
        show(ob, d["ahu"] > 0.01 and dd > 0.01)
    glow(B["ahug"], d["ahu"] * dd, 3.0)
    for ahu, ob, reg in B["sup"]:
        grow(ob, d[ahu] if dd > 0.01 else 0)
        show(reg, d[ahu] > 0.98 and dd > 0.01)
    for ob, reg in B["ret"]:
        grow(ob, d["ret"] if dd > 0.01 else 0)
        show(reg, d["ret"] > 0.98 and dd > 0.01)
    glow(B["supg"], 0.9 * dd, 5.0)
    glow(B["retg"], 0.9 * dd, 5.0)
    glow(B["cug"], dd, 3.0)
    show(B["zone"], f["zone"] > 0.01)
    show(B["ov"], f["zone"] > 0.01)
    glow(B["zoneg"], 0.3 * f["zone"], 3.0)
    glow(B["ovg"], f["zone"] * (0.6 + 0.4 * f["zonePulse"]), 6.0)


def main():
    o = args()
    pkg = os.path.abspath(o["pkg"])
    S = json.load(open(os.path.join(pkg, "xray-scene.json")))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    B = build(pkg, S, o)
    cam = make_camera(sc)
    dev = cycles(sc, o)
    tl = S["timeline"]
    first, last, step = int(o["first"] or 0), int(o["last"] or len(tl) - 1), int(o["step"])
    frames = [i for i in range(first, last + 1) if (i - first) % step == 0]
    mine = [i for n, i in enumerate(frames) if n % int(o["workers"]) == int(o["worker"])]
    out = os.path.abspath(o["out"])
    os.makedirs(out, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix=f"xr-w{o['worker']}-", dir="/dev/shm" if os.path.isdir("/dev/shm") else None)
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
        dst = os.path.join(out, f"xray-{i:04d}{ext}")
        if os.path.exists(dst):  # resume after a reclaimed runtime
            continue
        apply(B, tl[i])
        aim(cam, tl[i]["cam"])
        sc.render.filepath = os.path.join(tmp, f"xray-{i:04d}{ext}")
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        q.put((sc.render.filepath, dst))
        print(f"XR-FRAME {i} {round(time.time() - t0, 1)} s {dev}", flush=True)
    q.put(None)
    th.join()
    print(f"XR-WORKER-DONE worker {o['worker']}/{o['workers']} frames {len(mine)}", flush=True)


main()
