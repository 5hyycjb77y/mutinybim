// Circuits: mapping 519 Chester's existing electrical in the field, and what it can take. Pure, tested.
//
// The map is the app's own small layer. Mutiny has panels, branch circuits (service links) and devices, but no way to
// say "not mapped yet", no 120/240 V residential load centre, and its demand calc is the NEC's Article 220, not the
// Canadian code's Rule 8-200. So the field work lives here as plain JSON, and scripts/circuits-bake.mts folds a finished
// map into a model copy as Mutiny elements (src/circuits-model.ts). Gaps: CHESTER-CIRCUITS-README.md.
//
// Everything here is a planning aid: "design check — your electrician decides". It never says anything complies.
import type { Point } from "./house";

export const DESIGN_CHECK = "Design check, not an inspection. Your electrician decides.";

export type Kind = "receptacle" | "counter" | "light" | "switch" | "box" | "smoke" | "fan" | "baseboard" | "radiant" | "range" | "dryer" | "dryer-hp-240" | "dryer-hp-120"
  | "washer" | "dishwasher" | "fridge" | "freezer" | "microwave" | "hood" | "water-heater" | "heat-pump" | "air-handler" | "ev-charger" | "opener" | "other";
/** How Rule 8-200(1)(a) counts a load: in the basic load, heating (Section 62), the range, at 100 % (EV, tankless), or an extra load over 1,500 W. */
export type Counts = "basic" | "heat" | "range" | "full" | "extra";
export interface KindInfo { label: string; watts: number; volts: 120 | 240; counts: Counts; continuous?: boolean; own?: { poles: 1 | 2; amps: number }; group: "outlet" | "light" | "heat" | "appliance" | "other" }

/** Typical watts when the nameplate isn't read yet. Every one is editable per device. */
export const KINDS: Record<Kind, KindInfo> = {
  receptacle: { label: "Receptacle", watts: 180, volts: 120, counts: "basic", group: "outlet" },
  counter: { label: "Counter receptacle", watts: 180, volts: 120, counts: "basic", group: "outlet" },
  light: { label: "Light", watts: 60, volts: 120, counts: "basic", group: "light" },
  switch: { label: "Switch", watts: 0, volts: 120, counts: "basic", group: "light" },
  box: { label: "Box / junction", watts: 0, volts: 120, counts: "basic", group: "other" },
  smoke: { label: "Smoke alarm", watts: 5, volts: 120, counts: "basic", group: "other" },
  fan: { label: "Exhaust fan", watts: 50, volts: 120, counts: "basic", group: "other" },
  baseboard: { label: "Baseboard heater", watts: 1000, volts: 240, counts: "heat", continuous: true, group: "heat" },
  radiant: { label: "Radiant ceiling panel", watts: 750, volts: 240, counts: "heat", continuous: true, group: "heat" },
  range: { label: "Range", watts: 12000, volts: 240, counts: "range", own: { poles: 2, amps: 40 }, group: "appliance" },
  dryer: { label: "Dryer, electric", watts: 5000, volts: 240, counts: "extra", own: { poles: 2, amps: 30 }, group: "appliance" },
  "dryer-hp-240": { label: "Dryer, heat pump (240 V)", watts: 2000, volts: 240, counts: "extra", own: { poles: 2, amps: 20 }, group: "appliance" },
  "dryer-hp-120": { label: "Dryer, heat pump (120 V)", watts: 1000, volts: 120, counts: "basic", own: { poles: 1, amps: 15 }, group: "appliance" },
  washer: { label: "Washer", watts: 1000, volts: 120, counts: "basic", own: { poles: 1, amps: 20 }, group: "appliance" },
  dishwasher: { label: "Dishwasher", watts: 1200, volts: 120, counts: "basic", own: { poles: 1, amps: 15 }, group: "appliance" },
  fridge: { label: "Fridge", watts: 600, volts: 120, counts: "basic", group: "appliance" },
  freezer: { label: "Freezer", watts: 600, volts: 120, counts: "basic", group: "appliance" },
  microwave: { label: "Microwave", watts: 1500, volts: 120, counts: "basic", own: { poles: 1, amps: 20 }, group: "appliance" },
  hood: { label: "Range hood", watts: 150, volts: 120, counts: "basic", group: "appliance" },
  "water-heater": { label: "Water heater, tank", watts: 3000, volts: 240, counts: "extra", continuous: true, own: { poles: 2, amps: 20 }, group: "appliance" },
  "heat-pump": { label: "Heat pump, outdoor unit", watts: 0, volts: 240, counts: "heat", own: { poles: 2, amps: 0 }, group: "heat" },
  "air-handler": { label: "Air handler", watts: 0, volts: 240, counts: "heat", group: "heat" },
  "ev-charger": { label: "EV charger (32 A)", watts: 7680, volts: 240, counts: "full", continuous: true, own: { poles: 2, amps: 40 }, group: "appliance" },
  opener: { label: "Garage door opener", watts: 500, volts: 120, counts: "basic", group: "appliance" },
  other: { label: "Other", watts: 100, volts: 120, counts: "basic", group: "other" },
};

export type BreakerKind = "standard" | "gfci" | "afci" | "dual";
export interface Breaker {
  id: string; slot: number; poles: 1 | 2; amps: number;
  /** As written on the panel door. */
  label: string;
  kind: BreakerKind;
  /** Two circuits in one space. */
  tandem?: boolean;
  /** Another breaker that shares this one's neutral (a multi-wire circuit on two single-pole breakers). */
  sharesNeutralWith?: string;
  note?: string;
}
export interface Device {
  id: string; kind: Kind; room: string;
  /** On the plan, metres. Absent: known to exist, not placed yet. */
  at?: Point;
  heightIn?: number;
  /** Nameplate or measured watts; absent: the kind's typical watts. */
  watts?: number;
  /** For a heat pump: the nameplate's minimum circuit ampacity, read off the unit (or the maker's submittal). */
  mca?: number;
  /** For a heat pump: the maker's maximum overcurrent protection (the biggest breaker it may have), amps. */
  mocp?: number;
  label?: string;
  /** Saved assumption or legacy grouping, not dated field evidence. */
  breaker: string | null;
  /** GFCI at the device itself (a GFCI receptacle, or downstream of one). */
  gfci?: boolean;
  /** A 20 A T-slot receptacle. */
  tslot?: boolean;
  /** Not in use (disconnected, abandoned): kept on the map, left out of every load. */
  off?: boolean;
  /** Where the device came from: the model, the inspection report, the field. */
  from: "model" | "report" | "field" | "hvac";
  note?: string;
}
export interface Panel { make: string; location: string; mainA: number; serviceA: number; spaces: number; system: string; note: string }
export interface HouseInputs {
  /** Living area for Rule 8-110, m² (ground floor at 100 %, no basement). */
  livingM2: number;
  /** Baseboards not mapped yet are estimated from the area at this many W/m², until `heatAllMapped`. */
  heatWPerM2: number;
  heatAllMapped: boolean;
  /** The heat pump and the baseboards are interlocked so they never run together (Rule 8-106): count the larger. */
  heatPumpInterlocked: boolean;
}
export type DeviceReading = "dead" | "live";
export interface BreakerObservation { deviceId: string; breakerId: string; reading: DeviceReading; observedAt: string }
export interface CircuitMap { app: "519-chester-circuits"; version: 1; savedAt: string; panel: Panel; breakers: Breaker[]; devices: Device[]; house: HouseInputs; observations?: BreakerObservation[] }

export function recordObservation(map: CircuitMap, deviceId: string, breakerId: string, reading: DeviceReading | null, observedAt = new Date().toISOString()): void {
  if (!map.devices.some(d => d.id === deviceId) || !map.breakers.some(b => b.id === breakerId)) return;
  const rest = (map.observations ?? []).filter(o => o.deviceId !== deviceId || o.breakerId !== breakerId);
  map.observations = reading ? [...rest, { deviceId, breakerId, reading, observedAt }] : rest;
}

export function circuitGrouping(map: CircuitMap, device: Device) {
  const exists = (id: string | null) => map.breakers.some(b => b.id === id);
  const guessed = exists(device.breaker) ? device.breaker : null;
  const observations = (map.observations ?? []).filter(o => o.deviceId === device.id && exists(o.breakerId));
  const dead = new Set(observations.filter(o => o.reading === "dead").map(o => o.breakerId));
  const live = new Set(observations.filter(o => o.reading === "live").map(o => o.breakerId));
  const candidate = [...dead][0];
  if (dead.size > 1 || (candidate && live.has(candidate))) return { guessed, breaker: null, basis: "conflict" } as const;
  if (candidate) return { guessed, breaker: candidate, basis: "observed" } as const;
  if (guessed && !live.has(guessed)) return { guessed, breaker: guessed, basis: "assumed" } as const;
  return { guessed, breaker: null, basis: "unknown" } as const;
}

/** Count breaker records with at least one unambiguous observed association, not the devices or readings. */
export function breakerMappingCoverage(map: CircuitMap): { mapped: number; listed: number } {
  const observed = new Set<string>();
  for (const device of map.devices) {
    const group = circuitGrouping(map, device);
    if (group.basis === "observed") observed.add(group.breaker);
  }
  return { mapped: observed.size, listed: new Set(map.breakers.map(b => b.id)).size };
}

export const wattsOf = (d: Device) => d.off ? 0 : d.kind === "heat-pump" && d.mca ? d.mca * 240 : d.watts ?? KINDS[d.kind].watts;
const r0 = (n: number) => Math.round(n), r1 = (n: number) => Math.round(n * 10) / 10;
export const kw = (w: number) => `${(w / 1000).toFixed(w % 1000 ? 1 : 0)} kW`;

// ---------- one circuit ----------
export interface Flag { level: "over" | "check" | "note"; words: string }
export interface CircuitReport {
  breaker: Breaker; devices: Device[]; rooms: string[]; count: number;
  watts: number; amps: number; pct: number; continuousAmps: number;
  /** What's left before 80 % of the breaker, in watts at this circuit's voltage. */
  marginW: number;
  flags: Flag[];
}
const WET = /bath|ensuite|laundry|garage|outside|outdoor|exterior/i, BED = /bed/i;

export function circuitReport(map: CircuitMap, breakerId: string): CircuitReport | null {
  const b = map.breakers.find(x => x.id === breakerId); if (!b) return null;
  const devices = map.devices.filter(d => circuitGrouping(map, d).breaker === b.id);
  const live = devices.filter(d => !d.off);
  const w120 = live.filter(d => KINDS[d.kind].volts === 120).reduce((a, d) => a + wattsOf(d), 0);
  const w240 = live.filter(d => KINDS[d.kind].volts === 240).reduce((a, d) => a + wattsOf(d), 0);
  // A single pole carries everything at 120 V. A 2-pole: the 240 V loads across both legs, and 120 V loads (a multi-wire
  // circuit) split over the two legs; we take the even split, which is the best case: the busier leg can be more.
  const amps = b.poles === 1 ? (w120 + w240) / 120 : w240 / 240 + w120 / 2 / 120;
  const contW = live.filter(d => KINDS[d.kind].continuous).reduce((a, d) => a + wattsOf(d), 0);
  const continuousAmps = b.poles === 1 ? contW / 120 : contW / 240;
  const pct = b.amps ? amps / b.amps : 0;
  const marginW = Math.max(0, 0.8 * b.amps - amps) * (b.poles === 1 ? 120 : 240);
  const flags: Flag[] = [];
  const usingObservations = devices.some(d => circuitGrouping(map, d).basis === "observed");
  if (usingObservations) flags.push({ level: "note", words: "Reported loss of power establishes a planning association only. It does not identify wiring, protection, or safe isolation." });
  const named = (ds: Device[]) => ds.map(d => d.label ?? KINDS[d.kind].label.toLowerCase()).slice(0, 3).join(", ") + (ds.length > 3 ? ` and ${ds.length - 3} more` : "");
  if (amps > b.amps) flags.push({ level: "over", words: `Over its breaker: about ${r1(amps)} A on a ${b.amps} A breaker if everything runs at once.` });
  else if (pct > 0.8) flags.push({ level: "check", words: `Above 80 % of the breaker (${r0(pct * 100)} %): little room to add anything.` });
  if (continuousAmps > 0.8 * b.amps) flags.push({ level: "over", words: `Heat or another 3-hour load is over 80 % of the breaker (${r1(continuousAmps)} A of ${b.amps} A; CEC Rule 8-104).` });
  const v240on1 = live.filter(d => KINDS[d.kind].volts === 240 && b.poles === 1);
  if (v240on1.length) flags.push({ level: "check", words: `${cap(named(v240on1))} is a 240 V load on a single-pole breaker: re-check which breakers kill it (it should be a 2-pole).` });
  const counters = live.filter(d => d.kind === "counter");
  if (counters.length && b.poles === 1 && b.amps < 20 && !counters.every(d => d.tslot)) flags.push({ level: "check", words: usingObservations
    ? "Counter receptacle configuration is not verified; confirm the receptacle and circuit arrangement with an electrician."
    : "Kitchen counter receptacles on a single 15 A breaker: today's rule wants 20 A T-slot receptacles, or split receptacles on a 15 A multi-wire (2-pole) circuit. Check what's there." });
  const needGfci = live.filter(d => (d.kind === "receptacle" || d.kind === "counter") && (WET.test(d.room) || d.kind === "counter") && !d.gfci);
  if (needGfci.length && b.kind !== "gfci" && b.kind !== "dual") flags.push({ level: "check", words: `${usingObservations ? "GFCI protection not verified" : "No GFCI found"} for ${named(needGfci)} (${[...new Set(needGfci.map(d => d.room))].join(", ")}). Near a sink, in a bathroom, laundry, garage or outdoors, check for GFCI protection.` });
  const bed = live.filter(d => BED.test(d.room) && ["receptacle", "light"].includes(d.kind));
  if (bed.length && b.kind !== "afci" && b.kind !== "dual") flags.push({ level: "check", words: "Bedroom outlets without an AFCI breaker (the 1983 panel has none). Not required to add on old wiring, but new work in a bedroom will want it; today's code asks for AFCI on most dwelling outlets." });
  if (b.poles === 2 && w120 > 0) flags.push({ level: "check", words: usingObservations
    ? "120 V devices reported on a 2-pole breaker. The wiring arrangement is not verified."
    : "120 V outlets on a 2-pole breaker: a multi-wire circuit with a shared neutral. Both halves must be off to work on it." });
  if (b.sharesNeutralWith) flags.push({ level: "check", words: `Shares a neutral with breaker ${map.breakers.find(x => x.id === b.sharesNeutralWith)?.slot ?? "?"}: the two need a handle tie (or a 2-pole) so both go off together, and must sit on opposite legs.` });
  const ownWanted = live.filter(d => KINDS[d.kind].own && live.length > 1);
  if (ownWanted.length) flags.push({ level: "check", words: `${cap(named(ownWanted))} usually has a circuit of its own; this breaker also feeds ${live.length - 1} other thing${live.length > 2 ? "s" : ""}.` });
  const radiant = devices.filter(d => d.kind === "radiant");
  for (const hp of live.filter(d => d.kind === "heat-pump" && d.mocp && b.amps > d.mocp!)) flags.push({ level: "over", words: `${cap(named([hp]))}: a ${b.amps} A breaker is over the maker's ${hp.mocp} A maximum (MOCP).` });
  if (radiant.length) flags.push({ level: "note", words: "Aztec radiant ceiling panels: disconnected in the Oct 2026 heat-pump job (they were under a provincial disconnect order). Confirm this breaker is off or removed." });
  if (!devices.length) flags.push({ level: "note", words: "Nothing mapped to it yet." });
  return { breaker: b, devices, rooms: [...new Set(devices.map(d => d.room))], count: devices.length, watts: w120 + w240, amps: r1(amps), pct, continuousAmps: r1(continuousAmps), marginW: r0(marginW), flags };
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------- the panel ----------
export function spacesUsed(map: CircuitMap): number { return map.breakers.reduce((a, b) => a + (b.tandem ? b.poles / 2 : b.poles), 0); }
export const spacesFree = (map: CircuitMap) => Math.max(0, map.panel.spaces - spacesUsed(map));

// ---------- the whole house: CEC Rule 8-200(1)(a), single dwelling ----------
export interface LoadLine { label: string; watts: number; how: string }
export interface HouseLoad { lines: LoadLine[]; watts: number; amps: number; serviceA: number; headroomA: number; minimumA: number; note: string[] }

/** Section 62 demand for a dwelling's electric heat (Rule 62-118): the first 10 kW at 100 %, the rest at 75 %. */
export const heatDemand = (w: number) => Math.min(w, 10000) + Math.max(0, w - 10000) * 0.75;

export function houseLoad(map: CircuitMap, extra: Device[] = [], without: string[] = []): HouseLoad {
  const h = map.house, devices = [...map.devices.filter(d => !without.includes(d.id)), ...extra].filter(d => !d.off);
  const by = (c: Counts) => devices.filter(d => KINDS[d.kind].counts === c);
  const lines: LoadLine[] = [], note: string[] = [];
  const area = h.livingM2;
  const basic = 5000 + 1000 * Math.ceil(Math.max(0, area - 90) / 90);
  lines.push({ label: "Basic load", watts: basic, how: `${r0(area)} m² living area: 5,000 W for the first 90 m²${area > 90 ? ` + 1,000 W for each 90 m² (or part) above` : ""} (Rules 8-200(1)(a)(i)–(ii), 8-110). Covers lights, receptacles and appliances of 1,500 W or less.` });
  // Heat: mapped baseboards, or the area estimate while they aren't all mapped. Radiant panels are off (disconnected).
  const boards = by("heat").filter(d => d.kind === "baseboard" || d.kind === "radiant").reduce((a, d) => a + wattsOf(d), 0);
  const estimate = area * h.heatWPerM2;
  const baseboards = h.heatAllMapped ? boards : Math.max(boards, estimate);
  const pump = by("heat").filter(d => d.kind === "heat-pump" || d.kind === "air-handler").reduce((a, d) => a + wattsOf(d), 0);
  const heatW = h.heatPumpInterlocked ? Math.max(baseboards, pump) : baseboards + pump;
  const pumpKnown = by("heat").some(d => d.kind === "heat-pump" && d.mca);
  lines.push({ label: "Electric heat", watts: r0(heatDemand(heatW)), how: `${h.heatAllMapped ? `${kw(boards)} of mapped baseboards` : boards >= estimate ? `${kw(boards)} of mapped baseboards (more than the area estimate)` : `baseboards ${kw(estimate)} estimated at ${h.heatWPerM2} W/m² until they're all mapped (${kw(boards)} mapped so far)`}${pumpKnown ? ` ${h.heatPumpInterlocked ? "or" : "+"} heat pump ${kw(pump)} (MCA × 240 V)` : " + heat pump: not in yet, read its nameplate MCA"}; first 10 kW at 100 %, the rest at 75 % (Rules 8-200(1)(a)(iii), 62-118).${pumpKnown ? ` ${h.heatPumpInterlocked ? "Interlocked, so they never run together: only the larger of the two counts (Rule 8-106)." : "Both count: without an interlock the heat pump and the baseboards can run together. Only an interlock lets the larger alone count (Rule 8-106)."}` : ""}` });
  if (!pumpKnown) note.push("The heat pump (Oct 2026) isn't in the total yet: read the outdoor unit's nameplate MCA. Each 10 A of MCA adds 2.4 kW of heat, about 7.5 A at the service once heat is over 10 kW.");
  const ranges = by("range").map(wattsOf).sort((a, b) => b - a);
  const range = ranges.length ? 6000 + 0.4 * Math.max(0, ranges[0] - 12000) : 0;
  if (ranges.length) lines.push({ label: "Range", watts: r0(range), how: `${kw(ranges[0])} range: 6,000 W, plus 40 % of anything over 12 kW (Rule 8-200(1)(a)(iv)).` });
  const full = by("full").reduce((a, d) => a + wattsOf(d), 0);
  if (full) lines.push({ label: "EV charging, tankless", watts: full, how: "At 100 % (Rule 8-200(1)(a)(v)–(vi)). An EV energy management system can let it share capacity instead." });
  // Rule 8-200(1)(a)(vii): any other load over 1,500 W, at 25 % when there's a range; without one, 100 % up to 6 kW then 25 %.
  const big = devices.filter(d => !["heat", "range", "full"].includes(KINDS[d.kind].counts) && wattsOf(d) > 1500);
  const bigW = big.reduce((a, d) => a + wattsOf(d), 0);
  const extraW = ranges.length ? bigW * 0.25 : Math.min(bigW, 6000) + Math.max(0, bigW - 6000) * 0.25;
  if (big.length) lines.push({ label: "Other loads over 1,500 W", watts: r0(extraW), how: `${big.map(d => `${d.label ?? KINDS[d.kind].label.toLowerCase()} ${kw(wattsOf(d))}`).join(", ")}: ${ranges.length ? "25 % (there's a range)" : "100 % up to 6 kW, then 25 % (no range)"} (Rule 8-200(1)(a)(vii)).` });
  const watts = lines.reduce((a, l) => a + l.watts, 0), amps = watts / 240;
  const minimumA = area >= 80 ? 100 : 60;
  return { lines, watts, amps: r1(amps), serviceA: map.panel.serviceA, headroomA: r1(map.panel.serviceA - amps), minimumA, note };
}

// ---------- what if ----------
export type Proposal = { kind: Kind; room: string; watts?: number; replaces?: string; label?: string };
export interface Candidate { breaker: Breaker; pctAfter: number; marginWAfter: number; sameRoom: boolean; ok: boolean }
export interface WhatIf {
  kind: Kind; watts: number; ownCircuit: boolean;
  /** The new circuit it needs, if it needs one. */
  circuit?: { poles: 1 | 2; amps: number };
  candidates: Candidate[];
  /** For a swap: the circuit of what it replaces. */
  reuse?: { breaker: Breaker; ok: boolean; words: string };
  spaces: { free: number; needed: number; ok: boolean };
  service: { beforeA: number; afterA: number; headroomA: number; ok: boolean };
  words: string[];
}

export function whatIf(map: CircuitMap, p: Proposal): WhatIf {
  const info = KINDS[p.kind], watts = p.watts ?? info.watts, words: string[] = [];
  const dev: Device = { id: "what-if", kind: p.kind, room: p.room, watts, breaker: null, from: "field", label: p.label };
  const old = p.replaces ? map.devices.find(d => d.id === p.replaces) : undefined;
  const before = houseLoad(map), after = houseLoad(map, [dev], old ? [old.id] : []);
  const service = { beforeA: before.amps, afterA: after.amps, headroomA: after.headroomA, ok: after.headroomA >= 0 };
  const own = !!info.own;
  const candidates: Candidate[] = [];
  if (!own) {
    for (const b of map.breakers) {
      if (b.poles !== 1 && info.volts === 120 && !map.devices.some(d => circuitGrouping(map, d).breaker === b.id && KINDS[d.kind].volts === 120)) continue;
      if (info.volts === 240 && b.poles === 1) continue;
      const r = circuitReport(map, b.id)!; if (!r.count) continue;
      const addA = info.volts === 240 || b.poles === 1 ? watts / (b.poles === 1 ? 120 : 240) : watts / 120 / 2;
      if (r.devices.some(d => KINDS[d.kind].own || d.kind === "heat-pump" || d.kind === "baseboard")) continue; // a dedicated or heat circuit takes nothing else
      const pctAfter = (r.amps + addA) / b.amps, marginWAfter = r0((0.8 * b.amps - r.amps - addA) * (b.poles === 1 ? 120 : 240));
      candidates.push({ breaker: b, pctAfter, marginWAfter, sameRoom: r.rooms.includes(p.room), ok: pctAfter <= 0.8 });
    }
    candidates.sort((a, b) => Number(b.ok) - Number(a.ok) || Number(b.sameRoom) - Number(a.sameRoom) || a.pctAfter - b.pctAfter);
  }
  let reuse: WhatIf["reuse"];
  const oldGrouping = old && circuitGrouping(map, old);
  if (old && oldGrouping?.breaker) {
    const b = map.breakers.find(x => x.id === oldGrouping.breaker)!;
    const fits = info.own ? b.poles === info.own.poles : true;
    const slots = `${b.slot}${b.poles === 2 ? `/${b.slot + 2}` : ""}`, what = old.label ?? KINDS[old.kind].label;
    reuse = { breaker: b, ok: fits, words: fits
      ? `It can likely take over breaker ${slots} (${b.amps} A${b.poles === 2 ? " 2-pole" : ""}), which feeds the old one (${what}); the breaker${info.own && info.own.amps && info.own.amps !== b.amps ? ` probably changes to ${info.own.amps} A to match the new nameplate` : " must match the new nameplate"}.`
      : `Breaker ${slots}, which feeds the old one (${what}), is ${b.poles === 2 ? "2-pole 240 V" : "single-pole 120 V"}; the new one wants ${info.volts} V, so that circuit gets reworked or a new one goes in.` };
  }
  const needsNew = own && !(reuse?.ok);
  const needed = needsNew ? info.own!.poles : (!own && !candidates.some(c => c.ok) ? 1 : 0);
  const free = spacesFree(map);
  const spaces = { free, needed, ok: free >= needed };
  const name = p.label ?? info.label.toLowerCase();
  if (own) words.push(reuse?.ok ? reuse.words : `A ${name} wants a circuit of its own: ${info.own!.poles === 2 ? "2-pole, 240 V" : "single-pole, 120 V"}, ${info.own!.amps ? `${info.own!.amps} A` : "sized from its nameplate MCA/MOP"}.${reuse ? ` ${reuse.words}` : ""}`);
  else if (candidates.some(c => c.ok)) { const c = candidates.find(c => c.ok)!; words.push(`Breaker ${c.breaker.slot} (${c.breaker.label || "no label"}, ${c.breaker.amps} A) could take it: ${r0(c.pctAfter * 100)} % of the breaker after, ${c.marginWAfter} W left under 80 %.${c.sameRoom ? " It already serves this room." : ""}`); }
  else if (candidates.length) words.push(`No mapped circuit has room for it under 80 %: it needs a new circuit.`);
  else words.push(`No mapped circuit can take it yet: flip breakers in ${p.room} first. Otherwise it's a new circuit.`);
  if (needed) words.push(spaces.ok ? `The panel has ${free} free space${free === 1 ? "" : "s"}; this takes ${needed}.` : `The panel has ${free} free space${free === 1 ? "" : "s"} and this takes ${needed}: tandem breakers (if the panel allows them), a sub-panel, or the panel replacement the inspection already recommends.`);
  words.push(service.ok
    ? `Service: about ${service.afterA} A of ${map.panel.serviceA} A after (was ${service.beforeA} A), ${service.headroomA} A to spare.${service.headroomA < 10 ? " That's tight." : ""}`
    : `Service: about ${service.afterA} A against ${map.panel.serviceA} A: over. It needs load management (an EVEMS for a charger), a load taken off, or a bigger service.`);
  if (/laundry/i.test(p.room)) words.push("The laundry got new electrical in the Oct 2026 heat-pump job (\"additional electrical & dryer vent\"): map the laundry breakers first; this answer only knows what's mapped.");
  if ((p.kind === "ev-charger" || p.kind === "heat-pump") && !map.devices.some(d => d.kind === "heat-pump" && d.mca)) words.push("The heat pump isn't in the service total until its nameplate MCA is read; read it before deciding on anything big.");
  return { kind: p.kind, watts, ownCircuit: own, ...(needsNew ? { circuit: info.own! } : {}), candidates, ...(reuse ? { reuse } : {}), spaces, service, words };
}

/** The laundry in the model, or where it most likely is. */
export function findLaundry(rooms: { name: string }[]): { room: string | null; words: string } {
  const r = rooms.find(x => /laundry|utility|mud/i.test(x.name));
  return r ? { room: r.name, words: `The laundry is in the model: ${r.name}.` } : { room: null, words: "The model has no laundry room. In a 1983 rancher it's most likely off the garage or the hall by the bedrooms: tap the plan to place the washer and dryer." };
}

// ---------- keeping it ----------
export const STORAGE_KEY = "chester-circuits-v1";
export function parseMap(text: string): CircuitMap {
  const j = JSON.parse(text);
  const m = j?.app === "519-chester-circuits" ? j : j?.circuits?.app === "519-chester-circuits" ? j.circuits : null;
  if (!m || !Array.isArray(m.breakers) || !Array.isArray(m.devices) || !m.panel) throw new Error("That file isn't a 519 Chester circuit map.");
  if (m.observations !== undefined && (!Array.isArray(m.observations) || m.observations.some((o: Partial<BreakerObservation> | null) =>
    !o || typeof o.deviceId !== "string" || typeof o.breakerId !== "string" || (o.reading !== "dead" && o.reading !== "live")
    || typeof o.observedAt !== "string" || !Number.isFinite(Date.parse(o.observedAt))))) {
    throw new Error("The circuit observation records are invalid.");
  }
  return m as CircuitMap;
}
export const stampMap = (m: CircuitMap): CircuitMap => ({ ...m, savedAt: new Date().toISOString() });

let seq = 0;
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(seq++).toString(36)}`;

// ---------- what's known before anyone flips a breaker ----------
/**
 * From the inspection report (Sept 2026), the Oct 2026 heat-pump job and the kitchen twin
 * (CHESTER-REAL/model/kitchen/chester-kitchen.model.json, positions in metres). Every device starts "not mapped yet".
 */
export function seedMap(rooms: { name: string; centre: Point }[], livingM2: number): CircuitMap {
  const at = (room: string, dx = 0, dy = 0): Point | undefined => { const r = rooms.find(x => x.name === room); return r ? { x: r.centre.x + dx, y: r.centre.y + dy } : undefined; };
  const K = "Family / kitchen", L = findLaundry(rooms).room ?? "Laundry", G = "Garage";
  const d = (id: string, kind: Kind, room: string, a: Point | undefined, from: Device["from"], extra: Partial<Device> = {}): Device => ({ id, kind, room, ...(a ? { at: a } : {}), breaker: null, from, ...extra });
  const devices: Device[] = [
    // The kitchen twin's devices (11 Dec), at their model positions.
    d("k-e-r1", "counter", K, { x: 13.911, y: 15.886 }, "model", { label: "Counter receptacle left of the range", heightIn: 44, note: "E-R1 in the kitchen twin" }),
    d("k-e-r2", "counter", K, { x: 13.911, y: 14.540 }, "model", { label: "Counter receptacle, range–fridge", heightIn: 44, note: "E-R2" }),
    d("k-sink-recep", "counter", K, { x: 12.0, y: 16.55 }, "report", { label: "Sink-wall counter receptacle", heightIn: 44, note: "The inspection found no GFCI at the sink counter. Spot is a guess: move it." }),
    d("k-e-box-nw", "box", K, { x: 11.003, y: 16.593 }, "model", { label: "Open box, no cover plate", note: "E-BOX-NW: open wiring, make safe" }),
    d("k-e-sw-pocket", "switch", K, { x: 10.760, y: 13.518 }, "model", { label: "Switch by the pocket door", note: "E-SW-POCKET: no cover plate" }),
    d("k-dw", "dishwasher", K, { x: 10.846, y: 15.911 }, "model", { label: "Dishwasher (hardwired box)", note: "E-JB-DW: a built-in DW ran here in Sept 2026; dedicated circuit unknown" }),
    d("k-range", "range", K, { x: 13.581, y: 15.404 }, "model", { label: "Range, 30 in electric", note: "K-RANGE: read the nameplate kW" }),
    d("k-fridge", "fridge", K, { x: 13.527, y: 14.032 }, "model", { label: "Fridge", note: "K-FRIDGE" }),
    d("k-hood", "hood", K, { x: 13.686, y: 15.404 }, "model", { label: "Range hood", note: "K-HOOD" }),
    d("k-light", "light", K, { x: 12.364, y: 15.111 }, "model", { label: "Luminous ceiling (fluorescent)", watts: 160, note: "K-LIGHT" }),
    // The laundry: an electric dryer (240 V in the report) and the washer; new electrical in Oct 2026, unmapped.
    d("l-dryer", "dryer", L, at(L, 0.5, 0.3), "report", { label: "Dryer, electric 240 V", note: "Report: Kenmore, 240 V. Laundry electrical redone Oct 2026: map it." }),
    d("l-washer", "washer", L, at(L, -0.5, 0.3), "report", { label: "Washer", note: "Report: GE" }),
    // The garage: the panel lives here, with the water heater.
    d("g-wh", "water-heater", G, at(G, -1.6, 1.4), "report", { label: "Water heater, 182 L tank", note: "2022. Read the element watts (often 3,000 W)." }),
    d("g-opener", "opener", G, at(G, 0, -1.2), "report", { label: "Garage door opener" }),
    d("g-light", "light", G, at(G, 0.8, 0), "report", { label: "Garage ceiling light", note: "Not working at inspection" }),
    d("e-light-1", "light", "Entry / hall", at("Entry / hall", -0.4, 0), "report", { label: "Entry ceiling light", note: "Not working at inspection" }),
    d("e-light-2", "light", "Entry / hall", at("Entry / hall", 0.4, 0), "report", { label: "Entry ceiling light", note: "Not working at inspection" }),
    d("ld-floorheat", "baseboard", "Living / dining", at("Living / dining", 0, -1.5), "report", { label: "Floor-register heater", off: true, note: "Not working at inspection (Sept 2026); no baseboard or electric resistance heat left (Mike, Dec 2026)" }),
    // The Oct 2026 heat-pump job.
    // Moovair submittal / install manual (CHESTER-HEATPUMP-SPECS.md): 208–230 V 1-phase, MCA 30.5 A, MOCP 35 A. The two
    // ducted indoor units take their power from the outdoor unit, so they get no circuit of their own.
    d("hp-outdoor", "heat-pump", "Outside", undefined, "hvac", { label: "Heat pump outdoor unit MXHSA3652AV1", mca: 30.5, mocp: 35, note: "3 ton multi-zone, Oct 2026, wired to the garage panel through an outdoor disconnect and surge protector. 208–230 V 1-phase; MCA 30.5 A, MOCP 35 A (Moovair submittal / install manual). Breaker not yet seen on site: 35 A max per maker; confirm breaker. The two ducted indoor units are fed from this unit: no separate circuit." }),
    d("hp-radiant", "radiant", K, at(K, 1.2, -1.2), "report", { label: "Aztec radiant ceiling panels", off: true, note: "Disconnected Oct 2026 in the heat-pump job: confirm the breakers are off or removed." }),
  ];
  return {
    app: "519-chester-circuits", version: 1, savedAt: new Date().toISOString(),
    panel: { make: "Federal Pioneer Stab-Lok", location: "Garage, inside wall", mainA: 125, serviceA: 125, spaces: 24, system: "120/240 V single-phase, overhead", note: "Service size estimated from the main breaker (inspection, Sept 2026); the report recommends an electrician evaluate it, likely replace. Count the spaces. A grey box by the meter outside is still unidentified." },
    breakers: [], devices,
    // Mike, 11 Dec 2026: no baseboard heating left in the house. Heat is the heat pump (and the wood stove).
    house: { livingM2: r1(livingM2), heatWPerM2: 0, heatAllMapped: true, heatPumpInterlocked: false },
  };
}
