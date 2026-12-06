/** @jest-environment node */
import { mag1Spec, MAG1_DESIGN, type Mag1State } from "../src/models/mag1";

function walk(names: readonly string[]) {
  const spec = mag1Spec(MAG1_DESIGN);
  const action = (name: string) => {
    const found = spec.actions.find((a) => a.name === name);
    if (!found) throw new Error(`unknown action: ${name}`);
    return found;
  };
  const states: Mag1State[] = [spec.init[0]!];
  for (const name of names) {
    const next = action(name).next(states[states.length - 1]!);
    expect(next.length).toBeGreaterThan(0);
    states.push(next[0]!);
  }
  const broken = states.map((s) =>
    spec.invariants.filter((inv) => !inv.holds(s)).map((inv) => inv.name));
  return { spec, states, action, broken };
}

it("records the zero-Tick loss of the button hold over total DC loss", () => {
  const names = [
    "PressExit", "ReleaseExit", "MainLoss", "BatteryLoss", "MainReturn",
  ];
  const p = walk(names);
  expect(names).not.toContain("Tick");
  expect(p.states.map((s) => s.buttonLeft)).toEqual([0, 60, 60, 60, 0, 0]);
  expect(p.broken).toEqual(p.states.map(() => []));
  const last = p.states[p.states.length - 1]!;
  expect(last.doorClosed).toBe(true);
  expect(p.action("ManualOpen").next(last)).toHaveLength(0);
});

it("permits no detection while every nominal invariant still holds", () => {
  const p = walk(["Tick", "Tick"]);
  expect(p.states[2]).toEqual(p.states[0]);
  expect(p.broken).toEqual([[], [], []]);
  expect(p.action("ManualOpen").next(p.states[2]!)).toHaveLength(0);
  expect(p.action("ExitByButton").next(p.states[2]!).length)
    .toBeGreaterThan(0);
});

it("keeps fire release after alarm clear until a separate reset", () => {
  const p = walk(["FireOn", "FireOff", "FireReset"]);
  expect(p.action("FireReset").next(p.states[1]!)).toHaveLength(0);
  expect(p.states[2]!.fireLatch).toBe(true);
  expect(p.action("ManualOpen").next(p.states[2]!).length)
    .toBeGreaterThan(0);
  expect(p.states[3]!.fireLatch).toBe(false);
  expect(p.action("ManualOpen").next(p.states[3]!)).toHaveLength(0);
  expect(p.broken).toEqual([[], [], [], []]);
});
