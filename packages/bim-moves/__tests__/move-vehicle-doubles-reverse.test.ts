/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkVehicleMove, steadyHitch, type PathSegment, type SecondTrailer, type Vehicle } from "../src";
import { checkWitness, type MoveWitness } from "../src/geometry/moves-answer";

// Reversing a double. Backwards each follower is unstable (the jackknife grows on its own), so a reversing
// segment is Not proven unless trailer.trailer.reverse declares it; declared, the run goes on and fails closed
// where an angle reaches its limit or its enclosure blows up. Synthetic rig: W = 5.8 m, e₁ = 0.5 m, L₁ = 8 m,
// e₂ = 1 m, L₂ = 7 m.
const W = 5800, e1 = 500, L1 = 8000, e2 = 1000, L2 = 7000;
const rig = (t2: Partial<SecondTrailer> = {}, startHitchDeg = 0): Vehicle => ({ wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }],
  trailer: { hitch: e1, wheelbase: L1, maxHitchDeg: 85, startHitchDeg, layers: [{ id: "box", x: [-800, 7000], y: [-1250, 1250], z: [300, 3500] }],
    trailer: { hitch: e2, wheelbase: L2, maxHitchDeg: 85, layers: [{ id: "box2", x: [-1500, 6500], y: [-1250, 1250], z: [300, 3500] }], ...t2 } } });
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], vehicle: Vehicle) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start: { x: 0, y: 0, headingDeg: 0 }, segments }, []);
const ids = (a: ReturnType<typeof go>) => a.proof.assumes.map((x) => x.id);
const checks = (a: ReturnType<typeof go>) => checkWitness(a.proof.witness as MoveWitness).status;

describe("reversing a double", () => {
  it("undeclared, a reversing segment is Not proven, its reason says so, and the witness stops there too", () => {
    const a = go([{ kind: "straight", length: 5000 }, { kind: "straight", length: -3000 }], rig());
    expect(a.state).toBe("not-proven");
    expect(a.path.halt).toMatchObject({ reason: "hitch-limit-unresolved", segment: 1 });
    expect(a.path.halt!.detail).toContain("not declared");
    expect(a.path.validTo).toBe(5000);
    expect(ids(a)).not.toContain("vehicle-double-reverse");
    expect(checks(a)).toBe("ok");
    // A reversing arc too (deg < 0).
    expect(go([{ kind: "arc", radius: 20000, side: "left", deg: -10 }], rig()).path.halt).toMatchObject({ reason: "hitch-limit-unresolved", segment: 0 });
  });
  it("declared, straight back from 1° at the second hitch: the angle grows as tan(ψ/2)·exp(|s|/L₂), the first stays straight", () => {
    const a = go([{ kind: "straight", length: -10000 }], rig({ reverse: true, startHitchDeg: 1 })), s = a.path.segments[0]!;
    const want = 2 * Math.atan(Math.tan(0.5 * Math.PI / 180) * Math.exp(10000 / L2)) * 180 / Math.PI;
    expect(a.state).toBe("clear");
    expect(ids(a)).toContain("vehicle-double-reverse");
    expect(s.hitch!.maxAbsDeg).toBeLessThan(1e-12);
    expect(Math.abs(s.hitch2!.toDeg - want)).toBeLessThan(1e-6);
    expect(s.hitch2!.toDeg).toBeGreaterThan(4);
    expect(checks(a)).toBe("ok");
  });
  it("declared, backing far enough jackknifes the second hitch: hitch-limit-exceeded, named", () => {
    const a = go([{ kind: "straight", length: 2000 }, { kind: "straight", length: -60000 }], rig({ reverse: true, startHitchDeg: 1 }));
    expect(a.path.halt).toMatchObject({ reason: "hitch-limit-exceeded", segment: 1, hitch: 2 });
    expect(a.path.validTo).toBe(2000);
    expect(checks(a)).toBe("ok");
  });
  it("declared, held at the unstable steady angles round a reversing arc: the angles stay put but their enclosure blows up, pose-drift named", () => {
    const R = 15000, R1 = Math.sqrt(R * R + e1 * e1 - L1 * L1), deg = (r: number) => r * 180 / Math.PI;
    const v = rig({ reverse: true, startHitchDeg: deg(steadyHitch({ length: L2, offset: e2 }, 1 / R1)!) }, deg(steadyHitch({ length: L1, offset: e1 }, 1 / R)!));
    const short = go([{ kind: "arc", radius: R, side: "left", deg: -200 }], v);
    expect(short.state).toBe("clear");
    const far = go([{ kind: "arc", radius: R, side: "left", deg: -600 }, { kind: "straight", length: -1000 }], v);
    expect(far.path.halt).toMatchObject({ reason: "pose-drift", segment: 0, hitch: 2 });
    expect(far.path.halt!.detail).toContain("reversing");
    expect(far.state).toBe("not-proven");
    expect(checks(far)).toBe("ok");
  });
});
