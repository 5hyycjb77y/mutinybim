/** @jest-environment node */
import { readClassifiedElement, type BimElement } from "../src";
import { bindModelPacks, PackSet, unbindModelPacks } from "../src/packs";
import { normalizeBoundedOutline } from "../src/spaces/space-geometry";
import { modelWith, wall } from "./a13b-fixtures";
import { Log } from "./a13a-fixtures";

const ID = "bounded-outline-follow-normalize";
const OFFICE = { libraryId: "test", useId: "office", name: "Office" };

beforeAll(() => bindModelPacks(ID, PackSet.create([])));
afterAll(() => unbindModelPacks(ID));

function floor(): Log {
  const walls: BimElement[] = [
    wall("w-bottom", { x: 0, y: 0 }, { x: 6000, y: 0 }),
    wall("w-right", { x: 6000, y: 0 }, { x: 6000, y: 4000 }),
    wall("w-top", { x: 6000, y: 4000 }, { x: 0, y: 4000 }),
    wall("w-left", { x: 0, y: 4000 }, { x: 0, y: 0 }),
  ];
  const m = new Log(modelWith(walls, ID));
  m.ok({ type: "place_space_in_walls", spaceId: "office", levelId: "L1", seed: { x: 2500, y: 2000 }, number: "101", name: "Office", use: OFFICE });
  return m;
}

function bounds(m: Log) {
  const space = m.head.elements.office;
  if (space?.kind !== "space" || space.bounds.kind !== "bounded") throw new Error("expected a bounded office");
  return space.bounds;
}

describe("bounded room outline normalization on native wall edits", () => {
  it("retains an unrepresentable detector walk and warning across element serialization", () => {
    const raw = [
      { x: 0, y: 0 }, { x: 4000, y: 4000 },
      { x: 0, y: 4000 }, { x: 4000, y: 0 },
    ];
    const retained = normalizeBoundedOutline(raw);
    expect(retained.outline).toEqual(raw);
    expect(retained.warning).toMatch(/could not be normalized to one ring/);

    const record = {
      id: "bounded-room", kind: "space", version: 0, authoredRev: {},
      number: "101", name: "Office", bounds: {
        kind: "bounded", levelId: "L1", seed: { x: 10000, y: 10000 },
        outline: retained.outline, boundary: [], outlineWarning: retained.warning,
      }, origin: { kind: "drawn" },
    };
    const reopened = readClassifiedElement(JSON.parse(JSON.stringify(record)));
    expect(reopened.ok).toBe(true);
    if (reopened.ok && reopened.element.kind === "space" && reopened.element.bounds.kind === "bounded") {
      expect(reopened.element.bounds.outlineWarning).toBe(retained.warning);
      expect(reopened.element.bounds.outline).toEqual(raw);
    } else {
      throw new Error("Serialized bounded space did not reopen");
    }
  });

  it("stores the normalized retrace while retaining its source wall metadata", () => {
    const m = floor();
    const beforeRefs = bounds(m).boundary.map((ref) => ref.elementId).sort();
    m.ok({ type: "move_wall", wallId: "w-right", delta: { x: -500, y: 0 } });
    const after = bounds(m);
    expect(after.outline).toHaveLength(4);
    expect(after.boundary.map((ref) => ref.elementId).sort()).toEqual(beforeRefs);
    expect(after.outlineWarning).toBeUndefined();
    expect(after.open).toBeUndefined();
  });

  it("clears a prior outline warning after the next wall retrace repairs the outline", () => {
    const m = floor();
    const current = m.head.elements.office;
    if (current?.kind !== "space" || current.bounds.kind !== "bounded") throw new Error("expected a bounded office");
    m.head = {
      ...m.head,
      elements: { ...m.head.elements, office: { ...current, bounds: { ...current.bounds, outlineWarning: "Retained raw walk." } } },
    };
    m.ok({ type: "move_wall", wallId: "w-right", delta: { x: -500, y: 0 } });
    expect(bounds(m).outlineWarning).toBeUndefined();
  });
});
