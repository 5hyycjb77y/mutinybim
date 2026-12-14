/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, routeOfftrack, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// Front-axle clothoids: the driver lays the line with the front wheels and the rear axle follows as a
// tractrix (the steering angle δ is its follower angle, dδ/ds = κ_f − sin δ / L). Synthetic bus:
// wheelbase L = 6 m. On a front arc of radius R_f the wheels settle at asin(L/R_f) and the rear axle
// runs the circle of radius √(R_f² − L²): at R_f = 12 m that is 30° and 10392.30 mm.
const L = 6000, Rf = 12000, rStar = Math.sqrt(Rf * Rf - L * L), dStar = Math.asin(L / Rf) * 180 / Math.PI;
const bus: Vehicle = { wheelbase: L, track: 2400, maxSteerDeg: 45, layers: [{ id: "body", x: [-3000, 8000], y: [-1250, 1250], z: [300, 3000] }] };
const start = { x: 0, y: 0, headingDeg: 0 };
const frontArc = (R: number, len: number, startSteerDeg?: number): PathSegment => ({ kind: "clothoid", axle: "front", length: len, k0: 1 / R, k1: 1 / R, ...(startSteerDeg !== undefined ? { startSteerDeg } : {}) });
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const mid = (x: readonly [number, number]) => (x[0] + x[1]) / 2;

describe("front-axle clothoids: closed forms", () => {
  it("started at the steady angle, the rear axle runs the circle √(R_f² − L²) about the front circle's centre", () => {
    // Front axle at (L, 0) heading 30°: its circle's centre is (L − R_f sin 30°, R_f cos 30°) = (0, 10392.3).
    const cy = Rf * Math.cos(dStar * Math.PI / 180), cx = L - Rf * Math.sin(dStar * Math.PI / 180);
    const r = checkSweptPath({ vehicle: bus, start, segments: [frontArc(Rf, Rf * Math.PI, dStar)], obstacles: [{ id: "hub", kind: "post", at: [cx, cy], radius: 0, z: [0, 4000] }] });
    expect(r.halt).toBeUndefined();
    const e = r.segments[0]!.end;
    expect(Math.abs(Math.hypot(mid(e.x) - cx, mid(e.y) - cy) - rStar)).toBeLessThan(1e-6);
    expect(Math.abs(r.segments[0]!.steer!.toDeg - dStar)).toBeLessThan(1e-9);
    // The body's inner side stays r* − 1250 from the centre: the certified bracket holds it, to 0.1 mm.
    const c = r.clearance[0]!;
    expect(c.lower).toBeLessThanOrEqual(rStar - 1250);
    expect(c.upper).toBeGreaterThanOrEqual(rStar - 1250 - 1e-6);
    expect(c.upper - c.lower).toBeLessThanOrEqual(0.1 + 1e-9);
  });
  it("from a straight (wheels straight) the rear cuts in to the steady offtrack R_f − √(R_f² − L²), the same as a rear arc of radius √(R_f² − L²)", () => {
    const closed = Rf - rStar; // 1607.70 mm
    const front = routeOfftrack({ vehicle: bus, start, segments: [{ kind: "straight", length: 20000 }, frontArc(Rf, Rf * 1.5 * Math.PI)] }, 10)!;
    const rear = routeOfftrack({ vehicle: bus, start, segments: [{ kind: "straight", length: 20000 }, { kind: "arc", radius: rStar, side: "left", deg: 270 }] }, 10)!;
    expect(front.upper).toBeGreaterThan(closed - 1);
    expect(front.upper).toBeLessThan(closed + 15);
    expect(rear.upper).toBeGreaterThanOrEqual(closed);
    expect(Math.abs(front.upper - rear.upper)).toBeLessThan(15);
  });
  it("the wheels carry over from a rear arc: a front arc on that arc's own front circle keeps the rear on radius R", () => {
    const R = 9000, Rfa = Math.hypot(R, L);
    const r = checkSweptPath({ vehicle: bus, start, segments: [{ kind: "arc", radius: R, side: "left", deg: 30 }, frontArc(Rfa, 8000)], obstacles: [] });
    expect(r.halt).toBeUndefined();
    const e = r.segments[1]!.end;
    expect(Math.abs(Math.hypot(mid(e.x), mid(e.y) - R) - R)).toBeLessThan(1e-6);
    expect(Math.abs(r.segments[1]!.steer!.fromDeg - Math.atan(L / R) * 180 / Math.PI)).toBeLessThan(1e-9);
  });
  it("a front line tighter than the lock allows halts: steering past ±45° (asin(L/R_f) = 48.6° at R_f = 8 m)", () => {
    const r = checkSweptPath({ vehicle: bus, start, segments: [{ kind: "straight", length: 3000 }, frontArc(8000, 40000)], obstacles: [] });
    expect(r.halt).toMatchObject({ reason: "steer-lock-exceeded", segment: 1 });
    expect(r.validTo).toBe(3000);
  });
  it("a trailer behind a front-axle clothoid is not modelled (path-invalid); startSteerDeg on a rear clothoid is refused", () => {
    const towing: Vehicle = { ...bus, trailer: { hitch: 1500, wheelbase: 4000, maxHitchDeg: 80, layers: [{ id: "car", x: [-1000, 3500], y: [-900, 900], z: [0, 1500] }] } };
    expect(checkSweptPath({ vehicle: towing, start, segments: [frontArc(Rf, 5000)], obstacles: [] }).halt).toMatchObject({ reason: "path-invalid", segment: 0 });
    expect(checkSweptPath({ vehicle: bus, start, segments: [{ kind: "clothoid", length: 5000, k0: 0, k1: 1e-4, startSteerDeg: 5 }], obstacles: [] }).halt).toMatchObject({ reason: "path-invalid" });
  });
});

describe("front-axle clothoids: the witness", () => {
  // A school loop: in straight, ramp the front wheels' line onto a 12 m arc, hold it. A bollard set a
  // metre inside the rear axle's end position (inside the body's 1.25 m half-width): surely hit.
  const segs: PathSegment[] = [{ kind: "straight", length: 6000 }, { kind: "clothoid", axle: "front", length: 6000, k0: 0, k1: 1 / Rf }, frontArc(Rf, 15000)];
  const go = (obstacles: PathObstacle[]) => checkVehicleMove(empty, { kind: "vehicle", vehicle: bus, start, segments: segs, obstacles }, []);
  it("re-derives a clear run and a cut-in contact; a forged clearance is refused", () => {
    const clear = go([{ id: "far", kind: "post", at: [20000, 30000], radius: 300, z: [0, 1000] }]);
    expect(clear.state).toBe("clear");
    expect(checkWitness(clear.proof.witness)).toMatchObject({ status: "ok" });
    const e = checkSweptPath({ vehicle: bus, start, segments: segs, obstacles: [] }).segments[2]!.end, h = mid(e.h);
    const hit = go([{ id: "bollard", kind: "post", at: [mid(e.x) - 1000 * Math.sin(h), mid(e.y) + 1000 * Math.cos(h)], radius: 100, z: [0, 1000] }]);
    expect(hit.state).toBe("blocked");
    expect(checkWitness(hit.proof.witness)).toMatchObject({ status: "ok" });
    const body = JSON.parse(JSON.stringify(clear.proof.witness)) as MoveWitness & { segments: { pairs: { lower: number }[] }[] };
    const { digest: _d, ...rest } = body;
    rest.segments[2]!.pairs[0]!.lower += 50;
    expect(checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness)).toMatchObject({ status: "rejected", reason: "lower", segment: 2 });
  });
});
