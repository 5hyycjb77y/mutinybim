/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// Tractor against trailer (trailer.againstTractor). Synthetic rig: hitch on the rear axle (e = 0), so
// the hitch angle on an arc has the tangent half-angle closed form; the cab's back is g = 900 mm ahead
// of the pin, the trailer's nose a = 100 mm ahead of it, both 2.5 m wide. Seen from the tractor the
// trailer turns about the pin, so its front-left corner (a, w) reaches the cab's back when
// a·cos ψ + w·sin ψ = g: ψc = asin(g/√(a² + w²)) − atan2(a, w) ≈ 41.29°, well inside the 70° limit.
const Lt = 8000, g = 900, a = 100, w = 1250, R = 9000;
const rig = (over: Partial<NonNullable<Vehicle["trailer"]>> = {}): Vehicle => ({ wheelbase: 5800, track: 2500, maxSteerDeg: 45,
  layers: [{ id: "cab", x: [g, 7300], y: [-1250, 1250], z: [1200, 3800] }],
  trailer: { hitch: 0, wheelbase: Lt, maxHitchDeg: 70, againstTractor: true, layers: [{ id: "box", x: [-1800, Lt + a], y: [-w, w], z: [1200, 4000] }], ...over } });
const psiC = Math.asin(g / Math.hypot(a, w)) - Math.atan2(a, w);
// e = 0, constant κ: u = tan(ψ/2), (u − u₊)/(u − u₋) = (u₀ − u₊)/(u₀ − u₋)·exp(q·s), q = √(1/L_t² − κ²).
const k = 1 / R, q = Math.sqrt(1 / Lt ** 2 - k * k), up = (1 / Lt + q) / k, um = (1 / Lt - q) / k, r0 = up / um;
const sOf = (psi: number) => { const u = Math.tan(psi / 2); return Math.log((u - up) / (u - um) / r0) / q; };
const psiOf = (s: number) => { const r = r0 * Math.exp(q * s); return 2 * Math.atan((up - r * um) / (1 - r)); };
const arc = (deg: number): PathSegment => ({ kind: "arc", radius: R, side: "left", deg });
const start = { x: 0, y: 0, headingDeg: 0 };
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], vehicle = rig(), obstacles: PathObstacle[] = []) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start, segments, obstacles }, []);
const forge = (w0: MoveWitness, edit: (segs: { coupling?: { lower: number; contactAt: number | null }[] }[]) => void) => {
  const body = JSON.parse(JSON.stringify(w0)) as MoveWitness & { segments: { coupling?: { lower: number; contactAt: number | null }[] }[] };
  const { digest: _d, ...rest } = body;
  edit(rest.segments);
  return checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness);
};

describe("tractor against trailer: closed forms", () => {
  it("a long left turn folds the trailer into the cab at ψc: Blocked, the witness just past the closed-form route length", () => {
    const r = checkSweptPath({ vehicle: rig(), start, segments: [arc(120)], obstacles: [] });
    expect(r.halt).toBeUndefined();
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ obstacle: "tractor:cab", layer: "box", grade: "exact" });
    const sc = sOf(psiC); // ≈ 12251 mm
    expect(r.firstContact!.at).toBeGreaterThanOrEqual(sc);
    expect(r.firstContact!.at - sc).toBeLessThan(20); // one 5 mm grid step, and some
    expect(r.segments[0]!.hitch!.maxAbsDeg).toBeLessThan(70); // before the declared jackknife limit
  });
  it("a shorter turn stays clear, and the least gap is bracketed round g − (a·cos ψ + w·sin ψ) at the end angle", () => {
    const deg = 60, pe = psiOf(R * deg * Math.PI / 180), d = g - (a * Math.cos(pe) + w * Math.sin(pe)); // ≈ 84.97 mm
    const r = checkSweptPath({ vehicle: rig(), start, segments: [arc(deg)], obstacles: [] }), c = r.segments[0]!.coupling![0]!;
    expect(r.state).toBe("clear");
    expect(c.lower).toBeLessThanOrEqual(d);
    expect(c.upper).toBeGreaterThanOrEqual(d);
    expect(c.upper - c.lower).toBeLessThan(0.01);
    expect(c.upperAt).toBeCloseTo(R * deg * Math.PI / 180, 6);
  });
  it("a rig parked folded past ψc is Blocked at the start", () => {
    const r = checkSweptPath({ vehicle: rig({ startHitchDeg: 50 }), start, segments: [{ kind: "straight", length: 5000 }], obstacles: [] });
    expect(r.firstContact).toMatchObject({ obstacle: "tractor:cab", at: 0 });
  });
  it("reversing jackknifes the other way: the front-right corner reaches the cab at −ψc, before the 80° limit", () => {
    const back = (deg: number) => checkSweptPath({ vehicle: rig({ maxHitchDeg: 80 }), start, segments: [{ kind: "straight", length: 3000 }, arc(deg)], obstacles: [] });
    const near = back(-30), fold = back(-35), c = near.segments[1]!.coupling![0]!, pe = near.segments[1]!.hitch!.toDeg * Math.PI / 180;
    expect(near.state).toBe("clear"); // ψ ends near −40.4°: the corner (a, −w) is g − (a·cos ψ − w·sin ψ) ≈ 13.7 mm short
    expect(Math.abs(c.upper - (g - (a * Math.cos(pe) - w * Math.sin(pe))))).toBeLessThan(0.01);
    expect(fold.state).toBe("blocked");
    expect(fold.firstContact).toMatchObject({ obstacle: "tractor:cab", layer: "box" });
    expect(fold.segments[1]!.hitch!.toDeg).toBeLessThan(-psiC * 180 / Math.PI);
  });
  it("without againstTractor nothing changes: no coupling pairs, the old assumption, Clear", () => {
    const off = rig({ againstTractor: undefined }), r = checkSweptPath({ vehicle: off, start, segments: [arc(120)], obstacles: [] });
    expect(r.state).toBe("clear");
    expect(r.segments[0]!.coupling).toBeUndefined();
    const on = checkSweptPath({ vehicle: rig(), start, segments: [arc(120)], obstacles: [] });
    expect(on.segments[0]!.hitch).toEqual(r.segments[0]!.hitch);
    expect(go([arc(120)], off).proof.assumes.find((x) => x.id === "vehicle-trailer-follower")!.statement).toContain("not checked against each other");
  });
});

describe("tractor against trailer: the witness", () => {
  it("a Blocked fold re-checks independently, and a forged contact is refused", () => {
    const ans = go([arc(120)]);
    expect(ans.state).toBe("blocked");
    expect(ans.proof.assumes.find((x) => x.id === "vehicle-trailer-follower")!.statement).toContain("checked against the tractor");
    const wv = ans.proof.witness as MoveWitness;
    expect(checkWitness(wv).status).toBe("ok");
    const v = forge(wv, (s) => { s[0]!.coupling![0]!.contactAt = 1000; });
    expect(v.status === "rejected" && v.reason).toBe("contact");
  });
  it("a clear turn re-checks; overstating the gap by 5 mm or dropping the pair is refused", () => {
    const wv = go([arc(60)]).proof.witness as MoveWitness;
    expect(checkWitness(wv).status).toBe("ok");
    const v = forge(wv, (s) => { s[0]!.coupling![0]!.lower += 5; });
    expect(v.status === "rejected" && v.reason).toBe("lower");
    const v2 = forge(wv, (s) => { s[0]!.coupling = []; });
    expect(v2.status === "rejected" && v2.reason).toBe("pairs");
  });
});
