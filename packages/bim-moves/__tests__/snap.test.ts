/** @jest-environment node */
import { EFFECTIVE_LENGTH, loadControlKrawczyk, sealSnap, solveBuckling, solveConstantForce, solveSnap, type BucklingEnds, type BucklingProblem, type ConstantForceProblem, type SnapStrip } from "../src/geometry/snap";
import { checkSnapWitness } from "../src/geometry/snap-witness";

// Synthetic strips (spring-steel-like numbers, the test's own): L = 80 mm, b = 10 mm, t = 0.8 mm, E = 200 GPa.
const t = 0.8, r = t / Math.sqrt(12), L = 80;
/** A pin-ended strip with stress-free rise H·r and the pre-shortening that gives R² = H² + D². */
const strip = (H: number, D2 = 0, tTol = 0): SnapStrip => {
  const d = (D2 * Math.PI ** 2 * t * t) / (48 * L);
  return { L, b: [10, 10], t: [t * (1 - tTol), t * (1 + tTol)], E: [200000, 200000], rise: [H * r, H * r], preShorten: [d, d] };
};
const snap = (s: SnapStrip) => solveSnap({ kind: "snap", strip: s, ends: "pinned", load: { kind: "sine-pad" } });
const copy = (w: unknown): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, storedDigest: _s, ...body } = w; return { ...body, ...sealSnap(body) }; };
const fault = (w: any) => { const c = checkSnapWitness(reseal(w)); return c.ok ? "accepted" : c.fault; };

const buckle = (ends: BucklingEnds, o: Partial<BucklingProblem> = {}): BucklingProblem => ({
  kind: "buckling", ends, strip: { L: 100, b: [10, 10], t: [1, 1], E: [200000, 200000] }, load: { P: [5, 5] },
  elasticLimit: { band: [900, 900], source: "synthetic: declared reversible limit" }, factors: { nb: 2 }, ...o,
});

describe("proven buckling loads, benchmarked against π²EI/(kL)²", () => {
  // Timoshenko & Gere (1961) §2.1–2.3: k = 2 clamped–free, 1 pinned–pinned, 0.5 clamped–clamped.
  for (const ends of ["clamped-free", "pinned-pinned", "clamped-clamped"] as const) {
    it(`${ends}: the closed form lies in a 1e-11-wide enclosure, and the reader agrees`, () => {
      const w = solveBuckling(buckle(ends)), k = EFFECTIVE_LENGTH[ends];
      const bench = (Math.PI ** 2 * 200000 * (10 / 12)) / (k * 100) ** 2;
      expect(w.claims.status).toBe("certified");
      expect(w.claims.Pcr[0] <= bench && bench <= w.claims.Pcr[1]).toBe(true);
      expect((w.claims.Pcr[1] - w.claims.Pcr[0]) / bench).toBeLessThan(1e-11);
      expect(w.claims.k[0] <= k && k <= w.claims.k[1]).toBe(true);
      expect(checkSnapWitness(copy(w))).toMatchObject({ ok: true, rows: { buckling: "met" } });
    });
  }
  it("the row: met, short and not proven by nb·P against P_cr; nb is never defaulted", () => {
    const Pcr = solveBuckling(buckle("pinned-pinned")).claims.Pcr; // ≈ 164.5 N
    const at = (P: number, nb?: number) => solveBuckling(buckle("pinned-pinned", { load: { P: [P, P] }, factors: nb === undefined ? {} : { nb } })).claims.rows[0]!;
    expect(at(80, 2).status).toBe("met");
    expect(at(90, 2).status).toBe("short");
    expect(at(Pcr[0] / 2, 2).status).toBe("not_proven");
    const d = at(10);
    expect(d.status).toBe("not_proven");
    expect(d.why).toMatch("not declared");
  });
  it("past the elastic limit Euler is not vouched for: met becomes not proven, short stays short", () => {
    const low = { band: [100, 100] as const, source: "synthetic: a low reversible limit" }; // σ_cr = 16.4 MPa pinned; use a stubby strip
    const w = solveBuckling(buckle("clamped-clamped", { strip: { L: 25, b: [10, 10], t: [1.2, 1.2], E: [200000, 200000] }, elasticLimit: low, load: { P: [100, 100] } }));
    expect(w.claims.sigmaCr[0]).toBeGreaterThan(100);
    expect(w.claims.rows[0]!.status).toBe("not_proven");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("Beck's follower load is refused (quasi-static-no-flutter), never graded", () => {
    const w = solveBuckling(buckle("clamped-free", { load: { P: [1, 1], follower: true } }));
    expect(w.claims.status).toBe("refused");
    expect(w.claims.rows[0]!.status).toBe("not_proven");
    expect(w.claims.why).toMatch("flutter");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
});

describe("snap-through of a shallow arch: the fold bracket", () => {
  const arch = snap(strip(4.4));
  it("H = 4.4: bistable, cocked stable in a uniqueness box, the fold bracketed to 2e-10 of the closed form", () => {
    expect(arch.claims.status).toBe("certified");
    // Closed form on the symmetric set: the limit point at ξ = −√((H² − 4)/3).
    const H = 4.4, xf = -Math.sqrt((H * H - 4) / 3), lf = xf - H + (xf * (xf * xf - H * H)) / 4;
    const f = arch.claims.fold!;
    expect(f.lam[0] <= lf && lf <= f.lam[1]).toBe(true);
    expect((f.lam[1] - f.lam[0]) / lf).toBeLessThan(1e-9);
    expect(f.xi[0] <= xf && xf <= f.xi[1]).toBe(true);
    expect(arch.claims.rows.map((x) => x.status)).toEqual(["met", "met"]);
    const ck = -(H + Math.sqrt(H * H - 16)) / 2;
    expect(arch.claims.cocked![0] <= ck && ck <= arch.claims.cocked![1]).toBe(true);
    expect(checkSnapWitness(copy(arch))).toMatchObject({ ok: true, status: "certified", rows: { stability: "met", "snap-through": "met" } });
  });
  it("displacement control traces the unstable branch with its load-control stability row short", () => {
    const tr = arch.proof.trace;
    expect(tr.filter((x) => x.load === "short").length).toBeGreaterThan(10);
    expect(tr.filter((x) => x.load === "met").length).toBeGreaterThan(4);
    // The middle (ξ ≈ 0) is unstable under load and the reaction there is negative-stiffness.
    const mid = tr.find((x) => x.xi[0] <= 0 && 0 <= x.xi[1])!;
    expect(mid.load).toBe("short");
    expect(mid.h11[1]).toBeLessThan(0);
  });
  it("a deeper arch (H = 6) loses stability by the mode-2 bifurcation, still bracketed (S < −16 wall)", () => {
    const w = snap(strip(6)), xb = -Math.sqrt(36 - 16);
    expect(w.claims.status).toBe("certified");
    expect(w.claims.fold!.xi[0] <= xb && xb <= w.claims.fold!.xi[1]).toBe(true);
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("a pre-buckled straight strip (the ruler): the straight state is a certified root, proven unstable (pitchfork)", () => {
    const w = snap(strip(0, 12.25));
    expect(w.claims.status).toBe("certified");
    const roots = w.proof.rest!.cells.filter((c) => c.kind === "root");
    expect(roots.length).toBe(3);
    const straight = w.proof.trace.find((x) => x.xi[0] <= 0 && 0 <= x.xi[1])!;
    expect(straight.load).toBe("short");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("a shallower arch (H = 3) is not bistable: the stability row is short, with the census as proof", () => {
    const w = snap(strip(3));
    expect(w.claims.status).toBe("not-bistable");
    expect(w.claims.rows[0]!.status).toBe("short");
    expect(checkSnapWitness(copy(w))).toMatchObject({ ok: true, rows: { stability: "short" } });
  });
  it("thickness ±0.2 %: the same proof holds for every specimen; the bracket widens honestly", () => {
    const w = snap(strip(4.4, 0, 0.002));
    expect(w.claims.status).toBe("certified");
    expect(w.claims.fold!.lam[1] - w.claims.fold!.lam[0]).toBeGreaterThan(0.01);
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("a follower pad is refused", () => {
    const w = solveSnap({ kind: "snap", strip: strip(4.4), ends: "pinned", load: { kind: "sine-pad", follower: true } });
    expect(w.claims.status).toBe("refused");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
});

describe("constant force: displacement-parameterised, the force as the unknown", () => {
  const R2 = 12.25, EI = (200000 * 10 * t ** 3) / 12, Fu = (2 * Math.PI ** 3 * EI * r) / L ** 3, k = (Fu * (R2 / 4 - 1)) / r;
  const cf = (o: Partial<ConstantForceProblem> = {}): ConstantForceProblem => ({
    kind: "constant-force", strip: strip(0, R2), leaf: { k: { band: [k * 0.999, k * 1.001], source: "synthetic: fixed–guided leaf 12EI/L³ (Howell 2001)" }, preload: [5, 5] },
    stroke: [-0.15, 0.15], target: { force: 5, tol: 0.5 }, ...o,
  });
  it("certified: F within 5 ± 0.5 N over the stroke, held modes stable, load control not proven (zero stiffness)", () => {
    const w = solveConstantForce(cf());
    expect(w.claims.rows.map((x) => x.status)).toEqual(["met", "met", "not_proven"]);
    expect(w.claims.stiffness[0] < 0 && 0 < w.claims.stiffness[1]).toBe(true);
    expect(w.claims.rows[2]!.why).toMatch("zero stiffness");
    expect(checkSnapWitness(copy(w))).toMatchObject({ ok: true, rows: { "constant-force": "met", "load-control": "not_proven" } });
  });
  it("plain Krawczyk on the load cannot certify, and says not proven rather than bind", () => {
    const k1 = loadControlKrawczyk(cf(), 5);
    expect(k1.ok).toBe(false);
    expect(k1.why).toMatch("not a bind");
  });
  it("too long a stroke: the cubic term leaves the band, constant-force short", () => {
    expect(solveConstantForce(cf({ stroke: [-0.4, 0.4] })).claims.rows[0]!.status).toBe("short");
  });
  it("R² > 16: even with the shuttle held the strip buckles into mode 2 (held-stability short)", () => {
    const w = solveConstantForce(cf({ strip: strip(0, 20) }));
    expect(w.claims.rows[1]!.status).toBe("short");
  });
  it("no negative-stiffness element: load control is met (each force, one position)", () => {
    const w = solveConstantForce(cf({ strip: strip(0, 1), target: { force: 5, tol: 50 } }));
    expect(w.claims.rows[2]!.status).toBe("met");
  });
});

describe("the second reader rejects tampered witnesses", () => {
  const arch = snap(strip(4.4));
  const pp = solveBuckling(buckle("pinned-pinned")), cc = solveBuckling(buckle("clamped-clamped"));
  const cf = solveConstantForce({ kind: "constant-force", strip: strip(0, 12.25), leaf: { k: { band: [20.5, 20.7], source: "synthetic" }, preload: [5, 5] }, stroke: [-0.15, 0.15], target: { force: 5, tol: 0.5 } });
  it("1 a forged critical load", () => { const w = copy(pp); w.claims.Pcr = [w.claims.Pcr[0] * 1.1, w.claims.Pcr[1] * 1.1]; expect(fault(w)).toBe("claims"); });
  it("2 a bracket that holds no root", () => { const w = copy(pp); w.claims.mu = w.proof.bracket = [3.0, 3.01]; w.proof.cover = [0, 3.0]; expect(fault(w)).toBe("root"); });
  it("3 the second root passed off as the first (a forged cover)", () => {
    const w = copy(pp); const a = 2 * Math.PI * (1 - 1e-12), b = 2 * Math.PI * (1 + 1e-12);
    w.claims.mu = w.proof.bracket = [a, b]; w.proof.cover = [...w.proof.cover, a];
    expect(fault(w)).toBe("cover");
  });
  it("4 a defaulted nb", () => { const w = copy(cc); w.problem.factors = {}; expect(fault(w)).toBe("rows"); });
  it("5 a follower load graded", () => { const w = copy(cc); w.problem.load.follower = true; expect(fault(w)).toBe("claims"); });
  it("6 inelastic buckling graded met", () => { const w = copy(cc); w.problem.elasticLimit.band = [1, 1]; expect(fault(w)).toBe("rows"); });
  it("7 a forged fold bracket (narrowed past what was proven)", () => { const w = copy(arch); w.claims.fold.lam[1] = (w.claims.fold.lam[0] + w.claims.fold.lam[1]) / 2; expect(fault(w)).toBe("bracket"); });
  it("8 a branch splice across the snap (the teleporting arch)", () => {
    const w = copy(arch), far = w.proof.past.cells.find((c: any) => c.kind === "root" && c.X[0] > 0);
    const last = w.proof.up[w.proof.up.length - 1];
    w.proof.up.push({ lam: [last.lam[1], w.proof.past.lam[0]], X: far.X, y: far.y });
    expect(fault(w)).toBe("join");
  });
  it("9 a pre-snap certificate claimed past the fold", () => { const w = copy(arch); const last = w.proof.up[w.proof.up.length - 1]; last.lam[1] = w.proof.past.lam[0] * 1.01; expect(fault(w)).toBe("krawczyk"); });
  it("10 stability claimed met on the unstable branch", () => { const w = copy(arch); const c = w.proof.trace.find((x: any) => x.load === "short"); c.load = "met"; expect(fault(w)).toBe("trace"); });
  it("11 a wall moved into the stable region", () => { const w = copy(arch); w.proof.wall = [-3.5, -3.2]; expect(fault(w)).toBe("wall"); });
  it("12 a root hidden in the past census", () => { const w = copy(arch); const c = w.proof.past.cells.find((x: any) => x.kind === "root"); c.kind = "none"; expect(fault(w)).toBe("census"); });
  it("13 a gap in the rest census", () => { const w = copy(arch); w.proof.rest.cells.splice(3, 1); expect(fault(w)).toBe("census"); });
  it("14 the far chain broken off the fired detent", () => { const w = copy(arch); const c = w.proof.down[w.proof.down.length - 1]; c.X = [c.X[0] + 0.5, c.X[1] + 0.5]; expect(["join", "krawczyk"]).toContain(fault(w)); });
  it("15 a cocked detent claimed on an arch that is not bistable", () => {
    const w = copy(snap(strip(3))); w.claims.rows[0].status = "met"; expect(fault(w)).toBe("rows");
  });
  it("16 a forged parameter (R²)", () => { const w = copy(arch); w.claims.params.R2 = [w.claims.params.R2[0] + 1, w.claims.params.R2[1] + 1]; expect(fault(w)).toBe("claims"); });
  it("17 an edited problem without a reseal", () => { const w = copy(arch); w.problem.strip.L = 90; expect(checkSnapWitness(w)).toMatchObject({ ok: false, fault: "digest" }); });
  it("18 a forged constant-force cell", () => { const w = copy(cf); w.proof.cells[5].F = [5, 5]; expect(fault(w)).toBe("cells"); });
  it("19 load control claimed met at zero stiffness", () => { const w = copy(cf); w.claims.rows[2].status = "met"; expect(fault(w)).toBe("rows"); });
  it("20 a forged rest census root (stability of a fake cocked state)", () => { const w = copy(arch); const c = w.proof.rest.cells.find((x: any) => x.kind === "root"); c.X = [c.X[0] - 1, c.X[0] - 0.9]; expect(fault(w)).toBe("census"); });
});
