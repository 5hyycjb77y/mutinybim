// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the elastomer valves (elastic-valves.ts; witness `mutiny.elastic-valve/1`): M206 pinch, M205
 * weir, M212 actuator, M231 deluge latch.
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward through a
 * BigUint64Array view), its own reading of a declared curve (the hull of the bands from the last point at or below the
 * cell to the first at or above it; monotone checked; outside the points: refused), its own nets. It never trusts a
 * stored number: from the declared fixture it re-derives
 *  1. the refusal: a record missing a cited field, a travel outside the measured stroke domain, an operating temperature
 *     or a requested pressure outside the record's, a missing curve or seal gap. A refusal must be the checker's own
 *     (refusing an answerable fixture hides an answer), and a refused answer carries no number;
 *  2. the cells over the travel and each one's loading, unloading and area enclosures (stored must equal its own within
 *     2^-30 relative);
 *  3. the pieces of the requested pressure range, in proof order, and per piece each force row (strictly above zero on
 *     every cell: met; wholly below zero on one cell at a piece end, or on every cell for "holds-set": short with that
 *     end and cell as the witness; else not proven) and the closure (contact against the measured seal gap, or a
 *     witnessed gap wider than the walls can fill);
 *  4. the return rows on their own cells (unloading curve only: a loading-only record leaves them not proven, value
 *     unknown), the actuator's stroke-for-signal hull, the declared rows, and the pinch's thin-ring gate;
 *  5. every row's status, value (or null), limit, relation, unit and witness; the verified prefix; the verdict; the stop
 *     reason; the label "covered on declared data" (never physics) and the five defeaters.
 */
type Iv = readonly [number, number];
export type ValveFault = "schema" | "fixture" | "gate" | "cells" | "pieces" | "rows" | "label";
export type ValveCheck =
  | { readonly ok: true; readonly kind: string; readonly verdict: string; readonly verified: readonly [number, number] | null; readonly stop: string; readonly rows: readonly { id: string; status: string }[] }
  | { readonly ok: false; readonly fault: ValveFault; readonly detail: string };

// ---------------------------------------------------------------- own interval arithmetic
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const P0 = (x: number): Iv => [x, x];
const add = (a: Iv, b: Iv): Iv => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv): Iv => iv(a[0] - b[1], a[1] - b[0]);
function mul(a: Iv, b: Iv): Iv {
  if ((a[0] === 0 && a[1] === 0) || (b[0] === 0 && b[1] === 0)) return [0, 0];
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
function div(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const hullI = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && (x[0] as number) <= (x[1] as number);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** π ∈ [Math.PI, Math.PI + 2^-51]. */
const PI_C: Iv = [3.141592653589793, 3.1415926535897936];
const close = (a: number, b: number) => Math.abs(a - b) <= 2 ** -30 * (1 + Math.abs(b));
const same = (a: unknown, b: Iv | null): boolean => (b === null ? a === null : isIv(a) && close(a[0], b[0]) && close(a[1], b[1]));

// ---------------------------------------------------------------- the declared curve, own reading
interface Pt { readonly x: number; readonly y: Iv }
function curveOver(points: readonly Pt[], dir: string, x: Iv): Iv | null {
  if (!Array.isArray(points) || points.length < 2) return null;
  if (!(dir === "nondecreasing" || dir === "nonincreasing")) return null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!fin(p?.x) || !isIv(p.y)) return null;
    if (i > 0) {
      const q = points[i - 1]!;
      if (!(p.x > q.x)) return null;
      if (dir === "nondecreasing" ? !(p.y[0] >= q.y[0] && p.y[1] >= q.y[1]) : !(p.y[0] <= q.y[0] && p.y[1] <= q.y[1])) return null;
    }
  }
  if (!(x[0] >= points[0]!.x && x[1] <= points[points.length - 1]!.x)) return null;
  let i0 = 0, i1 = points.length - 1;
  for (let i = 0; i < points.length; i++) if (points[i]!.x <= x[0]) i0 = i;
  for (let i = points.length - 1; i >= 0; i--) if (points[i]!.x >= x[1]) i1 = i;
  let y = points[i0]!.y;
  for (let i = i0; i <= i1; i++) y = hullI(y, points[i]!.y);
  return y;
}
/** Every curve of a quantity (and direction, if given) over the stroke cell, hulled; null if any cannot enclose it. */
function enclose(rec: any, q: string, s: Iv, dir?: string): Iv | null {
  if (!(s[0] >= rec.domain.band[0] && s[1] <= rec.domain.band[1])) return null;
  let y: Iv | null = null;
  for (const c of rec.curves) {
    if (c?.quantity !== q || (dir && c.direction !== dir)) continue;
    const e = curveOver(c.points, c.monotone, s);
    if (!e) return null;
    y = y ? hullI(y, e) : e;
  }
  return y;
}

// ---------------------------------------------------------------- the refusal
const partOf = (f: any) => (f.kind === "pinch" ? f.sleeve : f.diaphragm);
const travelOf = (f: any): number => (f.kind === "deluge" ? f.release : f.kind === "actuator" ? f.stroke : f.stop);
const reqOf = (f: any): Iv => (f.kind === "pinch" || f.kind === "weir" ? f.line : f.supply);
const cited = (c: any) => !!c && typeof c.source === "string" && c.source.length > 0;
function gateOf(f: any): string | null {
  const part = partOf(f), r = part?.record;
  if (!r) return "no record";
  if (!(cited(r.loadingDirection) && (r.loadingDirection.value === "loading" || r.loadingDirection.value === "loading-and-unloading"))) return "loading direction";
  if (!(cited(r.history) && r.history.value)) return "history";
  if (!(cited(r.dwell) && fin(r.dwell.value) && r.dwell.value >= 0)) return "dwell";
  if (!(cited(r.temperature) && isIv(r.temperature.band))) return "temperature range";
  if (!(cited(r.fluids) && Array.isArray(r.fluids.value))) return "fluids";
  if (!(cited(r.interpolation) && r.interpolation.value === "monotone-enclosure")) return "interpolation";
  if (!(cited(r.domain) && isIv(r.domain.band))) return "domain";
  if (!(cited(r.pressure) && isIv(r.pressure.band))) return "pressure range";
  if (!Array.isArray(r.curves) || !r.curves.length) return "curves";
  for (const c of r.curves) {
    if (!c?.source) return "curve source";
    if (c.direction === "unloading" && r.loadingDirection.value === "loading") return "unloading curve in a loading-only record";
    if (!Array.isArray(c.points) || !c.points.length || !curveOver(c.points, c.monotone, [c.points[0]?.x, c.points[0]?.x] as unknown as Iv)) return "curve not monotone";
    if (!(c.points[0].x <= r.domain.band[0] && c.points[c.points.length - 1].x >= r.domain.band[1])) return "curve does not span the domain";
  }
  const travel = travelOf(f), req = reqOf(f);
  if (!(fin(travel) && travel > 0)) return "travel";
  if (!(isIv(req) && req[0] >= 0)) return "requested range";
  if (!(r.domain.band[0] <= 0 && travel <= r.domain.band[1])) return "travel outside the measured domain";
  if (!(isIv(part.temperature) && part.temperature[0] >= r.temperature.band[0] && part.temperature[1] <= r.temperature.band[1])) return "temperature outside the record";
  if (!(req[0] >= r.pressure.band[0] && req[1] <= r.pressure.band[1])) return "pressure outside the record";
  if (!r.curves.some((c: any) => c.quantity === "force" && c.direction === "loading")) return "no loading force curve";
  if (f.kind !== "pinch" && !r.curves.some((c: any) => c.quantity === "effective-area")) return "no area curve";
  if ((f.kind === "pinch" || f.kind === "weir") && !(isIv(r.sealGap?.band) && cited(r.sealGap))) return "no seal gap";
  if ((f.kind === "pinch" || f.kind === "weir") && !(f.stop < f.openGap)) return "stop past the gap";
  return null;
}

// ---------------------------------------------------------------- cells and nets
interface Cell { readonly s: Iv; readonly load: Iv; readonly unload: Iv | null; readonly area: Iv | null }
function cellsOf(a: number, b: number, n: number): Iv[] {
  return Array.from({ length: n }, (_, i) => [i === 0 ? a : a + ((b - a) * i) / n, i === n - 1 ? b : a + ((b - a) * (i + 1)) / n] as Iv);
}
function cellsOver(f: any, a: number, b: number, n: number): Cell[] {
  const r = partOf(f).record;
  return cellsOf(a, b, n).map((s) => ({
    s, load: enclose(r, "force", s, "loading")!,
    unload: r.loadingDirection.value === "loading-and-unloading" ? enclose(r, "force", s, "unloading") : null,
    area: f.kind === "pinch" ? null : enclose(r, "effective-area", s),
  }));
}
type Net = (c: Cell, P: Iv) => Iv | null;
function netsOf(f: any): { per: { id: string; net: Net; all: boolean }[]; ret: { id: string; net: Net; from: number; P: Iv }[] } {
  if (f.kind === "pinch") {
    const Ap: Iv = [0, mul(P0(f.sleeve.contactLength * f.sleeve.bore / 2), PI_C)[1]];
    return { per: [{ id: "stroke-reached", net: (c, P) => sub(f.close, add(c.load, mul(P, Ap))), all: false }], ret: [{ id: "return-home", net: (c) => c.unload, from: f.reopenTo, P: [0, 0] }] };
  }
  if (f.kind === "weir") {
    return {
      per: [{ id: "stroke-reached", net: (c, P) => sub(f.close, add(c.load, mul(P, c.area!))), all: false }],
      ret: [{ id: "return-home", net: (c, P) => (c.unload ? add(add(f.open, c.unload), mul(P, c.area!)) : null), from: 0, P: P0(f.line[0]) }],
    };
  }
  if (f.kind === "actuator") {
    const resist = (c: Cell) => add(add(f.spring.preload, mul(f.spring.rate, c.s)), f.load);
    return {
      per: [{ id: "stroke-reached", net: (c, P) => sub(sub(mul(P, c.area!), add(resist(c), f.friction)), c.load), all: false }],
      ret: [{ id: "return-home", net: (c) => (c.unload ? sub(add(resist(c), c.unload), add(f.friction, mul(f.vent, c.area!))) : null), from: f.homeTol, P: [0, 0] }],
    };
  }
  // deluge: the clapper's lift through the lever against the priming diaphragm, the reset spring and friction.
  const As = mul(P0(f.seatDiameter * f.seatDiameter / 4), PI_C);
  const diff = (c: Cell) => sub(mul(f.priming, c.area!), mul(f.lever, As)), rW = mul(f.lever, f.clapper);
  const spring = (c: Cell) => add(f.spring.preload, mul(f.spring.rate, c.s));
  return {
    per: [
      { id: "holds-set", net: (c, P) => (c.unload ? add(add(add(mul(P, diff(c)), spring(c)), add(hullI(c.load, c.unload), f.friction)), rW) : null), all: true },
      { id: "trips", net: (c, P) => sub(mul(f.lever, sub(mul(P, As), f.clapper)), add(add(add(mul(f.vent, c.area!), spring(c)), c.load), f.friction)), all: false },
      { id: "return-home", net: (c, P) => (c.unload ? sub(add(add(add(mul(P, diff(c)), spring(c)), c.unload), rW), f.friction) : null), all: false },
    ],
    ret: [],
  };
}
interface Ev { status: string; value: Iv | null; witness: { pressure: number; cell: number } | null; cell: number }
function evalRow(cells: readonly Cell[], net: Net, P: Iv, ends: readonly number[], all: boolean): Ev {
  let least: Iv | null = null, und = -1;
  for (let i = 0; i < cells.length; i++) {
    const v = net(cells[i]!, P);
    if (!v) return { status: "not_proven", value: null, witness: null, cell: i };
    least = least ? [Math.min(least[0], v[0]), Math.min(least[1], v[1])] : v;
    if (!(v[0] > 0) && und < 0) und = i;
  }
  if (und < 0) return { status: "met", value: least, witness: null, cell: -1 };
  for (const e of ends) {
    const vs = cells.map((c) => net(c, P0(e))!);
    if (all) {
      if (vs.every((v) => v[1] < 0)) { let k = 0; vs.forEach((v, i) => { if (v[1] > vs[k]![1]) k = i; }); return { status: "short", value: vs[k]!, witness: { pressure: e, cell: k }, cell: k }; }
    } else {
      const k = vs.findIndex((v) => v[1] < 0);
      if (k >= 0) return { status: "short", value: vs[k]!, witness: { pressure: e, cell: k }, cell: k };
    }
  }
  return { status: "not_proven", value: net(cells[und]!, P), witness: null, cell: und };
}
function closureOf(f: any, cells: readonly Cell[], reach: Ev): Ev {
  const thr = f.kind === "pinch" ? 2 * f.sleeve.wall[1] : f.diaphragm.thickness[1], seal = partOf(f).record.sealGap.band;
  const gStop = f.openGap - f.stop;
  if (gStop > thr) return { status: "short", value: [gStop, gStop], witness: null, cell: -2 };
  if (reach.status === "short" && reach.witness) {
    const g = f.openGap - cells[reach.witness.cell]!.s[0];
    return { status: g > thr ? "short" : "not_proven", value: [g, f.openGap], witness: g > thr ? reach.witness : null, cell: reach.witness.cell };
  }
  if (reach.status === "met") return { status: gStop <= seal[0] ? "met" : "not_proven", value: [gStop, gStop], witness: null, cell: -1 };
  return { status: "not_proven", value: [gStop, f.openGap], witness: null, cell: -1 };
}
function holdP(f: any, c: Cell): Iv {
  const both = c.unload ? hullI(c.load, c.unload) : c.load;
  return div(add(add(add(f.spring.preload, mul(f.spring.rate, c.s)), f.load), add([-f.friction[1], f.friction[1]], both)), c.area!);
}

// ---------------------------------------------------------------- the reader
class Refuse extends Error { constructor(readonly fault: ValveFault, readonly detail: string) { super(detail); } }
const want = (c: boolean, f: ValveFault, d: string) => { if (!c) throw new Refuse(f, d); };
export const VALVE_SCHEMA_C = "mutiny.elastic-valve/1";
const DEFEATERS_C = ["hysteresis-mullins", "creep-relaxation", "fluid-swell", "temperature", "age"];
const KINDS = ["pinch", "weir", "actuator", "deluge"];
const FROM_C: Record<string, "low" | "high"> = { pinch: "low", weir: "low", actuator: "high", deluge: "high" };

export function checkValveWitness(w: any): ValveCheck {
  try { return read(w); } catch (e) { if (e instanceof Refuse) return { ok: false, fault: e.fault, detail: e.detail }; return { ok: false, fault: "schema", detail: String((e as Error)?.message ?? e) }; }
}
type RowC = { id: string; status: string; value: Iv | null; limit: number | null; relation: string | null; unit: string | null; witness: unknown };
function read(w: any): ValveCheck {
  want(!!w && w.schema === VALVE_SCHEMA_C && KINDS.includes(w.kind), "schema", "not a mutiny.elastic-valve/1 witness");
  const f = w.fixture;
  want(!!f && f.kind === w.kind, "fixture", "the fixture's kind is not the witness's");
  want(w.label === "covered on declared data", "label", "an elastomer valve answer is covered on declared data, never physics");
  const ids = new Set((Array.isArray(w.defeaters) ? w.defeaters : []).map((x: any) => x?.id));
  want(DEFEATERS_C.every((x) => ids.has(x)), "label", "a declared-data answer lists its five defeaters");
  const req = reqOf(f), from = FROM_C[f.kind]!;
  want(isIv(req), "fixture", "the requested pressure range is a band");
  want(w.from === from && same(w.requested, req), "fixture", "the requested range or its proof order is not the fixture's");
  // The pinch's thin-ring gate.
  if (f.kind === "pinch") {
    const t = f.sleeve?.wall, ring = f.ring;
    want(isIv(t) && fin(f.sleeve.bore) && fin(ring?.thinMax?.value) && cited(ring.thinMax) && fin(ring?.strainMax?.value) && cited(ring.strainMax), "fixture", "the thin-ring gates are declared");
    const R = (f.sleeve.bore + t[1]) / 2, ratio = t[1] / R, g = f.openGap - f.stop, floor = g > t[0] ? t[0] / (g - t[0]) : null;
    const refused = !(ratio <= ring.thinMax.value && floor !== null && floor <= ring.strainMax.value);
    const s = w.ring;
    want(!!s && close(s.thinRatio, ratio) && (floor === null ? s.strainFloor === null : close(s.strainFloor, floor)) && s.refused === refused, "rows", "the thin-ring gate is not the checker's own (the walls meeting is never thin-ring physics)");
  } else want(w.ring === null, "rows", "only a pinch carries a thin-ring gate");
  const gate = gateOf(f);
  const rows: RowC[] = Array.isArray(w.rows) ? w.rows : [];
  if (w.gate !== null) {
    want(gate !== null, "gate", "the answer refused a fixture the checker can answer");
    want(w.verdict === "not_proven" && w.verified === null && w.stop === "refused" && (w.cells ?? []).length === 0 && (w.pieces ?? []).length === 0, "gate", "a refused answer is not proven, verifies nothing and carries no cells");
    want(rows.length > 0 && rows.every((r) => r.status === "not_proven" && r.value === null), "gate", "a refused answer's rows are not proven with no number");
    return { ok: true, kind: w.kind, verdict: "not_proven", verified: null, stop: "refused", rows: rows.map((r) => ({ id: r.id, status: r.status })) };
  }
  want(gate === null, "gate", `the answer did not refuse, but ${gate}`);
  // ---- cells
  const travel = travelOf(f), n = f.cells ?? 12, np = f.pieces ?? 4;
  want(Number.isInteger(n) && n >= 1 && n <= 400 && Number.isInteger(np) && np >= 1 && np <= 64, "fixture", "cells and pieces");
  const cells = cellsOver(f, 0, travel, n), sc: any[] = Array.isArray(w.cells) ? w.cells : [];
  want(sc.length === cells.length, "cells", "the stored cells do not tile the travel");
  cells.forEach((c, i) => {
    const s = sc[i];
    want(same(s?.s, c.s), "cells", `cell ${i} does not start where the last stopped`);
    want(same(s.load, c.load) && same(s.unload ?? null, c.unload) && same(s.area ?? null, c.area), "cells", `cell ${i}: a stored declared enclosure is not the checker's own`);
  });
  // ---- pieces
  const N = netsOf(f);
  const P = cellsOf(req[0], req[1], np); if (from === "high") P.reverse();
  const sp: any[] = Array.isArray(w.pieces) ? w.pieces : [];
  want(sp.length === P.length, "pieces", "the pieces do not cut the requested range");
  const evs = new Map<string, Ev[]>();
  const put = (id: string, e: Ev) => (evs.get(id) ?? evs.set(id, []).get(id)!).push(e);
  P.forEach((p, i) => {
    want(same(sp[i]?.range, p), "pieces", `piece ${i} is not the checker's own cut`);
    const out: { id: string; status: string; witness: unknown }[] = [];
    for (const r of N.per) { const e = evalRow(cells, r.net, p, [p[0], p[1]], r.all); put(r.id, e); out.push({ id: r.id, status: e.status, witness: e.witness }); }
    if (f.kind === "pinch" || f.kind === "weir") { const c = closureOf(f, cells, evs.get("stroke-reached")!.at(-1)!); put("closure", c); out.push({ id: "closure", status: c.status, witness: c.witness }); }
    const st = Array.isArray(sp[i].rows) ? sp[i].rows : [];
    want(st.length === out.length && out.every((x, j) => st[j]?.id === x.id && st[j].status === x.status && JSON.stringify(st[j].witness ?? null) === JSON.stringify(x.witness)), "pieces", `piece ${i}: a stored row status or witness is not the checker's own`);
  });
  // ---- rows: the checker's own, then compared
  const mine: RowC[] = [];
  const force = (id: string, list: Ev[]): RowC => {
    const sh = list.find((e) => e.status === "short"), nq = list.find((e) => e.status === "not_proven");
    if (sh) return { id, status: "short", value: sh.value, limit: 0, relation: ">", unit: "N", witness: sh.witness };
    if (nq) return { id, status: "not_proven", value: nq.value, limit: 0, relation: ">", unit: "N", witness: null };
    const least = list.reduce<Iv | null>((a, e) => (e.value ? (a ? [Math.min(a[0], e.value[0]), Math.min(a[1], e.value[1])] : e.value) : a), null);
    return { id, status: "met", value: least, limit: 0, relation: ">", unit: "N", witness: null };
  };
  for (const [id, list] of evs) {
    if (id !== "closure") { mine.push(force(id, list)); continue; }
    const seal = partOf(f).record.sealGap.band, sh = list.find((e) => e.status === "short"), nq = list.find((e) => e.status === "not_proven");
    const base = { id, limit: seal[0], relation: "≤", unit: "mm" };
    mine.push(sh ? { ...base, status: "short", value: sh.value, witness: sh.witness } : nq ? { ...base, status: "not_proven", value: nq.value, witness: null } : { ...base, status: "met", value: list[0]!.value, witness: null });
  }
  for (const r of N.ret) {
    const rc = cellsOver(f, Math.min(Math.max(0, r.from), travel), travel, n), e = evalRow(rc, r.net, r.P, [], false);
    mine.push({ id: r.id, status: e.status, value: e.value, limit: 0, relation: ">", unit: "N", witness: e.status === "short" ? e.witness : null });
  }
  if (f.kind === "actuator") {
    const sig: any[] = Array.isArray(f.signal) ? f.signal : [];
    let row: RowC = { id: "stroke-for-signal", status: "met", value: null, limit: null, relation: "within", unit: "mm", witness: null };
    if (sig.length && cells.some((c) => !c.unload)) row = { ...row, status: "not_proven", limit: null };
    else if (sig.length) {
      const hold = cells.map((c) => holdP(f, c)), rank = (s: string) => (s === "short" ? 2 : s === "not_proven" ? 1 : 0);
      let best: { st: string; H: Iv | null; i: number } | null = null;
      sig.forEach((g, i) => {
        want(fin(g?.p) && fin(g?.s) && fin(g?.tol) && g.tol >= 0, "fixture", "a signal point is p, s and tol");
        let H: Iv | null = null;
        const putH = (a: number, b: number) => { H = H ? hullI(H, [a, b]) : [a, b]; };
        cells.forEach((c, j) => { if (hold[j]![0] <= g.p && g.p <= hold[j]![1]) putH(c.s[0], c.s[1]); });
        if (g.p <= hold[0]![1]) putH(0, 0);
        if (g.p >= hold[hold.length - 1]![0]) putH(f.stroke, f.stroke);
        const h = H as Iv | null, lo = g.s - g.tol, hi = g.s + g.tol;
        const st = !h ? "not_proven" : h[0] >= lo && h[1] <= hi ? "met" : h[1] < lo || h[0] > hi ? "short" : "not_proven";
        if (!best || rank(st) > rank(best.st)) best = { st, H: h, i };
      });
      const b = best! as { st: string; H: Iv | null; i: number };
      row = { id: "stroke-for-signal", status: b.st, value: b.H, limit: sig[b.i].tol, relation: "within", unit: "mm", witness: b.st === "short" ? { pressure: sig[b.i].p, cell: -1, signal: b.i } : null };
    }
    mine.splice(1, 0, row);
  }
  const part = partOf(f), rec = part.record;
  for (const [id, ok] of [["declared-domain", true], ["declared-temperature", true], ["declared-pressure", true], ["declared-fluid", Array.isArray(rec.fluids.value) && rec.fluids.value.includes(part.fluid)]] as const)
    mine.push({ id, status: ok ? "met" : "not_proven", value: null, limit: null, relation: null, unit: null, witness: null });
  want(rows.length === mine.length, "rows", `the answer has ${rows.length} rows, the checker ${mine.length}`);
  mine.forEach((m, i) => {
    const r = rows[i]!;
    want(r?.id === m.id, "rows", `row ${i} is ${r?.id}, the checker's ${m.id}`);
    want(r.status === m.status, "rows", `${m.id} is ${r.status}, the checker's ${m.status}`);
    want(same(r.value, m.value), "rows", `${m.id}: the stored value is not the checker's own (a not-proven row past a stopped proof has no number)`);
    want(r.limit === m.limit && r.relation === m.relation && r.unit === m.unit, "rows", `${m.id}: the limit, relation or unit is not the checker's own`);
    want(JSON.stringify(r.witness ?? null) === JSON.stringify(m.witness), "rows", `${m.id}: the stored witness is not the checker's own`);
  });
  // ---- the answer
  let k = 0;
  while (k < P.length && evsAt(evs, k).every((s) => s === "met")) k++;
  const verified: Iv | null = k === 0 ? null : from === "low" ? [req[0], P[k - 1]![1]] : [P[k - 1]![0], req[1]];
  want(same(w.verified ?? null, verified), "rows", "the stored verified range is not the checker's own prefix");
  const verdict = mine.every((r) => r.status === "met") ? "clear" : mine.some((r) => r.status === "short") ? "blocked" : "not_proven";
  want(w.verdict === verdict, "rows", `the verdict ${w.verdict} is not the checker's ${verdict}`);
  const stop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : mine.some((r) => r.status === "not_proven" && r.value !== null) ? "resolution" : "unmeasured";
  want(w.stop === stop, "rows", `the stop reason ${w.stop} is not the checker's ${stop}`);
  return { ok: true, kind: w.kind, verdict, verified, stop, rows: mine.map((r) => ({ id: r.id, status: r.status })) };
}
/** Piece k's statuses, in row order. */
function evsAt(evs: Map<string, Ev[]>, k: number): string[] { return [...evs.values()].map((l) => l[k]!.status); }
