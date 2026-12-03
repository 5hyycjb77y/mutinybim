/**
 * @jest-environment node
 *
 * Each STR-1 configuration checked the way TLC checks it: the cfg's own invariants and properties, stopping at the
 * first violation. 1 pass and 4 expected violations, each the exact property cases.json names, with a counterexample
 * of TLC's length. Once TLC's receipt is committed, the counterexamples must be TLC's own, state for state.
 */
import { explore, STR1_DESIGN, STR1_DESIGN_INVARIANTS, STR1_DESIGN_PROPERTIES, str1Spec, type Str1Constants } from "../src";
import { loadCases, loadReceipt } from "./helpers/formal";

const CASES = loadCases();

const checkLikeTlc = (cfg: (typeof CASES)[number]["cfg"]) =>
  explore(str1Spec(cfg.constants as unknown as Str1Constants, { invariants: cfg.invariants, properties: cfg.properties }), { stopAtFirstViolation: true });

describe("STR-1 cases, checked as TLC checks them", () => {
  it("cases.json lists 1 pass and 4 expected violations", () => {
    expect(CASES.map((c) => [c.short, c.expected.kind, c.expected.name ?? null])).toEqual([
      ["design", "pass", null],
      ["wrong-rex-input", "invariant", "NoFalseForcedDoorAlarm"],
      ["outside-to-rex", "invariant", "AuthorizedRelease"],
      ["wrong-strike-mode", "invariant", "SecureAtRest"],
      ["wrong-inside-lock", "invariant", "FreeEgress"],
    ]);
  });

  it("design.cfg's constants and checks are the ones the rule uses", () => {
    const design = CASES.find((c) => c.short === "design")!.cfg;
    expect(design.constants).toEqual(STR1_DESIGN);
    expect([design.invariants, design.properties]).toEqual([[...STR1_DESIGN_INVARIANTS], [...STR1_DESIGN_PROPERTIES]]);
  });

  it("design passes: the whole graph explored, every invariant and FireDoesNotUnlock hold", () => {
    const x = checkLikeTlc(CASES.find((c) => c.short === "design")!.cfg);
    expect([x.complete, x.violations, x.distinct]).toEqual([true, [], 188]);
  });

  it.each(CASES.filter((c) => c.expected.kind !== "pass").map((c) => [c.short, c] as const))("%s: reproduces its expected violation with TLC's witness length", (_, c) => {
    const x = checkLikeTlc(c.cfg);
    expect(x.complete).toBe(false);
    expect(x.violations.map((v) => [v.kind, v.property, v.trace.length])).toEqual([[c.expected.kind, c.expected.name, c.expected.witnessStates]]);
  });

  it("each fault breaks only its own constant: the four fault configs differ from design in exactly one constant", () => {
    const design = CASES.find((c) => c.short === "design")!.cfg.constants;
    for (const c of CASES.filter((k) => k.short !== "design")) {
      const changed = Object.keys(design).filter((k) => design[k] !== c.cfg.constants[k]);
      expect([c.short, changed.length]).toEqual([c.short, 1]);
    }
  });

  const receipt = loadReceipt();
  (receipt ? it : it.skip)("with TLC's receipt: every counterexample is TLC's own, action for action and state for state", () => {
    for (const c of CASES.filter((k) => k.expected.kind !== "pass")) {
      const tlc = receipt!.cases.find((k) => k.id === c.short)!;
      const ours = checkLikeTlc(c.cfg).violations[0]!;
      expect([c.short, tlc.actual.name, tlc.traceStates]).toEqual([c.short, ours.property, ours.trace.length]);
      expect(tlc.trace.map((s) => [s.action, s.state])).toEqual(ours.trace.map((s) => [s.action, s.state]));
    }
  });
});
