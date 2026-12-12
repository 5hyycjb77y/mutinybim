/** @jest-environment node */
import { areaOf, asElementId, type ModelState, type Vec2 } from "../src";
import { lineJoinsOf } from "../src/joins/solve";
import { detectRoomsFromWalls, WALL_ROOM_DETECTOR_ID } from "../src/spaces/detect";
import { normalizeOutline } from "../src/spaces";
import { bindModelPacks, PackSet, unbindModelPacks } from "../src/packs";
import { Log, twoLevels } from "./a13a-fixtures";
import { LINE, officeWithLoads } from "./a13b-split-fixtures";

const MODEL_ID = "outline-production-paths";
const EPS_MM = 1;

beforeAll(() => bindModelPacks(MODEL_ID, PackSet.create([])));
afterAll(() => unbindModelPacks(MODEL_ID));

function area(ring: readonly Vec2[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    twice += a.x * b.y - b.x * a.y;
  }
  return twice / 2;
}

function expectSimple(normalized: { outer: Vec2[]; holes: Vec2[][] } | null): asserts normalized is { outer: Vec2[]; holes: Vec2[][] } {
  expect(normalized).not.toBeNull();
  if (!normalized) throw new Error("Production output did not normalize");
  for (const ring of [normalized.outer, ...normalized.holes]) {
    expect(ring.length).toBeGreaterThanOrEqual(3);
    expect(ring.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
    expect(new Set(ring.map((point) => `${point.x},${point.y}`)).size).toBe(ring.length);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(EPS_MM);
    }
  }
  expect(area(normalized.outer)).toBeGreaterThan(0);
  for (const hole of normalized.holes) expect(area(hole)).toBeLessThan(0);
}

function modelWithWalls(prefix: string, partitions: readonly (readonly Vec2[])[]): Log {
  const model = new Log(twoLevels(MODEL_ID).head);
  model.ok({
    type: "create_elements", idPrefix: `${prefix}-outer`, kind: "wall", levelId: "L1",
    points: [{ x: 0, y: 0 }, { x: 12_000, y: 0 }, { x: 12_000, y: 12_000 }, { x: 0, y: 12_000 }],
    closed: true, size: { thicknessMm: 200 },
  });
  partitions.forEach((points, index) => model.ok({
    type: "create_elements", idPrefix: `${prefix}-partition-${index + 1}`, kind: "wall", levelId: "L1",
    points, closed: false, size: { thicknessMm: 200 },
  }));
  return model;
}

function modelWithBoundary(prefix: string, points: readonly Vec2[]): Log {
  const model = new Log(twoLevels(MODEL_ID).head);
  model.ok({
    type: "create_elements", idPrefix: `${prefix}-boundary`, kind: "wall", levelId: "L1",
    points, closed: true, size: { thicknessMm: 200 },
  });
  return model;
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function crossedRoomGrid(seed: number): Log {
  const next = random(seed);
  const width = 8000 + Math.floor(next() * 18_000);
  const height = 8000 + Math.floor(next() * 18_000);
  const xCut = 100 + Math.floor(next() * (width - 200));
  const yCut = 100 + Math.floor(next() * (height - 200));
  const model = new Log(twoLevels(MODEL_ID).head);
  model.ok({
    type: "create_elements", idPrefix: `seed-${seed}-outer`, kind: "wall", levelId: "L1",
    points: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }],
    closed: true, size: { thicknessMm: 200 },
  });
  model.ok({
    type: "create_element", elementId: `seed-${seed}-horizontal`, kind: "wall", levelId: "L1",
    placement: { kind: "line", start: { x: 0, y: yCut }, end: { x: width, y: yCut } }, size: { thicknessMm: 200 },
  });
  model.ok({
    type: "create_element", elementId: `seed-${seed}-vertical`, kind: "wall", levelId: "L1",
    placement: { kind: "line", start: { x: xCut, y: 0 }, end: { x: xCut, y: height } }, size: { thicknessMm: 200 },
  });
  return model;
}

function assertProductionGeometry(model: ModelState, expectedRooms: number): void {
  const wallIds = Object.keys(model.elements).filter((id) => model.elements[id]?.kind === "wall");
  expect(wallIds.length).toBeGreaterThanOrEqual(4);
  for (const id of wallIds) {
    const joined = lineJoinsOf(model.elements, asElementId(id));
    expect(joined).not.toBeNull();
    if (joined) expectSimple(normalizeOutline(joined.outline, EPS_MM));
  }

  const proposals = detectRoomsFromWalls(model.elements, asElementId("L1"));
  expect(WALL_ROOM_DETECTOR_ID).toBe("walls-rooms@1");
  expect(proposals).toHaveLength(expectedRooms);
  for (const proposal of proposals) {
    const normalized = normalizeOutline(proposal.outline, EPS_MM);
    expectSimple(normalized);
    const normalizedArea = area(normalized.outer) + normalized.holes.reduce((sum, hole) => sum + area(hole), 0);
    expect(Math.abs(normalizedArea - proposal.areaM2 * 1_000_000)).toBeLessThan(60_000);
  }
}

function makeCeilingFromProposal(model: Log, proposal: ReturnType<typeof detectRoomsFromWalls>[number], spaceId: string): readonly Vec2[] {
  model.ok({ type: "place_space_in_walls", spaceId, levelId: "L1", seed: proposal.seed, number: "101", name: "Office" });
  model.ok({ type: "edit_space", spaceId, ceilingHeightMm: 2700 });
  model.ok({ type: "make_ceiling_from_space_height", spaceId });
  const ceiling = model.head.elements[`ceiling:${spaceId}`];
  if (ceiling?.kind !== "ceiling") throw new Error(`${spaceId}: ceiling command did not use the detector's room output`);
  return ceiling.outline;
}

describe("outline normalization on native geometry outputs", () => {
  it("normalizes room and joined-wall outlines after an L partition command", () => {
    const model = modelWithWalls("l", [[{ x: 0, y: 6000 }, { x: 6000, y: 6000 }, { x: 6000, y: 12_000 }]]);
    const corner = lineJoinsOf(model.head.elements, "l-partition-1-1");
    expect(corner?.cleanups.map((end) => end.style)).toEqual(["tee", "miter"]);
    const proposals = detectRoomsFromWalls(model.head.elements, asElementId("L1"));
    assertProductionGeometry(model.head, 2);
    const concave = proposals.find((proposal) => proposal.outline.length > 4);
    if (!concave) throw new Error("L partition did not produce its concave derived room outline");
    const ceilingOutline = makeCeilingFromProposal(model, concave, "l-concave-room");
    expectSimple(normalizeOutline(ceilingOutline, EPS_MM));
  });

  it("normalizes each proposal and wall outline at a T junction", () => {
    const model = modelWithWalls("t", [
      [{ x: 0, y: 6000 }, { x: 12_000, y: 6000 }],
      [{ x: 6000, y: 6000 }, { x: 6000, y: 12_000 }],
    ]);
    const stem = lineJoinsOf(model.head.elements, "t-partition-2-1");
    if (stem?.cleanups[0]?.style !== "tee") throw new Error("Expected the partition stem to form a tee");
    assertProductionGeometry(model.head, 3);
  });

  it("normalizes real wall and room outputs around an X crossing", () => {
    const model = modelWithWalls("x", [
      [{ x: 0, y: 6000 }, { x: 12_000, y: 6000 }],
      [{ x: 6000, y: 0 }, { x: 6000, y: 12_000 }],
    ]);
    assertProductionGeometry(model.head, 4);
  });

  it("normalizes the four joined wall bodies at a command-created X endpoint junction", () => {
    const model = new Log(twoLevels(MODEL_ID).head);
    const arms: readonly [string, Vec2, Vec2][] = [
      ["west", { x: -6000, y: 0 }, { x: 0, y: 0 }],
      ["east", { x: 0, y: 0 }, { x: 6000, y: 0 }],
      ["south", { x: 0, y: -6000 }, { x: 0, y: 0 }],
      ["north", { x: 0, y: 0 }, { x: 0, y: 6000 }],
    ];
    for (const [id, start, end] of arms) {
      model.ok({ type: "create_element", elementId: `x-${id}`, kind: "wall", levelId: "L1", placement: { kind: "line", start, end }, size: { thicknessMm: 200 } });
    }
    for (const [id] of arms) {
      const joined = lineJoinsOf(model.head.elements, `x-${id}`);
      expect(joined?.cleanups.map((end) => end.style)).toContain("cross");
      expectSimple(normalizeOutline(joined?.outline ?? [], EPS_MM));
    }
  });

  it("normalizes a room detector output after a command-created shallow triangular wall pocket", () => {
    const points = [
      { x: 0, y: 0 }, { x: 12_000, y: 0 }, { x: 12_000, y: 12_000 },
      { x: 10_763, y: 12_000 }, { x: 10_763, y: 10_999 }, { x: 9789, y: 10_999 },
      { x: 10_763, y: 11_974 }, { x: 10_763, y: 10_999 },
      { x: 6549, y: 10_999 }, { x: 0, y: 10_999 },
    ];
    const model = modelWithBoundary("slit-room-seed-1", points);
    const rooms = detectRoomsFromWalls(model.head.elements, asElementId("L1"));
    if (rooms.length === 0) throw new Error("slit-room-seed-1: wall commands produced no room detector output");
    for (const room of rooms) {
      const normalized = normalizeOutline(room.outline, EPS_MM);
      if (!normalized) throw new Error(`slit-room-seed-1: derived room outline failed to normalize: ${JSON.stringify(room.outline)}`);
      expectSimple(normalized);
    }
    const storedOutline = makeCeilingFromProposal(model, rooms[0]!, "slit-room");
    const ceilingOutline = normalizeOutline(storedOutline, EPS_MM);
    if (!ceilingOutline) throw new Error(`slit-room-seed-1: derived ceiling outline failed to normalize: ${JSON.stringify(storedOutline)}`);
    expect(ceilingOutline.outer).toEqual(storedOutline);
    expectSimple(ceilingOutline);
  });

  it("normalizes narrow wall bodies across the kernel's minimum editable segment scales", () => {
    const lengthsMm = [100, 101, 105, 150, 199, 200, 201, 301];
    const model = new Log(twoLevels(MODEL_ID).head);
    for (const lengthMm of lengthsMm) {
      const id = `short-${lengthMm}`;
      model.ok({
        type: "create_element", elementId: id, kind: "wall", levelId: "L1",
        placement: { kind: "line", start: { x: 0, y: lengthMm * 500 }, end: { x: lengthMm, y: lengthMm * 500 } },
        size: { thicknessMm: 200 },
      });
      const joined = lineJoinsOf(model.head.elements, id);
      if (!joined) throw new Error(`command accepted ${lengthMm} mm wall but produced no join geometry`);
      const normalized = normalizeOutline(joined.outline, EPS_MM);
      if (!normalized) throw new Error(`accepted ${lengthMm} mm wall join did not normalize: ${JSON.stringify(joined.outline)}`);
      expectSimple(normalized);
    }
  });

  it("normalizes the slab outline and holes after the native area placement command", () => {
    const model = new Log(twoLevels(MODEL_ID).head);
    const outline = [{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 10_000 }, { x: 0, y: 10_000 }];
    const holes = [
      [{ x: 1000, y: 1000 }, { x: 2000, y: 1000 }, { x: 2000, y: 2000 }, { x: 1000, y: 2000 }],
      [{ x: 7000, y: 7000 }, { x: 7000, y: 9000 }, { x: 9000, y: 9000 }, { x: 9000, y: 7000 }],
    ];
    model.ok({
      type: "create_element", elementId: "slab", kind: "slab", levelId: "L1",
      placement: { kind: "area", outline, holes }, size: { thicknessMm: 200 },
    });
    const slab = model.head.elements.slab;
    expect(slab?.kind).toBe("slab");
    if (slab?.kind !== "slab" || slab.placement?.kind !== "area") throw new Error("Expected the committed area slab");
    const outer = normalizeOutline(slab.placement.outline, EPS_MM);
    expectSimple(outer);
    const normalizedHoles = slab.placement.holes?.map((hole) => normalizeOutline(hole, EPS_MM)) ?? [];
    for (const hole of normalizedHoles) expectSimple(hole);
    expect(normalizedHoles).toHaveLength(2);
    const net = area(outer.outer) - normalizedHoles.reduce((sum, hole) => {
      if (!hole) throw new Error("Expected the slab hole to normalize");
      return sum + Math.abs(area(hole.outer));
    }, 0);
    expect(net).toBe(areaOf(slab.placement).planAreaMm2);
  });

  it("normalizes the restored room outline after the production split and merge commands", () => {
    const model = officeWithLoads(MODEL_ID);
    model.ok({ type: "split_space", spaceId: "s-101", line: LINE, typedLoadsTo: "101A" });
    for (const id of ["s-101-A", "s-101-B"]) {
      const child = model.head.elements[id];
      if (child?.kind !== "space" || child.bounds.kind !== "bounded") throw new Error(`${id}: split did not produce a bounded sub-room`);
      expectSimple(normalizeOutline(child.bounds.outline, EPS_MM));
    }
    model.ok({ type: "merge_space_children", spaceId: "s-101" });
    const merged = model.head.elements["s-101"];
    if (merged?.kind !== "space" || merged.bounds.kind !== "bounded") throw new Error("merge did not restore the original bounded room");
    const normalized = normalizeOutline(merged.bounds.outline, EPS_MM);
    expectSimple(normalized);
    expect(area(normalized.outer)).toBe(5_800 * 3_800);
  });

  it("normalizes detector and wall-join outputs across seeded native X-junction plans", () => {
    for (let seed = 1; seed <= 256; seed++) {
      const model = crossedRoomGrid(seed);
      const walls = Object.keys(model.head.elements).filter((id) => model.head.elements[id]?.kind === "wall");
      for (const id of walls) {
        const joined = lineJoinsOf(model.head.elements, id);
        if (!joined) throw new Error(`seed ${seed}: no line-join result for ${id}`);
        const normalized = normalizeOutline(joined.outline, EPS_MM);
        if (!normalized) throw new Error(`seed ${seed}: joined wall outline failed to normalize for ${id}`);
        expectSimple(normalized);
      }
      const rooms = detectRoomsFromWalls(model.head.elements, asElementId("L1"));
      if (rooms.length === 0) throw new Error(`seed ${seed}: X-junction command output produced no room proposals`);
      for (const room of rooms) {
        const normalized = normalizeOutline(room.outline, EPS_MM);
        if (!normalized) throw new Error(`seed ${seed}: detected room outline failed to normalize: ${JSON.stringify(room.outline)}`);
        expectSimple(normalized);
        const normalizedArea = area(normalized.outer) + normalized.holes.reduce((sum, hole) => sum + area(hole), 0);
        expect(Math.abs(normalizedArea - room.areaM2 * 1_000_000)).toBeLessThan(60_000);
      }
    }
  });
});
