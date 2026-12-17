/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, type PathObstacle, type PathSegment, type Vehicle } from "../src";

// The synthetic apparatus of WORKSHOP-DESIGN/ROLL.md §3, in mm: wheelbase 5800, rear overhang 2400,
// front overhang 1700 past the front axle, 2600 wide over the mirrors, steering lock 45°.
const truck: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "body", x: [-2400, 7500], y: [-1300, 1300], z: [300, 2200] }] };
const post = (id: string, x: number, y: number, radius = 0, clearance = 0, z: [number, number] = [0, 1000]): PathObstacle => ({ id, kind: "post", at: [x, y], radius, z, clearance });
const left = (deg: number, radius = 9000): PathSegment => ({ kind: "arc", radius, side: "left", deg });
const drive = (segments: PathSegment[], obstacles: PathObstacle[], start = { x: 0, y: 0, headingDeg: 0 }, vehicle = truck) =>
  checkSweptPath({ vehicle, start, segments, obstacles });

describe("vehicle swept paths: the ROLL prototype's pair tests", () => {
  it("T1, T3, T7: Clear with the exact least clearance (0.2 m, 0.985 m, 0.259 m)", () => {
    expect(drive([left(90)], [post("p", 4500, 3000)]).clearance[0]!.lower).toBeCloseTo(200, 6);
    expect(drive([left(45)], [post("p", 12000, 9000)]).clearance[0]!.lower).toBeCloseTo(985.281374239, 5);
    const t7 = drive([left(200)], [post("p", 0, 22000)]);
    expect(t7.state).toBe("clear");
    expect(t7.clearance[0]!.lower).toBeCloseTo(258.728477895, 5);
  });
  it("T2: the front corner sweeps through a point; contact witnessed inside the exact window 51.3°–59.1°", () => {
    const r = drive([left(90)], [post("p", 12000, 9000)]);
    expect(r.state).toBe("blocked");
    const deg = (r.firstContact!.at / 9000) * 180 / Math.PI;
    expect(deg).toBeGreaterThan(51.3);
    expect(deg).toBeLessThan(59.1);
  });
  it("offtracking at R = 9 m: front axle 10.707 m, outer corner 12.741 m, swept width 5.041 m", () => {
    const o = drive([left(90)], []).segments[0]!.offtracking!;
    expect(o.offtrack).toBeCloseTo(1707.007, 2);
    expect(o.inner).toBeCloseTo(7700, 6);
    expect(o.outer).toBeCloseTo(12741.272, 2);
    expect(o.sweptWidth).toBeCloseTo(5041.272, 2);
  });
});

describe("vehicle swept paths: the path", () => {
  it("steering lock 45° on a 5.8 m wheelbase: R 5.7 m exceeded, 5.8 m unresolved, 5.9 m drivable", () => {
    const at = (R: number) => drive([left(10, R)], []);
    expect(at(5700)).toMatchObject({ state: "not-proven", halt: { reason: "steer-lock-exceeded" }, validTo: 0 });
    expect(at(5800).halt?.reason).toBe("steer-lock-unresolved");
    expect(at(5900).state).toBe("clear");
  });
  it("reversing with the wheels turned left swings the rear right: a −90° arc ends at (−R, R) heading −90°", () => {
    const end = drive([left(-90)], []).segments[0]!.end;
    expect(end.x[0]).toBeCloseTo(-9000, 6);
    expect(end.y[0]).toBeCloseTo(9000, 6);
    expect(end.c[0]).toBeCloseTo(0, 9);
    expect(end.s[0]).toBeCloseTo(-1, 9);
  });
  it("twenty chained quarter turns keep the pose to a micron (headings never compound)", () => {
    const r = drive(Array.from({ length: 20 }, () => left(90)), []);
    expect(r.state).toBe("clear");
    const e = r.segments.at(-1)!.end;
    expect(Math.max(e.x[1] - e.x[0], e.y[1] - e.y[0])).toBeLessThan(1e-6);
  });
  it("a bar crossing the body at the start, with no corner inside either, is Blocked before it moves", () => {
    const r = drive([{ kind: "straight", length: 1000 }], [{ id: "bar", kind: "box", x: [-5000, 10000], y: [-100, 100], z: [0, 1000] }]);
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ obstacle: "bar", at: 0 });
  });
  it("height bands: an aerial overhang passes over a bollard but meets a canopy beam", () => {
    const aerial: Vehicle = { ...truck, layers: [...truck.layers, { id: "aerial", x: [5500, 9500], y: [-600, 600], z: [2800, 3600] }] };
    // The bollard starts under the aerial's footprint; the body's nose stops 350 mm short of it.
    expect(drive([{ kind: "straight", length: 1000 }], [post("bollard", 9000, 0, 150, 0, [0, 1000])], undefined, aerial).state).toBe("clear");
    expect(drive([{ kind: "straight", length: 1000 }], [post("bollard", 9000, 0, 150, 0, [0, 3000])], undefined, aerial).state).toBe("blocked");
    const beam = drive([{ kind: "straight", length: 3000 }], [{ id: "beam", kind: "box", x: [11000, 11300], y: [-3000, 3000], z: [3200, 3400] }], undefined, aerial);
    expect(beam.firstContact).toMatchObject({ obstacle: "beam", layer: "aerial" });
    const low = drive([{ kind: "straight", length: 3000 }], [{ id: "beam", kind: "box", x: [11000, 11300], y: [-3000, 3000], z: [3700, 3900] }], undefined, aerial);
    expect(low.state).toBe("clear");
  });
  it("a graze computed in floats is never Clear", () => {
    // The front-right corner turns about the ICR (0, 9000) from −53.9° to +36.1°: put a point on its arc.
    const rho = Math.hypot(7500, 9000 + 1300);
    const r = drive([left(90)], [post("p", rho, 9000)]);
    expect(r.state).not.toBe("clear");
  });
  it("agrees with a dense float sampling on 400 random arcs (sampled, not a proof)", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) {
      const R = 6000 + rnd() * 14000, deg = (5 + rnd() * 265) * (rnd() < 0.3 ? -1 : 1), side = rnd() < 0.5 ? "left" : "right";
      const px = -6000 + rnd() * 28000, py = -16000 + rnd() * 32000, radius = rnd() * 300;
      const r = drive([{ kind: "arc", radius: R, side, deg }], [post("p", px, py, radius)]);
      // float oracle: the post centre in the body frame turns about the body ICR
      const sgn = side === "left" ? 1 : -1, dir = sgn * Math.sign(deg), cy = sgn * R;
      let min = Infinity;
      for (let k = 0; k <= 4000; k++) {
        const a = -dir * Math.abs(deg) * Math.PI / 180 * k / 4000, ux = px, uy = py - cy;
        const x = Math.cos(a) * ux - Math.sin(a) * uy, y = Math.sin(a) * ux + Math.cos(a) * uy + cy;
        min = Math.min(min, Math.hypot(Math.max(-2400 - x, 0, x - 7500), Math.max(-1300 - y, 0, y - 1300)) - radius);
      }
      if (r.state === "clear") { expect(r.clearance[0]!.lower).toBeLessThanOrEqual(min + 1e-6); expect(min).toBeGreaterThan(0); }
      if (r.state === "blocked") expect(min).toBeLessThan(1e-6);
    }
  });
});

describe("the bay exit (ROLL.md §3): turn too early, cut the jamb; a little later, pinch it with the tail", () => {
  const jambs: PathObstacle[] = [
    { id: "jambL", kind: "box", x: [6000, 6300], y: [1800, 2400], z: [0, 4000], clearance: 300 },
    { id: "jambR", kind: "box", x: [6000, 6300], y: [-2400, -1800], z: [0, 4000], clearance: 300 },
  ];
  const bollards = [post("b1", 8000, 2200, 150, 100), post("b2", 8000, -2200, 150, 100), post("b3", 20000, 4000, 150, 100)];
  const exit = (L: number) => drive([{ kind: "straight", length: L }, left(90)], [...jambs, ...bollards], { x: -8000, y: 0, headingDeg: 0 });
  it("L = 10 m: the inner side cuts the left jamb", () => {
    const r = exit(10000);
    expect(r.state).toBe("blocked");
    expect(r.firstContact!.obstacle).toBe("jambL");
  });
  it("L = 13 m: Clear on travel, with the tail swing 270.3 mm from the right jamb (short of 300)", () => {
    const r = exit(13000), right = r.clearance.find((c) => c.obstacle === "jambR")!;
    expect(r.state).toBe("clear");
    expect(right.lower).toBeCloseTo(270.3, 1);
    expect(right.upper).toBeLessThan(right.required);
  });
  it("L = 16 m: Clear, every margin met", () => {
    const r = exit(16000);
    expect(r.state).toBe("clear");
    for (const c of r.clearance) expect(c.lower).toBeGreaterThanOrEqual(c.required);
  });
});

// A bay in the model: two jamb parts, the left one an axis-aligned box, a box turned 30° (exact, in
// its own frame), or a round column (a cylinder: its bounding box is outer).
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function bay(left: "box" | "turned" | "round" = "box"): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, c: [number, number], size: [number, number, number], rot = 0, round = false) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [round ? { kind: "cylinder", center: [0, 0, size[2] / 2], radius: size[0] / 2, height: size[2], axis: "z" } : { kind: "box", center: [0, 0, size[2] / 2], size }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: c[0], y: c[1] }, offsetMm: 0, rotationDeg: rot, values: {}, mark: id }));
  part("jambL", [6150, 2100], [300, 600, 4000], left === "turned" ? 30 : 0, left === "round");
  part("jambR", [6150, -2100], [300, 600, 4000]);
  return { modelId: "station", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
describe("checks.move kind vehicle against the model", () => {
  const spec = (L: number) => ({ kind: "vehicle" as const, vehicle: truck, start: { x: -8000, y: 0, headingDeg: 0 }, segments: [{ kind: "straight" as const, length: L }, left(90)], clearance: 300 });
  it("reads the jambs as exact boxes: Clear with a short requirement row at L = 13 m (D3)", () => {
    const a = checkVehicleMove(bay(), spec(13000), []);
    expect(a.state).toBe("clear");
    expect(a.proof.verdict).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toEqual(["vehicle-low-speed-kinematic"]);
    const row = a.proof.requirements.find((r) => r.id === "clearance:jambR")!;
    expect(row.status).toBe("short");
    expect(a.proof.witness.kind).toBe("path");
  });
  it("Blocked at L = 10 m by the exact jamb, and by a turned jamb read as an exact turned box", () => {
    expect(checkVehicleMove(bay(), spec(10000), []).state).toBe("blocked");
    const a = checkVehicleMove(bay("turned"), spec(10000), []);
    expect(a.state).toBe("blocked");
    expect(a.path.firstContact).toMatchObject({ obstacle: "jambL", grade: "exact" });
  });
  it("a round column's bounding box can only say Not proven", () => {
    const a = checkVehicleMove(bay("round"), spec(10000), []);
    expect(a.state).toBe("not-proven");
    expect(a.unresolved).toContain("jambL");
  });
});

describe("post crossing a vehicle layer during a short turn", () => {
  const vehicle: Vehicle = {
    wheelbase: 2800, track: 1650, maxSteerDeg: 35,
    layers: [{ id: "bumper", x: [2900, 3100], y: [-1000, 1000], z: [200, 400] }],
  };
  const arc = left(4, 5500);
  const p = post("p", 3190, 108, 35);

  it("finds an exact witness with both endpoints clear and bounds the actual overlap", () => {
    // At 2 degrees the post centre is (2999.879, -0.045) in the body frame.
    // The endpoint gaps are 55.0 and 58.898 mm. No corner ray lies on this arc.
    const r = drive([arc], [p], undefined, vehicle);
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ obstacle: "p", layer: "bumper", grade: "exact" });
    expect(r.firstContact!.at).toBeGreaterThan(0);
    expect(r.firstContact!.at).toBeLessThan(r.length);
    expect(r.clearance[0]!.lower).toBeLessThanOrEqual(-35);
    expect(r.clearance[0]!.upper).toBeLessThan(0);
  });

  it("keeps the same witnessed crossing on outer geometry unresolved", () => {
    const r = drive([arc], [{ ...p, grade: "outer" }], undefined, vehicle);
    expect(r.state).toBe("not-proven");
    expect(r.firstContact?.grade).toBe("outer");
  });

  it("does not certify clearance when the entire crossing falls between witness samples", () => {
    // Target halfway between samples 16 and 17. At 2.0625 degrees the centre is (3000, 0).
    const a = 2.0625 * Math.PI / 180;
    const tiny = post("pin", 3000 * Math.cos(a) + 5500 * Math.sin(a), 5500 + 3000 * Math.sin(a) - 5500 * Math.cos(a), 1);
    const thin: Vehicle = { ...vehicle, layers: [{ ...vehicle.layers[0]!, x: [2999, 3001] }] };
    const r = drive([arc], [tiny], undefined, thin);
    expect(r.state).toBe("not-proven");
    expect(r.firstContact).toBeNull();
    expect(r.touchPossible).toHaveLength(1);
    expect(r.clearance[0]!.lower).toBeLessThanOrEqual(-1);
  });

  it("retains a positive gap for a post beyond the bumper", () => {
    const r = drive([arc], [post("far", 4000, 108, 35)], undefined, vehicle);
    expect(r.state).toBe("clear");
    expect(r.clearance[0]!.lower).toBeGreaterThan(0);
  });
});
