// SPDX-License-Identifier: Apache-2.0
/**
 * Planar readings of two spatial-looking corpus rows (PLAN-3D-JOINTS-2026-12-14.md, "S/E planar readings"):
 *
 *   ball check valve       a ball (S) lifts off its seat along the bore against a spring, up to a stop. Read as a
 *                          planar slide: the ball's lift q along the bore is a P joint on the body, driven 0 → stop.
 *   faucet disc cartridge  two ceramic discs (E: a planar joint held to a turn by the spindle). The upper disc turns
 *                          between stops on the lower one; its slots over the lower disc's ports are the flow area.
 *                          Read as a planar hinge: an R joint on the body, driven from the off stop to the open stop.
 *
 * The travel is a planar chain proof (chain.ts, unchanged); chain-witness.ts re-checks it. The answers are
 * requirement rows on the driver value q. The reading's link is moved by the driver joint straight off the ground,
 * so its pose is closed form in q (R: p ↦ at.a + R(q)(p − at.b); P: the ball's lift is q) and each row is a closed
 * form in q:
 *
 *   port-gap        min over slot/port pairs of |S(q) − P| − (r_slot + r_port), mm. ≥ 0: no slot overlaps a port
 *                   (circles apart or touching). "Off is fully closed": over the off stop's band, ≥ 0.
 *   port-area       Σ over pairs of the lens of two equal circles, radius r, centres d apart (two circular segments):
 *                     A(d) = 2r²·acos(d/2r) − (d/2)·√(4r² − d²)  for d < 2r, else 0;   mm². Decreasing in d, so over
 *                   an interval of d it is [A(d_hi), A(d_lo)]. "Full open area ≥ declared": at the open stop.
 *   spring-surplus  p·π·r_seat² − F0 − k·q, N: the pressure's force on the seated area less the spring's at lift q.
 *                   Lift against pressure is x = (p·A − F0)/k, so the ball reaches the stop s exactly when the surplus
 *                   stays ≥ 0 over [0, s]. "Full lift reached before the stop".
 *   spring-return   F0 + k·q, N: the spring's push back toward the seat with no forward pressure. "Seated": ≥ the
 *                   declared seat load over the whole lift, so the ball reseats from anywhere and holds the seal shut
 *                   at zero lift (the ball sits on the seat edge there: the seal closes at zero lift by construction).
 *   p, k and F0 may be intervals (a gauge band, a spring's rate and preload tolerances).
 *
 * Per row, over its stroke (a driver range, or one value) cut to the certified travel (`verified`), the solver lays
 * pieces that tile it, each with the row's enclosure over the piece, split until each piece decides or reaches the
 * resolution. Status, as the planar deviation row:
 *   short       some piece lies wholly below `required` (a witnessed failure; `at` names it). It stands even when
 *               the rest of the stroke is not certified.
 *   met         the whole stroke is verified and every piece is at or above `required`.
 *   not_proven  otherwise (the threshold lies inside an enclosure down to the resolution, or the stroke is not
 *               wholly certified).
 * Each stored enclosure is widened by 2⁻³⁸ of its size so it is never narrower than the checker's own.
 * readings-witness.ts re-derives every row in its own arithmetic after chain-witness.ts accepts the travel.
 *
 * The witness is the shared envelope `mutiny.spatial/2`, kind "reading" (spatial-schema.ts), not a planar sibling:
 * the travel/claims split, the four digests and the legacy rule are the same for any tier, the readings stand for
 * spatial corpus rows (S, E) beside W, M and K, and one envelope keeps one reader's front door. The travel part is
 * the planar chain proof; the claims part holds the readings and their rows (a reading declares no obstacles), so
 * editing a requirement leaves travelDigest alone. A round-14 witness (flat, kind "reading", no digests) still reads.
 * acos is Math.acos widened by ulps (not ECMA-262 bounded; real engines are within an ulp), as the trig elsewhere.
 */
import { certifyChain, type ChainHalt, type ChainRun, type ChainSegment, type P2, type PlanarChain } from "./chain";
import { add, cosI, DEG_TO_RAD, mul, pt, sinI, sqr, sqrtI, sub, type I } from "./interval";
import { sealReading } from "./readings-witness";
import { SPATIAL_SCHEMA, type SpatialEnvelope } from "./spatial-schema";

export interface Hole { readonly at: P2; readonly r: number }
export type Band = number | readonly [number, number];
export type ReadingQuantity =
  | { readonly kind: "port-gap" | "port-area"; readonly slots: readonly Hole[]; readonly ports: readonly Hole[] }
  | { readonly kind: "spring-surplus"; readonly pressure: Band; readonly seatRadius: number; readonly rate: Band; readonly preload: Band }
  | { readonly kind: "spring-return"; readonly rate: Band; readonly preload: Band };
export interface Reading {
  readonly id: string;
  readonly requirement: string;
  readonly unit: string;
  /** The link the driver moves off the ground (its slots are on it; the ball for a spring row). */
  readonly link: string;
  readonly quantity: ReadingQuantity;
  /** A driver range in the driver's units (either order), or one value (from = to). */
  readonly stroke: { readonly from: number; readonly to: number };
  /** The row is met when the quantity is at least this over the whole stroke. */
  readonly required: number;
}
export type ReadingStatus = "met" | "short" | "not_proven";
export interface ReadingPiece { readonly from: number; readonly to: number; readonly value: I }
export interface ReadingRow {
  readonly id: string;
  readonly required: number;
  readonly stroke: { readonly from: number; readonly to: number };
  /** The part of the stroke inside the certified travel, low to high; null when none. */
  readonly verified: readonly [number, number] | null;
  /** The least value over the verified part: [min of the pieces' lows, min of their highs]; null with no pieces. */
  readonly least: I | null;
  readonly status: ReadingStatus;
  /** A short row's witnessed piece. */
  readonly at: readonly [number, number] | null;
  readonly pieces: readonly ReadingPiece[];
}
export interface ReadingMove { readonly chain: PlanarChain; readonly run: ChainRun; readonly readings: readonly Reading[]; readonly resolution?: number }
/** The travel part: the planar chain proof alone. Editing a reading's rows leaves its digest unchanged. */
export interface ReadingTravel {
  readonly chain: PlanarChain;
  readonly driver: { readonly joint: string; readonly from: number; readonly to: number };
  readonly state: "certified" | "halted";
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: ChainHalt; readonly detail: string };
  readonly segments: readonly ChainSegment[];
}
/** The claims part: the declared readings and their rows, the travel's verdict and stop. A reading has no obstacles. */
export interface ReadingClaims {
  readonly readings: readonly Reading[];
  readonly rows: readonly ReadingRow[];
  readonly verdict: "clear" | "not_proven";
  readonly stop: { readonly reason: string; readonly detail: string } | null;
}
/** `mutiny.spatial/2`, kind "reading" (spatial-schema.ts). */
export interface ReadingWitness extends SpatialEnvelope<"reading", ReadingTravel, ReadingClaims> {
  readonly arithmetic: string;
}
/** A reading witness as round 14 wrote it: flat, no envelope, no digests. readings-witness.ts still reads it. */
export interface ReadingWitnessRound14 {
  readonly kind: "reading"; readonly chain: PlanarChain; readonly driver: ReadingTravel["driver"]; readonly state: "certified" | "halted"; readonly certifiedTo: number;
  readonly halt?: ReadingTravel["halt"]; readonly segments: readonly ChainSegment[]; readonly readings: readonly Reading[]; readonly rows: readonly ReadingRow[]; readonly arithmetic: string;
}
export interface ReadingAnswer {
  /** The travel: clear when certified over the whole run (no obstacles here), else not_proven. */
  readonly verdict: "clear" | "not_proven";
  readonly requested: readonly [number, number];
  readonly verified: readonly [number, number];
  readonly stop: { readonly reason: string; readonly detail: string } | null;
  readonly rows: readonly ReadingRow[];
  readonly witness: ReadingWitness;
  readonly ms: number;
}
export const READING_ARITHMETIC = "interval.ts outward rounding; cos/sin by interval.ts; acos is Math.acos widened by 8 ulps; each stored enclosure widened by 2^-38 of its size";

// --- closed forms (float, for tests and drawings) ---------------------------------------------------------------
/** The lens of two equal circles of radius r, centres d apart. */
export function lensArea(d: number, r: number): number {
  if (d >= 2 * r) return 0;
  if (d <= 0) return Math.PI * r * r;
  return 2 * r * r * Math.acos(d / (2 * r)) - (d / 2) * Math.sqrt(4 * r * r - d * d);
}
/** The ball's equilibrium lift against pressure: (p·π·r² − F0)/k, cut to [0, stop]. */
export function valveLift(p: number, seatRadius: number, rate: number, preload: number, stop: number): number {
  return Math.min(stop, Math.max(0, (p * Math.PI * seatRadius * seatRadius - preload) / rate));
}

// --- the solver's own enclosures ----------------------------------------------------------------------------------
const band = (b: Band): I => (typeof b === "number" ? [b, b] : [b[0], b[1]]);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const bandOk = (b: unknown) => fin(b) || (Array.isArray(b) && b.length === 2 && fin(b[0]) && fin(b[1]) && b[0] <= b[1]);
const ULP8 = (v: number) => 8 * (Math.abs(v) * Number.EPSILON + 2 ** -1074);
const acosAt = (x: number): I => { const v = Math.acos(Math.max(-1, Math.min(1, x))), w = ULP8(v); return [Math.max(0, v - w), Math.min(Math.PI * (1 + 4e-16), v + w)]; };
/** Lens area enclosure at one distance (a point), in interval arithmetic. */
function lensAt(d: number, r: number): I {
  if (d >= 2 * r) return [0, 0];
  const R = pt(r), D = pt(Math.max(0, d)), c = mul(D, pt(1 / (2 * r)));
  const ac: I = [acosAt(c[1])[0], acosAt(c[0])[1]];
  const seg = mul(mul(pt(2), sqr(R)), ac), tri = mul(mul(D, pt(0.5)), sqrtI(sub(mul(pt(4), sqr(R)), sqr(D))));
  const a = sub(seg, tri);
  return [Math.max(0, a[0]), Math.min(Math.PI * r * r * (1 + 1e-15), a[1])];
}
/** A link point's world position over driver values Q (degrees) for an R joint on the ground. */
function placed(chain: PlanarChain, link: string, p: P2, Q: I): [I, I] {
  const j = chain.joints.find((x) => x.id === chain.driver)!;
  if (j.kind !== "R" || j.a !== chain.ground || j.b !== link) throw new Error("port rows need the driver to be an R joint from the ground to the reading's link");
  const phi = mul(Q, DEG_TO_RAD), c = cosI(phi), s = sinI(phi);
  const vx = pt(p[0] - j.at.b[0]), vy = pt(p[1] - j.at.b[1]);
  return [add(pt(j.at.a[0]), sub(mul(c, vx), mul(s, vy))), add(pt(j.at.a[1]), add(mul(s, vx), mul(c, vy)))];
}
const dist = (a: readonly [I, I], b: P2): I => sqrtI(add(sqr(sub(a[0], pt(b[0]))), sqr(sub(a[1], pt(b[1])))));
const lo = (x: I) => x[0], hi = (x: I) => x[1];

/** The row's quantity over driver values Q, enclosed. */
export function readingValue(chain: PlanarChain, rd: Reading, Q: I): I {
  const q = rd.quantity;
  if (q.kind === "spring-surplus") {
    const A = mul(pt(Math.PI * (1 + 4e-16)), sqr(pt(q.seatRadius)));
    const Aw: I = [A[0] * (1 - 8e-16), A[1]];
    return sub(sub(mul(band(q.pressure), Aw), band(q.preload)), mul(band(q.rate), Q));
  }
  if (q.kind === "spring-return") return add(band(q.preload), mul(band(q.rate), Q));
  let acc: I | null = null;
  for (const s of q.slots) {
    const S = placed(chain, rd.link, s.at, Q);
    for (const p of q.ports) {
      const d = dist(S, p.at);
      const v: I = q.kind === "port-gap" ? sub(d, pt(s.r + p.r)) : [lensAt(hi(d), s.r)[0], lensAt(lo(d), s.r)[1]];
      acc = acc === null ? v : q.kind === "port-gap" ? [Math.min(acc[0], v[0]), Math.min(acc[1], v[1])] : add(acc, v);
    }
  }
  return acc ?? [0, 0];
}
const widenStore = (x: I): I => { const w = 2 ** -38 * Math.max(1, Math.abs(x[0]), Math.abs(x[1])); return [x[0] - w, x[1] + w]; };

export function readingProblem(chain: PlanarChain, rd: Reading): string | null {
  if (!rd || typeof rd.id !== "string" || !rd.stroke || !fin(rd.stroke.from) || !fin(rd.stroke.to) || !fin(rd.required)) return "malformed";
  const j = chain.joints.find((x) => x.id === chain.driver);
  if (chain.drivers || !j || j.a !== chain.ground || j.b !== rd.link) return "the driver must move the reading's link straight off the ground";
  const q = rd.quantity;
  if (q?.kind === "port-gap" || q?.kind === "port-area") {
    if (j.kind !== "R") return "port rows read a turn: the driver must be an R joint";
    const holes = [...(q.slots ?? []), ...(q.ports ?? [])];
    if (!q.slots?.length || !q.ports?.length || !holes.every((h) => h && Array.isArray(h.at) && fin(h.at[0]) && fin(h.at[1]) && fin(h.r) && h.r > 0)) return "holes";
    if (q.kind === "port-area" && !holes.every((h) => h.r === holes[0]!.r)) return "the lens form needs equal radii";
    return null;
  }
  if (q?.kind === "spring-surplus" || q?.kind === "spring-return") {
    if (j.kind !== "P") return "spring rows read a lift: the driver must be a P joint";
    if (!bandOk(q.rate) || !bandOk(q.preload) || band(q.rate)[0] < 0) return "spring";
    if (q.kind === "spring-surplus" && (!bandOk(q.pressure) || !fin(q.seatRadius) || !(q.seatRadius > 0))) return "seat";
    return null;
  }
  return "quantity";
}

/** The part of a stroke inside the certified travel [from, T], low to high. */
export function verifiedOf(stroke: { from: number; to: number }, from: number, T: number): [number, number] | null {
  const a = Math.min(stroke.from, stroke.to), b = Math.max(stroke.from, stroke.to), t0 = Math.min(from, T), t1 = Math.max(from, T);
  const l = Math.max(a, t0), h = Math.min(b, t1);
  return l <= h ? [l, h] : null;
}

/** Lay the pieces over the verified part and read the status. */
export function readingRow(chain: PlanarChain, rd: Reading, verified: [number, number] | null, resolution: number): ReadingRow {
  const pieces: ReadingPiece[] = [];
  if (verified) {
    const budget = { n: 4096 };
    const lay = (a: number, b: number) => {
      const v = readingValue(chain, rd, [a, b]);
      // Stop when it decides, at the resolution, or when the value straddles `required` at both ends (a band in the
      // inputs, not the width of the piece, is what keeps it open: splitting cannot decide it).
      const open = (x: number) => { const e = readingValue(chain, rd, [x, x]); return e[0] < rd.required && e[1] >= rd.required; };
      if (v[0] >= rd.required || v[1] < rd.required || b - a <= resolution || budget.n <= 0 || (open(a) && open(b))) { pieces.push({ from: a, to: b, value: widenStore(v) }); return; }
      budget.n--;
      const m = a / 2 + b / 2;
      lay(a, m); lay(m, b);
    };
    lay(verified[0], verified[1]);
  }
  const whole = !!verified && verified[0] === Math.min(rd.stroke.from, rd.stroke.to) && verified[1] === Math.max(rd.stroke.from, rd.stroke.to);
  const bad = pieces.find((p) => p.value[1] < rd.required);
  const status: ReadingStatus = bad ? "short" : whole && pieces.every((p) => p.value[0] >= rd.required) ? "met" : "not_proven";
  const least: I | null = pieces.length ? [Math.min(...pieces.map((p) => p.value[0])), Math.min(...pieces.map((p) => p.value[1]))] : null;
  return { id: rd.id, required: rd.required, stroke: rd.stroke, verified, least, status, at: bad ? [bad.from, bad.to] : null, pieces };
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
/** Prove a reading: the planar travel (certifyChain, unchanged), then each requirement row over its stroke. */
export function checkReadingMove(move: ReadingMove): ReadingAnswer {
  const t0 = now();
  const { chain, run } = move;
  for (const rd of move.readings) { const p = readingProblem(chain, rd); if (p) throw new Error(`reading ${rd?.id}: ${p}`); }
  const proof = certifyChain(chain, run);
  const certified = proof.state === "certified", T = certified ? run.to : proof.certifiedTo;
  const res = move.resolution ?? Math.abs(run.to - run.from) / 4096;
  const rows = move.readings.map((rd) => readingRow(chain, rd, verifiedOf(rd.stroke, run.from, T), res));
  const stop = proof.state === "not-proven" ? { reason: proof.reason, detail: proof.detail } : null, verdict = certified ? "clear" as const : "not_proven" as const;
  const travel: ReadingTravel = {
    chain, driver: { joint: chain.driver, from: run.from, to: run.to }, state: certified ? "certified" : "halted", certifiedTo: T,
    ...(proof.state === "not-proven" ? { halt: { reason: proof.reason, detail: proof.detail } } : {}), segments: proof.segments,
  };
  const witness: ReadingWitness = sealReading({ schema: SPATIAL_SCHEMA, kind: "reading" as const, travel, obstacles: { readings: move.readings, rows, verdict, stop }, arithmetic: READING_ARITHMETIC });
  return { verdict, requested: [run.from, run.to], verified: [run.from, T], stop, rows, witness, ms: now() - t0 };
}

// --- fixtures --------------------------------------------------------------------------------------------------
/**
 * A quarter-turn faucet cartridge. Plane: the discs' face, the spindle at the origin. The lower disc (the body) has
 * two ports of radius `hole` at `pitch` from the spindle, at 0° and 180°; the upper disc two slots the same, at 0°
 * and 180° in its own frame. Disc angle 0 lines them up (open); 90° puts each slot midway between the ports (off).
 * The handle turns from the off end of its stop's play to the open stop: the run's ends are the stops (the joint
 * declares none, so the chain proof does not halt on them).
 */
export interface FaucetDims {
  /** Radius of each port and slot, mm. */
  readonly hole: number;
  /** Their distance from the spindle, mm. */
  readonly pitch: number;
  /** The off stop, degrees (90 puts the slots midway). */
  readonly offStop: number;
  /** How far past the off stop the disc can go (a worn stop, the stop's tolerance), degrees ≥ 0. */
  readonly play: number;
  /** The open stop, degrees. */
  readonly openStop: number;
  /** The declared full-open flow area, mm². */
  readonly area: number;
}
export const FAUCET_DEFAULTS: FaucetDims = { hole: 5.5, pitch: 9, offStop: 90, play: 3, openStop: 0, area: 150 };
export function faucetCartridge(d: FaucetDims): ReadingMove {
  const off = d.offStop + d.play, R = d.pitch;
  const holes = (r: number): Hole[] => [{ at: [R, 0], r }, { at: [-R, 0], r }];
  const chain: PlanarChain = {
    ground: "lower",
    links: [{ id: "lower" }, { id: "upper", corners: [[R + d.hole, 0], [-R - d.hole, 0], [0, R + d.hole], [0, -R - d.hole]] }],
    joints: [{ id: "spindle", kind: "R", a: "lower", b: "upper", at: { a: [0, 0], b: [0, 0] } }],
    driver: "spindle",
  };
  const q = { slots: holes(d.hole), ports: holes(d.hole) };
  return {
    chain, run: { from: off, to: d.openStop, start: { upper: { x: 0, y: 0, deg: off } } },
    readings: [
      { id: "off-closed", requirement: "off is fully closed: no slot overlaps a port anywhere in the off stop's play", unit: "mm", link: "upper",
        quantity: { kind: "port-gap", ...q }, stroke: { from: d.offStop, to: off }, required: 0 },
      { id: "open-area", requirement: `full open flow area at the open stop is at least ${d.area} mm²`, unit: "mm²", link: "upper",
        quantity: { kind: "port-area", ...q }, stroke: { from: d.openStop, to: d.openStop }, required: d.area },
    ],
    resolution: 1e-6,
  };
}
/** The play at which a slot's edge just meets a port (closed form): 90° − 2·asin(hole/pitch) off a 90° stop. */
export function faucetEdgePlay(d: Pick<FaucetDims, "hole" | "pitch" | "offStop">): number {
  return 180 - (2 * Math.asin(d.hole / d.pitch) * 180) / Math.PI - d.offStop;
}
/** The flow area at disc angle q (closed form): both slot/port pairs, either port. */
export function faucetArea(d: Pick<FaucetDims, "hole" | "pitch">, q: number): number {
  const t = (q * Math.PI) / 180, R = d.pitch;
  let a = 0;
  for (const s of [0, Math.PI]) for (const p of [0, Math.PI]) a += lensArea(Math.hypot(R * Math.cos(t + s) - R * Math.cos(p), R * Math.sin(t + s) - R * Math.sin(p)), d.hole);
  return a;
}

/**
 * A ball check valve. Plane: through the bore's axis, y along the flow. The ball (radius `ball`) sits on a seat bore of
 * radius `seat`; it lifts q along the bore against a spring of rate k and preload F0 (at zero lift), up to the stop.
 * Forward pressure p (gauge, MPa = N/mm²) pushes on the seated area π·seat². p, k and F0 may be bands.
 */
export interface ValveDims {
  readonly ball: number;
  readonly seat: number;
  /** The lift stop, mm. */
  readonly stop: number;
  readonly pressure: Band;
  readonly rate: Band;
  readonly preload: Band;
  /** The least seat load that holds the seal shut, N. */
  readonly seatLoad: number;
}
export const VALVE_DEFAULTS: ValveDims = { ball: 6, seat: 4, stop: 3, pressure: 0.05, rate: 0.4, preload: 0.8, seatLoad: 0.5 };
export function checkValve(d: ValveDims): ReadingMove {
  const z0 = Math.sqrt(d.ball * d.ball - d.seat * d.seat);
  const chain: PlanarChain = {
    ground: "body",
    links: [{ id: "body" }, { id: "ball", corners: [[-d.ball, 0], [d.ball, 0], [0, d.ball], [0, -d.ball]] }],
    joints: [{ id: "lift", kind: "P", a: "body", b: "ball", line: { at: [0, z0], dir: [0, 1] }, point: [0, 0] }],
    driver: "lift",
  };
  return {
    chain, run: { from: 0, to: d.stop, start: { ball: { x: 0, y: z0, deg: 0 } } },
    readings: [
      { id: "seated", requirement: `seated: with no forward pressure the spring pushes the ball back onto the seat with at least ${d.seatLoad} N at every lift, so the seal closes at zero lift`,
        unit: "N", link: "ball", quantity: { kind: "spring-return", rate: d.rate, preload: d.preload }, stroke: { from: 0, to: d.stop }, required: d.seatLoad },
      { id: "full-lift", requirement: "full lift reached before the stop: the pressure's force on the seat beats the spring at every lift up to the stop",
        unit: "N", link: "ball", quantity: { kind: "spring-surplus", pressure: d.pressure, seatRadius: d.seat, rate: d.rate, preload: d.preload }, stroke: { from: 0, to: d.stop }, required: 0 },
    ],
    resolution: 1e-6,
  };
}
/** The preload at which the ball just reaches the stop (closed form): p·π·seat² − k·stop. */
export function valveThresholdPreload(d: { pressure: number; seat: number; rate: number; stop: number }): number {
  return d.pressure * Math.PI * d.seat * d.seat - d.rate * d.stop;
}
