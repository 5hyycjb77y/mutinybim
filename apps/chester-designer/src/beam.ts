// The beam that would replace a bearing wall: sized with the structural pack's own simpleBeam (statics and elastic
// deflection), against a short list of common residential beams. Design-level only: it shows what an engineer would
// likely start from, never an approved size. Pure, so it tests without the kernel.
import { simpleBeam } from "@permitzip/bim-pack-structural";
import { qty, to } from "@permitzip/bim-units";

export interface Loads { snowPsf: number; deadPsf: number }
/** Dead: roof 15 psf (shingles, sheathing, rafters) + ceiling 10 psf (drywall, joists, insulation). Snow: a cold-climate
 * residential roof snow load. Both are shown and she (or Mike) can change them. */
export const DEFAULT_LOADS: Loads = { snowPsf: 40, deadPsf: 25 };

export interface Section {
  key: string; name: string; short: string;
  plies: number; b: number; d: number; // inches, per ply
  fb: number; e: number; fv: number;    // psi
  /** Ballpark material + install for the beam alone, $ per foot (Dec 2026 rough rates written into the app, not a quote). */
  perFt: number;
}
// Sawn lumber: No. 2 spruce-pine-fir, with the size factor folded into Fb. LVL: a common 2.0E grade.
const SPF = (n: number, d: number, cf: number, perFt: number, label: string): Section => ({ key: `spf-${n}x${label}`, name: `${n === 2 ? "two" : "three"} 2×${label}s nailed together`, short: `${n} × 2×${label}`, plies: n, b: 1.5, d, fb: 875 * cf, e: 1.4e6, fv: 135, perFt });
const LVL = (n: number, d: number, frac: string, perFt: number): Section => ({ key: `lvl-${n}-${d}`, name: `${n === 2 ? "two" : "three"} 1¾ × ${frac} in LVLs (${n === 2 ? "3½" : "5¼"} in wide)`, short: `${n === 2 ? "3½" : "5¼"} × ${frac} LVL`, plies: n, b: 1.75, d, fb: 2600 * Math.min(1, (12 / d) ** 0.136), e: 2.0e6, fv: 285, perFt });
/** Cheapest first. */
export const SECTIONS: Section[] = [
  SPF(2, 7.25, 1.2, 38, "8"), SPF(2, 9.25, 1.1, 42, "10"), SPF(3, 9.25, 1.1, 48, "10"), SPF(2, 11.25, 1.0, 50, "12"), SPF(3, 11.25, 1.0, 58, "12"),
  LVL(2, 9.25, "9¼", 70), LVL(2, 11.875, "11⅞", 80), LVL(3, 11.875, "11⅞", 105), LVL(2, 14, "14", 95), LVL(3, 14, "14", 125), LVL(3, 16, "16", 145),
].sort((a, b) => a.perFt - b.perFt);
/** Snow is a two-month load: wood is allowed 15% more stress for it. */
const SNOW_DURATION = 1.15;

export interface Try {
  section: Section;
  moment: number; shear: number; deflection: number; snowDeflection: number; // ratios to the limit; ≤ 1 passes
  deflectionIn: number;
  ok: boolean;
}
export interface BeamResult {
  spanFt: number; tributaryFt: number; loads: Loads;
  /** The load along the beam, lb per ft. */
  plf: number;
  momentLbFt: number;
  /** What each end puts down onto its post, lb. */
  endLb: number;
  pick?: Try;
  tried: Try[];
  /** Ballpark price for the picked beam, its posts and install, $. */
  ballpark?: number;
}

const M_FT = 1 / 0.3048;

/** Size a flush beam over an opening. Metres in (the house's units), feet and pounds out (what a framer reads). */
export function sizeBeam(spanM: number, tributaryM: number, loads: Loads = DEFAULT_LOADS): BeamResult {
  const spanFt = spanM * M_FT, tributaryFt = tributaryM * M_FT, psf = loads.snowPsf + loads.deadPsf, plf = psf * tributaryFt;
  const tried: Try[] = [];
  let first: ReturnType<typeof simpleBeam> | undefined;
  for (const s of SECTIONS) {
    const S = (s.plies * s.b * s.d ** 2) / 6, I = (s.plies * s.b * s.d ** 3) / 12, A = s.plies * s.b * s.d;
    const allowKipFt = (s.fb * SNOW_DURATION * S) / 12 / 1000;
    const r = simpleBeam({
      span: qty("length", spanFt, "ft"), uniform: qty("line_load", plf, "plf"),
      allowableMoment: qty("moment", allowKipFt, "kip.ft"),
      elasticModulus: qty("stress", s.e / 1000, "ksi"), momentOfInertia: qty("second_moment_of_area", I, "in4"),
    });
    first ??= r;
    const V = Math.max(to(r.startReaction, "lbf"), to(r.endReaction, "lbf"));
    const defl = Math.abs(to(r.maxDeflection!, "in")), spanIn = spanFt * 12;
    const t: Try = {
      section: s,
      moment: r.utilisation ?? 0,
      shear: (1.5 * V) / A / (s.fv * SNOW_DURATION),
      deflection: defl / (spanIn / 240),
      snowDeflection: (defl * (psf ? loads.snowPsf / psf : 0)) / (spanIn / 360),
      deflectionIn: defl,
      ok: false,
    };
    t.ok = t.moment <= 1 && t.shear <= 1 && t.deflection <= 1 && t.snowDeflection <= 1;
    tried.push(t);
  }
  const pick = tried.find(t => t.ok);
  const endLb = first ? to(first.startReaction, "lbf") : 0, momentLbFt = first ? Math.abs(to(first.maxMoment, "lbf.ft")) : 0;
  return { spanFt, tributaryFt, loads, plf, momentLbFt, endLb, pick, tried, ...(pick ? { ballpark: ballpark(pick.section, spanFt) } : {}) };
}

/** Beam by the foot, a post and hardware at each end, and a fixed part for shoring and patching. Rough. */
export function ballpark(s: Section, spanFt: number): number {
  return Math.round((s.perFt * (spanFt + 1) + 2 * 180 + 1200) / 50) * 50;
}
