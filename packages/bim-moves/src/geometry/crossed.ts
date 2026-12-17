// SPDX-License-Identifier: Apache-2.0
/**
 * 3D tier "M": several bodies turning on fixed axes in different world planes in one move, coupled by ratio rows
 * and closed-form rows (PLAN-3D-JOINTS-2026-12-14.md; REVIEW-3D-JOINTS-ADVERSARIAL §D, §F.3, §3 rounds 4–5).
 *
 * Bodies: each turns on a fixed axis (a point and a direction, crossed or skewed freely), its angle θ in degrees,
 * its frame (d̂, ê₁, ê₂) from the axis and a reference vector (ê₁ the reference with its d̂ part removed, ê₂ = d̂ × ê₁).
 * One body is the driver; its angle runs from `from` to `to`.
 *
 * Rows, each bringing in one new body (the child) from one already solved (the parent):
 *   ratio  θ_to = ratio·θ_from + offset              bevel gears (ratio −1 or any), worm (1/teeth), any fixed ratio.
 *   hooke  cos β·sin(θi − ψ)·cos(θo − ψ) − cos(θi − ψ)·sin(θo − ψ) = 0, i.e. tan(θo − ψ) = cos β·tan(θi − ψ):
 *          a Cardan joint, β the angle between the two axes (read from the axes, never declared), ψ the yoke phase.
 *          ∂/∂θo = −(π/180)(cos β sin sin + cos cos) ≠ 0 for β < 90°; at 90° it vanishes. β ≥ 75° refuses
 *          ("beta-near-90": Not proven, no travel), so a near-square joint never reads Clear.
 *          A double Cardan is two hooke rows; written in phase (the second with its input on the far shaft and ψ = 0)
 *          the far shaft turns exactly with the near one. A misassembled one is the same rows with ψ ≠ 0.
 *
 * Solve: per segment [t0, t1] of the driver, per child in order, a scalar parametric Krawczyk on its row with the
 * parent's enclosure as the parameter: K = m − y·G(m, P) + (1 − y·∂G/∂x(X, P))(X − m) ⊂ int X proves, for every
 * driver value in the segment, one child root in X. A second, narrow Krawczyk at the midpoint gives the mid box.
 * The float continuation follows the root by Newton from the last one, never by atan, so θo follows θi through
 * 90° continuously; boxes stay under 180° wide, and the checker holds neighbouring boxes to one branch.
 * Rates dθ/dt per segment: −(∂G/∂parent)/(∂G/∂child)·rate(parent) (hooke), ratio·rate(parent) (ratio). A body's
 * angle over the segment is box ∩ (mid + rate·(T − tm)).
 *
 * Requirement rows over the certified segments:
 *   speed  ω_body/ω_driver in a declared band (a single Hooke swings it over [cos β, 1/cos β]);
 *   phase  |θ_body − θ_driver − offset| within a declared tolerance (a misassembled double Cardan's phase error).
 * Each is met, short (a named segment wholly outside) or not_proven, as the planar deviation row.
 *
 * Contact against fixed bored walls (a slab of `thickness` behind the plane through `axis.at` normal to `axis.dir`,
 * with a round bore of radius `bore` on the axis): moving pieces are convex, given by their vertices in the body
 * frame (x along d̂). Per segment and per (piece, wall): Clear when every vertex stays in one convex free region,
 * the bore (r² < bore²), the front (s > 0) or the back (s < −thickness); Blocked when one vertex is proven strictly
 * inside the material (−thickness < s < 0, r² > bore²) at every driver value in the segment. s and r are the
 * vertex's axial and radial coordinates about the wall's axis, each in centred form about the body's midpoint angle
 * (the centred n·p form of the adversarial review §C) intersected with the plain form. The contact certificate is
 * the point-in-two-tetrahedra form with the piece's tetrahedron collapsed to the vertex (a vertex of a convex piece
 * lies in it exactly) and the wall's side given in closed form. An undecided segment is split; at the smallest step
 * the move stops Not proven ("contact-possible").
 *
 * The witness is `mutiny.spatial/2`, kind "crossed" (the envelope and its digest rule are spatial-schema.ts), with a
 * travel part and an obstacle part, a declared digest of each (the obstacle part names the travel digest it was made
 * against), a declared digest of the whole and a seal over every stored number as written (crossed-witness.ts holds
 * the stored-path table). Every segment stores its preconditioner
 * y (optional: any float is sound); the spec stores the reference pose. Planar witnesses are untouched.
 * The checker is crossed-witness.ts, zero imports. Arithmetic here is interval.ts (Rump outward rounding).
 */
import { add, cosI, DEG_TO_RAD, mul, out, pt, recip, sinI, sqr, sqrtI, sub, type I } from "./interval";
import {
  checkCrossedWitness, COS_BETA_LIMIT, sealCrossed, SPATIAL_SCHEMA, spatialDigest,
  type BoredWallC, type CrossedBodyC, type CrossedObstaclesC, type CrossedPieceC, type CrossedRequirementC, type CrossedRowC, type CrossedRowClaimC,
  type CrossedSegmentC, type CrossedSegmentClaimC, type CrossedSpecC, type CrossedTravelC, type CrossedVerdictC, type CrossedWitnessC, type ObstacleFormC,
} from "./crossed-witness";
import type { SpatialEnvelope } from "./spatial-schema";

export type V3 = readonly [number, number, number];
export type CrossedBody = CrossedBodyC;
export type CrossedRow = CrossedRowC;
export type CrossedPiece = CrossedPieceC;
export type BoredWall = BoredWallC;
export type CrossedRequirement = CrossedRequirementC;
/** The solver writes the unified envelope; the checker's own type (CrossedWitnessC) also reads the legacy one. */
export type CrossedWitness = CrossedWitnessC & SpatialEnvelope<"crossed", CrossedTravelC, CrossedObstaclesC>;
export type CrossedSegment = CrossedSegmentC;
export type CrossedRowClaim = CrossedRowClaimC;
export interface CrossedSpec extends CrossedSpecC {
  readonly pieces?: readonly CrossedPiece[];
  readonly walls?: readonly BoredWall[];
}
export interface CrossedOptions {
  /** Largest driver step, degrees (default 2). */
  readonly maxStep?: number;
  /** Smallest driver step before a stop, degrees (default 1/1024). */
  readonly minStep?: number;
  /** Most segments (default 6000). */
  readonly budget?: number;
  /** Store each segment's preconditioner y (default true). */
  readonly storeY?: boolean;
}
export type CrossedStop = "certified" | "contact" | "contact-possible" | "bind-or-unresolved" | "beta-near-90" | "spec-invalid" | "start-not-assembled" | "segment-budget";
export interface CrossedAnswer {
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: CrossedStop;
  readonly detail?: string;
  readonly requested: readonly [number, number];
  /** The clear prefix of the driver range, low to high (equal ends: 0° of travel). */
  readonly verified: readonly [number, number];
  /** Where the certified travel ends (the contact segment's end on a Blocked run). */
  readonly travelTo: number;
  readonly contact?: { readonly piece: string; readonly wall: string; readonly vertex: number; readonly at: readonly [number, number] };
  readonly betas: readonly { readonly row: number; readonly deg: number; readonly cos: I }[];
  readonly rows: readonly CrossedRowClaim[];
  readonly witness: CrossedWitness;
  readonly ms: number;
}

export const CROSSED_ASSUMES = [
  { id: "convex-pieces", statement: "Each moving piece is the convex hull of its listed vertices; clearance and contact are read from those vertices (convexity is assumed, not checked)." },
  { id: "rows-exact", statement: "The couplings are exactly the declared rows: ratio rows for gears, the Hooke closed form per Cardan joint, β from the two axes; backlash, joint play and shaft flex are not modelled." },
  { id: "fixed-axes", statement: "Every axis is fixed in the world; only the bodies' angles move." },
] as const;
/** Below this step (degrees), once one segment is undecided, a further undecided one is kept as "possible". */
const POSSIBLE_STEP = 1 / 16;
export const CROSSED_ARITHMETIC = "solver: Rump outward rounding (interval.ts); checker: one-float outward steps; Math.cos/sin widened by ulps, not ECMA-262 bounded";

// ---------------------------------------------------------------- intervals, vectors
type IV3 = readonly [I, I, I];
const neg = (x: I): I => [-x[1], -x[0]];
const div = (x: I, y: I) => mul(x, recip(y));
const meet = (x: I, y: I): I => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const absI = (x: I): I => (x[0] >= 0 ? x : x[1] <= 0 ? [-x[1], -x[0]] : [0, Math.max(-x[0], x[1])]);
const WIDEN = 2 ** -36;
const widen = (x: I): I => [x[0] - WIDEN * Math.max(1, Math.abs(x[0])), x[1] + WIDEN * Math.max(1, Math.abs(x[1]))];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isV3 = (p: unknown): p is V3 => Array.isArray(p) && p.length === 3 && p.every(fin);
const dot3 = (a: IV3, b: IV3) => add(add(mul(a[0], b[0]), mul(a[1], b[1])), mul(a[2], b[2]));
const cross3 = (a: IV3, b: IV3): IV3 => [sub(mul(a[1], b[2]), mul(a[2], b[1])), sub(mul(a[2], b[0]), mul(a[0], b[2])), sub(mul(a[0], b[1]), mul(a[1], b[0]))];
const scl3 = (s: I, a: IV3): IV3 => [mul(s, a[0]), mul(s, a[1]), mul(s, a[2])];
const add3 = (a: IV3, b: IV3): IV3 => [add(a[0], b[0]), add(a[1], b[1]), add(a[2], b[2])];
const sub3 = (a: IV3, b: IV3): IV3 => [sub(a[0], b[0]), sub(a[1], b[1]), sub(a[2], b[2])];
const pv = (v: V3): IV3 => [pt(v[0]), pt(v[1]), pt(v[2])];
function unit(v: IV3): IV3 | null { const n = sqrtI(dot3(v, v)); return n[0] > 0 ? scl3(recip(n), v) : null; }
function frame(dir: V3, ref: V3): { d: IV3; e1: IV3; e2: IV3 } | null {
  const d = unit(pv(dir)); if (!d) return null;
  const r = pv(ref), e1 = unit(sub3(r, scl3(dot3(r, d), d))); if (!e1) return null;
  return { d, e1, e2: cross3(d, e1) };
}
const withAt = <F extends object>(at: V3, f: F | null) => (f ? { at: pv(at), ...f } : null);
function wallFrame(dir: V3): { n: IV3; f1: IV3; f2: IV3 } | null {
  const h: V3 = Math.abs(dir[0]) < 0.9 * Math.hypot(dir[0], dir[1], dir[2]) ? [1, 0, 0] : [0, 1, 0];
  const f = frame(dir, h); return f && { n: f.d, f1: f.e1, f2: f.e2 };
}

// ---------------------------------------------------------------- rows
interface Step { readonly body: number; readonly parent: number; readonly row: CrossedRow; readonly childIsInput: boolean; readonly c: I; readonly cf: number }
const D2R = DEG_TO_RAD, R = Math.PI / 180;

function rowEval(s: Step, X: I, Pp: I): { g: I; gx: I; gp: I } {
  if (s.row.kind === "ratio") return { g: sub(sub(X, mul(pt(s.row.ratio), Pp)), pt(s.row.offset)), gx: [1, 1], gp: pt(-s.row.ratio) };
  const ph = pt(s.row.phase), a = mul(sub(s.childIsInput ? X : Pp, ph), D2R), b = mul(sub(s.childIsInput ? Pp : X, ph), D2R);
  const sa = sinI(a), ca = cosI(a), sb = sinI(b), cb = cosI(b), c = s.c;
  const g = sub(mul(c, mul(sa, cb)), mul(ca, sb));
  const ga = mul(D2R, add(mul(c, mul(ca, cb)), mul(sa, sb)));
  const gb = neg(mul(D2R, add(mul(c, mul(sa, sb)), mul(ca, cb))));
  return s.childIsInput ? { g, gx: ga, gp: gb } : { g, gx: gb, gp: ga };
}
/** Floats: G, ∂G/∂child, ∂G/∂parent at one pose. */
function rowFloat(s: Step, x: number, p: number): [number, number, number] {
  if (s.row.kind === "ratio") return [x - s.row.ratio * p - s.row.offset, 1, -s.row.ratio];
  const a = ((s.childIsInput ? x : p) - s.row.phase) * R, b = ((s.childIsInput ? p : x) - s.row.phase) * R, c = s.cf;
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
  const g = c * sa * cb - ca * sb, ga = R * (c * ca * cb + sa * sb), gb = -R * (c * sa * sb + ca * cb);
  return s.childIsInput ? [g, ga, gb] : [g, gb, ga];
}
function newton(s: Step, p: number, guess: number): number {
  let x = guess;
  for (let i = 0; i < 30; i++) {
    const [g, gx] = rowFloat(s, x, p), dx = g / gx;
    if (!Number.isFinite(dx)) return NaN;
    x -= Math.max(-20, Math.min(20, dx));
    if (Math.abs(dx) < 1e-13 * Math.max(1, Math.abs(x))) return x;
  }
  return Math.abs(rowFloat(s, x, p)[0]) < 1e-12 ? x : NaN;
}
/** K ⊂ int X with a margin, so the checker's own rounding passes it too. */
function kraw(s: Step, X: I, Pp: I, y: number): I | null {
  const m = X[0] / 2 + X[1] / 2, Y = pt(y);
  const K = add(sub(pt(m), mul(Y, rowEval(s, pt(m), Pp).g)), mul(sub(pt(1), mul(Y, rowEval(s, X, Pp).gx)), sub(X, pt(m))));
  const d = 2 ** -30 * (X[1] - X[0]);
  return K[0] > X[0] + d && K[1] < X[1] - d ? K : null;
}

function order(spec: CrossedSpec): { steps: Step[]; ids: string[] } | null {
  if (!spec || !Array.isArray(spec.bodies) || !Array.isArray(spec.rows) || !fin(spec.from) || !fin(spec.to) || spec.from === spec.to || !spec.reference) return null;
  const ids = spec.bodies.map((b) => b?.id);
  if (new Set(ids).size !== ids.length || ids.some((x) => typeof x !== "string")) return null;
  const idx = new Map(ids.map((id, i) => [id, i]));
  const frames = spec.bodies.map((b) => (b && b.axis && isV3(b.axis.at) && isV3(b.axis.dir) && isV3(b.ref) ? frame(b.axis.dir, b.ref) : null));
  if (frames.some((f) => !f) || !idx.has(spec.driver)) return null;
  const known = new Set([idx.get(spec.driver)!]), steps: Step[] = [];
  for (const r of spec.rows) {
    if (r?.kind === "ratio") {
      const a = idx.get(r.from), b = idx.get(r.to);
      if (!fin(r.ratio) || !fin(r.offset) || a === undefined || b === undefined || !known.has(a) || known.has(b)) return null;
      steps.push({ body: b, parent: a, row: r, childIsInput: false, c: [1, 1], cf: 1 }); known.add(b);
    } else if (r?.kind === "hooke") {
      const a = idx.get(r.input), b = idx.get(r.output);
      if (!fin(r.phase) || a === undefined || b === undefined || a === b || known.has(a) === known.has(b)) return null;
      const c = dot3(frames[a]!.d, frames[b]!.d), childIsInput = !known.has(a), child = childIsInput ? a : b;
      steps.push({ body: child, parent: childIsInput ? b : a, row: r, childIsInput, c, cf: (c[0] + c[1]) / 2 }); known.add(child);
    } else return null;
  }
  return known.size === ids.length ? { steps, ids: ids as string[] } : null;
}

/**
 * dθ_child/dt over a segment. Ratio: ratio·rate(parent). Hooke: −(∂G/∂parent)/(∂G/∂child)·rate(parent), met with
 * its value on the root manifold, where tan(θo − ψ) = cos β·tan(θi − ψ) gives dθo/dθi = cos β / (1 − (1 − cos²β)·sin²(θi − ψ))
 * (sin² used once, so it encloses tightly), θi the parent's angle or the child's box.
 */
function rateOf(s: Step, box: I, par: Enc): I {
  if (s.row.kind === "ratio") return mul(pt(s.row.ratio), par.rate);
  const e = rowEval(s, box, par.box), plain = neg(div(e.gp, e.gx));
  const si = sinI(mul(sub(s.childIsInput ? box : par.theta, pt(s.row.phase)), D2R)), n = sub(pt(1), mul(sub(pt(1), sqr(s.c)), sqr(si)));
  const m = meet(plain, s.childIsInput ? div(n, s.c) : div(s.c, n));
  return mul(m[0] <= m[1] ? m : plain, par.rate);
}

// ---------------------------------------------------------------- one segment
interface Enc { box: I; mid: I; rate: I; theta: I }
interface SegTry { seg: CrossedSegment; enc: Enc[]; end: number[] }
function trySegment(steps: readonly Step[], nb: number, driver: number, t0: number, t1: number, start: readonly number[], storeY: boolean, refFirst: readonly number[] | null): SegTry | null {
  const tm = t0 / 2 + t1 / 2, T: I = [Math.min(t0, t1), Math.max(t0, t1)];
  const f0 = start.slice(), fm = new Array<number>(nb), f1 = new Array<number>(nb), enc: Enc[] = new Array(nb);
  fm[driver] = tm; f1[driver] = t1;
  enc[driver] = { box: T, mid: pt(tm), rate: [1, 1], theta: T };
  const bodies: { box: I; mid: I; y?: number }[] = [];
  for (const s of steps) {
    const p0 = f0[s.parent]!, pm = fm[s.parent]!, p1 = f1[s.parent]!, x0 = f0[s.body]!;
    const [, gx0, gp0] = rowFloat(s, x0, p0), r0 = -gp0 / gx0;
    const xm = newton(s, pm, x0 + r0 * (pm - p0));
    const [, gxm, gpm] = rowFloat(s, xm, pm), rm = -gpm / gxm;
    const x1 = newton(s, p1, xm + rm * (p1 - pm));
    if (!fin(xm) || !fin(x1) || Math.abs(xm - x0) > 45 || Math.abs(x1 - xm) > 45) return null;
    fm[s.body] = xm; f1[s.body] = x1;
    const y = 1 / gxm;
    if (!fin(y)) return null;
    const par = enc[s.parent]!;
    let lo = Math.min(x0, xm, x1), hi = Math.max(x0, xm, x1);
    if (refFirst) { lo = Math.min(lo, refFirst[s.body]!); hi = Math.max(hi, refFirst[s.body]!); }
    let box: I | null = null;
    for (let k = 0, w = 0.25 * (hi - lo) + 1e-9 * Math.max(1, Math.abs(xm)); k < 4 && !box; k++, w *= 4) {
      const X: I = [lo - w, hi + w];
      const K = kraw(s, X, par.box, y);
      if (!K) continue;
      // Tighten once: K itself, a hair wider, if it passes on its own.
      const pad = 1e-3 * (K[1] - K[0]) + 1e-12 * Math.max(1, Math.abs(xm));
      const X2: I = [K[0] - pad, K[1] + pad];
      box = (!refFirst || (X2[0] <= refFirst[s.body]! && refFirst[s.body]! <= X2[1])) && kraw(s, X2, par.box, y) ? X2 : X;
    }
    if (!box || !(box[1] - box[0] < 170)) return null;
    let mid: I | null = null;
    for (let k = 0, w = 1e-10 * Math.max(1, Math.abs(xm)) + 4 * Math.abs(rm) * (par.mid[1] - par.mid[0]); k < 4 && !mid; k++, w *= 8) {
      const X: I = [xm - w, xm + w];
      if (X[0] >= box[0] && X[1] <= box[1] && kraw(s, X, par.mid, y)) mid = X;
    }
    if (!mid) return null;
    const rate = rateOf(s, box, par);
    const th = meet(box, add(mid, mul(rate, sub(T, pt(tm)))));
    enc[s.body] = { box, mid, rate, theta: th[0] <= th[1] ? th : box };
    bodies.push(storeY ? { box, mid, y } : { box, mid });
  }
  return { seg: { from: t0, to: t1, bodies }, enc, end: f1 };
}

// ---------------------------------------------------------------- contact
interface BodyFrame { at: IV3; d: IV3; e1: IV3; e2: IV3 }
interface WallFrame { at: IV3; n: IV3; f1: IV3; f2: IV3 }
function vertexScalars(bf: BodyFrame, wf: WallFrame, v: V3, th: I, thm: I): [I, I, I] {
  const base = sub3(add3(bf.at, scl3(pt(v[0]), bf.d)), wf.at);
  const U = add3(scl3(pt(v[1]), bf.e1), scl3(pt(v[2]), bf.e2)), V = sub3(scl3(pt(v[1]), bf.e2), scl3(pt(v[2]), bf.e1));
  const t = mul(th, D2R), tmr = mul(thm, D2R), ct = cosI(t), st = sinI(t), cm = cosI(tmr), sm = sinI(tmr);
  return [wf.n, wf.f1, wf.f2].map((ax) => {
    const g0 = dot3(base, ax), gc = dot3(U, ax), gs = dot3(V, ax);
    const plain = add(g0, add(mul(gc, ct), mul(gs, st)));
    const centred = add(add(g0, add(mul(gc, cm), mul(gs, sm))), mul(mul(D2R, sub(mul(gs, ct), mul(gc, st))), sub(th, thm)));
    const m = meet(plain, centred);
    return widen(m[0] <= m[1] ? m : plain);
  }) as [I, I, I];
}
type SegContact = { status: "clear"; forms: ObstacleFormC[] } | { status: "contact"; piece: string; wall: string; vertex: number } | { status: "unknown"; detail: string };
function contactOf(pieces: readonly CrossedPiece[], pieceBody: readonly number[], walls: readonly BoredWall[], bfs: readonly BodyFrame[], wfs: readonly WallFrame[], enc: readonly Enc[]): SegContact {
  const forms: ObstacleFormC[] = [];
  let unknown = "";
  for (const [pi, p] of pieces.entries()) {
    const k = pieceBody[pi]!, th = enc[k]!.theta, thm = enc[k]!.mid;
    for (const [wi, w] of walls.entries()) {
      const sc = p.vertices.map((v) => vertexScalars(bfs[k]!, wfs[wi]!, v, th, thm));
      const b2 = out(w.bore * w.bore, w.bore * w.bore), r2 = sc.map(([, a1, a2]) => add(sqr(a1), sqr(a2)));
      const hit = sc.findIndex(([s], j) => s[0] > -w.thickness && s[1] < 0 && r2[j]![0] > b2[1]);
      if (hit >= 0) return { status: "contact", piece: p.id, wall: w.id, vertex: hit };
      const form: ObstacleFormC | null = r2.every((r) => r[1] < b2[0]) ? "bore" : sc.every(([s]) => s[0] > 0) ? "front" : sc.every(([s]) => s[1] < -w.thickness) ? "behind" : null;
      if (!form) { unknown ||= `${p.id} / ${w.id}`; forms.push("bore"); } else forms.push(form);
    }
  }
  return unknown ? { status: "unknown", detail: unknown } : { status: "clear", forms };
}

// ---------------------------------------------------------------- requirement rows
function rowsOf(reqs: readonly CrossedRequirement[], ids: readonly string[], driver: number, segs: readonly CrossedSegment[], encs: readonly Enc[][]): CrossedRowClaim[] {
  return reqs.map((req) => {
    const k = ids.indexOf(req.body), lo = Math.min(req.stroke.from, req.stroke.to), hi = Math.max(req.stroke.from, req.stroke.to);
    const pieces: { from: number; to: number; value: I }[] = [];
    for (const [i, seg] of segs.entries()) {
      const a = Math.min(seg.from, seg.to), b = Math.max(seg.from, seg.to);
      if (!(lo === hi ? a <= lo && lo <= b : a < hi && b > lo)) continue;
      const o = encs[i]![k]!, T: I = [a, b], tm = pt(seg.from / 2 + seg.to / 2);
      if (req.kind === "speed") pieces.push({ from: seg.from, to: seg.to, value: widen(o.rate) });
      else {
        const centred = add(sub(sub(o.mid, tm), pt(req.offset)), mul(sub(o.rate, pt(1)), sub(T, tm)));
        const plain = sub(sub(o.theta, T), pt(req.offset)), e = meet(centred, plain);
        pieces.push({ from: seg.from, to: seg.to, value: widen(k === driver ? pt(-req.offset) : e[0] <= e[1] ? e : plain) });
      }
    }
    let verified: [number, number] | null = null;
    if (segs.length) {
      const s0 = Math.min(segs[0]!.from, segs.at(-1)!.to), s1 = Math.max(segs[0]!.from, segs.at(-1)!.to), v0 = Math.max(s0, lo), v1 = Math.min(s1, hi);
      verified = v0 <= v1 ? [v0, v1] : null;
    }
    const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
    let status: "met" | "short" | "not_proven" = "not_proven", at: (typeof pieces)[number] | null = null, enclosure: I | null = null;
    if (req.kind === "speed") {
      const [blo, bhi] = req.band, inside = (v: I) => v[0] >= blo && v[1] <= bhi;
      const outside = pieces.find((p) => p.value[1] < blo || p.value[0] > bhi);
      if (outside) { status = "short"; at = outside; } else if (whole && pieces.length && pieces.every((p) => inside(p.value))) status = "met";
      if (pieces.length) enclosure = pieces.map((p) => p.value).reduce((x, y) => [Math.min(x[0], y[0]), Math.max(x[1], y[1])]);
      at ??= pieces.find((p) => !inside(p.value)) ?? null;
    } else {
      let mlo = 0, mhi = 0, atLo: (typeof pieces)[number] | null = null, atHi: (typeof pieces)[number] | null = null;
      for (const p of pieces) { const m = absI(p.value); if (!atLo || m[0] > mlo) { mlo = m[0]; atLo = p; } if (!atHi || m[1] > mhi) { mhi = m[1]; atHi = p; } }
      status = pieces.length && mlo > req.tolerance ? "short" : whole && pieces.length && mhi <= req.tolerance ? "met" : "not_proven";
      at = status === "short" ? atLo : atHi;
      if (pieces.length) enclosure = [mlo, mhi];
    }
    return { id: req.id, kind: req.kind, verified, enclosure, status, at: at ? [Math.min(at.from, at.to), Math.max(at.from, at.to)] as const : null, pieces };
  });
}

// ---------------------------------------------------------------- the move
/** Prove a crossed-axes move: travel, requirement rows, contact, and the witness both digests cover. */
export function checkCrossedMove(spec: CrossedSpec, opts: CrossedOptions = {}): CrossedAnswer {
  const t0 = performance.now();
  const maxStep = opts.maxStep && opts.maxStep > 0 ? opts.maxStep : 2, minStep = opts.minStep && opts.minStep > 0 ? opts.minStep : 2 ** -10;
  const budget = opts.budget ?? 6000, storeY = opts.storeY ?? true;
  const pieces = spec?.pieces ?? [], walls = spec?.walls ?? [], reqs = spec?.requirements ?? [];
  const o = order(spec);
  const segments: CrossedSegment[] = [], claims: CrossedSegmentClaimC[] = [], encs: Enc[][] = [];
  let stop: CrossedStop = "certified", detail: string | undefined, contact: CrossedAnswer["contact"], possibleAt: number | null = null;
  const betas: { row: number; deg: number; cos: I }[] = [];
  const bodyIds = o?.ids ?? [];
  const pieceBody = pieces.map((p) => bodyIds.indexOf(p?.body));
  const bfs = o ? spec.bodies.map((b) => ({ at: pv(b.axis.at), ...frame(b.axis.dir, b.ref)! })) : [];
  const wfs = walls.map((w) => (w && w.axis && isV3(w.axis.at) && isV3(w.axis.dir) && fin(w.bore) && w.bore > 0 && fin(w.thickness) && w.thickness > 0 ? withAt(w.axis.at, wallFrame(w.axis.dir)) : null));
  const reqOk = reqs.every((r) => r && typeof r.id === "string" && bodyIds.includes(r.body) && r.stroke && fin(r.stroke.from) && fin(r.stroke.to)
    && (r.kind === "speed" ? Array.isArray(r.band) && fin(r.band[0]) && fin(r.band[1]) && r.band[0] <= r.band[1] : r.kind === "phase" && fin(r.offset) && fin(r.tolerance) && r.tolerance > 0));
  if (!o || pieceBody.some((k) => k < 0) || pieces.some((p) => !p.vertices?.length || !p.vertices.every(isV3)) || wfs.some((w) => !w) || !reqOk) { stop = "spec-invalid"; }
  else {
    for (const s of o.steps) if (s.row.kind === "hooke") betas.push({ row: spec.rows.indexOf(s.row), deg: (Math.acos(Math.min(1, Math.max(-1, s.cf))) * 180) / Math.PI, cos: widen(s.c) });
    if (o.steps.some((s) => s.row.kind === "hooke" && !(s.c[0] > COS_BETA_LIMIT))) { stop = "beta-near-90"; detail = "a Cardan joint at or past 75°: the Hooke row loses its slope at 90°"; }
  }
  if (o && stop === "certified") {
    const { steps, ids } = o, nb = ids.length, driver = ids.indexOf(spec.driver), wf = wfs as WallFrame[];
    // The start: each child's root by Newton from its reference angle; the reference names the branch.
    const ref = new Array<number>(nb);
    ref[driver] = spec.from;
    for (const s of steps) {
      const r = spec.reference[ids[s.body]!];
      const x = fin(r) ? newton(s, ref[s.parent]!, r) : NaN;
      if (!fin(r) || !fin(x) || Math.abs(x - r) > 5) { stop = "start-not-assembled"; detail = `${ids[s.body]} has no root near its reference angle`; break; }
      ref[s.body] = x;
    }
    const refs = steps.length ? spec.bodies.map((b, i) => (i === driver ? spec.from : spec.reference[b.id]!)) : null;
    const dir = Math.sign(spec.to - spec.from);
    let t = spec.from, step = maxStep, cur = ref, firstPossible: number | null = null, possibleDetail = "";
    while (stop === "certified" && t !== spec.to) {
      if (segments.length >= budget) { stop = "segment-budget"; break; }
      const t1 = (spec.to - (t + dir * step)) * dir <= 0 ? spec.to : t + dir * step;
      const tr = trySegment(steps, nb, driver, t, t1, cur, storeY, segments.length ? null : refs);
      const c = tr ? contactOf(pieces, pieceBody, walls, bfs, wf, tr.enc) : null;
      if (!tr || c!.status === "unknown") {
        // After a first undecided segment, a later one is kept as "possible" sooner (the travel goes on, to find a proven contact).
        if (step / 2 >= (tr && firstPossible !== null ? Math.max(minStep, POSSIBLE_STEP) : minStep)) { step /= 2; continue; }
        if (!tr) { stop = "bind-or-unresolved"; detail = `no certified segment past ${t}° at a ${step}° step`; break; }
        // Contact neither proven nor ruled out: the clear part ends here; keep going for a witnessed contact.
        if (firstPossible === null) { firstPossible = t; possibleDetail = `undecided against ${(c as { detail: string }).detail} from ${t}°`; }
        segments.push(tr.seg); encs.push(tr.enc); claims.push({ status: "possible" });
        t = t1; cur = tr.end; step = Math.min(maxStep, step * 2);
        continue;
      }
      segments.push(tr.seg); encs.push(tr.enc);
      if (c!.status === "contact") {
        claims.push({ status: "contact", piece: c!.piece, wall: c!.wall, vertex: c!.vertex });
        contact = { piece: c!.piece, wall: c!.wall, vertex: c!.vertex, at: [Math.min(t, t1), Math.max(t, t1)] };
        t = t1;
        if (t !== spec.to) stop = "contact";
        break;
      }
      claims.push({ status: "clear", forms: (c as { forms: ObstacleFormC[] }).forms });
      t = t1; cur = tr.end; step = Math.min(maxStep, step * 2);
    }
    if (firstPossible !== null && !contact) { possibleAt = firstPossible; if (stop === "certified") { stop = "contact-possible"; detail = possibleDetail; } }
    else if (firstPossible !== null) possibleAt = firstPossible;
  }
  const end = segments.length ? segments.at(-1)!.to : spec?.from;
  const reached = segments.length > 0 && end === spec.to, certified = reached && possibleAt === null;
  const travelHalt = reached ? undefined : { reason: stop === "certified" ? "bind-or-unresolved" : stop, ...(detail ? { detail } : {}) };
  const rows = o && stop !== "spec-invalid" ? rowsOf(reqs, o.ids, o.ids.indexOf(spec.driver), segments, encs) : [];
  const verdict = contact ? "blocked" : certified ? "clear" : "not_proven";
  const clearEnd = possibleAt !== null ? possibleAt : contact ? segments.at(-1)!.from : end;
  const verified: [number, number] = [Math.min(spec?.from, clearEnd), Math.max(spec?.from, clearEnd)];
  const finalStop: CrossedStop = contact ? "contact" : certified ? "certified" : stop === "certified" ? "bind-or-unresolved" : stop;
  const travel: CrossedTravelC = {
    spec: { bodies: spec?.bodies, driver: spec?.driver, rows: spec?.rows, from: spec?.from, to: spec?.to, reference: spec?.reference, requirements: reqs },
    segments, state: reached ? "certified" : "halted", certifiedTo: end, ...(travelHalt ? { halt: travelHalt } : {}),
    betas, rows, assumes: CROSSED_ASSUMES, arithmetic: CROSSED_ARITHMETIC,
  };
  const obstacles: CrossedObstaclesC = { travelDigest: "", pieces, walls, claims, verdict, stop: finalStop, verified };
  const witness = sealCrossed({ schema: SPATIAL_SCHEMA, kind: "crossed", travel, travelDigest: "", obstacles, obstacleDigest: "", storedDigest: "", digest: "" } as CrossedWitness);
  return {
    verdict, stop: finalStop, ...(detail && !contact && !certified ? { detail } : {}), requested: [spec?.from, spec?.to], verified, travelTo: end,
    ...(contact ? { contact } : {}), betas, rows, witness, ms: performance.now() - t0,
  };
}

/** The second reader: crossed-witness.ts, which imports nothing from this file. */
export function recheckCrossed(w: CrossedWitness): CrossedVerdictC { return checkCrossedWitness(w); }
export { checkCrossedWitness, sealCrossed, spatialDigest, SPATIAL_SCHEMA, COS_BETA_LIMIT };
