/** @jest-environment node */
/**
 * A multi-driver paving of a rotating chain (geometry/pave-chain.ts): an excavator's boom, stick and bucket (R, R, R)
 * beside a shored trench under a power line; a wall jib (R, R, L); a Cartesian gantry (P, P, L). Cross-checks: sampled
 * poses in float geometry (clear cells never touch, blocked cells always do), the gantry against pave3.ts cell for
 * cell. The independent checker (pave-chain-witness.ts, zero imports) accepts the solver's pavings and rejects
 * tampered ones.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { chainCellBox, paveChain, type PaveChainFixture, type PaveChainRequest, type PaveChainWitness } from "../src/geometry/pave-chain";
import { checkPaveChainWitness, paveChainSha, type PaveChainWitnessIn } from "../src/geometry/pave-chain-witness";
import { excavatorFixture, gantryFixture, wallJibFixture } from "../src/geometry/pave-chain-templates";
import { pave3 } from "../src/geometry/pave3";

type P = [number, number];
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function reseal(w: any): PaveChainWitnessIn {
  w.inputsDigest = sha(w.inputs);
  const { digest: _d, ...body } = w;
  w.digest = sha(body);
  return w;
}
const check = (w: PaveChainWitness | PaveChainWitnessIn, receiving?: unknown) => checkPaveChainWitness(w as PaveChainWitnessIn, receiving === undefined ? {} : { receiving });

/** Float pose of every piece at driver setting q (the test's own forward kinematics, Math.cos and Math.sin). */
function posed(f: PaveChainFixture, q: readonly number[]): { pts: P[]; w: P }[] {
  const fr: { x: number; y: number; a: number; w: number }[] = [];
  f.joints.forEach((J, j) => {
    const p = J.parent < 0 ? { x: 0, y: 0, a: 0, w: 0 } : fr[J.parent]!;
    let lx = J.at[0], ly = J.at[1];
    if (J.kind === "P") { lx += q[j]! * J.dir![0]; ly += q[j]! * J.dir![1]; }
    const c = Math.cos(p.a), s = Math.sin(p.a);
    fr.push({ x: p.x + c * lx - s * ly, y: p.y + s * lx + c * ly, a: p.a + (J.kind === "R" ? (q[j]! * Math.PI) / 180 : 0), w: p.w + (J.kind === "L" ? q[j]! : 0) });
  });
  return f.pieces.map((pc) => {
    const F = fr[pc.joint]!, c = Math.cos(F.a), s = Math.sin(F.a);
    return { pts: pc.points.map((v) => [F.x + c * v[0] - s * v[1], F.y + s * v[0] + c * v[1]] as P), w: [F.w + (pc.w?.[0] ?? 0), F.w + (pc.w?.[1] ?? 0)] };
  });
}
/** Signed gap between a convex piece and an obstacle in the plane (> 0 apart, < 0 overlapping), by SAT / distance. */
function gap(pts: P[], o: PaveChainFixture["obstacles"][number]): number {
  if (o.kind === "circle") {
    // Distance from the centre to the convex polygon (0 inside), less the radius.
    const c = o.center;
    let inside = pts.length >= 3, d = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!, b = pts[(i + 1) % pts.length]!, ex = b[0] - a[0], ey = b[1] - a[1], L2 = ex * ex + ey * ey || 1;
      const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * ex + (c[1] - a[1]) * ey) / L2));
      d = Math.min(d, Math.hypot(a[0] + t * ex - c[0], a[1] + t * ey - c[1]));
      if (ex * (c[1] - a[1]) - ey * (c[0] - a[0]) < 0) inside = false;
    }
    return (inside ? -1 : d) - o.radius;
  }
  const axes = (ps: readonly (readonly number[])[]) => ps.map((a, i) => { const b = ps[(i + 1) % ps.length]!; return [a[1]! - b[1]!, b[0]! - a[0]!]; }).filter((n) => n[0] !== 0 || n[1] !== 0);
  let best = -Infinity;
  for (const n of [...axes(pts), ...axes(o.points)]) {
    const L = Math.hypot(n[0]!, n[1]!), pr = (q: readonly number[]) => (n[0]! * q[0]! + n[1]! * q[1]!) / L;
    const A = pts.map(pr), B = o.points.map(pr);
    best = Math.max(best, Math.min(...B) - Math.max(...A), Math.min(...A) - Math.max(...B));
  }
  return best;
}
function contactGap(f: PaveChainFixture, q: readonly number[]): number {
  let g = Infinity;
  for (const pc of posed(f, q)) for (const o of f.obstacles) {
    if (o.w && (pc.w[1] < o.w[0] || pc.w[0] > o.w[1])) continue;
    g = Math.min(g, gap(pc.pts, o));
  }
  return g;
}
let seed = 1214;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

const EXC = (maxLevel: number) => excavatorFixture({ maxLevel });
const MET: PaveChainRequest = [[0, 20], [-120, -90], [-40, 20]];
const SHORT: PaveChainRequest = [[40, 60], [-70, -35], [0, 60]];
const EDGE: PaveChainRequest = [[-20, 20], [-140, -90], [-40, 20]];

describe("pave-chain: the excavator (boom, stick, bucket)", () => {
  it("paves the 3-driver box into clear, blocked and undecided cells, and the reader accepts it", () => {
    const a = paveChain(EXC(3));
    expect(a.verdict).toBe("blocked");
    const c = a.witness.count;
    expect(c.clear).toBeGreaterThan(0); expect(c.blocked).toBeGreaterThan(0); expect(c.undecided).toBeGreaterThan(0);
    const r = check(a.witness, EXC(3));
    expect(r).toMatchObject({ status: "ok", verdict: "blocked", count: c, row: null });
    if (r.status === "ok") expect(r.verified.clear).toBeGreaterThan(0.85);
  });

  it("sampled cross-check: no pose in a clear cell touches; every pose in a blocked cell is in contact", () => {
    const f = EXC(3), a = paveChain(f);
    let clear = 0, blocked = 0;
    for (const c of a.witness.cells) {
      if (c.verdict === "undecided") continue;
      const b = chainCellBox(f, c.key);
      for (let s = 0; s < 3; s++) {
        const q = b.map((r) => r[0] + rnd() * (r[1] - r[0]));
        const g = contactGap(f, q);
        if (c.verdict === "clear") { expect(g).toBeGreaterThan(0); clear++; }
        else { expect(g).toBeLessThan(0); blocked++; }
      }
    }
    expect(clear).toBeGreaterThan(15000); expect(blocked).toBeGreaterThan(3000);
  });

  it("the blocked cell's witness point really is inside its obstacle (float, at the cell's corners)", () => {
    const f = EXC(3), a = paveChain(f);
    const b = a.witness.cells.filter((c) => c.verdict === "blocked").slice(0, 200);
    for (const c of b) {
      if (c.verdict !== "blocked") continue;
      const [pi, i, j, e] = c.contact, o = f.obstacles[c.contact[5]]!, box = chainCellBox(f, c.key);
      for (const corner of [0, 7]) {
        const q = box.map((r, d) => r[(corner >> d) & 1]!), P0 = posed(f, q)[pi]!.pts, pt: P = [P0[i]![0] + (e / 8) * (P0[j]![0] - P0[i]![0]), P0[i]![1] + (e / 8) * (P0[j]![1] - P0[i]![1])];
        expect(gap([pt], o)).toBeLessThan(0);
      }
    }
  });

  it("refining keeps every decided verdict and shrinks the undecided volume", () => {
    const a3 = paveChain(EXC(3)).witness, a4 = paveChain(EXC(4)).witness;
    const und = (w: PaveChainWitness) => w.cells.filter((c) => c.verdict === "undecided").reduce((v, c) => v + 8 ** (4 - c.key[0]!), 0);
    expect(und(a4)).toBeLessThan(und(a3));
    const at4 = new Map(a4.cells.map((c) => [c.key.join("/"), c.verdict]));
    for (const c of a3.cells) if (c.verdict !== "undecided") expect(at4.get(c.key.join("/"))).toBe(c.verdict);
  });

  it("the dig envelope row: met, short (into the power-line keep-out, witnessed), not proven, and Refine resolves it", () => {
    const met = paveChain(EXC(3), MET);
    expect(met.witness.row).toMatchObject({ status: "met" });
    expect(check(met.witness)).toMatchObject({ status: "ok", row: "met" });
    const short = paveChain(EXC(3), SHORT), cell = short.witness.cells[short.witness.row!.witness.cells[0]!]!;
    expect(short.witness.row).toMatchObject({ status: "short" });
    expect(cell.verdict === "blocked" && EXC(3).obstacles[cell.contact[5]]!.id).toBe("power-line-keep-out");
    expect(check(short.witness)).toMatchObject({ status: "ok", row: "short" });
    const coarse = paveChain(EXC(3), EDGE), fine = paveChain(EXC(4), EDGE);
    expect(coarse.witness.row).toMatchObject({ status: "not_proven" });
    expect(check(coarse.witness)).toMatchObject({ status: "ok", row: "not_proven" });
    expect(fine.witness.row).toMatchObject({ status: "met" });
    expect(check(fine.witness)).toMatchObject({ status: "ok", row: "met" });
    expect(paveChain(EXC(2), [[50, 70], [-60, -40], [0, 10]]).witness.row).toMatchObject({ status: "not_proven", witness: { cells: [] } });
  });

  it("shared corners change nothing but the work: byte-identical witness, fewer trig evaluations", () => {
    const on = paveChain(EXC(3), MET, { shareCorners: true }), off = paveChain(EXC(3), MET);
    expect(canonicalJson(on.witness)).toBe(canonicalJson(off.witness));
    expect(on.stats.trigEvals).toBeLessThan(off.stats.trigEvals / 4);
  });

  it("digests: the checker's own SHA-256 and canonical JSON agree with the kernel's; a JSON round trip re-seals the same", () => {
    const a = paveChain(EXC(2), MET);
    expect(paveChainSha(a.witness.inputs)).toBe(a.witness.inputsDigest);
    expect(reseal(clone(a.witness)).digest).toBe(a.witness.digest);
  });

  it("refuses malformed inputs: Not proven with the problem, no cells", () => {
    const f = EXC(2);
    expect(paveChain({ ...f, grid: [4, 6] })).toMatchObject({ verdict: "not_proven", witness: { cells: [] } });
    expect(paveChain({ ...f, maxLevel: 11 }).problem).toMatch("maxLevel");
    expect(paveChain({ ...f, joints: [...f.joints, f.joints[2]!] }).problem).toMatch("one to three");
    expect(paveChain({ ...f, pieces: [{ id: "bent", joint: 0, points: [[0, 0], [1, 0], [0.5, 0.1], [1, 1], [0, 1]] }] }).problem).toMatch("convex");
  });
});

describe("pave-chain: lift and slide joints", () => {
  it("the Cartesian gantry (P, P, L) gives pave3's crane verdict cell for cell", () => {
    const a = paveChain(gantryFixture(3));
    const b = pave3({ drivers: { x: [0, 24], y: [0, 12], z: [0, 6] }, grid: [24, 12, 6], maxLevel: 3, hook: { min: [-0.3, -0.2, 0], max: [0.3, 0.2, 0.8] }, obstacles: [{ id: "m", kind: "box", min: [14, 0, 0], max: [22, 5, 3.2] }] });
    expect(a.witness.count).toEqual(b.witness.count);
    const by = new Map(b.witness.cells.map((c) => [c.key.join("/"), c.verdict]));
    expect(a.witness.cells.every((c) => by.get(c.key.join("/")) === c.verdict)).toBe(true);
    expect(check(a.witness)).toMatchObject({ status: "ok" });
  });

  it("the wall jib (R, R, L): accepted, and sampled poses agree with the verdicts (the lift clears the bench)", () => {
    const f = wallJibFixture(3), a = paveChain(f);
    expect(check(a.witness)).toMatchObject({ status: "ok", verdict: "blocked" });
    expect(a.witness.cells.some((c) => c.verdict === "clear" && c.axes.includes(0))).toBe(true);
    for (const c of a.witness.cells) {
      if (c.verdict === "undecided") continue;
      const b = chainCellBox(f, c.key), q = b.map((r) => r[0] + rnd() * (r[1] - r[0])), g = contactGap(f, q);
      if (c.verdict === "clear") expect(g).toBeGreaterThan(0); else expect(g).toBeLessThan(0);
    }
  });
});

describe("pave-chain witness: tampers", () => {
  const short3 = paveChain(EXC(3), SHORT).witness, base = short3;
  const nil = paveChain(EXC(2), MET).witness;
  const idx = (w: PaveChainWitness, v: string) => w.cells.findIndex((c) => c.verdict === v);
  const t = (f: (w: any) => void, w: PaveChainWitness = base) => { const x = clone(w); f(x); return check(reseal(x)); };
  const NA = 3 * 4; // pieces × obstacles

  it("accepts the untampered witnesses", () => {
    expect(base.row?.status).toBe("short");
    expect(check(base)).toMatchObject({ status: "ok", row: "short" });
    expect(check(nil)).toMatchObject({ status: "ok" });
    expect(check(short3, EXC(3))).toMatchObject({ status: "ok", row: "short" });
  });
  it("1. a forged verdict: undecided restated clear", () => {
    expect(t((w) => { const c = w.cells[idx(base, "undecided")]; c.verdict = "clear"; c.axes = new Array(NA).fill(1); w.count.undecided--; w.count.clear++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("2. a forged verdict: blocked restated clear (axes borrowed from a clear cell)", () => {
    expect(t((w) => { const c = w.cells[idx(short3, "blocked")], d = w.cells[idx(short3, "clear")]; c.verdict = "clear"; delete c.contact; c.axes = d.axes; w.count.blocked--; w.count.clear++; w.request = null; w.row = null; }, short3)).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("3. a forged verdict: clear restated blocked", () => {
    expect(t((w) => { const c = w.cells[idx(base, "clear")]; c.verdict = "blocked"; delete c.axes; c.contact = [2, 0, 2, 4, 0, 3]; w.count.clear--; w.count.blocked++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "contact" });
  });
  it("4. a dropped cell (coverage hole)", () => {
    expect(t((w) => { const [c] = w.cells.splice(idx(base, "clear"), 1); w.count[c.verdict]--; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "coverage" });
  });
  it("5. an overlapping cell: a child of a listed cell added", () => {
    expect(t((w) => { const c = clone(w.cells.find((x: any) => x.verdict === "clear" && x.key[0] < 3)); c.key = [c.key[0] + 1, ...c.key.slice(1).map((v: number) => 2 * v)]; w.cells.push(c); w.count.clear++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "overlap" });
  });
  it("6. a repeated key", () => {
    expect(t((w) => { w.cells.push(clone(w.cells[0])); w.count[w.cells[0].verdict]++; w.request = null; w.row = null; })).toMatchObject({ status: "rejected", reason: "overlap" });
  });
  it("7. a forged key: a clear cell's certificate moved onto a blocked cell's key", () => {
    const r = t((w) => { const b = w.cells[idx(short3, "blocked")], c = w.cells.find((x: any) => x.verdict === "clear" && x.key[0] === b.key[0]); const k = c.key; c.key = b.key; b.key = k; w.request = null; w.row = null; }, short3);
    expect(r.status).toBe("rejected");
    expect(["separator", "contact"]).toContain((r as any).reason);
  });
  it("8. a key outside the grid, one finer than maxLevel, one of the wrong length", () => {
    expect(t((w) => { w.cells[0].key = [0, 4, 0, 0]; })).toMatchObject({ status: "rejected", reason: "key" });
    expect(t((w) => { w.cells[0].key = [4, 0, 0, 0]; })).toMatchObject({ status: "rejected", reason: "key" });
    expect(t((w) => { w.cells[0].key = [0, 0, 0]; })).toMatchObject({ status: "rejected", reason: "key" });
  });
  it("9. a stale scene: the power line moved since the check", () => {
    const now = excavatorFixture({ maxLevel: 3, lineX: 6.5 });
    expect(check(base, now)).toMatchObject({ status: "rejected", reason: "stale" });
    expect((check(base, now) as any).detail).toMatch("obstacles");
  });
  it("10. forged axes on a clear cell: x where x does not separate, a zero direction, the normal on an obstacle with no extent, no such edge, a short list", () => {
    let hit: any = null;
    for (const [ci, c] of base.cells.entries()) {
      if (c.verdict !== "clear" || hit) continue;
      for (let k = 0; k < NA && !hit; k++) if (c.axes[k] !== 1) { const r = t((w) => { w.cells[ci].axes[k] = 1; }); if (r.status === "rejected") hit = r; }
    }
    expect(hit).toMatchObject({ status: "rejected", reason: "separator" });
    const at = idx(base, "clear");
    expect(t((w) => { w.cells[at].axes[0] = [0, 0]; })).toMatchObject({ status: "rejected", reason: "separator" });
    expect(t((w) => { w.cells[at].axes[0] = 0; })).toMatchObject({ status: "rejected", reason: "separator" });
    expect(t((w) => { w.cells[at].axes[0] = 99; })).toMatchObject({ status: "rejected", reason: "separator" });
    expect(t((w) => { w.cells[at].axes.pop(); })).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("11. a contact point off the piece, and one not inside the obstacle", () => {
    const b = idx(short3, "blocked");
    expect(t((w) => { w.cells[b].contact[2] = 9; }, short3)).toMatchObject({ status: "rejected", reason: "contact" });
    expect(t((w) => { w.cells[b].contact[3] = 9; }, short3)).toMatchObject({ status: "rejected", reason: "contact" });
    expect(t((w) => { w.cells[b].contact[5] = 1; }, short3)).toMatchObject({ status: "rejected", reason: "contact" });
    expect(t((w) => { w.cells[b].contact[0] = 0; w.cells[b].contact[1] = 0; w.cells[b].contact[2] = 0; w.cells[b].contact[3] = 0; }, short3)).toMatchObject({ status: "rejected", reason: "contact" });
  });
  it("12. an edit without re-sealing; inputs changed under the old inputsDigest; a NaN", () => {
    const x = clone(base) as any; x.cells[idx(base, "undecided")].verdict = "clear";
    expect(check(x)).toMatchObject({ status: "rejected", reason: "digest" });
    const y = clone(base) as any; y.inputs.joints[0].range[1] = 70; const { digest: _d, ...body } = y; y.digest = sha(body);
    expect(check(y)).toMatchObject({ status: "rejected", reason: "inputs-digest" });
    const z = clone(base) as any; z.cells[idx(base, "clear")].axes[0] = [NaN, 1];
    expect(check(z)).toMatchObject({ status: "rejected", reason: "digest" });
  });
  it("13. an undecided cell above the finest level (never refined)", () => {
    expect(t((w) => {
      const u = w.cells[idx(base, "undecided")], p = [u.key[0] - 1, ...u.key.slice(1).map((v: number) => v >> 1)];
      const kids = (c: any) => c.key[0] === u.key[0] && c.key.slice(1).every((v: number, d: number) => v >> 1 === p[d + 1]);
      w.cells = w.cells.filter((c: any) => !kids(c)); w.cells.push({ key: p, verdict: "undecided" });
      w.count = { clear: 0, blocked: 0, undecided: 0 }; for (const c of w.cells) w.count[c.verdict]++;
      w.request = null; w.row = null;
    })).toMatchObject({ status: "rejected", reason: "refine" });
  });
  it("14. a forged count, and a forged row (short restated met; not proven restated met)", () => {
    expect(t((w) => { w.count.undecided++; })).toMatchObject({ status: "rejected", reason: "count" });
    expect(t((w) => { w.row.status = "met"; w.row.witness = { cells: [], covering: 3, reason: "" }; })).toMatchObject({ status: "rejected", reason: "row" });
    const np = paveChain(EXC(2), EDGE).witness;
    expect(np.row?.status).toBe("not_proven");
    expect(t((w) => { w.row.status = "met"; }, np)).toMatchObject({ status: "rejected", reason: "row" });
  });
  it("15. the scene edited under the witness (re-sealed): the power line lowered; the bucket lengthened", () => {
    expect(t((w) => { w.inputs.obstacles[3].center[1] = 7; }, nil)).toMatchObject({ status: "rejected" });
    expect(t((w) => { w.inputs.pieces[2].points[2] = [3.5, -0.1]; }, nil)).toMatchObject({ status: "rejected", reason: "separator" });
  });
  it("16. a hinge turned into a slide (re-sealed): the frames no longer match the certificates", () => {
    expect(t((w) => { w.inputs.joints[2].kind = "P"; w.inputs.joints[2].dir = [1, 0]; })).toMatchObject({ status: "rejected" });
  });
  it("17. a schema or kind swapped, and a verdict not in the vocabulary", () => {
    expect(t((w) => { w.kind = "gantry-box"; })).toMatchObject({ status: "rejected", reason: "schema" });
    expect(t((w) => { w.cells[idx(base, "clear")].verdict = "probably-clear"; })).toMatchObject({ status: "rejected", reason: "schema" });
  });
});
