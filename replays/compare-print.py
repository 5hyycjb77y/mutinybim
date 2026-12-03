"""Measure the M-101 fixture tables in the live SVG and the downloaded PDF."""
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET


POINTS_PER_MM = 72 / 25.4
NUMBER = r"-?\d+(?:\.\d+)?"
TEXT_X_MM = 0.40
TEXT_Y_MM = 0.01
VECTOR_MM = 0.01


def points(value):
    numbers = list(map(float, re.findall(NUMBER, value)))
    return list(zip(numbers[::2], numbers[1::2], strict=True))


def box(vertices):
    xs, ys = zip(*vertices)
    return min(xs), min(ys), max(xs), max(ys)


def grey(value):
    if value.startswith("#"):
        return int(value[1:3], 16) / 255 if len(value) == 7 else int(value[1], 16) / 15
    return float(re.search(NUMBER, value)[0]) / 100


def svg_vectors(svg):
    for el in svg:
        a = el.attrib
        tag = el.tag.split("}")[-1]
        if tag == "line":
            keys = ["x1", "y1", "x2", "y2"]
            yield ("line", tuple(map(float, [a[k] for k in keys])), float(a["stroke-width"]), grey(a["stroke"]))
        if tag == "rect" and a.get("fill") == "none":
            x, y, w, h = (float(a[k]) for k in ["x", "y", "width", "height"])
            yield ("box", (x, y, x + w, y + h), float(a["stroke-width"]), grey(a["stroke"]))
        if tag == "polygon":
            p = points(a["points"])
            bounds = box(p)
            if len(set(p)) == 4 and len({x for x, _ in p}) == len({y for _, y in p}) == 2:
                yield ("fill", bounds, 0, grey(a["fill"]))


def pdf_vectors(cairo):
    for el in cairo:
        a = el.attrib
        if not el.tag.endswith("}path") or re.search(r"[CQASHV]", a["d"]):
            continue
        transform = a.get("transform")
        p = points(a["d"])
        if transform:
            matrix = re.fullmatch(rf"matrix\(1, 0, 0, -1, ({NUMBER}), ({NUMBER})\)", transform)
            if not matrix:
                continue
            tx, ty = map(float, matrix.groups())
            p = [(x + tx, ty - y) for x, y in p]
        p = [(x / POINTS_PER_MM, y / POINTS_PER_MM) for x, y in p]
        if a.get("fill") == "none" and a.get("stroke"):
            width = float(a["stroke-width"]) / POINTS_PER_MM
            if len(p) == 2:
                yield ("line", (*p[0], *p[1]), width, grey(a["stroke"]))
            if "Z" in a["d"] and len(set(p)) == 4 and len({x for x, _ in p}) == len({y for _, y in p}) == 2:
                yield ("box", box(p), width, grey(a["stroke"]))
        if a.get("fill") not in (None, "none") and "Z" in a["d"] and len(set(p)) == 4:
            if len({x for x, _ in p}) == len({y for _, y in p}) == 2:
                yield ("fill", box(p), 0, grey(a["fill"]))


def contained(coords, bounds):
    x1, y1, x2, y2 = coords
    left, top, right, bottom = bounds
    return left <= min(x1, x2) <= max(x1, x2) <= right and top <= min(y1, y2) <= max(y1, y2) <= bottom


def compare(svg, pdf_text, vectors, region, expected_text):
    text_errors = []
    texts = []
    for t in svg.findall("{*}text"):
        if not t.text:
            continue
        x, y = map(float, [t.attrib["x"], t.attrib["y"]])
        if not contained((x, y, x, y), region):
            continue
        anchors = []
        for candidate in pdf_text:
            if candidate.get("str") != t.text:
                continue
            px, py = candidate["transform"][4:6]
            if t.get("text-anchor") == "middle":
                px += candidate["width"] / 2
            anchors.append((abs(px / POINTS_PER_MM - x), abs((1728 - py) / POINTS_PER_MM - y)))
        assert anchors, t.text
        dx, dy = min(anchors, key=sum)
        assert dx <= TEXT_X_MM and dy <= TEXT_Y_MM, (t.text, dx, dy)
        text_errors.append((dx, dy))
        texts.append(t.text)
    assert len(texts) == expected_text, texts
    counts = {}
    for kind, coords, width, shade in svg_vectors(svg):
        if not contained(coords, region):
            continue
        matches = []
        for pdf_kind, pdf_coords, pdf_width, pdf_shade in vectors:
            if pdf_kind != kind or abs(width - pdf_width) > VECTOR_MM or abs(shade - pdf_shade) > 0.005:
                continue
            delta = max(abs(a - b) for a, b in zip(coords, pdf_coords))
            if kind == "line":
                delta = min(delta, max(abs(a - b) for a, b in zip(coords, pdf_coords[2:] + pdf_coords[:2])))
            matches.append(delta)
        assert matches and min(matches) <= VECTOR_MM, (kind, coords, min(matches, default=None))
        counts[kind] = counts.get(kind, 0) + 1
    return {
        "textAnchors": len(texts),
        "maxXDeltaMm": round(max(x for x, _ in text_errors), 4),
        "maxYDeltaMm": round(max(y for _, y in text_errors), 4),
        "vectors": counts,
    }


root = Path(sys.argv[1])
svg = ET.parse(root / "m101-live.svg").getroot()
cairo = ET.parse(root / "m101-cairo.svg").getroot()
assert cairo.get("viewBox") == "0 0 2592 1728"
assert not any(el.tag.endswith("}image") for el in cairo.iter())
pdf_text = json.loads((root / "pdf-text.json").read_text())
vectors = list(pdf_vectors(cairo))
keynote = compare(svg, pdf_text, vectors, (500, 232, 636, 279), 14)
legacy = compare(svg, pdf_text, vectors, (642, 377.3, 732, 398.75), 5)
assert keynote["vectors"].get("box", 0) >= 4 and keynote["vectors"].get("fill", 0) >= 1
assert legacy["vectors"].get("line", 0) >= 3 and legacy["vectors"].get("box", 0) == 1
print(json.dumps({"styledKeynote": keynote, "legacySchedule": legacy}, indent=2))
