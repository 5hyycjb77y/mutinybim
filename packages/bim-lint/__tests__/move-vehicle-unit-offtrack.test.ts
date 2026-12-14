/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, routeOfftrack, secondTrailerOfftrack, steadySteeredHitch, trailerOfftrack, type PathSegment, type Vehicle } from "../src";

// Per-unit steady angles and offtracking. Synthetic rigs, not design vehicles.
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const start = { x: 0, y: 0, headingDeg: 0 };
const deg = (r: number) => r * 180 / Math.PI;

describe("a scheduled tiller's steady angle", () => {
  // Pin on the rear axle (e = 0), L_t = 8 m, R = 12 m: a constant δt = −ψ*, sin ψ* = L_t/(2R), holds the trailer's
  // axle on the tractor's rear-axle circle, so the steady angle is ψ* and the axle radius R (offtrack 0).
  const R = 12000, Lt = 8000, psiStar = Math.asin(Lt / (2 * R));
  const rig = (schedule: { at: number; deg: number }[], hitch = 0): Vehicle => ({ wheelbase: 5000, track: 2400, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 6500], y: [-1250, 1250], z: [300, 3000] }],
    trailer: { hitch, wheelbase: Lt, maxHitchDeg: 60, startHitchDeg: deg(psiStar), tiller: { schedule, maxSteerDeg: 30 }, layers: [{ id: "box", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }] } });
  const arc: PathSegment = { kind: "arc", radius: R, side: "left", deg: 180 };
  it("a constant schedule on an arc reports where it settles: ψ*, on the rear-axle circle", () => {
    const s = checkSweptPath({ vehicle: rig([{ at: 0, deg: -deg(psiStar) }]), start, segments: [arc], obstacles: [] }).segments[0]!;
    expect(s.trailerSteady!.hitchDeg).toBeCloseTo(deg(psiStar), 9);
    expect(s.trailerSteady!.axleRadius).toBeCloseTo(R, 6);
    expect(Math.abs(s.trailerSteady!.offtrack)).toBeLessThan(1e-6);
    expect(Math.abs(s.hitch!.toDeg - s.trailerSteady!.hitchDeg)).toBeLessThan(1e-9);
  });
  it("with an offset pin it is the root of sin(ψ − δt) − eκ cos(ψ − δt) = κ·L_t·cos δt, and the run settles there", () => {
    const e = 600, d = -10, k = 1 / R, star = steadySteeredHitch({ length: Lt, offset: e }, k, d * Math.PI / 180)!;
    expect(Math.sin(star - d * Math.PI / 180) - e * k * Math.cos(star - d * Math.PI / 180)).toBeCloseTo(k * Lt * Math.cos(d * Math.PI / 180), 12);
    const s = checkSweptPath({ vehicle: rig([{ at: 0, deg: d }], e), start, segments: [{ ...arc, deg: 900 }], obstacles: [] }).segments[0]!;
    expect(s.trailerSteady!.hitchDeg).toBeCloseTo(deg(star), 9);
    expect(Math.abs(s.hitch!.toDeg - deg(star))).toBeLessThan(1e-4);
  });
  it("a schedule that changes over the arc reports none", () => {
    const s = checkSweptPath({ vehicle: rig([{ at: 0, deg: -5 }, { at: 10000, deg: -15 }]), start, segments: [arc], obstacles: [] }).segments[0]!;
    expect(s.trailerSteady).toBeUndefined();
  });
});

describe("offtracking per unit of a double", () => {
  // W = 5.8 m; first trailer e₁ = 0.5 m, L₁ = 8 m; second e₂ = 1 m, L₂ = 7 m. R = 15 m: the front axle runs
  // √(R² + W²) = 16082.3, the first trailer's axle R₁ = 12698.4, the second's R₂ = 10633.0.
  const W = 5800, e1 = 500, L1 = 8000, e2 = 1000, L2 = 7000, R = 15000;
  const R1 = Math.sqrt(R * R + e1 * e1 - L1 * L1), R2 = Math.sqrt(R1 * R1 + e2 * e2 - L2 * L2);
  const rig = (): Vehicle => ({ wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }],
    trailer: { hitch: e1, wheelbase: L1, maxHitchDeg: 80, layers: [{ id: "box", x: [-800, 7000], y: [-1250, 1250], z: [300, 3500] }],
      trailer: { hitch: e2, wheelbase: L2, maxHitchDeg: 80, layers: [{ id: "box2", x: [-1500, 6500], y: [-1250, 1250], z: [300, 3500] }] } } });
  // The second settles more slowly than the first (its leader is settling too): 400° of arc.
  const turn: PathSegment[] = [{ kind: "straight", length: 25000 }, { kind: "arc", radius: R, side: "left", deg: 400 }];
  it("the second trailer's axle settles at √(R² + W²) − R₂: the certified upper bound sits just above it, past the first's", () => {
    const route = { vehicle: rig(), start, segments: turn }, closed = Math.hypot(R, W) - R2;
    const t2 = secondTrailerOfftrack(route, 10)!, t1 = trailerOfftrack(route, 10)!, t0 = routeOfftrack(route, 10)!;
    expect(t2.upper).toBeGreaterThan(closed - 1);
    expect(t2.upper).toBeLessThan(closed + 15);
    expect(t1.upper).toBeLessThan(Math.hypot(R, W) - R1 + 15);
    expect(t2.upper - t1.upper).toBeGreaterThan(R1 - R2 - 20);
    expect(t1.upper).toBeGreaterThan(t0.upper);
  });
  it("in the answer with { trailer: true } for each unit; null without a second trailer or when the path halts", () => {
    const a = checkVehicleMove(empty, { kind: "vehicle", vehicle: rig(), start, segments: turn, offtrack: { trailer: true } }, []);
    expect(a.secondTrailerOfftrack).toEqual(secondTrailerOfftrack({ vehicle: rig(), start, segments: turn }, 10));
    expect(a.trailerOfftrack).toEqual(trailerOfftrack({ vehicle: rig(), start, segments: turn }, 10));
    expect("secondTrailerOfftrack" in checkVehicleMove(empty, { kind: "vehicle", vehicle: rig(), start, segments: turn, offtrack: true }, [])).toBe(false);
    const { trailer: _2, ...t1 } = rig().trailer!;
    expect(secondTrailerOfftrack({ vehicle: { ...rig(), trailer: t1 }, start, segments: turn })).toBeNull();
    expect(secondTrailerOfftrack({ vehicle: rig(), start, segments: [{ kind: "arc", radius: 4000, side: "left", deg: 90 }] })).toBeNull();
  });
});
