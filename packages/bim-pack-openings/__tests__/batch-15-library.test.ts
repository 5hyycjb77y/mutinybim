/** @jest-environment node */
// Batch 15: the opening library, its part-number reader and its gates, on made-up openings only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import type { ModelState } from "@permitzip/bim-kernel";
import { DEFAULT_LINT_CONFIG, LintEngine } from "@permitzip/bim-lint";
import {
  ALL_LIBRARY_RULE_IDS,
  APPLICATION_SETS,
  checkOpening,
  COMPONENT_MAPPINGS,
  COMPONENTS,
  componentTotals,
  DOOR_TYPES,
  FINISH_SETS,
  FRAME_TYPES,
  FUNCTION_MATRIX,
  GATE_KEYS,
  GATES,
  HARDWARE_SETS,
  LIBRARY_KEYS,
  LIBRARY_RULE_IDS,
  libraryModelStrings,
  MODEL_REGISTER,
  PERFORMANCE_SETS,
  readPart,
  readTri,
  SECURITY_OPTIONS,
  SECURITY_TYPES,
  setsByFunction,
  WEATHERING_SETS,
  type ComponentLine,
  type GateKey,
  type OpeningInput,
} from "../src";
import { apply, door, emptyModel, level, openingsSet, setValues, wall } from "./helpers/model";

const set = openingsSet();
const gates = (input: OpeningInput) => checkOpening(input).results.map((r) => r.gate);

/** Every requirement answered no, so only what a case sets is in play. */
const ALL_NO = { fire: "no", egress: "no", accessible: "no", electrified: "no", securityDevices: "no", weathering: "no" } as const;

/** The three made-up openings the batch asks for. */
const STAIR_60_PANIC: OpeningInput = { ...ALL_NO, doorType: "DT-HM-FR-60-SYS", frameType: "FT-HM-FR-60-SYS", hardwareSet: "HW-AC-STC46-98-9975-PANIC", securityType: "SEC-NONE", fire: "yes", fireRating: "60 min", egress: "yes" };
const STC46_OFFICE_ELECTRIFIED: OpeningInput = { ...ALL_NO, doorType: "DT-HM-AC-STC46-1.6MM", frameType: "FT-HM-AC-STC46-1.6MM", hardwareSet: "HW-AC-STC46-L9492-EPT", securityType: "SEC-EM-READER", electrified: "yes", securityDevices: "yes" };
const UNKNOWN_RATING: OpeningInput = { ...ALL_NO, doorType: "DT-HM-FR-75-SYS", frameType: "FT-HM-UTILITY", hardwareSet: "HW-OFC-MOR-STOR", securityType: "SEC-NONE", fire: "yes", fireRating: "75 min" };

describe("the library's tables", () => {
  it("holds the records kept from the workbook, by table", () => {
    const counts = {
      doorTypes: DOOR_TYPES.length,
      frameTypes: FRAME_TYPES.length,
      hardwareSets: HARDWARE_SETS.length,
      securityTypes: SECURITY_TYPES.length,
      weatheringSets: WEATHERING_SETS.length,
      finishSets: FINISH_SETS.length,
      securityOptions: SECURITY_OPTIONS.length,
      performanceSets: PERFORMANCE_SETS.length,
      applicationSets: APPLICATION_SETS.length,
      components: COMPONENTS.length,
      componentMappings: COMPONENT_MAPPINGS.length,
      modelRegister: MODEL_REGISTER.length,
      functionMatrix: FUNCTION_MATRIX.length,
    };
    expect(counts).toStrictEqual({ doorTypes: 24, frameTypes: 17, hardwareSets: 16, securityTypes: 12, weatheringSets: 15, finishSets: 13, securityOptions: 2, performanceSets: 6, applicationSets: 10, components: 128, componentMappings: 134, modelRegister: 14, functionMatrix: 5 });
  });

  it("codes are unique in each table, and every mapping names a kept record and component", () => {
    for (const rows of [DOOR_TYPES, FRAME_TYPES, HARDWARE_SETS, SECURITY_TYPES, WEATHERING_SETS, FINISH_SETS, SECURITY_OPTIONS, PERFORMANCE_SETS, APPLICATION_SETS, COMPONENTS]) {
      expect(new Set(rows.map((r) => r.code)).size).toBe(rows.length);
    }
    const owners: Record<string, readonly { code: string }[]> = { door_type: DOOR_TYPES, frame_type: FRAME_TYPES, hardware_set: HARDWARE_SETS, security_type: SECURITY_TYPES, weathering_set: WEATHERING_SETS, finish_set: FINISH_SETS, security_option: SECURITY_OPTIONS, performance_set: PERFORMANCE_SETS };
    const parts = new Set(COMPONENTS.map((c) => c.code));
    for (const m of COMPONENT_MAPPINGS) {
      expect([m.owner, m.ownerCode, owners[m.owner]!.some((r) => r.code === m.ownerCode)]).toStrictEqual([m.owner, m.ownerCode, true]);
      expect([m.component, parts.has(m.component)]).toStrictEqual([m.component, true]);
    }
  });

  it("has the twelve security archetypes, as options only", () => {
    expect(SECURITY_TYPES.map((s) => s.code)).toStrictEqual(["SEC-READER-DPS", "SEC-EM-READER", "SEC-NONE", "SEC-DPS", "SEC-READER-DPS-REX", "SEC-STRIKE-READER", "SEC-STRIKE-READER-KP", "SEC-EM-READER-KP", "SEC-EXIT-QEL", "SEC-EXIT-EL", "SEC-INTERLOCK", "SEC-SPECIAL"]);
  });

  it("keeps every component's unverified mark: none is a verified product", () => {
    expect(new Set(COMPONENTS.map((c) => c.evidence))).toStrictEqual(new Set(["workbook-reference-unverified", "not-an-exact-product-reference", "generic-basis-not-a-named-product"]));
  });

  it("groups hardware sets by ANSI/BHMA function", () => {
    const by = new Map(setsByFunction().map((g) => [g.ansi, g]));
    expect(by.get("F75")).toStrictEqual({ ansi: "F75", use: "Passage", basis: true, sets: ["HW-OFC-CYL-PASS"] });
    expect(by.get("F07")).toStrictEqual({ ansi: "F07", use: "Storeroom", basis: false, sets: ["HW-OFC-MOR-STOR", "HW-OFC-HD-MOR-STOR"] });
    expect([...by.keys()].sort()).toStrictEqual(["F01", "F04", "F05", "F07", "F22", "F75", "F76B", "F82", "F84", "F86"]);
  });
});

describe("tri-state requirements", () => {
  it.each([
    ["YES", "yes"],
    [" no ", "no"],
    [true, "yes"],
    [false, "no"],
    ["", "unknown"],
    [undefined, "unknown"],
    ["UNKNOWN", "unknown"],
    ["maybe", "unknown"],
    [1, "unknown"],
  ])("%p reads as %s", (v, want) => {
    expect(readTri(v)).toBe(want);
  });

  it("a blank requirement is unknown, never a no", () => {
    expect(gates({ ...STAIR_60_PANIC, egress: "" })).toContain("requirement_unknown");
    expect(checkOpening({ ...STAIR_60_PANIC, egress: "" }).results.find((r) => r.gate === "requirement_unknown")?.text).toBe("not known whether it needs egress");
  });
});

describe("the part-number reader", () => {
  it("reads a cylindrical office lock by segment", () => {
    const r = readPart("ND50PD RHO 626", "Schlage");
    expect(r.kind).toBe("part");
    expect(r.segments.map((s) => [s.text, s.role])).toStrictEqual([["ND", "series"], ["50PD", "function"], ["RHO", "trim"], ["626", "finish"]]);
    expect(r.unread).toStrictEqual([]);
    expect(r.paragraph).toBe(
      "Schlage ND50PD RHO 626: ND is the Schlage ND series, the office standard's Grade 1 cylindrical lock. 50PD is the office function, ANSI/BHMA F82 basis (private offices). RHO is the office standard's trim for cylindrical locks; the workbook doesn't name the design. 626 is the finish: satin chrome.",
    );
  });

  it("reads a mortise storeroom lock, and says the P suffix is left open", () => {
    const r = readPart("L9080P 06N 626", "Schlage");
    expect(r.segments.map((s) => [s.text, s.role])).toStrictEqual([["L9", "series"], ["080", "function"], ["P", "suffix"], ["06N", "trim"], ["626", "finish"]]);
    expect(r.segments[1]!.meaning).toBe("the storeroom function, ANSI/BHMA F07 (storage, electrical, telecom, mechanical, custodial, records, service)");
    expect(r.segments[2]!.gap).toBe("the workbook leaves its exact meaning open, as an ordering decision");
  });

  it("names exactly the segments it can't read", () => {
    const r = readPart("L9999EX 07Q 999", "Schlage");
    expect(r.unread).toStrictEqual(["999", "EX", "07Q", "999"]);
    expect(r.paragraph).toContain("The workbook doesn't say what 07Q means (it sits where the trim goes).");
  });

  it("reads an EU suffix as the workbook states it", () => {
    const eu = readPart("L9092EU 06N 626").segments.find((s) => s.text === "EU")!;
    expect([eu.role, eu.meaning]).toStrictEqual(["suffix", "electrically unlocked, fail secure"]);
  });

  it("keeps model strings literal: a register conflict is flagged, never corrected", () => {
    const r = readPart("TA4A3386", "McKinney");
    expect(r.model).toBe("TA4A3386");
    expect(r.segments[0]!.text).toBe("TA4A3386");
    expect(r.flags).toStrictEqual(["TA4A3386: NOMENCLATURE CONFLICT; HOLD — CORRECTION REQUIRED"]);
  });

  it("names a finish's gap where the workbook names its use but not the finish", () => {
    const r = readPart("TA2714", "McKinney", { finish: "652", evidence: "workbook-reference-unverified" });
    expect(r.segments.at(-1)).toStrictEqual({ text: "652", role: "finish", meaning: "the office standard's finish for steel hinges", gap: "the workbook doesn't name the finish" });
    expect(r.paragraph).toMatch(/The workbook marks this product reference unverified\.$/);
  });

  it("reads alternatives as alternatives, not one model", () => {
    expect(readPart("9875 smooth case or 9975 grooved case").paragraph).toContain("It names alternatives, not one model.");
  });

  it("reads a basis as a basis and blank as none", () => {
    expect(readPart("TBD", "TBD").kind).toBe("basis");
    expect(readPart("Complete listed assembly required", "None approved").kind).toBe("basis");
    expect(readPart("  ", "Schlage").kind).toBe("none");
  });

  it("explains every model string in the library, or says exactly which segment it can't read", () => {
    const unread = new Set<string>();
    for (const s of libraryModelStrings()) {
      const r = readPart(s.model, s.manufacturer, { finish: s.finish, evidence: s.evidence });
      expect([s.where, r.kind === "part" || r.kind === "basis"]).toStrictEqual([s.where, true]);
      expect(r.paragraph.length).toBeGreaterThan(0);
      for (const seg of r.segments) {
        if (seg.meaning === null) {
          unread.add(seg.text);
          expect([s.where, r.unread.includes(seg.text), r.paragraph.includes(`doesn't say what ${seg.text} means`)]).toStrictEqual([s.where, true, true]);
        } else {
          expect([s.where, seg.text, r.paragraph.includes(seg.text)]).toStrictEqual([s.where, seg.text, true]);
        }
      }
    }
    // The only segments the workbook leaves unexplained across the whole library.
    expect([...unread].sort()).toStrictEqual(["LDW", "NRP"]);
  });
});

describe("the three made-up openings", () => {
  it("a 60-minute stair door with panic hardware holds: evidence parents, a basis exit device and a register conflict", () => {
    const c = checkOpening(STAIR_60_PANIC);
    expect(c.status).toBe("HOLD");
    expect(c.results.map((r) => [r.level, r.gate])).toStrictEqual([
      ["hold", "set_unmapped"],
      ["review", "product_open"],
      ["hold", "model_conflict"],
      ["hold", "model_not_orderable"],
      ["hold", "not_assignable"],
      ["review", "fire_assembly_review"],
      ["unknown", "fire_closer_unknown"],
      ["review", "fire_smoke_review"],
      ["review", "egress_review"],
      ["review", "compatibility_review"],
    ]);
    expect(c.results.find((r) => r.gate === "not_assignable")!.text).toBe("DT-HM-FR-60-SYS, FT-HM-FR-60-SYS: held by its library status (blocked, suspended, non-assignable or non-procurement)");
  });

  it("an STC 46 office door with an electrified mortise holds: its set has no component lines and names a blocked hinge", () => {
    const c = checkOpening(STC46_OFFICE_ELECTRIFIED);
    expect(c.status).toBe("HOLD");
    expect(c.results.map((r) => [r.level, r.gate])).toStrictEqual([
      ["hold", "set_unmapped"],
      ["review", "product_open"],
      ["hold", "model_conflict"],
      ["review", "electrified_review"],
      ["review", "conditional_review"],
      ["review", "compatibility_review"],
    ]);
    // The security type names an electrified lock, so electrification isn't left unknown.
    expect(gates(STC46_OFFICE_ELECTRIFIED)).not.toContain("electrified_no_actuator");
  });

  it("an unknown-rating door holds: a door type the library doesn't have can't show a rating", () => {
    const c = checkOpening(UNKNOWN_RATING);
    expect(c.status).toBe("HOLD");
    expect(c.results.filter((r) => r.level === "hold").map((r) => r.text)).toStrictEqual(["door type DT-HM-FR-75-SYS isn't in the library"]);
  });

  it("so does a non-rated door type when a rating is needed, and a rated evidence parent whose labels are TBD", () => {
    expect(gates({ ...UNKNOWN_RATING, doorType: "DT-WD-FLUSH-SD-NR" })).toContain("fire_door_not_rated");
    expect(checkOpening({ ...UNKNOWN_RATING, doorType: "DT-WD-FR-45-SYS" }).results.find((r) => r.gate === "not_assignable")?.text).toMatch(/^DT-WD-FR-45-SYS: held/);
  });

  it("a blank needed rating alone is unknown, as the workbook has it, not a hold", () => {
    const r = checkOpening({ ...UNKNOWN_RATING, doorType: "DT-HM-UTILITY-NR", fireRating: "" }).results;
    expect(r.find((x) => x.gate === "fire_rating_missing")?.level).toBe("unknown");
    expect(r.some((x) => x.gate === "fire_door_not_rated")).toBe(false);
  });
});

describe("gates", () => {
  /** One made-up opening per gate. */
  const CASES: Readonly<Record<GateKey, OpeningInput>> = {
    set_unknown: { ...ALL_NO, hardwareSet: "HW-NOT-IN-LIBRARY" },
    door_type_missing: { ...ALL_NO },
    door_type_unknown: UNKNOWN_RATING,
    frame_type_missing: { ...ALL_NO },
    frame_type_unknown: { ...ALL_NO, frameType: "FT-NONE" },
    security_type_missing: { ...ALL_NO },
    security_type_unknown: { ...ALL_NO, securityType: "SEC-NOT-HERE" },
    weathering_set_unknown: { ...ALL_NO, weatheringSet: "WT-NONE" },
    finish_set_unknown: { ...ALL_NO, finishSet: "FN-NONE" },
    requirement_unknown: {},
    set_unmapped: STC46_OFFICE_ELECTRIFIED,
    quantity_unknown: { ...ALL_NO, securityType: "SEC-READER-DPS" },
    component_overlap: { ...ALL_NO },
    product_open: STC46_OFFICE_ELECTRIFIED,
    model_conflict: STC46_OFFICE_ELECTRIFIED,
    model_not_orderable: STAIR_60_PANIC,
    not_assignable: STAIR_60_PANIC,
    electrified_contradiction: { ...ALL_NO, securityType: "SEC-EM-READER" },
    electrified_no_actuator: { ...ALL_NO, securityType: "SEC-NONE", electrified: "yes" },
    security_devices_none: { ...ALL_NO, securityType: "SEC-NONE", securityDevices: "yes" },
    electrified_review: STC46_OFFICE_ELECTRIFIED,
    fire_door_not_rated: { ...ALL_NO, doorType: "DT-HM-AC-STC40-1.6MM", fire: "yes" },
    fire_assembly_review: STAIR_60_PANIC,
    fire_closer_unknown: STAIR_60_PANIC,
    fire_smoke_review: STAIR_60_PANIC,
    egress_review: STAIR_60_PANIC,
    accessible_review: { ...ALL_NO, accessible: "yes" },
    weathering_set_missing: { ...ALL_NO, weathering: "yes" },
    weathering_review: { ...ALL_NO, weatheringSet: "WT-INT-LIGHT" },
    conditional_review: STC46_OFFICE_ELECTRIFIED,
    compatibility_review: STAIR_60_PANIC,
    fire_rating_missing: { ...ALL_NO, fire: "yes" },
  };

  it.each(GATE_KEYS.filter((k) => k !== "component_overlap" && k !== "quantity_unknown"))("%s fires on its made-up opening", (key) => {
    expect(gates(CASES[key])).toContain(key);
  });

  it("no kept record pair supplies one component twice, and every kept line has a quantity: those two gates can't fire on the library", () => {
    // Every pair of owners of one opening, tried: no component comes from two records.
    const owned = new Map<string, Set<string>>();
    for (const m of COMPONENT_MAPPINGS) if (["door_type", "frame_type", "hardware_set", "security_type", "weathering_set", "finish_set"].includes(m.owner)) owned.set(m.component, new Set([...(owned.get(m.component) ?? []), m.owner]));
    expect([...owned.values()].filter((o) => o.size > 1)).toStrictEqual([]);
    expect(COMPONENT_MAPPINGS.filter((m) => m.quantity === null)).toStrictEqual([]);
    expect(gates(CASES.quantity_unknown)).not.toContain("quantity_unknown");
  });

  it("every gate has a workbook rule number, a level and a title", () => {
    for (const k of GATE_KEYS) expect([k, /^B41-0\d\d$/.test(GATES[k].source), GATES[k].title.length > 0]).toStrictEqual([k, true, true]);
  });

  it("status is HOLD over UNKNOWN over REVIEW, never a pass", () => {
    expect(checkOpening({ ...ALL_NO }).status).toBe("HOLD");
    const fit = checkOpening({ ...ALL_NO, doorType: "DT-HM-UTILITY-NR", frameType: "FT-HM-UTILITY", hardwareSet: "HW-OFC-CYL-PASS", securityType: "SEC-NONE" });
    expect(fit.results.filter((r) => r.level === "hold")).toStrictEqual([]);
    expect(fit.status).toBe("REVIEW");
  });
});

describe("component quantities", () => {
  it("keeps base, conditional and option lines apart and withholds a line with no quantity", () => {
    const part = COMPONENTS[0]!;
    const line = (bucket: ComponentLine["bucket"], quantity: number | null): ComponentLine => ({ component: part, owner: "door_type", ownerCode: "X", quantity, bucket, open: false, overlap: false });
    expect(componentTotals([line("base", 1), line("base", 2), line("conditional", 1)])).toStrictEqual([
      { component: part.code, bucket: "base", quantity: 3 },
      { component: part.code, bucket: "conditional", quantity: 1 },
    ]);
    expect(componentTotals([line("base", 1), line("base", null)])).toStrictEqual([{ component: part.code, bucket: "base", quantity: null }]);
  });

  it("an office passage set's lines total per opening", () => {
    const totals = componentTotals(checkOpening({ ...ALL_NO, hardwareSet: "HW-OFC-CYL-PASS" }).lines);
    expect(totals.find((t) => t.component === "HINGE-OFC-CYL-PASS")).toStrictEqual({ component: "HINGE-OFC-CYL-PASS", bucket: "base", quantity: 3 });
  });
});

describe("through lint", () => {
  const model = (values: Record<string, unknown>, id = "b15"): ModelState => apply(set, emptyModel(id), [level, wall("W-1", 0), door("D-1", "W-1", values)]);
  const lib = (m: ModelState) => runPackLint(m, set).filter((f) => f.rule.startsWith("openings.lib_"));
  const fields = (input: OpeningInput): Record<string, unknown> => {
    const tri = (v: unknown) => (typeof v === "string" ? v.toUpperCase() : v);
    const out: Record<string, unknown> = {
      [LIBRARY_KEYS.doorType]: input.doorType,
      [LIBRARY_KEYS.frameType]: input.frameType,
      [LIBRARY_KEYS.hardwareSet]: input.hardwareSet,
      [LIBRARY_KEYS.securityType]: input.securityType,
      [LIBRARY_KEYS.weatheringSet]: input.weatheringSet,
      [LIBRARY_KEYS.finishSet]: input.finishSet,
      [LIBRARY_KEYS.fire]: tri(input.fire),
      [LIBRARY_KEYS.fireRating]: input.fireRating,
      [LIBRARY_KEYS.egress]: tri(input.egress),
      [LIBRARY_KEYS.accessible]: tri(input.accessible),
      [LIBRARY_KEYS.electrified]: tri(input.electrified),
      [LIBRARY_KEYS.securityDevices]: tri(input.securityDevices),
      [LIBRARY_KEYS.weathering]: tri(input.weathering),
    };
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== ""));
  };

  it("a door that fills no library field gets no library finding", () => {
    expect(lib(model({}))).toStrictEqual([]);
  });

  it("hold is an error, unknown is info, review is a warning, each named on the door", () => {
    const found = lib(model(fields(STAIR_60_PANIC)));
    expect(found.map((f) => [f.rule, f.severity]).sort()).toStrictEqual([
      [LIBRARY_RULE_IDS.set_unmapped, "error"],
      [LIBRARY_RULE_IDS.product_open, "warning"],
      [LIBRARY_RULE_IDS.model_conflict, "error"],
      [LIBRARY_RULE_IDS.model_not_orderable, "error"],
      [LIBRARY_RULE_IDS.not_assignable, "error"],
      [LIBRARY_RULE_IDS.fire_assembly_review, "warning"],
      [LIBRARY_RULE_IDS.fire_closer_unknown, "info"],
      [LIBRARY_RULE_IDS.fire_smoke_review, "warning"],
      [LIBRARY_RULE_IDS.egress_review, "warning"],
      [LIBRARY_RULE_IDS.compatibility_review, "warning"],
    ].sort());
    for (const f of found) {
      expect(f.elementIds).toStrictEqual(["D-1"]);
      expect(f.message.startsWith("D-1: ")).toBe(true);
      expect(f.message.length).toBeLessThanOrEqual(160);
    }
  });

  it("every library rule fires through lint on some made-up door", () => {
    const seen = new Set<string>();
    const inputs: OpeningInput[] = [STAIR_60_PANIC, STC46_OFFICE_ELECTRIFIED, UNKNOWN_RATING, { ...ALL_NO, hardwareSet: "HW-X", frameType: "FT-X", securityType: "SEC-X", weatheringSet: "WT-X", finishSet: "FN-X" }, { ...ALL_NO, securityType: "SEC-EM-READER" }, { ...ALL_NO, securityType: "SEC-NONE", electrified: "yes", securityDevices: "yes", accessible: "yes", weathering: "yes" }, { ...ALL_NO, doorType: "DT-HM-AC-STC40-1.6MM", fire: "yes" }, { ...ALL_NO, weatheringSet: "WT-INT-LIGHT", egress: "" }];
    inputs.forEach((input, i) => lib(model(fields(input), `b15-${i}`)).forEach((f) => seen.add(f.rule)));
    const unreachable = new Set<string>([LIBRARY_RULE_IDS.component_overlap, LIBRARY_RULE_IDS.quantity_unknown]);
    expect([...seen].sort()).toStrictEqual(ALL_LIBRARY_RULE_IDS.filter((r) => !unreachable.has(r)).sort());
  });

  it("codes read as the workbook reads them: spaces at the ends dropped, letters upper case", () => {
    const m = model({ [LIBRARY_KEYS.hardwareSet]: "  hw-ofc-cyl-pass " });
    expect(lib(m).map((f) => f.rule)).not.toContain(LIBRARY_RULE_IDS.set_unknown);
  });

  it("an accepted review finding is hidden; the holds stay", () => {
    const m = model(fields(STAIR_60_PANIC));
    const review = lib(m).find((f) => f.rule === LIBRARY_RULE_IDS.egress_review)!;
    const left = withPackSet(set, () => {
      const engine = new LintEngine();
      engine.build(m);
      return engine.check({ config: DEFAULT_LINT_CONFIG, accepted: new Set([review.id]) }).filter((f) => f.rule.startsWith("openings.lib_"));
    });
    expect(left.some((f) => f.id === review.id)).toBe(false);
    expect(left.filter((f) => f.severity === "error").length).toBe(4);
  });

  // Host gap (the engine fingerprint ask): library records aren't model elements, so a library finding names only the
  // door, and its id is the rule plus the door. Moving the door to another library set keeps the id, so an acceptance
  // made for one set still covers the next. Red until the host can key a finding on what was reviewed.
  it.failing("an acceptance of a library finding doesn't carry over when the door moves to another library set", () => {
    const m = model(fields({ ...ALL_NO, hardwareSet: "HW-OFC-CYL-PASS", egress: "yes" }));
    const moved = apply(set, m, [setValues(["D-1"], { [LIBRARY_KEYS.hardwareSet]: "HW-OFC-MOR-PASS" })]);
    const before = lib(m).find((f) => f.rule === LIBRARY_RULE_IDS.egress_review)!;
    const after = lib(moved).find((f) => f.rule === LIBRARY_RULE_IDS.egress_review)!;
    expect(after.id).not.toBe(before.id);
  });
});

describe("README", () => {
  it("states the basis of every library rule id", () => {
    const readme = readFileSync(join(__dirname, "..", "README.md"), "utf8");
    const basis = readme.slice(readme.indexOf("### The opening library"));
    for (const id of ALL_LIBRARY_RULE_IDS) expect([id, basis.includes(`\`${id}\``)]).toStrictEqual([id, true]);
  });
});
