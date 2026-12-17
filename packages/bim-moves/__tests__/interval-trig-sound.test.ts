/** @jest-environment node */
// Interval cos and sin may not miss a peak at any finite argument, in the solver (interval.ts, chain-margin.ts)
// and in every independent checker's own copy (chain-, path-, obstacle- and fold-witness). The peaks are placed
// with π to 50 digits in BigInt, so the brackets below hold the real peak, not Math.PI's.
import { cosI, mayReach, sinI, TRIG_DOMAIN, type I } from "../src/geometry/interval";
import { trigRange } from "../src/geometry/chain-margin";
import { checkerTrig as chainTrig } from "../src/geometry/chain-witness";
import { checkerTrig as pathTrig } from "../src/geometry/path-witness";
import { checkerTrig as obstacleTrig } from "../src/geometry/obstacle-witness";
import { checkerTrig as foldTrig } from "../src/geometry/fold-witness";

type Trig = { readonly cos: (t: I) => I; readonly sin: (t: I) => I };
const COPIES: [string, Trig][] = [["interval.ts", { cos: cosI, sin: sinI }], ["chain-witness.ts", chainTrig], ["path-witness.ts", pathTrig], ["obstacle-witness.ts", obstacleTrig]];

// π·10^50, truncated (so below π), and one unit of the last place above it.
const PI50 = 314159265358979323846264338327950288419716939937510n, SCALE = 10n ** 50n;
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
const step = (x: number, d: 1 | -1) => { f64[0] = x; u64[0] = u64[0]! + BigInt(x > 0 ? d : -d); return f64[0]!; };
/** A positive double as an exact fraction m / 2^s. */
function exact(x: number): [bigint, bigint] {
  let s = 0n, v = x;
  while (!Number.isInteger(v)) { v *= 2; s++; }
  return [BigInt(v), 2n ** s];
}
/** The doubles just below and just above (n/2)·π (n odd or even, n ≥ 1): an interval that holds that peak strictly. */
function around(n: bigint): I {
  const lo = n * PI50, hi = n * (PI50 + 1n), den = 2n * SCALE; // (n/2)π lies in (lo/den, hi/den)
  let a = Number(lo * 10n ** 20n / den) / 1e20, b = a;
  for (;;) { const [m, d] = exact(a); if (m * den < lo * d) break; a = step(a, -1); }
  for (;;) { const [m, d] = exact(b); if (m * den > hi * d) break; b = step(b, 1); }
  return [a, b];
}

describe("interval trig: no missed peak at any finite argument", () => {
  it("Pro's counterexample: sin over [6283185402.998162, 6283185402.998163] reaches 1 (π/2 + 2π·1000000015 is inside)", () => {
    const t: I = [6283185402.998162, 6283185402.998163];
    const peak = around(4n * 1000000015n + 1n);
    expect(peak[0]).toBeGreaterThanOrEqual(t[0]);
    expect(peak[1]).toBeLessThanOrEqual(t[1]);
    for (const [, f] of COPIES) expect(f.sin(t)[1]).toBe(1);
  });

  for (const k of [1n, 1000n, 1000003n, 1000000015n, 123456789012n, 2n ** 37n]) {
    it(`every copy: peaks near 2π·${k} (sin's max and min, cos's max and min) are reached`, () => {
      const sinMax = around(4n * k + 1n), sinMin = around(4n * k + 3n), cosMax = around(4n * k), cosMin = around(4n * k + 2n);
      for (const [name, f] of COPIES) {
        expect([name, f.sin(sinMax)[1]]).toEqual([name, 1]);
        expect([name, f.sin(sinMin)[0]]).toEqual([name, -1]);
        expect([name, f.cos(cosMax)[1]]).toEqual([name, 1]);
        expect([name, f.cos(cosMin)[0]]).toEqual([name, -1]);
        // Negative arguments too: sin(−x) = −sin x, cos(−x) = cos x.
        expect([name, f.sin([-sinMax[1], -sinMax[0]])[0]]).toEqual([name, -1]);
        expect([name, f.cos([-cosMax[1], -cosMax[0]])[1]]).toEqual([name, 1]);
      }
    });
  }

  it("each result holds the libm value at both ends, near and far", () => {
    for (const x of [0.3, 1.5707963267948966, 3, 1e6 + 0.25, 6283185402.998162, 2 ** 39 + 0.5])
      for (const [name, f] of COPIES) {
        const c = f.cos([x, x]), s = f.sin([x, x]);
        expect([name, c[0] <= Math.cos(x) && Math.cos(x) <= c[1], s[0] <= Math.sin(x) && Math.sin(x) <= s[1]]).toEqual([name, true, true]);
      }
  });

  it("past the domain, and for non-finite input, every copy says [−1, 1]; the obstacle checker no longer hangs past 2^53·π", () => {
    for (const [name, f] of COPIES) {
      for (const t of [[1e17, 1e17], [2 ** 41, 2 ** 41], [NaN, 1], [0, Infinity], [-Infinity, 0], [Infinity, Infinity]] as I[]) {
        expect([name, t, f.cos(t)]).toEqual([name, t, [-1, 1]]);
        expect([name, t, f.sin(t)]).toEqual([name, t, [-1, 1]]);
      }
    }
    expect(TRIG_DOMAIN).toBe(2 ** 40);
  });

  it("small intervals clear of a peak stay tight (the proved test says no)", () => {
    expect(sinI([0.1, 0.2])[1]).toBeLessThan(0.2);
    expect(cosI([1, 2])[0]).toBeGreaterThan(-0.5);
    expect(mayReach([0.1, 0.2], [Math.PI / 2, Math.PI / 2])).toBe(false);
    const far = around(4n * 1000000015n + 1n);
    expect(mayReach([far[1] + 1e-3, far[1] + 2e-3], [Math.PI / 2, Math.PI / 2 + 2 ** -52])).toBe(false);
    expect(mayReach(far, [Math.PI / 2, Math.PI / 2 + 2 ** -52])).toBe(true);
  });

  it("chain-margin's trigRange reaches ±ρ at a far peak (A cos φ + B sin φ with A = 0, B = 1 is sin φ)", () => {
    const t = around(4n * 1000000015n + 1n);
    expect(trigRange([0, 0], [1, 1], t)[1]).toBeGreaterThanOrEqual(1);
    expect(trigRange([1, 1], [0, 0], around(4n * 1000000015n + 2n))[0]).toBeLessThanOrEqual(-1);
  });

  it("fold-witness's monotone cos and sin: exact on [0, π/2], sound just past π/2, [−1, 1] outside their range", () => {
    const { cos, sin } = foldTrig;
    const q = around(1n); // holds π/2
    expect(sin(q)[1]).toBe(1);
    expect(cos([0, 0.5])[1]).toBe(1);
    // Past π/2 sin falls: the low end must hold sin(1.6), not only sin(1.59).
    expect(sin([1.59, 1.6])[0]).toBeLessThanOrEqual(Math.sin(1.6));
    expect(sin([1.59, 1.6])[1]).toBe(1);
    // Below 0 cos rises: the low end holds cos(−0.5).
    expect(cos([-0.5, 0.1])[0]).toBeLessThanOrEqual(Math.cos(-0.5));
    for (const t of [[-2, 0], [0, 4], [6283185402.998162, 6283185402.998163], [NaN, 1]] as I[]) {
      expect(cos(t)).toEqual([-1, 1]);
      expect(sin(t)).toEqual([-1, 1]);
    }
  });
});
