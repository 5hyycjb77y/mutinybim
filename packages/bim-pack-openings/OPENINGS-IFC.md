# Do door ratings survive IFC?

**Ran.** At `755dd7db13b7a621100a80aafcf66f42b8547541`, all 24 synthetic doors reached IFC and came back as native doors. All seven supplied fire rating strings reached a custom IFC property. Zero came back into the model. Handing and the three pair operations survived. None of the three Openings-owned door parameters survived import, although every supplied value was present in the IFC.

## Ran — CLI export and IfcOpenShell inspection

Built the repository's made-up gate fixture with Openings enabled. Exported its snapshot with the unmodified `mutiny export ifc` CLI. The CLI wrote IFC4X3_ADD2 with 24 `IfcDoor`, 24 `IfcWall`, 24 void/fill pairs and zero warnings. Inspected the 85,369-byte file with IfcOpenShell `0.9.0.post1` installed via pip. The IFC SHA-256 was `608b177708b26d40c73b9c38ccb50fae541c438fab92efaf4fad662e2a9fc4e4`.

| Door fact | Source | IFC | Landed import |
| --- | ---: | --- | --- |
| `arch.fire_rating` | 7 strings | 7 in `MutinyBIM_Parameters.arch.fire_rating` as `IfcLabel` | 0 |
| `openings.occupant_load` | 10 numbers | 10 in `MutinyBIM_Parameters.openings.occupant_load` as `IfcReal` | 0 |
| `openings.egress_direction` | 9 strings | 9 in `MutinyBIM_Parameters.openings.egress_direction` | 0 |
| `openings.hardware_set` | 23 IDs | 23 in `MutinyBIM_Parameters.openings.hardware_set` | 0 |
| `architecture.door_handing` | 21 strings | 21 in `MutinyBIM_Architecture.Handing` | 21 exact |
| `architecture.door_operation` | 24 choices | 24 in `MutinyBIM_Architecture.OperationType` and 24 on the standard `IfcDoor.OperationType` attribute | 24 exact |
| Pair or single | 3 pairs, 21 singles | Encoded by the operation, including 3 `DOUBLE_DOOR_SINGLE_SWING` values | 3 pairs, 21 singles |

The only door property sets were `MutinyBIM_Architecture` (24 doors), `MutinyBIM_Organization` (24) and `MutinyBIM_Parameters` (23). The fixture supplied occupancy-based exit intent on 10 doors and had no separately authored fire-exit or accessibility boolean. `Pset_DoorCommon` was absent, so `FireRating`, `FireExit` and `HandicapAccessible` were all absent from it. There were no `IfcDoorType` objects.

The native round-trip used the repository's `importIfc` and `landImport` with the Openings pack enabled and an empty destination. All 24 marks and door widths/heights matched. The CLI also reported skipping 26 service-catalog records, comprising 24 hardware-set definitions and one fixture table each for ratings and egress. The imported model contained zero service-catalog records.

| Synthetic door | IFC witness | Native result |
| --- | --- | --- |
| `D-C2` | `45 min`, `HW-C2`, `RH`, `SINGLE_SWING_RIGHT` | `RH` and `SINGLE_SWING_RIGHT` |
| `D-C4` | `90 min`, `HW-C4`, `DOUBLE_DOOR_SINGLE_SWING` | `DOUBLE_DOOR_SINGLE_SWING`, classified as pair |
| `D-C7` | occupant load `60`, `INWARD`, `HW-C7`, `LH`, `SINGLE_SWING_LEFT` | `LH` and `SINGLE_SWING_LEFT` |

## Read — where values go

- The CLI installs first-party add-ons and calls the exporter directly. Openings is opt-in. The exporter writes stored instance values via registry homes and sends unmapped values to `MutinyBIM_Parameters`. The Architecture pack provides the handing and operation homes and the exporter also writes the standard operation attribute. See `packages/bim-cli/src/cli.ts:301` and `:401`, `packages/bim-first-party/src/index.ts:24`, `packages/bim-ifc/src/export.ts:617`, `:811`, `:1139`, `packages/bim-ifc/src/properties.ts:23` and `packages/bim-pack-architecture/src/parameters.ts:62`.
- Import collects occurrence and type property sets and applies mapped instance fields. This explains the return via the Architecture property set. The generic opening conversion uses the mapped values and does not recover operation from the standard attribute independently. Openings defines the three values without IFC homes. See `packages/bim-ifc/src/import/read-products.ts:395`, `packages/bim-kernel/src/import/plan.ts:289` and `:432`, `packages/bim-kernel/src/import/rules.ts:56` and `:323`, and Openings `src/parameters.ts:5` and `src/exit.ts:29`.
- The pack derives pair/single from operation. It uses a supplied occupant load to activate exit checks and reads egress direction separately. Fire rating text belongs to the shared AEC door field. See Openings `src/door-facts.ts:62`, `src/exit.ts:29` and `:165`, and `packages/bim-library/src/builtin/aec.ts:59`.

## Design — smallest useful mapping

1. Give the existing `arch.fire_rating` text field the home `Pset_DoorCommon.FireRating`. Make the same keyed instance field visible to both CLI export and native import. The Architecture pack parameter point at `packages/bim-pack-architecture/src/parameters.ts:52` already reaches both paths. Reconcile that registration with the existing AEC field at `packages/bim-library/src/builtin/aec.ts:59` so the effective field keeps its existing key and reader. A bare metadata edit to the AEC item requires schema and registry support at `packages/bim-library/src/schema.ts:102` and `packages/bim-library/src/apply.ts:94`. The existing writer can attach a label for the occurrence or its type at `packages/bim-ifc/src/export.ts:811` and `:1354`. Include a type-only rating and an instance override in the regression check.
2. If a project explicitly records a fire-exit designation, map a door boolean to `Pset_DoorCommon.FireExit` through the same field mechanism. Leave it unset when the fixture supplies only occupant load or egress direction. Those fields describe exit checks, while `FireExit` describes designation for fire. Populate `HandicapAccessible` only from a separately authored accessibility fact. The IfcOpenShell schema template lists `FireRating` as `IfcLabel` and both flags as `IfcBoolean`. [buildingSMART Pset_DoorCommon](https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/Pset_DoorCommon.htm)
3. Keep standard `IfcDoor.OperationType` for the leaf operation and the existing Architecture properties for explicit handing and native import. `Pset_DoorCommon` has no fields for handing, leaf count or an Openings hardware-set ID. To recover the three Openings instance values, give them explicit IFC homes at their existing custom set and property names in Openings `src/parameters.ts:5` and `src/exit.ts:29`. Then extend the mapped quantity handling in `packages/bim-kernel/src/import/plan.ts:438` to accept a validated occupant count, including existing files that use a plain numeric value. Restoring a hardware-set reference and reconstructing its catalog definition require different data. The catalog record has no representation in this export. [buildingSMART IfcDoor](https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/IfcDoor.htm)

## Ran — reproduce

From the repo root after `npm ci`, using Node `24.22.3` and Python `3.12.14` for this run:

```bash
work=$(mktemp -d)
tools=packages/bim-pack-openings/examples
python3 -m venv "$work/venv"
"$work/venv/bin/python" -m pip install ifcopenshell==0.9.0.post1
node --import tsx "$tools/openings-ifc.ts" build "$work/gate.model.json"
npm run mutiny -- export ifc "$work/gate.model.json" --out "$work/gate.ifc" \
  --time 2026-12-03T00:00:00 --json
node --import tsx "$tools/openings-ifc.ts" import "$work/gate.ifc" > "$work/roundtrip.json"
"$work/venv/bin/python" "$tools/inspect-openings-ifc.py" \
  "$work/gate.model.json" "$work/gate.ifc" "$work/roundtrip.json"
sha256sum "$work/gate.ifc"
```

## What I did not check

Other IFC versions, downstream authoring tools, type-backed doors, reverse handing or swing placement, and conformance validation of the full IFC file were outside this run. The proposed mappings are design only. I did not rerun the full repository test suite.
