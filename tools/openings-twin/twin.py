"""Independent verdicts for the synthetic openings differential."""
from collections import Counter
from math import isfinite
import re

RATING_UNITS = {"h": 1, "hr": 1, "min": 1 / 60}
LENGTH_UNITS = {"mm": 1, "cm": 10, "m": 1000, "in": 25.4, "ft": 304.8}
RATING_TEXT = re.compile(
    r"(?P<amount>[0-9]+(?:\.[0-9]+)?(?:[ -][0-9]+/[0-9]+)?|[0-9]+/[0-9]+)"
    r"\s*(?P<unit>h|hr|hrs|hour|hours|m|min|mins|minute|minutes)?",
    re.IGNORECASE,
)
SINGLE_SWING = {"SINGLE_SWING_LEFT", "SINGLE_SWING_RIGHT", "DOUBLE_DOOR_SINGLE_SWING"}
BOTH_SWINGS = {"DOUBLE_SWING_LEFT", "DOUBLE_SWING_RIGHT", "DOUBLE_DOOR_DOUBLE_SWING"}
NON_SWING = {"SLIDING_TO_LEFT", "SLIDING_TO_RIGHT", "DOUBLE_DOOR_SLIDING", "ROLLINGUP"}
HANDINGS = {"LH", "RH", "LHR", "RHR"}
MISSING = object()


def number(value):
    return type(value) in (int, float) and isfinite(value)


def one_of(value, choices):
    return isinstance(value, str) and value in choices


def door_hours(raw):
    if not isinstance(raw, str):
        return None
    match = RATING_TEXT.fullmatch(raw.strip())
    if not match:
        return None
    amount = match["amount"]
    try:
        if "/" in amount:
            parts = amount.replace("-", " ").split()
            numerator, denominator = parts[-1].split("/")
            hours = (float(parts[0]) if len(parts) == 2 else 0) + int(numerator) / int(denominator)
        else:
            hours = float(amount)
    except (ValueError, ZeroDivisionError):
        return None
    if match["unit"] and match["unit"].lower().startswith("m"):
        hours /= 60
    # The README gives 90 bare hours as implausible and leaves the cutoff open.
    return hours if isfinite(hours) and 0 <= hours <= 24 else None


def select_table(tables, stage):
    active = [table for table in tables if not table.get("stages") or stage in table["stages"]]
    project = [table for table in active if table.get("scope") == "project"]
    winners = project or [table for table in active if table.get("scope") == "firm"]
    return winners[0] if len(winners) == 1 else None


def read_rows(table, required, optional=None):
    """Normalize a whole table or refuse it. A duplicate key must agree."""
    if table is None:
        return None
    columns, rows = table.get("columns"), table.get("rows")
    if not isinstance(columns, list) or not isinstance(rows, list) or not rows:
        return None
    indexed = {}
    for index, column in enumerate(columns):
        if not isinstance(column, dict) or not isinstance(column.get("key"), str):
            return None
        key = column["key"]
        if key in indexed:
            return None
        indexed[key] = (index, column.get("unit"))
    specs = dict(required)
    if optional and optional[0] in indexed:
        specs[optional[0]] = optional[1]
    converted = {}
    for row in rows:
        if not isinstance(row, list) or len(row) != len(columns):
            return None
        output = []
        for key, factors in specs.items():
            if key not in indexed:
                return None
            index, unit = indexed[key]
            cell = row[index]
            if not number(cell) or cell < 0 or (unit is not None and not isinstance(unit, str)) or unit not in factors:
                return None
            value = cell * factors[unit]
            if not isfinite(value):
                return None
            output.append(value)
        key, *requirements = output
        if optional and requirements[1] not in (0, 1):
            return None
        if key in converted and converted[key] != requirements:
            return None
        converted[key] = requirements
    return converted


def rating_findings(door, wall, tables, stage):
    found = []
    raw = door.get("rating")
    rating = door_hours(raw)
    unreadable = raw is not None and (not isinstance(raw, str) or bool(raw.strip())) and rating is None
    if unreadable:
        found.append("door_rating_unreadable")
    if wall is None:
        return found + ["rating_not_checked"]
    wall_rating = wall.get("rating")
    if wall_rating is None or (number(wall_rating) and wall_rating == 0):
        return found
    if not number(wall_rating) or wall_rating < 0:
        return found + ["rating_not_checked"]
    rows = read_rows(select_table(tables, stage), {
        "wall_rating_hr": RATING_UNITS, "min_door_rating_hr": RATING_UNITS,
    })
    if not rows or wall_rating not in rows:
        found.append("rating_not_checked")
    elif not unreadable and (rating or 0) < rows[wall_rating][0]:
        found.append("door_rating_mismatch")
    return found



# The choices used in this corpus come from the gate fixture and README.
REQUIRED_HARDWARE = {
    "closingDevice": {"closer", "none"},
    "latching": {"positive_latch", "fire_exit_hardware", "none"},
    "holdOpen": {"mechanical", "electromagnetic_released", "none"},
    "pairHardware": {"coordinator", "flush_bolts", "none"},
    "handed": HANDINGS | {"non_handed"},
}
OPTIONAL_HARDWARE = {
    "closingLeaves": {"active_leaf_only"},
    "electrifiedLock": {"none", "fail_safe", "fail_secure"},
    "egressSide": {"free", "held_when_locked"},
    "mechanicalLock": {"none", "one_operation", "several_operations", "key_tool_or_knowledge"},
}


def readable_hardware(record):
    if any(not one_of(record.get(key), choices) for key, choices in REQUIRED_HARDWARE.items()):
        return False
    if any(key in record and not one_of(record[key], choices) for key, choices in OPTIONAL_HARDWARE.items()):
        return False
    electric = record.get("electrifiedLock")
    return electric not in ("fail_safe", "fail_secure") or "egressSide" in record


def hardware_findings(door, wall, records):
    if not records:
        return [], None
    reference = door.get("reference")
    hardware = next((record for record in records if record.get("id") == reference), None)
    if not isinstance(reference, str) or not reference or hardware is None or not readable_hardware(hardware):
        return ["hardware_set_missing"], None
    found = []
    operation = door.get("operation")
    pair = isinstance(operation, str) and operation.startswith("DOUBLE_DOOR_")
    wall_rating = wall.get("rating") if wall else None
    rated = (door_hours(door.get("rating")) or 0) > 0 or (number(wall_rating) and wall_rating > 0)
    if rated:
        if (hardware.get("closingDevice") == "none" or hardware.get("latching") == "none"
                or (pair and hardware.get("closingLeaves") == "active_leaf_only")):
            found.append("rated_door_closing_latching")
        if hardware.get("holdOpen") == "mechanical":
            found.append("rated_door_hold_open")
    handed = hardware.get("handed")
    if one_of(handed, HANDINGS) and handed != door.get("handing"):
        found.append("hardware_handing_mismatch")
    pair_hardware = hardware.get("pairHardware")
    if (pair and pair_hardware == "none") or (
        one_of(operation, SINGLE_SWING | BOTH_SWINGS | NON_SWING)
        and not pair and one_of(pair_hardware, {"coordinator", "flush_bolts"})
    ):
        found.append("hardware_operation_mismatch")
    return found, hardware


def exit_findings(door, tables, stage):
    load = door.get("load", MISSING)
    if load is MISSING or load is None:
        return [], False
    if not number(load) or load <= 0:
        return ["exit_not_checked"], False
    rows = read_rows(select_table(tables, stage), {
        "min_occupants": {"occ": 1},
        "min_clear_width_mm": LENGTH_UNITS,
        "swing_with_egress": {None: 1, "": 1},
    }, ("clear_width_deduction_mm", LENGTH_UNITS))
    threshold = max((candidate for candidate in (rows or {}) if candidate <= load), default=None)
    if threshold is None:
        return ["exit_not_checked"], True
    minimum, with_egress, *deduction = rows[threshold]
    width = door.get("width")
    found = []
    if not number(width) or width < 0:
        found.append("exit_not_checked")
    elif max(0, width - (deduction[0] if deduction else 0)) < minimum:
        found.append("exit_clear_width")
    if with_egress:
        operation = door.get("operation")
        egress = door.get("egress")
        if not one_of(egress, {"INWARD", "OUTWARD"}) or not one_of(operation, SINGLE_SWING | BOTH_SWINGS):
            if "exit_not_checked" not in found:
                found.append("exit_not_checked")
        elif operation in SINGLE_SWING:
            swing = "OUTWARD" if door.get("side") == -1 else "INWARD"
            if swing != egress:
                found.append("exit_swing_direction")
    return found, True


def lock_findings(hardware):
    if hardware is None:
        return []
    found = []
    if hardware.get("egressSide") == "held_when_locked":
        electric = hardware.get("electrifiedLock")
        if electric == "fail_secure":
            found.append("egress_blocked")
        elif electric == "fail_safe":
            found.append("egress_held_fail_safe")
    if one_of(hardware.get("mechanicalLock"), {"several_operations", "key_tool_or_knowledge"}):
        found.append("egress_lock_operation")
    return found


SEVERITIES = {
    "door_rating_mismatch": "error", "rating_not_checked": "info", "door_rating_unreadable": "warning",
    "rated_door_closing_latching": "error", "rated_door_hold_open": "error",
    "hardware_set_missing": "warning", "hardware_handing_mismatch": "warning",
    "hardware_operation_mismatch": "warning", "exit_swing_direction": "error",
    "exit_clear_width": "error", "exit_not_checked": "info", "egress_blocked": "error",
    "egress_held_fail_safe": "warning", "egress_lock_operation": "error",
}


def evaluate(case, door_id="D", wall_id="W"):
    door, wall = case["door"], case["wall"]
    stage = case.get("stage")
    rated = rating_findings(door, wall, case["ratingTables"], stage)
    hardware_checks, hardware = hardware_findings(door, wall, case["hardware"])
    exits, is_exit = exit_findings(door, case["exitTables"], stage)
    rules = rated + hardware_checks + exits
    if is_exit:
        rules += lock_findings(hardware)
    signatures = Counter()
    for rule in rules:
        ids = [door_id]
        if wall is not None and rule in ("door_rating_mismatch", "rating_not_checked"):
            ids.append(wall_id)
        full_rule = f"openings.{rule}"
        finding_id = f"{full_rule}:{'|'.join(sorted(ids))}"
        signatures[(full_rule, SEVERITIES[rule], finding_id)] += 1
    return signatures
