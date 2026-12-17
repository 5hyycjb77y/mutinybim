// SPDX-License-Identifier: Apache-2.0
/**
 * Elastomer valves and actuators on declared data (round 20): M206 pinch valve, M205 weir diaphragm valve, M212
 * spring-return diaphragm actuator, M231 diaphragm-latched deluge valve.
 *
 * What is elastic, and what is a reading. In all four the moving elastic part is rubber (a sleeve, a weir diaphragm, a
 * fabric-reinforced actuator diaphragm, a priming-chamber diaphragm), so its force and effective area come from a cited
 * measured band (declared-curve.ts, class C: monotone enclosure between points, never extrapolated, five defeaters,
 * labelled "covered on declared data"). Everything else is rigid statics, read exactly: pressure on a declared or drawn
 * area, ideal springs, lever ratios, clapper weight, friction bands, and the geometry of a gap closing at a stop.
 *
 * Physics was tried first and refused where it does not hold, with the reason kept in the answer:
 *  - Pinch (thin ring). A sleeve whose walls meet must fold its wall through 180° inside the bar gap g. A curve that turns
 *    by π inside a strip of height H has curvature at least 2/H somewhere (its height is ∫ sin θ / κ dθ ≤ 2/κ_max), and
 *    the wall's centreline stays t/2 off each bar, so H ≤ g − t and the surface bending strain is at least t/(g − t). At
 *    any gap where the walls meet (g ≤ 2t) that is ≥ 1: no linear thin-ring or thin-shell model is valid at closure, so
 *    closure is never physics. The ring gate states both numbers (t/R against the thin limit, the strain floor against
 *    the declared linear limit) and refuses.
 *  - Metal plates (diaphragm.ts) are the physics for small strokes; an actuator's or a weir's stroke is millimetres to
 *    tens of millimetres, past the plate's reversible limit (№71's "past its valid stroke" preset refuses 0.3 mm), so
 *    these rows stay on declared data.
 *
 * The reader, shared by all four (the "actuator reader"): stroke runs in cells from the open position to the stop (or to
 * the latch's release). Per cell, a net force is an interval over the cell and every specimen in the bands. A force row
 * ("the stem reaches its stop", "the pushrod reaches release", "the latch holds", "it returns home") is
 *   met         when the net is strictly above 0 on every cell for every requested pressure in a piece,
 *   short       when, at one requested pressure (a piece end), the net is wholly below 0 on a cell, so every specimen
 *               stops at or before that cell's start (for "holds-set": on every cell, so the pushrod runs to release),
 *   not_proven  otherwise; the first undecided cell is named.
 * Closure (pinch, weir) is contact: met when the stem reaches its stop and the stop's gap is at or under the record's
 * measured seal gap; short with a witnessed gap when the gap the stem can reach is wider than the walls can fill
 * (2·t_max for a sleeve, t_max for a diaphragm bonded to its compressor), the lumen at least the difference.
 * Stroke-for-signal (the actuator's bench range): at each declared signal pressure, the stem rests only where the
 * cell's holding pressure (spring, load, diaphragm force on either curve, ± the friction band, over the effective area)
 * contains the signal, or on the home or travel stop; the hull of those strokes is met inside the tolerance, short when
 * it misses it entirely.
 * Return home uses only the unloading curve: a loading-only record leaves it not proven (its value unknown, not 0).
 *
 * The requested range is a pressure (line, supply), cut into pieces; the verified range is the prefix of pieces with
 * every per-piece row met, from the easy end (low line pressure for the pinch and weir; high supply for the actuator
 * and the deluge). Outside the record's stroke domain, temperature or pressure range the answer is refused before any
 * number. elastic-valves-witness.ts (zero imports) re-derives every cell, piece, row, witness and the verdict.
 */
import { COVERED_ON_DECLARED_DATA, DECLARED_DEFEATERS, curveEnclosure, recordProblem, type DeclaredCurveRecord, type DeclaredDefeater } from "./declared-curve";
import type { Band, Cited } from "./elastic-types";
import { add, mul, pt, recip, scale, sub, PI_I, type I } from "./interval";

export const VALVE_SCHEMA = "mutiny.elastic-valve/1" as const;

/** A declared-curve record for a valve part: the pressures it holds over, and (for a squeeze closure) the seal gap. */
export interface ValveRecord extends DeclaredCurveRecord {
  /** MPa gauge: the line or supply pressures the curves (and the seal gap) were measured over. */
  readonly pressure: Cited;
  /** mm: every tested specimen sealed against every pressure in `pressure` at a gap ≤ band[0]; none sealed above band[1]. */
  readonly sealGap?: Cited;
}
export interface RubberPart { readonly record: ValveRecord; readonly temperature: Band; readonly fluid: string }
export interface DeclaredLimitV { readonly value: number; readonly source: string }
export interface Spring { readonly preload: Band; readonly rate: Band; readonly source: string }

/** M206: two bars squeeze a rubber sleeve shut. Stroke x is the bars' total closing travel; the bar gap is openGap − x. */
export interface PinchFixture {
  readonly kind: "pinch"; readonly name: string;
  readonly sleeve: RubberPart & { readonly bore: number; readonly wall: Band; readonly contactLength: number };
  /** The thin-ring model's gates (declared, no defaults): t/R limit and the linear model's strain limit. */
  readonly ring: { readonly thinMax: DeclaredLimitV; readonly strainMax: DeclaredLimitV };
  readonly openGap: number; readonly stop: number;
  /** N: the actuator's closing force. */
  readonly close: Band;
  /** mm of stroke: the sleeve must spring back at least to here when the bars retract. */
  readonly reopenTo: number;
  /** Requested line pressure, MPa. */
  readonly line: Band;
  readonly pieces?: number; readonly cells?: number;
}
/** M205: a compressor presses a rubber diaphragm (bonded to it by a stud) onto a weir. Gap = openGap − x. */
export interface WeirFixture {
  readonly kind: "weir"; readonly name: string;
  readonly diaphragm: RubberPart & { readonly thickness: Band };
  readonly openGap: number; readonly stop: number;
  /** N: handwheel or actuator thrust closing, and pulling open. */
  readonly close: Band; readonly open: Band;
  readonly line: Band;
  readonly pieces?: number; readonly cells?: number;
}
/** M212: supply pressure on the diaphragm's effective area strokes the stem against a return spring and a load. */
export interface ActuatorFixture {
  readonly kind: "actuator"; readonly name: string;
  readonly diaphragm: RubberPart;
  readonly spring: Spring;
  /** N: process load resisting the stroke (it helps the return), and the stem packing's friction band (≥ 0). */
  readonly load: Band; readonly friction: Band;
  readonly stroke: number;
  readonly supply: Band;
  /** MPa left on the diaphragm when vented. */
  readonly vent: Band;
  /** The bench range: at signal p (MPa) the stem rests at s ± tol (mm). */
  readonly signal: readonly { readonly p: number; readonly s: number; readonly tol: number }[];
  /** mm: the stem must return to within this of home. */
  readonly homeTol: number;
  readonly pieces?: number; readonly cells?: number;
}
/** M231: a latch holds the clapper shut; priming pressure on a diaphragm holds the latch's pushrod at set. Venting the
 *  priming chamber lets the clapper's load (through the lever) drive the pushrod to release. Stroke s runs from set. */
export interface DelugeFixture {
  readonly kind: "deluge"; readonly name: string;
  readonly diaphragm: RubberPart;
  /** mm: the clapper's seat diameter (pressure area π d²/4). */
  readonly seatDiameter: number;
  /** N resisting lift-off (weight, seat adhesion). */
  readonly clapper: Band;
  /** The fraction of the clapper's net lift force the latch passes to the pushrod (lever ratio). */
  readonly lever: Band;
  /** Priming pressure / supply pressure at set (fed through a restriction and check valve). */
  readonly priming: Band;
  readonly spring: Spring;
  readonly friction: Band;
  /** mm of pushrod stroke at which the latch lets the clapper go. */
  readonly release: number;
  /** MPa left in the priming chamber when the release vents it. */
  readonly vent: Band;
  readonly supply: Band;
  readonly pieces?: number; readonly cells?: number;
}
export type ValveFixture = PinchFixture | WeirFixture | ActuatorFixture | DelugeFixture;

export type ValveRowId =
  | "stroke-reached" | "closure" | "return-home" | "stroke-for-signal" | "holds-set" | "trips"
  | "declared-domain" | "declared-temperature" | "declared-pressure" | "declared-fluid";
export interface ValveWitnessPoint { readonly pressure: number; readonly cell: number; readonly signal?: number }
export interface ValveRow {
  readonly id: ValveRowId;
  readonly status: "met" | "short" | "not_proven";
  /** The decisive enclosure, or null when it is unknown (a refusal, or no unloading data): never a placeholder. */
  readonly value: readonly [number, number] | null;
  readonly limit: number | null;
  /** How value relates to limit when met: strictly above, at or below, or a stroke inside a window. */
  readonly relation: ">" | "≤" | "within" | null;
  readonly unit: "N" | "mm" | null;
  /** The scope of the extreme in `value`. */
  readonly scope: string;
  readonly why: string;
  readonly witness: ValveWitnessPoint | null;
}
export interface ValveCell {
  readonly s: [number, number];
  /** Declared enclosures over the cell (N, mm²), null where the record has no such curve. */
  readonly load: [number, number];
  readonly unload: [number, number] | null;
  readonly area: [number, number] | null;
}
export interface ValvePiece { readonly range: [number, number]; readonly rows: readonly { readonly id: ValveRowId; readonly status: ValveRow["status"]; readonly witness: ValveWitnessPoint | null }[] }
export interface RingGate { readonly thinRatio: number; readonly thinMax: number; readonly strainFloor: number | null; readonly strainMax: number; readonly refused: boolean; readonly why: string }
export type ValveStop = "complete" | "short" | "refused" | "resolution" | "unmeasured";
export interface ValveWitness {
  readonly schema: typeof VALVE_SCHEMA;
  readonly kind: ValveFixture["kind"];
  readonly fixture: ValveFixture;
  readonly gate: string | null;
  readonly cells: readonly ValveCell[];
  readonly pieces: readonly ValvePiece[];
  readonly rows: readonly ValveRow[];
  readonly requested: [number, number];
  readonly from: "low" | "high";
  readonly verified: [number, number] | null;
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: ValveStop;
  readonly label: typeof COVERED_ON_DECLARED_DATA;
  readonly defeaters: readonly DeclaredDefeater[];
  readonly ring: RingGate | null;
}
export interface ValveAnswer { readonly witness: ValveWitness; readonly verdict: ValveWitness["verdict"]; readonly stop: ValveStop; readonly requested: [number, number]; readonly verified: [number, number] | null; readonly why: string; readonly ms: number }

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const B = (x: I): [number, number] => [x[0], x[1]];
const div = (a: I, b: I): I => mul(a, recip(b));
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const isBand = (b: unknown): b is Band => Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]) && (b[0] as number) <= (b[1] as number);
export const cellsOf = (a: number, b: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [i === 0 ? a : a + ((b - a) * i) / n, i === n - 1 ? b : a + ((b - a) * (i + 1)) / n]);
/** Pieces of a requested range, in proof order: from the low end up, or from the high end down. */
export function piecesOf(r: Band, n: number, from: "low" | "high"): [number, number][] {
  const p = cellsOf(r[0], r[1], n);
  return from === "low" ? p : p.reverse();
}
const FROM: Record<ValveFixture["kind"], "low" | "high"> = { pinch: "low", weir: "low", actuator: "high", deluge: "high" };
const partOf = (f: ValveFixture): RubberPart => (f.kind === "pinch" ? f.sleeve : f.diaphragm);
const travelOf = (f: ValveFixture): number => (f.kind === "deluge" ? f.release : f.kind === "actuator" ? f.stroke : f.stop);
const requestedOf = (f: ValveFixture): Band => (f.kind === "pinch" || f.kind === "weir" ? f.line : f.supply);
const needsArea = (f: ValveFixture) => f.kind !== "pinch";

/** The thin-ring gate for a pinch sleeve (see the header): refused whenever the walls are asked to meet. */
export function ringGate(f: PinchFixture): RingGate {
  const t = f.sleeve.wall, R = (f.sleeve.bore + t[1]) / 2, ratio = t[1] / R, g = f.openGap - f.stop;
  const floor = g > t[0] ? t[0] / (g - t[0]) : null;
  const thinOk = ratio <= f.ring.thinMax.value, strainOk = floor !== null && floor <= f.ring.strainMax.value;
  const why = `thin ring needs t/R ≤ ${f.ring.thinMax.value} (${f.ring.thinMax.source}): t/R = ${ratio.toPrecision(4)}; ` +
    `at the stop gap ${g} mm the wall's surface bending strain is at least ${floor === null ? "unbounded (the gap is under one wall)" : floor.toPrecision(4)} against the linear limit ${f.ring.strainMax.value} (${f.ring.strainMax.source}); ` +
    (thinOk && strainOk ? "the ring model's gates hold, but it has no closure: closure is read on declared data" : "refused: closure is not physics, it is read on declared data");
  return { thinRatio: ratio, thinMax: f.ring.thinMax.value, strainFloor: floor, strainMax: f.ring.strainMax.value, refused: !(thinOk && strainOk), why };
}

/** Cells over [a, b] with the record's enclosures read on each. */
export function cellsOver(fx: ValveFixture, a: number, b: number, n: number): ValveCell[] {
  const r = partOf(fx).record;
  return cellsOf(a, b, n).map((s) => {
    const load = curveEnclosure(r, "force", s, "loading")!, unload = r.loadingDirection.value === "loading-and-unloading" ? curveEnclosure(r, "force", s, "unloading") : null;
    const area = needsArea(fx) ? curveEnclosure(r, "effective-area", s) : null;
    return { s, load: B(load), unload: unload ? B(unload) : null, area: area ? B(area) : null };
  });
}
/** The cells a return row runs on: from its tolerance (clamped into the travel) out to the travel. */
export const returnCells = (fx: ValveFixture, from: number, n: number): ValveCell[] => cellsOver(fx, Math.min(Math.max(0, from), travelOf(fx)), travelOf(fx), n);

/** Why a fixture can't be answered at all (refused before any number), or null. */
export function valveGate(f: ValveFixture): string | null {
  const part = partOf(f), r = part?.record;
  const rp = recordProblem(r);
  if (rp) return `record unusable: ${rp}`;
  if (!isBand(r.pressure?.band) || !r.pressure.source) return "record unusable: the measured pressure range is not declared";
  const travel = travelOf(f), req = requestedOf(f);
  if (!(Number.isFinite(travel) && travel > 0)) return "the travel must be above zero";
  if (!isBand(req) || req[0] < 0) return "the requested pressure range must be a band at or above zero";
  if (!(r.domain.band[0] <= 0 && travel <= r.domain.band[1])) return `extrapolation refused: the travel 0–${travel} mm leaves the measured domain ${r.domain.band[0]}–${r.domain.band[1]} mm (${r.domain.source}); the declared curve is not extrapolated`;
  if (!(isBand(part.temperature) && part.temperature[0] >= r.temperature.band[0] && part.temperature[1] <= r.temperature.band[1])) return `extrapolation refused: the operating temperature leaves the record's ${r.temperature.band[0]}–${r.temperature.band[1]} °C`;
  if (!(req[0] >= r.pressure.band[0] && req[1] <= r.pressure.band[1])) return `extrapolation refused: the requested ${req[0]}–${req[1]} MPa leaves the record's measured ${r.pressure.band[0]}–${r.pressure.band[1]} MPa (${r.pressure.source})`;
  if (!r.curves.some((c) => c.quantity === "force" && c.direction === "loading")) return "record unusable: no loading force curve";
  if (needsArea(f) && !r.curves.some((c) => c.quantity === "effective-area")) return "record unusable: no effective-area curve";
  if ((f.kind === "pinch" || f.kind === "weir") && !(isBand(r.sealGap?.band) && r.sealGap!.source)) return "record unusable: no measured seal gap";
  if ((f.kind === "pinch" || f.kind === "weir") && !(f.stop < f.openGap)) return "the stop must leave the gap above zero";
  return null;
}

// ---------------------------------------------------------------- per-device net forces (N) on a cell at pressure P
type Net = (c: ValveCell, P: I) => I | null;
const sI = (c: ValveCell): I => c.s;
function nets(f: ValveFixture): { rows: { id: ValveRowId; net: Net; all?: boolean }[]; once: { id: ValveRowId; net: Net; from: number }[] } {
  switch (f.kind) {
    case "pinch": {
      // The line pressure's push-back on the bars: at most p over the flattened half-perimeter πD/2 times the contact length.
      const Ap: I = [0, mul(scale(f.sleeve.contactLength * f.sleeve.bore / 2, PI_I), pt(1))[1]];
      return {
        rows: [{ id: "stroke-reached", net: (c, P) => sub(f.close, add(c.load, mul(P, Ap))) }],
        once: [{ id: "return-home", net: (c) => c.unload, from: f.reopenTo }],
      };
    }
    case "weir":
      return {
        rows: [{ id: "stroke-reached", net: (c, P) => sub(f.close, add(c.load, mul(P, c.area!))) }],
        once: [{ id: "return-home", net: (c) => (c.unload ? add(add(f.open, c.unload), mul(pt(f.line[0]), c.area!)) : null), from: 0 }],
      };
    case "actuator": {
      const k = f.spring;
      const resist = (c: ValveCell): I => add(add(f.spring.preload, mul(k.rate, sI(c))), f.load);
      return {
        rows: [{ id: "stroke-reached", net: (c, P) => sub(sub(mul(P, c.area!), add(resist(c), f.friction)), c.load) }],
        once: [{ id: "return-home", net: (c) => (c.unload ? sub(add(resist(c), c.unload), add(f.friction, mul(f.vent, c.area!))) : null), from: f.homeTol }],
      };
    }
    case "deluge": {
      const As = mul(scale(f.seatDiameter * f.seatDiameter / 4, PI_I), pt(1));
      // P is collected once in each net (P·(m·A_d − r·A_seat)), so a wide pressure piece does not count it twice.
      const latch = (P: I) => mul(f.lever, sub(mul(P, As), f.clapper));
      const diff = (c: ValveCell) => sub(mul(f.priming, c.area!), mul(f.lever, As));
      const rW = mul(f.lever, f.clapper);
      const spring = (c: ValveCell) => add(f.spring.preload, mul(f.spring.rate, sI(c)));
      const both = (c: ValveCell): I => hull(c.load, c.unload!);
      return {
        rows: [
          // At set the diaphragm was last moved by the reset (unloading), so holding needs the unloading curve too.
          { id: "holds-set", net: (c, P) => (c.unload ? add(add(add(mul(P, diff(c)), spring(c)), add(both(c), f.friction)), rW) : null), all: true },
          { id: "trips", net: (c, P) => sub(latch(P), add(add(add(mul(f.vent, c.area!), spring(c)), c.load), f.friction)) },
          { id: "return-home", net: (c, P) => (c.unload ? sub(add(add(add(mul(P, diff(c)), spring(c)), c.unload), rW), f.friction) : null) },
        ],
        once: [],
      };
    }
  }
}

type Status = ValveRow["status"];
interface ForceEval { status: Status; value: I | null; witness: ValveWitnessPoint | null; cell: number }
/** One force row over the cells at a pressure band P, with the short check at each end point. */
function forceRow(cells: readonly ValveCell[], net: Net, P: I, ends: readonly number[], all: boolean): ForceEval {
  const use = cells.map((c, i) => [c, i] as const);
  if (!use.length) return { status: "met", value: null, witness: null, cell: -1 };
  let least: I | null = null, undecided = -1;
  for (const [c, i] of use) {
    const n = net(c, P);
    if (!n) return { status: "not_proven", value: null, witness: null, cell: i };
    least = least ? [Math.min(least[0], n[0]), Math.min(least[1], n[1])] : n;
    if (!(n[0] > 0) && undecided < 0) undecided = i;
  }
  if (undecided < 0) return { status: "met", value: least, witness: null, cell: -1 };
  for (const e of ends) {
    const ns = use.map(([c, i]) => [net(c, pt(e))!, i] as const);
    if (all) { if (ns.every(([n]) => n[1] < 0)) { const top = ns.reduce((a, b) => (b[0][1] > a[0][1] ? b : a)); return { status: "short", value: top[0], witness: { pressure: e, cell: top[1] }, cell: top[1] }; } }
    else { const hit = ns.find(([n]) => n[1] < 0); if (hit) return { status: "short", value: hit[0], witness: { pressure: e, cell: hit[1] }, cell: hit[1] }; }
  }
  return { status: "not_proven", value: net(cells[undecided]!, P), witness: null, cell: undecided };
}

const SCOPE_FORCE = "least net force over every stroke cell, every requested pressure in the pieces and every specimen in the declared bands";
const SCOPE_WITNESS = "net force on the witnessed cell at the witnessed pressure, over every specimen in the bands (all below zero)";

/** Prove one valve. Pure: the same fixture gives the same witness. */
export function proveValve(fx: ValveFixture): ValveAnswer {
  const t0 = now(), from = FROM[fx.kind], req = requestedOf(fx);
  const ring = fx.kind === "pinch" && fx.ring && fx.sleeve ? ringGate(fx) : null;
  const base = { schema: VALVE_SCHEMA, kind: fx.kind, fixture: fx, requested: [req?.[0], req?.[1]] as [number, number], from, label: COVERED_ON_DECLARED_DATA, defeaters: DECLARED_DEFEATERS, ring };
  const gate = valveGate(fx);
  if (gate) {
    const ids: ValveRowId[] = fx.kind === "actuator" ? ["stroke-reached", "stroke-for-signal", "return-home"] : fx.kind === "deluge" ? ["holds-set", "trips", "return-home"] : ["stroke-reached", "closure", "return-home"];
    const rows: ValveRow[] = ids.map((id) => ({ id, status: "not_proven", value: null, limit: null, relation: null, unit: null, scope: "unknown: refused before any number", why: gate, witness: null }));
    const witness: ValveWitness = { ...base, gate, cells: [], pieces: [], rows, verified: null, verdict: "not_proven", stop: "refused" };
    return { witness, verdict: "not_proven", stop: "refused", requested: witness.requested, verified: null, why: gate, ms: now() - t0 };
  }
  const travel = travelOf(fx), n = fx.cells ?? 12;
  const cells = cellsOver(fx, 0, travel, n);
  const N = nets(fx), pieces = piecesOf(req, fx.pieces ?? 4, from);
  const rowsAcc = new Map<ValveRowId, { evals: ForceEval[] }>();
  const vPieces: ValvePiece[] = pieces.map((P) => {
    const out: ValvePiece["rows"][number][] = [];
    for (const rw of N.rows) {
      const e = forceRow(cells, rw.net, P, [P[0], P[1]], !!rw.all);
      (rowsAcc.get(rw.id) ?? rowsAcc.set(rw.id, { evals: [] }).get(rw.id)!).evals.push(e);
      out.push({ id: rw.id, status: e.status, witness: e.witness });
    }
    if (fx.kind === "pinch" || fx.kind === "weir") {
      const reach = out[0]!, c = closureOf(fx, cells, reach.status, reach.witness);
      (rowsAcc.get("closure") ?? rowsAcc.set("closure", { evals: [] }).get("closure")!).evals.push(c);
      out.push({ id: "closure", status: c.status, witness: c.witness });
    }
    return { range: [P[0], P[1]], rows: out };
  });
  // Combine per-piece evaluations into one row each.
  const rows: ValveRow[] = [];
  for (const [id, { evals }] of rowsAcc) rows.push(id === "closure" ? closureRow(fx as PinchFixture | WeirFixture, evals) : combineForce(id, evals, fx));
  // Return rows run on their own cells, from the return tolerance out to the travel (the enclosures re-read there).
  for (const o of N.once) {
    const P: I = fx.kind === "weir" ? pt(fx.line[0]) : pt(0);
    const rc = returnCells(fx, o.from, n);
    const e = forceRow(rc, o.net, P, [], false);
    rows.push(onceRow(o.id, e, fx, rc));
  }
  if (fx.kind === "actuator") rows.splice(1, 0, signalRow(fx, cells));
  rows.push(...declaredRowsV(fx));
  let k = 0;
  while (k < vPieces.length && vPieces[k]!.rows.every((x) => x.status === "met")) k++;
  const verified: [number, number] | null = k === 0 ? null : from === "low" ? [req[0], vPieces[k - 1]!.range[1]] : [vPieces[k - 1]!.range[0], req[1]];
  const verdict = rows.every((x) => x.status === "met") ? "clear" : rows.some((x) => x.status === "short") ? "blocked" : "not_proven";
  // Not proven: "resolution" when some row's enclosure straddles its limit, "unmeasured" when only missing data (no
  // unloading curve, an unmeasured fluid) stands in the way.
  const stop: ValveStop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : rows.some((x) => x.status === "not_proven" && x.value !== null) ? "resolution" : "unmeasured";
  const lead = rows.find((x) => x.status === "short") ?? rows.find((x) => x.status === "not_proven") ?? rows[0]!;
  const witness: ValveWitness = { ...base, gate: null, cells, pieces: vPieces, rows, verified, verdict, stop };
  return { witness, verdict, stop, requested: witness.requested, verified, why: `${lead.id}: ${lead.why}`, ms: now() - t0 };
}

const ROW_TEXT: Partial<Record<ValveRowId, string>> = {
  "stroke-reached": "the stem reaches its stop", "holds-set": "the latch holds at set with the chamber primed", trips: "the pushrod reaches release with the chamber vented",
  "return-home": "it returns home on the unloading curve",
};
function combineForce(id: ValveRowId, evals: ForceEval[], fx: ValveFixture): ValveRow {
  const text = ROW_TEXT[id] ?? id, sh = evals.find((e) => e.status === "short"), np = evals.find((e) => e.status === "not_proven");
  const base = { id, limit: 0, relation: ">" as const, unit: "N" as const };
  if (sh) return { ...base, status: "short", value: B(sh.value!), scope: SCOPE_WITNESS, why: `witnessed: at ${sh.witness!.pressure} MPa the net force is below zero ${id === "holds-set" ? "on every cell from set to release, so the pushrod runs to release (a false trip)" : `on stroke ${cellText(sh.cell, fx)}, so every specimen stops at or before it`}`, witness: sh.witness };
  if (np) return { ...base, status: "not_proven", value: np.value ? B(np.value) : null, scope: np.value ? "net force on the first undecided cell over its piece's pressures and every specimen (it straddles zero)" : "unknown: the record has no unloading curve", why: np.value ? `${text} is undecided: the net force straddles zero on cell ${np.cell}` : "the record is loading-only: unloading was never measured, so return home is not covered", witness: null };
  const least = evals.reduce<I | null>((a, e) => (e.value ? (a ? [Math.min(a[0], e.value[0]), Math.min(a[1], e.value[1])] : e.value) : a), null);
  return { ...base, status: "met", value: least ? B(least) : null, scope: SCOPE_FORCE, why: `${text}: the net force stays above zero on every cell for every requested pressure`, witness: null };
}
const rng = (c: readonly [number, number]) => `${+c[0].toFixed(6)}–${+c[1].toFixed(6)} mm`;
const cellText = (i: number, fx: ValveFixture) => rng(cellsOf(0, travelOf(fx), fx.cells ?? 12)[i]!);
function onceRow(id: ValveRowId, e: ForceEval, fx: ValveFixture, cells: readonly ValveCell[]): ValveRow {
  const from = fx.kind === "pinch" ? fx.reopenTo : fx.kind === "actuator" ? fx.homeTol : 0;
  const where = from > 0 ? ` beyond ${from} mm of stroke` : "";
  const base = { id, limit: 0, relation: ">" as const, unit: "N" as const };
  if (e.status === "met") return { ...base, status: "met", value: e.value ? B(e.value) : null, scope: `least ${fx.kind === "pinch" ? "unloading force of the sleeve on the bars" : "net force toward home"} over every cell${where} and every specimen`, why: `${ROW_TEXT[id]}: the net force toward home stays above zero on every cell${where}`, witness: null };
  if (e.status === "short") return { ...base, status: "short", value: B(e.value!), scope: "net force toward home on the witnessed cell, every specimen (all below zero)", why: `witnessed: on ${rng(cells[e.cell]!.s)} the force toward home is below zero for every specimen, so it stays out at least that far`, witness: e.witness };
  if (!e.value) return { ...base, status: "not_proven", value: null, scope: "unknown: the record has no unloading curve", why: "the record is loading-only: unloading was never measured, so return home is not covered", witness: null };
  return { ...base, status: "not_proven", value: B(e.value), scope: "net force toward home on the first undecided cell, every specimen (it straddles zero)", why: `return is undecided on ${rng(cells[e.cell]!.s)}`, witness: null };
}

function closureOf(fx: PinchFixture | WeirFixture, cells: readonly ValveCell[], reach: Status, w: ValveWitnessPoint | null): ForceEval {
  const thr = fx.kind === "pinch" ? 2 * (fx.sleeve.wall[1]) : fx.diaphragm.thickness[1];
  const seal = (fx.kind === "pinch" ? fx.sleeve : fx.diaphragm).record.sealGap!.band;
  const gStop = fx.openGap - fx.stop;
  if (gStop > thr) return { status: "short", value: [gStop, gStop], witness: null, cell: -2 };
  if (reach === "short" && w) {
    const g = fx.openGap - cells[w.cell]!.s[0];
    if (g > thr) return { status: "short", value: [g, fx.openGap], witness: w, cell: w.cell };
    return { status: "not_proven", value: [g, fx.openGap], witness: null, cell: w.cell };
  }
  if (reach === "met") return gStop <= seal[0] ? { status: "met", value: [gStop, gStop], witness: null, cell: -1 } : { status: "not_proven", value: [gStop, gStop], witness: null, cell: -1 };
  return { status: "not_proven", value: [gStop, fx.openGap], witness: null, cell: -1 };
}
function closureRow(fx: PinchFixture | WeirFixture, evals: ForceEval[]): ValveRow {
  const part = fx.kind === "pinch" ? fx.sleeve : fx.diaphragm, seal = part.record.sealGap!.band;
  const thr = fx.kind === "pinch" ? 2 * fx.sleeve.wall[1] : fx.diaphragm.thickness[1], what = fx.kind === "pinch" ? "two walls" : "the diaphragm";
  const base = { id: "closure" as const, limit: seal[0], relation: "≤" as const, unit: "mm" as const };
  const sh = evals.find((e) => e.status === "short"), np = evals.find((e) => e.status === "not_proven");
  if (sh) {
    const g = sh.value![0], lumen = g - thr;
    const at = sh.cell === -2 ? "the stop itself leaves" : `the stem stops at or before ${cellsOf(0, fx.stop, fx.cells ?? 12)[sh.cell]![0]} mm (at ${sh.witness!.pressure} MPa), leaving`;
    return { ...base, status: "short", value: B(sh.value!), scope: "bar gap the stem can reach, every specimen", why: `witnessed gap: ${at} a gap of at least ${+g.toFixed(6)} mm, wider than ${what} can fill (${thr} mm at most): the lumen stays open by at least ${+lumen.toFixed(6)} mm`, witness: sh.witness };
  }
  if (np) return { ...base, status: "not_proven", value: B(np.value!), scope: "bar gap the stem can reach, every specimen", why: `closure undecided: the reachable gap ${+np.value![0].toFixed(6)}–${+np.value![1].toFixed(6)} mm is neither at or under the measured seal gap ${seal[0]} mm nor wider than ${what} (${thr} mm)`, witness: null };
  const g = evals[0]!.value![0];
  return { ...base, status: "met", value: [g, g], scope: "bar gap at the stop (drawn), every piece", why: `closed: the stem reaches its stop at every requested pressure, and the stop's gap ${+g.toFixed(6)} mm is at or under the measured seal gap ${seal[0]} mm (${part.record.sealGap!.source})`, witness: null };
}

/** Holding pressure of an actuator cell: the supply at which the stem may rest in the cell (either curve, ± friction). */
export function holdPressure(f: ActuatorFixture, c: ValveCell): I {
  const both: I = c.unload ? hull(c.load, c.unload) : c.load;
  const F = add(add(add(f.spring.preload, mul(f.spring.rate, c.s)), f.load), add([-f.friction[1], f.friction[1]], both));
  return div(F, c.area!);
}
function signalRow(f: ActuatorFixture, cells: readonly ValveCell[]): ValveRow {
  const base = { id: "stroke-for-signal" as const, relation: "within" as const, unit: "mm" as const };
  if (!f.signal.length) return { ...base, status: "met", value: null, limit: null, scope: "no signal points declared", why: "no bench-range points declared", witness: null };
  if (cells.some((c) => !c.unload)) return { ...base, status: "not_proven", value: null, limit: null, scope: "unknown: the record has no unloading curve", why: "the record is loading-only: where the stem rests on a falling signal was never measured", witness: null };
  const hold = cells.map((c) => holdPressure(f, c));
  let worst: { st: Status; H: [number, number]; i: number } | null = null;
  const rank = (s: Status) => (s === "short" ? 2 : s === "not_proven" ? 1 : 0);
  f.signal.forEach((sg, i) => {
    let H: [number, number] | null = null;
    const put = (a: number, b: number) => { H = H ? [Math.min(H[0], a), Math.max(H[1], b)] : [a, b]; };
    cells.forEach((c, j) => { if (hold[j]![0] <= sg.p && sg.p <= hold[j]![1]) put(c.s[0], c.s[1]); });
    if (sg.p <= hold[0]![1]) put(0, 0);
    if (sg.p >= hold[hold.length - 1]![0]) put(f.stroke, f.stroke);
    const lo = sg.s - sg.tol, hi = sg.s + sg.tol;
    const st: Status = !H ? "not_proven" : H[0] >= lo && H[1] <= hi ? "met" : H[1] < lo || H[0] > hi ? "short" : "not_proven";
    if (!worst || rank(st) > rank(worst.st)) worst = { st, H: H ?? [NaN, NaN], i };
  });
  const w = worst! as { st: Status; H: [number, number]; i: number }, sg = f.signal[w.i]!;
  const txt = `at ${sg.p} MPa the stem can rest only within ${+w.H[0].toFixed(4)}–${+w.H[1].toFixed(4)} mm (either curve, ± friction, every specimen); the bench range asks ${sg.s} ± ${sg.tol} mm`;
  return { ...base, status: w.st, value: Number.isFinite(w.H[0]) ? w.H : null, limit: sg.tol, scope: `rest strokes at the ${w.st === "met" ? "least centred" : "worst"} signal point, every specimen`, why: w.st === "met" ? `every signal point rests inside its window; ${txt}` : w.st === "short" ? `witnessed: ${txt}, entirely outside` : `undecided: ${txt}`, witness: w.st === "short" ? { pressure: sg.p, cell: -1, signal: w.i } : null };
}

function declaredRowsV(f: ValveFixture): ValveRow[] {
  const part = partOf(f), r = part.record, req = requestedOf(f), travel = travelOf(f);
  const d = (id: ValveRowId, ok: boolean, why: string): ValveRow => ({ id, status: ok ? "met" : "not_proven", value: null, limit: null, relation: null, unit: null, scope: COVERED_ON_DECLARED_DATA, why, witness: null });
  return [
    d("declared-domain", true, `travel 0–${travel} mm inside the measured ${r.domain.band[0]}–${r.domain.band[1]} mm (${r.domain.source})`),
    d("declared-temperature", true, `operating ${part.temperature[0]}–${part.temperature[1]} °C inside the record's ${r.temperature.band[0]}–${r.temperature.band[1]} °C`),
    d("declared-pressure", true, `requested ${req[0]}–${req[1]} MPa inside the measured ${r.pressure.band[0]}–${r.pressure.band[1]} MPa`),
    d("declared-fluid", r.fluids.value.includes(part.fluid), `the part sees ${part.fluid}; measured in ${r.fluids.value.join(", ") || "nothing"} (${r.fluids.source})`),
  ];
}
