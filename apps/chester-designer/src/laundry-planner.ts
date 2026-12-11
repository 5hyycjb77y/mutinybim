import { circuitGrouping, houseLoad, KINDS, type CircuitMap, type Device } from "./circuits";

export type LaundryLayout = "side-by-side" | "stacked";
export type DryerKind = "dryer" | "dryer-hp-120" | "dryer-hp-240";
export type UtilityReach = "unknown" | "near" | "far";
export type VentMode = "unknown" | "ducted" | "ventless-model";
export interface LaundryInputs {
  layout: LaundryLayout;
  dryer: DryerKind;
  ventMode: VentMode;
  straightFt: number;
  elbows90: number;
  penaltyFt: number;
  maximumFt: number;
  water: UtilityReach;
  drain: UtilityReach;
}

export const LAUNDRY_DEFAULTS: LaundryInputs = {
  layout: "side-by-side", dryer: "dryer", ventMode: "unknown",
  straightFt: NaN, elbows90: NaN, penaltyFt: 5, maximumFt: 35,
  water: "unknown", drain: "unknown",
};

export function estimateVent(input: LaundryInputs) {
  if (input.ventMode !== "ducted") return { state: input.ventMode } as const;
  const { straightFt, elbows90, penaltyFt, maximumFt } = input;
  if (![straightFt, elbows90, penaltyFt, maximumFt].every(n => Number.isFinite(n) && n >= 0)
    || !Number.isInteger(elbows90) || maximumFt === 0) return { state: "unknown" } as const;

  const equivalentFt = straightFt + elbows90 * penaltyFt;
  if (!Number.isFinite(equivalentFt)) return { state: "unknown" } as const;
  return { state: "estimated", equivalentFt, maximumFt, exceedsEnteredLimit: equivalentFt > maximumFt } as const;
}

function panelInventory(map: CircuitMap, positionsIfBothNew: number) {
  const occupied = new Set<number>();
  const total = map.panel.spaces;
  if (!map.breakers.length || !Number.isInteger(total) || total <= 0) return { state: "unknown" } as const;
  for (const breaker of map.breakers) {
    if (breaker.tandem) return { state: "unknown" } as const;
    if (breaker.poles !== 1 && breaker.poles !== 2) return { state: "unknown" } as const;
    const positions = breaker.poles === 1 ? [breaker.slot] : [breaker.slot, breaker.slot + 2];
    for (const slot of positions) {
      if (!Number.isInteger(slot) || slot < 1 || slot > total || occupied.has(slot)) return { state: "unknown" } as const;
      occupied.add(slot);
    }
  }
  const unlisted = total - occupied.size;
  return { state: unlisted < positionsIfBothNew ? "short-on-paper" : "count-only", unlisted } as const;
}

export function planLaundry(map: CircuitMap, room: string | null, input: LaundryInputs) {
  const local = room ? map.devices.filter(d => d.room === room && !d.off) : [];
  const appliances = (["washer", input.dryer] as const).map((kind, i) => {
    const current = local.filter(d => i === 0 ? d.kind === "washer" : d.kind === "dryer" || d.kind === "dryer-hp-120" || d.kind === "dryer-hp-240");
    const existing = current.length === 1 ? current[0] : undefined;
    const grouping = existing ? circuitGrouping(map, existing) : null;
    const breaker = grouping?.breaker ? map.breakers.find(b => b.id === grouping.breaker) : undefined;
    const equipment = KINDS[kind];
    const source = current.length > 1 ? "ambiguous" : grouping?.basis ?? "unknown";
    return { kind, existing, source, breaker, equipment };
  });

  const positionsIfBothNew = appliances.reduce((n, a) => n + (a.equipment.own?.poles ?? 0), 0);
  const sharedListedBreaker = Boolean(appliances[0]?.breaker && appliances[0]?.breaker.id === appliances[1]?.breaker?.id);
  const baseline = houseLoad(map);
  const projected = !room || appliances.some(a => a.source === "ambiguous")
    ? null
    : houseLoad(map, appliances.map(a => ({
      id: `laundry-estimate-${a.kind}`, kind: a.kind, room, from: "model", breaker: null,
    } satisfies Device)), appliances.flatMap(a => a.existing ? [a.existing.id] : []));
  return { appliances, positionsIfBothNew, sharedListedBreaker, panel: panelInventory(map, positionsIfBothNew), baseline, projected, vent: estimateVent(input) };
}
