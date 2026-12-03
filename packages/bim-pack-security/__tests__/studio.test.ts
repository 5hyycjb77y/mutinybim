/** @jest-environment node */
import { asElementId, asRevision, DEFAULT_SETTINGS, type BimElement, type Level, type ModelState, type Opening, type Room, type Wall } from "@permitzip/bim-kernel";
import { PACK_READ_POINT, PackSet } from "@permitzip/bim-pack";
import { serializeStudioBuilding, studioBuildingSchema, SECURITY_PACK } from "@permitzip/bim-pack-security";

const base = (id: string) => ({ id: asElementId(id), version: 0, authoredRev: {} });
const level: Level = { ...base("L"), kind: "level", name: "Fixture level", elevationMm: 500 };
const location = { level: level.name, discipline: "architecture", zone: "*" } as const;
const wall: Wall = { ...base("W"), kind: "wall", start: { x: -1000, y: 2000 }, end: { x: 3000, y: 2000 },
  thickness: 200, height: 2500, wallType: "fixture", partition: location };
const opening: Opening = { ...base("O"), kind: "opening", openingType: "door", hostId: wall.id, mark: "sample",
  offset: 2000, position: { x: 1000, y: 2000 }, width: 900, height: 2000, partition: location };
const room: Room = { ...base("R"), kind: "room", number: "A", name: "Test region", areaSqM: 1,
  outline: [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 0, y: 1000 }], partition: location };
function model(...elements: BimElement[]): ModelState {
  return { modelId: "synthetic-shapes", revision: asRevision(0), elements: Object.fromEntries(elements.map(x => [x.id, x])),
    settings: DEFAULT_SETTINGS, connections: [] };
}
const north = { sourceY: "north", inferredHeightMm: 2400 } as const;

test("serializes metres, a single reflected axis and explicit height provenance without mutating the model", () => {
  const source = model(room, level, wall, opening);
  const before = JSON.stringify(source);
  const doc = serializeStudioBuilding(source, north);
  expect(doc).toEqual({
    schema: "studio.building.v1", units: "m", axes: { x: "east", y: "south", z: "up" },
    id: "synthetic-shapes", level: { id: "L", elevationM: 0.5 },
    walls: [{ id: "W", start: [-1, -2], end: [3, -2], baseM: 0.5, thicknessM: 0.2, height: { m: 2.5, source: "model" } }],
    openings: [{ id: "O", hostId: "W", type: "door", position: [1, -2], widthM: 0.9, height: { m: 2, source: "model" } }],
    rooms: [{ id: "R", outline: [[0, 0], [2, 0], [0, -1]], holes: [], baseM: 0.5,
      height: { m: 2.4, source: "inferred", basis: "caller_fixture_height" } }],
  });
  expect(studioBuildingSchema.parse(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  expect(serializeStudioBuilding(model(opening, wall, level, room), north)).toEqual(doc);
  expect(JSON.stringify(source)).toBe(before);
  expect(serializeStudioBuilding(source, { ...north, sourceY: "south" }).openings[0]?.position).toEqual([1, 2]);
  expect(() => serializeStudioBuilding(source, { sourceY: "north" })).toThrow(/height/i);
});

test("refuses multiple levels, contradictory geometry membership and missing hosts", () => {
  expect(() => serializeStudioBuilding(model(level, { ...level, ...base("L2") }, wall), north)).toThrow(/one level/i);
  expect(() => serializeStudioBuilding(model(level, { ...room, partition: { ...location, level: "Other" } }), north)).toThrow(/level/i);
  expect(() => serializeStudioBuilding(model(level, { ...room, placement: {
    kind: "area", levelId: asElementId("L2"), outline: room.outline, offsetMm: 0, vertical: "bottom",
  } }), north)).toThrow(/level/i);
  expect(() => serializeStudioBuilding(model(level, opening), north)).toThrow(/host/i);
  expect(() => serializeStudioBuilding(model(level, { ...wall, end: wall.start }), north)).toThrow();
  expect(() => serializeStudioBuilding(model(level, { ...wall, thickness: NaN }), north)).toThrow();
});

test("the local schema checks foreign keys, dimensions, unique ids and its geometry-only envelope", () => {
  const doc = serializeStudioBuilding(model(level, wall, opening), north);
  for (const bad of [
    { ...doc, units: "mm" }, { ...doc, rooms: [...doc.walls] }, { ...doc, walls: [...doc.walls, ...doc.walls] },
    { ...doc, openings: [{ ...doc.openings[0], hostId: "missing" }] },
    { ...doc, walls: [{ ...doc.walls[0], height: { m: 1, source: "inferred" } }] }, { ...doc, events: [] },
  ]) expect(studioBuildingSchema.safeParse(bad).success).toBe(false);
});

test("preserves an authored sill and reflects a room hole once", () => {
  const withSill = { ...opening, values: { "opening.sill_mm": 125 } };
  const withHole: Room = { ...room, placement: {
    kind: "area", levelId: level.id, outline: room.outline, offsetMm: 250, vertical: "bottom",
    holes: [[{ x: 100, y: 100 }, { x: 100, y: 300 }, { x: 300, y: 100 }]],
  } };
  const doc = serializeStudioBuilding(model(level, wall, withSill, withHole), north);
  expect(doc.openings[0]?.sillM).toBe(0.125);
  expect(doc.rooms[0]).toMatchObject({ baseM: 0.75, holes: [[[0.1, -0.1], [0.1, -0.3], [0.3, -0.1]]] });
});

test("the scoped export read returns the same JSON data or a concise refusal", () => {
  const read = PackSet.create([SECURITY_PACK]).items(PACK_READ_POINT).find(r => r.id === "security.studio_building")!;
  const source = model(level, wall, opening, room);
  expect(read.run(source, north)).toEqual(serializeStudioBuilding(source, north));
  expect(read.run(source, { sourceY: "ambiguous" })).toEqual({ refused: expect.any(String) });
  expect(read.run(model(level, { ...level, ...base("another") }), north)).toEqual({ refused: expect.stringMatching(/one level/i) });
});
