// SPDX-License-Identifier: Apache-2.0
/**
 * Tier "M", cam couplings on crossed axes: a cam turning on one fixed axis drives followers that move across it.
 *   slide   a roller slide along the cam's own axis: a barrel (drum) cam, its groove or rib on the cylinder
 *           (corpus M352; M272's transfer slide).
 *   rocker  a lever on a pivot axis square to the cam's and offset from it (crossed, skew): an end-cam rocker opening
 *           a valve, a pick-and-place's lift lever, a globoidal indexer's turret on one roller (M271).
 * The model, the proofs and the witness are documented with the checker, crossed-cam-witness.ts, which imports
 * nothing; this file is the solver. In short: every follower lives in its own fixed half-plane through the cam's
 * axis (coordinates x along the axis, r radial, t tangential), reads a lift law c(τ) at τ = θ − azimuth, θ the cam's
 * angle (the driver), and keeps its roller's centre on the pitch surface x = c(τ):
 *   slide   q = c(θ − α), explicit;
 *   rocker  px + L·cos φ = c(θ − α), proven per segment by a parametric Krawczyk test, one branch;
 * a groove holds the roller both ways (form closure); a face (force closure) holds it while its spring and the
 * follower's inertia at the cam's declared speed leave the cam pushing (round 11's lift-off test, carried to the
 * crossed geometry: S = (inertia − Q)·G_q·σ > 0); pieces on a follower are tested against convex housings.
 *
 * Verdicts: Clear (every segment certified, every face follower held, every piece clear of every housing), Blocked
 * (a piece vertex proven inside a housing at every cam angle of a segment, its follower held on its cam up to there),
 * Not proven (a proven lift-off: stop "lift-off", the seated row short; or a margin at the resolution:
 * "contact-possible" / "lift-off-possible"; or the travel could not be certified). Past a first undecided segment the
 * run goes on, to find a proven contact or lift-off; the verified range ends at that first undecided segment.
 *
 * Witness: `mutiny.spatial/2`, kind "crossed", variant "cam", sealed by the checker's rule (spatial-schema.ts).
 * Arithmetic: interval.ts (Rump outward rounding); every stored number widened 2⁻³⁰ (relative) so the checker's own
 * one-ulp arithmetic lands inside it, and every decision taken with that margin.
 */
import { add, cosI, DEG_TO_RAD, mul, PI_I, pt, recip, sinI, sqr, sub, type I } from "./interval";
import {
  camDigest, camSpecProblem, checkCamWitness, sealCam, CAM_SCHEMA, CAM_VARIANT,
  type CamFollowerC, type CamHousingC, type CamObstacleClaimC, type CamObstaclesC, type CamPieceC, type CamRequirementC, type CamRowClaimC,
  type CamRowPieceC, type CamSeat, type CamSegmentC, type CamSegmentClaimC, type CamSpecC, type CamTrackC, type CamTravelC, type CamVerdictC, type CamWitnessC,
} from "./crossed-cam-witness";
import type { SpatialEnvelope } from "./spatial-schema";

export type CamTrack = CamTrackC;
export type CamFollower = CamFollowerC;
export type CamRequirement = CamRequirementC;
export type CamPiece = CamPieceC;
export type CamHousing = CamHousingC;
export type CamWitness = CamWitnessC & SpatialEnvelope<"crossed", CamTravelC, CamObstaclesC> & { readonly variant: typeof CAM_VARIANT };
export interface CamSpec extends CamSpecC {
  readonly pieces?: readonly CamPiece[];
  readonly housings?: readonly CamHousing[];
}
export interface CamOptions {
  /** Largest cam step, degrees (default 2). */
  readonly maxStep?: number;
  /** Smallest cam step before a segment is kept as undecided, degrees (default 1/1024). */
  readonly minStep?: number;
  /** Most segments (default 8000). */
  readonly budget?: number;
}
export type CamStop = "certified" | "contact" | "contact-possible" | "lift-off" | "lift-off-possible" | "bind-or-unresolved" | "spec-invalid" | "start-not-assembled" | "segment-budget";
export interface CamAnswer {
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: CamStop;
  readonly detail?: string;
  readonly requested: readonly [number, number];
  /** The clear prefix of the cam's range, low to high (equal ends: 0° of travel). */
  readonly verified: readonly [number, number];
  /** Where the certified travel ends (the stop segment's end on a Blocked or lift-off run). */
  readonly travelTo: number;
  readonly contact?: { readonly follower: string; readonly piece: string; readonly housing: string; readonly vertex: number; readonly at: readonly [number, number] };
  readonly liftOff?: { readonly follower: string; readonly at: readonly [number, number] };
  readonly rows: readonly CamRowClaimC[];
  readonly witness: CamWitness;
  readonly ms: number;
}

export const CAM_ASSUMES = [
  { id: "cam-pitch-surface", statement: "Each track is its roller's pitch surface x = c(τ), the same at every radius (a groove or rib cut radially to suit its roller): the roller's centre stays on it, and the cam's flanks and the roller's end faces are not checked." },
  { id: "cam-follower-dynamics", statement: "A face follower is held on its cam by its declared spring alone; at the declared constant cam speed its declared mass (slide) or moment of inertia about its pivot (rocker) is its only inertia, the spring's own mass, gravity and friction at the contact and in the follower's joint neglected; with no speed declared, inertia is neglected too (quasi-static). A groove holds its roller both ways with no backlash." },
  { id: "convex-pieces", statement: "Each moving piece is the convex hull of its listed vertices; clearance and contact are read from those vertices (convexity is assumed, not checked)." },
  { id: "fixed-axes", statement: "The cam's axis and every follower's slide or pivot are fixed in the world; a rocker's pivot axis is square to the cam's axis (tangential at the follower's azimuth) and a slide runs along it, as each follower's half-plane declares." },
] as const;
export const CAM_ARITHMETIC = "solver: Rump outward rounding (interval.ts), stored numbers widened 2^-30; checker: one-float outward steps; Math.cos/sin widened by ulps, not ECMA-262 bounded";
/** Below this step (degrees), once one segment is undecided, a further undecided one is kept as "possible". */
const POSSIBLE_STEP = 1 / 16;

// ---------------------------------------------------------------- intervals
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const hull = (x: I, y: I): I => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const meet = (x: I, y: I): I => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const div = (x: I, y: I) => mul(x, recip(y));
const mag = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));
const W = 2 ** -30;
/** Widened 2⁻³⁰ of its magnitude (at least of 1): what is stored, and the margin every decision keeps. */
const widen = (x: I, scale = 0): I => { const w = W * Math.max(1, mag(x), scale); return [x[0] - w, x[1] + w]; };
const D2R = DEG_TO_RAD, R = Math.PI / 180;
const TWO_PI = add(PI_I, PI_I);

// ---------------------------------------------------------------- the track
interface LawEnc { c: I; c1: I; c2: I }
function lawEnclose(track: CamTrackC, U: I): LawEnc | null {
  if (!(U[1] - U[0] < 360)) return null;
  const k = Math.floor(U[0] / 360), V = sub(U, pt(360 * k));
  let res: LawEnc | null = null, c0: I = pt(track.base);
  for (const p of track.pieces) {
    const beta = sub(pt(p.to), pt(p.from)), cs = c0, h = pt(p.rise);
    for (const shift of [-360, 0, 360]) {
      const A = add(pt(p.from), pt(shift)), B = add(pt(p.to), pt(shift)), Wd: I = [Math.max(V[0], A[0]), Math.min(V[1], B[1])];
      if (!(Wd[0] <= Wd[1])) continue;
      const X = meet(div(sub(Wd, A), beta), [0, 1]);
      if (!(X[0] <= X[1])) continue;
      let e: LawEnc;
      if (p.law === "dwell") e = { c: cs, c1: [0, 0], c2: [0, 0] };
      else {
        const at = (x: number): I => p.law === "harmonic" ? add(cs, mul(mul(h, pt(0.5)), sub(pt(1), cosI(mul(PI_I, pt(x))))))
          : add(cs, mul(h, sub(pt(x), div(sinI(mul(TWO_PI, pt(x))), TWO_PI))));
        const c = hull(at(X[0]), at(X[1]));
        if (p.law === "harmonic") {
          const t = mul(PI_I, X);
          e = { c, c1: div(mul(mul(h, PI_I), sinI(t)), mul(pt(2), beta)), c2: div(mul(mul(h, sqr(PI_I)), cosI(t)), mul(pt(2), sqr(beta))) };
        } else {
          const t = mul(TWO_PI, X);
          e = { c, c1: mul(div(h, beta), sub(pt(1), cosI(t))), c2: div(mul(mul(TWO_PI, h), sinI(t)), sqr(beta)) };
        }
      }
      res = res ? { c: hull(res.c, e.c), c1: hull(res.c1, e.c1), c2: hull(res.c2, e.c2) } : e;
    }
    c0 = add(c0, h);
  }
  return res;
}
/** c, c′, c″ at one timing angle, floats (for the continuation and for drawing). */
export function camLawAt(track: CamTrackC, u: number): [number, number, number] {
  const x = ((u % 360) + 360) % 360;
  let c0 = track.base;
  for (const p of track.pieces) {
    if (x < p.to || p === track.pieces.at(-1)) {
      const b = p.to - p.from, xi = Math.min(1, Math.max(0, (x - p.from) / b)), h = p.rise;
      if (p.law === "dwell") return [c0, 0, 0];
      if (p.law === "harmonic") return [c0 + (h / 2) * (1 - Math.cos(Math.PI * xi)), ((h * Math.PI) / (2 * b)) * Math.sin(Math.PI * xi), ((h * Math.PI * Math.PI) / (2 * b * b)) * Math.cos(Math.PI * xi)];
      return [c0 + h * (xi - Math.sin(2 * Math.PI * xi) / (2 * Math.PI)), (h / b) * (1 - Math.cos(2 * Math.PI * xi)), ((2 * Math.PI * h) / (b * b)) * Math.sin(2 * Math.PI * xi)];
    }
    c0 += p.rise;
  }
  return [c0, 0, 0];
}

// ---------------------------------------------------------------- followers
type Rocker = Extract<CamFollowerC, { kind: "rocker" }>;
function rockerG(f: Rocker, X: I, C: I): { g: I; gx: I } {
  const t = mul(X, D2R);
  return { g: sub(add(pt(f.pivot[0]), mul(pt(f.arm), cosI(t))), C), gx: mul(mul(pt(-f.arm), sinI(t)), D2R) };
}
/** K ⊂ int X with a margin, so the checker's own rounding passes it too. */
function kraw(f: Rocker, X: I, C: I, y: number): boolean {
  const m = X[0] / 2 + X[1] / 2, Y = pt(y);
  const K = add(sub(pt(m), mul(Y, rockerG(f, pt(m), C).g)), mul(sub(pt(1), mul(Y, rockerG(f, X, C).gx)), sub(X, pt(m))));
  const d = W * (X[1] - X[0]);
  return K[0] > X[0] + d && K[1] < X[1] - d;
}
function newton(f: Rocker, c: number, guess: number): number {
  let x = guess;
  for (let i = 0; i < 40; i++) {
    const g = f.pivot[0] + f.arm * Math.cos(x * R) - c, gx = -f.arm * Math.sin(x * R) * R, dx = g / gx;
    if (!Number.isFinite(dx)) return NaN;
    x -= Math.max(-20, Math.min(20, dx));
    if (Math.abs(dx) < 1e-13 * Math.max(1, Math.abs(x))) return x;
  }
  return Math.abs(f.pivot[0] + f.arm * Math.cos(x * R) - c) < 1e-9 * Math.max(1, f.arm) ? x : NaN;
}
/** The follower's coordinate at a cam angle, floats: q (mm) or φ (degrees, by Newton from a guess). */
export function camFollowerAt(spec: CamSpecC, k: number, theta: number, guess?: number): number {
  const f = spec.followers[k]!, track = spec.tracks.find((t) => t.id === f.track)!, c = camLawAt(track, theta - f.azimuth)[0];
  return f.kind === "slide" ? c : newton(f, c, guess ?? f.reference);
}
function bodyPoint(f: CamFollowerC, q: I, b: readonly number[]): [I, I, I] {
  const bt = pt(b.length === 3 ? b[2]! : 0);
  if (f.kind === "slide") return [add(q, pt(b[0]!)), add(pt(f.radius), pt(b[1]!)), bt];
  const t = mul(q, D2R), c = cosI(t), s = sinI(t);
  return [add(pt(f.pivot[0]), sub(mul(pt(b[0]!), c), mul(pt(b[1]!), s))), add(pt(f.pivot[1]), add(mul(pt(b[0]!), s), mul(pt(b[1]!), c))), bt];
}
function bodyRate(f: CamFollowerC, q: I, b: readonly [number, number]): [I, I] {
  if (f.kind === "slide") return [[1, 1], [0, 0]];
  const t = mul(q, D2R), c = cosI(t), s = sinI(t);
  return [sub(mul(pt(-b[0]), s), mul(pt(b[1]), c)), sub(mul(pt(b[0]), c), mul(pt(b[1]), s))];
}
/** S over a segment and the scale its margin is taken against. */
function seatS(f: CamFollowerC, q: I, law: LawEnc, omega: number): { S: I; scale: number } {
  const h = f.hold!, sigma = f.side === "minus" ? 1 : -1, w2 = pt(omega * omega);
  let acc: I, gq: I;
  if (f.kind === "slide") { acc = mul(law.c2, w2); gq = [1, 1]; }
  else {
    const t = mul(q, D2R), s = sinI(t), c = cosI(t), Ls = mul(pt(f.arm), s);
    const ft = div(mul(pt(-1), law.c1), Ls), ftt = div(mul(pt(-1), add(law.c2, mul(mul(pt(f.arm), c), sqr(ft)))), Ls);
    acc = mul(ftt, w2); gq = mul(pt(-f.arm), s);
  }
  const inertia = div(mul(pt(h.mass), acc), pt(1000));
  const p = bodyPoint(f, q, h.spring.at), p0 = bodyPoint(f, pt(f.zero), h.spring.at), d = h.spring.dir;
  const comp = mul(pt(-1), add(mul(sub(p[0], p0[0]), pt(d[0])), mul(sub(p[1], p0[1]), pt(d[1]))));
  const F = add(pt(h.spring.preload), mul(pt(h.spring.rate), comp)), [vx, vr] = bodyRate(f, q, h.spring.at);
  const Q = mul(F, add(mul(pt(d[0]), vx), mul(pt(d[1]), vr)));
  return { S: mul(mul(sub(inertia, Q), gq), pt(sigma)), scale: (mag(inertia) + mag(Q)) * mag(gq) };
}
function liftOf(f: CamFollowerC, q: I, point: readonly [number, number] | undefined, dir: readonly [number, number] | undefined): I {
  if (!point || !dir) return sub(q, pt(f.zero));
  const p = bodyPoint(f, q, point), p0 = bodyPoint(f, pt(f.zero), point);
  return add(mul(sub(p[0], p0[0]), pt(dir[0])), mul(sub(p[1], p0[1]), pt(dir[1])));
}
/** n·p − o at a point, widened by its own scale. */
function faceVal(p: [I, I, I], n: readonly number[], o: number): I {
  const v = sub(add(add(mul(pt(n[0]!), p[0]), mul(pt(n[1]!), p[1])), mul(pt(n[2]!), p[2])), pt(o));
  return widen(v, Math.abs(n[0]!) * mag(p[0]) + Math.abs(n[1]!) * mag(p[1]) + Math.abs(n[2]!) * mag(p[2]) + Math.abs(o));
}

// ---------------------------------------------------------------- one segment
interface SegTry { seg: CamSegmentC; laws: LawEnc[]; end: number[] }
function trySegment(spec: CamSpecC, tracks: readonly CamTrackC[], t0: number, t1: number, cur: readonly number[], first: boolean): SegTry | null {
  const T: I = [Math.min(t0, t1), Math.max(t0, t1)], tm = t0 / 2 + t1 / 2;
  const boxes: { box: I; y?: number }[] = [], laws: LawEnc[] = [], end: number[] = [];
  for (const [k, f] of spec.followers.entries()) {
    const law = lawEnclose(tracks[k]!, sub(T, pt(f.azimuth)));
    if (!law) return null;
    laws.push(law);
    if (f.kind === "slide") { boxes.push({ box: widen(law.c) }); end.push(camLawAt(tracks[k]!, t1 - f.azimuth)[0]); continue; }
    const x0 = cur[k]!, xm = newton(f, camLawAt(tracks[k]!, tm - f.azimuth)[0], x0), x1 = newton(f, camLawAt(tracks[k]!, t1 - f.azimuth)[0], xm);
    if (!fin(xm) || !fin(x1) || Math.abs(xm - x0) > 45 || Math.abs(x1 - xm) > 45) return null;
    const y = 1 / (-f.arm * Math.sin(xm * R) * R);
    if (!fin(y)) return null;
    let lo = Math.min(x0, xm, x1), hi = Math.max(x0, xm, x1);
    if (first) { lo = Math.min(lo, f.reference); hi = Math.max(hi, f.reference); }
    let box: I | null = null;
    for (let j = 0, w = 0.25 * (hi - lo) + 1e-9 * Math.max(1, Math.abs(xm)); j < 5 && !box; j++, w *= 4) {
      const X: I = [lo - w, hi + w];
      if (kraw(f, X, law.c, y)) box = X;
    }
    if (!box || !(box[1] - box[0] < 170)) return null;
    boxes.push({ box, y });
    end.push(x1);
  }
  return { seg: { from: t0, to: t1, followers: boxes }, laws, end };
}

type Obs = { status: "clear"; forms: number[] } | { status: "contact"; pair: number; piece: string; housing: string; vertex: number } | { status: "unknown" };
function obstaclesOf(spec: CamSpec, pairs: readonly [number, number][], pieceF: readonly number[], seg: CamSegmentC): Obs {
  const pieces = spec.pieces ?? [], housings = spec.housings ?? [], forms: number[] = [];
  let unknown = false;
  for (const [j, [pi, hi]] of pairs.entries()) {
    const p = pieces[pi]!, h = housings[hi]!, k = pieceF[pi]!, f = spec.followers[k]!, box = seg.followers[k]!.box;
    const vals = p.vertices.map((v) => h.faces.map((x) => faceVal(bodyPoint(f, box, v), x.n, x.o)));
    const hit = vals.findIndex((fv) => fv.every((x) => x[1] < 0));
    if (hit >= 0) return { status: "contact", pair: j, piece: p.id, housing: h.id, vertex: hit };
    const form = h.faces.findIndex((_, fi) => vals.every((fv) => fv[fi]![0] > 0));
    if (form < 0) { unknown = true; forms.push(0); } else forms.push(form);
  }
  return unknown ? { status: "unknown" } : { status: "clear", forms };
}

// ---------------------------------------------------------------- requirement rows
function rowsOf(spec: CamSpecC, segs: readonly CamSegmentC[], claims: readonly CamSegmentClaimC[], liftOff: CamAnswer["liftOff"]): CamRowClaimC[] {
  return (spec.requirements ?? []).map((r) => {
    const k = spec.followers.findIndex((f) => f.id === r.follower), f = spec.followers[k]!;
    const lo = Math.min(r.stroke.from, r.stroke.to), hi = Math.max(r.stroke.from, r.stroke.to);
    let n = 0;
    while (n < segs.length && claims[n]!.seats[k] === "held") n++;
    const held = segs.slice(0, n), pieces: CamRowPieceC[] = [];
    let verified: [number, number] | null = null;
    if (held.length) {
      const s0 = Math.min(held[0]!.from, held.at(-1)!.to), s1 = Math.max(held[0]!.from, held.at(-1)!.to), v0 = Math.max(s0, lo), v1 = Math.min(s1, hi);
      verified = v0 <= v1 ? [v0, v1] : null;
    }
    const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
    if (r.kind === "seated") {
      const off = liftOff && liftOff.follower === f.id && liftOff.at[1] > lo && liftOff.at[0] < hi ? liftOff : undefined;
      return { id: r.id, kind: r.kind, verified, enclosure: null, status: off ? "short" : whole ? "met" : "not_proven", at: off ? off.at : null, pieces };
    }
    for (const seg of held) {
      const a = Math.min(seg.from, seg.to), b = Math.max(seg.from, seg.to);
      if (!(lo === hi ? a <= lo && lo <= b : a < hi && b > lo)) continue;
      pieces.push({ from: seg.from, to: seg.to, value: widen(liftOf(f, seg.followers[k]!.box, r.point, r.dir)) });
    }
    const enclosure = pieces.length ? pieces.map((p) => p.value).reduce(hull) : null;
    const best = pieces.reduce<CamRowPieceC | null>((x, p) => (!x || p.value[0] > x.value[0] ? p : x), null);
    const status = best && best.value[0] >= r.atLeast ? "met" : whole && pieces.length && pieces.every((p) => p.value[1] < r.atLeast) ? "short" : "not_proven";
    return { id: r.id, kind: r.kind, verified, enclosure, status, at: best ? [Math.min(best.from, best.to), Math.max(best.from, best.to)] as const : null, pieces };
  });
}

// ---------------------------------------------------------------- the move
/** Prove a crossed-axes cam move: travel, seats, housings, requirement rows, and the witness. */
export function checkCamMove(spec: CamSpec, opts: CamOptions = {}): CamAnswer {
  const t00 = performance.now();
  const maxStep = opts.maxStep && opts.maxStep > 0 ? opts.maxStep : 2, minStep = opts.minStep && opts.minStep > 0 ? opts.minStep : 2 ** -10;
  const budget = opts.budget ?? 8000;
  const pieces = spec?.pieces ?? [], housings = spec?.housings ?? [];
  const segments: CamSegmentC[] = [], claims: CamSegmentClaimC[] = [];
  let stop: CamStop = "certified", detail: string | undefined, contact: CamAnswer["contact"], liftOff: CamAnswer["liftOff"];
  let problem = camSpecProblem(spec);
  const fids = problem ? [] : spec.followers.map((f) => f.id);
  const pieceF = pieces.map((p) => fids.indexOf(p?.follower)), housingF = housings.map((h) => fids.indexOf(h?.follower));
  if (!problem && (pieceF.some((k) => k < 0) || pieces.some((p) => !p.vertices?.length || !p.vertices.every((v) => Array.isArray(v) && v.length === 3 && v.every(fin)))
    || housingF.some((k) => k < 0) || housings.some((h) => !h.faces?.length || !h.faces.every((x) => Array.isArray(x?.n) && x.n.length === 3 && x.n.every(fin) && fin(x.o)))
    || new Set(pieces.map((p) => p.id)).size !== pieces.length || new Set(housings.map((h) => h.id)).size !== housings.length)) problem = "pieces and housings: a follower, vertices or faces, distinct ids";
  if (problem) { stop = "spec-invalid"; detail = problem; }
  let firstPossible: number | null = null;
  if (!problem) {
    const fl = spec.followers, tracks = fl.map((f) => spec.tracks.find((t) => t.id === f.track)!), omega = spec.speed?.omega ?? 0;
    const pairs: [number, number][] = [];
    for (const [pi] of pieces.entries()) for (const [hi] of housings.entries()) if (pieceF[pi] === housingF[hi]) pairs.push([pi, hi]);
    // The start: each rocker's root by Newton from its reference; the reference names the branch.
    const cur = fl.map((f, k) => (f.kind === "slide" ? 0 : newton(f, camLawAt(tracks[k]!, spec.from - f.azimuth)[0], f.reference)));
    const bad = fl.findIndex((f, k) => f.kind === "rocker" && !(fin(cur[k]) && Math.abs(cur[k]! - f.reference) <= 5));
    if (bad >= 0) { stop = "start-not-assembled"; detail = `${fl[bad]!.id} has no root near its reference angle`; }
    const dir = Math.sign(spec.to - spec.from);
    let t = spec.from, step = maxStep, state = cur, possibleKind: CamStop = "contact-possible", possibleDetail = "";
    while (stop === "certified" && t !== spec.to) {
      if (segments.length >= budget) { stop = "segment-budget"; break; }
      const t1 = (spec.to - (t + dir * step)) * dir <= 0 ? spec.to : t + dir * step;
      const tr = trySegment(spec, tracks, t, t1, state, !segments.length);
      if (!tr) {
        if (step / 2 >= minStep) { step /= 2; continue; }
        stop = "bind-or-unresolved"; detail = `no certified segment past ${t}° at a ${step}° step`; break;
      }
      const seats: CamSeat[] = fl.map((f, k) => {
        if (f.closure === "groove") return "held";
        const { S, scale } = seatS(f, tr.seg.followers[k]!.box, tr.laws[k]!, omega), s = widen(S, scale);
        return s[0] > 0 ? "held" : s[1] < 0 ? "off" : "possible";
      });
      const obs = obstaclesOf(spec, pairs, pieceF, tr.seg);
      const at: readonly [number, number] = [Math.min(t, t1), Math.max(t, t1)];
      // A proven outcome counts only on its premise (crossed-cam-witness.ts): a contact with its follower held up to and
      // through it; a lift-off with every earlier segment's housings clear.
      const cf = obs.status === "contact" ? pieceF[pairs[obs.pair]![0]]! : -1;
      const contactOk = cf >= 0 && seats[cf] === "held" && claims.every((c) => c.seats[cf] === "held");
      const offK = seats.indexOf("off"), offOk = offK >= 0 && claims.every((c) => c.obstacle.status === "clear");
      const soften = (keep: number) => seats.map((s, k) => (s === "off" && k !== keep ? "possible" : s));
      const obsClaim: CamObstacleClaimC = obs.status === "clear" ? { status: "clear", forms: obs.forms } : { status: "possible" };
      if (contactOk) {
        segments.push(tr.seg);
        claims.push({ seats: soften(-1), obstacle: { status: "contact", piece: (obs as { piece: string }).piece, housing: (obs as { housing: string }).housing, vertex: (obs as { vertex: number }).vertex } });
        contact = { follower: fl[cf]!.id, piece: (obs as { piece: string }).piece, housing: (obs as { housing: string }).housing, vertex: (obs as { vertex: number }).vertex, at };
        t = t1; if (t !== spec.to) stop = "contact";
        break;
      }
      if (offOk) {
        segments.push(tr.seg); claims.push({ seats: soften(offK), obstacle: obsClaim });
        liftOff = { follower: fl[offK]!.id, at };
        t = t1; if (t !== spec.to) stop = "lift-off";
        break;
      }
      if (obs.status === "clear" && seats.every((s) => s === "held")) {
        segments.push(tr.seg); claims.push({ seats, obstacle: obsClaim });
        t = t1; state = tr.end; step = Math.min(maxStep, step * 2);
        continue;
      }
      // Undecided: split; at the floor keep it as possible and go on, to find a proven contact or lift-off.
      if (step / 2 >= (firstPossible !== null ? Math.max(minStep, POSSIBLE_STEP) : minStep)) { step /= 2; continue; }
      if (firstPossible === null) {
        firstPossible = t;
        const seat = seats.findIndex((s) => s !== "held");
        possibleKind = seat >= 0 ? "lift-off-possible" : "contact-possible";
        possibleDetail = seat >= 0 ? `${fl[seat]!.id} may lift off its cam from ${t}°` : `a piece may touch a housing from ${t}°`;
      }
      segments.push(tr.seg); claims.push({ seats: soften(-1), obstacle: obsClaim });
      t = t1; state = tr.end; step = Math.min(maxStep, step * 2);
    }
    if (stop === "certified" && firstPossible !== null && !contact && !liftOff) { stop = possibleKind; detail = possibleDetail; }
  }
  const end = segments.length ? segments.at(-1)!.to : spec?.from;
  const reached = segments.length > 0 && end === spec.to;
  const clearAll = claims.every((c) => c.obstacle.status === "clear" && c.seats.every((s) => s === "held"));
  const verdict = contact ? "blocked" : reached && clearAll ? "clear" : "not_proven";
  const firstNot = claims.findIndex((c) => !(c.obstacle.status === "clear" && c.seats.every((s) => s === "held")));
  const clearEnd = firstNot >= 0 ? segments[firstNot]!.from : end;
  const verified: [number, number] = [Math.min(spec?.from, clearEnd), Math.max(spec?.from, clearEnd)];
  const finalStop: CamStop = contact ? "contact" : liftOff ? "lift-off" : verdict === "clear" ? "certified" : stop === "certified" ? "bind-or-unresolved" : stop;
  const travelHalt = reached ? undefined : { reason: finalStop, ...(detail ? { detail } : {}) };
  const rows = problem ? [] : rowsOf(spec, segments, claims, liftOff);
  const travel: CamTravelC = {
    spec: { tracks: spec?.tracks, followers: spec?.followers, from: spec?.from, to: spec?.to, ...(spec?.speed ? { speed: spec.speed } : {}), requirements: spec?.requirements ?? [] },
    segments, state: reached ? "certified" : "halted", certifiedTo: end, ...(travelHalt ? { halt: travelHalt } : {}),
    rows, assumes: CAM_ASSUMES, arithmetic: CAM_ARITHMETIC,
  };
  const obstacles: CamObstaclesC = { travelDigest: "", pieces, housings, claims, verdict, stop: finalStop, verified };
  const witness = sealCam({ schema: CAM_SCHEMA, kind: "crossed", variant: CAM_VARIANT, travel, travelDigest: "", obstacles, obstacleDigest: "", storedDigest: "", digest: "" } as CamWitness);
  return {
    verdict, stop: finalStop, ...(detail && verdict !== "clear" && !contact && !liftOff ? { detail } : {}), requested: [spec?.from, spec?.to], verified, travelTo: end,
    ...(contact ? { contact } : {}), ...(liftOff ? { liftOff } : {}), rows, witness, ms: performance.now() - t00,
  };
}

/** Whether an answer was proven for this spec: a spec changed after the check makes the old answer stale. */
export function camCurrent(answer: CamAnswer, spec: CamSpec): boolean {
  const w = answer.witness, t = w.travel.spec;
  const asked = { tracks: t.tracks, followers: t.followers, from: t.from, to: t.to, speed: t.speed, requirements: t.requirements, pieces: w.obstacles.pieces, housings: w.obstacles.housings };
  const now = { tracks: spec.tracks, followers: spec.followers, from: spec.from, to: spec.to, speed: spec.speed, requirements: spec.requirements ?? [], pieces: spec.pieces ?? [], housings: spec.housings ?? [] };
  try { return camDigest(asked) === camDigest(now); } catch { return false; }
}

/** The second reader: crossed-cam-witness.ts, which imports nothing from this file. */
export function recheckCam(w: CamWitness): CamVerdictC { return checkCamWitness(w); }
export { checkCamWitness, sealCam, CAM_SCHEMA, CAM_VARIANT };
