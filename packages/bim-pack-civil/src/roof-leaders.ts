// SPDX-License-Identifier: Apache-2.0
import { asRevision, DEFAULT_SETTINGS, distanceToOutline, elementsOfKind, loadPointPosition, type ModelState } from "@permitzip/bim-kernel";
import type { PackReadScope } from "@permitzip/bim-kernel/packs";
import {
  HANDOFF_AREA_UNSTATED, HANDOFF_TRIBUTARY_AREA, resolveServiceHandoffs, transferQuantitiesAcrossHandoffs, upstreamOfHandoffs,
  type BimElement, type NetworkQuantities, type ServiceHandoff,
} from "@permitzip/bim-pack/runtime";
import { fromCanonical, type Quantity } from "@permitzip/bim-units";
import { CIVIL_PARAM, CIVIL_STORM_SERVICE } from "./ids";
import { coefficientOf, insideOutline, type CivilSite, type StormCatchment } from "./model";

/**
 * Building roofs piped to the site's storm network. The building's storm
 * piping hands a roof leader to a site structure or pipe (a kernel handoff),
 * and the leader's roof area crosses with it. The area crosses, not the
 * building's flow: that is worked out at the plumbing code's rainfall, and the
 * site's pipes are checked at the site's own storm.
 */

type Elements = Readonly<Record<string, BimElement>>;

/** What a leader's roof is read through. A script's model can hold less. */
export const ROOF_LEADER_KINDS = ["part", "part_type", "run_segment", "run_fitting", "load_point", "mep_system", "service_link"] as const;

/** Why a script that read only part of the model can't have this network's runoff, or null. A roof it can't see would go uncounted. */
export function roofScopeIssue(elements: Elements, { roofLeaders: leaders, site }: { readonly roofLeaders: readonly StormRoofLeader[]; readonly site: CivilSite }, scope: PackReadScope | undefined): string | null {
  if (!scope || scope.complete) return null;
  if (leaders.length > 0) return ROOF_LEADER_KINDS.every((k) => scope.holdsAll(k)) ? null : `A roof is piped into this network, so read what it drains through too: add ${ROOF_LEADER_KINDS.join(", ")} to reads.kinds.`;
  // A link into this network from something this script didn't read: it may be a roof.
  const structures = new Set<string>(site.structures.map((s) => s.id));
  const isSiteStorm = (id: string): boolean => {
    const el = elements[id];
    const system = el?.kind === "run_segment" ? elements[el.systemId] : undefined;
    return structures.has(id) || (system?.kind === "mep_system" && system.systemKind === CIVIL_STORM_SERVICE);
  };
  /** Whether what this script read doesn't tell which service `id` belongs to. */
  const unresolved = (id: string): boolean => {
    const el = elements[id];
    if (el?.kind === "run_segment" || el?.kind === "run_fitting") return !elements[el.systemId];
    if (el?.kind === "part") return !elements[el.typeId] || Object.values(el.links ?? {}).some((ref) => unresolvedRun(ref.elementId));
    return !el;
  };
  const unresolvedRun = (id: string): boolean => {
    const el = elements[id];
    return !el || ((el.kind === "run_segment" || el.kind === "run_fitting") && !elements[el.systemId]);
  };
  const refusal = (how: string, id: string) => `${how} ${id} into this network, and this script didn't read ${elements[id] ? "all it takes to tell what it carries" : "it"}, so a roof there would go uncounted. Add ${ROOF_LEADER_KINDS.join(", ")} to reads.kinds.`;
  for (const el of elementsOfKind(elements, "part", "run_segment")) {
    const target = el.values?.["handoff.target_id"];
    if (typeof target === "string" && isSiteStorm(target) && unresolved(el.id)) return refusal("A join pipes", el.id);
  }
  // A handoff is read either way round, so the site's end can be the link's source or one of its members.
  for (const link of elementsOfKind(elements, "service_link")) {
    const source = link.source.elementId, members = link.members.map((m) => m.elementId);
    const unread = isSiteStorm(source) ? members.find(unresolved) : unresolved(source) && members.some(isSiteStorm) ? source : undefined;
    if (unread !== undefined) return refusal(`The link ${link.id} pipes`, unread);
  }
  // With no storm piping of a building's own there is no leader for a link to join.
  const piped = elementsOfKind(elements, "mep_system").some((s) => s.systemKind === BUILDING_STORM);
  if (scope.holdsAll("mep_system") && !piped) return null;
  // Every join is a link, or typed on a part or a pipe. With all of those read, one from a roof would have shown above.
  const unread = ["part", "run_segment", "service_link"].filter((k) => !scope.holdsAll(k));
  if (unread.length === 0) return null;
  return piped
    ? `This model has a building's storm piping, which can bring its roof into this network. Add ${unread.join(", ")} to reads.kinds.`
    : `This script didn't read whether the building has storm piping, so a roof piped into this network would go uncounted. Add ${["mep_system", ...unread].filter((k) => !scope.holdsAll(k)).join(", ")} to reads.kinds.`;
}

/** The service of a building's own storm piping. */
const BUILDING_STORM = "storm";
/** A leader stands this close to the edge of the roof it drains. */
const AT_ROOF_EDGE_MM = 1000;

export interface StormRoofLeader {
  readonly id: string;
  readonly name: string;
  /** Null: no area is stated for it, so its runoff is unknown, never 0. */
  readonly area: Quantity<"area"> | null;
  /** The runoff coefficient typed on the leader, else the pack's for a roof. */
  readonly c: number | null;
  readonly cFrom: StormCatchment["cFrom"];
  /** The network node its water enters at. Null: it reaches no outfall, so it isn't counted. */
  readonly drainsTo: string | null;
  /** The roof drains its area was entered on. */
  readonly drainIds: readonly string[];
  /** Catchments that already count this roof. */
  readonly alsoDrawnAs: readonly string[];
}

/** A mark, or for a pipe the name of its system beside its id. */
function nameOf(elements: Elements, id: string): string {
  const el = elements[id];
  const system = el?.kind === "run_segment" ? elements[el.systemId] : undefined;
  if (system?.kind === "mep_system") return `${system.name} (${id})`;
  return el && "mark" in el && typeof el.mark === "string" && el.mark.trim() !== "" ? el.mark : id;
}

function placeOf(elements: Elements, id: string): readonly { readonly x: number; readonly y: number }[] {
  const el = elements[id];
  if (el?.kind === "part") return [el.position];
  if (el?.kind === "run_segment") return [el.start, el.end];
  const at = el?.kind === "load_point" ? loadPointPosition(elements, el)?.point : undefined;
  return at ? [at] : [];
}

/** Every roof leader handed to the storm network, each counted once. `nodeOf` gives the network node an element's water enters at. */
export function readRoofLeaders(elements: Elements, site: CivilSite, nodeOf: (elementId: string) => string | null, problems: string[]): StormRoofLeader[] {
  for (const el of elementsOfKind(elements, "part", "run_segment")) {
    const target = el.values?.["handoff.target_id"];
    if (typeof target === "string" && !elements[target] && el.values?.["handoff.to_system_kind"] === CIVIL_STORM_SERVICE) problems.push(`${nameOf(elements, el.id)} was joined to ${target}, which isn't in this model, so its roof isn't counted`);
  }
  const leaders = new Map<string, ServiceHandoff>();
  // In id order, so every copy of the model picks the same join of a leader that has two.
  for (const h of resolveServiceHandoffs(elements, { toSystemKinds: [CIVIL_STORM_SERVICE] }).sort((a, b) => (a.linkId < b.linkId ? -1 : 1))) {
    if (h.fromSystemKind !== BUILDING_STORM && h.quantities[HANDOFF_TRIBUTARY_AREA] === undefined) continue;
    const first = leaders.get(h.fromElementId);
    if (!first) leaders.set(h.fromElementId, h);
    else if (first.toElementId !== h.toElementId) problems.push(`${nameOf(elements, h.fromElementId)} is joined to both ${nameOf(elements, first.toElementId)} and ${nameOf(elements, h.toElementId)}; its roof is counted once, at the first`);
  }
  if (leaders.size === 0) return [];
  const model: ModelState = { modelId: "", revision: asRevision(0), elements, connections: [], settings: DEFAULT_SETTINGS };
  const upstream = upstreamOfHandoffs(model, [...leaders.values()], HANDOFF_TRIBUTARY_AREA);
  return [...leaders.values()].map((h): StormRoofLeader => {
    const el = elements[h.fromElementId];
    const name = nameOf(elements, h.fromElementId);
    const into = nameOf(elements, h.toElementId);
    // A drain that states no area leaves the roof unknown, unless the leader itself states the whole of it.
    const stated = h.quantities[HANDOFF_TRIBUTARY_AREA];
    const crossed = transferQuantitiesAcrossHandoffs([h], upstream.totals, {
      mapQuantities: (_, q): NetworkQuantities => (!q[HANDOFF_AREA_UNSTATED] ? q : stated === undefined ? { [HANDOFF_AREA_UNSTATED]: 1 } : { [HANDOFF_TRIBUTARY_AREA]: stated }),
    }).get(h.toElementId) ?? {};
    const m2 = crossed[HANDOFF_TRIBUTARY_AREA];
    const known = m2 !== undefined && m2 >= 0;
    const drainsTo = nodeOf(h.toElementId);
    const { c, from: cFrom } = coefficientOf({ [CIVIL_PARAM.surface]: "roof", ...(el && "values" in el ? (el.values as Readonly<Record<string, unknown>>) : {}) }, name, problems);
    if (!known) problems.push(`${name} brings a roof to ${into}, but ${crossed[HANDOFF_AREA_UNSTATED] ? "not every drain on it states its area" : "no roof area is stated for it"}, so the runoff from there down is unknown. Enter the area each roof drain takes`);
    else if (drainsTo === null) problems.push(`${name} brings a roof to ${into}, which doesn't drain to an outfall, so that roof isn't counted`);
    const drainIds = upstream.from.get(h.fromElementId) ?? [];
    const points = (drainIds.length > 0 ? drainIds : [h.fromElementId]).flatMap((id) => placeOf(elements, id));
    const twice = site.catchments.filter((k) => {
      if (k.drainsTo === null || k.c === null) return false;
      const zone = elements[k.id];
      const isRoof = zone?.kind === "zone" && zone.values?.[CIVIL_PARAM.surface] === "roof";
      return points.some((p) => ((isRoof || drainIds.length > 0) && insideOutline(p, k.outline)) || (isRoof && distanceToOutline(p, k.outline) <= AT_ROOF_EDGE_MM));
    });
    if (twice.length > 0) problems.push(`${name}'s roof is also drawn as ${twice.map((k) => k.name).join(" and ")}, so its rain is counted twice; delete that catchment or cut the roof out of it`);
    return { id: h.fromElementId, name, area: known ? fromCanonical("area", m2) : null, c, cFrom, drainsTo, drainIds, alsoDrawnAs: twice.map((k) => k.id) };
  });
}
