/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, turnedBox, type PathObstacle, type PathSegment, type Vehicle } from "../src";

// A car, in mm: wheelbase 2700, 900 rear overhang, 1000 front overhang past the front axle, 1800 wide.
const car: Vehicle = { wheelbase: 2700, track: 1550, maxSteerDeg: 35, layers: [{ id: "body", x: [-900, 3700], y: [-900, 900], z: [150, 1500] }] };
const drive = (segments: PathSegment[], obstacles: PathObstacle[], vehicle = car) =>
  checkSweptPath({ vehicle, start: { x: 0, y: 0, headingDeg: 0 }, segments, obstacles });
const straight = (length: number): PathSegment => ({ kind: "straight", length });
const SQ2 = Math.SQRT2;

// An angled kerb: 3000 × 200, turned 45°. Its leftmost corner Lc sits g·√2 above the car's front-left
// corner F at the end of a 5 m drive, so F's nearest feature is the kerb's short 45° end face, at
// exactly g (the corner's offset projected on that face's normal (−1,−1)/√2). The kerb's bounding
// box starts at x = Lc.x, the car's final front face: it touches the car, so it can only say Not proven.
const A = 1500, B = 100, X = 3700 + 5000;
function kerb(g: number) {
  const lc = { x: X, y: 900 + g * SQ2 };
  const k = { x: lc.x + (A + B) / SQ2, y: lc.y + (A - B) / SQ2 };
  const turned: PathObstacle = { id: "kerb", kind: "box", x: [k.x - A, k.x + A], y: [k.y - B, k.y + B], z: [0, 300], rotDeg: 45 };
  const h = (A + B) / SQ2;
  const bbox: PathObstacle = { id: "kerb", kind: "box", x: [k.x - h, k.x + h], y: [k.y - h, k.y + h], z: [0, 300] };
  return { turned, bbox, k };
}

describe("turned obstacle boxes: an angled kerb, closed form", () => {
  it("the car stops 25 mm short of the kerb's 45° end: Clear with clearance 25 mm (its bounding box: Not proven)", () => {
    const { turned, bbox } = kerb(25);
    const r = drive([straight(5000)], [turned]);
    expect(r.state).toBe("clear");
    expect(r.clearance[0]!.lower).toBeCloseTo(25, 6);
    expect(r.clearance[0]!.upper).toBeCloseTo(25, 6);
    expect(r.clearance[0]!.lower).toBeLessThanOrEqual(25);
    const before = drive([straight(5000)], [bbox]);
    expect(before.state).toBe("not-proven");
    expect(before.clearance[0]!.lower).toBeLessThanOrEqual(0);
  });
  it("50 mm further it hits: Blocked, the corner crossing the end face between 5035.4 and 5050 mm", () => {
    // F − Lc = (p, −25√2): F meets the face when p = 25√2, i.e. after 5000 + 35.36 mm of travel.
    const r = drive([straight(5050)], [kerb(25).turned]);
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ obstacle: "kerb", layer: "body", grade: "exact" });
    expect(r.firstContact!.at).toBeGreaterThanOrEqual(5000 + 25 * SQ2 - 1e-6);
    expect(r.firstContact!.at).toBeLessThanOrEqual(5050);
  });
  it("rotDeg 0 is the plain box, and a 90° turn of swapped spans is the same box", () => {
    const o: PathObstacle = { id: "b", kind: "box", x: [6000, 6400], y: [1200, 2200], z: [0, 1000] };
    const plain = drive([straight(2000), { kind: "arc", radius: 6000, side: "left", deg: 60 }], [o]);
    const zero = drive([straight(2000), { kind: "arc", radius: 6000, side: "left", deg: 60 }], [{ ...o, rotDeg: 0 }]);
    const quarter = drive([straight(2000), { kind: "arc", radius: 6000, side: "left", deg: 60 }], [{ ...o, x: [5700, 6700], y: [1500, 1900], rotDeg: 90 }]);
    expect(zero.clearance[0]).toEqual(plain.clearance[0]);
    expect(quarter.state).toBe(plain.state);
    expect(quarter.clearance[0]!.lower).toBeCloseTo(plain.clearance[0]!.lower, 6);
  });
  it("a turned box across the car at the start is Blocked before it moves", () => {
    const r = drive([straight(1000)], [{ id: "bar", kind: "box", x: [-3000, 5000], y: [1300, 1500], z: [0, 1000], rotDeg: 20 }]);
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ obstacle: "bar", at: 0 });
  });
  it("a rotation that is not finite fails closed", () => {
    const r = drive([straight(1000)], [{ ...kerb(25).turned, rotDeg: Number.NaN }]);
    expect(r.state).toBe("not-proven");
  });
  it("agrees with a dense float sampling on 300 random arcs past turned boxes (sampled, not a proof)", () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const rect = (cx: number, cy: number, hx: number, hy: number, t: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
      ({ x: cx + Math.cos(t) * i! * hx - Math.sin(t) * j! * hy, y: cy + Math.sin(t) * i! * hx + Math.cos(t) * j! * hy }));
    // Least distance between two convex quads (0 if they overlap): separating axes, then vertex–edge.
    type Q = { x: number; y: number };
    const segDist = (p: Q, a: Q, b: Q) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
    const apart = (P: Q[], R: Q[]) => [P, R].some((S) => S.some((a, i) => { const b = S[(i + 1) % 4]!, n = { x: b.y - a.y, y: a.x - b.x };
      const s = (q: Q) => (q.x - a.x) * n.x + (q.y - a.y) * n.y; return S.every((q) => s(q) <= 1e-9) && (P === S ? R : P).every((q) => s(q) > 0); }));
    const quadDist = (P: Q[], R: Q[]) => !apart(P, R) ? 0 : Math.min(...P.flatMap((p) => R.map((a, i) => segDist(p, a, R[(i + 1) % 4]!))), ...R.flatMap((p) => P.map((a, i) => segDist(p, a, P[(i + 1) % 4]!))));
    for (let i = 0; i < 300; i++) {
      const R = 4000 + rnd() * 10000, deg = (5 + rnd() * 175) * (rnd() < 0.3 ? -1 : 1), side = rnd() < 0.5 ? "left" : "right";
      const cx = -5000 + rnd() * 20000, cy = -12000 + rnd() * 24000, hx = 100 + rnd() * 2000, hy = 50 + rnd() * 400, rotDeg = rnd() * 360 - 180;
      const r = drive([{ kind: "arc", radius: R, side, deg }], [{ id: "o", kind: "box", x: [cx - hx, cx + hx], y: [cy - hy, cy + hy], z: [0, 1000], rotDeg }]);
      const sgn = side === "left" ? 1 : -1, dir = sgn * Math.sign(deg), obstacle = rect(cx, cy, hx, hy, rotDeg * Math.PI / 180);
      let min = Infinity;
      for (let k = 0; k <= 2000; k++) {
        // The rear-axle midpoint turns about the ICR (0, sgn·R).
        const a = dir * Math.abs(deg) * Math.PI / 180 * k / 2000;
        const px = sgn * R * Math.sin(a), py = sgn * R * (1 - Math.cos(a));
        const body = rect(px + Math.cos(a) * 1400, py + Math.sin(a) * 1400, 2300, 900, a);
        min = Math.min(min, quadDist(body, obstacle));
      }
      if (r.state === "clear") { expect(r.clearance[0]!.lower).toBeLessThanOrEqual(min + 1e-6); expect(min).toBeGreaterThan(0); }
      if (r.state === "blocked") expect(min).toBeLessThan(1e-6);
      if (min > 1) expect(r.state).toBe("clear");
    }
  });
});

describe("tandem axles (declared, midpoint assumption)", () => {
  const rigid: Vehicle = { wheelbase: 6100, track: 2500, maxSteerDeg: 42, tandem: { spread: 1370 }, layers: [{ id: "body", x: [-2900, 7400], y: [-1300, 1300], z: [300, 3500] }] };
  it("a tandem truck drives like a single axle at the tandem midpoint, and lists the assumption", () => {
    const single = drive([straight(3000), { kind: "arc", radius: 12000, side: "left", deg: 90 }], [], { ...rigid, tandem: undefined });
    const tandem = drive([straight(3000), { kind: "arc", radius: 12000, side: "left", deg: 90 }], [], rigid);
    expect(tandem.state).toBe("clear");
    expect(tandem.segments[1]!.offtracking).toEqual(single.segments[1]!.offtracking);
    const a = checkVehicleMove(emptyModel(), { kind: "vehicle", vehicle: rigid, start: { x: 0, y: 0, headingDeg: 0 }, segments: [straight(3000)] }, []);
    expect(a.proof.assumes.map((x) => x.id)).toEqual(["vehicle-low-speed-kinematic", "vehicle-tandem-midpoint"]);
    expect(a.state).toBe("clear");
  });
  it("a tandem spread that is not positive or not shorter than the wheelbase fails closed", () => {
    expect(drive([straight(1000)], [], { ...rigid, tandem: { spread: 0 } })).toMatchObject({ state: "not-proven", halt: { reason: "path-invalid" }, validTo: 0 });
    expect(drive([straight(1000)], [], { ...rigid, tandem: { spread: 6100 } }).state).toBe("not-proven");
  });
});

// Model parts: a turned box part is read back as an exact turned box.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function emptyModel(parts: { id: string; c: [number, number]; size: [number, number, number]; rot: number }[] = []): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  for (const { id, c, size, rot } of parts) elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [0, 0, size[2] / 2], size }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: c[0], y: c[1] }, offsetMm: 0, rotationDeg: rot, values: {}, mark: id }));
  return { modelId: "kerbs", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
describe("checks.move kind vehicle: turned model solids are exact", () => {
  const { k } = kerb(25);
  const model = emptyModel([{ id: "kerb", c: [k.x, k.y], size: [2 * A, 2 * B, 300], rot: 45 }]);
  const spec = (L: number) => ({ kind: "vehicle" as const, vehicle: car, start: { x: 0, y: 0, headingDeg: 0 }, segments: [straight(L)] });
  it("the angled kerb part: Clear at 25 mm, Blocked 50 mm further", () => {
    const clear = checkVehicleMove(model, spec(5000), []);
    expect(clear.state).toBe("clear");
    expect(clear.path.clearance[0]!.lower).toBeCloseTo(25, 4);
    expect(clear.unresolved).toEqual([]);
    expect(checkVehicleMove(model, spec(5050), []).state).toBe("blocked");
  });
  it("turnedBox recovers a turned prism and refuses a skewed one", () => {
    const t = 30 * Math.PI / 180, pts = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [0, 500].map((z) =>
      ({ x: 100 + Math.cos(t) * i * 400 - Math.sin(t) * j * 150, y: 200 + Math.sin(t) * i * 400 + Math.cos(t) * j * 150, z }))));
    const b = turnedBox(pts)!;
    expect(((b.rotDeg % 90) + 90) % 90).toBeCloseTo(30, 9);
    expect(b.x[1] - b.x[0] + b.y[1] - b.y[0]).toBeCloseTo(1100, 4);
    expect(turnedBox(pts.map((p, i) => (i === 0 ? { ...p, x: p.x + 5 } : p)))).toBeNull();
  });
});
