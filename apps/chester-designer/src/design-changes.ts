// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";
import { checkedTape, dimensionName, type AppliedTape } from "./applied-tape";
import { circuitGrouping, KINDS, seedMap, type CircuitMap, type Device } from "./circuits";
import { House } from "./house";
import { LINE_NAME, WORDS } from "./kitchen";
import { readKitchen, RUN_NAME } from "./kitchen-model";
import { callWalls, wallName } from "./walls";
import { nameFurniture } from "./words";

export const groups = ["Walls", "Kitchen", "Fixtures", "Breakers", "Applied tape", "Bookcases", "Other geometry"] as const;
export type Group = typeof groups[number];
export interface Change { group: Group; text: string; id?: string }

// Compare JSON data, not insertion order, object identity, or the model revision.
function key(value: unknown): string | undefined {
  return JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
const same = (a: unknown, b: unknown) => a === b || key(a) === key(b);

export function originalMap(model: ModelState): CircuitMap {
  const rooms = new House(model).rooms();
  return seedMap(rooms, rooms.filter(r => !/garage/i.test(r.name)).reduce((a, r) => a + r.area, 0));
}

function circuitChanges(before: CircuitMap, after: CircuitMap): Change[] {
  const rows: Change[] = [];
  const add = (text: string) => rows.push({ group: "Breakers", text });
  if (!same(before.panel, after.panel)) add(`Panel changed · service ${before.panel.serviceA} A → ${after.panel.serviceA} A`);
  if (!same(before.house, after.house)) add("House load inputs changed");
  function breaker(map: CircuitMap, id: string) {
    const b = map.breakers.find(x => x.id === id);
    return b ? `slot ${b.slot} · ${b.amps} A` : "not listed";
  }
  for (const id of new Set([...before.breakers, ...after.breakers].map(b => b.id))) {
    if (!same(before.breakers.find(b => b.id === id), after.breakers.find(b => b.id === id))) {
      add(`Breaker edited: ${breaker(before, id)} → ${breaker(after, id)}`);
    }
  }
  const group = (m: CircuitMap, d?: Device) => {
    if (!d) return "not listed";
    const g = circuitGrouping(m, d);
    return g.breaker ? `${breaker(m, g.breaker)} (${g.basis})` : g.basis === "conflict" ? "conflicting readings" : "unmapped";
  };
  for (const id of new Set([...before.devices, ...after.devices].map(d => d.id))) {
    const a = before.devices.find(d => d.id === id), b = after.devices.find(d => d.id === id);
    const old = group(before, a), next = group(after, b);
    const observed = (m: CircuitMap) => (m.observations ?? []).filter(o => o.deviceId === id);
    const readings = !same(observed(before), observed(after));
    if (old === next && same(a, b) && !readings) continue;
    const device = b ?? a!;
    const devices = (b ? after : before).devices.filter(d => d.kind === device.kind);
    const label = KINDS[device.kind].label + (devices.length > 1 ? " #" + (devices.indexOf(device) + 1) : "");
    add(`${label}: ${old !== next ? old + " → " + next : (readings ? "readings updated" : "details changed") + " · " + next}`);
  }
  return rows;
}

function kitchenText(state: ReturnType<typeof readKitchen>) {
  return state.built ? LINE_NAME[state.line] : state.twin ? "original kitchen" : "no kitchen in model";
}
function nameModel(m: ModelState) {
  const house = new House(m);
  nameFurniture(house);
  const walls = callWalls(house.walls(), house.rooms());
  return (id: string) => {
    const i = walls.findIndex(w => w.id === id);
    if (i >= 0) return `wall ${i + 1} · ${wallName(walls[i]!.rooms)}`;
    const e = m.elements[id];
    if (e?.kind === "part" || e?.kind === "opening" || e?.kind === "space") return house.nameOf(id);
    return e?.kind.replaceAll("_", " ") ?? "piece";
  };
}

export function designChanges(base: ModelState, now: ModelState, before: CircuitMap, after: CircuitMap,
  tape?: readonly AppliedTape[]): Change[] {
  const rows = circuitChanges(before, after);
  const oldName = nameModel(base), newName = nameModel(now);
  const a = readKitchen(base), b = readKitchen(now);
  if (kitchenText(a) !== kitchenText(b)) rows.push({ group: "Kitchen", text: `${kitchenText(a)} → ${kitchenText(b)}` });
  const pieces = (k: typeof a) => new Map(k.built || k.twin ? k.runs.flatMap(run => run.items.map((item, i) =>
    [run.id + ":" + i, { item, id: k.partIds[run.id]?.[i], label: (RUN_NAME[run.id] ?? "Run") + " · " + (i + 1) }] as const)) : []);
  const old = pieces(a), next = pieces(b);
  const summary = (p?: ReturnType<typeof old.get>) => p ? `${WORDS[p.item.kind]} ${p.item.w} in` : "none";
  const described = new Set<string>();
  for (const k of new Set([...old.keys(), ...next.keys()])) {
    const l = old.get(k), r = next.get(k);
    if (same(l?.item, r?.item)) continue;
    for (const id of [l?.id, r?.id]) if (id) described.add(id);
    const detail = summary(l) === summary(r) ? summary(r) + " · specification changed" : summary(l) + " → " + summary(r);
    rows.push({ group: "Kitchen", text: `${(r ?? l)!.label}: ${detail}`, id: r?.id ?? l?.id });
  }
  for (const id of new Set([...Object.keys(base.elements), ...Object.keys(now.elements)])) {
    const l = base.elements[id], r = now.elements[id], e = r ?? l!;
    if (described.has(id) || e.kind === "part_type" || e.kind === "element_type") continue;
    const typeChanged = l && r && "typeId" in l && l.typeId && "typeId" in r && r.typeId
      && !same(base.elements[l.typeId], now.elements[r.typeId]);
    if (same(l, r) && !typeChanged) continue;
    const mark = e.kind === "part" ? e.mark ?? "" : "";
    const group: Group = e.kind === "wall" ? "Walls" : /^BC-/.test(mark) || id.startsWith("part-bc-") ? "Bookcases"
      : /^K-/.test(mark) ? "Kitchen" : ["part", "opening", "component"].includes(e.kind) ? "Fixtures" : "Other geometry";
    const moved = l?.kind === "part" && r?.kind === "part" && !same(l.position, r.position);
    const action = !l ? "Added" : !r ? "Removed" : moved ? "Moved" : "Changed";
    rows.push({ group, text: action + " " + (r ? newName : oldName)(id), id });
  }
  for (const t of checkedTape(base, now, tape)) {
    const mm = (n: number | null) => n == null ? "unset" : (Math.round(n * 10) / 10) + " mm";
    rows.push({ group: "Applied tape", id: t.elementId,
      text: `${dimensionName[t.dimension]} · ${newName(t.elementId)}: ${mm(t.beforeMm)} → ${mm(t.afterMm)}` });
  }
  return rows;
}
