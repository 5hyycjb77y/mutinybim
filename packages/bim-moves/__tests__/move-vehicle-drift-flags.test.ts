/** @jest-environment node */
import { checkSweptPath, steadyHitch, type PathSegment, type Vehicle } from "../src";
import { checkPathWitness } from "../src/geometry/path-witness";

// Behind a front-axle clothoid the trailer's pose-drift flag and the steering angle's are separate: the path
// halts when EITHER enclosure is wider than TOW_DRIFT_RAD at a segment's end, as the checker does. (It used
// to be overwritten by the steering one, so the solver ran on where the checker halted: the witness was
// rejected, failing closed.) Synthetic rig: W = 5.8 m, a short trailer e = 0.5 m, L_t = 3 m, held at both
// steady angles while backing round a front arc of R_f = 20 m: the angles stay put, the enclosures grow, the
// short trailer's (rate 1/L_t) far faster than the steering's (rate cos δ / W).
const W = 5800, Lt = 3000, Rf = 20000, Rr = Math.sqrt(Rf * Rf - W * W), deg = (r: number) => r * 180 / Math.PI;
const vehicle: Vehicle = { wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }],
  trailer: { hitch: 500, wheelbase: Lt, maxHitchDeg: 89, startHitchDeg: deg(steadyHitch({ length: Lt, offset: 500 }, 1 / Rr)!), layers: [{ id: "box", x: [-800, 3000], y: [-1250, 1250], z: [300, 3500] }] } };
const start = { x: 0, y: 0, headingDeg: 0 };
const route = (len: number): PathSegment[] => [{ kind: "clothoid", axle: "front", length: len, k0: 1 / Rf, k1: 1 / Rf, startSteerDeg: deg(Math.asin(W / Rf)) }, { kind: "straight", length: 1000 }];
const witness = (segments: PathSegment[]) => {
  const r = checkSweptPath({ vehicle, start, segments, obstacles: [] });
  return { r, w: checkPathWitness({ vehicle, start, segments, obstacles: [] }, { from: 0, to: r.length }, r.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs }))) };
};

describe("pose-drift behind a front-axle clothoid", () => {
  it("the trailer's enclosure blowing up halts the path even when the steering's is still thin, and the checker agrees", () => {
    const { r, w } = witness(route(-66000)), s = r.segments[0]!;
    expect(r.halt).toMatchObject({ reason: "pose-drift", segment: 0 });
    expect(r.validTo).toBe(66000);
    expect(r.state).toBe("not-proven");
    // The steering angle stayed at its steady value and is still thin; the trailer's angle is the one that drifted.
    expect(Math.abs(s.steer!.toDeg - deg(Math.asin(W / Rf)))).toBeLessThan(1e-6);
    expect(w).toEqual({ ok: true, to: 66000 });
  });
  it("a shorter back-up drifts neither: clear, and checked", () => {
    const { r, w } = witness(route(-40000));
    expect(r.state).toBe("clear");
    expect(w).toEqual({ ok: true, to: 41000 });
  });
});
