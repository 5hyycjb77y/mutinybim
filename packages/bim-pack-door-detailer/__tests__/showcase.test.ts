/**
 * @jest-environment node
 *
 * The Showcase through the opt-in route (#447): the seed given Openings and this add-on adds the five example doors,
 * and lint gives exactly the findings each door is there to show. All values are made up.
 */
import { runPackLint } from "@permitzip/bim-pack";
import { modelSetupOf } from "@permitzip/bim-kernel";
import { PackSet } from "@permitzip/bim-kernel/packs";
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { addOnPack as OPENINGS } from "bim-pack-openings";
import { DETAILER_SHOWCASE_DOORS, PACK_ID, PACK_VERSION, RULE_IDS, addOnPack } from "../src";

const OURS = new Set<string>(Object.values(RULE_IDS));

describe("the Door detailer Showcase doors", () => {
  const model = createShowcaseDemoModel("dd-showcase", { optIn: [OPENINGS, addOnPack] });
  const findings = runPackLint(model, PackSet.create([OPENINGS, addOnPack])).filter((f) => OURS.has(f.rule));
  const on = (id: string) => findings.filter((f) => f.elementIds.includes(id));

  it("pins the add-on beside Openings and adds the five doors", () => {
    expect(modelSetupOf(model).pins).toEqual(expect.arrayContaining([{ id: PACK_ID, version: PACK_VERSION }]));
    for (const [n, mark] of [[1, "DD-1"], [2, "DD-2"], [3, "DD-3"], [4, "DD-4"], [5, "DD-5"]] as const) {
      expect(model.elements[`dd-door-${n}`]).toMatchObject({ kind: "opening", mark });
      expect(DETAILER_SHOWCASE_DOORS[mark]).toBeTruthy();
    }
  });

  it("DD-1 breaks AuthorizedRelease, DD-3 raises a false forced-door alarm, and DD-2 stays clear", () => {
    expect(on("dd-door-1").map((f) => [f.rule, f.severity])).toEqual([[RULE_IDS.egressModel, "error"]]);
    expect(on("dd-door-1")[0]!.message).toContain("AuthorizedRelease");
    expect(on("dd-door-3").map((f) => [f.rule, f.severity])).toEqual([[RULE_IDS.egressModel, "error"]]);
    expect(on("dd-door-3")[0]!.message).toContain("NoFalseForcedDoorAlarm");
    expect(on("dd-door-2")).toEqual([]);
    // #333: DD-4's card still unlocks the classroom door in lockdown; DD-5, the card refused, is the near miss.
    expect(on("dd-door-4").map((f) => [f.rule, f.severity])).toEqual([[RULE_IDS.egressModel, "error"]]);
    expect(on("dd-door-4")[0]!.message).toMatch(/^DD-4: CLS-1 model fails LockdownBlocksElectricalEntry .* in 2 steps: lockdown, card;/);
    expect(on("dd-door-5")).toEqual([]);
    expect(findings.filter((f) => f.rule === RULE_IDS.fireReentry)).toEqual([]);
    // Nothing else of ours fires on the Showcase: no model_not_checked anywhere.
    expect(findings.filter((f) => f.rule === RULE_IDS.modelNotChecked)).toEqual([]);
  });

  it("the standard Showcase, without the add-on, has none of the doors", () => {
    const plain = createShowcaseDemoModel("dd-plain", { optIn: [OPENINGS] });
    expect(plain.elements["dd-door-1"]).toBeUndefined();
  });
});
