/** @jest-environment node */
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import type { ModelState } from "@permitzip/bim-kernel";
import { checkDoor, RULE_IDS } from "../src";
import {
  apply, detailerSet, door, emptyModel, level,
  saveDetailing, saveSet, setValues, wall, withElement,
} from "./helpers/model";

const packs = detailerSet();
const OURS = new Set<string>(Object.values(RULE_IDS));
const ours = (m: ModelState) =>
  runPackLint(m, packs).filter((f) => OURS.has(f.rule));
// Doors carry values; the BimElement union doesn't say so for every kind (type-only).
const valuesOf = (e: unknown) => (e as { values?: Record<string, unknown> }).values;
const check = (m: ModelState) => withPackSet(packs, () =>
  checkDoor(m.elements, m.elements["D-1"]!));

interface Build {
  hardware?: Record<string, string | undefined>;
  detailing?: Record<string, unknown>;
  detailId?: string;
  values?: Record<string, unknown>;
}

function model(b: Build = {}): ModelState {
  return apply(packs, emptyModel("mapping-synthetic"), [
    level,
    wall("W-1", 0),
    door("D-1", "W-1", b.values ?? {}),
    saveSet("HW-1", b.hardware ?? {}),
    saveDetailing(b.detailId ?? "HW-1", b.detailing ?? {}),
    setValues(["D-1"], { "openings.hardware_set": "HW-1" }),
  ]);
}


function expectNotChecked(m: ModelState, reason: RegExp): void {
  expect(check(m)).toMatchObject({ s: "not_checked", setId: "HW-1" });
  const out = ours(m);
  expect(out.map((f) => [f.rule, f.severity])).toEqual([
    [RULE_IDS.modelNotChecked, "warning"],
  ]);
  expect(out[0]!.message).toMatch(reason);
}

describe("silent passes become model_not_checked", () => {
  // The kernel's rename moves the set's record and its
  // doors but nothing else, and this add-on can neither move its detailing nor refuse the rename without changing the
  // kernel or the Openings add-on. So the rename succeeds, and the coverage it loses is reported, not silent: the
  // orphaned detailing carries model_not_checked until it is saved under the new id, and then the fault is back.
  it("a successful set rename reports the orphaned detailing, and re-saving it restores the fault", () => {
    const before = model({
      detailing: { outsidePlate: "exit_request_input" },
    });
    expect(ours(before).map((f) => f.rule)).toEqual([RULE_IDS.egressModel]);
    expect(ours(before)[0]!.message).toContain("AuthorizedRelease");

    const after = apply(packs, before, [saveSet("HW-2", {}, "HW-1")]);
    expect(valuesOf(after.elements["D-1"])?.["openings.hardware_set"])
      .toBe("HW-2");
    expect(check(after)).toEqual({ s: "not_detailed" });
    const out = ours(after);
    expect(out.map((f) => [f.rule, f.severity])).toEqual([
      [RULE_IDS.modelNotChecked, "warning"],
    ]);
    expect(out[0]!.message).toMatch(/Detailing HW-1: no hardware set HW-1 is saved/);
    expect(out[0]!.elementIds).toEqual([
      Object.entries(after.elements).find(([, e]) =>
        (e as unknown as { entry?: { type?: string } }).entry?.type === "door_detailer.detailing")![0],
    ]);

    const fixed = apply(packs, after, [
      saveDetailing("HW-2", { outsidePlate: "exit_request_input" }, "HW-1"),
    ]);
    expect(check(fixed)).toMatchObject({ s: "checked", setId: "HW-2" });
    const back = ours(fixed);
    expect(back.map((f) => f.rule)).toEqual([RULE_IDS.egressModel]);
    expect(back[0]!.message).toContain("AuthorizedRelease");
    expect(back[0]!.message).toContain("set HW-2");
  });

  it("reports conflicting detailing without attaching it", () => {
    const m = model({
      detailId: "hw-1",
      detailing: { outsidePlate: "exit_request_input" },
    });
    expectNotChecked(m, /detailing/i);
    expect(ours(m)[0]!.message).toContain("hw-1");
    expect(ours(m)[0]!.message).toContain("HW-1");
  });

  it.each([42, false])(
    "does not treat malformed stored operation %j as absent",
    (operation) => {
      const before = model();
      const d = before.elements["D-1"]!;
      const malformed = withElement(before, {
        ...d,
        values: { ...valuesOf(d), "architecture.door_operation": operation },
      } as typeof d);
      expectNotChecked(malformed, /operation/i);
    },
  );
});

