/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, steadyHitch, steadySecondBehind, steadyTillerHitch, type PathObstacle, type PathSegment, type SecondTrailer, type Trailer, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// A tillered first trailer ahead of a second (δ₁ = −g·ψ₁, the tillerman's gain law). Its steered axle no longer
// rolls straight along the trailer: it moves sideways at u = −σ·tan gψ₁, so the second trailer's pin gains
// u cos ψ₂ across the second. Synthetic rig: W = 5.8 m, e₁ = 0.5 m, L₁ = 8 m, e₂ = 1 m, L₂ = 7 m.
const W = 5800, e1 = 500, L1 = 8000, e2 = 1000, L2 = 7000, R = 15000;
const second: SecondTrailer = { hitch: e2, wheelbase: L2, maxHitchDeg: 80, layers: [{ id: "box2", x: [-1500, 5000], y: [-1250, 1250], z: [300, 3500] }] };
const first = (over: Partial<Trailer> = {}): Trailer => ({ hitch: e1, wheelbase: L1, maxHitchDeg: 80, layers: [{ id: "box", x: [-800, 7000], y: [-1250, 1250], z: [300, 3500] }], trailer: second, ...over });
const rig = (t1: Partial<Trailer> = {}): Vehicle => ({ wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }], trailer: first(t1) });
const start = { x: 0, y: 0, headingDeg: 0 };
const hub: PathObstacle = { id: "hub", kind: "post", at: [0, R], radius: 0, z: [0, 1000] };
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], obstacles: PathObstacle[], vehicle: Vehicle) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start, segments, obstacles }, []);
const deg = (r: number) => r * 180 / Math.PI;
const tillered = rig({ tiller: { gain: 0.5 } }), loop: PathSegment[] = [{ kind: "arc", radius: R, side: "left", deg: 120 }];
// Started at both steady angles (from the geometry, not the ODE): a right enclosure holds them there.
const st5 = steadySecondBehind(R, tillered.trailer!, second)!;
const settled = rig({ tiller: { gain: 0.5 }, startHitchDeg: deg(st5.psi1), trailer: { ...second, startHitchDeg: deg(st5.psi2) } });

describe("a tillered first trailer ahead of a second", () => {
  it("steadySecondBehind is the untillered closed form at g = 0: R₂ = √(R₁² + e₂² − L₂²), ψ₂ = the follower's steady angle on R₁", () => {
    const st = steadySecondBehind(R, first(), second)!, R1 = Math.sqrt(R * R + e1 * e1 - L1 * L1);
    expect(st.r2).toBeCloseTo(Math.sqrt(R1 * R1 + e2 * e2 - L2 * L2), 6);
    expect(st.psi2).toBeCloseTo(steadyHitch({ length: L2, offset: e2 }, 1 / R1)!, 9);
    expect(steadySecondBehind(-R, first(), second)!.psi2).toBeCloseTo(-st.psi2, 12);
  });
  it("held at both closed-form steady angles round an arc, the enclosures stay there; the second cuts in less behind a tiller", () => {
    const r = checkSweptPath({ vehicle: settled, start, segments: loop, obstacles: [hub] }), s = r.segments[0]!, st = st5;
    expect(s.hitch2!.maxAbsDeg - deg(st.psi2)).toBeLessThan(1e-6);
    expect(Math.abs(s.hitch!.toDeg - deg(steadyTillerHitch({ length: L1, offset: e1, tiller: 0.5 }, 1 / R)!))).toBeLessThan(1e-4);
    expect(Math.abs(s.hitch2!.toDeg - deg(st.psi2))).toBeLessThan(1e-4);
    expect(s.trailer2Steady!.axleRadius).toBeCloseTo(st.r2, 9);
    // The hub post at the ICR: the second's box's certified clearance is its axle's radius less the half width.
    expect(Math.abs(s.pairs.find((p) => p.layer === "box2")!.lower - (st.r2 - 1250))).toBeLessThan(1);
    // Untillered, the same rig's second axle runs 10641.9 mm from the hub; tillered at g = 0.5, 12773.0 mm.
    expect(st.r2 - steadySecondBehind(R, first(), second)!.r2).toBeGreaterThan(2000);
  });
  it("re-checked independently (the checker's own tillered axle lead); overstating the second's clearance is refused", () => {
    const a = go([{ kind: "straight", length: 5000 }, ...loop], [hub], tillered), w = a.proof.witness as MoveWitness;
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toContain("vehicle-tiller-law");
    expect(a.proof.assumes.map((x) => x.id)).toContain("vehicle-second-trailer");
    expect(checkWitness(w).status).toBe("ok");
    const body = JSON.parse(JSON.stringify(w)) as MoveWitness & { segments: { pairs: { layer: string; lower: number }[] }[] };
    const { digest: _d, ...rest } = body;
    rest.segments[1]!.pairs.find((p) => p.layer === "box2")!.lower += 5;
    const v = checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness);
    expect(v.status === "rejected" && v.reason).toBe("lower");
  });
  it("a first trailer tillered by a schedule still can't lead a second: path-invalid, and the checker stops at 0 too", () => {
    const a = go(loop, [], rig({ tiller: { schedule: [{ at: 0, deg: 0 }], maxSteerDeg: 30 } }));
    expect(a.path.halt).toMatchObject({ reason: "path-invalid", segment: 0 });
    expect(a.path.validTo).toBe(0);
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
});
