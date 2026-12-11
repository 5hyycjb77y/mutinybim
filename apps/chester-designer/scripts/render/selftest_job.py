"""Make a pair of synthetic render jobs (before / after a wall comes out) to test render_job.py with no app at hand.

    blender -b --factory-startup --python selftest_job.py -- --out-dir <dir>

Two rooms side by side (4 x 4 m each), a window with glass on the south wall of each, a partition between them with
a beam overhead in "after". The job JSON has the same shape the app writes (src/render-job.ts), so the runner,
pairing and the side-by-side sheet all run as they would on a real job.
"""
import json
import os
import struct
import sys

import bpy


def box(name, x0, y0, z0, x1, y1, z1, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (x1 - x0, y1 - y0, z1 - z0)
    ob.data.materials.append(mat)
    return ob


def mat(name, rgb, rough, transmission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    if transmission:
        for k in ("Transmission Weight", "Transmission"):
            if k in b.inputs:
                b.inputs[k].default_value = transmission
                break
    return m


def build(with_wall):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    plaster, floor, glass, wood = mat("plaster", (0.8, 0.78, 0.74), 0.9), mat("oak", (0.42, 0.27, 0.15), 0.5), mat("glass", (0.95, 0.97, 0.97), 0.0, 1.0), mat("beam", (0.55, 0.4, 0.25), 0.7)
    t, H = 0.15, 2.44
    box("floor", 0, 0, -0.1, 8, 4, 0, floor)
    box("ceiling", 0, 0, H, 8, 4, H + 0.02, plaster)
    box("roof", -0.4, -0.4, H + 0.02, 8.4, 4.4, H + 0.25, plaster)
    box("north", 0, 4, 0, 8, 4 + t, H, plaster)
    box("west", -t, 0, 0, 0, 4, H, plaster)
    box("east", 8, 0, 0, 8 + t, 4, H, plaster)
    for x0 in (0.0, 4.0):  # south wall of each room, with a 1.6 x 1.3 m window
        box("south-a", x0, -t, 0, x0 + 1.2, 0, H, plaster)
        box("south-b", x0 + 2.8, -t, 0, x0 + 4, 0, H, plaster)
        box("sill", x0 + 1.2, -t, 0, x0 + 2.8, 0, 0.9, plaster)
        box("head", x0 + 1.2, -t, 2.2, x0 + 2.8, 0, H, plaster)
        box("glass", x0 + 1.2, -t / 2 - 0.003, 0.9, x0 + 2.8, -t / 2 + 0.003, 2.2, glass)
    if with_wall:
        box("partition", 3.94, 0, 0, 4.06, 4, H, plaster)
    else:
        box("beam", 3.93, 0, H + 0.03, 4.07, 4, H + 0.33, wood)  # up in the attic, as the app puts it


def write(path, job):
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB")
    raw = open(path, "rb").read()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + jlen])
    rest = raw[20 + jlen:]
    gltf.setdefault("asset", {}).setdefault("extras", {})["chesterRenderJob"] = job
    text = json.dumps(gltf).encode()
    text += b" " * ((4 - len(text) % 4) % 4)
    total = 12 + 8 + len(text) + len(rest)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(text), 0x4E4F534A) + text + rest)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    out = argv[argv.index("--out-dir") + 1]
    os.makedirs(out, exist_ok=True)
    rooms = [{"name": "West room", "outline": [{"x": 0, "y": 0}, {"x": 4, "y": 0}, {"x": 4, "y": 4}, {"x": 0, "y": 4}], "ceilingM": 2.44, "areaM2": 16},
             {"name": "East room", "outline": [{"x": 4, "y": 0}, {"x": 8, "y": 0}, {"x": 8, "y": 4}, {"x": 4, "y": 4}], "ceilingM": 2.44, "areaM2": 16}]
    base = {
        "version": 1, "app": "519-chester-designer", "createdAt": "2026-12-11T12:00:00.000Z",
        "camera": {"eyeMm": [1000, 3400, 1600], "targetMm": [6500, 1200, 1300], "fovDegVertical": 50, "aspect": 1.5, "walking": True},
        "sun": {"month": 9, "day": 21, "hourSunTime": 14, "azimuthDeg": 217.5, "elevationDeg": 34.7, "trueNorthDeg": 0},
        "moods": {"day": {"azimuthDeg": 217.5, "elevationDeg": 34.7, "hourSunTime": 14},
                  "dusk": {"azimuthDeg": 268.3, "elevationDeg": 2.6, "hourSunTime": 17.8},
                  "lights-on": {"azimuthDeg": 288.8, "elevationDeg": -14.0, "hourSunTime": 19.55}},
        "quality": {"draft": {"res": [600, 400], "samples": 32}, "final": {"res": [2400, 1600], "samples": 1024}},
    }
    build(True)
    write(os.path.join(out, "selftest-before.glb"), {**base, "label": "selftest-before", "pair": {"key": "selftest", "side": "before"},
                                                      "rooms": rooms, "design": {"elements": 2, "roofShown": True}})
    build(False)
    merged = [{"name": "One room", "outline": [{"x": 0, "y": 0}, {"x": 8, "y": 0}, {"x": 8, "y": 4}, {"x": 0, "y": 4}], "ceilingM": 2.44, "areaM2": 32}]
    write(os.path.join(out, "selftest-after.glb"), {**base, "label": "selftest-after", "pair": {"key": "selftest", "side": "after"},
                                                     "rooms": merged, "design": {"elements": 1, "roofShown": True, "opened": {"wall": "the partition", "beam": "test beam"}}})
    print("SELFTEST-JOBS", out)


main()
