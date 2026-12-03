"""Dispositions for the minimized disagreements at the reviewed revision."""
from collections import Counter


def classify(changes, difference):
    labels = set(changes)
    rule = difference[1].removeprefix("openings.")
    if any(label.endswith("/bad-project") for label in labels) or any(
        "-rows/" in label and label.endswith(("text-cell", "null-cell", "negative-cell"))
        for label in labels
    ):
        return "invalid-unused-row"
    if "exit-table-rows/conflict" in labels:
        return "conflicting-unused-exit-row"
    if "exit-table-swing/invalid" in labels:
        return "unused-swing-flag"
    if any("-unit/" in label and label.endswith(("/case", "/missing")) for label in labels):
        return "table-unit-defaults"
    if "wall/near-row" in labels or "width/near" in labels:
        return "comparison-precision"
    if labels & {"rating/half", "rating/8-hours", "rating/12-hours", "rating/24-hours"}:
        return "rating-text"
    if any(label.startswith("width/") for label in labels):
        return "malformed-nominal-width"
    if labels & {"direction/case", "direction/padded"}:
        return "direction-normalization"
    if labels & {"operation/both", "operation/pair-both"}:
        return "two-way-incomplete-direction"
    if "load/blank" in labels:
        return "blank-load"
    if rule.startswith("egress_") and labels & {"load/text", "load/zero"}:
        return "invalid-load-lock-eligibility"
    if labels & {"set-egressSide/free", "set-egressSide/held"}:
        return "side-without-electric-lock"
    if any(label.startswith(("operation/", "handing/")) for label in labels):
        return "architecture-defaults"
    return None


CATEGORIES = {
    "invalid-unused-row": "add-on bug",
    "conflicting-unused-exit-row": "add-on bug",
    "unused-swing-flag": "spec ambiguity",
    "table-unit-defaults": "spec ambiguity",
    "comparison-precision": "spec ambiguity",
    "rating-text": "spec ambiguity",
    "malformed-nominal-width": "spec ambiguity",
    "direction-normalization": "spec ambiguity",
    "two-way-incomplete-direction": "spec ambiguity",
    "architecture-defaults": "spec ambiguity",
    "blank-load": "spec ambiguity",
    "invalid-load-lock-eligibility": "spec ambiguity",
    "side-without-electric-lock": "spec ambiguity",
}


def tally(witnesses):
    counts = Counter()
    for witness in witnesses:
        key = classify(witness["changes"], witness["difference"])
        witness["family"] = key
        witness["disposition"] = CATEGORIES.get(key)
        if key is not None:
            counts[key] += witness["cases"]
    return dict(sorted(counts.items()))
