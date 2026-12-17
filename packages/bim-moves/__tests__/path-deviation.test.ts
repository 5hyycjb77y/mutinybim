/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, type ChainProof } from "../src/geometry/chain";
import { pathDeviation, type PathDeviation } from "../src/geometry/path-deviation";
import { checkDeviationRows } from "../src/geometry/path-deviation-witness";
import { peaucellier, peaucellierPose, peaucellierSingularDeg, wattLinkage, wattPose, type WattDims } from "../src/geometry/straight-line-templates";

// Synthetic fixtures (mm, degrees). The ruler is the line x = 0 for both linkages.
const ruler = { at: [0, 0] as const, dir: [0, 1] as const };
const WATT: WattDims = { a: 100, c: 100 };
const TILTED: WattDims = { a: 100, c: 100, tiltDeg: 0.62 };
const PEAU = { r: 62.5, L: 150, s: 50 }; // (L² − s²)/(2r) = 160 exactly; folds flat at 2·acos(0.8) = 73.74°
const pen = (link: string, stroke: [number, number], tolerance: number, point: readonly [number, number] = [0, 0]): PathDeviation =>
  ({ id: "pen", tracer: { link, point }, ruler, stroke: { from: stroke[0], to: stroke[1] }, tolerance });
/** Signed deviation of a float point from the ruler (left of x = 0 is positive). */
const dev = (p: readonly [number, number]) => -p[0];
/** The exact largest |deviation| over [a, b], from the closed form at `n` + 1 driver values. */
function exactMax(f: (t: number) => number, a: number, b: number, n = 200000) {
  let m = 0, at = a;
  for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n, v = Math.abs(f(t)); if (v > m) { m = v; at = t; } }
  return { m, at };
}
const wattDev = (d: WattDims) => (t: number) => dev(wattPose(d, t)!.M);
const run = (from: number, to: number) => ({ from, to });

describe("Watt's linkage (M328) against the ruler", () => {
  it("encloses the closed form at every sampled driver value, and the exact largest deviation over ±20°", () => {
    const t = wattLinkage(WATT, -20);
    for (const maxStep of [4, 1, 0.25]) {
      const proof = certifyChain(t.chain, { from: -20, to: 20, start: t.start, maxStep });
      expect(proof.state).toBe("certified");
      const row = pathDeviation(t.chain, proof, pen("coupler", [-20, 20], 0.2));
      for (const p of row.pieces) for (let f = 0; f <= 1; f += 1 / 32) {
        const v = wattDev(WATT)(p.from + f * (p.to - p.from));
        expect(p.dev[0] <= v && v <= p.dev[1]).toBe(true);
      }
      const ex = exactMax(wattDev(WATT), -20, 20);
      console.log(JSON.stringify({ watt: { maxStep, segments: proof.segments.length, maxAbs: row.maxAbs, exact: ex.m, status: row.status } }));
      expect(row.maxAbs[0]).toBeLessThanOrEqual(ex.m);
      expect(row.maxAbs[1]).toBeGreaterThanOrEqual(ex.m);
      // 0.141 mm exact: within 0.2 once the segments are a degree wide; 4° segments straddle it.
      expect(row.status).toBe(maxStep === 4 ? "not_proven" : "met");
    }
  });

  it("tilted 0.62°, ±25°, tolerance 0.24: five sampled dots pass, the enclosure between them is short (a witnessed driver interval)", () => {
    const t = wattLinkage(TILTED, -25), f = wattDev(TILTED);
    const dots = [-25, -12.5, 0, 12.5, 25].map((x) => Math.abs(f(x)));
    expect(Math.max(...dots)).toBeLessThan(0.24);
    const ex = exactMax(f, -25, 25);
    expect(ex.m).toBeGreaterThan(0.24);
    const fine = certifyChain(t.chain, { from: -25, to: 25, start: t.start, maxStep: 0.25 });
    const row = pathDeviation(t.chain, fine, pen("coupler", [-25, 25], 0.24));
    console.log(JSON.stringify({ tilted: { dots: Math.max(...dots), exact: ex, maxAbs: row.maxAbs, at: row.at, status: row.status } }));
    expect(row.status).toBe("short");
    expect(row.maxAbs[0]).toBeGreaterThan(0.24);
    expect(row.maxAbs[0]).toBeLessThanOrEqual(ex.m);
    expect(row.maxAbs[1]).toBeGreaterThanOrEqual(ex.m);
    // The witness: every driver value in `at` draws more than 0.24 off the ruler, by the closed form too.
    for (let s = row.at![0]; s <= row.at![1]; s += (row.at![1] - row.at![0]) / 16) expect(Math.abs(f(s))).toBeGreaterThan(0.24);
    expect(row.at![0] <= ex.at + 2 && ex.at - 2 <= row.at![1] || row.at![0] <= -ex.at + 2 && -ex.at - 2 <= row.at![1]).toBe(true);
    // The same tolerance on the solver's own (coarser) segments: the enclosure straddles it, not proven.
    const coarse = certifyChain(t.chain, { from: -25, to: 25, start: t.start });
    expect(pathDeviation(t.chain, coarse, pen("coupler", [-25, 25], 0.24)).status).toBe("not_proven");
    expect(pathDeviation(t.chain, fine, pen("coupler", [-25, 25], 0.3)).status).toBe("met");
  });

  it("an off-origin tracer (the coupler's top pin) is enclosed through its turn, mean-value form", () => {
    const t = wattLinkage(WATT, -20), proof = certifyChain(t.chain, { from: -20, to: 20, start: t.start, maxStep: 1 });
    const row = pathDeviation(t.chain, proof, pen("coupler", [-20, 20], 1, [0, 50]));
    for (const p of row.pieces) for (let f = 0; f <= 1; f += 1 / 16) {
      const v = dev(wattPose(WATT, p.from + f * (p.to - p.from))!.B1);
      expect(p.dev[0] <= v && v <= p.dev[1]).toBe(true);
    }
    expect(row.status).toBe("short"); // the pin swings on its rocker's arc, 100·(1 − cos 20°) = 6 mm off the ruler at the ends
    expect(row.maxAbs[0]).toBeLessThanOrEqual(100 * (1 - Math.cos((20 * Math.PI) / 180)));
    expect(row.maxAbs[1]).toBeGreaterThanOrEqual(100 * (1 - Math.cos((20 * Math.PI) / 180)));
  });
});

describe("Peaucellier–Lipkin (M332) against the ruler", () => {
  it("draws exactly straight: every piece holds 0, and the widest shrinks about fourfold as the segments halve", () => {
    const t = peaucellier(PEAU, -60);
    const widest: number[] = [];
    for (const maxStep of [1, 0.5, 0.25]) {
      const proof = certifyChain(t.chain, { from: -60, to: 60, start: t.start, maxStep });
      expect(proof.state).toBe("certified");
      const row = pathDeviation(t.chain, proof, pen("sideAP", [-60, 60], 0.05));
      expect(row.pieces.every((p) => p.dev[0] <= 0 && 0 <= p.dev[1])).toBe(true);
      widest.push(Math.max(...row.pieces.map((p) => p.dev[1] - p.dev[0])));
      expect(row.status).toBe("met");
    }
    console.log(JSON.stringify({ peaucellierWidest: widest }));
    expect(widest[1]!).toBeLessThan(widest[0]! / 3);
    expect(widest[2]!).toBeLessThan(widest[1]! / 3);
    // and the closed form agrees: P stays on x = 0 to float rounding.
    for (let s = -60; s <= 60; s += 7.5) expect(Math.abs(peaucellierPose(PEAU, s)!.P[0])).toBeLessThan(1e-12);
  });

  it("driven toward its singular pose the reader stops short of 73.74°: not proven, the verified part named", () => {
    const t = peaucellier(PEAU, 0), sing = peaucellierSingularDeg(PEAU)!;
    const proof = certifyChain(t.chain, { from: 0, to: 80, start: t.start });
    expect(proof.state).toBe("not-proven");
    if (proof.state !== "not-proven") return;
    console.log(JSON.stringify({ singular: sing, certifiedTo: proof.certifiedTo, reason: proof.reason }));
    expect(proof.reason).toBe("bind-or-unresolved");
    expect(proof.certifiedTo).toBeLessThan(sing);
    expect(proof.certifiedTo).toBeGreaterThan(sing - 0.1);
    const row = pathDeviation(t.chain, proof, pen("sideAP", [0, 80], 5));
    expect(row.status).toBe("not_proven"); // a loose tolerance can't make an uncertified stroke met
    expect(row.verified).toEqual([0, proof.certifiedTo]);
    const v = checkDeviationRows(t.chain, run(0, 80), proof.segments, [pen("sideAP", [0, 80], 5)], [row]);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.to).toBe(proof.certifiedTo);
    // Only the certified prefix is a stroke that can be met.
    const prefix = pathDeviation(t.chain, proof, pen("sideAP", [0, 70], 5));
    expect(prefix.status).toBe("met");
  });
});

describe("the second reader re-derives a deviation row", () => {
  const t = wattLinkage(TILTED, -25);
  const proof: ChainProof = certifyChain(t.chain, { from: -25, to: 25, start: t.start, maxStep: 0.25 });
  const decl = (tol: number) => pen("coupler", [-25, 25], tol);
  const check = (rows: unknown[], tol = 0.24) => checkDeviationRows(t.chain, run(-25, 25), proof.segments, [decl(tol)], rows as never);

  it("accepts the solver's rows (short, met, not proven), its own enclosure inside theirs", () => {
    for (const tol of [0.24, 0.3, 0.258]) {
      const row = pathDeviation(t.chain, proof, decl(tol)), v = check([row], tol);
      expect(v.ok).toBe(true);
      if (!v.ok) return;
      expect(v.rows[0]!.status).toBe(row.status);
      expect(row.maxAbs[0]).toBeLessThanOrEqual(v.rows[0]!.maxAbs[0]);
      expect(row.maxAbs[1]).toBeGreaterThanOrEqual(v.rows[0]!.maxAbs[1]);
    }
  });

  it("refuses a false met, a false short, a changed tolerance, a missing row, a narrowed piece", () => {
    const short = pathDeviation(t.chain, proof, decl(0.24));
    const met = pathDeviation(t.chain, proof, decl(0.3));
    expect(check([{ ...short, status: "met" }])).toMatchObject({ ok: false, reason: "deviation-status" });
    expect(check([{ ...short, status: "met", maxAbs: [0.2, 0.23] }])).toMatchObject({ ok: false, reason: "deviation-enclosure" });
    expect(check([{ ...met, status: "short", at: met.pieces[0]!.from < met.pieces[0]!.to ? [met.pieces[0]!.from, met.pieces[0]!.to] : null }], 0.3)).toMatchObject({ ok: false, reason: "deviation-status" });
    expect(check([{ ...short, at: [short.pieces[100]!.from, short.pieces[100]!.to] }])).toMatchObject({ ok: false, reason: "deviation-status" });
    expect(check([{ ...short, tolerance: 0.3 }])).toMatchObject({ ok: false, reason: "deviation-spec" });
    expect(check([pathDeviation(t.chain, proof, decl(0.3))])).toMatchObject({ ok: false, reason: "deviation-spec" });
    expect(check([])).toMatchObject({ ok: false, reason: "deviation-missing" });
    expect(check([{ ...short, id: "other" }])).toMatchObject({ ok: false, reason: "deviation-missing" });
    const pieces = short.pieces.map((p, i) => (i === 30 ? { ...p, dev: [p.dev[0] + 0.001, p.dev[1]] } : p));
    expect(check([{ ...short, pieces }])).toMatchObject({ ok: false, reason: "deviation-enclosure", segment: 30 });
    expect(check([{ ...short, verified: [-25, 20] }])).toMatchObject({ ok: false, reason: "deviation-range" });
    // An honest under-claim stands: not proven where the checker could say short.
    expect(check([{ ...short, status: "not_proven" }])).toMatchObject({ ok: true });
    // Segments that don't reach the stroke's end can't carry a met.
    const cut = proof.segments.slice(0, 120);
    const part = pathDeviation(t.chain, { segments: cut }, decl(0.3));
    expect(part.status).toBe("not_proven");
    expect(checkDeviationRows(t.chain, run(-25, 25), cut, [decl(0.3)], [{ ...part, status: "met" }])).toMatchObject({ ok: false, reason: "deviation-status" });
    // A tampered chain fails the chain checker first.
    const longer = { ...t.chain, joints: t.chain.joints.map((j) => (j.id === "top" && j.kind === "R" ? { ...j, at: { a: [101, 1.08] as const, b: j.at.b } } : j)) };
    expect(checkDeviationRows(longer, run(-25, 25), proof.segments, [decl(0.24)], [short]).ok).toBe(false);
  });
});

describe("as a chain move's requirement row", () => {
  const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
  it("met, short and not proven rows on a Clear run; not proven on a halted one", () => {
    const t = wattLinkage(TILTED, -25);
    const a = checkChainMove(model, { kind: "chain", chain: t.chain, frame: { originMm: [0, 0, 0], plane: "xy" }, links: {}, from: -25, to: 25, start: t.start,
      steps: { maxStep: 0.25 }, deviation: [{ ...pen("coupler", [-25, 25], 0.3), id: "loose" }, { ...pen("coupler", [-25, 25], 0.24), id: "tight" }, { ...pen("coupler", [-25, 25], 0.258), id: "edge" }] }, []);
    expect(a.state).toBe("clear");
    const st = (id: string) => a.proof.requirements.find((r) => r.id === `deviation-${id}`)?.status;
    expect([st("loose"), st("tight"), st("edge")]).toEqual(["met", "short", "not_proven"]);
    const p = peaucellier(PEAU, 0);
    const b = checkChainMove(model, { kind: "chain", chain: p.chain, frame: { originMm: [0, 0, 0], plane: "xy" }, links: {}, from: 0, to: 80, start: p.start,
      deviation: [pen("sideAP", [0, 80], 5)] }, []);
    expect(b.state).toBe("not-proven");
    expect(b.proof.requirements.find((r) => r.id === "deviation-pen")?.status).toBe("not_proven");
    // A stroke past the run's end is never met on a Clear run.
    const c = checkChainMove(model, { kind: "chain", chain: p.chain, frame: { originMm: [0, 0, 0], plane: "xy" }, links: {}, from: 0, to: 30, start: p.start,
      deviation: [pen("sideAP", [0, 40], 5)] }, []);
    expect(c.state).toBe("clear");
    expect(c.proof.requirements.find((r) => r.id === "deviation-pen")?.status).toBe("not_proven");
  });
});
