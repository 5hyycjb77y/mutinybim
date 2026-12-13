// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for planar chain proofs, the chain counterpart of fold-witness.ts.
 * It imports nothing: the loop equations are restated here from the joint list alone,
 * and the interval arithmetic is its own (each result rounded to nearest, then stepped
 * one float outward; cos and sin widened by 8 ulps, since ECMA-262 bounds neither).
 *
 * Unknowns: the pose (x, y, φ) of every link but the ground. Per joint, two equations:
 *   R, point pa on a and pb on b:   Wa(pa) − Wb(pb) = 0
 *   P, line (q, d) on a, point p on b:   d̂a × (Wb(p) − Wa(q)) = 0,   φb − φa = α
 * and one for the driver:  R  φb − φa = θ;   P  d̂a · (Wb(p) − Wa(q)) = s.
 * Per coupling, one:  Σ ratioₖ · value(jointₖ) − offset = 0, value in degrees (R) or length (P),
 * or a leg's length |Wb(to) − Wa(at)| (a rope). A rope must name a hanging body on a slide
 * with a stop; the stops are checked like any other.
 *
 * For each stored segment, over its whole driver interval Θ:
 *  1. Krawczyk with the checker's own m = mid X and Y = J(m, mid Θ)⁻¹: K(X) ⊂ int X.
 *     One closed pose in X for every θ ∈ Θ, and J nonsingular there: no bind.
 *  2. Its own enclosure Z (contracting from X) must lie inside the stored u, and the
 *     joint values it implies inside the stored joints and each joint's stops: what a
 *     consumer reads from the proof is then backed by the checker, not the solver.
 *     Stored link boxes must hold the checker's corner boxes for the declared corners.
 *     The solver pins some coordinates almost exactly (a driver angle, a pivot on the
 *     ground), and its rounding can sit a few ulps inside this checker's, so the stored
 *     u, joints and boxes are confirmed within SLACK (2^-40 relative, at least 2^-40
 *     absolute: about a picometre at metre scale). Existence, uniqueness, the joins and
 *     the stops are checked exactly, with no slack. Link boxes and slide travel derive
 *     from the poses, so they get the poses' slack carried through the link's reach:
 *     after several turns φ is large, and its slack moves a long arm's tip further.
 *  3. Its own root enclosure at the segment's end, which must lie inside the stored end
 *     (within SLACK) and strictly inside the next segment's X, where the root is unique:
 *     the proof is one branch, and the pose it reports at each join is backed.
 * The first segment starts at the claimed `from`; each starts where the last stopped;
 * every segment moves toward `to` and none passes it.
 */

export type CIv = readonly [number, number];
type P2 = readonly [number, number];
export interface CheckerChain {
  readonly ground: string;
  readonly links: readonly { readonly id: string; readonly corners?: readonly P2[] }[];
  readonly joints: readonly (
    | { readonly id: string; readonly kind: "R"; readonly a: string; readonly b: string; readonly at: { readonly a: P2; readonly b: P2 }; readonly stops?: { readonly min?: number; readonly max?: number } }
    | { readonly id: string; readonly kind: "P"; readonly a: string; readonly b: string; readonly line: { readonly at: P2; readonly dir: P2 }; readonly point: P2; readonly angleDeg?: number; readonly stops?: { readonly min?: number; readonly max?: number } }
  )[];
  readonly driver: string;
  readonly couplings?: readonly { readonly id: string; readonly terms: readonly { readonly joint: string; readonly ratio: number }[]; readonly offset?: number; readonly taut?: { readonly hangsOn: string } }[];
  readonly legs?: readonly { readonly id: string; readonly a: string; readonly at: P2; readonly b: string; readonly to: P2 }[];
}
export interface CheckerSegment {
  readonly from: number;
  readonly to: number;
  readonly u: readonly CIv[];
  readonly poses: Readonly<Record<string, { readonly box: { readonly x: CIv; readonly y: CIv } }>>;
  readonly joints: Readonly<Record<string, CIv>>;
  readonly box: readonly CIv[];
  readonly end: readonly CIv[];
}
export type ChainFault = "bad-input" | "start" | "gap" | "direction" | "krawczyk" | "enclosure" | "joint" | "stop" | "pose" | "end" | "join";
export type ChainVerdict = { ok: true; to: number; segments: number } | { ok: false; segment: number; reason: ChainFault };

const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): CIv => [nextDown(lo), nextUp(hi)];
const pt = (x: number): CIv => [x, x];
const Z0: CIv = [0, 0];
const add = (x: CIv, y: CIv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: CIv, y: CIv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: CIv, y: CIv): CIv {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const inside = (x: CIv, y: CIv) => x[0] > y[0] && x[1] < y[1];
/** √ and 1/y are correctly rounded in IEEE 754, so one float outward each way holds them. */
const sqrtC = (x: CIv): CIv => iv(Math.sqrt(Math.max(0, x[0])), Math.sqrt(Math.max(0, x[1])));
const recipC = (y: CIv): CIv => (y[0] > 0 || y[1] < 0 ? iv(1 / y[1], 1 / y[0]) : [-Infinity, Infinity]);
export const SLACK = 2 ** -40;
const loose = (y: CIv): CIv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
/** x ⊆ y up to SLACK: for stored enclosures only. */
const held = (x: CIv, y: CIv) => within(x, loose(y));
/** x ⊆ y up to SLACK plus `extra`: a value derived from stored poses, whose own SLACK it carries. */
const heldBy = (x: CIv, y: CIv, extra: number) => { const l = loose(y); return within(x, [l[0] - extra, l[1] + extra]); };
const mag = (x: CIv) => Math.max(1, Math.abs(x[0]), Math.abs(x[1]));
/** How far SLACK on the stored poses can move a point `reach` from a link's origin. After
 * several turns φ is large, and its slack swings a long arm further than the point's own. */
function poseSlack(s: Shape, u: readonly CIv[], reach: number): number {
  let pos = 0, phi = 0;
  for (const k of s.index.values()) {
    pos = Math.max(pos, mag(u[3 * k]!), mag(u[3 * k + 1]!));
    phi = Math.max(phi, mag(u[3 * k + 2]!));
  }
  return 2 * SLACK * (pos + reach * phi);
}
const within = (x: CIv, y: CIv) => x[0] >= y[0] && x[1] <= y[1];
const meet = (x: CIv, y: CIv): CIv => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const midOf = (x: CIv) => x[0] / 2 + x[1] / 2;
function widen(v: number, n = 8): CIv {
  let lo = v, hi = v;
  for (let i = 0; i < n; i++) { lo = nextDown(lo); hi = nextUp(hi); }
  return [lo, hi];
}
/** cos over an interval: endpoints widened, extrema added when a peak may lie inside. */
function trig(f: (x: number) => number, peak: number, t: CIv): CIv {
  if (!(t[1] - t[0] < 6)) return [-1, 1];
  const a = widen(f(t[0])), b = widen(f(t[1]));
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  const slack = 1e-9 * Math.max(1, Math.abs(t[0]), Math.abs(t[1]));
  const hits = (off: number) => { // a point off + 2kπ in [t0 − slack, t1 + slack]?
    const k = Math.ceil((t[0] - slack - off) / (2 * Math.PI));
    return off + 2 * k * Math.PI <= t[1] + slack;
  };
  if (hits(peak)) hi = 1;
  if (hits(peak + Math.PI)) lo = -1;
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const cosI = (t: CIv) => trig(Math.cos, 0, t);
const sinI = (t: CIv) => trig(Math.sin, Math.PI / 2, t);
/** π/180 and 180/π to within one ulp each way: Math.PI is within 4e-17 of π relative, and one
 * division rounds within 1.2e-16; one ulp at these magnitudes is at least 1.4e-16 relative. */
const RAD: CIv = [nextDown(Math.PI / 180), nextUp(Math.PI / 180)];
const DEG: CIv = [nextDown(180 / Math.PI), nextUp(180 / Math.PI)];

/** Interval forward mode: value and gradient over the unknowns. */
interface Dv { readonly v: CIv; readonly d: readonly CIv[] }

interface Shape { readonly n: number; readonly index: ReadonlyMap<string, number>; readonly rDriver: boolean; readonly corners: ReadonlyMap<string, readonly P2[]> }

function shape(ch: CheckerChain): Shape | null {
  const moving = ch.links.map((l) => l.id).filter((id) => id !== ch.ground);
  const index = new Map(moving.map((id, k) => [id, k]));
  const driver = ch.joints.find((j) => j.id === ch.driver);
  const known = (id: string) => id === ch.ground || index.has(id);
  const couplings = ch.couplings ?? [], legs = ch.legs ?? [];
  if (!driver || index.size !== moving.length || 2 * ch.joints.length + 1 + couplings.length !== 3 * moving.length) return null;
  const isLeg = (id: string) => legs.some((l) => l.id === id);
  for (const l of legs) if (!known(l.a) || !known(l.b) || ch.joints.some((j) => j.id === l.id) || ![...l.at, ...l.to].every(Number.isFinite)) return null;
  for (const c of couplings) {
    if (!Array.isArray(c.terms) || !c.terms.length || !Number.isFinite(c.offset ?? 0) || new Set(c.terms.map((t) => t.joint)).size !== c.terms.length ||
      !c.terms.every((t) => Number.isFinite(t.ratio) && t.ratio !== 0 && (ch.joints.some((j) => j.id === t.joint) || isLeg(t.joint)))) return null;
    if (!c.terms.some((t) => isLeg(t.joint))) continue;
    // A rope holds only while taut: it must name a hanging body on a slide with a stop.
    const hang = ch.joints.find((j) => j.id === c.taut?.hangsOn);
    if (!hang || hang.kind !== "P" || (hang.stops?.min === undefined && hang.stops?.max === undefined)) return null;
  }
  const corners = new Map<string, P2[]>();
  for (const j of ch.joints) {
    if (!known(j.a) || !known(j.b) || j.a === j.b) return null;
    const pts: [string, P2][] = j.kind === "R" ? [[j.a, j.at.a], [j.b, j.at.b]] : [[j.a, j.line.at], [j.b, j.point]];
    for (const [id, p] of pts) if (id !== ch.ground) corners.set(id, [...(corners.get(id) ?? []), p]);
    if (j.kind === "P" && !(Math.hypot(j.line.dir[0], j.line.dir[1]) > 0)) return null;
  }
  for (const l of ch.links) if (l.corners?.length && l.id !== ch.ground) corners.set(l.id, [...l.corners]);
  return { n: 3 * moving.length, index, rDriver: driver.kind === "R", corners };
}

function equations(ch: CheckerChain, s: Shape, u: readonly CIv[], theta: CIv): Dv[] {
  const n = s.n, zero = (): CIv[] => Array<CIv>(n).fill(Z0);
  const k0 = (x: CIv): Dv => ({ v: x, d: zero() });
  const dA = (a: Dv, b: Dv): Dv => ({ v: add(a.v, b.v), d: a.d.map((x, i) => add(x, b.d[i]!)) });
  const dS = (a: Dv, b: Dv): Dv => ({ v: sub(a.v, b.v), d: a.d.map((x, i) => sub(x, b.d[i]!)) });
  const dM = (a: Dv, b: Dv): Dv => ({ v: mul(a.v, b.v), d: a.d.map((x, i) => add(mul(a.v, b.d[i]!), mul(b.v, x))) });
  const dK = (a: Dv, c: number): Dv => ({ v: mul(pt(c), a.v), d: a.d.map((x) => mul(pt(c), x)) });
  const unit = (i: number): Dv => ({ v: u[i]!, d: Array.from({ length: n }, (_, k) => (k === i ? pt(1) : Z0)) });
  const frame = (id: string) => {
    const k = s.index.get(id);
    if (k === undefined) return null;
    const phi = unit(3 * k + 2), sn = sinI(phi.v), cs = cosI(phi.v);
    return { x: unit(3 * k), y: unit(3 * k + 1), phi, c: { v: cs, d: phi.d.map((x) => mul(sub(Z0, sn), x)) }, s: { v: sn, d: phi.d.map((x) => mul(cs, x)) } };
  };
  const rot = (f: NonNullable<ReturnType<typeof frame>>, p: P2): [Dv, Dv] =>
    [dS(dK(f.c, p[0]), dK(f.s, p[1])), dA(dK(f.s, p[0]), dK(f.c, p[1]))];
  const world = (id: string, p: P2): [Dv, Dv] => {
    const f = frame(id);
    if (!f) return [k0(pt(p[0])), k0(pt(p[1]))];
    const [rx, ry] = rot(f, p);
    return [dA(f.x, rx), dA(f.y, ry)];
  };
  const angle = (id: string) => frame(id)?.phi ?? k0(Z0);
  const out: Dv[] = [];
  const values = new Map<string, Dv>();
  for (const j of ch.joints) {
    const rel = dS(angle(j.b), angle(j.a)), drives = j.id === ch.driver;
    if (j.kind === "R") {
      const [ax, ay] = world(j.a, j.at.a), [bx, by] = world(j.b, j.at.b);
      out.push(dS(ax, bx), dS(ay, by));
      if (drives) out.push(dS(rel, k0(theta)));
      values.set(j.id, { v: mul(DEG, rel.v), d: rel.d.map((x) => mul(DEG, x)) });
      continue;
    }
    const len = Math.hypot(j.line.dir[0], j.line.dir[1]), d: P2 = [j.line.dir[0] / len, j.line.dir[1] / len];
    const fa = frame(j.a);
    const [dx, dy] = fa ? rot(fa, d) : [k0(pt(d[0])), k0(pt(d[1]))];
    const [qx, qy] = world(j.a, j.line.at), [px, py] = world(j.b, j.point);
    const vx = dS(px, qx), vy = dS(py, qy);
    out.push(dS(dM(dx, vy), dM(dy, vx)));
    out.push(dS(rel, k0(mul(pt(j.angleDeg ?? 0), RAD))));
    const travel = dA(dM(dx, vx), dM(dy, vy));
    if (drives) out.push(dS(travel, k0(theta)));
    values.set(j.id, travel);
  }
  for (const l of ch.legs ?? []) {
    const [ax, ay] = world(l.a, l.at), [bx, by] = world(l.b, l.to);
    const dx = dS(bx, ax), dy = dS(by, ay), sq = dA(dM(dx, dx), dM(dy, dy));
    const len = sqrtC(sq.v), half = mul(pt(0.5), recipC(len));
    values.set(l.id, { v: len, d: sq.d.map((x) => mul(half, x)) });
  }
  for (const c of ch.couplings ?? []) {
    let row = k0(pt(-(c.offset ?? 0)));
    for (const t of c.terms) row = dA(row, dK(values.get(t.joint)!, t.ratio));
    out.push(row);
  }
  return out;
}

function invert(A: readonly (readonly number[])[]): number[][] | null {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, k) => (k === i ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (!(Math.abs(M[p]![c]!) > 1e-300)) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]![c]!;
    for (let k = 0; k < 2 * n; k++) M[c]![k]! /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]!;
      for (let k = 0; k < 2 * n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const Y = M.map((r) => r.slice(n));
  return Y.every((r) => r.every(Number.isFinite)) ? Y : null;
}

/** K(X) over Θ with m = mid X and Y = J(m, θm)⁻¹; null if Y is unusable. */
function krawczyk(ch: CheckerChain, s: Shape, X: readonly CIv[], theta: CIv, thetaMid: number): CIv[] | null {
  const m = X.map(midOf);
  const Jm = equations(ch, s, m.map(pt), pt(thetaMid)).map((e) => e.d.map(midOf));
  const Y = invert(Jm);
  if (!Y) return null;
  const Fm = equations(ch, s, m.map(pt), theta).map((e) => e.v);
  const JX = equations(ch, s, X, theta).map((e) => e.d);
  return X.map((_, i) => {
    let acc = pt(m[i]!);
    for (let k = 0; k < s.n; k++) acc = sub(acc, mul(pt(Y[i]![k]!), Fm[k]!));
    for (let j = 0; j < s.n; j++) {
      let c = pt(i === j ? 1 : 0);
      for (let k = 0; k < s.n; k++) c = sub(c, mul(pt(Y[i]![k]!), JX[k]![j]!));
      acc = add(acc, mul(c, sub(X[j]!, pt(m[j]!))));
    }
    return acc;
  });
}

function contract(ch: CheckerChain, s: Shape, X: readonly CIv[], theta: CIv, thetaMid: number, steps: number): CIv[] {
  let z = [...X];
  for (let i = 0; i < steps; i++) {
    const K = krawczyk(ch, s, z, theta, thetaMid);
    if (!K) break;
    z = z.map((x, k) => meet(K[k]!, x));
  }
  return z;
}

function jointValues(ch: CheckerChain, s: Shape, z: readonly CIv[]): Map<string, CIv> {
  const pose = (id: string) => {
    const k = s.index.get(id);
    return k === undefined ? { x: Z0, y: Z0, phi: Z0 } : { x: z[3 * k]!, y: z[3 * k + 1]!, phi: z[3 * k + 2]! };
  };
  const w = (p: ReturnType<typeof pose>, q: P2): [CIv, CIv] => {
    const c = cosI(p.phi), sn = sinI(p.phi);
    return [add(p.x, sub(mul(c, pt(q[0])), mul(sn, pt(q[1])))), add(p.y, add(mul(sn, pt(q[0])), mul(c, pt(q[1]))))];
  };
  const out = new Map<string, CIv>();
  for (const j of ch.joints) {
    const a = pose(j.a), b = pose(j.b);
    if (j.kind === "R") { out.set(j.id, mul(sub(b.phi, a.phi), DEG)); continue; }
    const len = Math.hypot(j.line.dir[0], j.line.dir[1]), d: P2 = [j.line.dir[0] / len, j.line.dir[1] / len];
    const c = cosI(a.phi), sn = sinI(a.phi);
    const dx = sub(mul(c, pt(d[0])), mul(sn, pt(d[1]))), dy = add(mul(sn, pt(d[0])), mul(c, pt(d[1])));
    const [px, py] = w(b, j.point), [qx, qy] = w(a, j.line.at);
    out.set(j.id, add(mul(dx, sub(px, qx)), mul(dy, sub(py, qy))));
  }
  return out;
}

function poseBoxesHold(s: Shape, z: readonly CIv[], seg: CheckerSegment): boolean {
  for (const [id, k] of s.index) {
    const extra = poseSlack(s, seg.u, Math.max(0, ...(s.corners.get(id) ?? [[0, 0] as P2]).map((q) => Math.hypot(q[0], q[1]))));
    const stored = seg.poses[id]?.box;
    if (!stored) return false;
    const x = z[3 * k]!, y = z[3 * k + 1]!, phi = z[3 * k + 2]!, c = cosI(phi), sn = sinI(phi);
    for (const q of s.corners.get(id) ?? [[0, 0] as P2]) {
      const wx = add(x, sub(mul(c, pt(q[0])), mul(sn, pt(q[1]))));
      const wy = add(y, add(mul(sn, pt(q[0])), mul(c, pt(q[1]))));
      if (!heldBy(wx, stored.x, extra) || !heldBy(wy, stored.y, extra)) return false;
    }
  }
  return true;
}

function checkSegment(ch: CheckerChain, s: Shape, seg: CheckerSegment): ChainFault | CIv[] {
  const lo = Math.min(seg.from, seg.to), hi = Math.max(seg.from, seg.to);
  const toSolver = (a: number, b: number): CIv => (s.rDriver ? mul([a, b], RAD) : [a, b]);
  const theta = toSolver(lo, hi), thetaMid = midOf(theta);
  const K = krawczyk(ch, s, seg.box, theta, thetaMid);
  if (!K || !K.every((k, i) => inside(k, seg.box[i]!))) return "krawczyk";
  const z = contract(ch, s, K.map((k, i) => meet(k, seg.box[i]!)), theta, thetaMid, 2);
  if (!z.every((x, i) => held(x, seg.u[i]!))) return "enclosure";
  for (const [id, v] of jointValues(ch, s, z)) {
    const stored = seg.joints[id], j = ch.joints.find((x) => x.id === id)!;
    const reach = j.kind === "R" ? 0 : Math.hypot(...j.point) + Math.hypot(...j.line.at);
    if (!stored || !heldBy(v, stored, j.kind === "R" ? 0 : poseSlack(s, seg.u, reach))) return "joint";
    if ((j.stops?.min !== undefined && !(v[0] >= j.stops.min)) || (j.stops?.max !== undefined && !(v[1] <= j.stops.max))) return "stop";
  }
  if (!poseBoxesHold(s, z, seg)) return "pose";
  // The stored end root is what the next segment joins on and what a consumer reads as
  // the pose at `to`: the checker's own end root must lie inside it.
  const te = toSolver(seg.to, seg.to);
  const end = contract(ch, s, seg.box, te, midOf(te), 40);
  return end.every((x, i) => held(x, seg.end[i]!)) ? end : "end";
}

const finiteIv = (x: unknown): x is CIv => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[0] <= x[1];

/** Re-verify a chain proof: one unbinding branch from `from` toward `to`, within its stops. */
export function checkChainWitness(ch: CheckerChain, run: { readonly from: number; readonly to: number }, segments: readonly CheckerSegment[]): ChainVerdict {
  const s = shape(ch);
  if (!s || !Number.isFinite(run.from) || !Number.isFinite(run.to)) return { ok: false, segment: -1, reason: "bad-input" };
  const dir = Math.sign(run.to - run.from);
  let prevEnd: CIv[] | null = null;
  for (const [i, seg] of segments.entries()) {
    const ok = [seg.u, seg.box, seg.end].every((v) => Array.isArray(v) && v.length === s.n && v.every(finiteIv))
      && Number.isFinite(seg.from) && Number.isFinite(seg.to) && Object.values(seg.joints ?? {}).every(finiteIv);
    if (!ok) return { ok: false, segment: i, reason: "bad-input" };
    if (i === 0 && seg.from !== run.from) return { ok: false, segment: i, reason: "start" };
    if (i > 0 && seg.from !== segments[i - 1]!.to) return { ok: false, segment: i, reason: "gap" };
    if (dir === 0 || Math.sign(seg.to - seg.from) !== dir || (seg.to - run.to) * dir > 0) return { ok: false, segment: i, reason: "direction" };
    const end = checkSegment(ch, s, seg);
    if (typeof end === "string") return { ok: false, segment: i, reason: end };
    if (prevEnd && !prevEnd.every((e, k) => inside(e, seg.box[k]!))) return { ok: false, segment: i, reason: "join" };
    prevEnd = end;
  }
  return { ok: true, to: segments.at(-1)?.to ?? run.from, segments: segments.length };
}
