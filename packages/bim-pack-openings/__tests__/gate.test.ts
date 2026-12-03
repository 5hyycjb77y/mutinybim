/** @jest-environment node */
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import type { ModelState } from "@permitzip/bim-kernel";
import { ALL_RULE_IDS, doorHanding, RULE_IDS, type OpeningsRuleId } from "../src";
import { GATE_DOORS, buildGateModel, setOf, wallOf, type GateDoor } from "./fixtures/made-up-openings";
import { apply, saveSet, setValues, openingsSet } from "./helpers/model";

const set = openingsSet();
const R = RULE_IDS;
const base = buildGateModel(set);

function byDoor(m: ModelState): Map<string, string[]> {
  const out = new Map<string, string[]>(GATE_DOORS.map((d) => [d.id, []]));
  for (const f of runPackLint(m, set)) {
    if (!f.rule.startsWith("openings.")) continue;
    for (const id of f.elementIds) out.get(id)?.push(f.rule);
  }
  for (const v of out.values()) v.sort();
  return out;
}

const clean = GATE_DOORS.filter((d) => d.expect === null);
const miswired = GATE_DOORS.filter((d) => d.expect !== null);
const fixAll = (m: ModelState) => apply(set, m, miswired.flatMap((d) => d.fix ?? []));

describe("the gate facility", () => {
  const found = byDoor(base);

  it("covers every rule id with exactly one miswired door", () => {
    expect(miswired.map((d) => d.expect).sort()).toEqual([...ALL_RULE_IDS].sort());
  });

  it.each(clean.map((d) => [d.id]))("%s raises no openings finding", (id) => {
    expect(found.get(id)).toEqual([]);
  });

  it.each(miswired.map((d) => [d.id, d.expect]))("%s raises exactly %s", (id, rule) => {
    expect(found.get(id)).toEqual([rule]);
  });

  it.each(miswired.map((d) => [d.id, d]))("fixing %s clears it and touches no other door", (id, d) => {
    const after = byDoor(apply(set, base, (d as GateDoor).fix ?? []));
    for (const other of GATE_DOORS) expect(after.get(other.id)).toEqual(other.id === id ? [] : found.get(other.id));
  });

  it("with every fix, the whole facility has no openings findings", () => {
    const fixed = fixAll(base);
    expect(runPackLint(fixed, set).filter((f) => f.rule.startsWith("openings."))).toEqual([]);
  });
});

/** One change on a clean door that should raise exactly one rule there and nowhere else; a string says why there's none. */
type Mutation = (d: GateDoor, m: ModelState) => unknown[] | string;

const opposite: Readonly<Record<string, string>> = { LH: "RH", RH: "LH", LHR: "RHR", RHR: "LHR" };

const MUTATIONS: Readonly<Record<OpeningsRuleId, Mutation>> = {
  [R.doorRatingMismatch]: (d) => (d.wallHours !== null ? [setValues([d.id], { "arch.fire_rating": "20 min" })] : [setValues([wallOf(d.id)], { "arch.fire_resistance": 1 })]),
  [R.closingLatching]: (d) => (d.set!.closingDevice === "none" ? "the set already has no closer" : [saveSet(setOf(d.id), { ...d.set!, closingDevice: "none" }, setOf(d.id))]),
  [R.holdOpen]: (d) => [saveSet(setOf(d.id), { ...d.set!, holdOpen: "mechanical" }, setOf(d.id))],
  [R.hardwareSetMissing]: (d) => [setValues([d.id], { "openings.hardware_set": null })],
  [R.handingMismatch]: (d, m) => {
    const h = withPackSet(set, () => doorHanding(m.elements, m.elements[d.id]!));
    return [saveSet(setOf(d.id), { ...d.set!, handed: h === null ? "LH" : (opposite[h] ?? "LH") }, setOf(d.id))];
  },
  [R.operationMismatch]: (d) => [saveSet(setOf(d.id), { ...d.set!, pairHardware: d.set!.pairHardware === "none" ? "coordinator" : "none" }, setOf(d.id))],
  [R.doorRatingUnreadable]: (d) => [setValues([d.id], { "arch.fire_rating": "45-minute" })],
  [R.ratingNotChecked]: (d) => [setValues([wallOf(d.id)], { "arch.fire_resistance": 3 })],
  [R.exitSwingDirection]: (d) => (d.exit?.egress ? [setValues([d.id], { "openings.egress_direction": d.exit.egress === "INWARD" ? "OUTWARD" : "INWARD" })] : "needs an occupant load and an egress direction"),
  [R.exitClearWidth]: (d) => [setValues([d.id], { "openings.occupant_load": 150 })],
  [R.exitNotChecked]: (d) => (d.exit ? [setValues([d.id], { "openings.egress_direction": null })] : [setValues([d.id], { "openings.occupant_load": 60 })]),
};

describe("mutation proof: one change per rule on a clean door", () => {
  const fixed = fixAll(base);
  const named: ReadonlyArray<readonly [OpeningsRuleId, string, readonly unknown[]]> = [
    [R.doorRatingMismatch, "D-C2", [setValues(["D-C2"], { "arch.fire_rating": "20 min" })]],
    [R.closingLatching, "D-C2", [saveSet("HW-C2", { closingDevice: "none", handed: "RH" }, "HW-C2")]],
    [R.holdOpen, "D-C3", [saveSet("HW-C3", { latching: "fire_exit_hardware", holdOpen: "mechanical" }, "HW-C3")]],
    [R.hardwareSetMissing, "D-C1", [setValues(["D-C1"], { "openings.hardware_set": null })]],
    [R.handingMismatch, "D-C2", [setValues(["D-C2"], { "architecture.door_handing": "LH" })]],
    [R.operationMismatch, "D-C1", [saveSet("HW-C1", { pairHardware: "coordinator" }, "HW-C1")]],
    [R.doorRatingUnreadable, "D-C2", [setValues(["D-C2"], { "arch.fire_rating": "45-minute" })]],
    [R.ratingNotChecked, "D-C2", [setValues(["W-C2"], { "arch.fire_resistance": 3 })]],
    [R.exitSwingDirection, "D-C7", [setValues(["D-C7"], { "openings.egress_direction": "OUTWARD" })]],
    [R.exitClearWidth, "D-C7", [setValues(["D-C7"], { "openings.occupant_load": 150 })]],
    [R.exitNotChecked, "D-C7", [setValues(["D-C7"], { "openings.egress_direction": null })]],
  ];

  it("names one mutation for each rule", () => {
    expect(named.map(([r]) => r).sort()).toEqual([...ALL_RULE_IDS].sort());
  });

  it.each(named.map(([rule, id, raws]) => [rule, id, raws]))("%s on %s", (rule, id, raws) => {
    const after = byDoor(apply(set, fixed, raws as unknown[]));
    for (const d of GATE_DOORS) expect([d.id, after.get(d.id)]).toEqual([d.id, d.id === id ? [rule] : []]);
  });

  it("the wider matrix: each clean door against each rule, where one change suffices", () => {
    const lines: string[] = [];
    const hits = new Map<string, number>(ALL_RULE_IDS.map((r) => [r, 0]));
    for (const d of clean) {
      for (const rule of ALL_RULE_IDS) {
        const raws = MUTATIONS[rule](d, fixed);
        if (typeof raws === "string") {
          lines.push(`${d.id} × ${rule}: N/A (${raws})`);
          continue;
        }
        const after = byDoor(apply(set, fixed, raws));
        const own = after.get(d.id) ?? [];
        const others = GATE_DOORS.filter((o) => o.id !== d.id && (after.get(o.id) ?? []).length > 0).map((o) => o.id);
        if (own.length === 1 && own[0] === rule && others.length === 0) {
          hits.set(rule, (hits.get(rule) ?? 0) + 1);
          lines.push(`${d.id} × ${rule}: ok`);
        } else {
          lines.push(`${d.id} × ${rule}: N/A (one change raises [${own.join(", ")}]${others.length ? ` and touches ${others.join(", ")}` : ""}; needs two changes)`);
        }
      }
    }
    console.log(`gate mutation matrix (clean doors × rules):\n${lines.join("\n")}`);
    for (const rule of ALL_RULE_IDS) expect([rule, (hits.get(rule) ?? 0) > 0]).toEqual([rule, true]);
  });
});
