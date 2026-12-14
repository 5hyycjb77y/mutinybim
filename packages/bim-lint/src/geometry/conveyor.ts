// SPDX-License-Identifier: Apache-2.0
/**
 * The baggage handoff (Moves kind "handoff"): a vehicle proof's end hands one suitcase to a roller bed (corpus row
 * M238, gravity or powered rollers), and a pivot-arm diverter (M274) sweeps it off the line into a receiving chute.
 * The question: does the suitcase land in the receiving area? One requirement row answers it, met / short /
 * not proven, with a witnessed footprint. conveyor-witness.ts re-derives the whole chain without importing this file.
 *
 * The chain, each stage an interval enclosure fed by the one before (so the vehicle proof's band is carried to the end):
 *
 *  1. cart       The second trailer's end pose (axle midpoint x, y and heading h), from the vehicle answer: the tug's end
 *                pose from its last segment, both drawbar angles re-enclosed over the route by the vehicle proof's own
 *                follower integrator (follower.ts followerRun, chainedRun) at the declared resolution (default the
 *                proof's own 5 mm). The band handed on is that, widened by HANDOFF_PAD (2 mm, 6e-4 rad): the second
 *                reader re-derives it by a simpler first-order method and needs the room.
 *  2. bag-start  The bag's centre (offset on the deck, in the cart's frame) and heading (its turn on the deck) carried
 *                into the bed's frame: u along the bed from the transfer point, v across it (+ left), φ its skew. The
 *                bag must sit on the deck and wholly before the bed's mouth (u + its half extent ≤ 0). Entry: its
 *                footprint across the bed lies surely between the guide rails ("fits"), surely crosses a rail line
 *                ("jams": witnessed short, the jammed footprint), or neither (not proven).
 *  3. rollers    The bed carries the bag's centre the declared travel along its axis (u + travel); across, the guides
 *                hold its footprint within the rails; its skew is the declared skew, else any angle at which it
 *                still fits between the rails (a·|sin φ| + b·cos φ ≤ gap). Its pre-push footprint is enclosed by the
 *                box [u ∓ (A + B·sin φmax)] × [−gap/2, gap/2].
 *  4. diverter   A thin arm pivoted at (u_p, v_p) beside the near (+v) rail, parked along +u, swings clockwise
 *                through sweepDeg. If every corner of the pre-push box is surely inside the swept sector (angle within
 *                [−sweep, 0] and radius ≤ the arm's length) the bag is pushed ("pushed"): it squares up flush against
 *                the arm's face and rides it without sliding along it, its centre staying at s = u − u_p along the arm,
 *                so its final footprint is the rectangle with corners P + (s ± A)·d + {0, 2B}·m (d the arm's final
 *                direction, m the push side). If the box is surely out of the sector (beyond the arm's reach, or past
 *                its final angle) the bag rides on down the guided channel ("untouched"). Else the arm meets it only
 *                in part (a tip contact): not modelled, not proven.
 *  5. row        "lands in the receiving area": met when every corner of the final footprint lies surely inside the
 *                chute; short with a witness when a corner lies surely beyond one of its edges (the bag is surely not
 *                wholly in), or when the bag stays in the channel (untouched) or jams at the mouth and that footprint
 *                lies surely outside; else not proven (the band straddles an edge).
 *
 * Assumptions (named in the answer): no tumbling, the bag a flat rigid rectangle, quasi-static push; the bag slides
 * straight off the deck along the bed axis; a bag that meets a rail end stays jammed at the mouth; the bed carries the
 * bag's centre exactly the declared travel before the arm fires; the guides bound drift and skew as stated; the arm's
 * face squares the bag and carries it without slip along it; the far rail is open along the chute's mouth.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { chainedRun, followerRun, trailerLead, type FollowerRun, type Lead } from "./follower";
import { DEG_TO_RAD, PI_I, add, atanI, cosI, mul, neg, out, pt, recip, sinI, sqrtI, sub, type I } from "./interval";
import { TRAVEL_SCHEMA, type Assumption, type MoveVerdict, type RequirementStatus } from "./moves-answer";
import { leaderOf, trailerPose, type PathPose, type PathResult, type VehiclePath } from "./swept-path";
import { vehicleTravel } from "./vehicle-travel";

export const HANDOFF_SCHEMA = "mutiny.handoff/1";
/** The pad on the cart band handed on: position (mm) and heading (rad). */
export const HANDOFF_PAD = { mm: 2, rad: 6e-4 } as const;
export const HANDOFF_STAGES = ["cart", "bag-start", "rollers", "diverter", "row"] as const;
export type HandoffStage = (typeof HANDOFF_STAGES)[number];

export interface HandoffFixture {
  /** The bag: length along the bed (once transferred) and width across it, mm. */
  readonly bag: { readonly length: number; readonly width: number };
  /** The bag's centre on the second cart's deck, in the cart's frame (origin at its axle, x towards the drawbar,
   * y left), and its turn on the deck (degrees, + ccw): its length lies along the cart's heading + turnDeg. */
  readonly onDeck: { readonly x: number; readonly y: number; readonly turnDeg: number };
  /** The roller bed: the transfer point (its mouth, world mm), its axis heading (degrees from +x), the guide
   * rails' clear gap, the bed's travel before the arm fires (mm), and optionally a declared skew bound (degrees). */
  readonly bed: { readonly at: readonly [number, number]; readonly headingDeg: number; readonly guideGap: number; readonly travel: number; readonly skewDeg?: number };
  /** The pivot arm, in the bed's frame: pivot (u, v) with v beyond the near rail (v > gap/2); length; sweep, degrees in (0, 180). */
  readonly arm: { readonly pivot: readonly [number, number]; readonly length: number; readonly sweepDeg: number };
  /** The receiving chute, in the bed's frame: a rectangle u × v (closed). */
  readonly chute: { readonly u: readonly [number, number]; readonly v: readonly [number, number] };
  /** The follower integrator's step for the cart band (mm); default 5, the vehicle proof's own. */
  readonly resolutionMm?: number;
}
type B2 = { readonly u: I; readonly v: I };
export interface HandoffClaims {
  readonly vehicleDigest: string;
  readonly cart: { readonly x: I; readonly y: I; readonly h: I } | null;
  readonly bagStart: { readonly u: I; readonly v: I; readonly phi: I; readonly half: { readonly u: I; readonly v: I }; readonly entry: "fits" | "jams" | "unresolved" } | null;
  readonly rollers: { readonly u: I; readonly phiMax: I; readonly reach: I; readonly box: B2 } | null;
  readonly diverter: { readonly contact: "pushed" | "untouched" | "partial"; readonly s?: I; readonly corners?: readonly B2[] } | null;
  readonly row: HandoffRow;
  readonly stop: HandoffStop;
  /** The stages run, a prefix of HANDOFF_STAGES (the row is always answered: it may rest on an earlier stage's witness). */
  readonly verified: readonly HandoffStage[];
}
export type HandoffStop = "pushed-to-arm" | "rides-past-arm" | "jammed-at-mouth" | "arm-contact-unmodelled" | "guide-entry-unresolved" | "transfer-unresolved" | "vehicle-not-proven";
export type RowEdge = "u0" | "u1" | "v0" | "v1";
export interface HandoffRow {
  readonly id: "lands-in-receiving-area";
  readonly requirement: string;
  readonly status: RequirementStatus;
  /** The footprint the status rests on: the final corners (pushed), the jammed box, or the guided channel; and,
   * for short, which corner (or the box: index 0) lies beyond which chute edge. */
  readonly witness: { readonly kind: "corners" | "box" | "channel"; readonly footprint: readonly B2[]; readonly outside?: { readonly index: number; readonly edge: RowEdge } } | null;
}
export interface HandoffWitness {
  readonly schema: typeof HANDOFF_SCHEMA;
  /** The vehicle proof consumed: its travel (travelOf, the travel digest's own input) and its verdict. */
  readonly vehicle: { readonly travel: unknown; readonly verdict: "clear" | "blocked" | "not-proven" };
  readonly fixture: HandoffFixture;
  readonly claims: HandoffClaims;
  readonly assumes: readonly Assumption[];
  readonly digest: string;
}
export interface HandoffAnswer {
  readonly kind: "handoff";
  /** Clear: the chain ran to a witnessed end (the row answered from it); Not proven: it stopped short of one. */
  readonly verdict: MoveVerdict;
  readonly stop: HandoffStop;
  readonly requested: readonly HandoffStage[];
  readonly verified: readonly HandoffStage[];
  readonly row: HandoffRow;
  readonly claims: HandoffClaims;
  readonly assumes: readonly Assumption[];
  readonly witness: HandoffWitness;
}

export const HANDOFF_ASSUMES: readonly Assumption[] = [
  { id: "handoff-rigid-flat", statement: "The suitcase is a flat rigid rectangle that never tumbles; every push is quasi-static." },
  { id: "handoff-transfer", statement: "The bag slides straight off the deck along the bed's axis; a bag that does not enter between the guide rails stops at the mouth (on a rail end, or off the bed beside it)." },
  { id: "rollers-travel", statement: "The bed (corpus M238) carries the bag's centre exactly the declared travel along its axis before the arm fires; the guide rails bound its drift and its skew as stated (the declared skew, else any angle at which it fits between them)." },
  { id: "diverter-square-carry", statement: "The arm (corpus M274) is a thin line through its pivot. A bag wholly in its swept sector squares up flush against its face and rides it without sliding along it: its centre stays where it crossed the parked arm's line. A partial (tip) contact is not modelled. The far rail is open along the chute's mouth." },
];

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
/** The vehicle travel's digest (moves-answer.ts travelDigestOf), from the travel object it hashes. */
export const handoffVehicleTravel = (vehicle: VehiclePath, result: PathResult) => {
  const t = vehicleTravel(vehicle, result);
  return { travel: TRAVEL_SCHEMA, kind: t.kind, params: t.params, driver: t.driver, state: t.certified ? "certified" : "halted", certifiedTo: t.certifiedTo, ...(t.halt ? { halt: t.halt } : {}), segments: t.segments };
};
export const handoffDigest = (w: Omit<HandoffWitness, "digest">) => sha(w);

const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const pad = (x: I, r: number): I => out(x[0] - r, x[1] + r);
/** Every stated enclosure is widened by a hair (1e-9, relative past 1) and fed on as stated, so a reader re-deriving
 * each stage from the stated one before, in its own rounding, finds its own inside. */
const hair = (x: I): I => [x[0] - 1e-9 * Math.max(1, Math.abs(x[0])), x[1] + 1e-9 * Math.max(1, Math.abs(x[1]))];
const absI = (x: I): I => (x[0] >= 0 ? x : x[1] <= 0 ? [-x[1], -x[0]] : [0, Math.max(-x[0], x[1])]);
const constLead = (Ls: I, k: I): { over(fa: number, fb: number): Lead; at(f: number): Lead } => {
  const C: Lead = { v: Ls, w: mul(Ls, k), dv: pt(0), dw: pt(0) };
  return { over: () => C, at: () => C };
};

/** The second cart's end band, or null when the route is one this handoff does not take (or a run fails). */
export function cartEndBand(path: VehiclePath, result: PathResult, stepMm = 5): { x: I; y: I; h: I } | null {
  const t1 = path.vehicle.trailer, t2 = t1?.trailer, last = result.segments[result.segments.length - 1];
  if (!t1 || !t2 || t1.tiller || t2.dolly || result.halt || !last || result.segments.length !== path.segments.length) return null;
  let p1: I = mul(pt(t1.startHitchDeg ?? 0), DEG_TO_RAD), p2: I = mul(pt(t2.startHitchDeg ?? 0), DEG_TO_RAD);
  const s1 = { length: t1.wheelbase, offset: t1.hitch }, s2 = { length: t2.wheelbase, offset: t2.hitch };
  for (const seg of path.segments) {
    if (seg.kind === "clothoid" || (seg.kind === "straight" ? seg.length : seg.deg) <= 0) return null;
    const ld = leaderOf(seg), T = constLead(ld.Ls, ld.k0);
    const r1: FollowerRun | null = followerRun(s1, ld.Ls, ld.k0, ld.k1, p1, stepMm);
    if (!r1) return null;
    const lead = {
      over: (fa: number, fb: number) => { const Y = r1.over(fa, fb); return trailerLead(s1, T.over(fa, fb), Y, r1.rate(fa, fb, Y)); },
      at: (f: number) => trailerLead(s1, T.at(f), r1.at(f), pt(0)),
    };
    const r2 = chainedRun(s2, ld.Ls, lead.over, lead.at, p2, stepMm);
    if (!r2) return null;
    p1 = r1.end; p2 = r2.end;
  }
  const c: PathPose = trailerPose(trailerPose(last.end, p1, t1), p2, t2);
  return { x: pad(c.x, HANDOFF_PAD.mm), y: pad(c.y, HANDOFF_PAD.mm), h: pad(c.h, HANDOFF_PAD.rad) };
}

const rot = (c: I, s: I, a: I, b: I): [I, I] => [sub(mul(c, a), mul(s, b)), add(mul(s, a), mul(c, b))];

/** Run the handoff from a vehicle proof (its spec and swept-path result) and the fixture. */
export function checkHandoff(vehicle: VehiclePath, result: PathResult, fixture: HandoffFixture): HandoffAnswer {
  const vt = handoffVehicleTravel(vehicle, result), vehicleDigest = sha(vt);
  const f = fixture, A = pt(f.bag.length / 2), B = pt(f.bag.width / 2), g2 = f.bed.guideGap / 2;
  const deck = vehicle.vehicle.trailer?.trailer?.layers[0];
  let cart: HandoffClaims["cart"] = null, bagStart: HandoffClaims["bagStart"] = null, rollers: HandoffClaims["rollers"] = null, diverter: HandoffClaims["diverter"] = null;
  let stop: HandoffStop, row: HandoffRow, verified: HandoffStage[] = [];
  const R = (status: RequirementStatus, witness: HandoffRow["witness"]): HandoffRow => ({ id: "lands-in-receiving-area", requirement: "the suitcase's footprint lies wholly in the receiving chute", status, witness });
  run: {
    if (result.state !== "clear" || !fixtureOk(f) || !deck) { stop = "vehicle-not-proven"; row = R("not_proven", null); break run; }
    cart = cartEndBand(vehicle, result, f.resolutionMm ?? 5);
    if (!cart) { stop = "vehicle-not-proven"; row = R("not_proven", null); break run; }
    verified.push("cart");
    // 2. bag start, in the bed's frame.
    const ch = cosI(cart.h), sh = sinI(cart.h), [ox, oy] = rot(ch, sh, pt(f.onDeck.x), pt(f.onDeck.y));
    const cx = add(cart.x, ox), cy = add(cart.y, oy), th = mul(pt(f.bed.headingDeg), DEG_TO_RAD), ct = cosI(th), st = sinI(th);
    const dx = sub(cx, pt(f.bed.at[0])), dy = sub(cy, pt(f.bed.at[1]));
    const u0 = hair(add(mul(dx, ct), mul(dy, st))), v0 = hair(sub(mul(dy, ct), mul(dx, st)));
    let phi = sub(add(cart.h, mul(pt(f.onDeck.turnDeg), DEG_TO_RAD)), th);
    const k = Math.round((phi[0] + phi[1]) / 2 / Math.PI);
    phi = hair(sub(phi, mul(pt(k), PI_I))); // a rectangle is the same footprint turned by π
    const cp = absI(cosI(phi)), sp = absI(sinI(phi));
    const half = { u: hair(add(mul(A, cp), mul(B, sp))), v: hair(add(mul(A, sp), mul(B, cp))) };
    const Lo = sub(v0, half.v), Hi = add(v0, half.v);
    const entry = Lo[0] > -g2 && Hi[1] < g2 ? "fits" : Lo[1] < -g2 || Hi[0] > g2 ? "jams" : "unresolved";
    bagStart = { u: u0, v: v0, phi, half, entry };
    // The bag must sit on the deck (its footprint in the cart's frame inside the deck's plan) and wholly before the mouth.
    const tt = mul(pt(f.onDeck.turnDeg), DEG_TO_RAD), ct2 = absI(cosI(tt)), st2 = absI(sinI(tt));
    const hx = add(mul(A, ct2), mul(B, st2)), hy = add(mul(A, st2), mul(B, ct2));
    const onDeck = sub(pt(f.onDeck.x), hx)[0] >= deck.x[0] && add(pt(f.onDeck.x), hx)[1] <= deck.x[1] && sub(pt(f.onDeck.y), hy)[0] >= deck.y[0] && add(pt(f.onDeck.y), hy)[1] <= deck.y[1];
    if (!onDeck || !(add(u0, half.u)[1] <= 0)) { stop = "transfer-unresolved"; row = R("not_proven", null); break run; }
    verified.push("bag-start");
    if (entry === "jams") {
      stop = "jammed-at-mouth";
      const box: B2 = { u: hair([sub(u0, half.u)[0], mul(pt(2), half.u)[1]]), v: hair([sub(v0, half.v)[0], add(v0, half.v)[1]]) };
      const o = outsideOf([box], f.chute);
      row = R(o ? "short" : "not_proven", { kind: "box", footprint: [box], ...(o ? { outside: o } : {}) });
      break run;
    }
    if (entry === "unresolved") { stop = "guide-entry-unresolved"; row = R("not_proven", null); break run; }
    // 3. rollers.
    const u = hair(add(u0, pt(f.bed.travel)));
    let phiMax: I;
    if (f.bed.skewDeg !== undefined) phiMax = mul(pt(f.bed.skewDeg), DEG_TO_RAD);
    else {
      const a = pt(f.bag.length), b = pt(f.bag.width), diag = sqrtI(add(mul(a, a), mul(b, b))), x = mul(pt(f.bed.guideGap), recip(diag));
      // asin(gap / diagonal) − atan(b / a), each increasing; a bag that can stand square across the gap may turn freely.
      phiMax = x[1] >= 1 ? mul(PI_I, pt(0.5)) : sub(atanI(mul(x, recip(sqrtI(sub(pt(1), mul(x, x)))))), atanI(mul(b, recip(a))));
    }
    phiMax = hair(phiMax);
    const reach = hair(add(A, mul(B, sinI([0, Math.min(phiMax[1], Math.PI / 2)]))));
    const box: B2 = { u: hair([sub(u, reach)[0], add(u, reach)[1]]), v: [-g2, g2] };
    rollers = { u, phiMax, reach, box };
    verified.push("rollers");
    // 4. diverter.
    const P = { u: pt(f.arm.pivot[0]), v: pt(f.arm.pivot[1]) }, al = mul(pt(f.arm.sweepDeg), DEG_TO_RAD), ca = cosI(al), sa = sinI(al), ell = pt(f.arm.length);
    const corners: B2[] = [{ u: pt(box.u[0]), v: pt(box.v[0]) }, { u: pt(box.u[1]), v: pt(box.v[0]) }, { u: pt(box.u[1]), v: pt(box.v[1]) }, { u: pt(box.u[0]), v: pt(box.v[1]) }];
    const rel = corners.map((q) => ({ u: sub(q.u, P.u), v: sub(q.v, P.v) }));
    const beyond = rel.map((r) => add(mul(ca, r.v), mul(sa, r.u))); // ≥ 0: not past the final arm line
    const r2 = rel.map((r) => add(mul(r.u, r.u), mul(r.v, r.v))), l2 = mul(ell, ell);
    const inSector = rel.every((r, i) => r.v[1] < 0 && beyond[i]![0] > 0 && r2[i]![1] < l2[0]);
    const nearU = Math.max(0, sub(pt(box.u[0]), P.u)[0], sub(P.u, pt(box.u[1]))[0]), nearV = Math.max(0, sub(pt(box.v[0]), P.v)[0], sub(P.v, pt(box.v[1]))[0]);
    const near2 = add(mul(pt(nearU), pt(nearU)), mul(pt(nearV), pt(nearV)));
    const outSector = near2[0] > l2[1] || beyond.every((b) => b[1] < 0) || rel.every((r) => r.v[0] > 0);
    if (inSector) {
      const s = hair(sub(u, P.u)), d = { u: ca, v: neg(sa) }, m = { u: neg(sa), v: neg(ca) }, B2w = mul(pt(2), B);
      const fc: B2[] = [];
      for (const along of [sub(s, A), add(s, A)]) for (const across of [pt(0), B2w]) fc.push({ u: hair(add(add(P.u, mul(along, d.u)), mul(across, m.u))), v: hair(add(add(P.v, mul(along, d.v)), mul(across, m.v))) });
      const cs = [fc[0]!, fc[2]!, fc[3]!, fc[1]!]; // round the rectangle
      diverter = { contact: "pushed", s, corners: cs };
      verified.push("diverter");
      stop = "pushed-to-arm";
      const inside = cs.every((c) => c.u[0] >= f.chute.u[0] && c.u[1] <= f.chute.u[1] && c.v[0] >= f.chute.v[0] && c.v[1] <= f.chute.v[1]);
      const o = inside ? null : outsideOf(cs, f.chute);
      row = R(inside ? "met" : o ? "short" : "not_proven", { kind: "corners", footprint: cs, ...(o ? { outside: o } : {}) });
    } else if (outSector) {
      diverter = { contact: "untouched" };
      verified.push("diverter");
      stop = "rides-past-arm";
      const sep = f.chute.v[1] < -g2;
      row = R(sep ? "short" : "not_proven", { kind: "channel", footprint: [{ u: box.u, v: [-g2, g2] }], ...(sep ? { outside: { index: 0, edge: "v1" as const } } : {}) });
    } else {
      diverter = { contact: "partial" };
      stop = "arm-contact-unmodelled";
      row = R("not_proven", null);
    }
  }
  if (row.status !== "not_proven" && !verified.includes("row")) verified = [...verified, "row"];
  const verdict: MoveVerdict = row.status === "not_proven" ? "not_proven" : "clear";
  const claims: HandoffClaims = { vehicleDigest, cart, bagStart, rollers, diverter, row, stop, verified };
  const body: Omit<HandoffWitness, "digest"> = { schema: HANDOFF_SCHEMA, vehicle: { travel: vt, verdict: result.state }, fixture, claims, assumes: HANDOFF_ASSUMES };
  return { kind: "handoff", verdict, stop, requested: HANDOFF_STAGES, verified, row, claims, assumes: HANDOFF_ASSUMES, witness: { ...body, digest: handoffDigest(body) } };
}

/** A footprint part surely beyond a chute edge (the first found), or null. */
function outsideOf(parts: readonly B2[], ch: HandoffFixture["chute"]): { index: number; edge: RowEdge } | null {
  for (const [index, c] of parts.entries()) {
    if (c.u[1] < ch.u[0]) return { index, edge: "u0" };
    if (c.u[0] > ch.u[1]) return { index, edge: "u1" };
    if (c.v[1] < ch.v[0]) return { index, edge: "v0" };
    if (c.v[0] > ch.v[1]) return { index, edge: "v1" };
  }
  return null;
}

/** The fixture's own preconditions: sizes positive and finite, the pivot beyond the near rail, sweep in (0, 180). */
export function fixtureOk(f: HandoffFixture): boolean {
  const nums = [f.bag.length, f.bag.width, f.onDeck.x, f.onDeck.y, f.onDeck.turnDeg, ...f.bed.at, f.bed.headingDeg, f.bed.guideGap, f.bed.travel, ...f.arm.pivot, f.arm.length, f.arm.sweepDeg, ...f.chute.u, ...f.chute.v, f.bed.skewDeg ?? 0, f.resolutionMm ?? 5];
  return nums.every(Number.isFinite) && f.bag.length > 0 && f.bag.width > 0 && f.bed.guideGap > 0 && f.bed.travel >= 0 && f.arm.length > 0
    && f.arm.sweepDeg > 0 && f.arm.sweepDeg < 180 && f.arm.pivot[1] > f.bed.guideGap / 2 && f.chute.u[0] < f.chute.u[1] && f.chute.v[0] < f.chute.v[1]
    && (f.bed.skewDeg === undefined || (f.bed.skewDeg >= 0 && f.bed.skewDeg < 90)) && (f.resolutionMm ?? 5) > 0;
}
