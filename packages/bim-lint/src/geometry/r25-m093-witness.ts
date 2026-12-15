// SPDX-License-Identifier: Apache-2.0
/** Zero-import M093 reader half. readHoist requires this exact mechanics
 * replay AND the native zero-import /3 reader on the bound cam graph.
 * Integers in N, mm, N/mm², ticks and μ×1000. All cross-products < 2^53. */
type Span = readonly [number, number];
export interface HoistInput {
  tensionN: Span;
  handN: Span;
  bearingMPa: Span;
  muMilli: Span;
  leverSteps24mm: number;
  halfPadMm: number;
  withdrawMm: number;
  brakeOn: Span;
}
type Pair = [number, number];
export interface HoistLoads {
  torqueNmm: Span;
  jawN: Span;
  wedgeN: Span;
  padMm: Span;
  /** Times 13*36: the transmitted drum torque times 12 and 5. */
  normalScaled: Span;
  downhillScaled: Span;
  /** Times 13*36*1000. */
  frictionReserveScaled: Span;
}
export interface HoistContact {
  rimMm: Span;
  toothDeg: Span;
  pawlDeg: Span;
  toothCount: number;
  /** Indices modulo the rim count. */
  seats: readonly {ticks: Span; tooth: number; relativeDeg: number}[];
  angularGapDeg: number;
  areaMm2: number;
  returnGapMm: number;
}
export type SupportCell = {
  range: Span; guaranteed: string[]; possible: string[]; supportN: Span;
  status: "met" | "short" | "not_proven";
};
export interface HoistAnswer {
  status: "met" | "short" | "not proven";
  reason: string | null;
  /** No certification of a partial stroke. */
  whole: boolean;
  failureTicks: Span | null;
}
const integer = (n: number, l: number, h: number) => Number.isSafeInteger(n) && l <= n && n <= h;
const band = (s: Span, l: number, h: number) => Array.isArray(s) && s.length === 2 &&
  integer(s[0], l, h) && integer(s[1], s[0], h);
export function validHoist(f: HoistInput): boolean {
  return !!f && Object.keys(f).sort().join(",") === "bearingMPa,brakeOn,halfPadMm,handN,leverSteps24mm,muMilli,tensionN,withdrawMm"
    && band(f.tensionN, 1, 500) && band(f.handN, 1, 100) && band(f.bearingMPa, 1, 10)
    && band(f.muMilli, 0, 1000) && band(f.brakeOn, 2, 6) && integer(f.leverSteps24mm, 6, 16)
    && integer(f.halfPadMm, 1, 4) && integer(f.withdrawMm, 1, 20);
}
type Expression = number | {lash: number} | {op: "*" | "-"; a: Expression; b: Expression};
const times = (a: Expression, b: Expression): Expression => ({ op: "*", a, b });
const minus = (a: Expression, b: Expression): Expression => ({ op: "-", a, b });
const cam = (...points: Pair[]) => ({
  op: "cam", driver: 0, knots: points.map(([x, y]) => [x, y, 0] as const),
}) as const;

/** G4 cams in degrees and metres; the same lash slots feed the G5 hooks.
 * At zero slope every segment is monotone (or constant). During the power
 * stroke lever and drum have identical coefficients. During 5..7 the jaw
 * is parked above the full axial width, allowing one tooth of relative roll. */
export function hoistGraph(f: HoistInput) {
  const wheel = cam([0, 0], [2, 30], [10, 30]);
  const lever = cam([0, 0], [2, 30], [5, 30], [7, 0], [10, 0]);
  const withdraw = cam([0, 0], [4, 0], [5, f.withdrawMm], [7, f.withdrawMm], [8, 0], [10, 0]);
  const torque = times(24, { lash: 0 });
  const delta = (a: Expression) => minus(a, torque);
  const height = { op: "*", a: { op: "rad", a: wheel }, b: { op: "/", a: 24, b: 1000 } } as const;
  return {
    motion: { kind: "box" },
    graph: {
      drivers: [{ id: "stroke ticks", range: [0, 10] }],
      joints: [
        { id: "drum", parent: -1, kind: "R", axis: 2, at: [0, 0, 0], q: [wheel] },
        { id: "lever", parent: -1, kind: "R", axis: 2, at: [0, 0, 0], q: [lever] },
        { id: "dog", parent: 1, kind: "P", axis: 2, at: [0, 0, 0], q: [{op: "/", a: withdraw, b: 1000}] },
        { id: "chain", parent: -1, kind: "P", axis: 1, at: [.024, 0, 0], q: [height] },
      ],
      seed: [], constraints: [], bodies: [], pairs: [], excludeAdjacent: false,
      lash: [f.tensionN, f.handN, f.bearingMPa, f.muMilli, f.brakeOn],
      rows: [
        { id: "chain advance min", value: height, relation: ">=", limit: -1e-10 },
        { id: "chain advance max", value: height, relation: "<=", limit: .012567 },
        { id: "one loaded pitch", value: {...wheel, at: 10}, relation: ">=", limit: 29.999999 },
        { id: "lever returns", value: {...lever, at: 8}, relation: "<=", limit: .000001 },
        { id: "reset clearance mm", value: {...withdraw, at: 6}, relation: ">", limit: 8 },
      ],
      hooks: { inflate: [], require: [
        { id: "hand moment Nmm", value: delta(times(24 * f.leverSteps24mm, {lash: 1})), relation: ">=", limit: 0 },
        { id: "tooth moment Nmm", value: delta(times(48 * 8 * (2 * f.halfPadMm), {lash: 2})), relation: ">=", limit: 0 },
        { id: "wedge compression reserve scaled", value: minus(96 * 13 * 36, times(12, torque)), relation: ">=", limit: 0 },
        { id: "static friction reserve scaled", value: times(minus(times(12, {lash: 3}), 5000), torque), relation: ">=", limit: 0 },
        { id: "brake before withdrawal", value: {lash: 4}, relation: "<=", limit: 4 },
        { id: "positive entering overlap", value: minus(4, {lash: 4}), relation: ">", limit: 0 },
        { id: "positive leaving overlap", value: minus(9, 8), relation: ">", limit: 0 },
      ] },
      maxDepth: 9, maxLeaves: 16,
    },
  } as const;
}

function same(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b) return true;
  if (depth > 80 || !a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return Object.keys(x).length === Object.keys(y).length && (!Array.isArray(a) || a.length === (b as unknown[]).length)
    && Object.keys(x).every(k => Object.hasOwn(y, k) && same(x[k], y[k], depth + 1));
}

/** Check in shaft moments, not the producer's chain-force arithmetic. */
function checkLoads(f: HoistInput, z: HoistLoads): boolean {
  const [inner, outer] = z.padMm;
  // Teeth occupy [0°,10°]+30°k, radius 40..52. Dog occupies [-6°,0°]
  // relative to the lever. At both seats the loaded radial faces coincide;
  // 14° clear to the previous tooth. The pad must be wholly on the flank.
  if (inner < 40 || outer > 52 || outer - inner !== 2 * f.halfPadMm || inner + outer !== 96) return false;
  const bounds = [0,1] as const;
  const slip = bounds.flatMap(j => bounds.map(k => 24 * f.tensionN[j] * (12 * f.muMilli[k] - 5000)));
  if (!same(z.frictionReserveScaled, [Math.min(...slip), Math.max(...slip)])) return false;
  for (const j of bounds) {
    const torque = 24 * f.tensionN[j];
    // Integrate p * width * r dr over the radial face.
    const padMoment = 4 * f.bearingMPa[j] * (outer * outer - inner * inner);
    const leverMoment = f.handN[j] * f.leverSteps24mm * 24;
    if (z.torqueNmm[j] !== torque || z.normalScaled[j] !== 12 * torque ||
        z.downhillScaled[j] !== 5 * torque || z.jawN[j] * 24 !== Math.min(padMoment, leverMoment) ||
        24 * 12 * z.wedgeN[j] !== (12 * f.muMilli[j] >= 5000 ? 96 * 13 * 36 : 0)) return false;
  }
  return Object.keys(z).length === 7 && Object.values(z).every(v => Array.isArray(v) && v.length === 2);
}

/** Derive the tooth index at both seats, not just the pitch angle at
 * the end. On drive 0..2 the two cam polynomials are identical. Each
 * flat segment is identically constant (equal ends, zero derivatives).
 * The partial axial withdrawals and engagements have Δangle fixed and
 * no applied handle torque. Only 5..7 traverses another tooth. */
function checkContact(f: HoistInput, c: HoistContact, z: HoistLoads): boolean {
  if (!same(c.rimMm, [40,52]) || !same(c.toothDeg,[0,10]) || !same(c.pawlDeg,[-6,0]) ||
    c.toothCount !== 12 || c.seats.length !== 2 || Object.keys(c).length !== 8) return false;
  const pitch = 360 / c.toothCount;
  const clear = c.pawlDeg[0] - (c.toothDeg[1] - pitch);
  if (clear <= 0 || c.angularGapDeg !== clear || c.returnGapMm !== f.withdrawMm - 8 ||
      c.areaMm2 !== 8 * (Math.min(z.padMm[1], c.rimMm[1]) - Math.max(z.padMm[0], c.rimMm[0]))) return false;
  return [0,-30].every((offset, k) => {
    const seat = c.seats[k]!;
    return integer(seat.tooth, 0, c.toothCount - 1) && Object.keys(seat).length === 3 &&
      same(seat.ticks, k === 0 ? [0,4] : [8,10]) && seat.relativeDeg === offset &&
      (offset + c.pawlDeg[1] - seat.tooth * pitch - c.toothDeg[0]) % 360 === 0;
  });
}
type Bound = { model: string; contact: HoistContact; fixture: HoistInput; loads: HoistLoads; cells: SupportCell[];
  answer: HoistAnswer; witness: { request: unknown; summary: { verdict: string } } };
export function readHoistBinding(value: unknown, expected?: HoistInput): boolean {
  try {
    const w = value as Bound, { fixture: f, loads: z } = w;
    if (w.model !== "r25-m093/v1" || Object.keys(w).length !== 7 || !validHoist(f)
      || (expected && !same(expected, f)) || !checkLoads(f, z) || !checkContact(f, w.contact, z) || !same(w.witness.request, hoistGraph(f))) return false;
    const times = [...new Set([0, 4, 8, 9, 10, ...f.brakeOn])].sort((a,b) => a-b);
    if (!Array.isArray(w.cells) || w.cells.length !== times.length - 1) return false;
    let firstFailure: Span | null = null;
    let uncertain = false;
    for (let j = 1; j < times.length; j++) {
      const start = times[j-1]!, end = times[j]!, mid = (start + end) / 2;
      const guaranteed: string[] = [], possible: string[] = [];
      let low = 0, high = 0;
      const add = (id: string, cap: Span, sure: boolean) => {
        possible.push(id); high = Math.max(high, cap[1]);
        if (sure) { guaranteed.push(id); low = Math.max(low, cap[0]); }
      };
      // No event inside this open cell; keys at cuts belong to both closed seats.
      if (mid < 4) add("drive", z.jawN, true);
      if (mid >= f.brakeOn[0] && mid < 9) add("brake", z.wedgeN, start >= f.brakeOn[1]);
      if (mid > 8) add("reseat", z.jawN, true);
      const status = low >= f.tensionN[1] ? "met" : high < f.tensionN[0] ? "short" : "not_proven";
      if (!same(w.cells[j-1], {range:[start,end], guaranteed, possible, supportN:[low,high], status})) return false;
      if (status === "short") firstFailure ??= [start,end];
      if (status === "not_proven") uncertain = true;
    }
    let answer: HoistAnswer;
    if (firstFailure) answer = {status:"short", whole:false, reason:firstFailure[0] === 4 && f.brakeOn[0] > 4
      ? "open handoff gap" : "insufficient single-holder support", failureTicks:firstFailure};
    else if (f.withdrawMm <= 8) answer = {status:"short", reason:"reset clearance", whole:false, failureTicks:[5,7]};
    else if (f.brakeOn[0] >= 4) answer = {status:"short", reason:"no positive overlap", whole:false, failureTicks:[4,4]};
    else if (f.brakeOn[1] >= 4 || uncertain) answer = {status:"not proven", reason:"holder or transfer band unresolved", whole:false, failureTicks:null};
    else if (w.witness.summary.verdict !== "clear") answer = {status:"not proven", reason:"graph inconclusive", whole:false, failureTicks:null};
    else answer = {status:"met", reason:null, whole:true, failureTicks:null};
    return same(w.answer, answer);
  } catch { return false; }
}
