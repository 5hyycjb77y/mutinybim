// SPDX-License-Identifier: Apache-2.0
/**
 * Round 18's merge wiring: the flexspline rim study and the parallel-leaf stage hand their signed stress
 * histories to elastic-core's material rows (validity, margin, Langer, Goodman). Two rules from Astra's
 * pre-round review (ELASTIC-REVIEW-2026-12-14/astra) are enforced here, where the lanes meet:
 *
 *  - A flexspline history labelled "prescribed-shape study only" (contact-holds was not met, so the imposed
 *    ellipse is not the free shape) must not earn a fatigue verdict. Its fatigue row is not_proven, and the
 *    ratio the prescribed shape would give is kept in `why` as a study figure, never as the answer.
 *  - A leaf stage whose path stopped early has a history of only part of its load cycle, so its material rows
 *    are refused (not_proven), not graded on the part that was proven.
 *
 * The flexspline already applies K_f to its stress, so its material record must use "component" derating
 * (FLEXSPLINE_ASSUMES flex-tooth-root); a "marin" record would apply K_f twice and is refused here.
 */
import { materialRows, reduceHistory, type LifeClaim, type StressCycle } from "./elastic-rows";
import type { ElasticMaterial, ElasticRow, SafetyFactors } from "./elastic-types";
import { FLEXSPLINE_STUDY, PRESCRIBED_ONLY, flexsplineStress, type FlexsplineFixture } from "./flexspline";
import { leafRootStress, type LeafStageAnswer } from "./leaf-stage";
import type { I } from "./interval";

const ROW_IDS = ["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"] as const;
const refuseAll = (why: string): ElasticRow[] =>
  ROW_IDS.map((id) => ({ id, status: "not_proven" as const, value: [0, 0] as const, limit: 0, unit: id === "fatigue" ? "ratio" as const : "MPa" as const, why }));

function cyclesOf(histories: Parameters<typeof reduceHistory>[0][]): { ok: true; cycles: StressCycle[] } | { ok: false; why: string } {
  const cycles: StressCycle[] = [];
  for (const h of histories) {
    const r = reduceHistory(h);
    if (!r.ok) return { ok: false, why: r.why };
    cycles.push(r.cycle);
  }
  return { ok: true, cycles };
}

/** Material rows for the flexspline rim study's tooth-root history. */
export function flexsplineMaterialRows(f: FlexsplineFixture, factors: SafetyFactors | undefined, life: LifeClaim | undefined): ElasticRow[] {
  if (f.material.derating.kind !== "component") return refuseAll("the flexspline study applies K_f to its stress already; its material must use component derating, or K_f is counted twice");
  const s = flexsplineStress(f);
  if (s.kind === "none") return refuseAll(`no stress history: ${s.stop} (${s.why})`);
  const c = cyclesOf([s.history]);
  if (!c.ok) return refuseAll(c.why);
  const rows = materialRows({ material: f.material, factors, peak: s.peaks.vonMises, cycles: c.cycles, life });
  if (s.label !== PRESCRIBED_ONLY) return rows;
  return rows.map((r) => r.id !== "fatigue" ? { ...r, why: `${FLEXSPLINE_STUDY}: ${r.why}` } : {
    ...r, status: "not_proven" as const,
    why: `${PRESCRIBED_ONLY}: contact-holds is not met, so the imposed ellipse is not the free shape and cannot carry a full-turn fatigue verdict; the prescribed shape alone would give ${r.status} (${r.value[0]}–${r.value[1]} against ${r.limit}): ${r.why}`,
  });
}

/** Material rows for the parallel-leaf stage's two leaf roots. The stage carries E but no full material record, so
 *  the caller declares one; its E band must contain the stage's E band (one specimen throughout). */
export function leafStageMaterialRows(a: LeafStageAnswer, material: ElasticMaterial, factors: SafetyFactors | undefined, life: LifeClaim | undefined): ElasticRow[] {
  if (a.stop) return refuseAll(`the stage stopped early (${a.stop}): its stress history covers only part of the load cycle`);
  const E = a.witness.problem.leaf.E, mE = material.E.band;
  if (!(mE[0] <= E[0] && E[1] <= mE[1])) return refuseAll(`the material's E band [${mE[0]}, ${mE[1]}] does not contain the stage's [${E[0]}, ${E[1]}]: not the same specimen`);
  const s = leafRootStress(a.witness);
  const c = cyclesOf([...s.histories]);
  if (!c.ok) return refuseAll(c.why);
  const peak: I = [Math.max(s.peak[0][0], s.peak[1][0]), Math.max(s.peak[0][1], s.peak[1][1])];
  return materialRows({ material, factors, peak, cycles: c.cycles, life });
}
