/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, type PathSegment, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// A fold into the cab inside a segment that also passes the jackknife limit. The coupling test's rig
// (pin on the rear axle, e = 0; cab back g = 900 mm ahead of the pin, trailer nose a = 100, both 2.5 m
// wide) meets the cab at ψc = asin(g/√(a² + w²)) − atan2(a, w) ≈ 41.29°. On a long 9 m arc the hitch
// angle heads for asin(L_t/R) ≈ 62.7°, so with a 45° limit the segment passes ψc first, then the limit.
const Lt = 8000, g = 900, a = 100, w = 1250, R = 9000;
const rig = (maxHitchDeg: number, againstTractor = true): Vehicle => ({ wheelbase: 5800, track: 2500, maxSteerDeg: 45,
  layers: [{ id: "cab", x: [g, 7300], y: [-1250, 1250], z: [1200, 3800] }],
  trailer: { hitch: 0, wheelbase: Lt, maxHitchDeg, againstTractor, layers: [{ id: "box", x: [-1800, Lt + a], y: [-w, w], z: [1200, 4000] }] } });
const psiC = Math.asin(g / Math.hypot(a, w)) - Math.atan2(a, w);
// e = 0, constant κ (closed form): u = tan(ψ/2), (u − u₊)/(u − u₋) = (u₀ − u₊)/(u₀ − u₋)·exp(q·s), q = √(1/L_t² − κ²).
const k = 1 / R, q = Math.sqrt(1 / Lt ** 2 - k * k), up = (1 / Lt + q) / k, um = (1 / Lt - q) / k, r0 = up / um;
const sOf = (psi: number) => { const u = Math.tan(psi / 2); return Math.log((u - up) / (u - um) / r0) / q; };
const start = { x: 0, y: 0, headingDeg: 0 };
const turn: PathSegment[] = [{ kind: "arc", radius: R, side: "left", deg: 120 }];
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
type Seg = { to: number; partial?: boolean; coupling?: { contactAt: number | null; upperAt: number }[] };
const forge = (w0: MoveWitness, edit: (segs: Seg[]) => void) => {
  const body = JSON.parse(JSON.stringify(w0)) as MoveWitness & { segments: Seg[] };
  const { digest: _d, ...rest } = body;
  edit(rest.segments);
  return checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness);
};

describe("a fold into the cab before the jackknife limit, inside one segment", () => {
  it("is Blocked at the closed-form route length to ψc, though the limit is passed later in the segment", () => {
    const r = checkSweptPath({ vehicle: rig(45), start, segments: turn, obstacles: [] });
    expect(r.halt).toMatchObject({ reason: "hitch-limit-exceeded", segment: 0 });
    expect(r.state).toBe("blocked");
    const sc = sOf(psiC), sLim = sOf(45 * Math.PI / 180); // ≈ 12251 and ≈ 14240 mm
    expect(r.firstContact).toMatchObject({ obstacle: "tractor:cab", layer: "box", grade: "exact" });
    expect(r.firstContact!.at).toBeGreaterThanOrEqual(sc - 0.5);
    expect(r.firstContact!.at - sc).toBeLessThan(20);
    expect(r.validTo).toBeGreaterThan(r.firstContact!.at);
    expect(r.validTo).toBeLessThanOrEqual(sLim + 0.5);
    expect(r.segments[0]).toMatchObject({ partial: true, pairs: [], to: r.validTo, sought: r.firstContact!.at });
  });
  it("the witness re-derives it; a stretched end, a contact past the end, or a dropped flag is refused", () => {
    const ans = checkVehicleMove(empty, { kind: "vehicle", vehicle: rig(45), start, segments: turn }, []);
    expect(ans.state).toBe("blocked");
    expect(checkWitness(ans.proof.witness)).toMatchObject({ status: "ok", certifiedTo: ans.path.validTo });
    const len = R * 120 * Math.PI / 180;
    expect(forge(ans.proof.witness, (s) => { s[0]!.to = len - 1; })).toMatchObject({ status: "rejected" });
    expect(forge(ans.proof.witness, (s) => { s[0]!.coupling![0]!.contactAt = s[0]!.to + 100; s[0]!.coupling![0]!.upperAt = s[0]!.to + 100; })).toMatchObject({ status: "rejected" });
    expect(forge(ans.proof.witness, (s) => { delete s[0]!.partial; })).toMatchObject({ status: "rejected" });
  });
  it("with the limit before ψc (40°) the segment only halts, as before; without againstTractor too", () => {
    for (const v of [rig(40), rig(45, false)]) {
      const r = checkSweptPath({ vehicle: v, start, segments: turn, obstacles: [] });
      expect(r.state).toBe("not-proven");
      expect(r.validTo).toBe(0);
      expect(r.segments).toHaveLength(0);
    }
  });
});
