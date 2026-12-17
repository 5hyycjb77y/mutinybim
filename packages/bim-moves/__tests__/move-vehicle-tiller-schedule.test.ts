/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { checkPathWitness } from "../src/geometry/path-witness";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// A tiller steered by a declared schedule δt(s) (piecewise linear in route length) instead of the gain
// law: dψ/ds = κ − (sin(ψ − δt) − eκ cos(ψ − δt))/(L_t cos δt). Closed form, pin on the rear axle (e = 0)
// on an arc of radius R: a constant δt = −ψ*, sin ψ* = L_t/(2R), keeps the trailer's axle on the
// tractor's rear-axle circle (its distance² from the centre, L_t² + R² − 2R·L_t·sin ψ*, is R²). In the
// trailer's frame the centre then sits at R·(sin ψ*, cos ψ*) = (L_t/2, R cos ψ*), so a trailer box of
// half-width 1250 clears a post there by R cos ψ* − 1250. R = 12 m, L_t = 8 m: ψ* = 19.47°, 10063.71 mm.
const R = 12000, Lt = 8000, psiStar = Math.asin(Lt / (2 * R)) * 180 / Math.PI;
const rig = (tiller: NonNullable<Vehicle["trailer"]>["tiller"], startHitchDeg = 0, extra: object = {}): Vehicle => ({ wheelbase: 5000, track: 2400, maxSteerDeg: 45,
  layers: [{ id: "cab", x: [-1000, 6500], y: [-1250, 1250], z: [300, 3000] }],
  trailer: { hitch: 0, wheelbase: Lt, maxHitchDeg: 60, startHitchDeg, ...(tiller ? { tiller } : {}), layers: [{ id: "box", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }], ...extra } });
const start = { x: 0, y: 0, headingDeg: 0 };
const witness = (r: ReturnType<typeof checkSweptPath>) => r.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs, ...(s.coupling ? { coupling: s.coupling } : {}), ...(s.partial ? { partial: true, sought: s.sought } : {}) }));
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };

describe("a tiller steer schedule", () => {
  it("a constant −ψ* on an arc keeps the trailer's axle on the rear-axle circle: ψ holds ψ*, the box clears the hub by R cos ψ* − 1250", () => {
    const hub: PathObstacle = { id: "hub", kind: "post", at: [0, R], radius: 0, z: [0, 4000] };
    const params = { vehicle: rig({ schedule: [{ at: 0, deg: -psiStar }], maxSteerDeg: 30 }, psiStar), start, segments: [{ kind: "arc", radius: R, side: "left", deg: 180 } as PathSegment], obstacles: [hub] };
    const r = checkSweptPath(params);
    expect(r.state).toBe("clear");
    expect(Math.abs(r.segments[0]!.hitch!.toDeg - psiStar)).toBeLessThan(1e-9);
    const closed = R * Math.cos(psiStar * Math.PI / 180) - 1250, box = r.segments[0]!.pairs.find((p) => p.layer === "box")!;
    expect(box.lower).toBeLessThanOrEqual(closed);
    expect(box.upper).toBeGreaterThanOrEqual(closed - 1e-6);
    expect(box.upper - box.lower).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(checkPathWitness(params, { from: 0, to: r.length }, witness(r))).toEqual({ ok: true, to: r.length });
  });
  it("a schedule held at 0 is the untillered trailer (to 1e-9°)", () => {
    const segs: PathSegment[] = [{ kind: "straight", length: 3000 }, { kind: "arc", radius: 10000, side: "right", deg: 50 }, { kind: "clothoid", length: 6000, k0: -1e-4, k1: 5e-5 }];
    const a = checkSweptPath({ vehicle: rig({ schedule: [{ at: 0, deg: 0 }], maxSteerDeg: 30 }), start, segments: segs, obstacles: [] });
    const b = checkSweptPath({ vehicle: rig(undefined), start, segments: segs, obstacles: [] });
    for (const k of [0, 1, 2]) expect(Math.abs(a.segments[k]!.hitch!.toDeg - b.segments[k]!.hitch!.toDeg)).toBeLessThan(1e-9);
  });
  it("swinging the tail out late in the turn: the ramp's angle is enclosed through its kinks, the witness re-derives it", () => {
    // Straight in, a 12 m left turn; the tillerman ramps to −20° over 4 m starting 6 m into the turn, then back to 0.
    const sched = [{ at: 11000, deg: 0 }, { at: 15000, deg: -20 }, { at: 22000, deg: -20 }, { at: 25000, deg: 0 }];
    const segs: PathSegment[] = [{ kind: "straight", length: 5000 }, { kind: "arc", radius: R, side: "left", deg: 90 }, { kind: "straight", length: 8000 }];
    const v = rig({ schedule: sched, maxSteerDeg: 30 }, 0, { againstTractor: true });
    const ans = checkVehicleMove(empty, { kind: "vehicle", vehicle: v, start, segments: segs, obstacles: [{ id: "kerb", kind: "box", x: [3000, 9000], y: [7000, 8000], z: [0, 1000] }] }, []);
    expect(ans.path.halt).toBeUndefined();
    expect(ans.proof.assumes.map((a) => a.id)).toContain("vehicle-tiller-schedule");
    expect(checkWitness(ans.proof.witness)).toMatchObject({ status: "ok" });
    const untillered = checkSweptPath({ vehicle: rig(undefined), start, segments: segs, obstacles: [] });
    // With the tail swung out, the trailer ends the turn turned further left than the untillered one.
    expect(ans.path.segments[1]!.hitch!.toDeg).toBeLessThan(untillered.segments[1]!.hitch!.toDeg);
    const body = JSON.parse(JSON.stringify(ans.proof.witness)) as MoveWitness & { segments: { pairs: { lower: number; layer: string }[] }[] };
    const { digest: _d, ...rest } = body;
    rest.segments[1]!.pairs.find((p) => p.layer === "box")!.lower += 50;
    expect(checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness)).toMatchObject({ status: "rejected", reason: "lower" });
  });
  it("the tiller's lock: a knot past it halts steer-lock-exceeded in the segment that reaches it; a malformed schedule is path-invalid", () => {
    const segs: PathSegment[] = [{ kind: "straight", length: 8000 }, { kind: "arc", radius: R, side: "left", deg: 60 }];
    const params = { vehicle: rig({ schedule: [{ at: 5000, deg: 0 }, { at: 15000, deg: -40 }], maxSteerDeg: 30 }), start, segments: segs, obstacles: [] };
    const r = checkSweptPath(params);
    expect(r.halt).toMatchObject({ reason: "steer-lock-exceeded", segment: 1 });
    expect(r.validTo).toBe(8000);
    expect(checkPathWitness(params, { from: 0, to: r.length }, witness(r))).toEqual({ ok: true, to: 8000 });
    for (const t of [{ schedule: [{ at: 10, deg: 0 }, { at: 10, deg: 5 }], maxSteerDeg: 30 }, { schedule: [], maxSteerDeg: 30 }, { schedule: [{ at: 0, deg: 0 }], maxSteerDeg: 90 }]) {
      expect(checkSweptPath({ vehicle: rig(t), start, segments: segs, obstacles: [] }).halt).toMatchObject({ reason: "path-invalid", segment: 0 });
    }
  });
});
