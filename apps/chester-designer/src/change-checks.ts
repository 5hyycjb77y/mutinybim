// SPDX-License-Identifier: Apache-2.0
import { ceilingStructureProblem, outlineFault, partClearances, type ModelState } from "@permitzip/bim-kernel";
import { evaluateClashes } from "@permitzip/bim-script";
import { houseLoad, type CircuitMap } from "./circuits";

export const checkNames = ["House load", "Ceiling", "Clearances"] as const;
type CheckName = typeof checkNames[number];
interface Check {
  status: "Not checked" | "Review" | "Over" | "Within estimate" | "Flagged" | "No flags";
  detail: string;
  touched?: Set<string>;
}
export type Results = Record<CheckName, Check>;
const unknown = (detail: string): Check => ({ status: "Not checked", detail });
function guard(fn: () => Check): Check {
  try { return fn(); } catch { return unknown("Could not read the model inputs"); }
}

function demand(m: CircuitMap): Check {
  if (!Number.isFinite(m.house.livingM2) || m.house.livingM2 <= 0 ||
    m.devices.some(d => !d.off && [d.watts, d.mca].some(n => n != null && (!Number.isFinite(n) || n < 0)))) {
    return unknown("Check the floor area and equipment inputs");
  }
  if (!m.house.heatAllMapped && (!Number.isFinite(m.house.heatWPerM2) || m.house.heatWPerM2 < 0)) {
    return unknown("Check Heat in Circuits: enter zero or more W/m²");
  }
  const { watts, amps, serviceA, minimumA, note } = houseLoad(m);
  if (![watts, serviceA].every(n => Number.isFinite(n) && n > 0)) return unknown("Missing service or demand");
  const over = watts > serviceA * 240 || minimumA > serviceA;
  return {
    status: over ? "Over" : note.length ? "Review" : "Within estimate",
    detail: `${amps} A / ${serviceA} A${minimumA > serviceA ? " · minimum " + minimumA + " A" : ""}${note.length ? " · pump data missing" : ""}`,
  };
}

function ceiling(m: ModelState): Check {
  const all = Object.values(m.elements);
  const ceilings = all.filter(e => e.kind === "ceiling");
  if (!ceilings.length) return unknown("No ceilings in model");
  const touched = new Set<string>();
  let missing = 0;
  for (const c of ceilings) {
    const level = m.elements[c.levelId];
    const room = c.spaceId ? m.elements[c.spaceId] : undefined;
    if (level?.kind !== "level" || outlineFault(c.outline) || (c.spaceId && room?.kind !== "space")
      || ceilingStructureProblem(m, c)) {
      touched.add(c.id);
      if (c.spaceId) touched.add(c.spaceId);
      continue;
    }
    // The native probe can return null even when it had no upper bound.
    if (!(room?.kind === "space" && room.slabToSlabMm != null)
      && !all.some(e => e.kind === "level" && e.elevationMm > level.elevationMm)) missing++;
  }
  return {
    status: touched.size ? "Flagged" : missing ? "Review" : "No flags",
    detail: `${ceilings.filter(c => touched.has(c.id)).length} of ${ceilings.length} flagged${missing ? " · " + missing + " without confirmed height limit" : ""}`,
    touched,
  };
}

function clearances(m: ModelState): Check {
  const parts = Object.values(m.elements).filter(e => e.kind === "part");
  const zones = parts.reduce((sum, p) => sum + partClearances(m, p).length, 0);
  const hits = evaluateClashes(m, { types: ["hard", "clearance", "dedicated_space"] }).filter(f => f.severity !== "info");
  if (!hits.length && !zones) return unknown("No declared part clearances");
  return {
    status: hits.length ? "Flagged" : "No flags",
    detail: `${hits.length} findings · ${zones} part zones`,
    touched: new Set(hits.flatMap(f => f.elementIds)),
  };
}

/** Two evaluations for the entire comparison, never a lint run per line. */
export function changeChecks(model: ModelState, map: CircuitMap): Results {
  return {
    "House load": guard(() => demand(map)),
    Ceiling: guard(() => ceiling(model)),
    Clearances: guard(() => clearances(model)),
  };
}
