// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for a three-driver paving witness (`mutiny.pave3/1`, kind "gantry-box"; pave3.ts makes them).
 *
 * It imports nothing from the solver: from the kernel only canonical JSON and SHA-256. Its own interval
 * arithmetic: each result rounded to nearest, then stepped one float outward. No trig anywhere.
 *
 *  0. Envelope: schema and kind.
 *  1. Digests: inputsDigest over the declared inputs, digest over the whole witness without itself. Only declared
 *     inputs and stored numbers are hashed (keys, verdicts, axes, points), so every engine agrees.
 *  2. Stale: given the receiving fixture (the scene as it stands now), its digest must be inputsDigest.
 *  3. Inputs: well formed (driver box, root grid, finest level, hook box, obstacles).
 *  4. Coverage: every key [L, i, j, k] lies in the grid at a level ≤ maxLevel; no key repeats and none has an
 *     ancestor among the keys (dyadic cells overlap only by nesting: one hash lookup per level); the cells'
 *     volumes, in units of the finest cell, sum exactly to the box's. Disjoint, inside, full volume: the
 *     closed cells' union is exactly the driver box.
 *  5. Each cell, re-derived from its key in this file's arithmetic: clear holds one separating axis per obstacle
 *     (swept hook and obstacle strictly apart on it); blocked holds a hook point strictly inside its obstacle at
 *     every setting in the cell; undecided sits at the finest level (a coarser one was never refined).
 *  6. Counts and the envelope row are re-derived and must equal the stated ones.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";

type Iv = readonly [number, number];
type V3 = readonly [number, number, number];
export type Pave3Fault = "schema" | "digest" | "inputs-digest" | "stale" | "inputs" | "key" | "overlap" | "coverage" | "separator" | "contact" | "refine" | "count" | "row";
export type Pave3Check =
  | { readonly status: "ok"; readonly verdict: "clear" | "blocked" | "not_proven";
      readonly cells: number; readonly count: { readonly clear: number; readonly blocked: number; readonly undecided: number };
      /** Share of the driver box's volume in cells the reader proved clear / blocked (exact dyadic fractions, as floats). */
      readonly verified: { readonly clear: number; readonly blocked: number };
      readonly row: "met" | "short" | "not_proven" | null }
  | { readonly status: "rejected"; readonly reason: Pave3Fault; readonly cell?: number; readonly detail?: string };

// --- the checker's own interval arithmetic --------------------------------------------------------------------
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x; u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): Iv => [down(lo), up(hi)];
const P = (x: number): Iv => [x, x];
const add = (x: Iv, y: Iv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: Iv, y: Iv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: Iv, y: Iv): Iv {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
function sq(x: Iv): Iv {
  const a = x[0] * x[0], b = x[1] * x[1];
  return iv(x[0] <= 0 && x[1] >= 0 ? 0 : Math.min(a, b), Math.max(a, b));
}
const sqrtL = (x: Iv): Iv => [Math.max(0, down(Math.sqrt(Math.max(0, x[0])))), up(Math.sqrt(Math.max(0, x[1])))];
const apart = (a: Iv, b: Iv) => a[1] < b[0] || b[1] < a[0];

// --- shapes ----------------------------------------------------------------------------------------------------
type Range = readonly [number, number];
type Obstacle = { id: string; kind: "box"; min: V3; max: V3 } | { id: string; kind: "cylinder"; center: readonly [number, number]; radius: number; z: Range };
interface Fixture { drivers: { x: Range; y: Range; z: Range }; grid: readonly [number, number, number]; maxLevel: number; hook: { min: V3; max: V3 }; obstacles: readonly Obstacle[] }
type Cell = { key: readonly number[]; verdict: string; axes?: readonly (readonly number[])[]; contact?: readonly number[] };
export interface Pave3WitnessIn {
  schema: string; kind: string; inputs: Fixture; inputsDigest: string; cells: readonly Cell[];
  request: { x: Range; y: Range; z: Range } | null;
  row: { id: string; requirement: string; status: string; witness: { cells: readonly number[]; covering: number; reason: string } } | null;
  count: { clear: number; blocked: number; undecided: number }; assumes: unknown; digest: string;
}
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isRange = (r: unknown): r is Range => Array.isArray(r) && r.length === 2 && fin(r[0]) && fin(r[1]) && r[0] < r[1];
const isV3 = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every(fin);
function allFinite(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(allFinite);
  if (v && typeof v === "object") return Object.values(v).every(allFinite);
  return true;
}
const MAX_LEVEL = 12, MAX_ROOTS = 4096;
function inputsProblem(f: Fixture): string | null {
  if (!f || typeof f !== "object" || !f.drivers || !f.hook || !Array.isArray(f.obstacles) || !Array.isArray(f.grid)) return "shape";
  if (![f.drivers.x, f.drivers.y, f.drivers.z].every(isRange)) return "driver box";
  if (!(f.grid.length === 3 && f.grid.every((n) => Number.isInteger(n) && n >= 1) && f.grid[0] * f.grid[1] * f.grid[2] <= MAX_ROOTS)) return "grid";
  if (!(Number.isInteger(f.maxLevel) && f.maxLevel >= 0 && f.maxLevel <= MAX_LEVEL)) return "maxLevel";
  if (!(isV3(f.hook.min) && isV3(f.hook.max) && [0, 1, 2].every((d) => f.hook.min[d]! < f.hook.max[d]!))) return "hook";
  const ids = new Set<string>();
  for (const o of f.obstacles) {
    if (!o || typeof o.id !== "string" || ids.has(o.id)) return "obstacle ids";
    ids.add(o.id);
    const ok = o.kind === "box" ? isV3(o.min) && isV3(o.max) && [0, 1, 2].every((d) => o.min[d]! < o.max[d]!)
      : o.kind === "cylinder" ? Array.isArray(o.center) && o.center.length === 2 && o.center.every(fin) && fin(o.radius) && o.radius > 0 && isRange(o.z) : false;
    if (!ok) return `obstacle ${o.id}`;
  }
  return null;
}

/** One bound of a cell, m/(n·2^L) of the way along r, as an interval. */
function bound(r: Range, N: number, m: number): Iv {
  if (m === 0) return P(r[0]);
  if (m === N) return P(r[1]);
  const t = m / N;
  return add(P(r[0]), mul(sub(P(r[1]), P(r[0])), [down(t), up(t)]));
}
const AX = ["x", "y", "z"] as const;
function bounds(f: Fixture, key: readonly number[]): { lo: Iv; hi: Iv }[] {
  const L = key[0]!;
  return [0, 1, 2].map((d) => { const N = f.grid[d]! * 2 ** L, m = key[d + 1]!; return { lo: bound(f.drivers[AX[d]!], N, m), hi: bound(f.drivers[AX[d]!], N, m + 1) }; });
}
function project(n: readonly number[], box: readonly Iv[]): Iv {
  let s: Iv = [0, 0];
  for (let d = 0; d < 3; d++) if (n[d] !== 0) s = add(s, mul(P(n[d]!), box[d]!));
  return s;
}
function span(o: Obstacle, n: readonly number[]): Iv {
  if (o.kind === "box") return project(n, [[o.min[0], o.max[0]], [o.min[1], o.max[1]], [o.min[2], o.max[2]]]);
  const c = add(add(mul(P(n[0]!), P(o.center[0])), mul(P(n[1]!), P(o.center[1]))), mul(P(n[2]!), [o.z[0], o.z[1]]));
  const r = mul(P(o.radius), sqrtL(add(sq(P(n[0]!)), sq(P(n[1]!)))));
  return [sub(c, r)[0], add(c, r)[1]];
}
function inside(o: Obstacle, q: readonly Iv[]): boolean {
  if (o.kind === "box") return [0, 1, 2].every((d) => q[d]![0] > o.min[d]! && q[d]![1] < o.max[d]!);
  if (!(q[2]![0] > o.z[0] && q[2]![1] < o.z[1])) return false;
  return add(sq(sub(q[0]!, P(o.center[0]))), sq(sub(q[1]!, P(o.center[1]))))[1] < mul(P(o.radius), P(o.radius))[0];
}

/** Check a pave3 witness; `receiving`, when given, is the fixture as it stands now. */
export function checkPave3Witness(w: Pave3WitnessIn, opts: { receiving?: unknown } = {}): Pave3Check {
  const no = (reason: Pave3Fault, detail?: string, cell?: number): Pave3Check =>
    ({ status: "rejected", reason, ...(cell === undefined ? {} : { cell }), ...(detail === undefined ? {} : { detail }) });
  if (!w || w.schema !== "mutiny.pave3/1" || w.kind !== "gantry-box" || !Array.isArray(w.cells)) return no("schema");
  const { digest, ...body } = w;
  if (!allFinite(body)) return no("digest", "a number is not finite");
  if (sha(body) !== digest) return no("digest");
  if (sha(w.inputs) !== w.inputsDigest) return no("inputs-digest");
  if (opts.receiving !== undefined && sha(opts.receiving) !== w.inputsDigest) {
    const r = opts.receiving as Partial<Fixture>, parts = (["obstacles", "hook", "drivers", "grid", "maxLevel"] as const).filter((k) => canonicalJson(r?.[k]) !== canonicalJson(w.inputs[k]));
    return no("stale", `the witness was proved against another scene (changed: ${parts.join(", ") || "other"})`);
  }
  const f = w.inputs, bad = inputsProblem(f);
  if (bad) return no("inputs", bad);
  const n = f.obstacles.length, Lmax = f.maxLevel;

  // 4. Coverage.
  const levels: Set<number>[] = Array.from({ length: Lmax + 1 }, () => new Set<number>());
  const id = (L: number, i: number, j: number, k: number) => (k * f.grid[1] * 2 ** L + j) * f.grid[0] * 2 ** L + i;
  let volume = 0;
  for (const [ci, c] of w.cells.entries()) {
    const key = c?.key;
    if (!Array.isArray(key) || key.length !== 4 || !key.every((v) => Number.isInteger(v) && v >= 0)) return no("key", "a key is four non-negative integers", ci);
    const [L, i, j, k] = key as [number, number, number, number];
    if (L > Lmax || i >= f.grid[0] * 2 ** L || j >= f.grid[1] * 2 ** L || k >= f.grid[2] * 2 ** L) return no("key", "outside the grid or finer than maxLevel", ci);
    const s = levels[L]!, me = id(L, i, j, k);
    if (s.has(me)) return no("overlap", "a key repeats", ci);
    s.add(me);
    volume += 8 ** (Lmax - L);
  }
  for (const [ci, c] of w.cells.entries()) {
    const [L, i, j, k] = c.key as [number, number, number, number];
    for (let a = 1; a <= L; a++) if (levels[L - a]!.has(id(L - a, Math.floor(i / 2 ** a), Math.floor(j / 2 ** a), Math.floor(k / 2 ** a)))) return no("overlap", "a cell lies inside another listed cell", ci);
  }
  if (volume !== f.grid[0] * f.grid[1] * f.grid[2] * 8 ** Lmax) return no("coverage", `the cells fill ${volume} of ${f.grid[0] * f.grid[1] * f.grid[2] * 8 ** Lmax} finest cells`);

  // 5. Each cell.
  const count = { clear: 0, blocked: 0, undecided: 0 };
  const vol = { clear: 0, blocked: 0 };
  const total = f.grid[0] * f.grid[1] * f.grid[2] * 8 ** Lmax;
  for (const [ci, c] of w.cells.entries()) {
    const B = bounds(f, c.key), box = B.map((b): Iv => [b.lo[0], b.hi[1]]);
    if (c.verdict === "clear") {
      const S = [0, 1, 2].map((d): Iv => [add(box[d]!, P(f.hook.min[d]!))[0], add(box[d]!, P(f.hook.max[d]!))[1]]);
      if (!Array.isArray(c.axes) || c.axes.length !== n) return no("separator", "a clear cell needs one axis per obstacle", ci);
      for (let o = 0; o < n; o++) {
        const a = c.axes[o]!;
        if (!Array.isArray(a) || a.length !== 4 || a[0] !== o || !a.every(fin)) return no("separator", "axes are [obstacle, nx, ny, nz] in obstacle order", ci);
        const nv = a.slice(1);
        if (nv.every((v) => v === 0)) return no("separator", "a zero axis", ci);
        if (!apart(project(nv, S), span(f.obstacles[o]!, nv))) return no("separator", `the axis does not keep the hook off ${f.obstacles[o]!.id} over the whole cell`, ci);
      }
      count.clear++; vol.clear += 8 ** (Lmax - c.key[0]!);
    } else if (c.verdict === "blocked") {
      const t = c.contact;
      if (!Array.isArray(t) || t.length !== 4 || !t.every(fin) || !Number.isInteger(t[0]) || t[0]! < 0 || t[0]! >= n) return no("contact", "contact is [obstacle, px, py, pz]", ci);
      const p = t.slice(1);
      if (!p.every((v, d) => v >= f.hook.min[d]! && v <= f.hook.max[d]!)) return no("contact", "the contact point is not on the hook block", ci);
      if (!inside(f.obstacles[t[0]!]!, box.map((b, d) => add(b, P(p[d]!))))) return no("contact", `the point is not inside ${f.obstacles[t[0]!]!.id} at every setting in the cell`, ci);
      count.blocked++; vol.blocked += 8 ** (Lmax - c.key[0]!);
    } else if (c.verdict === "undecided") {
      if (c.key[0] !== Lmax) return no("refine", "an undecided cell above the finest level was never refined", ci);
      count.undecided++;
    } else return no("schema", "a verdict is clear, blocked or undecided", ci);
  }
  if (!w.count || count.clear !== w.count.clear || count.blocked !== w.count.blocked || count.undecided !== w.count.undecided) return no("count");

  // 6. The row.
  let row: "met" | "short" | "not_proven" | null = null;
  if ((w.request === null) !== (w.row === null)) return no("row", "a row needs its request");
  if (w.request && w.row) {
    const mine = rowOf(f, w.cells, bounds, w.request);
    const st = w.row.witness;
    if (w.row.status !== mine.status || !st || canonicalJson(st.cells) !== canonicalJson(mine.cells) || st.covering !== mine.covering) return no("row", `re-derived ${mine.status}, stated ${w.row.status}`);
    row = mine.status;
  }
  const verdict = count.blocked ? "blocked" : count.undecided ? "not_proven" : "clear";
  return { status: "ok", verdict, cells: w.cells.length, count, verified: { clear: vol.clear / total, blocked: vol.blocked / total }, row };
}

function rowOf(f: Fixture, cells: readonly Cell[], bs: typeof bounds, e: { x: Range; y: Range; z: Range }): { status: "met" | "short" | "not_proven"; cells: number[]; covering: number } {
  const E = [e.x, e.y, e.z], D = [f.drivers.x, f.drivers.y, f.drivers.z];
  if (!E.every(isRange)) return { status: "not_proven", cells: [], covering: 0 };
  const touching: number[] = [];
  for (const [ci, c] of cells.entries()) {
    const B = bs(f, c.key);
    if (c.verdict === "blocked" && B.every((b, d) => b.lo[1] <= E[d]![1] && E[d]![0] <= b.hi[0])) return { status: "short", cells: [ci], covering: 0 };
    if (B.every((b, d) => b.lo[0] < E[d]![1] && E[d]![0] < b.hi[1])) touching.push(ci);
  }
  if (!E.every((r, d) => r[0] >= D[d]![0] && r[1] <= D[d]![1])) return { status: "not_proven", cells: [], covering: 0 };
  const open = touching.filter((ci) => cells[ci]!.verdict !== "clear");
  return open.length ? { status: "not_proven", cells: open, covering: touching.length - open.length } : { status: "met", cells: [], covering: touching.length };
}
