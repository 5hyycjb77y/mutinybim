/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, steadyHitch, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// Articulated trailers: a tractor (wheelbase 5.8 m) towing a trailer on a pin 0.5 m behind its rear
// axle, trailer wheelbase (pin to axle) 8 m. Synthetic rig, not a design vehicle.
const Lt = 8000, e = 500;
const tractorOnly: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1500, 7300], y: [-1250, 1250], z: [300, 3000] }] };
const rig = (over: Partial<NonNullable<Vehicle["trailer"]>> = {}): Vehicle => ({ ...tractorOnly,
  trailer: { hitch: e, wheelbase: Lt, maxHitchDeg: 70, layers: [{ id: "box", x: [-1800, 8600], y: [-1250, 1250], z: [300, 3500] }], ...over } });
const straight = (length: number): PathSegment => ({ kind: "straight", length });
const left = (deg: number, radius = 12000): PathSegment => ({ kind: "arc", radius, side: "left", deg });
const post = (id: string, x: number, y: number, radius = 0): PathObstacle => ({ id, kind: "post", at: [x, y], radius, z: [0, 1000] });
const drive = (segments: PathSegment[], obstacles: PathObstacle[] = [], vehicle = rig()) => checkSweptPath({ vehicle, start: { x: 0, y: 0, headingDeg: 0 }, segments, obstacles });
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], obstacles: PathObstacle[], vehicle = rig()) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start: { x: 0, y: 0, headingDeg: 0 }, segments, obstacles }, []);
const deg = (r: number) => r * 180 / Math.PI;
const corner = [straight(12000), left(90), straight(15000)];

describe("trailer: closed forms", () => {
  it("a straight tow decays the hitch angle as tan(ψ/2)·exp(−s/L_t) (hitch on the axle)", () => {
    const r = drive([straight(30000)], [], rig({ hitch: 0, startHitchDeg: 20 })), want = deg(2 * Math.atan(Math.tan(10 * Math.PI / 180) * Math.exp(-30000 / Lt)));
    expect(r.state).toBe("clear");
    expect(Math.abs(r.segments[0]!.hitch!.toDeg - want)).toBeLessThan(1e-6);
    expect(r.segments[0]!.hitch!.maxAbsDeg).toBeGreaterThanOrEqual(20);
  });
  it("a long arc settles to the steady hitch angle, sin ψ − eκ cos ψ = κ·L_t, and reports the trailer's offtracking", () => {
    const R = 15000, r = drive([left(1000, R)]), s = r.segments[0]!, star = steadyHitch({ length: Lt, offset: e }, 1 / R)!;
    expect(Math.abs(s.hitch!.toDeg - deg(star))).toBeLessThan(1e-4);
    expect(s.trailerSteady!.hitchDeg).toBeCloseTo(deg(star), 12);
    expect(s.trailerSteady!.axleRadius).toBeCloseTo(Math.sqrt(R * R + e * e - Lt * Lt), 9);
    expect(s.trailerSteady!.offtrack).toBeCloseTo(R - Math.sqrt(R * R + e * e - Lt * Lt), 9);
  });
});

describe("trailer: swept against obstacles", () => {
  // Posts on the corner's inside diagonal, r from the ICR (12000, 12000): at 9 m the tractor clears by
  // 1.6 m but the trailer cuts the corner into it; at 7 m both clear.
  const diag = (r: number) => post("post", 12000 + r * Math.SQRT1_2, 12000 - r * Math.SQRT1_2, 150);
  const inside = diag(9000), far = { ...diag(7000), id: "far" };
  it("the tractor-only model misses the trailer's hit; with the trailer it is Blocked by the trailer body", () => {
    const solo = drive(corner, [inside], tractorOnly), tow = drive(corner, [inside]);
    expect(solo.state).toBe("clear");
    expect(solo.clearance[0]!.lower).toBeGreaterThan(1000);
    expect(tow.state).toBe("blocked");
    expect(tow.firstContact).toMatchObject({ obstacle: "post", layer: "box" });
  });
  it("the tractor's own pairs are the same with and without the trailer", () => {
    const solo = drive(corner, [far], tractorOnly), tow = drive(corner, [far]);
    for (const [i, s] of solo.segments.entries()) expect(tow.segments[i]!.pairs.filter((p) => p.layer === "cab")).toEqual(s.pairs);
    expect(tow.segments[1]!.pairs.find((p) => p.layer === "box")!.lower).toBeLessThan(solo.segments[1]!.pairs[0]!.lower);
  });
  it("a trailer clearance is a certified bracket within TRAILER_TOL_MM, and the witness re-checks it independently", () => {
    const a = go(corner, [far]);
    expect(a.state).toBe("clear");
    const c = a.path.clearance[0]!;
    expect(c.upper - c.lower).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(a.proof.assumes.map((x) => x.id)).toContain("vehicle-trailer-follower");
    const w = a.proof.witness as MoveWitness;
    expect(checkWitness(w).status).toBe("ok");
    // Overstate the trailer's clearance by 5 mm: the checker refuses it.
    const body = JSON.parse(JSON.stringify(w)) as MoveWitness & { segments: { pairs: { layer: string; lower: number }[] }[] };
    const { digest: _d, ...rest } = body;
    const q = rest.segments[1]!.pairs.find((p) => p.layer === "box")!;
    q.lower += 5;
    const forged = { ...rest, digest: witnessDigest(rest) } as MoveWitness;
    const v = checkWitness(forged);
    expect(v.status === "rejected" && v.reason).toBe("lower");
  });
  it("a Blocked trailer witness checks too", () => {
    const a = go(corner, [inside]);
    expect(a.state).toBe("blocked");
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
});

describe("trailer: the jackknife limit", () => {
  it("reversing round a tight arc folds the hitch past its limit: Not proven hitch-limit-exceeded, checked", () => {
    const a = go([straight(4000), { kind: "arc", radius: 9000, side: "left", deg: -60 }], [], rig({ maxHitchDeg: 60 }));
    expect(a.state).toBe("not-proven");
    expect(a.path.halt).toMatchObject({ reason: "hitch-limit-exceeded", segment: 1 });
    expect(a.path.validTo).toBe(4000);
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
  it("a gentle reverse runs, and the trailer swings against the tractor's turn (the unstable direction)", () => {
    const r = drive([{ kind: "arc", radius: 20000, side: "left", deg: -10 }], [], rig({ maxHitchDeg: 89 }));
    expect(r.halt).toBeUndefined();
    expect(r.segments[0]!.hitch!.toDeg).toBeLessThan(-10); // the tractor turned 10°; the trailer turned the other way
  });
  it("a malformed trailer is path-invalid at the start", () => {
    const r = drive(corner, [], rig({ layers: [{ id: "cab", x: [0, 1], y: [0, 1], z: [0, 1] }] }));
    expect(r.halt).toMatchObject({ reason: "path-invalid", segment: 0 });
  });
});
