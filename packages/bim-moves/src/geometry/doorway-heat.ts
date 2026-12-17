// SPDX-License-Identifier: Apache-2.0
/**
 * Door to heat: what one opening of a certified four-fold door costs in heat.
 *
 * This is empirical physics, never a proof. The fold proof (fold.ts) bounds where the
 * leaves are at every driver angle; a driver-angle-over-time profile turns that into a
 * clear doorway area over time, A(t) ∈ [A_lo, A_hi]. Gosney and Olama's (1975) two-way
 * buoyancy exchange (ASHRAE Refrigeration ch. 24, as quoted in Neon's graph report §6),
 *
 *   ṁ = 0.221 · A · ρc · √(g H (1 − ρw/ρc)) · (2 / (1 + (ρc/ρw)^(1/3)))^(3/2),
 *
 * is integrated in sub-second steps. The low end couples it to a well-mixed, air-only bay
 * that cools as cold air comes in (Foster et al. 2003); the high end holds the indoor
 * temperature (slab, walls, apparatus and heaters rewarm the air at once). The truth lies
 * between, so the result is an interval [E_lo, E_hi] with the verdict EmpiricalBounded,
 * its validity domain and its defeaters. It is withheld as Unverified when the wind
 * Froude number can pass 1, when the bay volume or wind is unknown, or when the fold
 * proof does not cover every angle the schedule uses.
 */
import type { FoldLeaves, FoldProof, FoldSegment } from "./fold";

export type Range = readonly [number, number];

/** Driver angle over time, piecewise linear between knots (seconds, degrees). */
export interface DriverKnot { tS: number; deg: number }

/** Open, hold while the apparatus leaves, close: e.g. 7 s, 15 s, 7 s to 88°. */
export function dispatchProfile(openS: number, holdS: number, closeS: number, strokeDeg: number): DriverKnot[] {
  return [{ tS: 0, deg: 0 }, { tS: openS, deg: strokeDeg }, { tS: openS + holdS, deg: strokeDeg }, { tS: openS + holdS + closeS, deg: 0 }];
}

export interface DoorwayInput {
  fold: { leaves: FoldLeaves; proof: FoldProof };
  /** Clear doorway width between jambs with the door open (m); both sides fold alike. */
  widthM: number;
  heightM: number;
  profile: DriverKnot[];
  indoorC: Range;
  outdoorC: Range;
  pressurePa: Range;
  /** Bay air volume (m³). Unknown → withheld. */
  bayVolumeM3?: Range;
  /** Wind speed at the door (m/s). Unknown → withheld. */
  windMs?: Range;
  /** ASHRAE doorway flow factor D_f (0.8 for brief openings at |ΔT| > 11 K, 1.0 steady). */
  flowFactor: Range;
  /** Integration step (s). */
  dtS?: number;
}

export interface HeatStep { tS: number; durS: number; areaM2: Range; massKg: Range }

export type DoorwayHeat =
  | {
      verdict: "EmpiricalBounded";
      energyJ: Range;
      massKg: Range;
      /** Bay air temperature at the end of the cycle in the air-only (low) case. */
      indoorEndC: number;
      froudeMax: number;
      dtS: number;
      steps: HeatStep[];
      validityDomain: typeof VALIDITY;
      defeaters: string[];
    }
  | { verdict: "Unverified"; reason: "wind-froude-over-1" | "bay-volume-unknown" | "wind-unknown" | "fold-not-certified" | "no-buoyancy" | "bad-input"; detail: string };

const G = 9.81, R_AIR = 287.05, CP = 1006, K0 = 273.15;
/** Field-checked range of Gosney-Olama in Foster et al.'s cold-store audits, as reported by Neon (not verified here). */
const VALIDITY = { froudeMax: 1, outdoorMinC: -21.8, bayVolumeM3: [740, 12000] as Range, source: "Foster et al. 2002–2004 via Neon graph report §6 (reported)" };
const DEFEATERS = [
  "Empirical: Gosney-Olama is field-checked on cold-store doors, not on four-fold fire-hall doors; no calibration study for this door type was found (Neon, reported).",
  "Open area is the projected clear width between the folded leaves times the door height; flow through the pockets beside the angled leaves is not modelled.",
  "Wind below Froude 1 still adds exchange; it is not added here.",
  "Low end: well-mixed, air-only bay (no rewarming from slab, walls, apparatus or heaters). High end: indoor temperature held. Stratification lies outside both.",
  "No air curtain, stack effect or HVAC pressurisation.",
];

export const airDensity = (pPa: number, tC: number) => pPa / (R_AIR * (tC + K0));

/** Gosney-Olama mass exchange (kg/s) each way through area A (m²) of height H (m). */
export function gosneyOlamaKgPerS(areaM2: number, heightM: number, rhoCold: number, rhoWarm: number): number {
  if (!(rhoCold > rhoWarm) || areaM2 <= 0) return 0;
  const fm = (2 / (1 + Math.cbrt(rhoCold / rhoWarm))) ** 1.5;
  return 0.221 * areaM2 * rhoCold * Math.sqrt(G * heightM * (1 - rhoWarm / rhoCold)) * fm;
}

const RAD = Math.PI / 180;
/** How far one side's leaves reach into the opening over a segment: [lowest, highest]. */
function intrusion(k: FoldLeaves, seg: FoldSegment): Range {
  return [Math.max(k.a * Math.cos(seg.toDeg * RAD), seg.far[0]), Math.max(k.a * Math.cos(seg.fromDeg * RAD), seg.far[1])];
}

/** Angle range the profile sweeps over [t0, t1]. */
function angleRange(p: DriverKnot[], t0: number, t1: number): Range {
  const at = (t: number) => {
    if (t <= p[0]!.tS) return p[0]!.deg;
    for (let i = 1; i < p.length; i++) if (t <= p[i]!.tS) {
      const a = p[i - 1]!, b = p[i]!, f = b.tS > a.tS ? (t - a.tS) / (b.tS - a.tS) : 1;
      return a.deg + f * (b.deg - a.deg);
    }
    return p.at(-1)!.deg;
  };
  const vals = [at(t0), at(t1), ...p.filter((q) => q.tS > t0 && q.tS < t1).map((q) => q.deg)];
  return [Math.min(...vals), Math.max(...vals)];
}

function areaOver(input: DoorwayInput, segs: FoldSegment[], deg: Range): Range {
  const { leaves: k } = input.fold, W = input.widthM, H = input.heightM;
  let lo = Infinity, hi = -Infinity;
  for (const s of segs) {
    if (s.toDeg < deg[0] || s.fromDeg > deg[1]) continue;
    const [iLo, iHi] = intrusion(k, s);
    lo = Math.min(lo, H * Math.max(0, W - 2 * iHi));
    hi = Math.max(hi, H * Math.max(0, W - 2 * iLo));
  }
  return [lo, hi];
}

export function doorwayHeat(input: DoorwayInput): DoorwayHeat {
  const dt = input.dtS ?? 0.05, p = input.profile;
  const bad = (detail: string): DoorwayHeat => ({ verdict: "Unverified", reason: "bad-input", detail });
  if (p.length < 2 || p.some((q, i) => i > 0 && q.tS < p[i - 1]!.tS)) return bad("profile knots must be in time order");
  for (const [n, r] of Object.entries({ indoorC: input.indoorC, outdoorC: input.outdoorC, pressurePa: input.pressurePa, flowFactor: input.flowFactor }))
    if (!(r[0] <= r[1])) return bad(`${n} is not a range`);

  const maxDeg = Math.max(...p.map((q) => q.deg)), minDeg = Math.min(...p.map((q) => q.deg));
  const { proof } = input.fold;
  const certifiedTo = proof.state === "certified" ? proof.segments.at(-1)?.toDeg ?? 0 : proof.certifiedToDeg;
  if (minDeg < 0 || maxDeg > certifiedTo) {
    return { verdict: "Unverified", reason: "fold-not-certified", detail: `schedule uses ${minDeg}–${maxDeg}°, fold proof covers 0–${certifiedTo}°` };
  }
  if (!input.bayVolumeM3) return { verdict: "Unverified", reason: "bay-volume-unknown", detail: "bay air volume is required for the cooling bound" };
  if (!input.windMs) return { verdict: "Unverified", reason: "wind-unknown", detail: "wind speed is required for the Froude gate" };
  if (!(input.indoorC[0] > input.outdoorC[1])) {
    return { verdict: "Unverified", reason: "no-buoyancy", detail: "indoor must be warmer than outdoor over the whole range" };
  }

  // Froude gate at the weakest buoyancy and the strongest wind.
  const pLo = input.pressurePa[0], pHi = input.pressurePa[1];
  const rcW = airDensity(pLo, input.outdoorC[1]), rwW = airDensity(pLo, input.indoorC[0]);
  const gPrime = G * (rcW - rwW) / ((rcW + rwW) / 2);
  const froudeMax = input.windMs[1] / Math.sqrt(gPrime * input.heightM);
  if (froudeMax > VALIDITY.froudeMax) {
    return { verdict: "Unverified", reason: "wind-froude-over-1", detail: `Fr up to ${froudeMax.toFixed(3)}: wind-dominated exchange, outside Gosney-Olama` };
  }

  const steps: HeatStep[] = [];
  const end = p.at(-1)!.tS, segs = proof.segments;
  const V = input.bayVolumeM3[0], tOutLo = input.outdoorC[1], tOutHi = input.outdoorC[0];
  const rcLo = airDensity(pLo, tOutLo), rcHi = airDensity(pHi, tOutHi), rwHi = airDensity(pHi, input.indoorC[1]);
  let tIn = input.indoorC[0], eLo = 0, eHi = 0, mLo = 0, mHi = 0;
  for (let i = 0; i * dt < end; i++) {
    const t = i * dt, h = Math.min(dt, end - t), area = areaOver(input, segs, angleRange(p, t, t + h));
    // Low: smallest area, smallest ΔT, lowest pressure, smallest factor, air-only bay cooling.
    const rw = airDensity(pLo, tIn);
    const mdotLo = input.flowFactor[0] * gosneyOlamaKgPerS(area[0], input.heightM, rcLo, rw);
    const decay = 1 - Math.exp(-mdotLo * h / (rw * V));
    const sLo = rw * V * CP * (tIn - tOutLo) * decay;
    tIn -= (tIn - tOutLo) * decay;
    // High: largest area, largest ΔT, highest pressure, largest factor, indoor temperature held.
    const mdotHi = input.flowFactor[1] * gosneyOlamaKgPerS(area[1], input.heightM, rcHi, rwHi);
    const sHi = mdotHi * CP * (input.indoorC[1] - tOutHi) * h;
    eLo += sLo; eHi += sHi; mLo += mdotLo * h; mHi += mdotHi * h;
    steps.push({ tS: t, durS: h, areaM2: area, massKg: [mdotLo * h, mdotHi * h] });
  }

  const defeaters = [...DEFEATERS];
  if (input.outdoorC[0] < VALIDITY.outdoorMinC) defeaters.push(`Outdoor down to ${input.outdoorC[0]} °C is colder than the field-checked ${VALIDITY.outdoorMinC} °C.`);
  const [vMin, vMax] = VALIDITY.bayVolumeM3;
  if (input.bayVolumeM3[0] < vMin || input.bayVolumeM3[1] > vMax) defeaters.push(`Bay volume ${input.bayVolumeM3.join("–")} m³ lies outside the field-checked ${vMin}–${vMax} m³.`);
  return { verdict: "EmpiricalBounded", energyJ: [eLo, eHi], massKg: [mLo, mHi], indoorEndC: tIn, froudeMax, dtS: dt, steps, validityDomain: VALIDITY, defeaters };
}

export interface MinuteRow { minute: number; massKg: Range; flowM3PerS: Range }

/**
 * One-minute series for an EnergyPlus Schedule:File, conserving the integrated mass:
 * each minute carries the mass exchanged inside it, as an average volume flow at the
 * reference density. `startS` places the cycle inside the first minute.
 */
export function energyPlusMinuteSeries(result: Extract<DoorwayHeat, { verdict: "EmpiricalBounded" }>, refDensity: number, startS = 0, minutes?: number): MinuteRow[] {
  const last = result.steps.at(-1);
  const n = minutes ?? Math.ceil((startS + (last ? last.tS + last.durS : 0)) / 60);
  const rows: MinuteRow[] = Array.from({ length: n }, (_, minute) => ({ minute, massKg: [0, 0], flowM3PerS: [0, 0] }));
  for (const s of result.steps) {
    // A step may straddle a minute boundary: split its mass in proportion to time.
    const a = startS + s.tS, b = a + s.durS;
    for (let m = Math.floor(a / 60); m * 60 < b && m < n; m++) {
      const f = (Math.min(b, (m + 1) * 60) - Math.max(a, m * 60)) / s.durS;
      const r = rows[m]!;
      r.massKg = [r.massKg[0] + f * s.massKg[0], r.massKg[1] + f * s.massKg[1]];
    }
  }
  for (const r of rows) r.flowM3PerS = [r.massKg[0] / 60 / refDensity, r.massKg[1] / 60 / refDensity];
  return rows;
}
