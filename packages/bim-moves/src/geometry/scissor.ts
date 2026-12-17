// SPDX-License-Identifier: Apache-2.0
/**
 * An n-stage scissor lift lowered from a raised pose toward its fold stop (corpus rows M086, M087's lift, M129,
 * M281's lift, M334). scissor-witness.ts re-derives every cell, the stop, the rows and the verdict without importing
 * this file.
 *
 * The overconstraint. A real lift repeats one loop many times: n stages of two crossed arms, and two side packs tied
 * by cross tubes. One pack, in maximal coordinates (chain.ts's form), is square: 2n arms, a base slider, a top slider
 * and the deck are 6n + 9 unknowns against 6n + 8 joint rows and the driver. The second pack repeats every joint row
 * on the same bodies (the cross tubes make the twin arms one body in the plane), so the stacked system has 6n + 8
 * redundant rows: its Jacobian is rank-deficient by design, and Krawczyk on it cannot close. We do not solve it. We
 * reduce it, and say what the reduction rests on:
 *   Lemma (stage equality). Two arms of equal length L pinned at their mid-lengths form a symmetric X: with arm A
 *   from (0, 0) at angle θ and arm B from (s, 0) at angle φ, the mid-points meet iff φ = θ and s = L·cos θ. So a
 *   stage's top pin spacing equals its bottom one, L·cos θ, and the next stage's angle θ' has cos θ' = cos θ. While
 *   θ' ∈ (0°, 90°), cos is one-to-one there and θ' = θ. Every stage then stands at the driven stage's angle.
 *   Each cell proves 0 < t < 1 (t = tan(θ/2), so θ ∈ (0°, 90°)): the lemma's root is the unique one there. At θ = 0
 *   (arms flat) cos θ' = 1 has the double root θ' = ±0: the stages above may fold either way, and the root is not
 *   unique. That is the singular pose, and a stop exactly there is Not proven.
 * Assumed, not proven (the assumes list): identical stages with mid-length centre pins, rigid arms and pins with no
 * play, twin packs that move together, one plane.
 *
 * The reduced system has one unknown, and it is explicit: every pose is a rational function of t = tan(θ/2),
 *   sin θ = 2t/(1 + t²),  cos θ = (1 − t²)/(1 + t²),
 *   deck top     H = b + n·L·sin θ + d                 (b the base pins' height, d the deck above the top pins)
 *   slide        s = L·cos θ                            (the moving pins' x from the fixed pin column)
 *   ram          r = |P(θ) − Q|, P = a·(cos θ, sin θ) + c·(−sin θ, cos θ) on the arm hinged at the fixed base pin,
 *                r² = A0 − 2(cos θ·u + sin θ·v),  A0 = a² + c² + |Q|²,  u = a·Qx + c·Qz,  v = a·Qz − c·Qx
 *   screw        the base slider's position s itself.
 * No Krawczyk: what a cell proves is that the drive is strictly monotone in θ over it (dr/dθ = (sin θ·u − cos θ·v)/r,
 * ds/dθ = −L·sin θ, the same sign in every cell), so the drive names the pose, and that 0 < t < 1. This is the
 * reparametrised (arm-angle) form: the drive-parametrised form (cells in ram length or slider travel, the pose solved
 * by Krawczyk, as chain.ts does) loses contraction near the fold, where dθ/ds → ∞: the height-per-drive gain
 * dH/dD = n·L·cos θ/(dD/dθ) blows up for a screw (−n·cot θ) and for a ram whose line passes the base pin at the fold.
 *
 * The walk. Cells of the declared resolution (degrees) from the raised pose down to the stop, each split (up to 14
 * times) where it cannot be decided. Per cell, in order: the drive's slope has the walk's sign (else drive-toggle);
 * the drive at both edges is inside its range (a ram's [closed, closed + stroke], a screw's [min, max]); every deck
 * piece and the arms' box are clear of every obstacle by more than 1e-6 mm. A stop cell witnesses at its lower edge
 * (a pose the lift must pass): the drive outside its range there (drive-limit: the travel ends inside the cell, the
 * row is short), or a deck piece or an arm pin strictly inside an obstacle there (contact: Blocked).
 * The approach to a stop at the singular pose (stop 0°): the last cell [0, t] is halved, [t/2, t] proven, again and
 * again, until the drive at t/2 cannot be told from the drive at 0 in the stored arithmetic; the gap left is reported
 * in degrees and in mm of deck height (`closest`).
 *
 * Stored numbers. No engine trig anywhere: t's edges come from the declared degrees through spatial-schema.ts's
 * portable trig (+ − × ÷ only), every other number from t by + − × ÷ and √ (IEEE 754 rounds those alike on every
 * engine), outward-rounded (interval.ts), then widened by 2^-46 of their terms' magnitude so a reader's own
 * enclosures, rounded differently, fit inside. The digest hashes the declared fixture and these stored numbers.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { ONE, add, mul, pt, recip, sqrtI, sub, type I } from "./interval";
import type { Assumption, MoveVerdict, RequirementStatus } from "./moves-answer";
import { portableAtan, portableSinCosDeg } from "./spatial-schema";

export const SCISSOR_SCHEMA = "mutiny.scissor/1";
export const SCISSOR_ARITHMETIC = "t = tan(θ/2) from portable trig; + − × ÷ √ outward-rounded (Rump), stored widened by 2^-46 of the terms";

export type ScissorP2 = readonly [number, number];
/** A box in the lift's plane, mm: x along the lift, z up. Deck pieces are relative to the deck top over the fixed pin column. */
export interface ScissorBox { readonly id: string; readonly x: readonly [number, number]; readonly z: readonly [number, number] }
export type ScissorDrive =
  /** A hydraulic ram from `base` (on the base frame, mm from the fixed base pin) to a pin on the arm hinged at that pin,
   * `along` the arm from it and `off` square to it (up when the arm lies flat). Its length runs closed → closed + stroke. */
  | { readonly kind: "ram"; readonly base: ScissorP2; readonly arm: { readonly along: number; readonly off: number }; readonly closed: number; readonly stroke: number }
  /** A lead screw driving the base slider: the moving pins' x from the fixed pin column, within [min, max]. */
  | { readonly kind: "screw"; readonly min: number; readonly max: number };
export interface ScissorFixture {
  /** n, an integer 1..8. */
  readonly stages: number;
  /** L, every arm, pin to pin; the centre pin at mid-length. */
  readonly armLength: number;
  /** The arms' section depth, mm: the arms' box is grown by half of it. */
  readonly armDepth: number;
  /** b: the base pins' height above the floor. */
  readonly baseHeight: number;
  /** d: the deck top above the top pins. */
  readonly deckOffset: number;
  /** The fixed pin column's x in the world. */
  readonly at: number;
  readonly drive: ScissorDrive;
  /** The raised pose (start) and the fold stop (end), degrees of arm from horizontal: 0 ≤ stop < raised ≤ 89. */
  readonly raised: number;
  readonly stop: number;
  /** A requirement: the deck top comes down to this height or lower (mm). */
  readonly stowMax?: number;
  readonly deck: readonly ScissorBox[];
  readonly obstacles: readonly ScissorBox[];
  /** The largest cell, degrees. */
  readonly resolution: number;
}

/** One pose, at t = tan(θ/2) exactly. */
export interface ScissorPoint {
  readonly t: number;
  readonly deg: I;
  readonly sin: I;
  readonly cos: I;
  /** Deck top, mm. */
  readonly height: I;
  /** The moving pins' x from the fixed column (L·cos θ). */
  readonly slide: I;
  /** One stage's height (L·sin θ). */
  readonly rise: I;
  /** Ram length or screw position, mm. */
  readonly drive: I;
}
/** A cell of poses t ∈ [t0, t1]: each band holds every pose's value (hulls of the edges: each is monotone in t). */
export interface ScissorCell {
  readonly t: I;
  readonly deg: I;
  readonly sin: I;
  readonly cos: I;
  readonly height: I;
  readonly slide: I;
  readonly rise: I;
  /** The drive over the cell: the hull of its edges, a band of every pose's drive once the slope's sign is proven. */
  readonly drive: I;
  /** dDrive/dθ, mm per radian; null where it is unbounded (a ram length that may reach 0). */
  readonly slope: I | null;
  /** dH/dDrive, mm of deck per mm of drive; null where the slope may be 0. */
  readonly gain: I | null;
}
export type ScissorStop =
  | "certified" | "drive-limit" | "contact" | "contact-possible" | "drive-limit-unresolved" | "drive-toggle"
  | "start-out-of-range" | "singular-stop" | "fixture-invalid";
export interface ScissorStopCell extends ScissorCell {
  /** The witness pose: the cell's lower edge (for singular-stop, the next halving point). */
  readonly at: ScissorPoint;
  /** start-out-of-range: the start pose. */
  readonly top?: ScissorPoint;
  /** contact / contact-possible: the deck piece ("arms" for the arms) and the obstacle. */
  readonly clash?: { readonly piece: string; readonly obstacle: string };
}
export interface ScissorRow {
  readonly id: "reaches-folded-stop" | "stow-height";
  readonly requirement: string;
  readonly unit: string;
  readonly required: number;
  /** null: unbounded or unknown that way. */
  readonly achieved: readonly [number | null, number | null];
  readonly status: RequirementStatus;
  /** short: a lower bound on how far the lift stays above the stop (degrees) or above the required height (mm). */
  readonly shortfall: { readonly deg: number; readonly mm: number } | null;
}
export interface ScissorClaims {
  readonly verdict: MoveVerdict;
  readonly stop: ScissorStop;
  /** Degrees of arm angle, from raised down to the stop. */
  readonly requested: { readonly deg: readonly [number, number] };
  /** The verified poses t ∈ [low.t, start] (every one clear and driven), or null when none is. */
  readonly verified: { readonly start: number; readonly low: ScissorPoint } | null;
  /** The pose at the stop (t at the stop's lower enclosure, 0 for a stop at 0°). */
  readonly stopPose: ScissorPoint | null;
  readonly stopCell: ScissorStopCell | null;
  /** Upper bounds on the verified range's distance from the stop: degrees and mm of deck height. */
  readonly closest: { readonly deg: number; readonly mm: number } | null;
  /** The overconstraint: one pack's maximal coordinates, the twin packs' stacked rows, the redundant rows. */
  readonly reduction: { readonly unknowns: number; readonly rows: number; readonly redundant: number; readonly reduced: "t = tan(θ/2), every pose explicit" };
  readonly rows: readonly ScissorRow[];
}
export interface ScissorWitness {
  readonly schema: typeof SCISSOR_SCHEMA;
  readonly arithmetic: typeof SCISSOR_ARITHMETIC;
  readonly fixture: ScissorFixture;
  readonly cells: readonly ScissorCell[];
  readonly claims: ScissorClaims;
  readonly assumes: readonly Assumption[];
  readonly digest: string;
}
export interface ScissorAnswer extends ScissorClaims {
  readonly kind: "scissor";
  readonly cells: readonly ScissorCell[];
  /** How many halvings the approach to a singular stop took (0 otherwise). */
  readonly halvings: number;
  readonly assumes: readonly Assumption[];
  readonly witness: ScissorWitness;
}

export const SCISSOR_ASSUMES: readonly Assumption[] = [
  { id: "scissor-identical-stages", statement: "Every stage has the same two arms, length L pin to pin, crossed at a centre pin at mid-length: by the stage-equality lemma each stage then stands at the driven stage's angle while that angle is in (0°, 90°)." },
  { id: "scissor-rigid-pins", statement: "Arms and pins are rigid with no play: no pin clearance, arm bending or roller slop is in any band." },
  { id: "scissor-twin-packs", statement: "The two side packs, tied by cross tubes, move together as one pack in the plane; their repeated joint rows are redundant, not conflicting (the reduction does not solve them)." },
  { id: "scissor-planar", statement: "The lift, its deck pieces and the obstacles lie in one plane (x along the lift, z up), each a box; the arms are checked as one box grown by half their depth, the ram and cross tubes are not checked." },
  { id: "scissor-quasi-static", statement: "Kinematics only: the ram's or screw's force, the arms' strength and the lift's stability are not checked." },
];

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
export const scissorDigest = (w: Omit<ScissorWitness, "digest">) => sha(w);

// ---------------------------------------------------------------- stored numbers
const PAD = 2 ** -46, TINY = 2 ** -1000, MAX_DEPTH = 14, MAX_HALVINGS = 1100;
/** Clash margin, mm: the solver's decisions keep this much room, so a reader rounding differently decides the same. */
const MARGIN = 1e-6;
/** Widen outward by 2^-46 of the value's magnitude plus `scale`: room for a reader's own rounding. */
function keep(x: I, scale = 0): I {
  return [x[0] - (PAD * (Math.abs(x[0]) + scale) + TINY), x[1] + (PAD * (Math.abs(x[1]) + scale) + TINY)];
}
const div = (a: I, b: I) => mul(a, recip(b));
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const fin = (x: I) => Number.isFinite(x[0]) && Number.isFinite(x[1]);
/** Plain-float bounds of a stored difference, nudged outward; the reader computes the same expressions bit for bit. */
const up = (x: number) => x + Math.abs(x) * 2 ** -40 + TINY;
const down = (x: number) => x - Math.abs(x) * 2 ** -40 - TINY;

export function scissorFixtureProblem(f: ScissorFixture): string | null {
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const box = (b: ScissorBox) => !!b && typeof b.id === "string" && Array.isArray(b.x) && Array.isArray(b.z) && num(b.x[0]) && num(b.x[1]) && num(b.z[0]) && num(b.z[1]) && b.x[0] < b.x[1] && b.z[0] < b.z[1];
  if (!f || typeof f !== "object") return "no fixture";
  if (!(Number.isInteger(f.stages) && f.stages >= 1 && f.stages <= 8)) return "stages must be an integer 1..8";
  if (![f.armLength, f.armDepth, f.baseHeight, f.deckOffset, f.at, f.raised, f.stop, f.resolution].every(num)) return "every dimension must be finite";
  if (!(f.armLength > 0 && f.armDepth >= 0 && f.armDepth < f.armLength)) return "the arm must be longer than 0 and than its depth";
  if (!(f.raised > 0 && f.raised <= 89 && f.stop >= 0 && f.stop < f.raised)) return "need 0 ≤ stop < raised ≤ 89°";
  if (!(f.resolution > 0 && (f.raised - f.stop) / f.resolution <= 4000)) return "the resolution must be above 0 and give at most 4000 cells";
  if (f.stowMax !== undefined && !num(f.stowMax)) return "stowMax must be finite";
  const d = f.drive;
  if (!d || (d.kind !== "ram" && d.kind !== "screw")) return "the drive must be a ram or a screw";
  if (d.kind === "ram") {
    if (!(Array.isArray(d.base) && num(d.base[0]) && num(d.base[1]) && d.arm && num(d.arm.along) && num(d.arm.off) && num(d.closed) && num(d.stroke))) return "the ram's pins, closed length and stroke must be finite";
    if (!(d.arm.along >= 0 && d.arm.along <= f.armLength && Math.abs(d.arm.off) <= f.armLength && d.closed > 0 && d.stroke > 0)) return "the ram's arm pin must be on the arm, its closed length and stroke above 0";
  } else if (!(num(d.min) && num(d.max) && d.min < d.max)) return "the screw's travel must be finite with min < max";
  if (!Array.isArray(f.deck) || !Array.isArray(f.obstacles) || f.deck.length > 40 || f.obstacles.length > 40) return "at most 40 deck pieces and 40 obstacles";
  if (![...f.deck, ...f.obstacles].every(box)) return "every box needs an id and x0 < x1, z0 < z1";
  return null;
}

/** tan(θ/2) of a declared angle, portable (+ − × ÷ only). */
export function scissorTanHalf(deg: number): number {
  const [s, c] = portableSinCosDeg(deg / 2);
  return s / c;
}
/** The base cell edges in t, raised → stop: the first widened up past the raised pose, the last down past the stop (0 at 0°). */
export function scissorEdges(f: ScissorFixture): number[] {
  const k = Math.ceil((f.raised - f.stop) / f.resolution), e = [scissorTanHalf(f.raised) * (1 + 2 ** -40)];
  for (let i = 1; i < k; i++) {
    const t = scissorTanHalf(f.raised - i * f.resolution);
    if (t < e.at(-1)!) e.push(t);
  }
  const end = f.stop === 0 ? 0 : scissorTanHalf(f.stop) * (1 - 2 ** -40);
  while (e.length > 1 && !(e.at(-1)! > end)) e.pop();
  e.push(end);
  return e;
}

interface Geo { n: number; L: number; nL: I; bd: I; A0: I; u: I; v: I; scaleR2: number; ram: boolean; lo: number; hi: number }
function geometry(f: ScissorFixture): Geo {
  const d = f.drive, n = f.stages, L = f.armLength, nL = mul(pt(n), pt(L)), bd = add(pt(f.baseHeight), pt(f.deckOffset));
  if (d.kind === "screw") return { n, L, nL, bd, A0: pt(0), u: pt(0), v: pt(0), scaleR2: 0, ram: false, lo: d.min, hi: d.max };
  const a = pt(d.arm.along), c = pt(d.arm.off), qx = pt(d.base[0]), qz = pt(d.base[1]);
  const A0 = add(add(mul(a, a), mul(c, c)), add(mul(qx, qx), mul(qz, qz)));
  const u = add(mul(a, qx), mul(c, qz)), v = sub(mul(a, qz), mul(c, qx));
  return { n, L, nL, bd, A0, u, v, scaleR2: A0[1] + 2 * (Math.abs(u[0]) + Math.abs(u[1]) + Math.abs(v[0]) + Math.abs(v[1])), ram: true, lo: d.closed, hi: d.closed + d.stroke };
}
/** The ram's length from sin θ and cos θ bands (r² is linear in them). */
function ramOf(g: Geo, sin: I, cos: I): I {
  const r2 = sub(g.A0, mul(pt(2), add(mul(cos, g.u), mul(sin, g.v)))), r = sqrtI(r2);
  return keep(r, g.scaleR2 / Math.max(r[0], 1e-300));
}
export function scissorPoint(f: ScissorFixture, g: Geo, t: number): ScissorPoint {
  const tt = pt(t), t2 = mul(tt, tt), den = add(ONE, t2);
  const sin = keep(div(mul(pt(2), tt), den)), cos = keep(div(sub(ONE, t2), den));
  const height = keep(add(g.bd, mul(g.nL, sin)), Math.abs(f.baseHeight) + Math.abs(f.deckOffset)), slide = keep(mul(pt(g.L), cos)), rise = keep(mul(pt(g.L), sin));
  const drive = g.ram ? ramOf(g, sin, cos) : slide;
  const a = portableAtan(t) * (360 / Math.PI);
  return { t, deg: keep([a, a]), sin, cos, height, slide, rise, drive };
}
function cellOf(g: Geo, lo: ScissorPoint, hi: ScissorPoint): ScissorCell {
  const sin = hull(lo.sin, hi.sin), cos = hull(lo.cos, hi.cos);
  let slope: I;
  if (g.ram) {
    const r = ramOf(g, sin, cos), num = sub(mul(sin, g.u), mul(cos, g.v));
    slope = keep(div(num, r), (sin[1] * Math.max(Math.abs(g.u[0]), Math.abs(g.u[1])) + cos[1] * Math.max(Math.abs(g.v[0]), Math.abs(g.v[1]))) / Math.max(r[0], 1e-300));
  } else slope = keep(mul(pt(-g.L), sin));
  const okSlope = fin(slope), gain = okSlope && (slope[0] > 0 || slope[1] < 0) ? keep(div(mul(g.nL, cos), slope)) : null;
  return {
    t: [lo.t, hi.t], deg: hull(lo.deg, hi.deg), sin, cos, height: hull(lo.height, hi.height), slide: hull(lo.slide, hi.slide), rise: hull(lo.rise, hi.rise),
    drive: hull(lo.drive, hi.drive), slope: okSlope ? slope : null, gain: gain && fin(gain) ? gain : null,
  };
}

// ---------------------------------------------------------------- clearance and contact
type Bands = Pick<ScissorCell, "height" | "slide" | "rise">;
/** The world box of each piece over the bands: the deck pieces, then the arms. */
function piecesOf(f: ScissorFixture, b: Bands): { id: string; x: I; z: I }[] {
  const at = pt(f.at), half = pt(f.armDepth / 2);
  const ps = f.deck.map((p) => ({ id: p.id, x: add(at, [p.x[0], p.x[1]]), z: add(b.height, [p.z[0], p.z[1]]) }));
  const top = add(pt(f.baseHeight), mul(pt(f.stages), b.rise));
  ps.push({ id: "arms", x: [sub(at, half)[0], add(add(at, b.slide), half)[1]], z: [sub(pt(f.baseHeight), half)[0], add(top, half)[1]] });
  return ps;
}
/** Every piece clear of every obstacle by more than the margin, or the first pair that is not. */
function clashOf(f: ScissorFixture, b: Bands): { piece: string; obstacle: string } | null {
  for (const p of piecesOf(f, b)) for (const o of f.obstacles) {
    const gap = Math.max(sub(pt(o.x[0]), p.x)[0], sub(p.x, pt(o.x[1]))[0], sub(pt(o.z[0]), p.z)[0], sub(p.z, pt(o.z[1]))[0]);
    if (!(gap > MARGIN)) return { piece: p.id, obstacle: o.id };
  }
  return null;
}
/** Whether, at one pose, the named piece (a deck piece, or "arms": any arm pin) is strictly inside the obstacle by more than the margin. */
function contactAt(f: ScissorFixture, p: ScissorPoint, piece: string, obstacle: string): boolean {
  const o = f.obstacles.find((x) => x.id === obstacle);
  if (!o) return false;
  const inside = (x: I, z: I, w: I, h: I) => Math.min(sub(x, pt(o.x[0]))[0], sub(pt(o.x[1]), w)[0], sub(z, pt(o.z[0]))[0], sub(pt(o.z[1]), h)[0]) > MARGIN;
  if (piece !== "arms") {
    const d = f.deck.find((x) => x.id === piece);
    if (!d) return false;
    const at = pt(f.at);
    // The piece's inner box at this pose (its lowest top, its highest bottom) overlaps the obstacle's interior.
    const x0 = add(at, pt(d.x[0])), x1 = add(at, pt(d.x[1])), z0 = add(p.height, pt(d.z[0])), z1 = add(p.height, pt(d.z[1]));
    return Math.min(sub(x1, pt(o.x[0]))[0], sub(pt(o.x[1]), x0)[0], sub(z1, pt(o.z[0]))[0], sub(pt(o.z[1]), z0)[0]) > MARGIN;
  }
  for (let k = 0; k <= f.stages; k++) {
    const z = add(pt(f.baseHeight), mul(pt(k), p.rise));
    for (const x of [pt(f.at), add(pt(f.at), p.slide)]) if (inside(x, z, x, z)) return true;
    if (k > 0) {
      const zc = add(pt(f.baseHeight), mul(pt(k - 0.5), p.rise)), xc = add(pt(f.at), mul(pt(0.5), p.slide));
      if (inside(xc, zc, xc, zc)) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- the walk
const within = (x: I, lo: number, hi: number) => x[0] >= lo && x[1] <= hi;
const outside = (x: I, lo: number, hi: number) => x[1] < lo || x[0] > hi;
const overlaps = (a: I, b: I) => !(a[0] > b[1] || a[1] < b[0]);

interface Walk { cells: ScissorCell[]; stop: ScissorStop; stopCell: ScissorStopCell | null; halvings: number }

function walk(f: ScissorFixture, g: Geo): Walk {
  const edges = scissorEdges(f), cells: ScissorCell[] = [], tEnd = edges.at(-1)!;
  let sign = 0, halvings = 0;
  const point = (t: number) => scissorPoint(f, g, t);
  type Halt = { stop: ScissorStop; cell: ScissorStopCell };
  /** Prove [lo, hi] (split where undecided): pushes verified cells, returns the stop if one is found. */
  function prove(lo: ScissorPoint, hi: ScissorPoint, depth: number): Halt | null {
    const c = cellOf(g, lo, hi), split = depth < MAX_DEPTH;
    const halve = () => { const m = point((lo.t + hi.t) / 2); return prove(m, hi, depth + 1) ?? prove(lo, m, depth + 1); };
    const at = (stop: ScissorStop, extra: Partial<ScissorStopCell> = {}): Halt => ({ stop, cell: { ...c, at: lo, ...extra } });
    // 1. The drive is strictly monotone over the cell, the walk's way.
    const s = c.slope && c.slope[0] > 0 ? 1 : c.slope && c.slope[1] < 0 ? -1 : 0;
    if (s === 0 || (sign !== 0 && s !== sign)) return split && s === 0 ? halve() : at("drive-toggle");
    // 2. The drive in its range at both edges.
    if (!cells.length && !within(hi.drive, g.lo, g.hi)) return at("start-out-of-range", { top: hi });
    if (!within(lo.drive, g.lo, g.hi)) {
      if (split) return halve();
      // A witness only at a pose the lift is asked to reach: never the stop's own lower enclosure.
      if (!outside(lo.drive, g.lo, g.hi) || (lo.t === tEnd && f.stop > 0)) return at("drive-limit-unresolved");
      return clashOf(f, c) ? at("contact-possible", { clash: clashOf(f, c)! }) : at("drive-limit");
    }
    // 3. Every piece clear of every obstacle.
    const k = clashOf(f, c);
    if (k) {
      if (split) return halve();
      const witnessed = !(lo.t === tEnd && f.stop > 0) && contactAt(f, lo, k.piece, k.obstacle);
      return at(witnessed ? "contact" : "contact-possible", { clash: k });
    }
    sign = s;
    cells.push(c);
    return null;
  }
  for (let i = 0; i + 1 < edges.length; i++) {
    const hi = point(edges[i]!);
    if (edges[i + 1]! > 0) {
      const h = prove(point(edges[i + 1]!), hi, 0);
      if (h) return { cells, stop: h.stop, stopCell: h.cell, halvings };
      continue;
    }
    // The last cell reaches the singular pose (stop 0°): halve toward it while the drive still tells t/2 from 0.
    const zero = point(0);
    let top = hi;
    for (;;) {
      const mid = point(top.t / 2);
      if (halvings >= MAX_HALVINGS || overlaps(mid.drive, zero.drive)) return { cells, stop: "singular-stop", stopCell: { ...cellOf(g, zero, top), at: mid }, halvings };
      const h = prove(mid, top, 0);
      if (h) return { cells, stop: h.stop, stopCell: h.cell, halvings };
      halvings++;
      top = mid;
    }
  }
  return { cells, stop: "certified", stopCell: null, halvings };
}

export const scissorVerdict = (stop: ScissorStop): MoveVerdict => (stop === "certified" || stop === "drive-limit" ? "clear" : stop === "contact" ? "blocked" : "not_proven");

/** The rows, from the stored numbers alone (the reader computes the same expressions). */
export function scissorRows(f: ScissorFixture, stop: ScissorStop, low: ScissorPoint | null, stopPose: ScissorPoint | null, sc: ScissorStopCell | null): ScissorRow[] {
  const ended = stop === "drive-limit" || stop === "contact";
  const rows: ScissorRow[] = [];
  const reach: ScissorRow = stop === "certified" && low
    ? { id: "reaches-folded-stop", requirement: `The lift folds from ${f.raised}° to its fold stop at ${f.stop}°`, unit: "deg", required: f.stop, achieved: [low.deg[0], low.deg[1]], status: "met", shortfall: null }
    : ended && sc && stopPose
      ? { id: "reaches-folded-stop", requirement: `The lift folds from ${f.raised}° to its fold stop at ${f.stop}°`, unit: "deg", required: f.stop, achieved: [sc.at.deg[0], sc.deg[1]], status: "short", shortfall: { deg: down(sc.at.deg[0] - f.stop), mm: down(sc.at.height[0] - stopPose.height[1]) } }
      : { id: "reaches-folded-stop", requirement: `The lift folds from ${f.raised}° to its fold stop at ${f.stop}°`, unit: "deg", required: f.stop, achieved: [null, low ? low.deg[1] : null], status: "not_proven", shortfall: null };
  rows.push(reach);
  if (f.stowMax !== undefined) {
    const X = f.stowMax, req = `The deck top comes down to ${X} mm or lower`;
    if (low && low.height[1] <= X) rows.push({ id: "stow-height", requirement: req, unit: "mm", required: X, achieved: [low.height[0], low.height[1]], status: "met", shortfall: null });
    else if (stop === "certified" && low && low.height[0] > X) rows.push({ id: "stow-height", requirement: req, unit: "mm", required: X, achieved: [low.height[0], low.height[1]], status: "short", shortfall: { deg: 0, mm: down(low.height[0] - X) } });
    else if (ended && sc && sc.at.height[0] > X) rows.push({ id: "stow-height", requirement: req, unit: "mm", required: X, achieved: [sc.at.height[0], sc.height[1]], status: "short", shortfall: { deg: 0, mm: down(sc.at.height[0] - X) } });
    else rows.push({ id: "stow-height", requirement: req, unit: "mm", required: X, achieved: [null, low ? low.height[1] : null], status: "not_proven", shortfall: null });
  }
  return rows;
}

/** One pack's maximal coordinates and the twin packs' stacked rows (the counts in the file's header). */
export const scissorReduction = (n: number): ScissorClaims["reduction"] => ({ unknowns: 6 * n + 9, rows: 2 * (6 * n + 8) + 1, redundant: 6 * n + 8, reduced: "t = tan(θ/2), every pose explicit" });

/** Prove the lowering of a scissor lift from its raised pose to its fold stop. */
export function checkScissor(f: ScissorFixture): ScissorAnswer {
  const problem = scissorFixtureProblem(f), ok = !problem;
  const requested = { deg: [ok ? f.stop : 0, ok ? f.raised : 0] as const };
  const g = ok ? geometry(f) : null;
  const w: Walk = g ? walk(f, g) : { cells: [], stop: "fixture-invalid", stopCell: null, halvings: 0 };
  const edges = g ? scissorEdges(f) : [];
  const last = w.cells.at(-1), low = g && last ? scissorPoint(f, g, last.t[0]) : null;
  const stopPose = g ? scissorPoint(f, g, edges.at(-1)!) : null;
  const closest = low && stopPose ? { deg: up(low.deg[1] - f.stop), mm: up(low.height[1] - stopPose.height[0]) } : null;
  const claims: ScissorClaims = {
    verdict: scissorVerdict(w.stop), stop: w.stop, requested, verified: low ? { start: w.cells[0]!.t[1], low } : null, stopPose, stopCell: w.stopCell, closest,
    reduction: scissorReduction(ok ? f.stages : 0), rows: ok ? scissorRows(f, w.stop, low, stopPose, w.stopCell) : [],
  };
  const body: Omit<ScissorWitness, "digest"> = { schema: SCISSOR_SCHEMA, arithmetic: SCISSOR_ARITHMETIC, fixture: f, cells: w.cells, claims, assumes: SCISSOR_ASSUMES };
  return { kind: "scissor", ...claims, cells: w.cells, halvings: w.halvings, assumes: SCISSOR_ASSUMES, witness: { ...body, digest: scissorDigest(body) } };
}

/** Whether an answer was proven for this fixture: a fixture changed after the check makes it stale. */
export const scissorCurrent = (answer: ScissorAnswer, f: ScissorFixture) => canonicalJson(answer.witness.fixture) === canonicalJson(f);

/** The toy's fixture (№ 65): a three-stage lift beside a mezzanine edge, lowered from 54° to its stop blocks at 3.5°. */
export const SCISSOR_BASE: ScissorFixture = {
  stages: 3, armLength: 1400, armDepth: 80, baseHeight: 300, deckOffset: 120, at: 0,
  drive: { kind: "ram", base: [1250, -40], arm: { along: 600, off: 40 }, closed: 650, stroke: 440 },
  raised: 54, stop: 3.5, stowMax: 700, resolution: 0.5,
  deck: [
    { id: "deck", x: [-150, 2300], z: [-120, 0] },
    { id: "guardrail", x: [-150, -100], z: [0, 1100] },
    { id: "gate", x: [2250, 2300], z: [0, 1100] },
  ],
  obstacles: [
    { id: "mezzanine-beam", x: [2350, 2650], z: [3200, 3600] },
    { id: "mezzanine-floor", x: [2650, 6000], z: [3450, 3600] },
    { id: "column", x: [-900, -600], z: [0, 6000] },
  ],
};
/** stows: met. short-ram: the ram closes before the stop (short). clips-beam: the gate swung out over the beam (Blocked). singular: a stop at 0°, arms flat (not proven). */
export const SCISSOR_PRESETS: Readonly<Record<"stows" | "short-ram" | "clips-beam" | "singular", Partial<ScissorFixture>>> = {
  stows: {},
  "short-ram": { drive: { kind: "ram", base: [1250, -40], arm: { along: 600, off: 40 }, closed: 720, stroke: 380 } },
  "clips-beam": { deck: [{ id: "deck", x: [-150, 2300], z: [-120, 0] }, { id: "guardrail", x: [-150, -100], z: [0, 1100] }, { id: "gate", x: [2300, 2420], z: [-150, 1100] }] },
  singular: { stop: 0, stowMax: 420 },
};
