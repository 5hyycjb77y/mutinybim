/** @jest-environment node */
import { expI, followerRun, steadyHitch } from "../src/geometry/follower";
import { followerFences } from "../src/geometry/path-witness";

// The follower ODE (a trailer's hitch angle) against its closed forms. Synthetic rig: L_t = 8 m.
const Lt = 8000;
const has = (x: readonly [number, number], v: number) => x[0] <= v && v <= x[1];
/** Straight tow (κ = 0, e = 0): tan(ψ/2) = tan(ψ₀/2)·exp(−s/L_t). */
const straightCF = (psi0: number, s: number) => 2 * Math.atan(Math.tan(psi0 / 2) * Math.exp(-s / Lt));
/** Constant κ, e = 0: with u = tan(ψ/2), ds = 2du/(κu² − 2u/L_t + κ); roots u± = (1/L_t ± q)/κ, q = √(1/L_t² − κ²),
 * so (u − u₊)/(u − u₋) = (u₀ − u₊)/(u₀ − u₋)·exp(q·s) (ROLL.md: the tangent half-angle closed form). */
function arcCF(k: number, psi0: number, s: number) {
  const q = Math.sqrt(1 / Lt ** 2 - k * k), up = (1 / Lt + q) / k, um = (1 / Lt - q) / k;
  const u0 = Math.tan(psi0 / 2), r = ((u0 - up) / (u0 - um)) * Math.exp(q * s);
  return 2 * Math.atan((up - r * um) / (1 - r));
}
const cases: [number, number, number][] = [[1 / 12000, 20000, 0], [1 / 12000, 30000, 0.2], [-1 / 15000, -6000, 0.05], [1 / 9000, 15000, 0], [1 / 20000, -9000, -0.1]];

describe("follower enclosure (solver: mean-value Taylor with an exp Jacobian)", () => {
  it("a straight tow decays as tan(ψ/2)·exp(−s/L_t), forward and reversing", () => {
    for (const [s, psi0] of [[10000, 0.4], [-3000, 0.4], [25000, -1.1], [-8000, 0.02]] as const) {
      const r = followerRun({ length: Lt, offset: 0 }, s, 0, 0, [psi0, psi0])!;
      expect(has(r.end, straightCF(psi0, s))).toBe(true);
      expect(r.end[1] - r.end[0]).toBeLessThan(1e-5);
      for (const f of [0.13, 0.5, 0.77]) expect(has(r.at(f), straightCF(psi0, f * s))).toBe(true);
    }
  });
  it("on a constant-κ arc ψ follows the closed form everywhere, and its a priori boxes hold it", () => {
    for (const [k, s, psi0] of cases) {
      const r = followerRun({ length: Lt, offset: 0 }, s, k, k, [psi0, psi0])!;
      expect(has(r.end, arcCF(k, psi0, s))).toBe(true);
      for (let j = 0; j < 50; j++) { const f = (j + 0.37) / 50; expect(has(r.at(f), arcCF(k, psi0, f * s))).toBe(true); expect(has(r.over(f - 0.004, f + 0.004), arcCF(k, psi0, f * s))).toBe(true); }
      expect(r.end[1] - r.end[0]).toBeLessThan(5e-5);
    }
  });
  it("towing forward on an arc tends to the steady-state angle asin(κ·L_t); with a hitch offset, sin ψ − eκ cos ψ = κ·L_t", () => {
    const k = 1 / 12000, r = followerRun({ length: Lt, offset: 0 }, 300000, k, k, [0, 0])!;
    expect(has(r.end, Math.asin(k * Lt)) || Math.abs(r.end[0] - Math.asin(k * Lt)) < 1e-9).toBe(true);
    expect(steadyHitch({ length: Lt, offset: 0 }, k)).toBeCloseTo(Math.asin(k * Lt), 15);
    const e = 1200, ro = followerRun({ length: Lt, offset: e }, 400000, k, k, [0, 0])!, star = steadyHitch({ length: Lt, offset: e }, k)!;
    expect(Math.abs(Math.sin(star) - e * k * Math.cos(star) - k * Lt)).toBeLessThan(1e-14);
    expect(Math.abs((ro.end[0] + ro.end[1]) / 2 - star)).toBeLessThan(1e-9);
    expect(steadyHitch({ length: Lt, offset: 0 }, 1 / 7000)).toBeNull(); // κ·L_t > 1: never settles
  });
  it("a wide start set contracts towing forward (no wrapping) and grows reversing (the jackknife)", () => {
    const fwd = followerRun({ length: Lt, offset: 0 }, 20000, 0, 0, [0.1, 0.3])!;
    expect(has(fwd.end, straightCF(0.1, 20000)) && has(fwd.end, straightCF(0.3, 20000))).toBe(true);
    expect(fwd.end[1] - fwd.end[0]).toBeLessThan((straightCF(0.3, 20000) - straightCF(0.1, 20000)) * 1.05); // the true spread, plus 5% (naive interval steps would not shrink it at all)
    const rev = followerRun({ length: Lt, offset: 0 }, -4000, 0, 0, [0.1, 0.11])!;
    expect(has(rev.end, straightCF(0.1, -4000)) && has(rev.end, straightCF(0.11, -4000))).toBe(true);
    expect(rev.end[1] - rev.end[0]).toBeGreaterThan(0.01);
  });
  it("exp is enclosed", () => { for (const x of [-3, 0, 1e-9, 2.5]) expect(has(expI([x, x]), Math.exp(x))).toBe(true); });
});

describe("follower fences (checker: comparison principle, its own arithmetic and grid)", () => {
  it("hold the same closed forms, and overlap the solver's enclosure", () => {
    for (const [k, s, psi0] of cases) {
      const w = followerFences(Lt, 0, [s, s], [k, k], [k, k], [psi0, psi0])!, r = followerRun({ length: Lt, offset: 0 }, s, k, k, [psi0, psi0])!;
      expect(has(w.end, arcCF(k, psi0, s))).toBe(true);
      for (let j = 0; j < 40; j++) { const f = (j + 0.61) / 40, a = w.at(f), b = r.at(f); expect(has(a, arcCF(k, psi0, f * s))).toBe(true); expect(a[0] <= b[1] && b[0] <= a[1]).toBe(true); }
      expect(w.end[1] - w.end[0]).toBeLessThan(1e-4);
    }
    const w = followerFences(Lt, 0, [-3000, -3000], [0, 0], [0, 0], [0.4, 0.4])!;
    expect(has(w.end, straightCF(0.4, -3000))).toBe(true);
  });
  it("on a clothoid leader with an offset hitch, solver and checker agree to 1e-4 rad", () => {
    const r = followerRun({ length: Lt, offset: 500 }, 12000, 0, 1 / 10000, [0, 0])!, w = followerFences(Lt, 500, [12000, 12000], [0, 0], [1 / 10000, 1 / 10000], [0, 0])!;
    expect(Math.abs(r.end[0] - w.end[0])).toBeLessThan(1e-4);
    expect(r.end[0] <= w.end[1] && w.end[0] <= r.end[1]).toBe(true);
  });
});
