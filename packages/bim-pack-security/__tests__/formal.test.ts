/** @jest-environment node */
import {
  abstractCounter, abstractEgress, emitSafetyTla, exploreStates, MAX_STATES, type AbstractMachine,
} from "@permitzip/bim-pack-security";

test("counts labelled self-loops and parallel labels independently of discovery order", () => {
  // At 0 and 1 there are hold, increment, reset. At 2 there are hold and reset.
  const expected = {
    complete: true, states: 3, labelledEdges: 8,
    properties: [{ id: "within_bounds", status: "pass", violations: 0 }],
  };
  expect(exploreStates(abstractCounter, 3)).toEqual(expected);
  expect(exploreStates({ ...abstractCounter, events: [...abstractCounter.events].reverse() }, 3)).toEqual(expected);
  expect(() => exploreStates({ ...abstractCounter, events: ["same", "same"] })).toThrow(/unique/);
});

test("retains a known failure and reports unproved properties when capped", () => {
  const model: AbstractMachine<number> = {
    ...abstractCounter,
    invariants: [...abstractCounter.invariants, { id: "zero_only", holds: n => n === 0 }],
  };
  expect(exploreStates(model, 2)).toEqual({
    // All three edges at zero, followed by the first (hold) edge at one.
    complete: false, reason: "state_limit", states: 2, labelledEdges: 4,
    properties: [
      { id: "within_bounds", status: "unknown", violations: 0 },
      { id: "zero_only", status: "fail", violations: 1 },
    ],
  });
  expect(exploreStates(model).properties[1]).toEqual({ id: "zero_only", status: "fail", violations: 2 });
});

test("retains at most 50,000 states even for an unbounded counter", () => {
  const model: AbstractMachine<number> = { initial: 0, events: ["count"], step: n => n + 1, invariants: [] };
  expect(MAX_STATES).toBe(50_000);
  expect(exploreStates(model)).toMatchObject({ complete: false, reason: "state_limit", states: 50_000, labelledEdges: 49_999 });
  for (const cap of [0, -1, 1.5, Infinity, NaN, 50_001]) expect(() => exploreStates(model, cap)).toThrow(RangeError);
});

test("an enabled-action property reads the transition function of the machine under test", () => {
  const model: AbstractMachine<number> = {
    ...abstractCounter, invariants: [{ id: "can_increment", holds: (n, step) => step(n, "increment") !== undefined }],
  };
  expect(exploreStates(model).properties).toEqual([{ id: "can_increment", status: "fail", violations: 1 }]);
});

test("every abstract mode handles a fault, and confirmed motion and fault rest are both reachable", () => {
  expect(exploreStates(abstractEgress)).toEqual({
    complete: true, states: 4, labelledEdges: 13,
    properties: [
      { id: "free_egress", status: "pass", violations: 0 },
      { id: "release_before_motion", status: "pass", violations: 0 },
      { id: "fault_rest", status: "pass", violations: 0 },
      { id: "fault_response", status: "pass", violations: 0 },
    ],
  });
  for (const mode of ["ready", "confirmed", "moving", "fault"] as const) {
    expect(abstractEgress.step(mode, "fault")).toBe("fault");
  }
  expect(abstractEgress.step("confirmed", "cycle")).toBe("moving");
});

test.each(["counter", "egress"] as const)("emits a named TLA+ module and matching invariants for %s", fixture => {
  const { moduleName, tla, cfg } = emitSafetyTla(fixture);
  expect(tla).toContain("MODULE " + moduleName);
  expect(cfg).toContain("INIT Init");
  expect(cfg).toContain("NEXT Next");
  for (const line of cfg.split("\n").filter(line => line.startsWith("INVARIANT "))) {
    expect(tla).toContain(line.slice(10) + " ==");
  }
});
