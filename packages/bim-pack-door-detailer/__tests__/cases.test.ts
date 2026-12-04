/**
 * @jest-environment node
 *
 * Each STR-1 configuration checked the way TLC checks it: the cfg's own invariants and properties, deadlock checked
 * (TLC's default; no case cfg turns it off), stopping at the first violation. 2 passes and 4 expected violations, each
 * the exact property cases.json names, with a counterexample of TLC's length. TLC's committed receipt is required, and
 * its counterexamples and counts must be the explorer's, state for state.
 */
import { explore, STR1_DESIGN, STR1_DESIGN_INVARIANTS, STR1_DESIGN_PROPERTIES, str1Spec, type Str1Constants } from "../src";
import { loadCases, loadReceipt } from "./helpers/formal";

const CASES = loadCases();

const checkLikeTlc = (cfg: (typeof CASES)[number]["cfg"]) =>
  explore(str1Spec(cfg.constants as unknown as Str1Constants, { invariants: cfg.invariants, properties: cfg.properties }), { stopAtFirstViolation: true, checkDeadlock: true });

describe("STR-1 cases, checked as TLC checks them", () => {
  it("cases.json lists 2 passes and 4 expected violations", () => {
    expect(CASES.map((c) => [c.short, c.expected.kind, c.expected.name ?? null])).toEqual([
      ["design", "pass", null],
      ["wrong-rex-input", "invariant", "NoFalseForcedDoorAlarm"],
      ["outside-to-rex", "invariant", "AuthorizedRelease"],
      ["wrong-strike-mode", "invariant", "SecureAtRest"],
      ["wrong-inside-lock", "invariant", "FreeEgress"],
      ["unequal-timers", "pass", null],
    ]);
  });

  it("design.cfg's constants and checks are the ones the rule uses", () => {
    const design = CASES.find((c) => c.short === "design")!.cfg;
    expect(design.constants).toEqual(STR1_DESIGN);
    expect([design.invariants, design.properties]).toEqual([[...STR1_DESIGN_INVARIANTS], [...STR1_DESIGN_PROPERTIES]]);
  });

  it.each([["design", 188], ["unequal-timers", 260]] as const)("%s passes: the whole graph explored, every invariant and FireDoesNotUnlock hold, no deadlock", (short, distinct) => {
    const x = checkLikeTlc(CASES.find((c) => c.short === short)!.cfg);
    expect([x.complete, x.violations, x.distinct]).toEqual([true, [], distinct]);
  });

  it.each(CASES.map((c) => [c.short, c] as const))("%s: no reachable state deadlocks (complete graph, deadlock checked)", (_, c) => {
    const x = explore(str1Spec(c.cfg.constants as unknown as Str1Constants, { invariants: [], properties: [] }), { checkDeadlock: true });
    expect([x.complete, x.violations]).toEqual([true, []]);
  });

  it.each(CASES.filter((c) => c.expected.kind !== "pass").map((c) => [c.short, c] as const))("%s: reproduces its expected violation with TLC's witness length", (_, c) => {
    const x = checkLikeTlc(c.cfg);
    expect(x.complete).toBe(false);
    expect(x.violations.map((v) => [v.kind, v.property, v.trace.length])).toEqual([[c.expected.kind, c.expected.name, c.expected.witnessStates]]);
  });

  it("each fault breaks only its own constant, and the unequal-timer case changes only the three timers", () => {
    const design = CASES.find((c) => c.short === "design")!.cfg;
    const changed = (c: (typeof CASES)[number]) => Object.keys(design.constants).filter((k) => design.constants[k] !== c.cfg.constants[k]);
    for (const c of CASES.filter((k) => k.expected.kind !== "pass")) expect([c.short, changed(c).length]).toEqual([c.short, 1]);
    const timers = CASES.find((c) => c.short === "unequal-timers")!;
    expect(changed(timers)).toEqual(["StrikeTime", "EntryWindow", "ExitUnlock"]);
    expect([timers.cfg.invariants, timers.cfg.properties]).toEqual([design.invariants, design.properties]);
  });

  const receipt = loadReceipt();

  it("TLC's receipt is committed (mandatory)", () => {
    expect(receipt).not.toBeNull();
  });

  it("every counterexample is TLC's own, action for action and state for state", () => {
    for (const c of CASES.filter((k) => k.expected.kind !== "pass")) {
      const tlc = receipt!.cases.find((k) => k.id === c.short)!;
      const ours = checkLikeTlc(c.cfg).violations[0]!;
      expect([c.short, tlc.actual.name, tlc.traceStates]).toEqual([c.short, ours.property, ours.trace.length]);
      expect(tlc.trace.map((s) => [s.action, s.state])).toEqual(ours.trace.map((s) => [s.action, s.state]));
    }
  });

  it("where TLC printed its counts, the explorer's are the same; TLC prints none for a failure among the initial states", () => {
    for (const c of CASES) {
      const tlc = receipt!.cases.find((k) => k.id === c.short)!;
      const ours = checkLikeTlc(c.cfg);
      const initialFailure = ours.violations[0]?.trace.length === 1;
      // Those two runs record null: the explorer's 1/1 there is not a TLC measurement.
      expect([c.short, tlc.generated, tlc.distinct]).toEqual(initialFailure ? [c.short, null, null] : [c.short, ours.generated, ours.distinct]);
    }
  });
});
