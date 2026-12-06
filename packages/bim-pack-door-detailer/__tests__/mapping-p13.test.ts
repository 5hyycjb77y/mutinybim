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
// Doors carry values; the BimElement union doesn't say so for every kind (type-only, lane edit).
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
  return apply(packs, emptyModel("p13-synthetic"), [
    level,
    wall("W-1", 0),
    door("D-1", "W-1", b.values ?? {}),
    saveSet("HW-1", b.hardware ?? {}),
    saveDetailing(b.detailId ?? "HW-1", b.detailing ?? {}),
    setValues(["D-1"], { "openings.hardware_set": "HW-1" }),
  ]);
}

function mag(b: Build = {}): ModelState {
  return model({
    ...b,
    hardware: {
      electrifiedLock: "fail_safe",
      egressSide: "held_when_locked",
      latching: "none",
      mechanicalLock: "none",
      ...b.hardware,
    },
    detailing: {
      opening: "MAG-1",
      exitSwitchInput: "lock_power",
      fireRelayCuts: "lock_power",
      pushButtonCuts: "lock_power",
      sensorRelayMode: "fail_safe",
      ...b.detailing,
    },
  });
}

function expectNotChecked(m: ModelState, reason: RegExp): void {
  expect(check(m)).toMatchObject({ s: "not_checked", setId: "HW-1" });
  const out = ours(m);
  expect(out.map((f) => [f.rule, f.severity])).toEqual([
    [RULE_IDS.modelNotChecked, "warning"],
  ]);
  expect(out[0]!.message).toMatch(reason);
}

describe("P13 mapping regressions", () => {
  it("F1: does not erase a separate mechanical lock from MAG-1", () => {
    const m = mag({ hardware: { mechanicalLock: "one_operation" } });
    expectNotChecked(m, /mechanical lock/i);
  });

  // F2 contract picked in the door detailer lane (P13-FIXES.md): the kernel's rename moves the set's record and its
  // doors but nothing else, and this add-on can neither move its detailing nor refuse the rename without changing the
  // kernel or the Openings add-on. So the rename succeeds, and the coverage it loses is reported, not silent: the
  // orphaned detailing carries model_not_checked until it is saved under the new id, and then the fault is back.
  it("F2: a successful set rename reports the orphaned detailing, and re-saving it restores the fault", () => {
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

  it("F3: reports conflicting detailing without attaching it", () => {
    const m = model({
      detailId: "hw-1",
      detailing: { outsidePlate: "exit_request_input" },
    });
    expectNotChecked(m, /detailing/i);
    expect(ours(m)[0]!.message).toContain("hw-1");
    expect(ours(m)[0]!.message).toContain("HW-1");
  });

  it.each([42, false])(
    "F4: does not treat malformed stored operation %j as absent",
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

describe("P13 controls: supported refusal and fault paths remain explicit", () => {
  it.each(["MOR-1", "CLS-1"])(
    "%s refuses a fail-safe lock",
    (opening) => {
      expectNotChecked(model({
        hardware: { electrifiedLock: "fail_safe" },
        detailing: {
          opening,
          powerTransfer: "ept",
          exitSwitchInput: opening === "CLS-1"
            ? "other_input" : "exit_request_input",
        },
      }), /fail-safe/i);
    },
  );

  it("MAG indication input is a represented fault, not silence", () => {
    const m = mag({ detailing: { exitSwitchInput: "other_input" } });
    const c = check(m);
    expect(c.s).toBe("checked");
    if (c.s !== "checked") throw new Error("expected a checked MAG fault");
    expect(c.verdict.violations.map((v) => v.property)).toEqual([
      "SensorLossRelease", "PIRRelease",
    ]);
    expect(ours(m).map((f) => f.rule)).toEqual([RULE_IDS.egressModel]);
  });

  it("an explicitly absent power transfer is refused", () => {
    expectNotChecked(model({
      detailing: { opening: "MOR-1", powerTransfer: "none" },
    }), /power transfer/i);
  });

  it("a known field for another opening is refused", () => {
    expectNotChecked(model({
      detailing: {
        opening: "MOR-1", powerTransfer: "ept", sensorRelayMode: "fail_safe",
      },
    }), /sensorRelayMode.*doesn't apply/i);
  });

  it("an unknown field in stored detailing is unreadable, not stripped", () => {
    const before = model();
    const [, catalog] = Object.entries(before.elements).find(([, e]) =>
      (e as unknown as { entry?: { type?: string } }).entry?.type ===
        "door_detailer.detailing")!;
    const malformed = withElement(before, {
      ...catalog,
      entry: {
        ...(catalog as unknown as { entry: object }).entry,
        unsupportedField: true,
      },
    } as unknown as typeof catalog);
    expectNotChecked(malformed, /record can't be read/i);
  });
});

// Disabled design sketches, not part of the current-contract regression suite.
// Enable only after the data contract and all unrelated nominal fixtures have
// been updated with the new family declaration and explicit relevant wiring.
// Do not implement A1 by interpreting a display name as a machine type.
describe.skip("P13 proposed evidence requirements (change current contracts)", () => {
  it("A1: does not certify hardware family solely from opening selection", () => {
    const m = model({
      hardware: { name: "Synthetic fail-secure frame strike" },
      detailing: { opening: "MOR-1", powerTransfer: "ept" },
    });
    // No authoritative lock-family field exists in this current record.
    expectNotChecked(m, /hardware (class|family)|lock (class|family)/i);
  });

  it("A2: requires an explicit power-transfer choice before verification", () => {
    const m = model({ detailing: { opening: "MOR-1" } });
    expectNotChecked(m, /power transfer/i);
  });

  it("A2: discloses missing MAG fire/button/sensor choices", () => {
    const m = model({
      hardware: {
        electrifiedLock: "fail_safe", egressSide: "held_when_locked",
        latching: "none", mechanicalLock: "none",
      },
      detailing: { opening: "MAG-1", exitSwitchInput: "lock_power" },
    });
    expectNotChecked(m, /fire|button|sensor|assum/i);
  });
});
