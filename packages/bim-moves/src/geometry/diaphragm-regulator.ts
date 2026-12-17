// SPDX-License-Identifier: Apache-2.0
/**
 * M207, the spring-diaphragm pressure-reducing regulator: outlet pressure on the diaphragm's effective area balances an
 * ideal range spring; the diaphragm's stroke closes the valve. Proved: the outlet stays in a declared band over a
 * declared inlet range and flow range, for a metal diaphragm (diaphragm.ts: physics) or a rubber one (declared-curve.ts:
 * covered on declared data, never physics).
 *
 * The valve's flow law is declared, with its basis: Q = k_v · lift · √(p_in − p_out), lift = seat − s (a sharp-edged
 * orifice whose area grows linearly with lift, incompressible, turbulent; k_v a cited band). Stroke s runs from the open
 * stop (0, widest) to the seat. Per stroke cell the diaphragm gives the balancing outlet pressure p(s) as an enclosure;
 * an equilibrium at (p_in, Q) lies in a cell where the flow law meets the demand. Existence: the open stop passes more
 * than the demand and the seat passes none, and p(s) is one continuous branch (the cells link), so the intermediate
 * value theorem puts an equilibrium in the travel. A failure is witnessed at a corner of the inlet × flow box: every
 * equilibrium's outlet outside the band, or no equilibrium at all and the wide-open valve passing less than the demand
 * (the outlet then follows the open-stop orifice: p_out = p_in − (Q/(k_v·L_max))²). Inlet pieces run from the top down,
 * so the verified range is a prefix from the top of the requested range.
 *
 * Stop reasons: "complete", "short" (a witnessed failure), "model-out-of-range" (a gate, or the plate past its
 * reversible limit), "resolution" (an equilibrium may lie across the band edge at this resolution).
 */
import { classifyPiece, inletPieces, metalLink, rubberCell, type PieceVerdict, type RegCell, type RegDecl } from "./diaphragm-witness";
import { DIAPHRAGM_SCHEMA, metalCell, plateDecl, plateGate, type MetalCell, type MetalDiaphragm } from "./diaphragm";
import { COVERED_ON_DECLARED_DATA, DECLARED_DEFEATERS, curveEnclosure, declaredRows, recordProblem, type DeclaredCurveRecord, type DeclaredDefeater, type DeclaredRow } from "./declared-curve";
import { materialRows, reduceHistory, type LifeClaim, type StressCycle } from "./elastic-rows";
import type { Band, Cited, ElasticRow, SafetyFactors } from "./elastic-types";

export interface RubberDiaphragm {
  readonly kind: "rubber";
  readonly record: DeclaredCurveRecord;
  /** Operating temperature band, °C, and the fluid the diaphragm sees. */
  readonly temperature: Band;
  readonly fluid: string;
}
export interface RegulatorFixture {
  readonly name: string;
  readonly diaphragm: MetalDiaphragm | RubberDiaphragm;
  /** The ideal range spring: force = preload + rate·s, closing the valve's opposite way (it holds the valve open). */
  readonly spring: { readonly preload: Band; readonly rate: Band; readonly source: string };
  readonly valve: { readonly openStop: number; readonly seatStroke: number; readonly kv: Cited; readonly law: { readonly statement: string; readonly source: string } };
  /** MPa gauge. */
  readonly outletBand: Band;
  readonly inlet: Band;
  /** L/min. */
  readonly flow: Band;
  readonly pieces?: number;
  /** Stroke cells over the travel. */
  readonly cells?: number;
  readonly factors?: SafetyFactors;
  readonly life?: LifeClaim;
}
export type RegulatorStop = "complete" | "short" | "model-out-of-range" | "resolution";
export type RegulatorRow = { readonly id: "outlet-in-band" | "stroke-in-domain"; readonly status: "met" | "short" | "not_proven"; readonly why: string } | ElasticRow | DeclaredRow;
export interface RegulatorWitness {
  readonly schema: typeof DIAPHRAGM_SCHEMA;
  readonly kind: "regulator";
  readonly fixture: RegulatorFixture;
  readonly gate: string | null;
  readonly cells: readonly unknown[];
  readonly linked: boolean;
  readonly pieces: readonly PieceVerdict[];
  readonly rows: readonly RegulatorRow[];
  readonly verified: [number, number] | null;
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly label: "physics" | typeof COVERED_ON_DECLARED_DATA;
  readonly defeaters: readonly DeclaredDefeater[];
}
export interface RegulatorAnswer {
  readonly witness: RegulatorWitness;
  readonly requested: Band;
  readonly verified: [number, number] | null;
  readonly verdict: RegulatorWitness["verdict"];
  readonly stop: RegulatorStop;
  readonly why: string;
  /** Effective area per stroke cell, mm², as enclosures. */
  readonly area: readonly { readonly s: Band; readonly A: Band; readonly p: Band }[];
  readonly ms: number;
}

const stat = (id: "outlet-in-band" | "stroke-in-domain", status: "met" | "short" | "not_proven", why: string) => ({ id, status, why });
const cellsOf = (open: number, seat: number, n: number): Band[] => Array.from({ length: n }, (_, i) => [i === 0 ? open : open + ((seat - open) * i) / n, i === n - 1 ? seat : open + ((seat - open) * (i + 1)) / n] as [number, number]);

/** Prove the regulator. Pure: the same fixture gives the same witness. */
export function proveRegulator(fx: RegulatorFixture): RegulatorAnswer {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const done = (w: Omit<RegulatorWitness, "schema" | "kind" | "fixture">, stop: RegulatorStop, why: string, area: RegulatorAnswer["area"] = []): RegulatorAnswer => {
    const witness: RegulatorWitness = { schema: DIAPHRAGM_SCHEMA, kind: "regulator", fixture: fx, ...w };
    return { witness, requested: [fx.inlet[0], fx.inlet[1]], verified: w.verified, verdict: w.verdict, stop, why, area, ms: (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0 };
  };
  const { openStop: open, seatStroke: seat } = fx.valve, n = fx.cells ?? 10;
  const d = fx.diaphragm, rubber = d.kind === "rubber";
  const label = rubber ? COVERED_ON_DECLARED_DATA : "physics";
  const defeaters = rubber ? DECLARED_DEFEATERS : [];
  const gated = (gate: string, why: string) => done({ gate, cells: [], linked: false, pieces: [], rows: [stat("outlet-in-band", "not_proven", why), stat("stroke-in-domain", "not_proven", why)], verified: null, verdict: "not_proven", label, defeaters }, "model-out-of-range", why);
  const strokes = cellsOf(open, seat, n);
  const regCells: RegCell[] = [], cells: unknown[] = [], area: { s: Band; A: Band; p: Band }[] = [];
  const extra: RegulatorRow[] = [];
  let linked = true;
  if (d.kind === "metal") {
    const g = plateGate(d);
    if (g) return gated(g.gate, g.why);
    let guess = { balance: [0, 0, 0], bare: [0, 0, 0] };
    let got: MetalCell[] | null = null;
    // One shooting mesh for every cell, so neighbouring cells' boxes can be linked; finer if any cell fails.
    for (const shoots of [[[4, 6]], [[8, 4]]] as const) {
      const out: MetalCell[] = [];
      for (const s of strokes) {
        const c = metalCell(d, fx.spring.preload, fx.spring.rate, s, guess, shoots);
        if (!c) break;
        guess = c.m3;
        out.push(c);
      }
      if (out.length === strokes.length) { got = out; break; }
      guess = { balance: [0, 0, 0], bare: [0, 0, 0] };
    }
    if (!got) return gated("solver-limit", "a stroke cell could not be verified at this resolution (the plate may be past the moderate-rotation range): no number is given");
    const slopeMax = d.validity.slopeMax!.value;
    const steep = got.find((c) => c.claims.slope[1] > slopeMax);
    if (steep) return gated("slope-past-limit", `the slope reaches ${steep.claims.slope[1].toFixed(3)} at ${steep.s[0]}–${steep.s[1]} mm, past the declared limit ${slopeMax}`);
    for (let i = 0; i < got.length; i++) {
      const c = got[i]!;
      cells.push({ s: c.s, balance: c.balance, bare: c.bare, claims: c.claims });
      regCells.push({ s: c.s, pOut: c.claims.pOut });
      area.push({ s: c.s, A: [c.claims.Aeff[0], c.claims.Aeff[1]], p: [c.claims.pOut[0], c.claims.pOut[1]] });
      if (linked && i + 1 < got.length) linked = metalLink(plateDecl(d), fx.spring.preload, fx.spring.rate, c, got[i + 1]!);
    }
    // Material rows: per point and face, the signed von Mises over the operating cells, from the flat rest state.
    const peak = got.reduce<[number, number]>((p, c) => [Math.max(p[0], Math.max(...c.claims.stress.map((x) => x.vm[0]))), Math.max(p[1], c.claims.envelopeVm)], [0, 0]);
    const cycles: StressCycle[] = [];
    for (let j = 0; j < got[0]!.claims.stress.length; j++) {
      let lo = Infinity, hi = -Infinity;
      for (const c of got) { const x = c.claims.stress[j]!.signed; lo = Math.min(lo, x[0]); hi = Math.max(hi, x[1]); }
      const r = reduceHistory({ point: got[0]!.claims.stress[j]!.point, convention: "signed von Mises (sign of σr + σθ), MPa", samples: [[0, 0], [lo, hi], [0, 0]], cyclesPerUnit: 1 });
      if (r.ok) cycles.push(r.cycle);
    }
    extra.push(...materialRows({ material: d.material, factors: fx.factors, peak, cycles, life: fx.life }));
  } else {
    const rp = recordProblem(d.record);
    if (rp) return gated("record-unusable", rp);
    const r = d.record;
    if (!(open >= r.domain.band[0] && seat <= r.domain.band[1])) return gated("extrapolation-refused", `the travel ${open}–${seat} mm leaves the measured domain ${r.domain.band[0]}–${r.domain.band[1]} mm: the declared curve is not extrapolated`);
    if (!(d.temperature[0] >= r.temperature.band[0] && d.temperature[1] <= r.temperature.band[1])) return gated("extrapolation-refused", `the operating temperature leaves the record's ${r.temperature.band[0]}–${r.temperature.band[1]} °C`);
    for (const s of strokes) {
      if (!curveEnclosure(r, "force", s) || !curveEnclosure(r, "effective-area", s)) return gated("extrapolation-refused", `a declared curve does not cover ${s[0]}–${s[1]} mm: not extrapolated`);
      const c = rubberCell(r, fx.spring.preload, fx.spring.rate, s);
      if (typeof c === "string") return gated("record-unusable", c);
      cells.push({ s, claims: c });
      regCells.push({ s, pOut: c.pOut });
      area.push({ s, A: [c.Aeff[0], c.Aeff[1]], p: [c.pOut[0], c.pOut[1]] });
    }
    extra.push(...declaredRows(r, { travel: [open, seat], temperature: d.temperature, fluid: d.fluid, returnHome: { restForce: fx.spring.preload, cells: strokes } }));
  }
  // Classification is the checker's own function, so both read the same cells the same way.
  const reg: RegDecl = { F0: fx.spring.preload, k: fx.spring.rate, kv: fx.valve.kv.band, seat, open, band: fx.outletBand };
  const pieces = inletPieces(fx.inlet, fx.pieces ?? 4).map((pin) => classifyPiece(reg, regCells, pin, fx.flow, linked));
  const validity = extra.find((r) => r.id === "model-validity");
  const validityMet = !validity || validity.status === "met";
  const status = !validityMet ? "not_proven" : pieces.some((p) => p.status === "short") ? "short" : pieces.every((p) => p.status === "met") ? "met" : "not_proven";
  let k = 0;
  if (validityMet) while (k < pieces.length && pieces[k]!.status === "met") k++;
  const verified: [number, number] | null = k === 0 ? null : [pieces[k - 1]!.inlet[0], fx.inlet[1]];
  const shortP = pieces.find((p) => p.status === "short");
  const outletWhy = !validityMet ? `model-validity is ${validity!.status}: the plate's elastic stresses are not vouched for, so the outlet is not proven` : shortP ? shortP.why : status === "met" ? pieces[0]!.why : pieces.find((p) => p.status !== "met")!.why;
  const rows: RegulatorRow[] = [stat("outlet-in-band", status, outletWhy), validityMet ? stat("stroke-in-domain", "met", `every equilibrium lies in the solved travel ${open}–${seat} mm, inside the model's domain`) : stat("stroke-in-domain", "not_proven", "the plate passes its reversible limit inside the travel: the stroke leaves the model's valid domain"), ...extra];
  const verdict = status === "met" && rows.every((r) => r.status === "met") ? "clear" : status === "short" ? "blocked" : "not_proven";
  const stop: RegulatorStop = status === "short" ? "short" : !validityMet ? "model-out-of-range" : status === "met" ? "complete" : "resolution";
  return done({ gate: null, cells, linked, pieces, rows, verified, verdict, label, defeaters }, stop, outletWhy, area);
}
