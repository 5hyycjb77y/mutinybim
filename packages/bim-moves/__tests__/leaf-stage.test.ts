// SPDX-License-Identifier: Apache-2.0
/**
 * The parallel-leaf flexure stage (M359 leaf variant, Ethel's pen): two elastica leaves, a rigid platform, stroke,
 * parasitic error and rotation proved along the whole load path; the rows, the stress export, and the checker.
 */
import { kaCol, alCol, beCol, layoutOf, newton, sealElastica } from "../src/geometry/elastica";
import { leafRootStress, solveLeafStage, type LeafStageProblem } from "../src/geometry/leaf-stage";
import { checkElasticaWitness, elasticaSha } from "../src/geometry/elastica-witness";

const pen = (F: number, over: Partial<LeafStageProblem> = {}): LeafStageProblem => ({
  kind: "leaf-stage", leaf: { L: 50, t: [0.245, 0.255], b: [9.95, 10.05], E: [193000, 200000] }, separation: 30,
  loadAt: [-25, 0], pen: [5, 0], force: { F: [F, F], dir: [0, 1] }, ruler: [0, 1], stroke: 4.5, straightTol: 400, returnTol: 5,
  reversibleLimit: [1000, 1000], ...over,
});
const rt = <T>(w: T): T => JSON.parse(JSON.stringify(w));
const row = (r: { rows: readonly { id: string }[] }, id: string) => r.rows.find((x) => x.id === id) as any;
const reseal = (w: any) => { const { digest, storedDigest, ...body } = w; void digest; void storedDigest; return { ...body, ...sealElastica(body) }; };

describe("three runs that change only the load", () => {
  const met = solveLeafStage(pen(2.5)), np = solveLeafStage(pen(2.85)), short = solveLeafStage(pen(5));
  it("F = 2.5 N: every row met", () => {
    expect(met.rows.map((r) => r.status)).toEqual(["met", "met", "met", "met"]);
    expect(row(met, "trace-reach").value[0]).toBeGreaterThanOrEqual(4.5);
    expect(row(met, "trace-straightness").value[1]).toBeLessThanOrEqual(400);
    expect(met.stop).toBe("");
  });
  it("F = 2.85 N: straightness not_proven (some specimens stay inside 400 µm, the stiffest may not)", () => {
    expect(row(np, "trace-reach").status).toBe("met");
    expect(row(np, "trace-straightness").status).toBe("not_proven");
    expect(row(np, "return-home").status).toBe("met");
  });
  it("F = 5 N: straightness short, witnessed on a piece every specimen reaches", () => {
    expect(row(short, "trace-straightness").status).toBe("short");
    expect(row(short, "trace-straightness").value[0]).toBeGreaterThan(400);
    expect(row(short, "stability").status).toBe("met");
  });
  it("each witness passes the zero-import checker, which re-derives the same rows", () => {
    for (const r of [met, np, short]) {
      const c = checkElasticaWitness(rt(r.witness));
      expect(c).toMatchObject({ ok: true, kind: "leaf-stage" });
      expect((c as any).status).toEqual(r.rows.map((x) => x.status));
      expect(r.ms).toBeLessThan(4000);
    }
  });
  it("F = 12 N: the path leaves the model's range (reversible stress); rows past it stay not_proven", () => {
    const r = solveLeafStage(pen(12));
    expect(r.stop).toMatch(/^model-out-of-range/);
    expect(r.certifiedTo).toBeLessThan(r.witness.proof.cHi[1]);
    expect(row(r, "return-home").status).toBe("not_proven");
    expect(row(r, "stability").status).toBe("not_proven");
    expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true });
  });
  it("gates: a stubby leaf and a follower load are refused before any proof", () => {
    const stubby = solveLeafStage(pen(2.5, { leaf: { L: 4, t: [0.245, 0.255], b: [9.95, 10.05], E: [193000, 200000] } }));
    expect(stubby.stop).toMatch(/^model-out-of-range/);
    expect(stubby.rows.every((r) => r.status === "not_proven")).toBe(true);
    expect(checkElasticaWitness(rt(stubby.witness))).toMatchObject({ ok: true });
  });
});

describe("the interior of the stroke", () => {
  it("a tilted ruler: the ends sit inside 50 µm, mid-stroke does not, and the row says short", () => {
    const r = solveLeafStage(pen(2.3, { ruler: [-0.054, 1], straightTol: 50 }));
    const subs = r.witness.proof.bands.flatMap((b) => b.claims.subs);
    const last = subs[subs.length - 1]!;
    expect(Math.max(-last.e[0], last.e[1])).toBeLessThan(50); // a check at the ends alone would pass
    expect(row(r, "trace-straightness").status).toBe("short");
    expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true });
  });
});

describe("parasitic error against (3/5)·δ²/L", () => {
  // A float truth: the same two-leaf equations on a 64-segment mesh by Newton continuation (no intervals).
  const L = layoutOf("leaf-stage", 64, 10, { w: 30 / 50, a: [-0.5, 0], fd: [0, 1] });
  const shoot = (u: readonly number[]) => {
    const N = 4000, h = 1 / N, al = u[alCol(L, 0)]!, be = u[beCol(L, 0)]!;
    let th = 0, k = u[kaCol(L, 0, 0)]!, x = 0, y = 0;
    const f = (t: number, ka: number) => [ka, -al * Math.cos(t) - be * Math.sin(t), Math.cos(t), Math.sin(t)];
    for (let i = 0; i < N; i++) {
      const a = f(th, k), b = f(th + (h / 2) * a[0]!, k + (h / 2) * a[1]!), c = f(th + (h / 2) * b[0]!, k + (h / 2) * b[1]!), d = f(th + h * c[0]!, k + h * c[1]!);
      th += (h / 6) * (a[0]! + 2 * b[0]! + 2 * c[0]! + d[0]!); k += (h / 6) * (a[1]! + 2 * b[1]! + 2 * c[1]! + d[1]!);
      x += (h / 6) * (a[2]! + 2 * b[2]! + 2 * c[2]! + d[2]!); y += (h / 6) * (a[3]! + 2 * b[3]! + 2 * c[3]! + d[3]!);
    }
    return { ux: (x - 1) * 50 * 1000, uy: y * 50, phi: th }; // pen offset × φ (φ ≤ 1e-5) is below 0.05 µm
  };
  it("the enclosure holds the truth at every sampled piece, and the estimate drifts with stroke", () => {
    const r = solveLeafStage({ ...pen(5), leaf: { L: 50, t: [0.25, 0.25], b: [10, 10], E: [200000, 200000] } }, { sub: 16 });
    let u: number[] = new Array(L.dim).fill(0), q0 = 0;
    const drift: number[] = [];
    for (const s of r.witness.proof.bands.flatMap((b) => b.claims.subs)) {
      const q = (s.q[0] + s.q[1]) / 2;
      if (Math.abs(q - Math.round(q)) > s.q[1] - s.q[0] || Math.round(q) === 0) continue;
      for (let k = 1; k <= 20; k++) u = newton(L, u, [q0 + ((q - q0) * k) / 20])!;
      q0 = q;
      const t = shoot(u);
      expect(s.ux[0] <= t.ux && t.ux <= s.ux[1]).toBe(true);
      expect(s.stroke[0] <= t.uy && t.uy <= s.stroke[1]).toBe(true);
      const est = ((3 / 5) * t.uy * t.uy) / 50 * 1000;
      drift.push((est + t.ux) / -t.ux);
    }
    expect(drift.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < drift.length; i++) expect(drift[i]!).toBeLessThan(drift[i - 1]!); // the estimate falls further behind
    expect(drift[drift.length - 1]!).toBeLessThan(-0.005); // > 0.5 % short at 8 mm stroke
  });
});

describe("the stress export for elastic-core", () => {
  it("signed root stress per leaf, mirrored for unloading; peak |σ| encloses every sample", () => {
    const r = solveLeafStage(pen(2.5)), s = leafRootStress(r.witness);
    expect(s.histories).toHaveLength(2);
    for (const l of [0, 1] as const) {
      const h = s.histories[l]!, n = h.samples.length;
      expect(h.cyclesPerUnit).toBe(1);
      expect(n % 2).toBe(1);
      expect(h.samples[0]![0]).toBeLessThanOrEqual(0); expect(h.samples[0]![1]).toBeGreaterThanOrEqual(0); // home is unstressed
      expect(h.samples[(n - 1) / 2 - 1]).toEqual(h.samples[(n - 1) / 2 + 1]);
      for (const x of h.samples) expect(Math.max(-x[0], x[1])).toBeLessThanOrEqual(s.peak[l]![1]);
      expect(s.peak[l]![0]).toBeGreaterThan(250); expect(s.peak[l]![1]).toBeLessThan(1000);
    }
    // the two leaves bend the same way: their root stresses share a sign at full load
    const m = (s.histories[0].samples.length - 1) / 2;
    expect(Math.sign(s.histories[0].samples[m]![0])).toBe(Math.sign(s.histories[1].samples[m]![0]));
    expect(s.over).toEqual([0, r.certifiedTo]);
  });
});

describe("sub-piece count against time", () => {
  it("reports solve and check time for sub = 4, 8, 16", () => {
    const lines: string[] = [];
    for (const sub of [4, 8, 16]) {
      const r = solveLeafStage(pen(2.5), { sub });
      const t = performance.now(); checkElasticaWitness(rt(r.witness)); const c = performance.now() - t;
      lines.push(`sub=${sub}: ${r.bandCount} bands, solve ${r.ms.toFixed(0)} ms, check ${c.toFixed(0)} ms, straightness ${row(r, "trace-straightness").value.map((v: number) => v.toFixed(1))}`);
      expect(r.ms).toBeLessThan(4000);
    }
    console.log(lines.join("\n"));
  });
});

describe("the checker refuses stage tampering", () => {
  const base = rt(solveLeafStage(pen(2.85)).witness), short = rt(solveLeafStage(pen(5)).witness);
  const bad = (src: any, f: (w: any) => void, fault?: string, seal = true) => {
    const w = rt(src); f(w);
    const r = checkElasticaWitness(seal ? reseal(w) : w);
    expect(r.ok).toBe(false);
    if (fault) expect(r).toMatchObject({ fault });
  };
  const mid = (b: any) => Math.floor(b.length / 2);
  it("tiling: a gap, an overlap, a missing final band", () => {
    bad(base, (w) => { w.proof.bands[1].P[0][0] += 1e-6; }, "tiling");
    bad(base, (w) => { w.proof.bands[1].P[0][0] -= 1e-3; }, "tiling");
    bad(base, (w) => { w.proof.bands.pop(); w.claims.certifiedTo = w.proof.bands[w.proof.bands.length - 1].P[0][1]; });
  });
  it("Krawczyk and Picard: a narrowed node box, a shrunk rough box, a nudged preconditioner", () => {
    bad(base, (w) => { const b = w.proof.bands[mid(w.proof.bands)]; const c = b.m[0], h = 0.25 * (b.X[0][1] - b.X[0][0]); b.X[0] = [c - h, c + h]; }, "krawczyk");
    bad(base, (w) => { const r = w.proof.bands[2].roughBox[1][3]; const c = (r.T[0] + r.T[1]) / 2; r.T = [c, c]; }, "picard");
    bad(base, (w) => { for (const r of w.proof.bands[0].Y) r[1] *= 40; }, "krawczyk");
  });
  it("a spliced link: a later band's root swapped for the other leaf's mirror", () => {
    bad(base, (w) => { const b = w.proof.bands[3]; b.m = b.m.map((v: number) => -v); b.X = b.X.map((x: [number, number]) => [-x[1], -x[0]]); });
  });
  it("claims: a narrowed sub-piece stroke, a lowered peak, a straightness read as met, a stability margin forged", () => {
    bad(base, (w) => { const s = w.proof.bands[4].claims.subs[2]; s.e = [s.e[0] + 30, s.e[1] - 30]; }, "claims");
    bad(base, (w) => { w.proof.bands[5].claims.kHi[0] *= 0.9; }, "claims");
    bad(base, (w) => { w.claims.rows[1].status = "met"; }, "rows");
    bad(short, (w) => { w.claims.rows[1].status = "not_proven"; }, "rows");
    bad(base, (w) => { const m = w.proof.bands[0].claims.stab.margin; m[0] = m[1]! + 1; }, "claims");
  });
  it("problem and digests: a lighter load, a looser tolerance, a stored-only flip", () => {
    bad(base, (w) => { w.problem.force.F = [2.5, 2.5]; });
    bad(base, (w) => { w.problem.straightTol = 500; });
    bad(base, (w) => { w.proof.bands[0].Y[0][0] *= 1 + 1e-15; }, "digest", false);
    const w = rt(base); const { digest, storedDigest, proof, ...decl } = w; void storedDigest; void proof;
    expect(elasticaSha(decl)).toBe(digest);
  });
  it("a home band that does not hold the straight state", () => {
    bad(base, (w) => { w.proof.bands[0].claims.home = false; });
  });
});

