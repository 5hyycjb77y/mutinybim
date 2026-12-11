// A circuit map as Mutiny elements: the panel as a part, every device as a part with a power connector, and every
// breaker as a branch circuit (a service link from the panel's slots to its devices). scripts/circuits-bake.mts runs
// these commands on a copy of the house; nothing here touches a model file.
//
// Mutiny's own types are used where they fit: the duplex, GFCI and counter receptacles and the single-pole switch.
// Where the library has nothing (a 120/240 V residential load centre, 120 V lights, baseboards, a range, a dryer, a
// tank water heater), one small app-side type stands in: a load with its voltage, watts and load class as instance values.
import { builtinPartType } from "@permitzip/bim-kernel";
import { KINDS, wattsOf, type CircuitMap, type Device } from "./circuits";
import type { Point } from "./house";

const MM = 1000, IN = 25.4;
const num = (name: string, label: string, unit: string, def?: number) => ({ name, label, kind: "number", unit, min: 0, ...(def !== undefined ? { default: def } : {}) });
const text = (name: string, label: string) => ({ name, label, kind: "text" });
const power = (poles: number, flow?: unknown) => ({ id: "power", label: "Power", domain: "electrical", systemKind: "power", position: [0, 0, 60], direction: [0, 0, 1], shape: "none", voltage: { param: "voltage" }, poles, ...(flow !== undefined ? { flow } : {}) });
const source = { kind: "builtin", libraryVersion: "chester-circuits-1" } as const;

/** GAP: Mutiny's only single-phase load centre is 120/208 V. A 1983 Canadian house has a 120/240 V one. */
export const LOAD_CENTRE = (spaces: number, mainA: number, make: string) => ({
  familyName: "Panelboard, load center", typeName: `${make} ${mainA}A 120/240V 1-phase 3-wire ${spaces} space, main breaker`,
  category: "electrical_equipment",
  typeParams: [num("voltage", "Voltage", "v"), { name: "phases", label: "Phases", kind: "choice", choices: ["1", "3"] }, num("circuits", "Circuits", "count"), num("bus_rating", "Bus", "a"), text("mains", "Mains"), text("voltage_system", "Voltage system")],
  typeValues: { voltage: 240, phases: "1", circuits: spaces, bus_rating: mainA, mains: `${mainA}A MCB`, voltage_system: "120/240 1PH 3W" },
  instanceParams: [text("panel_name", "Panel name"), text("fed_from", "Fed from")],
  connectors: [{ ...power(2), id: "feeder", label: "Feeder" }],
  geometry: [{ kind: "box", center: [0, 0, 1200], size: [14.25 * IN, 4 * IN, 30 * IN] }],
  symbol: [{ kind: "rect", center: [0, 0], size: [14.25 * IN, 4 * IN] }],
  tagFields: ["panel_name"], source,
});

/** GAP: a residential load with its voltage and watts (a light, a baseboard, a range, a dryer...). */
export const LOAD = (poles: 1 | 2) => ({
  familyName: "Chester load", typeName: poles === 1 ? "120 V" : "240 V", category: "electrical_device",
  typeParams: [], typeValues: {},
  instanceParams: [num("voltage", "Voltage", "v", poles === 1 ? 120 : 240), num("load_va", "Load", "va", 0), text("load_class", "Load class"), text("circuit", "Circuit"), text("kind", "Kind"), text("note", "Note")],
  connectors: [power(poles, { param: "load_va" })],
  geometry: [{ kind: "box", center: [0, 0, 60], size: [120, 80, 120] }],
  symbol: [{ kind: "rect", center: [0, 0], size: [120, 80] }],
  tagFields: ["kind"], source,
});

const CLASS: Partial<Record<Device["kind"], string>> = { light: "lighting", baseboard: "heating", radiant: "heating", "heat-pump": "hvac", "air-handler": "hvac", range: "kitchen", dishwasher: "kitchen", fridge: "kitchen", microwave: "kitchen", hood: "kitchen", receptacle: "receptacle", counter: "receptacle" };

export interface Baked { commands: object[]; panelId: string; ids: Record<string, string>; skipped: string[] }

/** Commands that put the map into a model: one panel, the devices, a branch circuit per breaker with anything on it. */
export function circuitCommands(map: CircuitMap, levelId: string, panelAt: Point, outsideAt: Point): Baked {
  const commands: object[] = [], ids: Record<string, string> = {}, skipped: string[] = [];
  const typesSent = new Set<string>();
  const panelId = "part-circuits-panel";
  commands.push({ type: "place_part", partId: panelId, typeId: "type-chester-load-centre", partType: LOAD_CENTRE(map.panel.spaces, map.panel.mainA, map.panel.make), levelId, position: { x: panelAt.x * MM, y: panelAt.y * MM }, offsetMm: 1200, mark: "MAIN", values: { panel_name: "MAIN" } });
  const builtin = (d: Device): string | null => d.kind === "counter" ? (d.gfci ? "builtin:countertop-receptacle@1" : "builtin:duplex-receptacle@1") : d.kind === "receptacle" ? (d.gfci ? "builtin:gfci-receptacle@1" : "builtin:duplex-receptacle@1") : d.kind === "switch" ? "builtin:switch-single-pole@1" : null;
  for (const d of map.devices) {
    const id = `part-circuits-${d.id}`.replace(/[^\w-]/g, "-"); ids[d.id] = id;
    const at = d.at ?? outsideAt, info = KINDS[d.kind], b = builtin(d);
    const entry = b ? builtinPartType(b) : undefined;
    const typeId = entry ? entry.id : `type-chester-load-${info.volts === 240 ? 2 : 1}`;
    const first = !typesSent.has(typeId); typesSent.add(typeId);
    const partType = first ? (entry ? entry.definition : LOAD(info.volts === 240 ? 2 : 1)) : undefined;
    const values: Record<string, unknown> = entry
      ? (d.kind === "switch" ? {} : { load: wattsOf(d), ...(d.gfci ? { gfci: true } : {}) })
      : { voltage: info.volts, load_va: wattsOf(d), load_class: CLASS[d.kind] ?? "other", kind: info.label, note: [d.label, d.off ? "OFF" : "", d.note].filter(Boolean).join(" · ").slice(0, 200) };
    commands.push({ type: "place_part", partId: id, typeId, ...(partType ? { partType } : {}), levelId, position: { x: at.x * MM, y: at.y * MM }, offsetMm: (d.heightIn ?? 16) * IN, mark: d.id.toUpperCase(), values });
  }
  for (const b of [...map.breakers].sort((x, y) => x.slot - y.slot)) {
    const on = map.devices.filter(d => d.breaker === b.id && d.kind !== "switch" && d.kind !== "box");
    if (!on.length) { skipped.push(`breaker ${b.slot} (${b.label || "no label"}): nothing mapped`); continue; }
    commands.push({ type: "create_service_link", linkId: `link-circuits-${b.id}`.replace(/[^\w-]/g, "-"), sourceId: panelId, positions: b.poles === 2 ? [b.slot, b.slot + 2] : [b.slot], members: on.map(d => ({ elementId: ids[d.id] })), description: b.label || `Breaker ${b.slot}`, electrical: { ratingA: b.amps } });
  }
  return { commands, panelId, ids, skipped };
}
