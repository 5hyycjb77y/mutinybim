import type { ModelState } from "@permitzip/bim-kernel";
import type { CategoryView } from "@permitzip/bim-viewer-3d";
import { circuitGrouping, type CircuitMap, type Device } from "./circuits";

export const OVERHEAD = new Set(["architecture.roof", "roof", "ceiling"]);
const translucency = { halftone: true } as const;
export const XRAY_VIEW: CategoryView = { props: { categoryOverrides: {
  walls: translucency, "arch.roof": translucency, "arch.ceiling": translucency,
} } };

/** In X-ray the existing viewer draws the roof in halftone instead of removing it. */
export function chesterViewModel(state: ModelState, showOverhead: boolean): ModelState {
  if (showOverhead) return state;
  return { ...state, elements: Object.fromEntries(Object.entries(state.elements).filter(([, e]) => !OVERHEAD.has(e.kind))) };
}

const colorTokens = [
  "--mutiny-viewer-axis-x", "--mutiny-viewer-axis-z", "--mutiny-viewer-axis-y", "--mutiny-warning",
] as const;
type ColorToken = typeof colorTokens[number];
export type CircuitColor = { a: ColorToken; b: ColorToken; mix: number };

function colorFor(index: number): CircuitColor {
  // Distribute neighboring breakers around the shared palette before refining shades.
  const hue = ((index * 0.61803398875) % 1) * colorTokens.length;
  const sector = Math.floor(hue);
  return { a: colorTokens[sector]!, b: colorTokens[(sector + 1) % colorTokens.length]!, mix: hue - sector };
}

export type XrayPoint = readonly [xMm: number, yMm: number, zMm: number];
export type XrayBasis = "observed" | "assumed";
export type XrayCircuit = {
  id: string; name: string; color: CircuitColor;
  observed: XrayPoint[]; assumed: XrayPoint[]; unplaced: number;
};

function devicePoint(device: Device, floorMm: number): XrayPoint | undefined {
  const heightIn = device.heightIn ?? 16;
  if (!device.at || ![device.at.x, device.at.y, heightIn, floorMm].every(Number.isFinite) || heightIn < 0) return undefined;
  return [device.at.x * 1000, device.at.y * 1000, floorMm + heightIn * 25.4];
}

/** Dated evidence wins over legacy assignments. Unresolved observations must not be drawn as mapped or assumed. */
export function xrayCircuits(map: CircuitMap, floorMm: number): XrayCircuit[] {
  const rows = [...map.breakers].sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id)).map((b, i) => ({
    id: b.id, name: b.label ? `Breaker ${b.slot} · ${b.label}` : `Breaker ${b.slot}`, color: colorFor(i),
    observed: [] as XrayPoint[], assumed: [] as XrayPoint[], unplaced: 0,
  }));
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const d of map.devices) {
    if (d.off) continue;
    const assignment = circuitGrouping(map, d);
    if (assignment.basis !== "observed" && assignment.basis !== "assumed") continue;
    const row = byId.get(assignment.breaker);
    if (!row) continue;
    const pt = devicePoint(d, floorMm);
    if (pt) row[assignment.basis].push(pt); else row.unplaced++;
  }
  return rows;
}
