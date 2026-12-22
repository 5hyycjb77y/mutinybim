// SPDX-License-Identifier: Apache-2.0
import { elementLevel, elementTypeValue, hostLineOf, isLiveElement, openingSillMm, wallBaseAtMm, type ModelState } from "@permitzip/bim-kernel";
import { solveGraph } from "./geometry/joint-graph";
import { auditGraph, type Body3 } from "./geometry/joint-graph-witness";
import { sectionalGraphRequest, sectionalPhases } from "./geometry/sectional-motion";

export interface SectionalDuctCheck {
  readonly doorId: string;
  readonly ductId: string;
  readonly revision: number;
  readonly scope: string;
  readonly state: "blocked" | "not_proven";
  readonly reason: string;
  readonly phasesChecked: number;
  readonly phasesTotal: number;
  readonly unresolvedPhases: readonly number[];
  readonly contact: { phase: number; panel: string; travelBand: readonly [number, number] } | null;
}

/** Read-only, illustrative coordination check. A hit is local to one phase.
 * Separate seed boxes cannot establish continuity through the phase joins. */
export function checkSectionalDuct(model: ModelState, doorId: string, ductId: string): SectionalDuctCheck {
  const unresolvedPhases: number[] = [];
  const basis = {
    doorId, ductId, revision: Number(model.revision), phasesChecked: 0, phasesTotal: 0, unresolvedPhases,
    scope: "Panels against one bare duct only. Assumed 51 mm panels, 8 mm gaps, 25 mm roller offset, 75 mm track depth and a return as long as the door height. Hardware and phase joins excluded.",
  };
  const unknown = (reason: string): SectionalDuctCheck => ({ ...basis, state: "not_proven", reason, contact: null });
  const e = model.elements, door = e[doorId], duct = e[ductId];
  if (!isLiveElement(door) || door.kind !== "opening" || door.openingType !== "door" || door.classId !== "arch.sectional_door")
    return unknown("Select a sectional door. In Showcase use OH-1 on A-109.");
  if (!isLiveElement(duct) || duct.kind !== "run_segment" || duct.domain !== "duct" || duct.size.shape !== "rect" || duct.insulation)
    return unknown("Select a bare rectangular duct segment.");
  const wall = e[door.hostId];
  if (!isLiveElement(wall) || wall.kind !== "wall") return unknown("The opening needs a straight wall.");
  const line = hostLineOf(wall, e), level = elementLevel(e, wall);
  if (!line || !level || level.id !== duct.levelId) return unknown("Use a wall and duct on the same level.");
  const value = (key: string) => elementTypeValue(e, door, "architecture.sectional_" + key);
  const sections = value("section_count"), radius = value("track_radius_mm"), lift = value("high_lift_mm");
  if (value("lift_type") !== "high_lift" || typeof sections !== "number" || !Number.isInteger(sections)
    || sections < 1 || sections > 6 || typeof radius !== "number" || typeof lift !== "number"
    || ![radius, lift, door.width, door.height, line.widthMm].every(v => Number.isFinite(v) && v > 0)
    || door.height / sections <= 8) return unknown("Supply a high-lift track radius, lift and one to six sections.");
  const dx = line.end.x - line.start.x, dy = line.end.y - line.start.y, length = Math.hypot(dx, dy);
  const side = door.values?.["host.side"] === -1 ? -1 : 1;
  const { start: a, end: b, size } = duct;
  if (!(length > 0) || a.z !== b.z || (b.x - a.x) * dy !== (b.y - a.y) * dx)
    return unknown("Use a horizontal segment parallel to the door wall.");
  const x = (a.x + b.x) / 2 - line.start.x, y = (a.y + b.y) / 2 - line.start.y;
  const z = a.z - wallBaseAtMm(wall, door.offset) - openingSillMm(door, e);
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  if (![span, size.width, size.height].every(v => Number.isFinite(v) && v > 0)
    || ![x, y, z, length, door.offset].every(Number.isFinite)) return unknown("Check the duct dimensions and wall placement.");
  const obstacle: Body3 = { id: "duct", frame: -1, shape: { kind: "box",
    center: [((x * dx + y * dy) / length - door.offset) / 1000, side * (y * dx - x * dy) / length / 1000, z / 1000],
    half: [span / 2000, size.width / 2000, size.height / 2000] } };
  const spec = { openingWidthMm: door.width, openingHeightMm: door.height, sections, trackRadiusMm: radius,
    highLiftMm: lift, horizontalRunMm: door.height, trackLineYMm: line.widthMm / 2 + 37.5,
    panelThicknessMm: 51, rollerToPanelFaceMm: 25, panelGapMm: 8 };
  const phases = sectionalPhases(spec);
  basis.phasesTotal = phases.length;
  for (const [i, phase] of phases.entries()) {
    const request = sectionalGraphRequest(spec, phase, { fromSection: 1, obstacles: [obstacle], maxDepth: 18, maxLeaves: 400 });
    // Replay plain wire data in the receiving realm, against the original question.
    const result = auditGraph(JSON.parse(JSON.stringify(solveGraph(request))), request);
    basis.phasesChecked++;
    if (result.status !== "ok" || result.unpaired.length || request.graph.pairs.length !== sections)
      return unknown("Could not replay the complete panel and duct comparison.");
    const hit = result.hit === null ? undefined : result.cells[result.hit];
    if (result.open.length || (hit && hit.outcome !== "contact")) unresolvedPhases.push(i + 1);
    if (hit?.outcome === "contact" && hit.pair !== null) {
      const pair = request.graph.pairs[hit.pair];
      const panel = pair && request.graph.bodies[pair[0]]?.id;
      const band = hit.drivers[0];
      if (!panel || !band) return unknown("The contact has no matching panel or travel band.");
      const [lo, hi] = phase.sTop, [start, end] = phase.travel;
      const travel = (s: number) => start + (s - lo) * (end - start) / (hi - lo);
      return { ...basis, state: "blocked", reason: "Witnessed panel contact within this travel band. Earlier travel may be unresolved.",
        contact: { phase: i + 1, panel, travelBand: [travel(band[0]), travel(band[1])] } };
    }
  }
  return unknown(unresolvedPhases.length ? "Some phase checks remain unresolved."
    : "No contact in the individual phases. Continuous travel across their joins remains unproved.");
}
