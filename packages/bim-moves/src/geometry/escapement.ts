// SPDX-License-Identifier: Apache-2.0
/**
 * An anchor (recoil) or deadbeat escapement over one full pendulum swing (corpus row M358): the pendulum
 * is the driver, the escape wheel is held on the pallets by a declared drive torque (force-held contact),
 * and the proof walks the swing left extreme → right extreme → back in cells of the declared resolution.
 * escapement-witness.ts re-derives every cell, the sequence, the count and both rows without importing this file.
 *
 * The model (wheel's polar chart: radius r in mm, angle θ in degrees, the wheel driven toward +θ):
 *  - N teeth, tips at radius R, pitch p = 360/N. ψ is tooth 0's angle; tooth i sits at ψ + i·p. Tips touch
 *    the pallets, flanks never (declared, esc-tip-contact).
 *  - Two pallets, entry (front at θ = 0) and exit (front at θ = S·p, S the span in pitches, k + ½ for an
 *    anchor). Each hangs into the tip circle from outside: a locking face (the front) and an impulse face
 *    falling H (the lift) across the pallet's width w. The anchor turns with the pendulum (α, degrees): its
 *    arms are tangent to the wheel, so each pallet moves along the wheel's radius (declared, esc-radial-pallets):
 *      λE(α) = L − WE − ρ·sin α,   λX(α) = L − WX + ρ·sin α,
 *    λ the locking corner's depth inside the tip circle, L the declared lock depth at the pendulum's centre,
 *    W a pallet's wear, ρ the arm length.
 *  - A tooth on a pallet's locking face (λ > 0) sits at θ = θP − κ·λ (κ = tan ε·180/(π·R): a face tilted
 *    ε from the radius pushes the wheel back as it sinks, the recoil; ε = 0 is deadbeat). On the impulse
 *    face (−H < λ < 0) it sits at θ = θP + w·(−λ)/H. Faces are straight in the polar chart (esc-polar-faces).
 *  - At λ = −H the tooth leaves the discharge corner (θP + w) and the wheel drops: it turns freely, driven by
 *    the torque (camReengages, chain.ts, on a one-hinge stand-in: the round-11 lift-off and re-engage
 *    machinery), until the first tooth reaches the other pallet. Quasi-static (cam-quasi-static): the drop
 *    takes no pendulum travel and the tooth lands without bounce. The released pallet's corner is then on
 *    the tip circle and rising: a tooth passing it is not stopped (esc-discharged-clear).
 *  - The landing is a lock (λ > 0), an impulse-face landing (−H < λ < 0: a trip, the wheel then pushed back
 *    to the lock), or an escape (λ < −H): nothing stops the tooth and, at that swing angle, nothing stops
 *    the next (the wheel runs; the solver stops there, the second tooth witnessed).
 *
 * A tooth that may be inside a pallet (contact-possible) ends the verified range there. The walk then looks ahead
 * (ESC_LOOKAHEAD cells at most), the wheel taken as free, for a cell that proves a tooth strictly inside a pallet at
 * every swing angle in it: found, the move is Blocked (stop "contact"), the look-ahead cells stored in the claims and
 * the stop cell the proven contact pose (swing angle, wheel band, pallet, tooth); the first touch lies between the
 * possible cell's start and the stop cell's. A wrong pallet span is that case. Not found (a margin at the resolution,
 * or any other stop first), the answer is the one the possible cell gave, unchanged: Not proven.
 *
 * Every cell's λE, λX and ψ are outward-rounded intervals, stored on a 2^-30 grid one step outward, so an ulp
 * of engine trig never changes a stored number; the classifications read the stored numbers, as the
 * checker does. Rows: one tooth per double swing (the wheel advances exactly 360/N over the period: same
 * pallet, same contact at the same α, the tooth index one on), and the drop lands on a locking face.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { camReengages, type PlanarChain } from "./chain";
import { DEG_TO_RAD, RAD_TO_DEG, add, cosI, mul, pt, recip, sinI, sub, type I } from "./interval";
import type { Assumption, MoveVerdict, RequirementStatus } from "./moves-answer";

export const ESCAPEMENT_SCHEMA = "mutiny.escapement/1";

export interface EscapementFixture {
  /** N, an integer 6..240. */
  readonly teeth: number;
  /** R, the tips' radius, mm. */
  readonly tipRadius: number;
  /** S: the exit pallet's front sits S pitches after the entry's (k + ½ for an anchor). */
  readonly span: number;
  /** w: the pallet's width, degrees of wheel (the impulse face's angular run). */
  readonly palletWidth: number;
  /** H: the impulse face's radial fall, mm. */
  readonly lift: number;
  /** L: each locking corner's depth inside the tip circle with the pendulum at centre, mm (may be negative). */
  readonly lockDepth: number;
  /** ρ: the anchor's arm length, mm. */
  readonly armLength: number;
  /** ε: the locking faces' tilt from the radius, degrees; 0 is deadbeat, > 0 recoils. */
  readonly recoil: number;
  /** A: the pendulum's arc each side of centre, degrees. */
  readonly arc: number;
  /** The drive torque on the wheel, N·mm (an interval allowed), toward +θ. */
  readonly torque: number | readonly [number, number];
  /** A pallet worn back this far (mm): its locking face that much shorter. */
  readonly wear?: { readonly entry?: number; readonly exit?: number };
  /** The proof resolution: the largest cell, degrees of pendulum. */
  readonly resolution: number;
  /** The pendulum's largest speed, degrees per second, below which the wheel's inertia is neglected. */
  readonly maxSpeed: number;
}

export type EscPallet = "entry" | "exit";
export type EscPhase = "lock" | "unlock" | "impulse" | "drop" | "push-back" | "relock";
export type EscLeg = "forward" | "return";
export type EscStop =
  | "certified" | "escape-run" | "lock-margin-unresolved" | "escape-unresolved" | "drop-unresolved" | "cam-lift-off"
  | "start-not-locked" | "contact" | "contact-possible" | "resolution-coarse" | "fixture-invalid";
export interface EscDrop {
  readonly from: EscPallet;
  readonly to: EscPallet;
  /** The tooth released at the discharge corner. */
  readonly released: number;
  readonly landing: "lock" | "impulse-face" | "escape" | "unresolved";
  /** The landing pallet's λ over the cell. */
  readonly landLam: I;
  /** The tooth that lands, and the wheel's free turn (degrees), when it lands. */
  readonly lander: number | null;
  readonly advance: I | null;
}
export interface EscCell {
  readonly leg: EscLeg;
  /** The cell's pendulum angles, degrees (lo < hi; the return leg walks them downward). */
  readonly a: I;
  readonly lamE: I;
  readonly lamX: I;
  /** The engaged pallet and tooth as the cell starts, and the phase. */
  readonly pallet: EscPallet;
  readonly tooth: number;
  readonly phase: EscPhase;
  /** Tooth 0's angle over the cell, degrees. */
  readonly psi: I;
  readonly drop?: EscDrop;
  /** On a stop cell: the tooth found in (contact) or possibly in (contact-possible) a pallet. */
  readonly clash?: { readonly pallet: EscPallet; readonly tooth: number };
}
export interface EscRow {
  readonly id: "one-tooth-per-double-swing" | "drop-lands-on-lock";
  readonly requirement: string;
  readonly unit: string;
  readonly required: number;
  /** null: unbounded that way. */
  readonly achieved: readonly [number | null, number | null];
  readonly status: RequirementStatus;
}
export interface EscClaims {
  readonly verdict: MoveVerdict;
  readonly stop: EscStop;
  /** Pendulum travel, degrees: requested [0, 4A]; verified [0, s] (s = 0 when no cell is). */
  readonly requested: readonly [number, number];
  readonly verified: readonly [number, number];
  /** The cell where the proof stopped (not part of the verified range), when it did. */
  readonly stopCell: EscCell | null;
  /**
   * Only on a contact found by the look-ahead: the cells walked past the first contact-possible cell (that cell first,
   * its clash stated), the wheel taken as free, up to the stop cell, which proves a tooth inside a pallet. The first
   * touch then lies between the first look-ahead cell's start and the stop cell's start: Blocked, the stop cell's
   * swing angle and wheel band the proven contact pose. Not part of the verified range.
   */
  readonly lookahead?: readonly EscCell[];
  /** Teeth past per double swing: exact, or a lower bound when the wheel runs. */
  readonly count: { readonly teeth: number | null; readonly atLeast: boolean };
  /** The cells compressed into runs: leg, pallet and phase, with the pendulum angle each run starts at. */
  readonly sequence: readonly { readonly leg: EscLeg; readonly pallet: EscPallet; readonly phase: EscPhase; readonly at: number }[];
  /** Whether each verified leg reads lock, unlock, impulse, drop, lock (the anchor's cycle). */
  readonly cycle: boolean;
  readonly rows: readonly EscRow[];
}
export interface EscapementWitness {
  readonly schema: typeof ESCAPEMENT_SCHEMA;
  readonly fixture: EscapementFixture;
  readonly cells: readonly EscCell[];
  readonly claims: EscClaims;
  readonly assumes: readonly Assumption[];
  readonly digest: string;
}
export interface EscapementAnswer extends EscClaims {
  readonly kind: "escapement";
  readonly cells: readonly EscCell[];
  /** Each drop: the free turn's enclosure against the geometry's closed form, ((θQ − κ·λQ*) − (θP + w)) mod p with
   * λQ* = 2L + H − WE − WX (the receiving pallet's depth when the other discharges; on the impulse face, θQ + w·(−λQ*)/H). The closed form is the engine's own float. */
  readonly drops: readonly { readonly leg: EscLeg; readonly from: EscPallet; readonly advance: I | null; readonly closedForm: number; readonly landing: EscDrop["landing"] }[];
  readonly assumes: readonly Assumption[];
  readonly witness: EscapementWitness;
}

export const ESCAPEMENT_ASSUMES: readonly Assumption[] = [
  { id: "esc-radial-pallets", statement: "The anchor's arms are tangent to the escape wheel at the pallets, so each pallet moves along the wheel's radius by ρ·sin α as the pendulum turns α; the arm's sideways drift ρ·(1 − cos α) and the pallet's tilt with the anchor are neglected (declared, not proven)." },
  { id: "esc-polar-faces", statement: "Each locking face and impulse face is straight in the wheel's polar chart (radius, angle): the locking face tilted ε from the radius, the impulse face falling the lift across the pallet's width." },
  { id: "esc-tip-contact", statement: "The teeth touch the pallets with their tips only; the flanks and the wheel's rim are taken to clear the pallets (not checked)." },
  { id: "cam-quasi-static", statement: "The wheel is quasi-static below the pendulum's declared speed: the drop takes no pendulum travel, the wheel's inertia is neglected, the landing tooth does not bounce, and the contacts are frictionless; the declared torque drives the wheel through every drop (camReengages)." },
  { id: "esc-discharged-clear", statement: "At discharge the released pallet's corner sits on the tip circle and is rising: a tooth passing it is not stopped." },
];

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
export const escapementDigest = (w: Omit<EscapementWitness, "digest">) => sha(w);

// ---------------------------------------------------------------- stored numbers
const G = 2 ** 30;
/** One 2^-30 step outward past the grid point at or beyond: an ulp of engine trig never moves a stored number. */
const store = (x: I): I => [Math.floor(x[0] * G - 1) / G, Math.ceil(x[1] * G + 1) / G];
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const div = (a: I, b: I) => mul(a, recip(b));
const asI = (x: number | readonly [number, number]): I => (typeof x === "number" ? [x, x] : [x[0], x[1]]);
/** Engine margin on its own decisions, so the checker's own arithmetic (a few ulps off) decides the same. */
const M = 1e-9;

export function escapementFixtureProblem(f: EscapementFixture): string | null {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const t = asI(f.torque);
  if (!(Number.isInteger(f.teeth) && f.teeth >= 6 && f.teeth <= 240)) return "teeth must be an integer 6..240";
  if (![f.tipRadius, f.span, f.palletWidth, f.lift, f.lockDepth, f.armLength, f.recoil, f.arc, f.resolution, f.maxSpeed, t[0], t[1]].every(fin)) return "every dimension must be finite";
  if (!(f.tipRadius > 0 && f.lift > 0 && f.armLength > 0 && f.arc > 0 && f.arc < 30 && f.maxSpeed > 0)) return "radius, lift, arm, arc (under 30°) and speed must be above 0";
  if (!(f.resolution > 0 && f.resolution <= f.arc && (2 * f.arc) / f.resolution <= 20000)) return "the resolution must be above 0, at most the arc, and give at most 20000 cells a leg";
  if (!(f.palletWidth > 0 && f.palletWidth < 360 / f.teeth / 2)) return "the pallet's width must be above 0 and under half a pitch";
  if (!(f.span > 0 && f.span * (360 / f.teeth) + f.palletWidth < 180)) return "the span must put the exit pallet within half the wheel";
  if (!(f.recoil >= 0 && f.recoil < 45)) return "the recoil tilt must be in [0, 45)°";
  if (!(t[0] <= t[1])) return "the torque interval must have lo ≤ hi";
  for (const w of [f.wear?.entry, f.wear?.exit]) if (w !== undefined && !(fin(w) && w >= 0)) return "wear must be finite and ≥ 0";
  if (f.lockDepth - Math.min(f.wear?.entry ?? 0, f.wear?.exit ?? 0) + f.armLength >= f.tipRadius) return "a pallet would reach the wheel's centre";
  return null;
}

/** The cell edges of the forward leg, −A → A; the return leg walks them back. */
export function escapementEdges(f: EscapementFixture): number[] {
  const n = Math.ceil((2 * f.arc) / f.resolution), e: number[] = [];
  for (let k = 0; k < n; k++) e.push(-f.arc + k * f.resolution);
  e.push(f.arc);
  return e.filter((x, k) => k === 0 || x > e[k - 1]!);
}
/** Pendulum travel at angle a on a leg. */
export const escTravel = (f: EscapementFixture, leg: EscLeg, a: number) => (leg === "forward" ? a + f.arc : 3 * f.arc - a);

/** The wheel as a one-hinge follower held by the torque (a tangential force T/R at the tip): camReengages' stand-in. */
function torqueChain(f: EscapementFixture): PlanarChain {
  const t = asI(f.torque), R = f.tipRadius;
  return {
    ground: "frame", driver: "pendulum", links: [{ id: "frame" }, { id: "anchor" }, { id: "wheel" }],
    joints: [
      { id: "pendulum", kind: "R", a: "frame", b: "anchor", at: { a: [0, R + f.armLength], b: [0, 0] } },
      { id: "arbor", kind: "R", a: "frame", b: "wheel", at: { a: [0, 0], b: [0, 0] } },
      { id: "tip", kind: "C", a: "anchor", b: "wheel", closure: "force", point: [R, 0],
        path: [{ kind: "line", from: [0, -f.armLength], to: [0, -f.armLength - 1] }],
        hold: { cam: "left", on: "arbor", spring: { rate: 0, preload: [t[0] / R, t[1] / R], at: [R, 0], dir: [0, 1] }, maxSpeed: f.maxSpeed } },
    ],
  };
}

interface Geo { p: I; thE: I; thX: I; kappa: I; wH: I; w: I; H: number; WE: number; WX: number }
function geometry(f: EscapementFixture): Geo {
  const p = div(pt(360), pt(f.teeth)), eps = mul(pt(f.recoil), DEG_TO_RAD);
  const tan = f.recoil === 0 ? pt(0) : div(sinI(eps), cosI(eps));
  return { p, thE: pt(0), thX: mul(pt(f.span), p), kappa: div(mul(tan, RAD_TO_DEG), pt(f.tipRadius)), wH: div(pt(f.palletWidth), pt(f.lift)), w: pt(f.palletWidth), H: f.lift, WE: f.wear?.entry ?? 0, WX: f.wear?.exit ?? 0 };
}
/** λE and λX over a cell, stored. */
function lams(f: EscapementFixture, g: Geo, a: I): { lamE: I; lamX: I } {
  const s = mul(pt(f.armLength), sinI(mul(a, DEG_TO_RAD)));
  return { lamE: store(sub(pt(f.lockDepth - g.WE), s)), lamX: store(add(pt(f.lockDepth - g.WX), s)) };
}
const lamOf = (c: { lamE: I; lamX: I }, pl: EscPallet) => (pl === "entry" ? c.lamE : c.lamX);
const other = (pl: EscPallet): EscPallet => (pl === "entry" ? "exit" : "entry");
const thetaOf = (g: Geo, pl: EscPallet) => (pl === "entry" ? g.thE : g.thX);
/** Whether the engaged pallet's λ falls as the pendulum moves on this leg. */
const falling = (leg: EscLeg, pl: EscPallet) => (leg === "forward") === (pl === "entry");
/** The contact angle of a tooth on pallet pl at depth λ (λ > 0 lock, −H < λ < 0 impulse face), and across 0. */
function contact(g: Geo, pl: EscPallet, lam: I): I {
  const th = thetaOf(g, pl);
  const lockPart = lam[1] > 0 ? mul(g.kappa, [Math.max(lam[0], 0), lam[1]]) : pt(0);
  const impPart = lam[0] < 0 ? mul(g.wH, [Math.max(-lam[1], 0), -lam[0]]) : pt(0);
  if (lam[0] > 0) return sub(th, lockPart);
  if (lam[1] < 0) return add(th, impPart);
  return [sub(th, lockPart)[0], add(th, impPart)[1]];
}
/** A pallet's region at the tip circle, relative to its front: [the earliest it may start, the latest it surely starts]; null when it cannot intrude. */
function region(g: Geo, lam: I): { lo: number; hi: number; sure: boolean } | null {
  if (!(lam[1] > -g.H)) return null;
  const lo = lam[1] > 0 ? -mul(g.kappa, pt(lam[1]))[1] : mul(g.wH, pt(-lam[1]))[0];
  const sure = lam[0] > -g.H, hi = !sure ? g.w[1] : lam[0] > 0 ? -mul(g.kappa, pt(lam[0]))[0] : mul(g.wH, pt(-lam[0]))[1];
  return { lo, hi, sure };
}
/** Every tooth but the engaged one against both pallets: "clear", or the first contact (proven) or possible contact. */
function clash(f: EscapementFixture, g: Geo, psi: I, pl: EscPallet, tooth: number, lam: { lamE: I; lamX: I }): { kind: "contact" | "contact-possible"; pallet: EscPallet; tooth: number } | null {
  let possible: { kind: "contact-possible"; pallet: EscPallet; tooth: number } | null = null;
  for (const R of ["entry", "exit"] as const) {
    const reg = region(g, lamOf(lam, R));
    if (!reg) continue;
    for (let i = 0; i < f.teeth; i++) {
      if (R === pl && (((i - tooth) % f.teeth) + f.teeth) % f.teeth === 0) continue;
      let d = sub(add(psi, mul(pt(i), g.p)), thetaOf(g, R));
      const k = Math.round((d[0] + d[1]) / 720);
      if (k !== 0) d = sub(d, pt(360 * k));
      if (d[1] < reg.lo - M || d[0] > g.w[1] + M) continue;
      if (reg.sure && d[0] > reg.hi + M && d[1] < g.w[0] - M) return { kind: "contact", pallet: R, tooth: i };
      possible ??= { kind: "contact-possible", pallet: R, tooth: i };
    }
  }
  return possible;
}

type Walk = { cells: EscCell[]; stop: EscStop; stopCell: EscCell | null; pallet: EscPallet; tooth: number; drops: { leg: EscLeg; drop: EscDrop }[]; lookahead?: EscCell[] };
/** Most cells walked past a first contact-possible cell in search of a proven contact (the look-ahead). */
export const ESC_LOOKAHEAD = 64;

function walk(f: EscapementFixture, g: Geo, chain: PlanarChain): Walk {
  const edges = escapementEdges(f), cells: EscCell[] = [], drops: Walk["drops"] = [];
  let pallet: EscPallet = "entry", tooth = 0;
  // The look-ahead: past a first contact-possible cell the walk goes on as if the wheel were free, its cells kept
  // apart (`look`), until a cell proves a contact (Blocked: the first touch lies between the possible cell's start and
  // the proven cell's) or anything else stops it, when the walk answers as it would have at the possible cell.
  let look = null as EscCell[] | null, pending = null as Walk | null;
  const halt = (stop: EscStop, cell: EscCell | null): Walk => {
    if (pending) return stop === "contact" ? { ...pending, stop, stopCell: cell, lookahead: look! } : pending;
    return { cells, stop, stopCell: cell, pallet, tooth, drops };
  };
  /** A contact-possible cell: the look-ahead starts or goes on; null to walk on, or the answer when it gives up. */
  const possible = (cell: EscCell): Walk | null => {
    if (!pending) { pending = { cells, stop: "contact-possible", stopCell: cell, pallet, tooth, drops }; look = []; }
    look!.push(cell);
    return look!.length > ESC_LOOKAHEAD ? pending : null;
  };
  if (asI(f.torque)[0] <= 0) {
    const a: I = [edges[0]!, edges[1]!], l = lams(f, g, a);
    return halt("cam-lift-off", { leg: "forward", a, ...l, pallet, tooth, phase: "lock", psi: store(contact(g, "entry", l.lamE)) });
  }
  const fwd: I[] = [], back: I[] = [];
  for (let k = 0; k + 1 < edges.length; k++) fwd.push([edges[k]!, edges[k + 1]!]);
  for (let k = edges.length - 1; k > 0; k--) back.push([edges[k - 1]!, edges[k]!]);
  const legs: [EscLeg, I[]][] = [["forward", fwd], ["return", back]];
  for (const [leg, list] of legs) for (const a of list) {
    const l = lams(f, g, a), lam = lamOf(l, pallet), th = thetaOf(g, pallet), base = { leg, a, ...l, pallet, tooth };
    const toPsi = (theta: I, j: number) => sub(theta, mul(pt(j), g.p));
    if (!cells.length && !look && !(lam[0] > 0)) return halt("start-not-locked", { ...base, phase: "lock", psi: store(toPsi(contact(g, pallet, lam), tooth)) });
    const down = falling(leg, pallet);
    if (lam[0] > -g.H) {
      // On a face: lock, across the corner, or on the impulse face.
      const phase: EscPhase = lam[0] > 0 ? "lock" : lam[1] < 0 ? (down ? "impulse" : "push-back") : down ? "unlock" : "relock";
      const psi = store(toPsi(contact(g, pallet, lam), tooth)), cell: EscCell = { ...base, phase, psi };
      const c = clash(f, g, psi, pallet, tooth, l);
      if (c?.kind === "contact-possible") { const r = possible({ ...cell, clash: { pallet: c.pallet, tooth: c.tooth } }); if (r) return r; continue; }
      if (c) return halt(c.kind, { ...cell, clash: { pallet: c.pallet, tooth: c.tooth } });
      (look ?? cells).push(cell);
      continue;
    }
    if (lam[1] >= 0 || !down) return halt("resolution-coarse", { ...base, phase: "unlock", psi: store(toPsi(contact(g, pallet, [Math.max(lam[0], -g.H), lam[1]]), tooth)) });
    // The discharge corner reaches the tip circle in this cell: the drop.
    const pre = toPsi(add(th, mul(g.wH, [Math.min(Math.max(-lam[1], 0), g.H), g.H])), tooth), rel = toPsi(add(th, g.w), tooth);
    const to = other(pallet), lq = lamOf(l, to);
    const landing: EscDrop["landing"] = lq[0] > 0 ? "lock" : lq[1] < 0 && lq[0] > -g.H ? "impulse-face" : lq[1] < -g.H ? "escape" : "unresolved";
    const dropOf = (lander: number | null, advance: I | null): EscDrop => ({ from: pallet, to, released: tooth, landing, landLam: lq, lander, advance });
    if (landing === "escape" || landing === "unresolved") {
      const stop: EscStop = landing === "escape" ? "escape-run" : lq[1] > 0 ? "lock-margin-unresolved" : "escape-unresolved";
      const drop = dropOf(null, null);
      drops.push({ leg, drop });
      return halt(stop, { ...base, phase: "drop", psi: store(hull(pre, rel)), drop });
    }
    const land = contact(g, to, lq), x = div(sub(land, rel), g.p), i = Math.floor(x[0]);
    if (!(x[0] > i + M && x[1] < i + 1 - M)) return halt("drop-unresolved", { ...base, phase: "drop", psi: store(hull(pre, rel)), drop: dropOf(null, null) });
    const after = toPsi(land, i), advance = store(sub(after, rel));
    const re = camReengages(chain, "tip", rel[0], after[1]);
    if (!re?.driven) return halt("cam-lift-off", { ...base, phase: "drop", psi: store(hull(pre, rel)), drop: dropOf(null, null) });
    const drop = dropOf(i, advance), cell: EscCell = { ...base, phase: "drop", psi: store(hull(hull(pre, rel), after)), drop };
    const c = clash(f, g, store(hull(pre, rel)), pallet, tooth, l) ?? clash(f, g, store(after), to, i, l);
    if (c?.kind === "contact-possible") { const r = possible({ ...cell, clash: { pallet: c.pallet, tooth: c.tooth } }); if (r) return r; }
    else if (c) return halt(c.kind, { ...cell, clash: { pallet: c.pallet, tooth: c.tooth } });
    else if (look) look.push(cell);
    else { cells.push(cell); drops.push({ leg, drop }); }
    pallet = to; tooth = i;
  }
  return pending ?? halt("certified", null);
}

/** The phase runs of a list of cells. */
export function escSequence(cells: readonly EscCell[]): EscClaims["sequence"] {
  const out: { leg: EscLeg; pallet: EscPallet; phase: EscPhase; at: number }[] = [];
  for (const c of cells) {
    const at = c.leg === "forward" ? c.a[0] : c.a[1], last = out.at(-1);
    if (!last || last.leg !== c.leg || last.pallet !== c.pallet || last.phase !== c.phase || c.phase === "drop") out.push({ leg: c.leg, pallet: c.pallet, phase: c.phase, at });
  }
  return out;
}
const CYCLE = ["lock", "unlock", "impulse", "drop", "lock"];
/** Each leg reads lock, unlock, impulse, drop, lock: the anchor's cycle. */
export function escCycle(seq: EscClaims["sequence"], legs: readonly EscLeg[]): boolean {
  return legs.length > 0 && legs.every((leg) => seq.filter((s) => s.leg === leg).map((s) => s.phase).join() === CYCLE.join());
}

export function escRows(stop: EscStop, end: { pallet: EscPallet; tooth: number }, landings: readonly I[]): { rows: EscRow[]; count: EscClaims["count"] } {
  const certified = stop === "certified", n = 0 - end.tooth;
  const count: EscClaims["count"] = stop === "escape-run" ? { teeth: 2, atLeast: true } : certified && end.pallet === "entry" ? { teeth: n, atLeast: false } : { teeth: null, atLeast: false };
  const achieved: EscRow["achieved"] = count.teeth === null ? [0, null] : count.atLeast ? [count.teeth, null] : [count.teeth, count.teeth];
  const status: RequirementStatus = count.teeth === null ? "not_proven" : count.teeth === 1 && !count.atLeast ? "met" : "short";
  const rows: EscRow[] = [{ id: "one-tooth-per-double-swing", requirement: "The escape wheel advances exactly one tooth (360°/N) per double swing of the pendulum", unit: "teeth", required: 1, achieved, status }];
  if (landings.length) {
    const lo = Math.min(...landings.map((x) => x[0])), hi = Math.min(...landings.map((x) => x[1]));
    rows.push({ id: "drop-lands-on-lock", requirement: "Each drop lands on a locking face (drop lock above 0)", unit: "mm", required: 0, achieved: [lo, hi], status: lo > 0 ? "met" : hi < 0 ? "short" : "not_proven" });
  }
  return { rows, count };
}
export const escVerdict = (stop: EscStop): MoveVerdict => (stop === "certified" ? "clear" : stop === "contact" ? "blocked" : "not_proven");

/** Prove one double swing of the escapement. */
export function checkEscapement(f: EscapementFixture): EscapementAnswer {
  const problem = escapementFixtureProblem(f);
  const requested: readonly [number, number] = [0, Number.isFinite(f.arc) ? 4 * f.arc : 0];
  let w: Walk;
  if (problem) w = { cells: [], stop: "fixture-invalid", stopCell: null, pallet: "entry", tooth: 0, drops: [] };
  else w = walk(f, geometry(f), torqueChain(f));
  const last = w.cells.at(-1), verified: readonly [number, number] = [0, last ? escTravel(f, last.leg, last.leg === "forward" ? last.a[1] : last.a[0]) : 0];
  const sequence = escSequence(w.cells), legs: EscLeg[] = w.stop === "certified" ? ["forward", "return"] : w.cells.some((c) => c.leg === "return") ? ["forward"] : [];
  const { rows, count } = escRows(w.stop, w, w.drops.map((d) => d.drop.landLam));
  const claims: EscClaims = { verdict: escVerdict(w.stop), stop: w.stop, requested, verified, stopCell: w.stopCell, ...(w.lookahead ? { lookahead: w.lookahead } : {}), count, sequence, cycle: escCycle(sequence, legs), rows };
  const body: Omit<EscapementWitness, "digest"> = { schema: ESCAPEMENT_SCHEMA, fixture: f, cells: w.cells, claims, assumes: ESCAPEMENT_ASSUMES };
  const p = 360 / f.teeth, kap = (Math.tan((f.recoil * Math.PI) / 180) * 180) / (Math.PI * f.tipRadius);
  const closed = (from: EscPallet) => {
    const to = other(from), lq = 2 * f.lockDepth + f.lift - (f.wear?.entry ?? 0) - (f.wear?.exit ?? 0);
    const thP = from === "entry" ? 0 : f.span * p, thQ = to === "entry" ? 0 : f.span * p;
    const land = lq > 0 ? thQ - kap * lq : thQ + (f.palletWidth * -lq) / f.lift, x = land - (thP + f.palletWidth);
    return x - p * Math.floor(x / p);
  };
  return {
    kind: "escapement", ...claims, cells: w.cells, assumes: ESCAPEMENT_ASSUMES,
    drops: w.drops.map(({ leg, drop }) => ({ leg, from: drop.from, advance: drop.advance, closedForm: closed(drop.from), landing: drop.landing })),
    witness: { ...body, digest: escapementDigest(body) },
  };
}

/** Whether an answer was proven for this fixture: a fixture changed after the check makes it stale. */
export const escapementCurrent = (answer: EscapementAnswer, f: EscapementFixture) => canonicalJson(answer.witness.fixture) === canonicalJson(f);

/** Tooth 0's angle at pendulum travel s, the midpoint of the stored band (for drawing only), and its band. */
export function escPsiAt(answer: EscapementAnswer, s: number): { psi: number; band: I; alpha: number; cell: EscCell } | null {
  const f = answer.witness.fixture;
  for (const c of answer.cells) {
    const s0 = escTravel(f, c.leg, c.leg === "forward" ? c.a[0] : c.a[1]), s1 = escTravel(f, c.leg, c.leg === "forward" ? c.a[1] : c.a[0]);
    if (s >= s0 && s <= s1) return { psi: (c.psi[0] + c.psi[1]) / 2, band: c.psi, alpha: s <= 2 * f.arc ? s - f.arc : 3 * f.arc - s, cell: c };
  }
  return null;
}

/** The toy's fixture (№ 63) and its presets: a healthy recoil anchor, a worn exit pallet, a short arc, a drop lock at the proof's edge, a deadbeat, and a wrong pallet span (a whole 3 pitches: a tooth rides into the exit pallet's locking face, proven Blocked by the look-ahead). */
export const ESCAPEMENT_BASE: EscapementFixture = { teeth: 30, tipRadius: 30, span: 3.5, palletWidth: 3, lift: 1, lockDepth: 0.2, armLength: 25, recoil: 8, arc: 4, torque: [0.8, 1.2], resolution: 0.02, maxSpeed: 60 };
export const ESCAPEMENT_PRESETS: Readonly<Record<"healthy" | "worn" | "short-arc" | "edge" | "deadbeat" | "wrong-span", Partial<EscapementFixture>>> = {
  healthy: {},
  worn: { wear: { exit: 2.6 } },
  "short-arc": { arc: 0.4 },
  edge: { lockDepth: -0.4998 },
  deadbeat: { recoil: 0 },
  "wrong-span": { span: 3 },
};
