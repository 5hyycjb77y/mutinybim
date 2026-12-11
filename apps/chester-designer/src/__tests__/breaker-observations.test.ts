import { circuitGrouping, circuitReport, houseLoad, parseMap, recordObservation, stampMap, type CircuitMap } from "../circuits";

function small(): CircuitMap {
  return {
    app: "519-chester-circuits", version: 1, savedAt: "2026-01-02T03:04:05.000Z",
    panel: { make: "Test", location: "", mainA: 100, serviceA: 100, spaces: 8, system: "", note: "" },
    breakers: [
      { id: "b1", slot: 1, poles: 1, amps: 15, label: "A", kind: "standard" },
      { id: "b2", slot: 2, poles: 1, amps: 15, label: "B", kind: "standard" },
    ],
    devices: [
      { id: "c1", kind: "counter", room: "Kitchen", breaker: "b1", from: "model" },
      { id: "c2", kind: "counter", room: "Kitchen", breaker: "b1", from: "model" },
      { id: "mw", kind: "microwave", room: "Kitchen", breaker: "b1", from: "model", watts: 1200 },
      { id: "r1", kind: "receptacle", room: "Room A", breaker: "b2", from: "model" },
      { id: "r2", kind: "receptacle", room: "Room A", breaker: "b2", from: "model" },
      { id: "l1", kind: "light", room: "Room A", breaker: "b2", from: "model" },
    ],
    house: { livingM2: 120, heatWPerM2: 100, heatAllMapped: true, heatPumpInterlocked: false },
  };
}

describe("dated breaker observations", () => {
  const observedAt = "2026-01-02T03:04:05.000Z";

  test("moves only the observed circuit load, retaining the original assumption and house inputs", () => {
    const map = small();
    const before = houseLoad(map);
    recordObservation(map, "mw", "b2", "dead", observedAt);
    expect(circuitReport(map, "b1")!.watts).toBe(360);
    expect(circuitReport(map, "b2")!.watts).toBe(1620);
    expect(houseLoad(map)).toEqual(before);
    expect(circuitGrouping(map, map.devices.find(d => d.id === "mw")!)).toEqual({ breaker: "b2", guessed: "b1", basis: "observed" });
    const saved = parseMap(JSON.stringify(stampMap(map)));
    expect(saved.observations).toEqual([{ breakerId: "b2", deviceId: "mw", reading: "dead", observedAt }]);
    expect(saved.devices.find(d => d.id === "mw")!.breaker).toBe("b1");
  });

  test("still powered disproves an assumption but cannot assign a different breaker", () => {
    const map = small(), device = map.devices[0];
    recordObservation(map, device.id, "b1", "live", observedAt);
    expect(circuitGrouping(map, device)).toEqual({ breaker: null, guessed: "b1", basis: "unknown" });
    expect(circuitReport(map, "b1")!.devices.map(d => d.id)).not.toContain(device.id);
  });

  test("multiple reported outages are unresolved until the observation is corrected", () => {
    const map = small(), device = map.devices[0];
    recordObservation(map, device.id, "b1", "dead", observedAt);
    recordObservation(map, device.id, "b2", "dead", observedAt);
    expect(circuitGrouping(map, device).basis).toBe("conflict");
    expect([circuitReport(map, "b1"), circuitReport(map, "b2")].flatMap(r => r!.devices)).not.toContain(device);
    recordObservation(map, device.id, "b1", null);
    expect(circuitGrouping(map, device).breaker).toBe("b2");
  });

  test("planning flags reflect mapped circuits without asserting wiring or protection", () => {
    const map = small(), device = map.devices[0];
    device.watts = 2500;
    recordObservation(map, device.id, "b1", "dead", observedAt);
    const flags = circuitReport(map, "b1")!.flags.map(f => f.words).join("\n");
    expect(flags).toMatch(/Over its breaker/);
    expect(flags).toMatch(/Counter receptacle configuration is not verified/);
    expect(flags).toMatch(/GFCI protection not verified/);
    expect(flags).toMatch(/does not identify wiring, protection, or safe isolation/);
  });

  test("rejects malformed imported observations but keeps compatible maps", () => {
    expect(() => parseMap(JSON.stringify({ ...small(), observations: [{ deviceId: "c1", breakerId: "b1", reading: "dead", observedAt: "yesterday" }] }))).toThrow(/invalid/);
    expect(parseMap(JSON.stringify(small())).observations).toBeUndefined();
  });
});
