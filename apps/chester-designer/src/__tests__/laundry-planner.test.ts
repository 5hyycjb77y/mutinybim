import { recordObservation, type CircuitMap } from "../circuits";
import { estimateVent, LAUNDRY_DEFAULTS, planLaundry } from "../laundry-planner";

function fixture(): CircuitMap {
  return {
    app: "519-chester-circuits", version: 1, savedAt: "2026-01-02T03:04:05.000Z",
    panel: { make: "Fixture", location: "", mainA: 100, serviceA: 100, spaces: 6, system: "", note: "" },
    breakers: [
      { id: "a", slot: 1, poles: 1, amps: 20, label: "A", kind: "standard" },
      { id: "b", slot: 2, poles: 2, amps: 30, label: "B", kind: "standard" },
    ],
    devices: [
      { id: "w", kind: "washer", room: "Laundry", from: "model", breaker: "a" },
      { id: "d", kind: "dryer", room: "Laundry", from: "model", breaker: null },
    ],
    house: { livingM2: 90, heatWPerM2: 0, heatAllMapped: true, heatPumpInterlocked: false },
  };
}

test("vent equivalent length uses entered deductions with equality within the comparison", () => {
  const route = { ...LAUNDRY_DEFAULTS, ventMode: "ducted" as const, straightFt: 25, elbows90: 2 };
  expect(estimateVent(route)).toEqual({ state: "estimated", equivalentFt: 35, maximumFt: 35, exceedsEnteredLimit: false });
  expect(estimateVent({ ...route, penaltyFt: 6 })).toEqual({ state: "estimated", equivalentFt: 37, maximumFt: 35, exceedsEnteredLimit: true });
});

test("missing and invalid inputs do not produce an optimistic estimate", () => {
  const route = { ...LAUNDRY_DEFAULTS, ventMode: "ducted" as const, straightFt: 10 };
  expect(estimateVent(route).state).toBe("unknown");
  expect(estimateVent({ ...route, elbows90: 0.5 }).state).toBe("unknown");
  expect(estimateVent({ ...route, elbows90: 0, maximumFt: 0 }).state).toBe("unknown");
  expect(estimateVent({ ...route, elbows90: 0, penaltyFt: -1 }).state).toBe("unknown");
  expect(estimateVent({ ...route, ventMode: "ventless-model" }).state).toBe("ventless-model");
});

test("uses observed association first, distinguishes assumed and unknown, never overwrites the map", () => {
  const map = fixture();
  let p = planLaundry(map, "Laundry", LAUNDRY_DEFAULTS);
  expect(p.appliances.map(a => a.source)).toEqual(["assumed", "unknown"]);
  expect(p.positionsIfBothNew).toBe(3);
  recordObservation(map, "d", "b", "dead", "2026-01-02T03:04:05.000Z");
  p = planLaundry(map, "Laundry", LAUNDRY_DEFAULTS);
  expect(p.appliances.map(a => a.source)).toEqual(["assumed", "observed"]);
  expect(p.appliances[1]?.breaker?.id).toBe("b");
  expect(map.devices[1]?.breaker).toBe(null);
  recordObservation(map, "d", "a", "dead", "2026-01-02T03:05:05.000Z");
  p = planLaundry(map, "Laundry", LAUNDRY_DEFAULTS);
  expect(p.appliances[1]?.source).toBe("conflict");
  expect(p.appliances[1]?.breaker).toBeUndefined();
});

test("panel arithmetic reports shortage, a count only, or invalid inventory", () => {
  const map = fixture();
  expect(planLaundry(map, "Laundry", LAUNDRY_DEFAULTS).panel).toEqual({ state: "count-only", unlisted: 3 });
  map.panel.spaces = 5;
  expect(planLaundry(map, "Laundry", LAUNDRY_DEFAULTS).panel).toEqual({ state: "short-on-paper", unlisted: 2 });
  expect(planLaundry(map, "Laundry", { ...LAUNDRY_DEFAULTS, dryer: "dryer-hp-120" }).panel).toEqual({ state: "count-only", unlisted: 2 });
  map.breakers[0]!.slot = 2;
  expect(planLaundry(map, "Laundry", LAUNDRY_DEFAULTS).panel).toEqual({ state: "unknown" });
});

test("reuses the dwelling estimate, with a replacement scenario only for an identified room", () => {
  const map = fixture();
  const p = planLaundry(map, "Laundry", { ...LAUNDRY_DEFAULTS, dryer: "dryer-hp-120", layout: "stacked" });
  expect(p.baseline.watts).toBe(10000);
  expect(p.projected?.watts).toBe(5000);
  expect(planLaundry(map, null, LAUNDRY_DEFAULTS).projected).toBe(null);
  map.devices.push({ ...map.devices[1]!, id: "d2" });
  expect(planLaundry(map, "Laundry", LAUNDRY_DEFAULTS).projected).toBe(null);
});
