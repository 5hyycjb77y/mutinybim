"""Render this view: a 519 Chester render job (.glb from the app) -> a Cycles still + sidecar JSON.

    blender -b --factory-startup --python render_job.py -- \
        --job <519-chester-render-*.glb> --mood day|dusk|lights-on --quality draft|final \
        --out-dir <dir> [--device GPU|CPU] [--denoise oidn|optix|none] [--samples N] [--res WxH] [--note "..."]

Run it on Colab (or any GPU box), never on the fanless Mac. It never opens or saves a .blend.

The job file is the app's own GLB of what she saw (finishes, furniture, a wall taken out and its beam), with the
camera, the Light tab's sun, the moods and the rooms in `asset.extras.chesterRenderJob` (src/render-job.ts).
Blender's glTF import lands it in model metres (X east, Y north, Z up), the frame the job's camera uses.

Moods:
  day        her sun from the Light tab; no lamps.
  dusk       the same day a quarter hour before sunset, with the room lights on.
  lights-on  after dark, room lights only.
Room lights are stand-ins: the model has no light fixtures (DESIGNER-ASKS N-05), so each room gets one warm
ceiling panel sized to it. The sidecar lists every stand-in.

Sun, sky, glass and Cycles settings follow lane 4's scripts/chester-render/render.py (branch claude/chester-render):
shader nodes looked up by type, enums try-assigned, glass passes shadow rays.
"""
import json
import math
import os
import struct
import sys
import time

import bpy
from mathutils import Vector

QUALITY = {"draft": {"res": (600, 400), "samples": 32}, "final": {"res": (2400, 1600), "samples": 1024}}


# ---------------------------------------------------------------- args + job

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"mood": "day", "quality": "draft", "device": "GPU", "denoise": "oidn", "note": ""}
    i = 0
    while i < len(argv):
        out[argv[i].lstrip("-").replace("-", "_")] = argv[i + 1]
        i += 2
    for k in ("job", "out_dir"):
        if k not in out:
            raise SystemExit(f"render_job.py: missing --{k.replace('_', '-')}")
    return out


def read_job(path):
    with open(path, "rb") as f:
        head = f.read(20)
        magic, _ver, _total, jlen, jtype = struct.unpack("<IIIII", head)
        if magic != 0x46546C67 or jtype != 0x4E4F534A:
            raise SystemExit("not a GLB render job")
        gltf = json.loads(f.read(jlen))
    job = (gltf.get("asset", {}).get("extras") or {}).get("chesterRenderJob")
    if not job:
        raise SystemExit("this GLB carries no chesterRenderJob (save it with Render this view)")
    return job


# ---------------------------------------------------------------- helpers

def sun_vector(elev_deg, az_deg, true_north_deg):
    """Unit vector toward the sun in model axes (X east, Y model-north). True north sits true_north_deg CCW of +Y."""
    a = math.radians(az_deg - true_north_deg)
    e = math.radians(elev_deg)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def sun_colour(elev_deg):
    t = max(0.0, min(1.0, elev_deg / 35.0))
    low, high = (1.0, 0.62, 0.36), (1.0, 0.96, 0.91)
    return tuple(low[i] + (high[i] - low[i]) * t for i in range(3))


def enum_ids(owner, prop):
    return [i.identifier for i in owner.bl_rna.properties[prop].enum_items]


def set_input(node, names, value):
    for n in names if isinstance(names, (list, tuple)) else [names]:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return True
    return False


def get_input(node, names, default=0.0):
    for n in names:
        if n in node.inputs:
            v = node.inputs[n]
            if not v.is_linked:
                return v.default_value
            return 1.0
    return default


# ---------------------------------------------------------------- scene

def clean_import():
    """Drop what the viewer exports but a path tracer shouldn't see: its lights, its contact-shadow catcher."""
    dropped = []
    for ob in list(bpy.data.objects):
        name = ob.name.lower()
        if ob.type in ("LIGHT", "CAMERA") or "ground-shadow" in name or "light-emitter" in name:
            dropped.append(ob.name)
            bpy.data.objects.remove(ob, do_unlink=True)
    return dropped


def fix_glass():
    """Transmissive materials pass shadow rays (caustics are off), so the sun reaches the room through the windows."""
    n = 0
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"), None)
        out = next((x for x in nt.nodes if x.type == "OUTPUT_MATERIAL"), None)
        if not bsdf or not out:
            continue
        if get_input(bsdf, ["Transmission Weight", "Transmission"]) < 0.3:
            continue
        set_input(bsdf, "Roughness", 0.0)
        lp = nt.nodes.new("ShaderNodeLightPath")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        tr.inputs["Color"].default_value = (0.9, 0.94, 0.94, 1.0)
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs["Fac"])
        nt.links.new(bsdf.outputs[0], mix.inputs[1])
        nt.links.new(tr.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
        n += 1
    return n


def add_ground():
    m = bpy.data.materials.new("stand-in:ground")
    m.use_nodes = True
    bsdf = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    set_input(bsdf, "Base Color", (0.09, 0.13, 0.05, 1.0))
    set_input(bsdf, "Roughness", 0.95)
    bpy.ops.mesh.primitive_plane_add(size=400, location=(7.0, 8.0, -0.12))
    bpy.context.active_object.data.materials.append(m)


def room_lights(rooms, kelvin_rgb=(1.0, 0.72, 0.46)):
    """One warm ceiling panel per room, about 4 W of Blender power per m² (a soft 2700 K room)."""
    made = 0
    for r in rooms:
        pts = r["outline"]
        if len(pts) < 3 or r.get("name", "").lower().startswith("garage"):
            continue
        # area-weighted centroid
        a = cx = cy = 0.0
        for i, p in enumerate(pts):
            q = pts[(i + 1) % len(pts)]
            c = p["x"] * q["y"] - q["x"] * p["y"]
            a += c; cx += (p["x"] + q["x"]) * c; cy += (p["y"] + q["y"]) * c
        if abs(a) < 1e-6:
            continue
        cx, cy = cx / (3 * a), cy / (3 * a)
        area = max(1.0, float(r.get("areaM2", abs(a) / 2)))
        ld = bpy.data.lights.new(f"room-light:{r['name']}", "AREA")
        ld.shape = "DISK"
        ld.size = max(0.3, min(1.2, math.sqrt(area) * 0.18))
        ld.energy = 4.0 * area
        ld.color = kelvin_rgb
        ob = bpy.data.objects.new(ld.name, ld)
        ob.location = (cx, cy, float(r.get("ceilingM", 2.44)) - 0.03)
        bpy.context.scene.collection.objects.link(ob)  # area lights face -Z: down
        made += 1
    return made


def sky_and_sun(sc, elev, az, true_north, strength_sun, strength_sky):
    sv = sun_vector(elev, az, true_north)
    if elev > -0.5:
        sd = bpy.data.lights.new("sun", "SUN")
        sd.angle = math.radians(0.53)
        sd.energy = strength_sun * max(0.0, min(1.0, math.sin(math.radians(max(elev, 0.5))) * 2.2))
        sd.color = sun_colour(elev)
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
    for want in ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING", "HOSEK_WILKIE", "PREETHAM"):
        if want in types:
            sky.sky_type = want
            break
    for attr, val in (("sun_disc", False), ("sun_elevation", math.radians(max(elev, -0.5 if elev > -6 else 0.0))),
                      ("sun_rotation", math.atan2(sv.x, sv.y)), ("altitude", 0.0),
                      ("air_density", 1.0), ("dust_density", 1.5), ("ozone_density", 1.0)):
        if hasattr(sky, attr):
            try:
                setattr(sky, attr, val)
            except Exception:
                pass
    if sky.sky_type in ("HOSEK_WILKIE", "PREETHAM"):
        sky.sun_direction = sv
    if elev <= -6:
        # After dark: a deep blue night, a whisper of skylight, no sky model.
        set_input(bg, "Color", (0.004, 0.006, 0.014, 1.0))
        bg.inputs["Strength"].default_value = 1.0
        return sky.sky_type + " (night: flat blue)"
    wnt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength_sky
    return sky.sky_type


def camera(sc, cam_job, res):
    cd = bpy.data.cameras.new("cam")
    cd.sensor_fit = "VERTICAL"
    fv = math.radians(cam_job.get("fovDegVertical", 50))
    view_aspect, out_aspect = float(cam_job.get("aspect", 1.5)), res[0] / res[1]
    if view_aspect > out_aspect:
        # Her window was wider than the still: keep everything she saw across, show a little more up and down.
        fh = 2 * math.atan(math.tan(fv / 2) * view_aspect)
        fv = 2 * math.atan(math.tan(fh / 2) / out_aspect)
    cd.angle = fv
    cd.clip_start = 0.05
    ob = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(ob)
    eye = Vector([v / 1000.0 for v in cam_job["eyeMm"]])
    tgt = Vector([v / 1000.0 for v in cam_job["targetMm"]])
    ob.location = eye
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = (eye - tgt).to_track_quat("Z", "Y")
    sc.camera = ob
    return math.degrees(fv)


def cycles(sc, args, samples, res):
    try:
        sc.render.engine = "CYCLES"
    except TypeError as e:
        raise SystemExit(f"Cycles not available: {e}")
    cy = sc.cycles
    device, gpu = "CPU", None
    if args["device"].upper() == "GPU":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA", "METAL", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = backend
            except TypeError:
                continue
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == backend]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == backend
                cy.device = "GPU"
                device, gpu = f"GPU/{backend}", ", ".join(d.name for d in gpus)
                break
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.01 if samples > 64 else 0.05
    cy.max_bounces = 12
    cy.diffuse_bounces = 6
    cy.glossy_bounces = 6
    cy.transmission_bounces = 12
    cy.transparent_max_bounces = 16
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.sample_clamp_indirect = 8.0
    cy.blur_glossy = 1.0
    den = args["denoise"].lower()
    cy.use_denoising = den != "none"
    if cy.use_denoising:
        ids = enum_ids(cy, "denoiser")
        cy.denoiser = "OPTIX" if den == "optix" and "OPTIX" in ids else "OPENIMAGEDENOISE"
        if hasattr(cy, "denoising_use_gpu"):
            cy.denoising_use_gpu = device.startswith("GPU")
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            sc.view_settings.view_transform = vt
            break
        except TypeError:
            continue
    for lk in (f"{sc.view_settings.view_transform} - Medium High Contrast", "Medium High Contrast"):
        try:
            sc.view_settings.look = lk
            break
        except TypeError:
            continue
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_depth = "8"
    return device, gpu


# ---------------------------------------------------------------- main

def main():
    args = parse_args()
    t_wall = time.time()
    job = read_job(args["job"])
    mood = args["mood"]
    if mood not in job["moods"]:
        raise SystemExit(f"mood must be one of {list(job['moods'])}")
    q = dict(QUALITY[args["quality"]])
    if "res" in args:
        q["res"] = tuple(int(v) for v in args["res"].lower().split("x"))
    if "samples" in args:
        q["samples"] = int(args["samples"])

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    t_imp = time.time()
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(args["job"]))
    import_s = time.time() - t_imp
    dropped = clean_import()
    glass = fix_glass()
    stand_ins = []
    add_ground()
    stand_ins.append("dark lawn ground plane 120 mm below floor level")

    m = job["moods"][mood]
    inside = job["camera"].get("walking", False)
    lamps = 0
    if mood in ("dusk", "lights-on"):
        lamps = room_lights(job["rooms"])
        stand_ins.append(f"{lamps} warm ceiling panels, one per room (the model has no light fixtures)")
    sky = sky_and_sun(sc, m["elevationDeg"], m["azimuthDeg"], job["sun"].get("trueNorthDeg", 0),
                      4.5 if mood == "day" else 3.0, (0.3 if inside else 0.12) if mood == "day" else 0.25)
    fov = camera(sc, job["camera"], q["res"])
    device, gpu = cycles(sc, args, q["samples"], q["res"])
    exposure = float(args.get("exposure", {"day": 3.4 if inside else 0.0, "dusk": 1.2 if inside else 0.6, "lights-on": 0.0}[mood]))
    sc.view_settings.exposure = exposure

    os.makedirs(args["out_dir"], exist_ok=True)
    stem = f"{os.path.splitext(os.path.basename(args['job']))[0]}-{mood}-{args['quality']}"
    out_png = os.path.join(os.path.abspath(args["out_dir"]), stem + ".png")
    sc.render.filepath = out_png
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    render_s = time.time() - t0

    side = {
        "image": os.path.basename(out_png), "job": os.path.basename(args["job"]), "label": job["label"], "pair": job.get("pair"),
        "mood": mood, "quality": args["quality"], "createdAt": job.get("createdAt"),
        "camera": {**job["camera"], "fovDegVerticalRendered": round(fov, 2)},
        "sun": {"month": job["sun"]["month"], "day": job["sun"]["day"], "hourSunTime": round(m["hourSunTime"], 2),
                "elevationDeg": round(m["elevationDeg"], 2), "azimuthDeg": round(m["azimuthDeg"], 2), "sky": sky},
        "design": job.get("design"),
        "render": {"engine": "Cycles", "blender": bpy.app.version_string, "device": device, "gpu": gpu,
                   "samplesMax": q["samples"], "resolution": list(q["res"]), "denoiser": sc.cycles.denoiser if sc.cycles.use_denoising else None,
                   "view": f"{sc.view_settings.view_transform} / {sc.view_settings.look}", "exposure": exposure,
                   "importSeconds": round(import_s, 1), "renderSeconds": round(render_s, 1), "wallSeconds": round(time.time() - t_wall, 1),
                   "note": args["note"]},
        "droppedFromImport": len(dropped), "glassMaterials": glass, "standIns": stand_ins,
    }
    with open(os.path.splitext(out_png)[0] + ".json", "w") as f:
        json.dump(side, f, indent=2)
        f.write("\n")
    print("CHESTER-RENDER-DONE", json.dumps({"image": side["image"], "renderSeconds": side["render"]["renderSeconds"],
                                             "wallSeconds": side["render"]["wallSeconds"], "device": device, "gpu": gpu}))


main()
