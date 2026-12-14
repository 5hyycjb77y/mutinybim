// SPDX-License-Identifier: Apache-2.0
/**
 * A three-driver paving (DOF3+): a bridge crane's bridge x, trolley y and hoist z, paved as one box of driver
 * space, every cell proved clear, blocked, or left undecided. The checker is pave3-witness.ts.
 *
 * The crane is Cartesian: at driver setting (x, y, z) the hook block, a box H in the hook's own frame, sits at
 * (x, y, z) + H. Over a cell X × Y × Z it sweeps exactly the box (X × Y × Z) ⊕ H, so a cell's swept hook is one
 * axis-aligned box (outward-rounded). Obstacles are boxes (a mezzanine) and vertical cylinders (a column).
 *
 *  - Keys are dyadic: a cell is [L, i, j, k], level L of a root grid nx × ny × nz, so the cell spans
 *    x0 + w·i/(nx·2^L) … x0 + w·(i+1)/(nx·2^L) on x (likewise y, z). Its bounds are re-derived from the key and
 *    the declared box in outward-rounded intervals; no bound is stored. Children of [L, i, j, k] are
 *    [L+1, 2i+a, 2j+b, 2k+c]. Two cells overlap only if one key is an ancestor of the other, so overlap is a
 *    hash lookup per level (no cell-pair loop), and coverage is an exact integer volume sum.
 *  - clear: for every obstacle, an axis n on which the swept hook and the obstacle project strictly apart.
 *    Tried: x, y, z, and for a cylinder the plan direction from its axis to the nearest point of the swept
 *    hook's plan rectangle (found with +, −, min, max only: the same float on every engine).
 *  - blocked: a point p of the hook block (in its own frame) with (x, y, z) + p strictly inside one obstacle for
 *    every setting in the cell. Contact at every setting, witnessed.
 *  - undecided: neither, at the finest level allowed. Never guessed.
 *
 * A cell proves an obstacle apart once: its children inherit the parent's axis for it (a sub-box of a cleared
 * box is clear on the same axis) and only re-try the obstacles still open. Touching counts as not clear.
 *
 * Digests hash the declared inputs and the stored numbers only (keys, verdicts, axes, points), never a bound
 * or a trig float the engine produced, so browsers and Node give the same digest.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";

// Outward rounding: each result rounded to nearest, then stepped one float outward. The checker writes the same
// rule in its own code, so an honest witness never falls in a gap between the two (no shared code, same bounds).
type I = readonly [number, number];
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x; u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const out = (lo: number, hi: number): I => [down(lo), up(hi)];
const pt = (x: number): I => [x, x];
const add = (x: I, y: I) => out(x[0] + y[0], x[1] + y[1]);
const sub = (x: I, y: I) => out(x[0] - y[1], x[1] - y[0]);
function mul(x: I, y: I): I {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return out(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
function sq(x: I): I {
  const a = x[0] * x[0], b = x[1] * x[1];
  return out(x[0] <= 0 && x[1] >= 0 ? 0 : Math.min(a, b), Math.max(a, b));
}
const sqrtI = (x: I): I => [Math.max(0, down(Math.sqrt(Math.max(0, x[0])))), up(Math.sqrt(Math.max(0, x[1])))];

export type V3 = readonly [number, number, number];
export type Range = readonly [number, number];
export type Pave3Obstacle =
  | { readonly id: string; readonly kind: "box"; readonly min: V3; readonly max: V3 }
  | { readonly id: string; readonly kind: "cylinder"; readonly center: readonly [number, number]; readonly radius: number; readonly z: Range };
/** The declared inputs: what a reader needs to re-derive every cell. Lengths in metres. */
export interface Pave3Fixture {
  /** Bridge travel x, trolley travel y, hoist height z (the hook frame's origin). */
  readonly drivers: { readonly x: Range; readonly y: Range; readonly z: Range };
  /** Root cells per axis (level 0). */
  readonly grid: readonly [number, number, number];
  /** Finest level: an undecided cell is at most (driver span)/(grid·2^maxLevel) wide on each axis. */
  readonly maxLevel: number;
  /** The hook block, a box in the hook frame. */
  readonly hook: { readonly min: V3; readonly max: V3 };
  readonly obstacles: readonly Pave3Obstacle[];
}
export type CellKey = readonly [number, number, number, number];
/** A cell as stored: key, verdict, certificate. clear: one [obstacle, nx, ny, nz] per obstacle; blocked: [obstacle, px, py, pz]. */
export type Pave3Cell =
  | { readonly key: CellKey; readonly verdict: "clear"; readonly axes: readonly (readonly [number, number, number, number])[] }
  | { readonly key: CellKey; readonly verdict: "blocked"; readonly contact: readonly [number, number, number, number] }
  | { readonly key: CellKey; readonly verdict: "undecided" };
export type RowStatus = "met" | "short" | "not_proven";
/** A requested working envelope: a box of driver settings that must all be clear. */
export interface Pave3Request { readonly x: Range; readonly y: Range; readonly z: Range }
export interface Pave3Row {
  readonly id: "envelope-clear";
  readonly requirement: string;
  readonly status: RowStatus;
  /** met: how many clear cells cover it; short: the blocked cell that cuts it; not_proven: the undecided cells (or none: outside the box). */
  readonly witness: { readonly cells: readonly number[]; readonly covering: number; readonly reason: string };
}
export interface Pave3Witness {
  readonly schema: "mutiny.pave3/1";
  readonly kind: "gantry-box";
  readonly inputs: Pave3Fixture;
  readonly inputsDigest: string;
  readonly cells: readonly Pave3Cell[];
  readonly request: Pave3Request | null;
  readonly row: Pave3Row | null;
  readonly count: { readonly clear: number; readonly blocked: number; readonly undecided: number };
  readonly assumes: readonly string[];
  readonly digest: string;
}
export interface Pave3Answer {
  /** Clear: every cell clear; Blocked: some cell blocked; Not proven: otherwise (undecided cells, none blocked). */
  readonly verdict: "clear" | "blocked" | "not_proven";
  /** Why the paving stopped where it did. */
  readonly stop: string;
  readonly witness: Pave3Witness;
  readonly problem?: string;
}

export const PAVE3_ASSUMES: readonly string[] = [
  "cartesian-crane: the hook block translates by (x, y, z) and does not swing or turn",
  "touching-not-clear: a hook that touches an obstacle is not clear",
  "rope-not-modelled: only the hook block is checked, not the hoist rope",
];
export const PAVE3_MAX_LEVEL = 12;
export const PAVE3_MAX_ROOTS = 4096;
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const { min, max } = Math;

/** A problem with the declared inputs, or null. */
export function pave3Problem(f: Pave3Fixture): string | null {
  const fin = (...xs: number[]) => xs.every(Number.isFinite);
  for (const a of ["x", "y", "z"] as const) { const r = f.drivers[a]; if (!(fin(r[0], r[1]) && r[0] < r[1])) return `driver ${a}: a finite range low < high`; }
  if (!(f.grid.length === 3 && f.grid.every((n) => Number.isInteger(n) && n >= 1) && f.grid[0] * f.grid[1] * f.grid[2] <= PAVE3_MAX_ROOTS)) return `grid: three positive integers, at most ${PAVE3_MAX_ROOTS} root cells`;
  if (!(Number.isInteger(f.maxLevel) && f.maxLevel >= 0 && f.maxLevel <= PAVE3_MAX_LEVEL)) return `maxLevel: an integer 0…${PAVE3_MAX_LEVEL}`;
  if (!(fin(...f.hook.min, ...f.hook.max) && [0, 1, 2].every((d) => f.hook.min[d]! < f.hook.max[d]!))) return "hook: a box min < max";
  const ids = new Set<string>();
  for (const o of f.obstacles) {
    if (typeof o.id !== "string" || ids.has(o.id)) return "obstacles: distinct ids";
    ids.add(o.id);
    if (o.kind === "box" ? !(fin(...o.min, ...o.max) && [0, 1, 2].every((d) => o.min[d]! < o.max[d]!))
      : o.kind === "cylinder" ? !(fin(...o.center, o.radius, ...o.z) && o.radius > 0 && o.z[0] < o.z[1]) : true) return `obstacle ${o.id}: a box min < max, or a cylinder of positive radius`;
  }
  return null;
}

/** One axis of a cell: its low and high bound, each as an outward-rounded interval. */
export function cellBounds(r: Range, n: number, L: number, i: number): { lo: I; hi: I } {
  const N = n * 2 ** L;
  const at = (m: number): I => (m === 0 ? pt(r[0]) : m === N ? pt(r[1]) : add(pt(r[0]), mul(sub(pt(r[1]), pt(r[0])), out(m / N, m / N))));
  return { lo: at(i), hi: at(i + 1) };
}
/** The cell's enclosing box: [outer low, outer high] per axis. */
export function cellBox(f: Pave3Fixture, key: CellKey): [I, I, I] {
  const [L, i, j, k] = key, ax = ["x", "y", "z"] as const;
  return [i, j, k].map((m, d) => { const b = cellBounds(f.drivers[ax[d]!], f.grid[d]!, L, m); return [b.lo[0], b.hi[1]] as I; }) as [I, I, I];
}
/** The cell's inner box: [inner low, inner high] per axis (inside the true cell). */
export function cellInner(f: Pave3Fixture, key: CellKey): [I, I, I] {
  const [L, i, j, k] = key, ax = ["x", "y", "z"] as const;
  return [i, j, k].map((m, d) => { const b = cellBounds(f.drivers[ax[d]!], f.grid[d]!, L, m); return [b.lo[1], b.hi[0]] as I; }) as [I, I, I];
}

function project(n: V3, box: readonly I[]): I {
  let s: I = [0, 0];
  for (let d = 0; d < 3; d++) if (n[d] !== 0) s = add(s, mul(pt(n[d]!), box[d]!));
  return s;
}
function obstacleSpan(o: Pave3Obstacle, n: V3): I {
  if (o.kind === "box") return project(n, [[o.min[0], o.max[0]], [o.min[1], o.max[1]], [o.min[2], o.max[2]]]);
  const c = add(add(mul(pt(n[0]), pt(o.center[0])), mul(pt(n[1]), pt(o.center[1]))), mul(pt(n[2]), [o.z[0], o.z[1]]));
  const r = mul(pt(o.radius), sqrtI(add(sq(pt(n[0])), sq(pt(n[1])))));
  return [sub(c, r)[0], add(c, r)[1]];
}
const apart = (a: I, b: I) => a[1] < b[0] || b[1] < a[0];
const AXES: readonly V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** The swept hook over a cell box. */
function swept(f: Pave3Fixture, box: readonly I[]): I[] {
  return [0, 1, 2].map((d) => [add(box[d]!, pt(f.hook.min[d]!))[0], add(box[d]!, pt(f.hook.max[d]!))[1]] as I);
}
/** A separating axis for the swept hook S and obstacle o, or null. */
export function separator(S: readonly I[], o: Pave3Obstacle): V3 | null {
  if (o.kind === "box") {
    for (const n of AXES) if (apart(project(n, S), obstacleSpan(o, n))) return n;
    return null;
  }
  if (apart(S[2]!, o.z)) return AXES[2]!;
  const qx = min(max(o.center[0], S[0]![0]), S[0]![1]), qy = min(max(o.center[1], S[1]![0]), S[1]![1]);
  const n: V3 = [qx - o.center[0], qy - o.center[1], 0];
  if ((n[0] !== 0 || n[1] !== 0) && apart(project(n, S), obstacleSpan(o, n))) return n;
  return null;
}
/** A hook point strictly inside o for every setting in the cell box, or null. */
export function contactPoint(f: Pave3Fixture, box: readonly I[], o: Pave3Obstacle): V3 | null {
  const clampH = (v: number, d: number) => min(max(v, f.hook.min[d]!), f.hook.max[d]!);
  const midOf = (x: I) => (x[0] + x[1]) / 2;
  let p: V3;
  if (o.kind === "box") p = [0, 1, 2].map((d) => clampH((o.min[d]! + o.max[d]!) / 2 - midOf(box[d]!), d)) as unknown as V3;
  else p = [clampH(o.center[0] - midOf(box[0]!), 0), clampH(o.center[1] - midOf(box[1]!), 1), clampH((o.z[0] + o.z[1]) / 2 - midOf(box[2]!), 2)];
  return strictlyInside(o, [0, 1, 2].map((d) => add(box[d]!, pt(p[d]!)))) ? p : null;
}
function strictlyInside(o: Pave3Obstacle, q: readonly I[]): boolean {
  if (o.kind === "box") return [0, 1, 2].every((d) => q[d]![0] > o.min[d]! && q[d]![1] < o.max[d]!);
  if (!(q[2]![0] > o.z[0] && q[2]![1] < o.z[1])) return false;
  return add(sq(sub(q[0]!, pt(o.center[0]))), sq(sub(q[1]!, pt(o.center[1]))))[1] < mul(pt(o.radius), pt(o.radius))[0];
}

/** Pave the fixture's driver box. Cells come out in depth-first key order (root cells x fastest, then children 0…7). */
export function pave3(f: Pave3Fixture, request: Pave3Request | null = null): Pave3Answer {
  const problem = pave3Problem(f);
  const n = f.obstacles.length;
  const cells: Pave3Cell[] = [];
  if (!problem) {
    type Job = { key: CellKey; axes: (readonly [number, number, number, number] | undefined)[] };
    const [nx, ny, nz] = f.grid;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const stack: Job[] = [{ key: [0, i, j, k], axes: new Array(n).fill(undefined) }];
      const done = cells;
      while (stack.length) {
        const { key, axes } = stack.pop()!;
        const box = cellBox(f, key), S = swept(f, box);
        let blocked: Pave3Cell | null = null, open = false;
        const mine = axes.slice();
        for (let o = 0; o < n && !blocked; o++) {
          if (mine[o]) continue;
          const ob = f.obstacles[o]!, a = separator(S, ob);
          if (a) { mine[o] = [o, a[0], a[1], a[2]]; continue; }
          const p = contactPoint(f, box, ob);
          if (p) blocked = { key, verdict: "blocked", contact: [o, p[0], p[1], p[2]] };
          else open = true;
        }
        if (blocked) done.push(blocked);
        else if (!open) done.push({ key, verdict: "clear", axes: mine as (readonly [number, number, number, number])[] });
        else if (key[0] >= f.maxLevel) done.push({ key, verdict: "undecided" });
        else {
          const [L, a, b, c] = key;
          for (let m = 7; m >= 0; m--) stack.push({ key: [L + 1, 2 * a + (m & 1), 2 * b + ((m >> 1) & 1), 2 * c + ((m >> 2) & 1)], axes: mine });
        }
      }
    }
  }
  const count = { clear: 0, blocked: 0, undecided: 0 };
  for (const c of cells) count[c.verdict]++;
  const row = problem || !request ? null : envelopeRow(f, cells, request);
  const body = {
    schema: "mutiny.pave3/1" as const, kind: "gantry-box" as const, inputs: f, inputsDigest: sha(f), cells, request: problem ? null : request, row, count, assumes: PAVE3_ASSUMES,
  };
  const witness: Pave3Witness = { ...body, digest: sha(body) };
  const verdict = problem ? "not_proven" : count.blocked ? "blocked" : count.undecided ? "not_proven" : "clear";
  const stop = problem ? `inputs: ${problem}` : count.undecided ? `finest level ${f.maxLevel} reached with ${count.undecided} cell(s) undecided` : "every cell decided";
  return problem ? { verdict, stop, witness, problem } : { verdict, stop, witness };
}

/**
 * The envelope row. short: a blocked cell surely meets the envelope (closed), so some requested setting is in
 * contact. met: the envelope lies in the driver box and every cell whose box may meet the envelope's interior is
 * clear. not_proven: otherwise.
 */
export function envelopeRow(f: Pave3Fixture, cells: readonly Pave3Cell[], e: Pave3Request): Pave3Row {
  const R = (status: RowStatus, cs: number[], covering: number, reason: string): Pave3Row =>
    ({ id: "envelope-clear", requirement: "every setting in the requested envelope keeps the hook block clear", status, witness: { cells: cs, covering, reason } });
  const E = [e.x, e.y, e.z], D = [f.drivers.x, f.drivers.y, f.drivers.z];
  if (!E.every((r) => r.every(Number.isFinite) && r[0] < r[1])) return R("not_proven", [], 0, "the envelope is not a box low < high");
  const touching: number[] = [];
  for (const [ci, c] of cells.entries()) {
    if (c.verdict === "blocked") {
      const inner = cellInner(f, c.key);
      if (inner.every((b, d) => b[0] <= E[d]![1] && E[d]![0] <= b[1])) return R("short", [ci], 0, "a blocked cell meets the envelope: the hook is in contact there");
    }
    const outer = cellBox(f, c.key);
    if (outer.every((b, d) => b[0] < E[d]![1] && E[d]![0] < b[1])) touching.push(ci);
  }
  if (!E.every((r, d) => r[0] >= D[d]![0] && r[1] <= D[d]![1])) return R("not_proven", [], 0, "the envelope reaches outside the paved driver box");
  const open = touching.filter((ci) => cells[ci]!.verdict !== "clear");
  if (open.length) return R("not_proven", open, touching.length - open.length, `${open.length} undecided cell(s) meet the envelope`);
  return R("met", [], touching.length, "every cell that meets the envelope is clear");
}
