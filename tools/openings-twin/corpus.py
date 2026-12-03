"""Stable synthetic fixture and generated door inputs."""
from copy import deepcopy
import random

DELETE = object()


def fixture_case(door, fixtures):
    hardware = {"id": door["hardwareId"], **(door["set"] or {})}
    data = {"operation": door["operation"], "width": 1800 if door["pair"] else 900}
    for field in ("rating", "handing"):
        if door[field] is not None:
            data[field] = door[field]
    if door["hasReference"]:
        data["reference"] = hardware["id"]
    if "exit" in door:
        exit_fields = door["exit"]
        data["load"] = exit_fields["load"]
        data["width"] = exit_fields.get("widthMm", data["width"])
        if exit_fields["egress"] is not None:
            data["egress"] = exit_fields["egress"]
    return {
        "id": door["id"], "door": data, "stage": fixtures["stage"],
        "wall": {"rating": door["wallHours"]} if door["wallHours"] is not None else {},
        # This is a shared fixture model with all its saved sets available.
        "hardware": [
            {"id": item["hardwareId"], **item["set"]} for item in fixtures["doors"] if item["set"]
        ],
        "ratingTables": [fixtures["ratingTable"]], "exitTables": [fixtures["exitTable"]],
    }


def starter(fixtures):
    doors = {door["id"]: door for door in fixtures["doors"]}
    model = fixture_case(doors["D-C7"], fixtures)
    model["door"]["rating"] = doors["D-C2"]["rating"]
    model["wall"]["rating"] = doors["D-C2"]["wallHours"]
    model["hardware"] = [record for record in model["hardware"] if record["id"] == model["door"]["reference"]]
    return model


def mutations(base):
    groups = {}

    def add(group, path, values):
        for label, value in values.items():
            groups.setdefault(group, {})[f"{group}/{label}"] = (path, value)

    shapes = {"missing": DELETE, "null": None, "object": {}, "boolean": True, "array": []}
    add("rating", ("door", "rating"), {
        **shapes, "blank": "", "space": " ", "zero": "0", "bare": "1", "decimal": ".75 h",
        "long-unit": "45 minutes", "fraction": "1-1/2 hr", "half": "1/2 hr", "number": 1,
        "short": "20 min", "above": "2 hr", "90-hours": "90", "8-hours": "8 hr",
        "12-hours": "12 hr", "24-hours": "24 hr", "negative": "-1 h", "hyphenated": "45-minute",
    })
    add("wall", ("wall", "rating"), {
        **shapes, "zero": 0, "text-time": "1 hr", "text-number": "1", "negative": -1,
        "no-row": 3, "other-row": 2, "near-row": 1.000000000001,
    })
    add("host", ("wall",), {"absent": None})
    add("load", ("door", "load"), {
        **shapes, "text": "60", "blank": "", "zero": 0, "negative": -3, "fraction-below": 0.5,
        "fraction": 35.5, "first": 1, "below-next": 34, "next": 35, "last": 140, "above": 999,
    })
    add("direction", ("door", "egress"), {
        **shapes, "opposite": "OUTWARD", "case": "inward", "padded": " INWARD ", "unknown": "SIDEWAYS",
    })
    add("operation", ("door", "operation"), {
        **shapes, "right": "SINGLE_SWING_RIGHT", "pair": "DOUBLE_DOOR_SINGLE_SWING",
        "pair-both": "DOUBLE_DOOR_DOUBLE_SWING", "pair-opposite": "DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_LEFT",
        "both": "DOUBLE_SWING_LEFT", "slide": "SLIDING_TO_LEFT", "user": "USERDEFINED",
        "unknown-pair": "DOUBLE_DOOR_TWIN_ONLY", "unknown": "TWIN_ONLY",
    })
    add("side", ("door", "side"), {"outward": -1})
    add("width", ("door", "width"), {
        **shapes, "zero": 0, "negative": -1, "narrow": 800, "threshold": 888, "near": 887.9999999999,
        "text": "800", "wide": 1800,
    })
    add("reference", ("door", "reference"), {
        **shapes, "blank": "", "unknown": "HW-TWIN", "case": "hw-c7", "padding": " HW-C7 ",
    })
    add("handing", ("door", "handing"), {**shapes, "right": "RH", "unknown": "TWIN_ONLY"})
    good_set = base["hardware"][0]
    add("sets", ("hardware",), {"absent": [], "other-id": [{**good_set, "id": "HW-TWIN"}]})
    set_fields = {
        "closingDevice": {"none": "none", "unknown": "TWIN_ONLY"},
        "latching": {"none": "none", "panic": "fire_exit_hardware", "unknown": "TWIN_ONLY"},
        "holdOpen": {"mechanical": "mechanical", "released": "electromagnetic_released", "unknown": "TWIN_ONLY"},
        "closingLeaves": {"active": "active_leaf_only", "unknown": "TWIN_ONLY"},
        "pairHardware": {"pair": "coordinator", "bolts": "flush_bolts", "unknown": "TWIN_ONLY"},
        "handed": {"left": "LH", "right": "RH", "unknown": "TWIN_ONLY"},
        "electrifiedLock": {"safe": "fail_safe", "secure": "fail_secure", "none": "none", "unknown": "TWIN_ONLY"},
        "egressSide": {"held": "held_when_locked", "free": "free", "unknown": "TWIN_ONLY"},
        "mechanicalLock": {"one": "one_operation", "multiple": "several_operations",
                           "special": "key_tool_or_knowledge", "unknown": "TWIN_ONLY"},
    }
    for field, values in set_fields.items():
        add(f"set-{field}", ("hardware", 0, field), {**shapes, **values})

    for group, field in [("rating-table", "ratingTables"), ("exit-table", "exitTables")]:
        table = base[field][0]
        firm = {**table, "id": f"{table['id']}-firm", "scope": "firm"}
        bad = {**table, "rows": [*table["rows"], [1, "bad", 0] if group == "exit-table" else [1, "bad"]]}
        add(group, (field,), {
            "absent": [], "firm": [firm], "project-wins": [table, firm],
            "bad-project": [bad, firm], "ambiguous": [table, {**table, "id": f"{table['id']}-other"}],
            "only-current-stage": [{**table, "stages": [base["stage"]]}],
            "only-other-stage": [{**table, "stages": ["TWIN-STAGE"]}],
            "firm-stage-fallback": [{**table, "stages": ["TWIN-STAGE"]}, firm],
        })
        row = table["rows"][0]
        add(f"{group}-rows", (field, 0, "rows"), {
            "empty": [], "null": None, "reordered": list(reversed(table["rows"])),
            "duplicate": [*table["rows"], row],
            "conflict": [*table["rows"], [row[0], row[1] + 1, *row[2:]]],
            "text-cell": [*table["rows"], [999, "888", *row[2:]]],
            "null-cell": [*table["rows"], [999, None, *row[2:]]],
            "negative-cell": [*table["rows"], [999, -1, *row[2:]]],
            "boolean-cell": [*table["rows"], [999, False, *row[2:]]],
            "short-row": [*table["rows"], [999]],
            "long-row": [*table["rows"], [999, *row[1:], 0]],
            "zero-key": [[0, *row[1:]], *table["rows"]],
            "selected-text": [[*entry[:1], str(entry[1]), *entry[2:]] for entry in table["rows"]],
            "selected-null": [[*entry[:1], None, *entry[2:]] for entry in table["rows"]],
            "selected-negative": [[*entry[:1], -1, *entry[2:]] for entry in table["rows"]],
        })
        second_unit = table["columns"][1]["unit"]
        add(f"{group}-unit", (field, 0, "columns", 1, "unit"), {
            "bad": "twin-unit", "missing": DELETE, "null": None, "case": second_unit.upper(),
            **({"min": "min", "hr": "hr"} if group == "rating-table" else
               {"cm": "cm", "m": "m", "in": "in", "ft": "ft"}),
        })
        if group == "exit-table":
            add("exit-table-swing", (field, 0, "rows", 1, 2), {"invalid": 2, "boolean": True, "no": 0})
            for unit, deduction in (("mm", 37), ("in", 2), ("cm", 4), ("m", 1e308),
                                    ("ft", 0.1), ("mm", 900), ("mm", 0), ("mm", None), ("twin-unit", 5)):
                modified = {
                    **table,
                    "columns": [*table["columns"], {
                        "key": "clear_width_deduction_mm", "label": "Synthetic deduction", "unit": unit,
                    }],
                    "rows": [[*entry, deduction] for entry in table["rows"]],
                }
                add("deduction", (field,), {f"{unit}-{deduction}": [modified]})
    return groups


def mutate(base, bank, labels, name):
    case = deepcopy(base)
    case["id"] = name
    # Apply parents before descendants, independent of random sampling order.
    for label in sorted(labels, key=lambda label: (len(bank[label][0]), label)):
        path, value = bank[label]
        destination = case
        try:
            for item in path[:-1]:
                destination = destination[item]
            if destination is None:
                continue
            if value is DELETE:
                destination.pop(path[-1], None)
            else:
                destination[path[-1]] = deepcopy(value)
        except (KeyError, IndexError, TypeError):
            # A parent mutation can delete the child container.
            continue
    return case


def corpus(fixtures, seed, count):
    base = starter(fixtures)
    groups = mutations(base)
    bank = {label: action for group in groups.values() for label, action in group.items()}
    planned = {"baseline": (), **{label: (label,) for label in bank}}
    combined = (
        ("operation/pair", "set-closingLeaves/active"),
        ("operation/pair-opposite", "set-pairHardware/pair"),
        ("operation/pair-both", "set-pairHardware/pair", "width/wide"),
        ("operation/both", "direction/opposite"),
        ("operation/both", "direction/missing"),
        ("side/outward", "direction/opposite"),
        ("set-electrifiedLock/safe", "set-egressSide/held", "set-mechanicalLock/multiple"),
        ("set-electrifiedLock/secure", "set-egressSide/held", "set-mechanicalLock/special"),
        ("set-electrifiedLock/secure", "set-egressSide/held", "load/fraction"),
        ("set-electrifiedLock/secure", "set-egressSide/held", "load/text"),
        ("set-electrifiedLock/secure", "set-egressSide/held", "load/zero"),
        ("set-electrifiedLock/secure", "set-egressSide/held", "exit-table/absent"),
        ("rating/short", "rating-table-unit/min"),
        ("width/narrow", "direction/missing"),
        ("width/narrow", "operation/slide"),
        ("width/narrow", "operation/user"),
        ("load/first", "direction/missing"),
        ("load/first", "operation/slide"),
        ("load/first", "operation/user"),
        ("set-handed/right", "handing/missing"),
        ("set-handed/right", "handing/object"),
    )
    for labels in combined:
        planned["+".join(labels)] = labels
    rng = random.Random(seed)
    for index in range(count):
        selected_groups = rng.sample(list(groups), rng.choices([1, 2, 3, 4, 5], [1, 2, 3, 3, 1])[0])
        planned[f"random-{index:04}"] = tuple(rng.choice(list(groups[group])) for group in selected_groups)
    return base, bank, planned
