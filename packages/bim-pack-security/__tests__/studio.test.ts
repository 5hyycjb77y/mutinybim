/** @jest-environment node */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asElementId } from "@permitzip/bim-kernel";
import { PACK_READ_POINT, PackSet } from "@permitzip/bim-pack";
import { serializeStudioBuilding as emit, studioBuildingSchema, SECURITY_PACK } from "@permitzip/bim-pack-security";
import { level, model, opening, outlineWalls, rectangle, room, source, specimen, wall } from "./fixtures/studio";
test("emits exactly the authored envelope and one metric frame transformation", () => {
  const original = specimen();
  const before = JSON.stringify(original);
  expect(JSON.stringify(emit(original, source)) + "\n").toBe(readFileSync(join(__dirname, "fixtures/studio.specimen.json"), "utf8"));
  const doc = emit(original, source);
  expect(Object.keys(doc).sort()).toEqual(["frame", "levels", "masses", "name", "openings", "provenance", "rooms", "schema", "site", "walls"]);
  expect(doc.frame).toBe("metres:+x-east,+y-south");
  expect(doc.levels).toEqual([{
    id: "L1",
    name: "Fixture level",
    elevation: 0,
    wallHeight: 3,
    slabHeight: 3.6
  }]);
  expect(doc.provenance).toMatchObject({
    reading: null,
    inferred: expect.any(Array),
    source: expect.any(String)
  });
  expect(doc.provenance.inferred.length).toBeGreaterThan(0);
  expect(doc.walls[0]?.thickness).toBe(0.15);
  expect(doc.masses).toHaveLength(1);
  expect(doc.rooms).toEqual([expect.objectContaining({
    id: "R1",
    zone: null,
    level: "L1"
  })]);
  expect(doc.walls.every(w => w.exterior)).toBe(true);
  expect(doc.openings[0]).toMatchObject({
    id: "D1",
    at: [1.5, 0],
    width: 1,
    wall: "W0",
    ext: true,
    headHeight: 2,
    sillHeight: 0
  });
  expect(studioBuildingSchema.parse(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  expect(emit(model(...Object.values(original.elements).reverse()), source)).toEqual(doc);
  expect(JSON.stringify(original)).toBe(before);
  const flipped = emit(original, {
    sourceY: "north"
  });
  expect(flipped.masses[0]!.pts.some(p => p[1] === -4)).toBe(true);
  expect(doc.masses[0]!.pts.some(p => p[1] === 4)).toBe(true);
});
test("nodes a T and a crossing, traces whole faces, and resolves a split host", () => {
  const shell = outlineWalls(rectangle);
  const divide = wall("X", [3000, 0], [3000, 4000]);
  const doc = emit(model(level, ...shell, divide, opening()), source);
  expect(doc.masses).toHaveLength(1);
  expect(doc.rooms).toHaveLength(2);
  expect(doc.walls).toHaveLength(7);
  const host = doc.walls.find(w => w.id === doc.openings[0]!.wall)!;
  expect(host.a).toEqual([0, 0]);
  expect(host.b).toEqual([3, 0]);
  const cross = wall("Y", [0, 2000], [6000, 2000]);
  expect(emit(model(level, ...shell, divide, cross), source).rooms).toHaveLength(4);
  expect(() => emit(model(level, ...shell, divide, opening("D", 3000)), source)).toThrow(/split|fit|junction/i);
  expect(() => emit(model(level, ...shell, opening(), opening("D2", 1600)), source)).toThrow(/overlap/i);
  expect(() => emit(model(level, ...shell, divide, room("Across", rectangle)), source)).toThrow(/face|partition/i);
});
test("deduplicates coincident walls, rejects conflicting overlaps, nested loops and open graph", () => {
  const shell = outlineWalls(rectangle);
  expect(emit(model(level, ...shell, wall("copy", [6000, 0], [0, 0]), opening()), source).walls).toHaveLength(4);
  expect(() => emit(model(level, ...shell, {
    ...shell[0]!,
    id: asElementId("copy"),
    thickness: 333
  }), source)).toThrow(/ambig|conflict/i);
  const inner = outlineWalls([[1000, 1000], [2500, 1000], [2000, 2000]], "I");
  expect(() => emit(model(level, ...shell, ...inner), source)).toThrow(/nested|hole/i);
  expect(() => emit(model(level, ...shell.slice(1)), source)).toThrow(/closed|degree|face|dangling/i);
  const hollow = {
    ...room("R", rectangle),
    placement: {
      kind: "area" as const,
      outline: [],
      holes: [[{
        x: 1,
        y: 1
      }]],
      levelId: level.id,
      offsetMm: 0,
      vertical: "bottom" as const
    }
  };
  expect(() => emit(model(level, ...shell, hollow), source)).toThrow(/hole/i);
  expect(() => emit(model(level, ...shell, room("R", rectangle), room("Q", rectangle)), source)).toThrow(/ambig|face/i);
});
test("rejects other levels, non-simple sites and a concave site whose notch crosses a mass edge", () => {
  const shell = outlineWalls(rectangle);
  expect(() => emit(model(level, {
    ...level,
    id: asElementId("L2")
  }, ...shell), source)).toThrow(/one level/i);
  const bad = {
    ...shell[0]!,
    partition: {
      level: "other",
      zone: "*",
      discipline: "architecture" as const
    }
  };
  expect(() => emit(model(level, bad, ...shell.slice(1)), source)).toThrow(/level/i);
  expect(() => emit(specimen(), {
    ...source,
    slabHeightMm: 2900
  })).toThrow(/height/i);
  expect(() => emit(specimen(), {
    ...source,
    siteMm: [[-1, -1], [8000, 5000], [-1, 5000], [8000, -1]]
  })).toThrow(/site|simple/i);
  const notch: [number, number][] = [[-1000, -1000], [7000, -1000], [7000, 5000], [4000, 5000], [4000, 2000], [2000, 2000], [2000, 5000], [-1000, 5000]];
  expect(() => emit(specimen(), {
    ...source,
    siteMm: notch
  })).toThrow(/site/i);
});
test("preserves opposite hinge geometry and unequal leaves on a known swing side", () => {
  const input = model(level, ...outlineWalls(rectangle), room("R1", rectangle), opening());
  const doc = emit(input, {
    ...source,
    openingDetails: {
      D1: {
        hinge: "both",
        leafWidthsMm: [400, 600],
        swingInto: "R1"
      }
    }
  });
  const op = doc.openings[0]!;
  expect(op.leafWidths).toEqual([0.4, 0.6]);
  expect(op.normal).toEqual([0, 1]);
  expect(op.rooms).toEqual(["R1", null]);
  expect(op.leaves[1]).toEqual({
    width: 0.6,
    hinge: [2, 0],
    closed: [1.4, 0],
    open: [2, 0.6]
  });
  expect(op.leaves).toHaveLength(2);
  expect(studioBuildingSchema.safeParse({
    ...doc,
    openings: [{
      ...op,
      tangent: [0, 1]
    }]
  }).success).toBe(false);
  expect(studioBuildingSchema.safeParse({
    ...doc,
    openings: [{
      ...op,
      headHeight: 9
    }]
  }).success).toBe(false);
  expect(studioBuildingSchema.safeParse({
    ...doc,
    openings: [{
      ...op,
      leafWidths: [0.5, 0.6]
    }]
  }).success).toBe(false);
  expect(studioBuildingSchema.safeParse({
    ...doc,
    security: {}
  }).success).toBe(false);
});
test("runs through the scoped public export read and refuses unsupported geometry", () => {
  const read = PackSet.create([SECURITY_PACK]).items(PACK_READ_POINT).find(r => r.id === "security.studio_building")!;
  expect(read.run(specimen(), source)).toEqual(emit(specimen(), source));
  expect(read.run(model(level, opening()), source)).toEqual({
    refused: expect.any(String)
  });
});
