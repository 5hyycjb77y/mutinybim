/** @jest-environment node */
/**
 * A three-driver paving (geometry/pave3.ts): a bridge crane's bridge x, trolley y and hoist z over a workshop
 * with a mezzanine (a box) and a column (a cylinder). Closed form: against the mezzanine alone the clear region is
 * a box difference, the driver box less the closed Minkowski box [O.min − H.max, O.max − H.min]; clear cells lie
 * outside it, blocked cells inside it, and away from its faces every setting lands in a decided cell. The
 * independent checker (pave3-witness.ts) accepts the solver's pavings and rejects tampered ones.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { cellBox, pave3, type Pave3Fixture, type Pave3Request, type Pave3Witness } from "../src/geometry/pave3";
import { checkPave3Witness, type Pave3WitnessIn } from "../src/geometry/pave3-witness";

type Iv = readonly [number, number];
const HOOK = { min: [-0.3, -0.2, 0], max: [0.3, 0.2, 0.8] } as const;
const MEZZ = { id: "mezzanine", kind: "box", min: [14, 0, 0], max: [22, 5, 3.2] } as const;
const COLUMN = { id: "column", kind: "cylinder", center: [8, 8], radius: 0.25, z: [0, 9] } as const;
const shop = (maxLevel: number, obstacles: Pave3Fixture["obstacles"] = [MEZZ, COLUMN]): Pave3Fixture =>
  ({ drivers: { x: [0, 24], y: [0, 12], z: [0, 6] }, grid: [24, 12, 6], maxLevel, hook: HOOK, obstacles });
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
/** Re-seal after a tamper, so the deeper checks (not the digest) must catch it. */
function reseal(w: any): Pave3WitnessIn {
  w.inputsDigest = sha(w.inputs);
  const { digest: _d, ...body } = w;
  w.digest = sha(body);
  return w;
}
const check = (w: Pave3Witness | Pave3WitnessIn, receiving?: unknown) => checkPave3Witness(w as Pave3WitnessIn, receiving === undefined ? {} : { receiving });

// The closed Minkowski box of hook and mezzanine: settings whose hook meets the mezzanine (touching included).
const M: Iv[] = [0, 1, 2].map((d) => [MEZZ.min[d]! - HOOK.max[d]!, MEZZ.max[d]! - HOOK.min[d]!]);
const SLOP = 1e-9;

describe("pave3: the gantry box", () => {
  it("paves the driver box into clear, blocked and undecided cells, and the reader accepts it", () => {
    const a = pave3(shop(3));
    expect(a.verdict).toBe("blocked");
    const c = a.witness.count;
    expect(c.clear).toBeGreaterThan(0); expect(c.blocked).toBeGreaterThan(0); expect(c.undecided).toBeGreaterThan(0);
    const r = check(a.witness);
    expect(r).toMatchObject({ status: "ok", verdict: "blocked", count: c, row: null });
    if (r.status === "ok") expect(r.verified.clear + r.verified.blocked).toBeLessThan(1);
  });

  it("closed form: clear cells lie outside the Minkowski box, blocked cells inside it", () => {
    const f = shop(4, [MEZZ]), a = pave3(f);
    expect(check(a.witness).status).toBe("ok");
    for (const c of a.witness.cells) {
      const b = cellBox(f, c.key);
      if (c.verdict === "clear") expect(b.some((x, d) => x[1] <= M[d]![0] + SLOP || x[0] >= M[d]![1] - SLOP)).toBe(true);
      if (c.verdict === "blocked") expect(b.every((x, d) => x[0] >= M[d]![0] - SLOP && x[1] <= M[d]![1] + SLOP)).toBe(true);
    }
    // And the undecided band is thin: every setting more than a cell's diagonal from M's faces is decided.
    const cell = [24, 12, 6].map((s, d) => s / [24, 12, 6][d]! / 2 ** 4), diag = Math.hypot(...cell);
    let seed = 1202;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const byKey = new Map(a.witness.cells.map((c) => [c.key.join("/"), c]));
    const find = (p: number[]) => { for (let L = 0; L <= 4; L++) { const c = byKey.get([L, ...p.map((v) => Math.floor(v * 2 ** L))].join("/")); if (c) return c; } return undefined; };
    let decided = 0;
    for (let s = 0; s < 3000; s++) {
      const p = [24 * rnd(), 12 * rnd(), 6 * rnd()];
      const inM = p.every((v, d) => v >= M[d]![0] && v <= M[d]![1]);
      const face = Math.min(...p.map((v, d) => Math.min(Math.abs(v - M[d]![0]), Math.abs(v - M[d]![1]))));
      if (face <= diag) continue;
      expect(find(p)?.verdict).toBe(inM ? "blocked" : "clear");
      decided++;
    }
    expect(decided).toBeGreaterThan(2000);
  });

  it("the column: clear cells keep the hook's plan rectangle off the circle (sampled)", () => {
    const f = shop(3, [COLUMN]), a = pave3(f);
    expect(check(a.witness).status).toBe("ok");
    const gap = (x: number, y: number) => Math.hypot(Math.max(0, Math.abs(8 - x) - 0.3), Math.max(0, Math.abs(8 - y) - 0.2)) - 0.25;
    for (const c of a.witness.cells) {
      const b = cellBox(f, c.key);
      for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
        const g = gap(b[0][0] + fx * (b[0][1] - b[0][0]), b[1][0] + fy * (b[1][1] - b[1][0]));
        if (c.verdict === "clear") expect(g).toBeGreaterThan(0);
        if (c.verdict === "blocked") expect(g).toBeLessThan(0);
      }
    }
  });

  it("refining shrinks the undecided band and keeps every decided cell's verdict", () => {
    const f3 = shop(3), f4 = shop(4), a3 = pave3(f3), a4 = pave3(f4);
    const und = (w: Pave3Witness, L: number) => w.cells.filter((c) => c.verdict === "undecided").reduce((v) => v + 8 ** (4 - L), 0);
    expect(und(a4.witness, 4)).toBeLessThan(und(a3.witness, 3));
    // A cell decided at level 3 is decided the same at level 4 (the paving only splits undecided cells).
    const at4 = new Map(a4.witness.cells.map((c) => [c.key.join("/"), c.verdict]));
    for (const c of a3.witness.cells) if (c.verdict !== "undecided") expect(at4.get(c.key.join("/"))).toBe(c.verdict);
  });

  it("the envelope row: met, short (witnessed), not proven, and refining resolves the band", () => {
    const req = (x: Iv, y: Iv, z: Iv): Pave3Request => ({ x, y, z });
    const met = pave3(shop(3), req([2, 6], [1, 5], [0.5, 4]));
    expect(met.witness.row).toMatchObject({ status: "met" });
    expect(check(met.witness)).toMatchObject({ status: "ok", row: "met" });
    const short = pave3(shop(3), req([10, 18], [1, 4], [0.5, 2]));
    expect(short.witness.row).toMatchObject({ status: "short" });
    const blockedCell = short.witness.cells[short.witness.row!.witness.cells[0]!]!;
    expect(blockedCell.verdict).toBe("blocked");
    expect(check(short.witness)).toMatchObject({ status: "ok", row: "short" });
    // An edge 3 cm short of the Minkowski face x = 13.7: undecided at 125 mm cells, met at 62.5 mm.
    const edge = req([10, 13.67], [1, 4], [0.5, 2]);
    const coarse = pave3(shop(3), edge), fine = pave3(shop(4), edge);
    expect(coarse.witness.row).toMatchObject({ status: "not_proven" });
    expect(check(coarse.witness)).toMatchObject({ status: "ok", row: "not_proven" });
    expect(fine.witness.row).toMatchObject({ status: "met" });
    expect(check(fine.witness)).toMatchObject({ status: "ok", row: "met" });
    // Outside the paved box: not proven, never met.
    expect(pave3(shop(2), req([20, 25], [8, 11], [4, 5])).witness.row).toMatchObject({ status: "not_proven" });
  });

  it("digests hash inputs and stored numbers only: a JSON round trip re-seals to the same digest", () => {
    const a = pave3(shop(2), { x: [1, 3], y: [1, 3], z: [1, 3] });
    const w = clone(a.witness) as any;
    expect(reseal(w).digest).toBe(a.witness.digest);
    expect(a.witness.inputsDigest).toBe(sha(shop(2)));
  });

  it("refuses malformed inputs: Not proven with the problem, no cells", () => {
    const a = pave3({ ...shop(2), grid: [0, 1, 1] });
    expect(a).toMatchObject({ verdict: "not_proven" });
    expect(a.witness.cells).toHaveLength(0);
    expect(pave3({ ...shop(2), maxLevel: 13 }).problem).toMatch("maxLevel");
  });
});

describe("pave3 witness: tampers", () => {
  const base = pave3(shop(2), { x: [10, 18], y: [1, 4], z: [0.5, 2] }).witness;
  const nil = pave3(shop(2), { x: [2, 6], y: [1, 5], z: [0.5, 4] }).witness;
  const idx = (w: Pave3Witness, v: string, from = 0) => w.cells.findIndex((c, i) => i >= from && c.verdict === v);
  const t = (f: (w: any) => void, w: Pave3Witness = base) => { const x = clone(w); f(x); return check(reseal(x)); };

  it("accepts the untampered witnesses", () => {
    expect(check(base)).toMatchObject({ status: "ok", row: "short" });
    expect(check(nil)).toMatchObject({ status: "ok", row: "met" });
    expect(check(base, shop(2))).toMatchObject({ status: "ok" });
  });
  it("1. a forged verdict: undecided restated clear", () => {
    expect(t((w) => { const c = w.cells[idx(base, "undecided")]; c.verdict = "clear"; c.axes = [[0, 1, 0, 0], [1, 0, 0, 1]]; w.count.undecided--; w.count.clear++; })).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("2. a forged verdict: blocked restated clear", () => {
    expect(t((w) => { const c = w.cells[idx(base, "blocked")]; c.verdict = "clear"; delete c.contact; c.axes = [[0, 0, 0, 1], [1, 0, 0, 1]]; w.count.blocked--; w.count.clear++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("3. a forged verdict: clear restated blocked", () => {
    expect(t((w) => { const c = w.cells[idx(base, "clear")]; c.verdict = "blocked"; delete c.axes; c.contact = [0, 0, 0, 0.4]; w.count.clear--; w.count.blocked++; })).toMatchObject({ status: "rejected", reason: "contact" });
  });
  it("4. a dropped cell (coverage hole)", () => {
    expect(t((w) => { const [c] = w.cells.splice(idx(base, "clear"), 1); w.count[c.verdict]--; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "coverage" });
  });
  it("5. an overlapping cell: a child of a listed cell added", () => {
    expect(t((w) => { const c = clone(w.cells[idx(base, "clear")]); c.key = [c.key[0] + 1, 2 * c.key[1], 2 * c.key[2], 2 * c.key[3]]; w.cells.push(c); w.count.clear++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "overlap" });
  });
  it("6. a repeated key", () => {
    expect(t((w) => { w.cells.push(clone(w.cells[0])); w.count[w.cells[0].verdict]++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "overlap" });
  });
  it("7. a forged key: a clear cell's certificate moved onto a blocked cell's key", () => {
    const r = t((w) => { const b = w.cells[idx(base, "blocked")], c = w.cells.find((x: any) => x.verdict === "clear" && x.key[0] === b.key[0]); const k = c.key; c.key = b.key; b.key = k; w.request = null; w.row = null; });
    expect(r.status).toBe("rejected");
    expect(["separator", "contact"]).toContain((r as any).reason);
  });
  it("8. a key outside the grid, and one finer than maxLevel", () => {
    expect(t((w) => { w.cells[0].key = [0, 24, 0, 0]; })).toMatchObject({ status: "rejected", reason: "key" });
    expect(t((w) => { w.cells[0].key = [3, 0, 0, 0]; })).toMatchObject({ status: "rejected", reason: "key" });
  });
  it("9. a stale obstacle: the mezzanine moved since the check", () => {
    const now = { ...shop(2), obstacles: [{ ...MEZZ, min: [13, 0, 0] }, COLUMN] };
    expect(check(base, now)).toMatchObject({ status: "rejected", reason: "stale" });
    expect((check(base, now) as any).detail).toMatch("obstacles");
  });
  it("10. a forged axis on a clear cell", () => {
    const at = idx(base, "clear");
    expect(t((w) => { w.cells[at].axes[1] = [1, 0, 0, 1]; })).toMatchObject({ status: "rejected", reason: "separator" });
    expect(t((w) => { w.cells[at].axes[0] = [0, 0, 0, 0]; })).toMatchObject({ status: "rejected", reason: "separator" });
    expect(t((w) => { w.cells[at].axes = [w.cells[at].axes[0]]; })).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("11. a contact point off the hook block, and one not inside the obstacle", () => {
    const b = idx(base, "blocked");
    expect(t((w) => { w.cells[b].contact[3] = 0.9; })).toMatchObject({ status: "rejected", reason: "contact" });
    expect(t((w) => { w.cells[b].contact[0] = 1; })).toMatchObject({ status: "rejected", reason: "contact" });
  });
  it("12. an edit without re-sealing; inputs changed under the old inputsDigest; a NaN", () => {
    const x = clone(base) as any; x.cells[idx(base, "undecided")].verdict = "clear";
    expect(check(x)).toMatchObject({ status: "rejected", reason: "digest" });
    const y = clone(base) as any; y.inputs.hook.max[2] = 0.5; const { digest: _d, ...body } = y; y.digest = sha(body);
    expect(check(y)).toMatchObject({ status: "rejected", reason: "inputs-digest" });
    const z = clone(base) as any; z.cells[idx(base, "clear")].axes[0][1] = NaN;
    expect(check(z)).toMatchObject({ status: "rejected", reason: "digest" });
  });
  it("13. an undecided cell above the finest level (never refined)", () => {
    expect(t((w) => {
      const u = w.cells[idx(base, "undecided")], [L, i, j, k] = u.key, p = [L - 1, i >> 1, j >> 1, k >> 1];
      const kids = (c: any) => c.key[0] === L && c.key[1] >> 1 === p[1] && c.key[2] >> 1 === p[2] && c.key[3] >> 1 === p[3];
      w.cells = w.cells.filter((c: any) => !kids(c)); w.cells.push({ key: p, verdict: "undecided" });
      w.count = { clear: 0, blocked: 0, undecided: 0 }; for (const c of w.cells) w.count[c.verdict]++;
      w.request = null; w.row = null;
    })).toMatchObject({ status: "rejected", reason: "refine" });
  });
  it("14. a forged count, and a forged row (short restated met; not proven restated met)", () => {
    expect(t((w) => { w.count.undecided++; })).toMatchObject({ status: "rejected", reason: "count" });
    expect(t((w) => { w.row.status = "met"; w.row.witness = { cells: [], covering: 3, reason: "" }; })).toMatchObject({ status: "rejected", reason: "row" });
    const np = pave3(shop(2), { x: [10, 13.67], y: [1, 4], z: [0.5, 2] }).witness;
    expect(np.row?.status).toBe("not_proven");
    expect(t((w) => { w.row.status = "met"; }, np)).toMatchObject({ status: "rejected", reason: "row" });
  });
  it("15. an obstacle dropped from the inputs (re-sealed): the clear cells no longer match", () => {
    expect(t((w) => { w.inputs.obstacles = [w.inputs.obstacles[0]]; })).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("16. a stretched hook in the inputs (re-sealed): some clear cell no longer holds", () => {
    expect(t((w) => { w.inputs.hook.max[0] = 3; })).toMatchObject({ status: "rejected", reason: "separator" });
  });
});
