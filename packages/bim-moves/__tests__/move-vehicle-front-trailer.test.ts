/** @jest-environment node */
import { checkSweptPath, trailerOfftrack, type PathSegment, type Vehicle } from "../src";
import { checkPathWitness } from "../src/geometry/path-witness";
import { steadyHitch, steadyTillerHitch } from "../src/geometry/follower";

// A trailer behind a front-axle clothoid: a cascade of two followers. The tractor's rear axle follows the
// front path (steering angle δ, dδ/ds = κ_f − sin δ / W), and the trailer follows the hitch, its hitch
// angle driven by the tractor's enclosed δ. Synthetic rig: W = 5 m, pin e = 0.5 m behind the rear axle,
// trailer L_t = 7 m. On a front arc R_f = 12 m the rear runs r* = √(R_f² − W²) = 10908.71 mm and the
// trailer settles at its steady angle on r*: ψ* = 42.49°, its axle on √(r*² + e² − L_t²) = 8381.53 mm.
const W = 5000, Rf = 12000, rStar = Math.sqrt(Rf * Rf - W * W), dStar = Math.asin(W / Rf) * 180 / Math.PI;
const e = 500, Lt = 7000, psiStar = steadyHitch({ length: Lt, offset: e }, 1 / rStar)! * 180 / Math.PI, axleR = Math.sqrt(rStar * rStar + e * e - Lt * Lt);
const rig = (startHitchDeg: number, extra: object = {}): Vehicle => ({ wheelbase: W, track: 2400, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1500, 6500], y: [-1250, 1250], z: [300, 3000] }],
  trailer: { hitch: e, wheelbase: Lt, maxHitchDeg: 80, startHitchDeg, layers: [{ id: "box", x: [-1500, 7500], y: [-1250, 1250], z: [300, 3500] }], ...extra } });
const start = { x: 0, y: 0, headingDeg: 0 };
const frontArc = (len: number, startSteerDeg?: number): PathSegment => ({ kind: "clothoid", axle: "front", length: len, k0: 1 / Rf, k1: 1 / Rf, ...(startSteerDeg !== undefined ? { startSteerDeg } : {}) });
const witness = (r: ReturnType<typeof checkSweptPath>) => r.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs, ...(s.coupling ? { coupling: s.coupling } : {}), ...(s.partial ? { partial: true } : {}) }));

describe("a trailer behind a front-axle clothoid", () => {
  it("started steady on a long front arc: the hitch holds ψ* on the rear radius √(R_f² − W²), the trailer's inner side certified round √(r*² + e² − L_t²) − 1250", () => {
    // The front circle's centre (the rear's too): (W − R_f sin δ*, R_f cos δ*).
    const cx = W - Rf * Math.sin(dStar * Math.PI / 180), cy = Rf * Math.cos(dStar * Math.PI / 180);
    const params = { vehicle: rig(psiStar), start, segments: [frontArc(Rf * Math.PI, dStar)], obstacles: [{ id: "hub", kind: "post" as const, at: [cx, cy] as const, radius: 0, z: [0, 4000] as const }] };
    const r = checkSweptPath(params);
    expect(r.halt).toBeUndefined();
    const h = r.segments[0]!.hitch!;
    expect(Math.abs(h.toDeg - psiStar)).toBeLessThan(1e-9);
    expect(Math.abs(h.maxAbsDeg - psiStar)).toBeLessThan(1e-6);
    const box = r.segments[0]!.pairs.find((p) => p.layer === "box")!, cab = r.segments[0]!.pairs.find((p) => p.layer === "cab")!;
    expect(box.lower).toBeLessThanOrEqual(axleR - 1250);
    expect(box.upper).toBeGreaterThanOrEqual(axleR - 1250 - 1e-6);
    expect(box.upper - box.lower).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(cab.lower).toBeLessThanOrEqual(rStar - 1250);
    expect(cab.upper - cab.lower).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(checkPathWitness(params, { from: 0, to: r.length }, witness(r))).toEqual({ ok: true, to: r.length });
  });
  it("from a straight, both followers settle: δ → asin(W/R_f), ψ → ψ*, and the trailer's offtrack climbs to R_f − √(r*² + e² − L_t²)", () => {
    const params = { vehicle: rig(0), start, segments: [{ kind: "straight", length: 10000 } as PathSegment, frontArc(Rf * 2 * Math.PI)], obstacles: [] };
    const r = checkSweptPath(params);
    expect(r.state).toBe("clear");
    expect(Math.abs(r.segments[1]!.steer!.toDeg - dStar)).toBeLessThan(1e-3);
    expect(Math.abs(r.segments[1]!.hitch!.toDeg - psiStar)).toBeLessThan(0.1);
    const ot = trailerOfftrack(params, 10)!, closed = Rf - axleR; // 3618.47 mm
    expect(ot.upper).toBeGreaterThan(closed - 1);
    expect(ot.upper).toBeLessThan(closed + 15);
    expect(checkPathWitness(params, { from: 0, to: r.length }, witness(r))).toEqual({ ok: true, to: r.length });
  });
  it("a tiller behind it (gain 1, pin on the rear axle) settles where sin ψ = L_t / (2r*)", () => {
    const v: Vehicle = { ...rig(0), trailer: { ...rig(0).trailer!, hitch: 0, tiller: { gain: 1 }, maxHitchDeg: 60 } };
    const star = steadyTillerHitch({ length: Lt, offset: 0, tiller: 1 }, 1 / rStar)!;
    expect(Math.abs(Math.sin(star) - Lt / (2 * rStar))).toBeLessThan(1e-12);
    const vs: Vehicle = { ...v, trailer: { ...v.trailer!, startHitchDeg: star * 180 / Math.PI } };
    const params = { vehicle: vs, start, segments: [frontArc(Rf, dStar)], obstacles: [] };
    const r = checkSweptPath(params);
    expect(r.halt).toBeUndefined();
    expect(Math.abs(r.segments[0]!.hitch!.toDeg - star * 180 / Math.PI)).toBeLessThan(1e-9);
    expect(checkPathWitness(params, { from: 0, to: r.length }, witness(r))).toEqual({ ok: true, to: r.length });
  });
  it("the checker refuses a stretched claim behind a front clothoid", () => {
    const params = { vehicle: rig(psiStar), start, segments: [frontArc(8000, dStar)], obstacles: [{ id: "wall", kind: "box" as const, x: [-20000, 20000] as const, y: [-6000, -5000] as const, z: [0, 4000] as const }] };
    const r = checkSweptPath(params), w = witness(r);
    const pairs = w[0]!.pairs.map((p) => (p.layer === "box" ? { ...p, lower: p.lower + 50 } : p));
    expect(checkPathWitness(params, { from: 0, to: r.length }, [{ ...w[0]!, pairs }])).toMatchObject({ ok: false, reason: "lower" });
  });
});
