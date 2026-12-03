// Adapter only. The Python oracle receives fixture data, not lint output.
import { readFileSync } from "node:fs";
import { ARCHITECTURE_ADDON } from "@permitzip/bim-first-party";
import type { BimElement, ModelState } from "@permitzip/bim-kernel";
import { currentStageIdOf } from "@permitzip/bim-kernel/lifecycle";
import { PackSet, runPackLint } from "@permitzip/bim-pack";
import { OPENINGS_PACK } from "bim-pack-openings";
import { TEST_EXIT_TABLE } from "../../packages/bim-pack-openings/__tests__/fixtures/exit-table";
import { buildGateModel, GATE_DOORS, setOf, wallOf } from "../../packages/bim-pack-openings/__tests__/fixtures/made-up-openings";
import { TEST_RATING_TABLE } from "../../packages/bim-pack-openings/__tests__/fixtures/rating-table";

type RecordData = Record<string, unknown>;
type DoorCase = {
  id: string;
  door: RecordData;
  wall: RecordData | null;
  hardware: RecordData[];
  ratingTables: RecordData[];
  exitTables: RecordData[];
};

const set = PackSet.create([ARCHITECTURE_ADDON, OPENINGS_PACK]);
const gate = buildGateModel(set);
const fixtureDoors = GATE_DOORS.map(({ expect, fix, ...door }) => ({
  ...door,
  expected: expect,
  wallId: wallOf(door.id),
  hardwareId: setOf(door.id),
  hasReference: !!door.set && expect !== "openings.hardware_set_missing",
}));
const templates = new Map(gateCatalog().map(el => [el.entry.type, el]));

function gateCatalog() {
  return Object.values(gate.elements).filter(el => el.kind === "service_catalog");
}

function findings(model: ModelState) {
  return runPackLint(model, set)
    .filter(f => f.rule.startsWith("openings."))
    .map(({ elementIds, id, message, rule, severity }) => ({ elementIds, id, message, rule, severity }));
}

function values(data: RecordData, names: Record<string, string>) {
  return Object.fromEntries(Object.entries(names).filter(([key]) => Object.hasOwn(data, key))
    .map(([key, field]) => [field, data[key]]));
}

function makeModel(input: DoorCase): ModelState {
  const { door, hardware, ratingTables, exitTables, wall } = input;
  const elements: Record<string, BimElement> = { L1: gate.elements.L1! };
  const doorTemplate = gate.elements["D-C7"]!;
  // Keep missing and null distinct. These stored states can be stricter at the command boundary.
  const { width: _width, ...template } = doorTemplate as typeof doorTemplate & { width: number };
  elements.D = {
    ...template, id: "D", mark: "D", hostId: "W",
    ...(Object.hasOwn(door, "width") ? { width: door.width } : {}),
    values: values(door, {
      rating: "arch.fire_rating", operation: "architecture.door_operation",
      handing: "architecture.door_handing", reference: "openings.hardware_set",
      load: "openings.occupant_load", egress: "openings.egress_direction", side: "host.side",
    }),
  } as BimElement;
  if (wall !== null) {
    elements.W = {
      ...gate.elements["W-C7"]!, id: "W",
      values: values(wall, { rating: "arch.fire_resistance" }),
    } as BimElement;
  }
  for (const [type, entries] of [
    ["openings.hardware_set", hardware],
    ["openings.rating_table", ratingTables],
    ["openings.egress_table", exitTables],
  ] as const) {
    for (const entry of entries) {
      const template = templates.get(type)!;
      const prefix = template.id.slice(0, template.id.lastIndexOf(":") + 1);
      const id = prefix + String(entry.id).toUpperCase();
      if (Object.hasOwn(elements, id)) throw new Error(`Duplicate fixture catalog key ${id}`);
      const defaults = type === "openings.hardware_set" ? { name: `Set ${entry.id}` } : {};
      elements[id] = { ...template, id, entry: { type, ...defaults, ...entry } } as BimElement;
    }
  }
  return { ...gate, modelId: input.id, elements };
}

if (process.argv[2] === "fixtures") {
  console.log(JSON.stringify({
    doors: fixtureDoors, ratingTable: TEST_RATING_TABLE, exitTable: TEST_EXIT_TABLE,
    stage: currentStageIdOf(gate.elements, set),
  }));
} else if (process.argv[2] === "gate") {
  console.log(JSON.stringify(findings(gate)));
} else if (process.argv[2] === "cases") {
  const cases: DoorCase[] = JSON.parse(readFileSync(0, "utf8"));
  const outputs = cases.map(input => {
    try {
      return { id: input.id, findings: findings(makeModel(input)) };
    } catch (error) {
      return { id: input.id, error: error instanceof Error ? error.message : String(error) };
    }
  });
  console.log(JSON.stringify(outputs));
} else {
  throw new Error("Use fixtures, gate or cases.");
}
