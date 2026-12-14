/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, followerRun, steadyTillerHitch, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { followerFences } from "../src/geometry/path-witness";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// The tiller ladder: the trailer's rear axle steered by the tillerman's declared law δ = −g·ψ, so
// dψ/ds = κ − (sin mψ − eκ cos mψ)/(L_t cos gψ), m = 1 + g. At e = 0 and g = 1 that is
// κ − 2 sin ψ / L_t: an untillered trailer of HALF the length, so its closed forms carry over with
// L_t/2 (straight: tan(ψ/2) = tan(ψ₀/2)·e^(−2s/L_t); steady: sin ψ = κ·L_t/2). Synthetic rig.
const Lt = 8000;
const has = (x: readonly [number, number], v: number) => x[0] <= v && v <= x[1];
const half = Lt / 2;
function arcCF(k: number, psi0: number, s: number, L = half) { // the untillered closed form, trailer length L
  const q = Math.sqrt(1 / L ** 2 - k * k), up = (1 / L + q) / k, um = (1 / L - q) / k, u0 = Math.tan(psi0 / 2), r = ((u0 - up) / (u0 - um)) * Math.exp(q * s);
  return 2 * Math.atan((up - r * um) / (1 - r));
}
/** A float RK4 of the tillered ODE (an oracle for the general case). */
function rk4(e: number, g: number, Ls: number, k0: number, k1: number, p0: number) {
  const m = 1 + g, F = (p: number, k: number) => k - (Math.sin(m * p) - e * k * Math.cos(m * p)) / (Lt * Math.cos(g * p));
  const N = Math.ceil(Math.abs(Ls)), ds = Ls / N;
  let p = p0;
  for (let j = 0; j < N; j++) {
    const ka = k0 + (k1 - k0) * j / N, km = k0 + (k1 - k0) * (j + 0.5) / N, kb = k0 + (k1 - k0) * (j + 1) / N;
    const a1 = F(p, ka), a2 = F(p + ds / 2 * a1, km), a3 = F(p + ds / 2 * a2, km), a4 = F(p + ds * a3, kb);
    p += ds / 6 * (a1 + 2 * a2 + 2 * a3 + a4);
  }
  return p;
}

describe("tiller: the hitch ODE", () => {
  it("at g = 1, e = 0 it is a half-length trailer: the closed forms hold, solver and checker both", () => {
    for (const [k, s, psi0] of [[0, 10000, 0.4], [0, -3000, 0.3], [1 / 12000, 20000, 0], [1 / 15000, -5000, 0.05], [-1 / 9000, 15000, 0.1]] as const) {
      const want = k === 0 ? 2 * Math.atan(Math.tan(psi0 / 2) * Math.exp(-s / half)) : arcCF(k, psi0, s);
      const r = followerRun({ length: Lt, offset: 0, tiller: 1 }, s, k, k, [psi0, psi0])!, f = followerFences(Lt, 0, [s, s], [k, k], [k, k], [psi0, psi0], 1)!;
      expect(has(r.end, want)).toBe(true);
      expect(has(f.end, want)).toBe(true);
      expect(r.end[1] - r.end[0]).toBeLessThan(1e-5);
    }
  });
  it("with an offset hitch and other gains it holds a float RK4 of the ODE (solver and checker)", () => {
    for (const [g, e, s, k0, k1, p0] of [[0.5, 500, 15000, 1 / 9000, 1 / 9000, 0.1], [0.7, -300, -4000, 1 / 15000, 1 / 15000, 0.05], [0.3, 400, 12000, 0, 1 / 8000, -0.2]] as const) {
      const want = rk4(e, g, s, k0, k1, p0), r = followerRun({ length: Lt, offset: e, tiller: g }, s, k0, k1, [p0, p0])!;
      const f = followerFences(Lt, e, [s, s], [k0, k0], [k1, k1], [p0, p0], g)!;
      expect(r.end[0] - 1e-9).toBeLessThanOrEqual(want);
      expect(r.end[1] + 1e-9).toBeGreaterThanOrEqual(want);
      expect(f.end[0] - 1e-9).toBeLessThanOrEqual(want);
      expect(f.end[1] + 1e-9).toBeGreaterThanOrEqual(want);
    }
  });
  it("the steady angle: sin ψ = κ·L_t/2 at g = 1, e = 0, and a smaller angle than the untillered asin(κ·L_t)", () => {
    const k = 1 / 10000;
    expect(steadyTillerHitch({ length: Lt, offset: 0, tiller: 1 }, k)!).toBeCloseTo(Math.asin(k * Lt / 2), 12);
    expect(steadyTillerHitch({ length: Lt, offset: 0, tiller: 0.5 }, k)!).toBeLessThan(Math.asin(k * Lt));
  });
});

// A tractor (wheelbase 5.8 m) and trailer (pin 0.5 m behind, 8 m to the axle) round a 12 m corner.
const base: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1500, 7300], y: [-1250, 1250], z: [300, 3000] }],
  trailer: { hitch: 500, wheelbase: Lt, maxHitchDeg: 70, layers: [{ id: "box", x: [-1800, 8600], y: [-1250, 1250], z: [300, 3500] }] } };
const tiller = (gain: number): Vehicle => ({ ...base, trailer: { ...base.trailer!, tiller: { gain } } });
const corner: PathSegment[] = [{ kind: "straight", length: 12000 }, { kind: "arc", radius: 12000, side: "left", deg: 90 }, { kind: "straight", length: 15000 }];
const hydrant: PathObstacle = { id: "hydrant", kind: "post", at: [12000 + 9000 * Math.SQRT1_2, 12000 - 9000 * Math.SQRT1_2], radius: 150, z: [0, 1000] };
const start = { x: 0, y: 0, headingDeg: 0 };
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (vehicle: Vehicle, obstacles: PathObstacle[] = [hydrant]) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start, segments: corner, obstacles }, []);

describe("tiller: the corner", () => {
  it("the untillered trailer cuts the corner into the hydrant; the tillerman swings the tail out and it clears", () => {
    const off = checkSweptPath({ vehicle: base, start, segments: corner, obstacles: [hydrant] });
    expect(off.state).toBe("blocked");
    expect(off.firstContact).toMatchObject({ obstacle: "hydrant", layer: "box" });
    for (const g of [0.5, 1]) {
      const on = checkSweptPath({ vehicle: tiller(g), start, segments: corner, obstacles: [hydrant] });
      expect(on.state).toBe("clear");
      expect(on.clearance[0]!.lower).toBeGreaterThan(500);
      expect(on.clearance[0]!.upper - on.clearance[0]!.lower).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(on.segments[1]!.hitch!.maxAbsDeg).toBeLessThan(off.segments[1]!.hitch!.maxAbsDeg);
      // The tractor's own pairs don't care who steers the trailer.
      expect(on.segments[1]!.pairs.filter((p) => p.layer === "cab")).toEqual(off.segments[1]!.pairs.filter((p) => p.layer === "cab"));
    }
  });
  it("trailerSteady: at e = 0, g = 1 the axle radius is |(−L_t cos ψ, R − L_t sin ψ)| with sin ψ = L_t/(2R): exactly R, the tractor's own rear-axle circle", () => {
    const R = 12000, v: Vehicle = { ...base, trailer: { ...base.trailer!, hitch: 0, tiller: { gain: 1 } } };
    const r = checkSweptPath({ vehicle: v, start, segments: [{ kind: "arc", radius: R, side: "left", deg: 30 }], obstacles: [] }), st = r.segments[0]!.trailerSteady!;
    const psi = Math.asin(Lt / (2 * R)), rA = Math.hypot(Lt * Math.cos(psi), R - Lt * Math.sin(psi)); // = √(R² + L_t² − 2·R·L_t·sin ψ) = √R² → R exactly
    expect(st.hitchDeg).toBeCloseTo(psi * 180 / Math.PI, 9);
    expect(st.axleRadius).toBeCloseTo(rA, 6);
    expect(st.axleRadius).toBeCloseTo(R, 6); // the tillered axle rides the tractor's own rear-axle circle
    expect(st.offtrack).toBeCloseTo(0, 6);
  });
  it("the witness re-checks with the tiller and lists the law; dropping the tiller from it is refused", () => {
    const a = go(tiller(1));
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toContain("vehicle-tiller-law");
    const w = a.proof.witness as MoveWitness;
    expect(checkWitness(w).status).toBe("ok");
    const body = JSON.parse(JSON.stringify(w)) as MoveWitness & { params: { vehicle: { trailer: { tiller?: unknown } } } };
    const { digest: _d, ...rest } = body;
    delete rest.params.vehicle.trailer.tiller;
    const v = checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness);
    expect(v.status).toBe("rejected");
    expect(checkWitness(go(base).proof.witness as MoveWitness).status).toBe("ok");
  });
  it("a gain out of range (or one that could steer past 90°) is path-invalid", () => {
    for (const g of [0, -0.5, 1.5, Number.NaN]) expect(checkSweptPath({ vehicle: tiller(g), start, segments: corner, obstacles: [] }).halt).toMatchObject({ reason: "path-invalid" });
    const steep: Vehicle = { ...base, trailer: { ...base.trailer!, maxHitchDeg: 100, tiller: { gain: 1 } } };
    expect(checkSweptPath({ vehicle: steep, start, segments: corner, obstacles: [] }).halt).toMatchObject({ reason: "path-invalid" });
  });
});
