"""Compare source door values, IFC properties, and landed import values by mark."""

import argparse
from collections import Counter
import json
from pathlib import Path

import ifcopenshell
from ifcopenshell.util.element import get_psets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("ifc", type=Path)
    parser.add_argument("roundtrip", type=Path)
    args = parser.parse_args()

    elements = json.loads(args.model.read_text(encoding="utf-8"))["elements"]
    source = {
        el["mark"]: el
        for el in elements.values()
        if el["kind"] == "opening" and el["openingType"] == "door"
    }
    landed = json.loads(args.roundtrip.read_text(encoding="utf-8"))
    imported = {door["mark"]: door for door in landed["doors"]}
    model = ifcopenshell.open(str(args.ifc))
    doors = {door.Tag: door for door in model.by_type("IfcDoor")}
    assert len(source) == len(model.by_type("IfcDoor")) == len(landed["doors"])
    assert source.keys() == doors.keys() == imported.keys()

    sets = {mark: get_psets(door) for mark, door in doors.items()}
    common = {mark: psets.get("Pset_DoorCommon", {}) for mark, psets in sets.items()}
    homes = {
        "architecture.door_handing": ("MutinyBIM_Architecture", "Handing"),
        "architecture.door_operation": ("MutinyBIM_Architecture", "OperationType"),
    }
    print(f"IfcOpenShell {ifcopenshell.version}, {model.schema_identifier}")
    print(f"Matched source / IFC / landed doors: {len(doors)}")
    print("Door Psets:", dict(sorted(Counter(name for psets in sets.values() for name in psets).items())))
    print("IfcDoorType objects:", len(model.by_type("IfcDoorType")))
    print("Common properties:", dict(Counter(key for props in common.values() for key in props if key != "id")))
    print("Source | exact in IFC Pset | exact in landed model")
    keys = sorted({key for el in source.values() for key in el.get("values", {})})
    for key in keys:
        set_name, property_name = homes.get(key, ("MutinyBIM_Parameters", key))
        present = {mark: el["values"][key] for mark, el in source.items() if key in el.get("values", {})}
        in_ifc = sum(sets[mark].get(set_name, {}).get(property_name) == value for mark, value in present.items())
        in_import = sum(imported[mark]["values"].get(key) == value for mark, value in present.items())
        print(f"{key}: {len(present)} | {in_ifc} | {in_import} ({set_name}.{property_name})")

    operations = Counter(door.OperationType for door in doors.values())
    pair_count = sum(count for op, count in operations.items() if op and op.startswith("DOUBLE_DOOR_"))
    print("IFC operations:", dict(operations))
    print("Exact IFC OperationType attributes:", sum(
        door.OperationType == source[mark].get("values", {}).get("architecture.door_operation")
        for mark, door in doors.items()
    ))
    print(f"IFC pair operations: {pair_count}")
    print("Landed leaf classification:", dict(Counter(door["leaves"] for door in imported.values())))
    print("Landed dimensions match:", sum(
        (el["width"], el["height"]) == (imported[mark]["width"], imported[mark]["height"])
        for mark, el in source.items()
    ))
    catalog = Counter(el["entry"]["type"] for el in elements.values() if el["kind"] == "service_catalog")
    print("Source catalog records:", dict(catalog), "Landed catalog records:", landed["catalogEntries"])
    for mark in ("D-C2", "D-C4", "D-C7"):
        print(mark, doors[mark].OperationType, {
            name: {key: value for key, value in props.items() if key != "id"}
            for name, props in sets[mark].items()
            if name != "MutinyBIM_Organization"
        }, "->", imported[mark]["values"])


if __name__ == "__main__":
    main()
