// SPDX-License-Identifier: Apache-2.0
import {
  elementsOfKind, gravityOutfallNode, HANDOFF_AREA_UNSTATED, HANDOFF_TRIBUTARY_AREA, linksOf, outfallOf, pipeComponent, pipeNodeId, pipeWalkTree, resolveServiceHandoffs,
  type BimElement, type LoadPointElement, type NetworkAdapterItem, type NetworkQuantities, type PartInstance,
} from "@permitzip/bim-kernel";
import { enteredRoofArea } from "../calc/plumbing/vent-storm-sizing";
import { isNonConsumingPlumbingAccessory } from "../routing/pipe/hydraulics";
import { isCleanoutPart } from "./cleanouts";
import { drainageParam } from "./read";

/**
 * The roof area above each point of the storm piping, so a roof leader can
 * hand it to the site's storm pipes. It is the area entered on each drain, the
 * one storm sizing and the roof drainage review read. An area that is only the
 * library type's starting figure was never stated. An overflow drain stands in
 * for a primary one on the same roof, so it adds nothing.
 */

type Elements = Readonly<Record<string, BimElement>>;

const M2_PER_FT2 = 0.09290304;
const NOTHING: NetworkQuantities = { [HANDOFF_TRIBUTARY_AREA]: 0 };

interface RoofPiping {
  readonly children: ReadonlyMap<string, readonly string[]>;
  /** Handoffs on piping whose roof already leaves at another one. */
  readonly joinedAgain: ReadonlySet<string>;
}

const pipings = new WeakMap<Elements, RoofPiping>();

/** A part or load point rain can come in at: not a cleanout, valve or other accessory. */
function inletAt(elements: Elements, id: string): PartInstance | LoadPointElement | null {
  const el = elements[id];
  if (el?.kind === "load_point") return el;
  return el?.kind === "part" && !isCleanoutPart(elements, el) && !isNonConsumingPlumbingAccessory(elements, el) ? el : null;
}

/** What drains into each part and run of the storm piping, walked up from where it leaves. */
function roofPiping(elements: Elements): RoofPiping {
  const known = pipings.get(elements);
  if (known) return known;
  const children = new Map<string, string[]>();
  const joinedAgain = new Set<string>();
  const placed = new Set<string>();
  const leaves = new Set(resolveServiceHandoffs(elements, { fromSystemKinds: ["storm"] }).map((h) => h.fromElementId));
  const walked = new Set<string>();
  for (const run of elementsOfKind(elements, "run_segment")) {
    const system = elements[run.systemId];
    if (walked.has(run.id) || system?.kind !== "mep_system" || system.systemKind !== "storm") continue;
    const nodes = pipeComponent(elements, run.id);
    for (const n of nodes) walked.add(n);
    const lowest = gravityOutfallNode(elements, nodes) ?? run.id;
    const outlet = elements[pipeNodeId(lowest)];
    let walk = pipeWalkTree(elements, nodes, lowest);
    // The pipe on a leader's foot is as low as the foot. Water leaves at the handoff, unless the piping has an outfall of its own.
    const foot = walk.order.find((n) => leaves.has(pipeNodeId(n)));
    if (foot !== undefined && foot !== lowest && !(outlet && outfallOf(outlet, elements))) walk = pipeWalkTree(elements, nodes, foot);
    for (const n of walk.order) {
      const at = pipeNodeId(n);
      const list = children.get(at) ?? [];
      children.set(at, list);
      for (const next of walk.children.get(n) ?? []) {
        const id = pipeNodeId(next);
        if (id === at || placed.has(id)) continue;
        placed.add(id);
        list.push(id);
      }
    }
    // Joined twice on one leader, or at two feet of one header: the roof counts at the joins its drains reach first.
    const joins = [...new Set(walk.order.map(pipeNodeId))].filter((id) => leaves.has(id));
    const fed = joins.filter((id) => {
      const above = new Set([id]);
      for (const a of above) for (const c of children.get(a) ?? []) if (!leaves.has(c)) above.add(c);
      return [...above].some((a) => {
        const inlet = inletAt(elements, a);
        return inlet !== null && (a !== id || enteredRoofArea(elements, inlet) !== null);
      });
    });
    const counted = new Set(fed.length > 0 ? fed : joins.slice(0, 1));
    for (const id of joins) if (!counted.has(id)) joinedAgain.add(id);
  }
  const piping = { children, joinedAgain };
  pipings.set(elements, piping);
  return piping;
}

/** A script's model can leave out fittings or part types. A drain past the gap would go uncounted. */
function readShort(elements: Elements, el: BimElement): boolean {
  if (el.kind === "part" && !elements[el.typeId]) return true;
  return (el.kind === "part" || el.kind === "run_segment" || el.kind === "run_fitting") && [...linksOf(el)].some(([, link]) => !elements[link.elementId]);
}

function ownRoof(elements: Elements, piping: RoofPiping, id: string): NetworkQuantities | undefined {
  const el = elements[id];
  if (piping.joinedAgain.has(id)) return NOTHING;
  if (el && readShort(elements, el)) return { [HANDOFF_AREA_UNSTATED]: 1 };
  if (el?.kind === "part" || el?.kind === "load_point") {
    if (el.kind === "part" && drainageParam(elements, el, "drain_role") === "overflow") return NOTHING;
    const entered = enteredRoofArea(elements, el);
    if (entered?.from === "drain" && entered.sqft >= 0) return { [HANDOFF_TRIBUTARY_AREA]: entered.sqft * M2_PER_FT2 };
    const inline = (piping.children.get(id) ?? []).length > 0;
    if (!inline && inletAt(elements, id)) return { [HANDOFF_AREA_UNSTATED]: 1 };
  }
  return undefined;
}

/** The storm piping as a network that adds up roof area. The kernel totals it where a leader hands off (`upstreamOfHandoffs`). */
export const ROOF_AREA_NETWORK: NetworkAdapterItem = {
  id: "plumbing_gas.roof_area",
  aggregation: {
    quantities: [HANDOFF_TRIBUTARY_AREA, HANDOFF_AREA_UNSTATED],
    direction: "downstream",
    over: ["physical"],
    network(model, { serviceId }) {
      if (serviceId !== "storm") return null;
      const piping = roofPiping(model.elements);
      const drained = new Set([...piping.children.values()].flat());
      return {
        roots: () => [...piping.children.keys()].filter((id) => !drained.has(id)),
        children: (id) => piping.children.get(id) ?? [],
        ownQuantities: (id) => ownRoof(model.elements, piping, id),
      };
    },
  },
};
