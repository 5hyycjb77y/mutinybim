/** @jest-environment node */
import { serializeStudioBuilding as emit, studioBuildingSchema } from "@permitzip/bim-pack-security";
import { level, model, opening, outlineWalls, rectangle, room, source, specimen, wall } from "./fixtures/studio";
test("authored non-swinging and sliding kinds have neither jamb hinge nor swung leaves", () => {
  for (const kind of ["opening", "window", "slider"]) {
    const item = {
      ...opening(),
      openingType: kind,
      height: 1000,
      values: {}
    };
    const out = emit(model(level, ...outlineWalls(rectangle), item), source).openings[0]!;
    expect(out).toMatchObject({
      kind,
      hinge: "none",
      leaves: [],
      normal: null,
      pair: false,
      sillHeight: kind === "window" ? 0.9 : 0
    });
    expect(out.swingSide).toBeUndefined();
  }
});
test("an explicitly outward swing resolves to the exterior side, while missing swing direction stays unknown", () => {
  const out = emit(specimen(), {
    ...source,
    openingDetails: {
      D1: {
        swingInto: null
      }
    }
  }).openings[0]!;
  expect(out).toMatchObject({
    swingInto: null,
    swingSide: "right",
    normal: [0, -1]
  });
  expect(emit(specimen(), source).openings[0]?.swingSide).toBeUndefined();
  const altered = {
    ...emit(specimen(), source),
    openings: [{
      ...out,
      normal: [0, 1]
    }]
  };
  expect(studioBuildingSchema.safeParse(altered).success).toBe(false);
});
test("display height defaults are recorded and an inconsistent level is refused", () => {
  const doc = emit(specimen(), source);
  expect(doc.levels[0]?.slabHeight).toBe(3.6);
  expect(doc.provenance.inferred).toContain("levels[0].slabHeight");
  expect(() => emit(model(level, ...outlineWalls(rectangle).map(el => ({
    ...el,
    height: 4000
  }))), source)).toThrow(/height/i);
});
test("an interior wall stub is retained without splitting the enclosing room", () => {
  const doc = emit(model(level, ...outlineWalls(rectangle), wall("stub", [3000, 0], [3000, 1000]), room("R", rectangle)), source);
  expect(doc.rooms.map(r => r.id)).toEqual(["R"]);
  expect(doc.walls.find(w => w.id === "stub")?.exterior).toBe(false);
});

test("the local mirror rejects a single-door leafWidths field as the independent consumer does", () => {
  const doc=emit(specimen(),source);
  expect(doc.openings[0]).not.toHaveProperty("leafWidths");
  expect(studioBuildingSchema.safeParse({...doc,openings:[{...doc.openings[0],leafWidths:[1]}]}).success).toBe(false);
});

test("generated split, room and mass IDs cannot shadow valid authored IDs, including a 128-character host", () => {
  const longId="x".repeat(128);
  const shell=outlineWalls(rectangle);
  const input=model(level,wall(longId,[0,0],[6000,0]),...shell.slice(1),wall("divider",[3000,0],[3000,4000]),
    room("mass:1",[[0,0],[3000,0],[3000,4000],[0,4000]]));
  const doc=emit(input,source);
  const ids=[...doc.walls,...doc.rooms,...doc.masses,...doc.levels].map(r=>r.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.every(id=>/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id))).toBe(true);
  expect(emit(model(...Object.values(input.elements).reverse()),source)).toEqual(doc);
});
