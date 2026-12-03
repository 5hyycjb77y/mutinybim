#!/usr/bin/env python3
"""Build the Station 9 viewer's allowlisted, browser-loadable mesh."""
import gzip
import hashlib
import json
import math
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
BENCHMARK = HERE.parents[1] / "benchmarks" / "station-9"
EXPORT = BENCHMARK / "model" / "station9-c44-public.json.gz"
APPROVED_SHA256 = "52aeeba5097acfb22135ae50e7b125a05cd3912a2061cbd833e7b753f31f9b87"
SUPPLY_RUNS = {"s9mx-sys-l1-supply-air", "s9mx-sys-l2-supply-air"}
BAY_MARKS = tuple(f"D1117-{letter}" for letter in "ABCDE")


def evidence(element, *fields):
    for field in fields:
        value = element.get("values", {}).get(f"station9.{field}", "")
        tags = set(re.findall(r"\b(observed|inferred|assumed)\b", str(value).lower()))
        for tag in ("assumed", "inferred", "observed"):
            if tag in tags:
                return tag
    return "unrecorded"


def metres(mm):
    return round(mm / 1000, 4)


def viewer_id(kind, source_id):
    # Preserve opaque source IDs. Replace semantic IDs that could carry labels.
    if re.fullmatch(r"(?:wall|door)-[0-9a-f]{16}(?:-\d+)?", source_id):
        return source_id
    digest = hashlib.sha256(source_id.encode()).hexdigest()[:16]
    return f"{kind}-{digest}"


def wall_geometry(wall, elements):
    placement = wall["placement"]
    if (
        placement["vertical"] != "bottom"
        or placement["lateral"] != "center"
        or placement["startOffsetMm"] != placement["endOffsetMm"]
    ):
        raise ValueError("Unsupported exterior wall placement")
    start, end = placement["start"], placement["end"]
    dx, dy = end["x"] - start["x"], end["y"] - start["y"]
    length = math.hypot(dx, dy)
    base = elements[placement["levelId"]]["elevationMm"] + placement["startOffsetMm"]

    def box(left, right, bottom, top, depth):
        along = (left + right) / (2 * length)
        return [
            metres(start["x"] + dx * along),
            metres(base + (bottom + top) / 2),
            metres(-(start["y"] + dy * along)),
            metres(right - left), metres(top - bottom), metres(depth),
            round(math.atan2(dy, dx), 6),
        ]

    return length, box


def convert(elements, door_answers):
    if (
        len(door_answers) != len(BAY_MARKS)
        or {answer["mark"] for answer in door_answers} != set(BAY_MARKS)
    ):
        raise ValueError("Unexpected bay door answer set")
    openings = {}
    for element in elements.values():
        mark = element.get("mark")
        if element["kind"] == "opening" and mark in BAY_MARKS:
            if mark in openings or element.get("openingType") != "door":
                raise ValueError("Invalid or repeated bay door")
            openings[mark] = element
    if openings.keys() != set(BAY_MARKS):
        raise ValueError("Bay door set is incomplete")

    answers = {answer["mark"]: answer for answer in door_answers}
    hosts = {}
    for mark in BAY_MARKS:
        door, answer = openings[mark], answers[mark]
        if (door["width"], door["height"]) != (answer["widthMm"], answer["heightMm"]):
            raise ValueError("Bay door size differs from the answer key")
        if door["hostId"] in hosts:
            raise ValueError("Unexpected shared bay door host")
        hosts[door["hostId"]] = door

    mesh = []
    for source_id, element in sorted(elements.items()):
        kind = element["kind"]
        values = element.get("values", {})
        if kind == "wall" and values.get("architecture.is_external") is True:
            length, box = wall_geometry(element, elements)
            height, depth = element["height"], element["thickness"]
            door = hosts.get(source_id)
            if door:
                left = door["offset"] - door["width"] / 2
                right = door["offset"] + door["width"] / 2
                top = door["height"]
                if not (0 < left < right < length and 0 < top < height):
                    raise ValueError("Bay door lies outside its host")
                boxes = [
                    box(0, left, 0, height, depth),
                    box(right, length, 0, height, depth),
                    box(left, right, top, height, depth),
                ]
                mesh.append({
                    "id": viewer_id("door", door["id"]), "kind": "door",
                    "tag": evidence(door, "door_schedule_evidence"),
                    "bay": door["mark"][-1],
                    "boxes": [box(left, right, 0, top, depth + 60)],
                })
            else:
                boxes = [box(0, length, 0, height, depth)]
            mesh.append({
                "id": viewer_id(kind, source_id), "kind": kind,
                "tag": evidence(element, "height_source", "evidence"), "boxes": boxes,
            })
        elif kind == "space":
            # Keep the footprint only. Room names, numbers, links and text stay out.
            outline = element["bounds"]["outline"]
            elevation = elements[element["levelId"]]["elevationMm"]
            mesh.append({
                "id": viewer_id(kind, source_id), "kind": kind,
                "tag": evidence(element, "outline", "evidence"),
                "floor": metres(elevation),
                "outline": [[metres(point["x"]), metres(-point["y"])] for point in outline],
            })
        elif (
            kind == "run_segment" and element["domain"] == "duct"
            and element.get("systemId") in SUPPLY_RUNS
        ):
            # An approximate, generic MEP centerline with fixed display width.
            points = [
                [round(p["x"] / 250) / 4, round(p["z"] / 250) / 4, -round(p["y"] / 250) / 4]
                for p in (element["start"], element["end"])
            ]
            if points[0] != points[1]:
                mesh.append({
                    "id": viewer_id("mep", source_id), "kind": "mep",
                    "tag": evidence(element, "evidence", "tag"), "path": points,
                })

    if sum(item["kind"] == "door" for item in mesh) != len(BAY_MARKS):
        raise ValueError("A bay door host is missing or outside the wall allowlist")
    if len({item["id"] for item in mesh}) != len(mesh):
        raise ValueError("Viewer IDs collide")
    return mesh


def main():
    packed = EXPORT.read_bytes()
    if hashlib.sha256(packed).hexdigest() != APPROVED_SHA256:
        raise SystemExit("Export differs from the reviewed Station 9 input")
    elements = json.loads(gzip.decompress(packed))["elements"]
    answers = json.loads((BENCHMARK / "answers.json").read_text(encoding="utf-8"))
    mesh = convert(elements, answers["answers"]["bay.doors"]["value"])
    data = json.dumps(mesh, separators=(",", ":"), allow_nan=False)
    # Use a classic script so index.html works directly under file://.
    (HERE / "mesh.js").write_text(f"window.station9Mesh = {data};\n", encoding="utf-8")


if __name__ == "__main__":
    main()
