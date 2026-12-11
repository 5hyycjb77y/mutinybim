// Circuits: the per-circuit 80 % rule, the CEC 8-200 house load (worked example), what-ifs, and keeping the map.
import { KINDS, circuitReport, findLaundry, heatDemand, houseLoad, parseMap, seedMap, spacesFree, stampMap, whatIf, type CircuitMap, type Device } from "../circuits";
import { circuitCommands } from "../circuits-model";

const ROOMS = [["Family / kitchen", 9.76, 14.7], ["Laundry", 5.3, 7.46], ["Garage", 3.06, 3.28], ["Entry / hall", 5.87, 9.74], ["Living / dining", 11.4, 9.6], ["Bedroom", 1.67, 9.79]]
  .map(([name, x, y]) => ({ name: name as string, centre: { x: x as number, y: y as number } }));
const dev = (id: string, kind: Device["kind"], room: string, breaker: string | null, extra: Partial<Device> = {}): Device => ({ id, kind, room, breaker, from: "field", ...extra });

/** A small made-up house: 120 m², range 12 kW, dryer 5 kW, tank 3 kW, 8 kW of baseboards (all mapped), no heat pump. */
function small(): CircuitMap {
  return {
    app: "519-chester-circuits", version: 1, savedAt: "2026-12-11T00:00:00.000Z",
    panel: { make: "Test", location: "Garage", mainA: 100, serviceA: 100, spaces: 8, system: "120/240", note: "" },
    breakers: [
      { id: "b1", slot: 1, poles: 1, amps: 15, label: "Kitchen plugs", kind: "standard" },
      { id: "b2", slot: 2, poles: 1, amps: 15, label: "Bedroom", kind: "standard" },
      { id: "b3", slot: 3, poles: 2, amps: 30, label: "Dryer", kind: "standard" },
      { id: "b4", slot: 4, poles: 2, amps: 20, label: "Heat", kind: "standard" },
    ],
    devices: [
      dev("c1", "counter", "Family / kitchen", "b1"), dev("c2", "counter", "Family / kitchen", "b1"),
      dev("mw", "microwave", "Family / kitchen", "b1", { watts: 1200 }),
      dev("r1", "receptacle", "Bedroom", "b2"), dev("r2", "receptacle", "Bedroom", "b2"), dev("l1", "light", "Bedroom", "b2"),
      dev("dry", "dryer", "Laundry", "b3"),
      dev("bb1", "baseboard", "Bedroom", "b4", { watts: 2000 }), dev("bb2", "baseboard", "Living / dining", "b4", { watts: 1500 }),
      dev("bb3", "baseboard", "Family / kitchen", null, { watts: 4500 }),
      dev("rng", "range", "Family / kitchen", null), dev("wh", "water-heater", "Garage", null),
    ],
    house: { livingM2: 120, heatWPerM2: 100, heatAllMapped: true, heatPumpInterlocked: false },
  };
}

describe("one circuit", () => {
  test("watts, amps and the % of the breaker, with the 80 % margin", () => {
    const r = circuitReport(small(), "b1")!;
    expect(r.watts).toBe(180 + 180 + 1200);
    expect(r.amps).toBe(13);                      // 1,560 W / 120 V
    expect(Math.round(r.pct * 100)).toBe(87);     // of 15 A
    expect(r.marginW).toBe(0);
    expect(r.flags.map(f => f.words).join(" ")).toMatch(/Above 80 %/);
    expect(r.flags.some(f => /counter receptacles on a single 15 A/.test(f.words))).toBe(true);
    expect(r.flags.some(f => /No GFCI/.test(f.words))).toBe(true);
    expect(r.flags.some(f => /microwave usually has a circuit of its own/i.test(f.words))).toBe(true);
  });
  test("a 2-pole heat circuit: 3.5 kW at 240 V is 14.6 A (73 %, fine); add 500 W and it's over 80 % for a continuous load", () => {
    const m = small(), r = circuitReport(m, "b4")!;
    expect(r.amps).toBeCloseTo(14.6, 1);
    expect(r.continuousAmps).toBeCloseTo(14.6, 1);
    expect(r.flags.some(f => /8-104/.test(f.words))).toBe(false);
    m.devices.push(dev("bb4", "baseboard", "Bedroom", "b4", { watts: 500 }));
    expect(circuitReport(m, "b4")!.flags.some(f => f.level === "over" && /8-104/.test(f.words))).toBe(true);
  });
  test("bedroom outlets without AFCI are a check, not a verdict; a GFCI breaker clears the GFCI check", () => {
    const m = small();
    expect(circuitReport(m, "b2")!.flags.find(f => /AFCI/.test(f.words))?.level).toBe("check");
    m.breakers[0].kind = "gfci";
    expect(circuitReport(m, "b1")!.flags.some(f => /No GFCI/.test(f.words))).toBe(false);
  });
  test("120 V outlets on a 2-pole breaker are flagged as a shared neutral", () => {
    const m = small(); m.devices.push(dev("x", "receptacle", "Laundry", "b3"));
    expect(circuitReport(m, "b3")!.flags.some(f => /shared neutral/.test(f.words))).toBe(true);
  });
  test("free spaces count poles, tandems as half", () => {
    const m = small(); expect(spacesFree(m)).toBe(8 - 6);
    m.breakers[1].tandem = true; expect(spacesFree(m)).toBe(2.5);
  });
});

describe("the whole house, CEC Rule 8-200(1)(a)", () => {
  test("worked example: 120 m², 8 kW heat, 12 kW range, 5 kW dryer, 3 kW tank = 22,000 W, 91.7 A", () => {
    // basic 5,000 + 1,000 (30 m² over 90) = 6,000; heat 8,000 (under 10 kW, 100 %); range 6,000; extras (5,000 + 3,000) × 25 % = 2,000.
    const h = houseLoad(small());
    expect(h.lines.map(l => [l.label, l.watts])).toEqual([["Basic load", 6000], ["Electric heat", 8000], ["Range", 6000], ["Other loads over 1,500 W", 2000]]);
    expect(h.watts).toBe(22000);
    expect(h.amps).toBe(91.7);
    expect(h.headroomA).toBe(8.3);
    expect(h.minimumA).toBe(100);
  });
  test("heat over 10 kW: the rest at 75 %; a 14 kW range adds 40 % of 2 kW", () => {
    expect(heatDemand(14000)).toBe(13000);
    const m = small(); m.devices.find(d => d.id === "rng")!.watts = 14000;
    expect(houseLoad(m).lines.find(l => l.label === "Range")!.watts).toBe(6800);
  });
  test("no range: extras at 100 % up to 6 kW, then 25 %", () => {
    const m = small(); m.devices = m.devices.filter(d => d.kind !== "range");
    expect(houseLoad(m).lines.find(l => /Other/.test(l.label))!.watts).toBe(6000 + 2000 * 0.25);
  });
  test("unmapped baseboards: the area estimate until they're all mapped; off devices and an unread heat pump count nothing", () => {
    const m = small(); m.house.heatAllMapped = false;
    expect(houseLoad(m).lines.find(l => l.label === "Electric heat")!.watts).toBe(heatDemand(12000));
    m.devices.push(dev("hp", "heat-pump", "Outside", null), dev("az", "radiant", "Bedroom", null, { off: true, watts: 5000 }));
    expect(houseLoad(m).lines.find(l => l.label === "Electric heat")!.watts).toBe(heatDemand(12000));
    expect(houseLoad(m).note.join(" ")).toMatch(/nameplate MCA/);
    m.devices.find(d => d.id === "hp")!.mca = 20;                       // 20 A × 240 V = 4.8 kW
    expect(houseLoad(m).lines.find(l => l.label === "Electric heat")!.watts).toBe(heatDemand(16800));
    m.house.heatPumpInterlocked = true;
    expect(houseLoad(m).lines.find(l => l.label === "Electric heat")!.watts).toBe(heatDemand(12000));
  });
});

describe("what if", () => {
  test("a new bedroom receptacle goes on the bedroom circuit, with its margin", () => {
    const w = whatIf(small(), { kind: "receptacle", room: "Bedroom" });
    expect(w.ownCircuit).toBe(false);
    expect(w.candidates[0].breaker.id).toBe("b2");
    expect(w.candidates[0].sameRoom).toBe(true);
    expect(w.candidates[0].marginWAfter).toBe(1440 - 600);
    expect(w.words[0]).toMatch(/^Breaker 2 .* could take it/);
  });
  test("an EV charger needs a 40 A 2-pole and pushes the service over", () => {
    const w = whatIf(small(), { kind: "ev-charger", room: "Garage" });
    expect(w.circuit).toEqual({ poles: 2, amps: 40 });
    expect(w.spaces).toEqual({ free: 2, needed: 2, ok: true });
    expect(w.service.afterA).toBe(123.7);          // 22,000 + 7,680 = 29,680 W
    expect(w.service.ok).toBe(false);
    expect(w.words.join(" ")).toMatch(/EVEMS/);
  });
  test("laundry: a 240 V heat-pump dryer swapped for the electric one reuses its 2-pole circuit and frees service", () => {
    const w = whatIf(small(), { kind: "dryer-hp-240", room: "Laundry", replaces: "dry" });
    expect(w.reuse?.ok).toBe(true);
    expect(w.circuit).toBeUndefined();
    expect(w.spaces.needed).toBe(0);
    expect(w.service.afterA).toBeLessThan(w.service.beforeA);    // 5 kW × 25 % out, 2 kW × 25 % in
    expect(w.words.join(" ")).toMatch(/Oct 2026/);
  });
  test("a 120 V heat-pump dryer can't reuse the 240 V circuit; a full panel says so", () => {
    const m = small(); m.panel.spaces = 6;
    const w = whatIf(m, { kind: "dryer-hp-120", room: "Laundry", replaces: "dry" });
    expect(w.reuse?.ok).toBe(false);
    expect(w.circuit).toEqual({ poles: 1, amps: 15 });
    expect(w.spaces.ok).toBe(false);
    expect(w.words.join(" ")).toMatch(/panel replacement/);
  });
  test("a dishwasher wants its own circuit", () => {
    expect(whatIf(small(), { kind: "dishwasher", room: "Family / kitchen" }).circuit).toEqual(KINDS.dishwasher.own);
  });
});

describe("Chester's seed and keeping the map", () => {
  test("seeded from the report, the heat-pump job and the kitchen twin, all unmapped; radiant panels off", () => {
    const m = seedMap(ROOMS, 133.5);
    expect(m.panel).toMatchObject({ make: "Federal Pioneer Stab-Lok", mainA: 125, serviceA: 125 });
    expect(m.devices.every(d => d.breaker === null)).toBe(true);
    expect(m.devices.filter(d => d.from === "model").length).toBe(9);
    expect(m.devices.find(d => d.kind === "radiant")!.off).toBe(true);
    // The maker's numbers (Moovair submittal / install manual); the breaker itself not yet seen on site.
    const hp = m.devices.find(d => d.kind === "heat-pump")!;
    expect(hp).toMatchObject({ mca: 30.5, mocp: 35, breaker: null });
    expect(hp.note).toMatch(/35 A max per maker; confirm breaker/);
    expect(hp.note).toMatch(/fed from this unit: no separate circuit/);
    expect(m.devices.filter(d => d.kind === "air-handler")).toHaveLength(0);
    expect(findLaundry(ROOMS).room).toBe("Laundry");
    expect(findLaundry([{ name: "Garage" }]).room).toBeNull();
  });
  test("Chester's design estimate today: 6 kW basic, 13.35 kW baseboards + the 7.32 kW heat pump, range, dryer + tank", () => {
    const m = seedMap(ROOMS, 133.5), h = houseLoad(m);
    // Not interlocked: both count. 13,350 + 30.5 A × 240 V = 20,670 W of heat; 10 kW at 100 %, the rest at 75 %.
    expect(h.lines.find(l => l.label === "Electric heat")!.watts).toBe(18003);
    expect(h.watts).toBe(6000 + 18003 + 6000 + 2000);
    expect(h.amps).toBe(133.3);
    expect(h.headroomA).toBeLessThan(0);
    expect(h.lines.find(l => l.label === "Electric heat")!.how).toMatch(/Both count: without an interlock/);
    expect(h.note.join(" ")).not.toMatch(/isn't in the total yet/);
    // Interlocked: only the larger (the baseboards' 13.35 kW) counts.
    m.house.heatPumpInterlocked = true;
    expect(houseLoad(m).amps).toBe(110.5);
    expect(houseLoad(m).lines.find(l => l.label === "Electric heat")!.how).toMatch(/only the larger of the two counts/);
  });
  test("a heat-pump breaker over the maker's maximum is flagged", () => {
    const m = seedMap(ROOMS, 133.5);
    m.breakers.push({ id: "hp40", slot: 9, poles: 2, amps: 40, label: "Heat pump", kind: "standard" }, { id: "hp35", slot: 11, poles: 2, amps: 35, label: "Heat pump", kind: "standard" });
    m.devices.find(d => d.kind === "heat-pump")!.breaker = "hp40";
    expect(circuitReport(m, "hp40")!.flags.map(f => f.words).join(" ")).toMatch(/40 A breaker is over the maker's 35 A maximum/);
    m.devices.find(d => d.kind === "heat-pump")!.breaker = "hp35";
    expect(circuitReport(m, "hp35")!.flags.some(f => /MOCP/.test(f.words))).toBe(false);
  });
  test("round trip: JSON out, JSON in, also from inside a note for Mike", () => {
    const m = stampMap(seedMap(ROOMS, 133.5)); m.breakers.push({ id: "b1", slot: 1, poles: 1, amps: 15, label: "Kitchen", kind: "standard" }); m.devices[0].breaker = "b1";
    expect(parseMap(JSON.stringify(m))).toEqual(m);
    expect(parseMap(JSON.stringify({ app: "519-chester-designer", note: { text: "hi" }, circuits: m }))).toEqual(m);
    expect(() => parseMap("{\"elements\":{}}")).toThrow(/isn't a 519 Chester circuit map/);
  });
  test("as Mutiny commands: one panel, a part per device, a branch circuit per mapped breaker", () => {
    const m = small();
    const b = circuitCommands(m, "lvl", { x: 1, y: 1 }, { x: 0, y: 0 });
    const links = b.commands.filter((c: any) => c.type === "create_service_link") as any[];
    expect(b.commands.filter((c: any) => c.type === "place_part").length).toBe(1 + m.devices.length);
    expect(links.map(l => [l.positions, l.electrical.ratingA, l.members.length])).toEqual([[[1], 15, 3], [[2], 15, 3], [[3, 5], 30, 1], [[4, 6], 20, 2]]);
  });
});
