// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for a lift witness (`mutiny.spatial/2`, kind "lift"; lift.ts makes them).
 *
 * It imports nothing from the solver: from chain-witness.ts only its public verdict checkChainWitness, which
 * re-proves the planar travel; from the kernel only canonical JSON and SHA-256. Its own interval arithmetic:
 * each result rounded to nearest, then stepped one float outward; cos and sin widened by 2^-50 absolute, with
 * ±1 wherever a peak may lie (ECMA-262 bounds neither, real engines are within an ulp).
 *
 *  0. Envelope (spatial-schema.ts): schema "mutiny.spatial/2" and kind "lift"; any other kind is refused ("kind"),
 *     a crossed witness under the legacy string `mutiny.witness.spatial/1` included. Read as "legacy schema", with
 *     its digests checked as they were written then: `mutiny.spatial/1` (round 14: digests over every number,
 *     engine trig included), and with no obstacleDigest (written before the envelope was unified).
 *  1. Digests (spatial-schema.ts): travelDigest over the travel's declared view (LIFT_TRAVEL_STORED left out),
 *     obstacleDigest over the obstacle part's, digest over the envelope's head, storedDigest over every number as
 *     written. All from the witness as written; this file never hashes a number it computed.
 *  2. Travel: checkChainWitness accepts the planar segments; it stops at certifiedTo; the state says so.
 *  3. Lift: every law is well formed, and per segment the checker's own w (re-derived from the law and the
 *     joint values the chain checker backed; the driver's own value where the law reads the driver) lies in
 *     the stored lift, within SLACK. A forged lead or a narrowed lift fails here.
 *  4. Reference pose and stored preconditioners: well formed, the reference inside the first segment.
 *  5. Obstacles: the cells run from driver.from without gaps, in travel order, each inside its segment; each cell's
 *     stored lift holds the checker's own (re-derived as in 3); per pair
 *     the separator holds over the whole cell in this file's arithmetic ("below", "above", or a plan axis, with
 *     n·p for a link hinged to the ground by the driver in the centred form about the cell's middle ∩ the
 *     natural form, from u otherwise). A contact re-derives a plan certificate and a strict band overlap at every
 *     driver value in its cell, and lies at or past the clear prefix, inside the certified travel.
 *  6. The verdict is re-derived from what was re-derived (Blocked: a contact; Clear: the whole travel certified
 *     and cleared, and the whole hold; else Not proven) and must equal the stated one. So no Blocked or Not
 *     proven can be restated as Clear without covering cells that hold.
 *
 * Pieces are taken as the convex hulls of their points (declared, `convex-pieces`): a non-convex piece
 * would make a plan certificate unsound, as in the planar checker.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { checkChainWitness, type CheckerChain, type CheckerSegment } from "./chain-witness";

type Iv = readonly [number, number];
type Q2 = readonly [number, number];
export type LiftFault = "schema" | "kind" | "digest" | "travel-digest" | "obstacle-digest" | "stored-digest" | "travel" | "range" | "lift" | "reference" | "precond" | "scene" | "cells" | "separator" | "contact" | "hold" | "verdict";
export type LiftCheck =
  | { readonly status: "ok"; readonly verdict: "clear" | "blocked" | "not_proven";
      readonly verified: { readonly travel: Iv; readonly clear: Iv; readonly hold?: Iv };
      readonly contact: { readonly phase: "travel" | "hold"; readonly at: Iv; readonly link: string; readonly obstacle: string; readonly body: Iv; readonly band: Iv } | null;
      readonly cells: number; readonly pairs: number;
      /** Set for a witness written before the envelope was unified (no obstacleDigest). */
      readonly legacy?: string }
  | { readonly status: "rejected"; readonly reason: LiftFault; readonly detail?: string };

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
const neg = (x: Iv): Iv => [-x[1], -x[0]];
function mul(x: Iv, y: Iv): Iv {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
const div = (x: Iv, y: Iv): Iv => (y[0] > 0 || y[1] < 0 ? mul(x, iv(1 / y[1], 1 / y[0])) : [-Infinity, Infinity]);
const TRIG = 2 ** -50;
function cosL(t: Iv): Iv {
  const [a, b] = t;
  if (!(b - a < 6) || !(Math.abs(a) <= 2 ** 40 && Math.abs(b) <= 2 ** 40)) return [-1, 1];
  let lo = Math.min(Math.cos(a), Math.cos(b)) - TRIG, hi = Math.max(Math.cos(a), Math.cos(b)) + TRIG;
  for (let k = Math.floor(a / Math.PI) - 1; k <= Math.ceil(b / Math.PI) + 1; k++) {
    const c = k * Math.PI, e = 1e-12 * Math.max(1, Math.abs(c));
    if (c + e >= a && c - e <= b) { if (k % 2 === 0) hi = 1; else lo = -1; }
  }
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const sinL = (t: Iv): Iv => cosL(sub(t, iv(Math.PI / 2, Math.PI / 2)));
/** π/180 to within one ulp each way. */
const RAD: Iv = [down(Math.PI / 180), up(Math.PI / 180)];
const SLACK = 2 ** -40;
const loose = (y: Iv): Iv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
const within = (x: Iv, y: Iv) => x[0] <= x[1] && x[0] >= y[0] && x[1] <= y[1];
const widen = (x: Iv): Iv => { const w = 2 ** -36 * Math.max(1, Math.abs(x[0]), Math.abs(x[1])); return [x[0] - w, x[1] + w]; };
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const finIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const finQ = (q: unknown): q is Q2 => Array.isArray(q) && q.length === 2 && fin(q[0]) && fin(q[1]);
const meet = (a: Iv, b: Iv): Iv => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const dot = (n: readonly [Iv, Iv], p: readonly [Iv, Iv]) => add(mul(n[0], p[0]), mul(n[1], p[1]));

// --- the witness, restated ------------------------------------------------------------------------------------
type Law = { link: string; lead?: { joint: string; rate: number; at?: number }; base?: number; own?: { from: number; to: number } };
type Piece = { foot: readonly Q2[]; band: Iv };
type Sep = { by: "below" | "above" } | { by: "plan"; axis: Q2 };
type Cell = { phase: "travel" | "hold"; from: number; to: number; seg: number; sep: readonly Sep[]; w: Record<string, Iv> };
type Cert = { kind: "body-vertex"; i: number } | { kind: "obstacle-vertex"; j: number } | { kind: "edges"; a: readonly [number, number]; b: readonly [number, number] };
type Contact = { phase: "travel" | "hold"; from: number; to: number; seg: number; link: string; piece: number; obstacle: string; opiece: number; plan: Cert };
interface Travel {
  chain: CheckerChain; driver: { joint: string; unit: string; from: number; to: number }; lifts: readonly Law[];
  hold?: { lifts: readonly { link: string; from: number; to: number }[] };
  state: string; certifiedTo: number; halt?: unknown; segments: readonly CheckerSegment[];
  lift: readonly Record<string, Iv>[];
  reference?: { at: number; poses: Record<string, { x: number; y: number; deg: number; w: number }> };
  precond?: readonly (readonly (readonly number[])[] | null)[];
}
interface Claims {
  bodies: readonly { link: string; pieces: readonly Piece[] }[]; obstacles: readonly { id: string; pieces: readonly Piece[] }[];
  cells: readonly Cell[]; clearTo: number; holdClearTo?: number; contact: Contact | null; verdict: string; stop: unknown; form: unknown;
}
export interface LiftWitnessIn { schema: string; kind: string; travel: Travel; travelDigest: string; obstacles: Claims; obstacleDigest?: string; storedDigest?: string; assumes: unknown; arithmetic: unknown; digest: string }

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
/** Stored paths (spatial-schema.ts): the proof's layout, numbers that come through engine trig, free text that may quote them. */
export const LIFT_TRAVEL_STORED: readonly string[] = ["segments", "lift", "reference.poses", "precond", "halt.detail"];
export const LIFT_OBSTACLES_STORED: readonly string[] = ["cells", "contact.from", "contact.to", "contact.seg", "contact.plan", "contact.height", "stop.detail"];
function declaredView(v: unknown, stored: readonly string[], p = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => declaredView(x, stored, `${p}[]`));
  if (v !== null && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) { const q = p ? `${p}.${k}` : k; if (!stored.includes(q)) o[k] = declaredView(x, stored, q); }
    return o;
  }
  return v;
}
/** The four digests of a `mutiny.spatial/2` lift witness, from the witness as written (its own digests ignored). */
export function liftSeals(w: { travel: unknown; obstacles: unknown; digest?: unknown; storedDigest?: unknown }): { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const { digest: _d, storedDigest: _s, ...body } = w;
  const { travel: _t, obstacles: _o, ...head } = body;
  return { travelDigest: sha(declaredView(w.travel, LIFT_TRAVEL_STORED)), obstacleDigest: sha(declaredView(w.obstacles, LIFT_OBSTACLES_STORED)), storedDigest: sha(body), digest: sha(head) };
}
/** A lift witness with every digest written afresh. */
export function sealLift<W extends { travel: unknown; obstacles: unknown }>(w: W): W & { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const a = liftSeals(w), x = { ...w, travelDigest: a.travelDigest, obstacleDigest: a.obstacleDigest }, b = liftSeals(x);
  return { ...x, storedDigest: b.storedDigest, digest: b.digest };
}
function allFinite(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(allFinite);
  if (v && typeof v === "object") return Object.values(v).every(allFinite);
  return true;
}

// --- poses over a cell ----------------------------------------------------------------------------------------
interface Placer { place(l: Q2): [Iv, Iv]; unplace(q: Q2): [Iv, Iv]; proj(n: Q2, l: Q2): Iv }
const rot = (c: Iv, s: Iv, v: readonly [Iv, Iv]): [Iv, Iv] => [sub(mul(c, v[0]), mul(s, v[1])), add(mul(s, v[0]), mul(c, v[1]))];
function hingeOf(ch: CheckerChain, link: string): { G: Q2; L: Q2; sign: number } | null {
  if (ch.drivers) return null;
  const j = ch.joints.find((x) => x.id === ch.driver);
  if (!j || j.kind !== "R") return null;
  if (j.a === ch.ground && j.b === link) return { G: j.at.a, L: j.at.b, sign: 1 };
  if (j.b === ch.ground && j.a === link) return { G: j.at.b, L: j.at.a, sign: -1 };
  return null;
}
/** p = G + R(σθ)(l − L): the R joint's two rows, solved, at every θ in the cell (the travel is certified there). */
function hingePlacer(h: { G: Q2; L: Q2; sign: number }, theta: Iv): Placer {
  const ph = (t: Iv) => mul(mul(t, RAD), P(h.sign));
  const PHI = ph(theta), c = cosL(PHI), s = sinL(PHI);
  const tm = theta[0] / 2 + theta[1] / 2, PM = ph(P(tm)), cm = cosL(PM), sm = sinL(PM);
  const G: [Iv, Iv] = [P(h.G[0]), P(h.G[1])];
  const d = (l: Q2): [Iv, Iv] => [sub(P(l[0]), P(h.L[0])), sub(P(l[1]), P(h.L[1]))];
  return {
    place: (l) => { const r = rot(c, s, d(l)); return [add(G[0], r[0]), add(G[1], r[1])]; },
    unplace: (q) => { const r = rot(c, neg(s), [sub(P(q[0]), G[0]), sub(P(q[1]), G[1])]); return [add(P(h.L[0]), r[0]), add(P(h.L[1]), r[1])]; },
    proj: (n, l) => {
      const N: [Iv, Iv] = [P(n[0]), P(n[1])], dl = d(l);
      const natural = add(dot(N, G), dot(N, rot(c, s, dl)));
      // Centred form: f(φ) = n·G + A cos φ + B sin φ about φm, slope −A sin φ + B cos φ over the cell.
      const A = add(mul(N[0], dl[0]), mul(N[1], dl[1])), B = sub(mul(N[1], dl[0]), mul(N[0], dl[1]));
      const centred = add(add(dot(N, G), add(mul(A, cm), mul(B, sm))), mul(add(mul(A, neg(s)), mul(B, c)), sub(PHI, PM)));
      const m = meet(natural, centred);
      return m[0] <= m[1] ? m : natural;
    },
  };
}
function uPlacer(u: readonly Iv[], k: number): Placer | null {
  const x0 = u[3 * k], y0 = u[3 * k + 1], f0 = u[3 * k + 2];
  if (!x0 || !y0 || !f0) return null;
  const x = widen(x0), y = widen(y0), f = widen(f0), c = cosL(f), s = sinL(f);
  const place = (l: Q2): [Iv, Iv] => [add(x, sub(mul(c, P(l[0])), mul(s, P(l[1])))), add(y, add(mul(s, P(l[0])), mul(c, P(l[1]))))];
  return {
    place,
    unplace: (q) => { const du = sub(P(q[0]), x), dv = sub(P(q[1]), y); return [add(mul(c, du), mul(s, dv)), sub(mul(c, dv), mul(s, du))]; },
    proj: (n, l) => dot([P(n[0]), P(n[1])], place(l)),
  };
}

// --- hulls and certificates -----------------------------------------------------------------------------------
function hull(pts: readonly Q2[]): Q2[] {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: Q2, a: Q2, b: Q2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Q2[]) => {
    const h: Q2[] = [];
    for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); }
    return h.slice(0, -1);
  };
  return [...half(s), ...half([...s].reverse())];
}
const orient = (a: readonly [Iv, Iv], b: readonly [Iv, Iv], p: readonly [Iv, Iv]) => sub(mul(sub(b[0], a[0]), sub(p[1], a[1])), mul(sub(b[1], a[1]), sub(p[0], a[0])));
const ex = (q: Q2): [Iv, Iv] => [P(q[0]), P(q[1])];
/** Strictly left of every edge of a closed chain of the set's points: winding ≥ 1, so inside the hull (sound for a float hull). */
const strictlyIn = (h: readonly Q2[], p: readonly [Iv, Iv]) => h.length >= 3 && h.every((q, i) => orient(ex(q), ex(h[(i + 1) % h.length]!), p)[0] > 0);
const sgn = (x: Iv) => (x[0] > 0 ? 1 : x[1] < 0 ? -1 : 0);

function sepHolds(place: Placer, w: Iv, body: Piece, ob: Piece, sep: Sep): boolean {
  if (sep?.by === "below") return add(P(body.band[1]), w)[1] < ob.band[0];
  if (sep?.by === "above") return add(P(body.band[0]), w)[0] > ob.band[1];
  if (sep?.by !== "plan" || !finQ(sep.axis) || (sep.axis[0] === 0 && sep.axis[1] === 0)) return false;
  const n = sep.axis;
  let hiA = -Infinity, loB = Infinity;
  for (const l of body.foot) hiA = Math.max(hiA, place.proj(n, l)[1]);
  for (const q of ob.foot) loB = Math.min(loB, dot([P(n[0]), P(n[1])], ex(q))[0]);
  return hiA < loB;
}
function certHolds(place: Placer, w: Iv, body: Piece, ob: Piece, cert: Cert): boolean {
  // Strict band overlap at every w: the body's bottom stays under the obstacle's top, its top over the obstacle's bottom.
  if (!(add(P(body.band[0]), w)[1] < ob.band[1] && ob.band[0] < add(P(body.band[1]), w)[0])) return false;
  if (cert?.kind === "body-vertex") { const q = body.foot[cert.i]; return !!q && strictlyIn(hull(ob.foot), place.place(q)); }
  if (cert?.kind === "obstacle-vertex") { const q = ob.foot[cert.j]; return !!q && strictlyIn(hull(body.foot), place.unplace(q)); }
  if (cert?.kind !== "edges" || !Array.isArray(cert.a) || !Array.isArray(cert.b)) return false;
  const a1 = body.foot[cert.a[0]], a2 = body.foot[cert.a[1]], b1 = ob.foot[cert.b[0]], b2 = ob.foot[cert.b[1]];
  if (!a1 || !a2 || !b1 || !b2) return false;
  const A1 = place.place(a1), A2 = place.place(a2), B1 = ex(b1), B2 = ex(b2);
  return sgn(orient(B1, B2, A1)) * sgn(orient(B1, B2, A2)) === -1 && sgn(orient(A1, A2, B1)) * sgn(orient(A1, A2, B2)) === -1;
}

const reject = (reason: LiftFault, detail?: string): LiftCheck => ({ status: "rejected", reason, ...(detail ? { detail } : {}) });
const pieceOk = (p: Piece | undefined) => !!p && Array.isArray(p.foot) && p.foot.length >= 3 && p.foot.every(finQ) && finIv(p.band) && p.band[0] < p.band[1];

/** Re-check a lift witness. */
export function checkLiftWitness(w: LiftWitnessIn): LiftCheck {
  if (w?.schema !== "mutiny.spatial/2" && w?.schema !== "mutiny.spatial/1" && w?.schema !== "mutiny.witness.spatial/1") return reject("schema");
  if (w.kind !== "lift") return reject("kind", `a ${String(w.kind)} witness: this checker reads kind "lift"`);
  if (w.schema === "mutiny.witness.spatial/1" || !w.travel || !w.obstacles) return reject("schema");
  if (!allFinite(w)) return reject("digest", "a number is not finite");
  const t = w.travel;
  let legacy: string | undefined;
  if (w.schema === "mutiny.spatial/2") {
    const s = liftSeals(w);
    if (s.travelDigest !== w.travelDigest) return reject("travel-digest");
    if (s.obstacleDigest !== w.obstacleDigest) return reject("obstacle-digest");
    if (s.storedDigest !== w.storedDigest) return reject("stored-digest");
    if (s.digest !== w.digest) return reject("digest");
  } else {
    const { digest, ...body } = w;
    if (sha(body) !== digest) return reject("digest");
    if (sha(t) !== w.travelDigest) return reject("travel-digest");
    legacy = w.obstacleDigest === undefined ? "legacy schema: no obstacleDigest (written before the spatial envelope)" : "legacy schema: mutiny.spatial/1 (round 14: digests over engine trig)";
    if (w.obstacleDigest !== undefined && sha(w.obstacles) !== w.obstacleDigest) return reject("obstacle-digest");
  }

  // 2. The planar travel.
  const ch = t.chain, drv = t.driver;
  if (!ch || !drv || !Array.isArray(t.segments) || !fin(drv.from) || !fin(drv.to)) return reject("travel", "malformed");
  const v = checkChainWitness(ch, drv, t.segments);
  if (!v.ok) return reject("travel", `${v.reason} at segment ${v.segment}`);
  const T = v.to;
  if (T !== t.certifiedTo || (t.state === "certified") !== (T === drv.to) || (t.state !== "certified" && t.state !== "halted") || (t.state === "halted") !== (t.halt !== undefined))
    return reject("range");
  const single = !ch.drivers;
  const moving = ch.links.filter((l) => l.id !== ch.ground).map((l) => l.id);

  // 3. Lift laws and the stored lift per segment.
  const laws = t.lifts;
  if (!Array.isArray(laws)) return reject("lift", "no laws");
  const seen = new Set<string>();
  for (const law of laws) {
    if (!law || !moving.includes(law.link) || seen.has(law.link)) return reject("lift", `law for ${law?.link}`);
    seen.add(law.link);
    const lead = law.lead, own = law.own;
    if ((lead === undefined) === (own === undefined)) return reject("lift", `${law.link}: one of lead or own`);
    if (lead && (!ch.joints.some((j) => j.id === lead.joint) || !fin(lead.rate) || (lead.at !== undefined && !fin(lead.at)) || (law.base !== undefined && !fin(law.base))))
      return reject("lift", `${law.link}: lead`);
    if (own && (!fin(own.from) || !fin(own.to) || law.base !== undefined || drv.from === drv.to)) return reject("lift", `${law.link}: own`);
  }
  const lawW = (law: Law, theta: Iv, seg: CheckerSegment): Iv | null => {
    if (law.own) return add(P(law.own.from), mul(sub(P(law.own.to), P(law.own.from)), div(sub(theta, P(drv.from)), sub(P(drv.to), P(drv.from)))));
    const lead = law.lead!;
    let q: Iv | undefined = single && lead.joint === ch.driver ? theta : seg.joints[lead.joint];
    if (!q) return null;
    if (q !== theta) q = loose(q); // a stored joint value, backed by checkChainWitness within SLACK
    return add(P(law.base ?? 0), mul(P(lead.rate), sub(q, P(lead.at ?? 0))));
  };
  const span = (a: number, b: number): Iv => [Math.min(a, b), Math.max(a, b)];
  if (!Array.isArray(t.lift) || t.lift.length !== t.segments.length) return reject("lift", "one lift record per segment");
  for (const [k, seg] of t.segments.entries()) {
    const rec = t.lift[k]!;
    if (!rec || Object.keys(rec).length !== laws.length) return reject("lift", `segment ${k}: the lifted links`);
    for (const law of laws) {
      const own = lawW(law, span(seg.from, seg.to), seg), stored = rec[law.link];
      if (!own || !finIv(stored) || !within(own, loose(stored))) return reject("lift", `segment ${k}: ${law.link}`);
    }
  }
  const hold = t.hold;
  if (hold !== undefined) {
    if (!Array.isArray(hold.lifts) || hold.lifts.some((h) => !h || !moving.includes(h.link) || !fin(h.from) || !fin(h.to))
      || new Set(hold.lifts.map((h) => h.link)).size !== hold.lifts.length) return reject("hold", "malformed");
  }

  // 4. Reference pose and stored preconditioners.
  if (t.reference !== undefined) {
    const r = t.reference, u0 = t.segments[0]?.u;
    if (!u0 || r.at !== drv.from || !r.poses) return reject("reference");
    for (const [k, id] of moving.entries()) {
      const p = r.poses[id];
      if (!p || !fin(p.x) || !fin(p.y) || !fin(p.deg) || !fin(p.w)) return reject("reference", id);
      const tol = (x: Iv): Iv => { const e = 1e-9 * Math.max(1, Math.abs(x[0]), Math.abs(x[1])); return [x[0] - e, x[1] + e]; };
      if (!within(P(p.x), tol(u0[3 * k]!)) || !within(P(p.y), tol(u0[3 * k + 1]!)) || !within(mul(P(p.deg), RAD), tol(u0[3 * k + 2]!))) return reject("reference", id);
      const law = laws.find((l) => l.link === id);
      const w0 = law ? lawW(law, P(drv.from), t.segments[0]!) : P(0);
      if (!w0 || !within(P(p.w), tol(w0))) return reject("reference", `${id} lift`);
    }
  } else if (t.segments.length) return reject("reference", "missing");
  if (t.precond !== undefined) {
    if (!Array.isArray(t.precond) || t.precond.length !== t.segments.length) return reject("precond");
    for (const [k, y] of t.precond.entries()) {
      if (y === null) continue;
      const n = t.segments[k]!.box.length;
      if (!Array.isArray(y) || y.length !== n || !y.every((row) => Array.isArray(row) && row.length === n && row.every(fin))) return reject("precond", `segment ${k}`);
    }
  }

  // 5. The obstacle claims.
  const o = w.obstacles;
  if (!Array.isArray(o.bodies) || !Array.isArray(o.obstacles) || !Array.isArray(o.cells)) return reject("scene");
  if (!o.bodies.every((b) => b && moving.includes(b.link) && Array.isArray(b.pieces) && b.pieces.every(pieceOk))
    || !o.obstacles.every((b) => b && typeof b.id === "string" && Array.isArray(b.pieces) && b.pieces.every(pieceOk))) return reject("scene");
  const pairs = o.bodies.flatMap((b) => b.pieces.flatMap((bp: Piece, piece: number) => o.obstacles.flatMap((ob) => ob.pieces.map((op, opiece) => ({ link: b.link, piece, bp, obstacle: ob.id, opiece, op })))));
  const dir = Math.sign(drv.to - drv.from);
  const last = t.segments.length - 1;
  const stateOf = (phase: "travel" | "hold", a: number, b: number, k: number, link: string): { place: Placer; w: Iv } | null => {
    const seg = t.segments[k];
    if (!seg) return null;
    const theta: Iv = phase === "travel" ? span(a, b) : P(drv.to);
    const h = hingeOf(ch, link);
    // A stored u (or end) is read grown by SLACK: chain-witness.ts confirmed its own inside it within that, so this
    // is the hull of its own and the stored one, and a stored box narrowed by less than SLACK cannot make it optimistic.
    const place = h ? hingePlacer(h, theta) : uPlacer((phase === "travel" ? seg.u : seg.end).map(loose), moving.indexOf(link));
    if (!place) return null;
    const law = laws.find((l) => l.link === link);
    let wv: Iv | null = law ? lawW(law, theta, seg) : P(0);
    if (!wv) return null;
    if (phase === "hold") {
      const hl = hold?.lifts.find((l) => l.link === link);
      if (hl) wv = add(wv, add(P(hl.from), mul(sub(P(hl.to), P(hl.from)), span(a, b))));
    }
    return { place, w: wv };
  };
  let at = drv.from, k = 0, holdAt: number | null = null;
  for (const [i, c] of o.cells.entries()) {
    if (!c || !fin(c.from) || !fin(c.to) || !Number.isInteger(c.seg) || !Array.isArray(c.sep) || c.sep.length !== pairs.length) return reject("cells", `cell ${i}`);
    if (c.phase === "travel") {
      if (holdAt !== null || c.from !== at || dir === 0 || Math.sign(c.to - c.from) !== dir || c.seg < k) return reject("cells", `cell ${i}: not contiguous`);
      const seg = t.segments[c.seg];
      if (!seg || Math.min(c.from, c.to) < Math.min(seg.from, seg.to) || Math.max(c.from, c.to) > Math.max(seg.from, seg.to)) return reject("cells", `cell ${i}: outside its segment`);
      k = c.seg; at = c.to;
    } else if (c.phase === "hold") {
      if (!hold || at !== drv.to || T !== drv.to || c.seg !== last) return reject("hold", `cell ${i}: the hold starts only after a cleared, certified travel`);
      if (c.from !== (holdAt ?? 0) || !(c.to > c.from) || c.to > 1) return reject("cells", `cell ${i}: hold not contiguous`);
      holdAt = c.to;
    } else return reject("cells", `cell ${i}: phase`);
    const states = new Map<string, { place: Placer; w: Iv } | null>();
    const links = [...new Set(pairs.map((x) => x.link))];
    if (!c.w || typeof c.w !== "object" || Object.keys(c.w).length !== links.length) return reject("lift", `cell ${i}: one lift per body link`);
    for (const link of links) {
      const st = stateOf(c.phase, c.from, c.to, c.seg, link), stored = c.w[link];
      states.set(link, st);
      if (!st || !finIv(stored) || !within(st.w, loose(stored))) return reject("lift", `cell ${i}: ${link}`);
    }
    for (const [p, pr] of pairs.entries()) {
      if (!states.has(pr.link)) states.set(pr.link, stateOf(c.phase, c.from, c.to, c.seg, pr.link));
      const st = states.get(pr.link);
      if (!st || !sepHolds(st.place, st.w, pr.bp, pr.op, c.sep[p]!)) return reject("separator", `cell ${i}, ${pr.link}.${pr.piece} / ${pr.obstacle}.${pr.opiece}`);
    }
  }
  if (o.clearTo !== at) return reject("cells", "clearTo is not where the cells end");
  if (hold && at === drv.to && T === drv.to ? o.holdClearTo !== (holdAt ?? 0) : o.holdClearTo !== undefined) return reject("hold", "holdClearTo");

  let contact: Extract<LiftCheck, { status: "ok" }>["contact"] = null;
  if (o.contact !== null) {
    const c = o.contact;
    if (!c || !fin(c.from) || !fin(c.to) || !Number.isInteger(c.seg)) return reject("contact", "malformed");
    const pr = pairs.find((x) => x.link === c.link && x.piece === c.piece && x.obstacle === c.obstacle && x.opiece === c.opiece);
    if (!pr) return reject("contact", "no such pair");
    if (c.phase === "travel") {
      const seg = t.segments[c.seg];
      // At or past the clear prefix, inside the certified travel and inside its segment.
      if (!seg || dir === 0 || Math.sign(c.to - c.from) !== dir || (c.from - at) * dir < 0 || Math.min(c.from, c.to) < Math.min(seg.from, seg.to) || Math.max(c.from, c.to) > Math.max(seg.from, seg.to)
        || holdAt !== null) return reject("contact", "outside the certified travel or before the clear prefix");
    } else if (c.phase === "hold") {
      if (!hold || T !== drv.to || at !== drv.to || c.seg !== last || !(c.from >= (holdAt ?? 0) && c.to > c.from && c.to <= 1)) return reject("contact", "the hold's contact is not past its clear prefix");
    } else return reject("contact", "phase");
    const st = stateOf(c.phase, c.from, c.to, c.seg, c.link);
    if (!st || !certHolds(st.place, st.w, pr.bp, pr.op, c.plan)) return reject("contact", "the overlap does not hold over the cell");
    contact = { phase: c.phase, at: span(c.from, c.to), link: c.link, obstacle: c.obstacle, body: [add(P(pr.bp.band[0]), st.w)[0], add(P(pr.bp.band[1]), st.w)[1]], band: pr.op.band };
  }

  // 6. The verdict, re-derived.
  const holdDone = !hold || holdAt === 1;
  const verdict = contact ? "blocked" : T === drv.to && at === drv.to && holdDone ? "clear" : "not_proven";
  if (o.verdict !== verdict) return reject("verdict", `stated ${o.verdict}, re-derived ${verdict}`);
  return {
    status: "ok", verdict,
    verified: { travel: [drv.from, T], clear: [drv.from, at], ...(hold && holdAt !== null ? { hold: [0, holdAt] as Iv } : hold && at === drv.to && T === drv.to ? { hold: [0, 0] as Iv } : {}) },
    contact, cells: o.cells.length, pairs: pairs.length, ...(legacy ? { legacy } : {}),
  };
}
