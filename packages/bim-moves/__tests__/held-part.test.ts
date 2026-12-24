/** @jest-environment node */
// A small truck drawn by hand: a body, a wheel each side, and a plate that lifts on a mast that tilts. Forward is its y.
import { DEFAULT_SETTINGS, partDefinition, type BimElement, type ModelState, type PartModel3, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { checkStraightMove, type MoveAnswer } from "../src";

type Data = Record<string, unknown>;
type Pair = readonly [number, number];
type Feature = PartModel3["features"][number];
const rec = (id: string, kind: string, data: Data) => ({ id, kind, version: 1, authoredRev: {}, partition: { level: "floor" }, ...data }) as unknown as BimElement;

function block(id: string, [x0, x1]: Pair, [y0, y1]: Pair, [start, end]: Pair) {
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const;
  return {
    sketch: { id, name: id, plane: "base", points: corners.map(([u, v], i) => ({ id: `${id}_${i}`, u, v })),
      entities: [{ kind: "rectangle", id: `${id}_e`, corners: [`${id}_0`, `${id}_1`, `${id}_2`, `${id}_3`] }], constraints: corners.map(([u, v], i) => ({ kind: "fix", point: `${id}_${i}`, u, v })) },
    profile: { id: `${id}_p`, name: id, sketch: id, outer: { edges: [`${id}_e`] } },
    feature: { kind: "extrude", id, name: id, operation: "join", profile: `${id}_p`, start, end },
  } satisfies { sketch: PartModel3["sketches"][number]; profile: PartModel3["profiles"][number]; feature: Feature };
}
function wheel(id: string, x: number) {
  return {
    sketch: { id, name: id, plane: "center_lr", points: [{ id: `${id}_c`, u: 0, v: 300 }], entities: [{ kind: "circle", id: `${id}_e`, center: `${id}_c`, radius: 300 }], constraints: [{ kind: "fix", point: `${id}_c`, u: 0, v: 300 }] },
    profile: { id: `${id}_p`, name: id, sketch: id, outer: { edges: [`${id}_e`] } },
    feature: { kind: "extrude", id, name: id, operation: "join", profile: `${id}_p`, start: x - 50, end: x + 50 },
  } satisfies ReturnType<typeof block> | { sketch: PartModel3["sketches"][number]; profile: PartModel3["profiles"][number]; feature: Feature };
}
/** Body x ±400, y ±1000, z 700 to 1000. Wheels at x ±500, radius 300. Mast y 1000 to 1100, z 700 to 2700. Plate y 1100 to 2000, z 50 to 100. */
function truck(change: (model: PartModel3) => PartModel3 = m => m): PartTypeDefinition {
  const all = [block("body", [-400, 400], [-1000, 1000], [700, 1000]), wheel("left", -500), wheel("right", 500),
    block("mast", [-300, 300], [1000, 1100], [700, 2700]), block("plate", [-200, 200], [1100, 2000], [50, 100])];
  const length = { kind: "length", unit: "mm" } as const;
  return partDefinition("Test", {
    typeName: "Truck", category: "generic", typeParams: [], typeValues: {}, connectors: [], geometry: [], symbol: [], tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "test" },
    instanceParams: [{ name: "lift", label: "Lift", ...length, min: 0, max: 1500, default: 0 }, { name: "tilt", label: "Tilt", kind: "angle", min: -10, max: 10, default: 0 }],
    model: change({
      schema: 3, id: "truck", referencePlanes: [], symbols: [], planDisplay: "model", types: [], closures: [],
      sketches: all.map(p => p.sketch), profiles: all.map(p => p.profile), features: all.map(p => p.feature),
      bodies: [{ id: "tower", name: "Tower", features: ["mast"] }, { id: "forks", name: "Forks", features: ["plate"] }],
      joints: [
        { kind: "revolute", id: "tilt", name: "Tilt", parent: "ground", child: "tower", axis: { at: { x: 0, y: 1000, z: 700 }, along: "x" }, value: { param: "tilt" } },
        { kind: "prismatic", id: "lift", name: "Lift", parent: "ground", child: "forks", axis: { at: { x: 0, y: 1100, z: 0 }, along: "z" }, value: { param: "lift" }, limits: { min: 0, max: 1500 } },
      ],
    }),
  });
}
/** Drive 8 m, forward unless told, towards one box, given by its extents in the truck's own frame. */
function drive([x0, x1]: Pair, [y0, y1]: Pair, [z0, z1]: Pair, { values = {}, deg = 0, more = {}, def = truck(), axis = [0, 1, 0], partId = "truck" }:
  { partId?: "truck" | "box"; values?: Data; deg?: number; more?: Data; def?: PartTypeDefinition; axis?: [number, number, number] } = {}): MoveAnswer {
  const turn = deg * Math.PI / 180, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
  const box = { familyName: "Test", typeName: "Box", category: "generic", typeParams: [], typeValues: {}, instanceParams: [], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    geometry: [{ kind: "box", center: [0, 0, (z1 - z0) / 2], size: [x1 - x0, y1 - y0, z1 - z0] }] };
  const list = [rec("floor", "level", { name: "floor", elevationMm: 0 }), rec("truck-type", "part_type", { definition: def }), rec("box-type", "part_type", { definition: box }),
    rec("truck", "part", { typeId: "truck-type", levelId: "floor", position: { x: 3000, y: -2000 }, offsetMm: 0, rotationDeg: deg, values, mark: "T", ...more }),
    rec("box", "part", { typeId: "box-type", levelId: "floor", position: { x: 3000 + x * Math.cos(turn) - y * Math.sin(turn), y: -2000 + x * Math.sin(turn) + y * Math.cos(turn) }, offsetMm: z0, rotationDeg: deg, values: {}, mark: "B" })];
  const model: ModelState = { modelId: "truck", revision: 1 as ModelState["revision"], elements: Object.fromEntries(list.map(e => [e.id, e])), connections: [], settings: DEFAULT_SETTINGS };
  return checkStraightMove(model, { partId, kind: "slide", localAxis: axis, fromMm: 0, toMm: 8000 }, []);
}
const WIDE = [-2000, 2000] as const, FAR = [6000, 6100] as const;

it.each([0, 90, 37])("names the obstacle and the distance for whichever body meets it first, turned %i degrees", deg => {
  // The plate's tip is at 2000, the mast's face at 1100 and the body's front at 1000.
  for (const [z, first] of [[[60, 90], 4000], [[1500, 1560], 4900], [[2750, 2800], null]] as const) {
    const answer = drive(WIDE, FAR, z, { deg });
    if (first === null) expect(answer).toMatchObject({ state: "clear", contacts: [], unresolved: [], clearBeforeMm: 8000 });
    else {
      expect(answer).toMatchObject({ state: "blocked", prefix: { limits: [{ kind: "witness", obstacleId: "box" }] } });
      expect(answer.firstContactMm).toBeCloseTo(first, 7);
    }
  }
  expect(drive(WIDE, FAR, [60, 90], { deg }).coverage[0]).toEqual({ id: "truck", grade: "outer", reason: "bodies-held-at-saved-joints" });
});

it("holds every joint where it is saved", () => {
  // Lifted 1450, the plate is at 1500 to 1550 and reaches a high rail 900 mm sooner than the mast.
  expect(drive(WIDE, FAR, [1510, 1540], { values: { lift: 1450 } }).firstContactMm).toBeCloseTo(4000, 7);
  // Tilted 10 degrees forward about (1000, 700), the mast's top front corner, 100 out and 2000 up, moves to:
  const t = 10 * Math.PI / 180, reach = 1000 + 100 * Math.cos(t) + 2000 * Math.sin(t), top = 700 - 100 * Math.sin(t) + 2000 * Math.cos(t);
  expect(drive(WIDE, FAR, [top - 20, top + 20], { values: { tilt: -10 } }).firstContactMm).toBeCloseTo(6000 - reach, 7);
  // Past a joint's limit there is no saved pose to check.
  expect(drive(WIDE, FAR, [60, 90], { values: { lift: 9000 } })).toMatchObject({ state: "not-proven", contacts: [], unresolved: ["truck"] });
});

it("reads a gap of a hundredth of a millimetre as clear and the same overlap as contact", () => {
  // Beside the body, clear of the wheels' height; and under the raised plate.
  expect(drive([400.01, 460], FAR, [700, 900]).state).toBe("clear");
  expect(drive([399.99, 460], FAR, [700, 900]).firstContactMm).toBeCloseTo(5000, 7);
  expect(drive([-100, 100], FAR, [100.01, 600]).state).toBe("clear");
  expect(drive([-100, 100], FAR, [99.99, 600]).firstContactMm).toBeCloseTo(4000, 7);
});

it("lets a round wheel rule contact out but never witness it", () => {
  const wheelOnly = [460, 540] as const;
  // The wheel is widest at its axle, 300 mm up, and its front there is at y 300.
  const hit = drive(wheelOnly, FAR, [290, 310]);
  expect(hit).toMatchObject({ state: "not-proven", contacts: [], firstContactMm: null, unresolved: ["box"], unresolvedEvidence: [{ reason: "moving-body-is-outer" }] });
  expect(hit.clearBeforeMm).toBeLessThanOrEqual(5700);
  expect(hit.clearBeforeMm).toBeGreaterThan(5699);
  // Its top is at 600. The bound stands less than 1 mm proud of it.
  expect(drive(wheelOnly, FAR, [599.99, 650]).state).toBe("not-proven");
  expect(drive(wheelOnly, FAR, [601, 650]).state).toBe("clear");
});

it("keeps a wheel's doubt when it comes before another body's contact", () => {
  // Sideways, a wheel reaches x 550 and the body x 400.
  const answer = drive([2000, 2100], [-100, 100], [290, 720], { axis: [1, 0, 0] });
  expect(answer).toMatchObject({ state: "blocked", firstContactMm: null, unresolved: ["box"], prefix: { limits: [{ kind: "uncertainty", obstacleId: "box" }] } });
  expect(answer.contacts[0]?.enterMm).toBeCloseTo(1600, 7);
  expect(answer.clearBeforeMm).toBeCloseTo(1450, 7);
  // A low rail leaves the plate at 5000, then may meet the wheels, which reach 214.2 mm ahead of the axle at its top. The first contact stands.
  const later = drive(WIDE, FAR, [60, 90]);
  expect(later.firstContactMm).toBeCloseTo(4000, 7);
  expect(later.contacts[0]?.exitMm).toBeCloseTo(5000, 7);
  expect(later.unresolvedEvidence[0]?.earliestPossibleMm).toBeLessThanOrEqual(6000 - Math.sqrt(300 ** 2 - 210 ** 2));
  expect(later.unresolvedEvidence[0]?.earliestPossibleMm).toBeGreaterThan(5784);
});

it("turned over or standing on a raised level, it is checked where it is drawn", () => {
  // (x, y, z) becomes (x, -y, -z), its axes with it: the body's end is still at 1000, now 700 to 1000 below, and leads.
  const over = { more: { mount: "turned_over", offsetMm: 5000 }, axis: [0, -1, 0] as [number, number, number] };
  expect(drive(WIDE, FAR, [4100, 4200], over).firstContactMm).toBeCloseTo(5000, 7);
  expect(drive(WIDE, FAR, [4310, 4350], over).state).toBe("clear");
  expect(drive(WIDE, FAR, [3060, 3090], { more: { offsetMm: 3000 } }).firstContactMm).toBeCloseTo(4000, 7);
});

it("stays not proven when any one feature can't be read, even far from the obstacle", () => {
  const edit = (id: string, more: Data) => (m: PartModel3) => ({ ...m, features: m.features.map(f => (f.id === id ? { ...f, ...more } : f) as Feature) });
  const holed = (m: PartModel3) => ({ ...m, sketches: [...m.sketches, block("gap", [-100, 100], [1200, 1300], [0, 1]).sketch],
    profiles: m.profiles.map(p => p.id === "plate_p" ? { ...p, holes: [{ edges: ["gap_e"] }] } : p) });
  const cases = [edit("plate", { operation: "cut" }), edit("mast", { visibility: ["fine"] }), edit("left", { kind: "revolve", axis: "left_e", startAngle: 0, endAngle: 360 }), holed];
  for (const change of cases) {
    expect(drive([5000, 5100], FAR, [0, 100], { def: truck(change) })).toMatchObject({ state: "not-proven", contacts: [], unresolved: ["truck"], clearBeforeMm: 0 });
  }
  expect(drive([5000, 5100], FAR, [0, 100], { more: { curbMm: 100 } })).toMatchObject({ state: "not-proven", unresolved: ["truck"] });
});

it("a parked truck still only limits what drives at it: never a witness, and unread with its wheels on", () => {
  const unwheeled = truck(m => ({ ...m, features: m.features.filter(f => f.id !== "left" && f.id !== "right") }));
  const at = { partId: "box", axis: [0, -1, 0] as [number, number, number] } as const;
  const answer = drive(WIDE, FAR, [60, 90], { ...at, def: unwheeled });
  expect(answer).toMatchObject({ state: "not-proven", contacts: [], unresolvedEvidence: [{ obstacleId: "truck", reason: "saved-modeled-rectangular-extrusion-envelope" }] });
  expect(answer.clearBeforeMm).toBeLessThan(4000);
  expect(answer.clearBeforeMm).toBeCloseTo(4000, 0);
  expect(drive(WIDE, FAR, [60, 90], at)).toMatchObject({ state: "not-proven", contacts: [], unresolved: ["truck"], clearBeforeMm: 0 });
});
