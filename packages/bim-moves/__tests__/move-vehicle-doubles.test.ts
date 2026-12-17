/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, steadyHitch, type PathObstacle, type PathSegment, type SecondTrailer, type Trailer, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// Doubles: a tractor (wheelbase W = 5.8 m) towing a trailer on a pin e₁ = 0.5 m behind its rear axle (pin
// to axle L₁ = 8 m), and a second trailer on a pin e₂ = 1 m behind the first trailer's axle (L₂ = 7 m).
// Synthetic rig, not a design vehicle. On a long arc of radius R each axle runs a smaller circle about the
// same centre: R₁ = √(R² + e₁² − L₁²), R₂ = √(R₁² + e₂² − L₂²), so the second unit cuts in further.
const W = 5800, e1 = 500, L1 = 8000, e2 = 1000, L2 = 7000;
const second = (over: Partial<SecondTrailer> = {}): SecondTrailer => ({ hitch: e2, wheelbase: L2, maxHitchDeg: 80, layers: [{ id: "box2", x: [-1500, 6500], y: [-1250, 1250], z: [300, 3500] }], ...over });
const first = (over: Partial<Trailer> = {}): Trailer => ({ hitch: e1, wheelbase: L1, maxHitchDeg: 80, layers: [{ id: "box", x: [-800, 7000], y: [-1250, 1250], z: [300, 3500] }], ...over });
const rig = (t2: Partial<SecondTrailer> = {}, t1: Partial<Trailer> = {}): Vehicle => ({ wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }],
  trailer: first({ trailer: second(t2), ...t1 }) });
const straight = (length: number): PathSegment => ({ kind: "straight", length });
const arc = (deg: number, radius: number, side: "left" | "right" = "left"): PathSegment => ({ kind: "arc", radius, side, deg });
const post = (id: string, x: number, y: number, radius = 0): PathObstacle => ({ id, kind: "post", at: [x, y], radius, z: [0, 1000] });
const start = { x: 0, y: 0, headingDeg: 0 };
const drive = (segments: PathSegment[], obstacles: PathObstacle[] = [], vehicle = rig()) => checkSweptPath({ vehicle, start, segments, obstacles });
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], obstacles: PathObstacle[], vehicle = rig()) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start, segments, obstacles }, []);
const deg = (r: number) => r * 180 / Math.PI;
const R = 15000, R1 = Math.sqrt(R * R + e1 * e1 - L1 * L1), R2 = Math.sqrt(R1 * R1 + e2 * e2 - L2 * L2);

describe("doubles: closed forms", () => {
  it("a long arc settles each hitch at its steady angle: the second on its leader's circle R₁", () => {
    const s = drive([arc(1000, R)]).segments[0]!, star1 = steadyHitch({ length: L1, offset: e1 }, 1 / R)!, star2 = steadyHitch({ length: L2, offset: e2 }, 1 / R1)!;
    expect(Math.abs(s.hitch!.toDeg - deg(star1))).toBeLessThan(1e-4);
    expect(Math.abs(s.hitch2!.toDeg - deg(star2))).toBeLessThan(1e-4);
    expect(s.trailer2Steady!.hitchDeg).toBeCloseTo(deg(star2), 12);
    expect(s.trailer2Steady!.axleRadius).toBeCloseTo(R2, 9);
    expect(s.trailer2Steady!.offtrack).toBeCloseTo(R - R2, 9);
    // R = 15 m: R₁ = 12698.4, R₂ = 10633.0 mm.
    expect(R1 - R2).toBeGreaterThan(2000);
  });
  it("a hub post at the arc's centre: each unit's certified clearance meets its closed form, R_k less the half width", () => {
    const r = drive([arc(1000, R)], [post("hub", 0, R)]), pairs = r.segments[0]!.pairs, lo = (id: string) => pairs.find((p) => p.layer === id)!.lower;
    expect(Math.abs(lo("box") - (R1 - 1250))).toBeLessThan(1);
    expect(Math.abs(lo("box2") - (R2 - 1250))).toBeLessThan(1);
  });
  it("the tractor's and the first trailer's pairs are the same with and without the second trailer", () => {
    const segs = [straight(9000), arc(90, 12000), straight(9000)], obs = [post("p", 14000, 4000, 200), post("q", 3000, 7000, 300)];
    const { trailer: _2, ...t1 } = rig().trailer!;
    const solo = drive(segs, obs, { ...rig(), trailer: t1 }), two = drive(segs, obs);
    for (const [i, s] of solo.segments.entries()) {
      expect(two.segments[i]!.pairs.filter((p) => p.layer !== "box2")).toEqual(s.pairs);
      expect(two.segments[i]!.hitch).toEqual(s.hitch);
    }
  });
});

describe("doubles: swept against obstacles", () => {
  // Posts on the corner's inside diagonal, r from the ICR (12000, 12000).
  const diag = (r: number, id = "post") => post(id, 12000 + r * Math.SQRT1_2, 12000 - r * Math.SQRT1_2, 150);
  const corner = [straight(12000), arc(90, 12000), straight(15000)];
  it("the second cart cuts in worse than the first: a post the first misses is hit by the second", () => {
    const { trailer: _2, ...t1 } = rig().trailer!;
    const solo = drive(corner, [diag(7000)], { ...rig(), trailer: t1 }), two = drive(corner, [diag(7000)]);
    expect(solo.state).toBe("clear");
    expect(solo.clearance[0]!.lower).toBeGreaterThan(1000);
    expect(two.state).toBe("blocked");
    expect(two.firstContact).toMatchObject({ obstacle: "post", layer: "box2" });
  });
  it("a double's clearance is a certified bracket, re-checked independently; overstating it is refused", () => {
    const a = go(corner, [diag(6000, "far")]);
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toContain("vehicle-second-trailer");
    const w = a.proof.witness as MoveWitness;
    expect(checkWitness(w).status).toBe("ok");
    const body = JSON.parse(JSON.stringify(w)) as MoveWitness & { segments: { pairs: { layer: string; lower: number }[] }[] };
    const { digest: _d, ...rest } = body;
    rest.segments[1]!.pairs.find((p) => p.layer === "box2")!.lower += 5;
    const v = checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness);
    expect(v.status === "rejected" && v.reason).toBe("lower");
  });
});

describe("doubles: a jackknife limit at each hitch", () => {
  it("a tight turn takes the second hitch past its limit first: Not proven, the halt names the second hitch, checked", () => {
    const a = go([straight(5000), arc(90, 9000, "right")], [], rig({ maxHitchDeg: 25 }));
    expect(a.state).toBe("not-proven");
    expect(a.path.halt).toMatchObject({ reason: "hitch-limit-exceeded", segment: 1, hitch: 2 });
    expect(a.path.halt!.detail).toContain("second hitch");
    expect(a.path.validTo).toBe(5000);
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
  it("and the first hitch when it goes first", () => {
    const r = drive([straight(5000), arc(90, 9000, "right")], [], rig({}, { maxHitchDeg: 25 }));
    expect(r.halt).toMatchObject({ reason: "hitch-limit-exceeded", segment: 1, hitch: 1 });
    expect(r.halt!.detail).toContain("first hitch");
  });
  it("a malformed double is path-invalid at the start: a first trailer tillered by a schedule, a clashing id, a third trailer", () => {
    for (const v of [rig({}, { tiller: { schedule: [{ at: 0, deg: 0 }], maxSteerDeg: 30 } }), rig({ layers: [{ id: "box", x: [0, 1], y: [0, 1], z: [0, 1] }] }), rig({ trailer: second() } as Partial<SecondTrailer>), rig({ wheelbase: 0 })])
      expect(drive([straight(1000)], [], v).halt).toMatchObject({ reason: "path-invalid", segment: 0 });
  });
});

describe("doubles: units against each other", () => {
  // A short dolly cart close behind the first (200 mm apart, straight): round a tight turn it swings into the first's corner.
  const dolly = rig({ hitch: 300, wheelbase: 2200, maxHitchDeg: 175, againstTrailer: true, againstTractor: true, layers: [{ id: "cart", x: [-600, 1500], y: [-1000, 1000], z: [300, 1500] }] });
  it("the second folding into the first is Blocked (trailer:<layer>); every coupling pair re-checks", () => {
    const a = go([straight(3000), arc(150, 7000)], [], dolly);
    expect(a.state).toBe("blocked");
    expect(a.path.firstContact).toMatchObject({ obstacle: "trailer:box", layer: "cart" });
    const s = a.path.segments[1]!;
    expect(s.coupling!.map((q) => `${q.layer}/${q.obstacle}`)).toEqual(["cart/box", "cart/cab"]);
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
  it("a gentle turn keeps them apart, the second against the tractor by a certified margin", () => {
    const a = go([straight(3000), arc(40, 20000)], [], dolly);
    expect(a.state).toBe("clear");
    const q = a.path.segments[1]!.coupling!.find((p) => p.layer === "cart" && p.obstacle === "cab")!;
    expect(q.lower).toBeGreaterThan(7000);
    expect(a.path.segments[1]!.coupling!.find((p) => p.obstacle === "box")!.lower).toBeGreaterThan(50);
    expect(q.upper - q.lower).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
});
