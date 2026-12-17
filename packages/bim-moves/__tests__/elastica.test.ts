// SPDX-License-Identifier: Apache-2.0
/**
 * The validated planar elastica (geometry/elastica.ts) and its zero-import checker (elastica-witness.ts).
 * Benchmarks against Euler's elliptic-integral elastica, the sign of compression, Astra's peak lower bound,
 * the three red-team cases (pitchfork, branch jump, Beck's follower load), the model's range, and tampers.
 */
import {
  cantileverBandClaims, cantileverClaims, certifyBand, layoutOf, linked, newton, sealElastica, solveCantilever, storeBand,
  ELASTICA_ASSUMES, ELASTICA_SCHEMA, type CantileverProblem, type CantileverWitness,
} from "../src/geometry/elastica";
import { checkElasticaWitness, elasticaSha } from "../src/geometry/elastica-witness";

type B = [number, number];
const beam = { L: 100, t: [1, 1] as B, b: [10, 10] as B, E: [200000, 200000] as B };
const ratio = (alpha: B, beta: B, seed?: number): CantileverProblem => ({
  kind: "cantilever", beam, load: { kind: "ratio", alpha, beta }, ends: { base: "clamped", tip: "free" }, ...(seed === undefined ? {} : { seed: { kappa0: seed } }),
});
const rt = <T>(w: T): T => JSON.parse(JSON.stringify(w));
const has = (iv: readonly number[], x: number) => iv[0]! <= x && x <= iv[1]!;
const deg = (r: number) => (r * 180) / Math.PI;
const reseal = (w: any) => { const { digest, storedDigest, ...body } = w; void digest; void storedDigest; return { ...body, ...sealElastica(body) }; };

/** RK4 oracle (float, 4000 steps) by bisection on κ0 for the transverse load: probe B's reference. */
function rk4(alpha: number, beta: number, k0: number) {
  const N = 4000, h = 1 / N;
  let th = 0, k = k0, x = 0, y = 0;
  const f = (t: number, ka: number) => [ka, -alpha * Math.cos(t) - beta * Math.sin(t), Math.cos(t), Math.sin(t)];
  for (let i = 0; i < N; i++) {
    const a = f(th, k), b = f(th + (h / 2) * a[0]!, k + (h / 2) * a[1]!), c = f(th + (h / 2) * b[0]!, k + (h / 2) * b[1]!), d = f(th + h * c[0]!, k + h * c[1]!);
    th += (h / 6) * (a[0]! + 2 * b[0]! + 2 * c[0]! + d[0]!); k += (h / 6) * (a[1]! + 2 * b[1]! + 2 * c[1]! + d[1]!);
    x += (h / 6) * (a[2]! + 2 * b[2]! + 2 * c[2]! + d[2]!); y += (h / 6) * (a[3]! + 2 * b[3]! + 2 * c[3]! + d[3]!);
  }
  return { th, k, x, y };
}
function rk4Root(alpha: number) {
  let lo = 0, hi = 2 * Math.sqrt(alpha) + 5;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (rk4(alpha, 0, m).k > 0) hi = m; else lo = m; }
  return rk4(alpha, 0, (lo + hi) / 2);
}
/** Complete elliptic integrals K(k), E(k) (modulus k) by the arithmetic–geometric mean. */
function ellipticKE(k: number) {
  let a = 1, b = Math.sqrt(1 - k * k), c = k, sum = (c * c) / 2, pow = 0.5;
  for (let i = 0; i < 30 && Math.abs(c) > 1e-17; i++) {
    const an = (a + b) / 2;
    c = (a - b) / 2; b = Math.sqrt(a * b); a = an; pow *= 2; sum += pow * c * c;
  }
  const K = Math.PI / (2 * a);
  return { K, E: K * (1 - sum) };
}

describe("Euler's elastica against its elliptic-integral closed form", () => {
  // Timoshenko & Gere, Theory of Elastic Stability (2nd ed., 1961), §2.7: a cantilever under an axial dead load P
  // past buckling has L·√(P/EI) = K(k), k = sin(θ1/2) (θ1 the tip angle), tip sway δ = 2k·L/K(k) and tip
  // x = L·(2E(k)/K(k) − 1). Reproduced from the formula: in our variables β = K(k)², κ(0) = 2k·√β.
  for (const tipDeg of [30, 90, 150]) {
    it(`θ1 = ${tipDeg}°: the certified enclosure holds the closed form`, () => {
      const k = Math.sin(((tipDeg / 2) * Math.PI) / 180), { K, E } = ellipticKE(k), beta = K * K;
      const r = solveCantilever(ratio([0, 0], [beta, beta], 2 * k * K));
      expect(r.status).toBe("certified");
      expect(has(r.tipAngle, (tipDeg * Math.PI) / 180)).toBe(true);
      expect(has(r.tipY, (2 * k) / K)).toBe(true);
      expect(has(r.tipX, (2 * E) / K - 1)).toBe(true);
      expect(r.tipAngle[1] - r.tipAngle[0]).toBeLessThan(1e-8);
      expect(r.rows[0]!.status).toBe("met"); // the buckled branch is a strict minimum
      expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true });
    });
  }
});

describe("probe B's transverse loads, ported", () => {
  for (const a of [4, 10, 20]) {
    it(`α = ${a}: point and ±5% bands certify, hold the RK4 oracle and pass the checker`, () => {
      const pt = solveCantilever(ratio([a, a], [0, 0]));
      const ref = rk4Root(a);
      expect(has(pt.tipAngle, ref.th) && has(pt.tipX, ref.x) && has(pt.tipY, ref.y)).toBe(true);
      expect(pt.tipAngle[1] - pt.tipAngle[0]).toBeLessThan(1e-6);
      const band = solveCantilever(ratio([0.95 * a, 1.05 * a], [0, 0]));
      const lo = rk4Root(0.95 * a), hi = rk4Root(1.05 * a);
      expect(has(band.tipAngle, lo.th) && has(band.tipAngle, hi.th)).toBe(true);
      expect((band.tipAngle[1] - band.tipAngle[0]) / (hi.th - lo.th)).toBeLessThan(2.5); // probe B: 1.86×, 2.42×, 4.24×
      for (const w of [pt.witness, band.witness]) expect(checkElasticaWitness(rt(w))).toMatchObject({ ok: true });
      expect(band.ms).toBeLessThan(4000);
    });
  }
  it("Astra's peak lower bound: α ∈ [19, 21] exceeds a normalized limit of 6, with the winning node and band kept", () => {
    const r = solveCantilever(ratio([19, 21], [0, 0]));
    expect(r.peak.lower).toBeGreaterThan(6);
    expect(r.peak.upper).toBeGreaterThan(r.peak.lower);
    expect(r.peak.node).toBe(0); // the root carries the largest moment
    expect(r.peak.band).toBe(0);
    // the bound is the checked node's own minimum |κ|
    const X = r.witness.proof.bands[0]!.X[0]!;
    expect(Math.max(0, X[0], -X[1])).toBe(r.peak.lower);
  });
});

describe("the sign of compression (Astra §2): β > 0 compresses, buckling at +π²/4", () => {
  it("β = −3 is tension: one small, stable tip angle", () => {
    const r = solveCantilever(ratio([0.1, 0.1], [-3, -3]));
    expect(has(r.tipAngle, (1.25439 * Math.PI) / 180) || Math.abs(deg(r.tipAngle[0]) - 1.25439) < 1e-5).toBe(true);
    expect(r.rows[0]!.status).toBe("met");
  });
  it("straight under β just below π²/4 is stable; just above, the same straight root is stationary but unstable", () => {
    const below = solveCantilever(ratio([0, 0], [2.4, 2.4])), above = solveCantilever(ratio([0, 0], [2.55, 2.55]));
    expect(below.status).toBe("certified"); expect(above.status).toBe("certified");
    expect(has(below.tipAngle, 0) && has(above.tipAngle, 0)).toBe(true);
    expect(below.rows[0]!.status).toBe("met");
    expect(above.rows[0]!.status).toBe("short");
  });
  it("β = +3, α = 0.1: Astra's three roots, each certified from its seed; the middle one is unstable", () => {
    const want: [number, number, string][] = [[-1.85, -65.470694, "met"], [-0.35, -14.122315, "short"], [2.15, 73.473159, "met"]];
    const boxes = want.map(([seed, tip, st]) => {
      const r = solveCantilever(ratio([0.1, 0.1], [3, 3], seed));
      expect(r.status).toBe("certified");
      expect(Math.abs(deg((r.tipAngle[0] + r.tipAngle[1]) / 2) - tip)).toBeLessThan(1e-5);
      expect(r.rows[0]!.status).toBe(st);
      expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true });
      return r.tipAngle;
    });
    // A certificate for one never certifies another: the three boxes are disjoint.
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(boxes[i]![1] < boxes[j]![0] || boxes[j]![1] < boxes[i]![0]).toBe(true);
  });
});

describe("red team 1: the pitchfork (a straight ruler holding up a truck)", () => {
  it("θ ≡ 0 past π²/4 is a certified stationary root, and its stability row is short, never met", () => {
    const r = solveCantilever(ratio([0, 0], [3, 3]));
    expect(r.status).toBe("certified");
    expect(has(r.tipAngle, 0) && has(r.tipY, 0)).toBe(true);
    expect(r.rows[0]).toMatchObject({ id: "stability", status: "short" });
    expect(r.rows[0]!.value[1]).toBeLessThan(0); // v′(1) = cos √3 < 0
    expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true, status: ["short"] });
  });
  it("imperfection band [−ε, ε]: three separate branches, never one box", () => {
    const eps = 0.05, L = layoutOf("cantilever", 16, 10), P: [number, number][] = [[-eps, eps], [3, 3]];
    const straight = solveCantilever(ratio([-eps, eps], [3, 3]));
    const up = solveCantilever(ratio([-eps, eps], [3, 3], 2.15)), down = solveCantilever(ratio([-eps, eps], [3, 3], -2.15));
    expect(straight.rows[0]!.status).toBe("short");
    expect(up.rows[0]!.status).toBe("met");
    expect(down.rows[0]!.status).toBe("met");
    expect(up.tipAngle[0]).toBeGreaterThan(straight.tipAngle[1]);
    expect(down.tipAngle[1]).toBeLessThan(straight.tipAngle[0]);
    // The solver cannot be made to wrap both buckled branches in one box: Krawczyk never contracts on it.
    const bu = up.witness.proof.bands[0]!, bd = down.witness.proof.bands[0]!;
    const wrap = bu.X.map((x, i) => [Math.min(x[0], bd.X[i]![0]), Math.max(x[1], bd.X[i]![1])] as [number, number]);
    const g = newton(L, bu.m, [0, 3]);
    expect(g).not.toBeNull();
    expect(certifyBand(L, P, g!, wrap)).toBeNull();
    // A forged band that wraps them is refused by the checker.
    const forged: any = rt(up.witness);
    forged.proof.bands[0].X = wrap;
    expect(checkElasticaWitness(reseal(forged)).ok).toBe(false);
  });
});

describe("red team 2: the branch jump", () => {
  const L = layoutOf("cantilever", 16, 10);
  const band = (lo: number, hi: number, seed: number) => {
    const g = solveCantilever(ratio([(lo + hi) / 2, (lo + hi) / 2], [3, 3], seed)).witness.proof.bands[0]!.m;
    return certifyBand(L, [[lo, hi], [3, 3]], g)!;
  };
  const splice = (a: ReturnType<typeof band>, b: ReturnType<typeof band>) => {
    const bands = [a, b].map((x) => ({ ...storeBand(x), claims: cantileverBandClaims(L, x) }));
    const alpha: [number, number] = [0.1, 0.14], beta: [number, number] = [3, 3];
    const body = {
      schema: ELASTICA_SCHEMA, kind: "cantilever" as const, problem: ratio(alpha, beta), assumes: ELASTICA_ASSUMES,
      proof: { M: 16, order: 10, root: [alpha, beta], tree: { axis: 0, at: 0.12, lo: { leaf: 0 }, hi: { leaf: 1 } }, bands },
      claims: cantileverClaims(true, "", { alpha, beta }, bands.map((x) => x.claims)),
    };
    return rt({ ...body, ...sealElastica(body) }) as CantileverWitness;
  };
  it("two valid certificates on different branches, spliced at α = 0.12, are refused at the link", () => {
    const a = band(0.1, 0.12, -1.85), b = band(0.12, 0.14, 2.15), c = band(0.12, 0.14, -1.85);
    expect(a && b && c).toBeTruthy();
    expect(linked(L, a, b)).toBe(false); // the solver's own continuation refuses this step
    expect(linked(L, a, c)).toBe(true);
    expect(checkElasticaWitness(splice(a, b))).toMatchObject({ ok: false, fault: "link" });
    expect(checkElasticaWitness(splice(a, c))).toMatchObject({ ok: true, bands: 2 });
  });
});

describe("red team 3: Beck's follower load", () => {
  it("a follower load is refused, not certified (a static elastica cannot see flutter)", () => {
    const p: CantileverProblem = { kind: "cantilever", beam, load: { kind: "ratio", alpha: [0, 0], beta: [25, 25], follower: true }, ends: { base: "clamped", tip: "free" } };
    const r = solveCantilever(p);
    expect(r.status).toBe("not_proven");
    expect(r.reason).toMatch(/^follower-load-not-modelled/);
    expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true, status: ["not_proven"] });
    const forged: any = rt(solveCantilever({ ...p, load: { ...p.load, follower: false } }).witness);
    forged.problem.load.follower = true;
    expect(checkElasticaWitness(reseal(forged))).toMatchObject({ ok: false, fault: "gate" });
  });
});

describe("the model's range", () => {
  it("slenderness, load ratio and extensibility gates answer not_proven: model-out-of-range", () => {
    const stubby = solveCantilever({ ...ratio([1, 1], [0, 0]), beam: { ...beam, t: [6, 6] } });
    const heavy = solveCantilever(ratio([150, 150], [0, 0]));
    const stretchy = solveCantilever({ ...ratio([0, 0], [-90, -90]), beam: { ...beam, t: [4, 4] } });
    for (const r of [stubby, heavy, stretchy]) {
      expect(r.status).toBe("not_proven");
      expect(r.reason).toMatch(/^model-out-of-range/);
      expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true });
    }
  });
  it("physical loads fold E·I into the ratios: a 0.5 mm steel strip, 80 mm long, 3 N sideways", () => {
    const p: CantileverProblem = { kind: "cantilever", beam: { L: 80, t: [0.49, 0.51], b: [10, 10], E: [193000, 200000] }, load: { kind: "force", Fy: [3, 3], P: [0, 0] }, ends: { base: "clamped", tip: "free" } };
    const r = solveCantilever(p);
    const a = (12 * 3 * 80 * 80) / (200000 * 10 * 0.51 ** 3), b = (12 * 3 * 80 * 80) / (193000 * 10 * 0.49 ** 3);
    expect(r.alpha[0]).toBeLessThanOrEqual(a); expect(r.alpha[1]).toBeGreaterThanOrEqual(b);
    expect(r.status).toBe("certified");
    expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true });
  });
  it("a two-dimensional load box is tiled by sub-bands, every touching pair linked", () => {
    const r = solveCantilever(ratio([2, 6], [-1, 2]));
    expect(r.status).toBe("certified");
    expect(r.bandCount).toBeGreaterThan(1);
    expect(checkElasticaWitness(rt(r.witness))).toMatchObject({ ok: true, bands: r.bandCount });
  });
});

describe("speed (plain node)", () => {
  it("time against M and against the sub-band count", () => {
    const rows: string[] = [];
    for (const M of [8, 16, 32, 64]) {
      const r = solveCantilever(ratio([9.5, 10.5], [0, 0]), { M });
      const t = performance.now(); checkElasticaWitness(rt(r.witness)); const c = performance.now() - t;
      rows.push(`M=${M}: solve ${r.ms.toFixed(0)} ms, check ${c.toFixed(0)} ms, bands ${r.bandCount}, tip width ${(r.tipAngle[1] - r.tipAngle[0]).toExponential(2)}`);
      expect(r.ms).toBeLessThan(4000);
    }
    for (const box of [[[3, 5], [0, 1]], [[2, 6], [-1, 2]], [[1, 9], [-2, 2]]] as B[][]) {
      const r = solveCantilever(ratio(box[0]!, box[1]!));
      const t = performance.now(); checkElasticaWitness(rt(r.witness)); const c = performance.now() - t;
      rows.push(`box ${JSON.stringify(box)}: ${r.bandCount} sub-bands, solve ${r.ms.toFixed(0)} ms, check ${c.toFixed(0)} ms`);
      expect(r.ms).toBeLessThan(4000);
    }
    console.log(rows.join("\n"));
  });
});

describe("the checker refuses tampering", () => {
  const base = rt(solveCantilever(ratio([9.5, 10.5], [0, 0])).witness);
  const pitch = rt(solveCantilever(ratio([0, 0], [3, 3])).witness);
  const twoD = rt(solveCantilever(ratio([2, 6], [-1, 2])).witness);
  const bad = (w: any, fault?: string, seal = true) => { const r = checkElasticaWitness(seal ? reseal(w) : w); expect(r.ok).toBe(false); if (fault) expect(r).toMatchObject({ fault }); };
  const t = (src: any, f: (w: any) => void) => { const w = rt(src); f(w); return w; };
  it("probe B's four: a narrowed tip angle, a narrowed node box, a shrunk rough box, a gap in the tiling", () => {
    bad(t(base, (w) => { w.claims.tipAngle = [w.claims.tipAngle[0] + 0.01, w.claims.tipAngle[1] - 0.01]; }), "claims");
    bad(t(base, (w) => { const b = w.proof.bands[0]; const h = 0.25 * (b.X[0][1] - b.X[0][0]); b.X[0] = [b.m[0] - h, b.m[0] + h]; }), "krawczyk");
    bad(t(base, (w) => { w.proof.bands[0].roughBox[0][0].T = [0, 1e-12]; }), "picard");
    bad(t(base, (w) => { w.proof.bands[0].P[0] = [w.proof.bands[0].P[0][0], w.proof.bands[0].P[0][1] - 0.01]; }), "tiling");
  });
  it("digests: the declared view and the bytes as written", () => {
    bad(t(base, (w) => { w.problem.load.alpha = [9, 10.5]; }), "digest", false);
    bad(t(base, (w) => { w.proof.bands[0].Y[0][0] *= 1 + 1e-15; }), "digest", false);
    // a stored-only edit leaves the declared digest alone
    const w = t(base, (x) => { x.proof.bands[0].Y[3][5] *= 1 + 1e-12; });
    const { digest, storedDigest, proof, ...decl } = w; void storedDigest; void proof;
    expect(elasticaSha(decl)).toBe(digest);
  });
  it("a widened load the proof does not cover; a split that is not exact; a band used twice", () => {
    bad(t(base, (w) => { w.problem.load.alpha = [9, 10.5]; }));
    bad(t(twoD, (w) => { w.proof.tree.at += 1e-9; }), "tiling");
    bad(t(twoD, (w) => { w.proof.tree.hi = w.proof.tree.lo; }), "tiling");
  });
  it("a perturbed preconditioner, m outside X, a shrunk variational or midpoint rough box", () => {
    bad(t(base, (w) => { for (const r of w.proof.bands[0].Y) r[0] *= 50; }), "krawczyk");
    bad(t(base, (w) => { const b = w.proof.bands[0]; b.m[3] = b.X[3][1] + 1e-6; }), "band");
    bad(t(base, (w) => { const W = w.proof.bands[0].roughVar[0][2]; const c = (W[1][1][0] + W[1][1][1]) / 2; W[1][1] = [c - 1e-9, c + 1e-9]; }), "picard");
    bad(t(base, (w) => { const r = w.proof.bands[0].roughMid[0][5]; const c = (r.K[0] + r.K[1]) / 2; r.K = [c - 1e-6, c + 1e-6]; }), "picard");
  });
  it("forged summaries: a raised peak lower bound, a lowered upper bound, a wrong peak node, a tip outside", () => {
    bad(t(base, (w) => { w.proof.bands[0].claims.kLo.v *= 1.01; w.claims.peak.lower = w.proof.bands[0].claims.kLo.v; }), "claims");
    bad(t(base, (w) => { w.proof.bands[0].claims.kHi *= 0.98; w.claims.peak.upper = w.proof.bands[0].claims.kHi; }), "claims");
    bad(t(base, (w) => { w.proof.bands[0].claims.kLo.node = 9; }), "claims");
    bad(t(base, (w) => { w.proof.bands[0].claims.tipY = [0, 0.1]; }), "claims");
  });
  it("an unstable root relabelled stable, and a row's status flipped", () => {
    bad(t(pitch, (w) => { w.proof.bands[0].claims.stab.verdict = "stable"; w.claims.rows[0].status = "met"; }), "claims");
    bad(t(pitch, (w) => { w.claims.rows[0].status = "met"; }), "rows");
    bad(t(base, (w) => { w.claims.rows[0].status = "short"; }), "rows");
  });
  it("shape and arithmetic tampers: a mesh that is not a power of two, a NaN box, a foreign schema", () => {
    bad(t(base, (w) => { w.proof.M = 12; }), "schema");
    bad(t(base, (w) => { w.proof.bands[0].X[2] = [NaN, 1]; }), "band");
    bad(t(base, (w) => { w.schema = "mutiny.elastica/0"; }), "schema");
    bad(t(base, (w) => { w.claims.status = "not_proven"; }));
  });
});
