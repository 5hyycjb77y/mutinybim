/** @jest-environment node */
// Batch 22 (S1, proposed): a tier and a citation slot for every rule (src/tiers.ts), a "not checked" rule that carries
// the worst tier of the checks it can't decide, and a comparator that puts an undecided life-safety finding above
// every decided warning. Tiers add no rule and change no severity, finding id, rule version, pass or fail: the last
// block pins the gate fixture's findings as they were at cb9d7e5d, before tiers existed. All values are made up.
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import { LINT_RULE_POINT, type Finding, type RuleDef } from "@permitzip/bim-pack/runtime";
import { ALL_LIBRARY_RULE_IDS, ALL_RULE_IDS, PACK_ID, RETIRED_RULE_IDS, RULE_BASIS, TIERS, compareFindings, isNotChecked, sortFindings, tierOf, type AnyOpeningsRuleId, type Tier } from "../src";
import { buildGateModel } from "./fixtures/made-up-openings";
import { openingsSet } from "./helpers/model";

const set = openingsSet();
const base = buildGateModel(set);
const ID_RULES: readonly string[] = [...ALL_RULE_IDS, ...ALL_LIBRARY_RULE_IDS];
const packRules = (): RuleDef[] => withPackSet(set, () => set.items(LINT_RULE_POINT)).filter((r) => r.pack === PACK_ID);
const basis = (id: string) => RULE_BASIS[id as AnyOpeningsRuleId];
/** TIERS runs worst first. */
const worst = (ts: readonly Tier[]): Tier => TIERS[Math.min(...ts.map((t) => TIERS.indexOf(t)))]!;
const finding = (rule: string, severity: Finding["severity"]): Finding => ({ id: `${rule}:D-1`, rule, severity, elementIds: ["D-1"], at: { level: "L1", x_ft: 0, y_ft: 0, z_ft: 0 }, message: "made up" });
const undecidedLifeSafety = (f: { readonly rule: string }) => isNotChecked(f.rule) && tierOf(f.rule) === "life_safety";
const decidedWarning = (f: Finding) => f.severity === "warning" && !isNotChecked(f.rule);

describe("every rule has a tier and a citation slot", () => {
  it("every rule id in src/ids.ts, and every rule the add-on contributes, has one entry; no other id does", () => {
    const ids = [...ID_RULES].sort();
    expect(Object.keys(RULE_BASIS).sort()).toStrictEqual(ids);
    expect(packRules().map((r) => r.id).sort()).toStrictEqual(ids);
    for (const id of RETIRED_RULE_IDS) expect([id, tierOf(id)]).toStrictEqual([id, undefined]);
  });

  it("each entry has a known tier and a citation of code, edition, clause (empty until confirmed) and a note", () => {
    for (const id of ID_RULES) {
      const b = basis(id);
      const c = b.citation;
      const slot = (v: unknown) => v === null || (typeof v === "string" && v.trim() !== "");
      expect([id, TIERS.includes(b.tier), Object.keys(c).sort(), slot(c.code) && slot(c.edition) && slot(c.clause), typeof c.note === "string" && c.note.trim() !== ""]).toStrictEqual([
        id,
        true,
        ["clause", "code", "edition", "note"],
        true,
        true,
      ]);
    }
  });

  it("a rule that reports a check it couldn't decide is marked, and carries the worst tier of the checks it stands for", () => {
    for (const r of packRules()) {
      const b = basis(r.id);
      // Every info rule is a "not checked" (README, the opening library's unknown level).
      if (r.severity === "info") expect([r.id, isNotChecked(r.id)]).toStrictEqual([r.id, true]);
      const stands = b.notChecked?.standsFor ?? [];
      for (const s of stands) expect([r.id, s, s !== r.id && ID_RULES.includes(s)]).toStrictEqual([r.id, s, true]);
      // An empty list is a declared tier: the check it stands for has no rule of its own.
      if (stands.length) expect([r.id, b.tier]).toStrictEqual([r.id, worst(stands.map((s) => basis(s).tier))]);
      expect([r.id, tierOf(r.id)]).toStrictEqual([r.id, b.tier]);
    }
  });
});

describe("an undecided life-safety rule sorts above every warning", () => {
  it("every pair from the rule metadata, also when a project overrides the undecided rule to a warning", () => {
    const rules = packRules();
    const undecided = rules.filter((r) => undecidedLifeSafety({ rule: r.id }));
    const warnings = [...rules.filter((r) => r.severity === "warning" && !isNotChecked(r.id)).map((r) => r.id), "other_addon.made_up_warning"];
    expect([undecided.length > 0, warnings.length > 1]).toStrictEqual([true, true]);
    const wrong: string[] = [];
    for (const u of undecided) {
      for (const sev of [u.severity, "warning"] as const) {
        for (const w of warnings) {
          const fu = finding(u.id, sev);
          const fw = finding(w, "warning");
          if (!(compareFindings(fu, fw) < 0 && compareFindings(fw, fu) > 0)) wrong.push(`${u.id} (${sev}) vs ${w}`);
        }
      }
    }
    expect(wrong).toStrictEqual([]);
  });

  it("on the gate fixture: the engine's order puts a not-checked below the warnings; sortFindings puts every one above", () => {
    const found = runPackLint(base, set).filter((f) => f.rule.startsWith("openings."));
    const last = (fs: readonly Finding[]) => Math.max(...fs.flatMap((f, i) => (undecidedLifeSafety(f) ? [i] : [])));
    const first = (fs: readonly Finding[]) => Math.min(...fs.flatMap((f, i) => (decidedWarning(f) ? [i] : [])));
    expect(found.filter(undecidedLifeSafety).map((f) => f.rule).sort()).toStrictEqual(["openings.door_operation_not_checked", "openings.door_rating_unreadable", "openings.exit_not_checked", "openings.hardware_set_missing", "openings.rating_not_checked"]);
    expect(found.filter(decidedWarning).length).toBeGreaterThan(0);
    // The hole S1 closes in the add-on: bim-lint sorts severity first, so an info "not checked" lands after the warnings.
    expect(last(found)).toBeGreaterThan(first(found));
    const sorted = sortFindings(found);
    expect(last(sorted)).toBeLessThan(first(sorted));
    const byId = (a: Finding, b: Finding) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    expect([...sorted].sort(byId)).toStrictEqual([...found].sort(byId));
  });
});

describe("tiers change no finding, severity or verdict on the gate fixture", () => {
  // Captured at cb9d7e5d, before src/tiers.ts existed: element, rule, severity, rule version and finding id.
  const BEFORE: readonly string[] = [
    "D-F1+W-F1+etype:openings_rt:TEST-ONLY-RATING-TABLE openings.door_rating_mismatch error v1 openings.door_rating_mismatch:D-F1|W-F1|etype:openings_rt:TEST-ONLY-RATING-TABLE",
    "D-F10+etype:openings_et:TEST-ONLY-EXIT-TABLE openings.exit_clear_width error v1 openings.exit_clear_width:D-F10|etype:openings_et:TEST-ONLY-EXIT-TABLE",
    "D-F11 openings.exit_not_checked info v1 openings.exit_not_checked:D-F11",
    "D-F12+etype:openings_hw:HW-F12 openings.egress_blocked error v1 openings.egress_blocked:D-F12|etype:openings_hw:HW-F12",
    "D-F13+etype:openings_hw:HW-F13 openings.egress_lock_key error v1 openings.egress_lock_key:D-F13|etype:openings_hw:HW-F13",
    "D-F14+etype:openings_hw:HW-F14 openings.egress_held_fail_safe warning v1 openings.egress_held_fail_safe:D-F14|etype:openings_hw:HW-F14",
    "D-F15+etype:openings_hw:HW-F15 openings.egress_single_motion error v1 openings.egress_single_motion:D-F15|etype:openings_hw:HW-F15",
    "D-F16+etype:openings_hw:HW-F16 openings.rated_door_latching error v1 openings.rated_door_latching:D-F16|etype:openings_hw:HW-F16",
    "D-F17+etype:openings_hw:HW-F17 openings.rated_door_leaf_closing error v1 openings.rated_door_leaf_closing:D-F17|etype:openings_hw:HW-F17",
    "D-F18+etype:openings_hw:HW-F18 openings.egress_lock_operation error v1 openings.egress_lock_operation:D-F18|etype:openings_hw:HW-F18",
    "D-F19 openings.door_operation_not_checked info v1 openings.door_operation_not_checked:D-F19",
    "D-F2+etype:openings_hw:HW-F2 openings.rated_door_closer error v1 openings.rated_door_closer:D-F2|etype:openings_hw:HW-F2",
    "D-F20+etype:openings_hw:HW-F20 openings.pair_hardware_on_single_leaf warning v1 openings.pair_hardware_on_single_leaf:D-F20|etype:openings_hw:HW-F20",
    "D-F3+etype:openings_hw:HW-F3 openings.rated_door_hold_open error v1 openings.rated_door_hold_open:D-F3|etype:openings_hw:HW-F3",
    "D-F4 openings.hardware_set_missing warning v1 openings.hardware_set_missing:D-F4",
    "D-F5+etype:openings_hw:HW-F5 openings.hardware_handing_mismatch warning v1 openings.hardware_handing_mismatch:D-F5|etype:openings_hw:HW-F5",
    "D-F6+etype:openings_hw:HW-F6 openings.pair_hardware_missing warning v1 openings.pair_hardware_missing:D-F6|etype:openings_hw:HW-F6",
    "D-F7 openings.door_rating_unreadable warning v1 openings.door_rating_unreadable:D-F7",
    "D-F8+W-F8 openings.rating_not_checked info v1 openings.rating_not_checked:D-F8|W-F8",
    "D-F9+etype:openings_et:TEST-ONLY-EXIT-TABLE openings.exit_swing_direction error v1 openings.exit_swing_direction:D-F9|etype:openings_et:TEST-ONLY-EXIT-TABLE",
  ];
  const BEFORE_VERDICT = { error: 11, warning: 6, info: 3, passes: false };

  it("the openings findings and the verdict are as they were before tiers", () => {
    const found = runPackLint(base, set).filter((f) => f.rule.startsWith("openings."));
    const lines = found.map((f) => `${f.elementIds.join("+")} ${f.rule} ${f.severity} v${f.ruleVersion ?? "1"} ${f.id}`).sort();
    const count = (s: Finding["severity"]) => found.filter((f) => f.severity === s).length;
    // open_errors counts errors only (bim-lint block.ts), so the verdict is the error count.
    const verdict = { error: count("error"), warning: count("warning"), info: count("info"), passes: count("error") === 0 };
    expect(lines).toStrictEqual(BEFORE);
    expect(verdict).toStrictEqual(BEFORE_VERDICT);
  });
});
