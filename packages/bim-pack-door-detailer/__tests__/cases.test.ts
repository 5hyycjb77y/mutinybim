/**
 * @jest-environment node
 *
 * Each configuration checked the way TLC checks it: the cfg's own invariants and properties, deadlock checked (TLC's
 * default; no case cfg turns it off), stopping at the first violation. Every expected verdict is the exact property
 * cases.json names, with a counterexample of TLC's length.
 *
 * DLY-1's design.cfg and no-nuisance.cfg also ask TLC for a liveness property (EventuallyReleased under WF(Tick)).
 * The explorer has no fairness, so it checks every safety check of those cfgs and leaves the liveness property out;
 * cases.json records TLC's verdict for it, and graph.test.ts holds that record to the graph TLC checked it on.
 *
 * Every opening's TLC receipt is required (STR-1's from the P8 round; MOR-1's, STA-1's and CLS-1's from the step 2 run:
 * TLC 2.19, Colab CPU, 4 Dec 2026; MAG-1's from the step 3 run, 6 Dec 2026; ELR-2's, ELR-1's and LE-1's from the
 * step 5 run, 6 Dec 2026), and its counterexamples and counts must be the explorer's, state for state. An opening still
 * waiting on its run (graph/PENDING-TLC.md: DLY-1 on this branch) lists its receipt checks as todos.
 */
import { existsSync } from "node:fs";
import { explore, MODEL_IDS, OPENING_MODELS, type ModelId } from "../src";
import { loadCases, loadReceipt, openingDir, pendingFile, type CaseRow } from "./helpers/formal";

/** cases.json, opening by opening: [case, expected kind, property]. */
const EXPECTED: Readonly<Record<ModelId, readonly (readonly [string, string, string | null])[]>> = {
  "STR-1": [
    ["design", "pass", null],
    ["wrong-rex-input", "invariant", "NoFalseForcedDoorAlarm"],
    ["outside-to-rex", "invariant", "AuthorizedRelease"],
    ["wrong-strike-mode", "invariant", "SecureAtRest"],
    ["wrong-inside-lock", "invariant", "FreeEgress"],
    ["unequal-timers", "pass", null],
  ],
  "MOR-1": [
    ["design", "pass", null],
    ["ept-open", "invariant", "EntryCommandDelivered"],
    ["both-levers-controlled", "invariant", "FreeEgress"],
    ["wrong-rex-input", "invariant", "NoFalseForcedDoorAlarm"],
    ["egress-with-ept-fault", "pass", null],
    ["unequal-timers", "pass", null],
  ],
  "STA-1": [
    ["design", "pass", null],
    ["fire-wrong-side", "invariant", "FireReentry"],
    ["wrong-eu-mode", "invariant", "FireReentry"],
    ["ept-open", "invariant", "SecureAtRest"],
    ["both-levers-controlled", "invariant", "FreeEgress"],
    ["unequal-timers", "pass", null],
  ],
  "CLS-1": [
    ["design", "pass", null],
    ["rex-unlocks", "invariant", "LockdownBlocksElectricalEntry"],
    ["card-bypasses-lockdown", "invariant", "LockdownBlocksElectricalEntry"],
    ["restart-clears-lockdown", "invariant", "LockCommandRetained"],
    ["both-levers-controlled", "invariant", "FreeEgress"],
  ],
  "MAG-1": [
    ["design", "pass", null],
    ["rex-wrong-input", "invariant", "PIRRelease"],
    ["button-bypassed", "invariant", "FreeEgress"],
    ["fire-wrong-side", "invariant", "FireRelease"],
    ["sensor-fail-secure", "invariant", "SensorLossRelease"],
    ["unequal-timers", "pass", null],
  ],
  "DLY-1": [
    ["design", "pass", null],
    ["no-nuisance", "pass", null],
    ["timer-30-instead-15", "invariant", "ReleaseByDeadline"],
    ["nuisance-dip-inverted", "invariant", "NuisanceBound"],
    ["cancel-after-commit", "invariant", "Irrevocable"],
    ["fire-bypassed", "invariant", "FireRelease"],
    ["immediate-egress", "invariant", "FreeEgress"],
    ["restart-retention", "invariant", "ManualResetRequired"],
  ],
  "ELR-2": [
    ["design", "pass", null],
    ["ept-open", "invariant", "RequestServedByBound"],
    ["fire-bypass", "invariant", "FireRelatches"],
    ["mechanically-dogged", "invariant", "FireRelatches"],
    ["outside-wired-to-rex", "invariant", "NoUnauthorizedRetraction"],
    ["retraction-exceeds-grant", "invariant", "RequestServedByBound"],
    ["stroke-restart", "pass", null],
  ],
  "LE-1": [
    ["design", "pass", null],
    ["ungated-actuate", "action", "NoMotorStartWhileLocked"],
    ["short-entry-hold", "invariant", "NoMotorAgainstLockedStrike"],
    ["short-exit-hold", "invariant", "NoMotorAgainstLockedStrike"],
    ["outside-to-rex", "invariant", "NoReleaseFromOutsideWithoutCard"],
    ["fire-to-sequencer", "invariant", "NoPoweredOpenDuringFire"],
    ["dropped-fresh-rex", "invariant", "NoMotorAgainstLockedStrike"],
    ["mid-cycle-power-loss", "invariant", "NoMotorAgainstHeldLatchAcrossPowerStates"],
    ["all-power-exit", "pass", null],
    // Added here, one per competing wait mode (the earlier project's LE-1 had the nine above).
    ["edge-wait", "pass", null],
    ["timer-or-confirm", "pass", null],
    ["native-gate", "invariant", "NoMotorAgainstLockedStrike"],
    ["ack-wait", "pass", null],
  ],
  "ELR-1": [
    ["design", "pass", null],
    ["early-monitor", "invariant", "NoMotorAgainstHeldLatch"],
    ["timer-before-retraction", "invariant", "NoMotorAgainstHeldLatch"],
    ["ept-open-at-start", "invariant", "RequestServedByBound"],
    ["ept-opens-during-motion", "invariant", "NoMotorAgainstHeldLatch"],
    ["lock-power-loss-in-motion", "invariant", "NoMotorAgainstHeldLatch"],
    ["fire-bypassed", "invariant", "FireCancelsRetraction"],
    ["hold-shorter-than-clearance", "invariant", "NoMotorAgainstHeldLatch"],
    ["extra-deadbolt", "invariant", "FreeEgress"],
    ["stroke-restart", "pass", null],
  ],
};

/**
 * The cases that are qualifications (cases.json category), not wiring or setting faults: DLY-1's two, and LE-1's two
 * (one fails, one holds), as the earlier project filed them.
 */
const QUALIFICATIONS: Readonly<Partial<Record<ModelId, readonly string[]>>> = {
  "DLY-1": ["immediate-egress", "restart-retention"],
  "LE-1": ["mid-cycle-power-loss", "all-power-exit"],
};

/** Pass cases other than design, and the constants each may change from design.cfg (MAG-1 names its timers apart). */
const SUPPORTING: Readonly<Record<string, readonly string[]>> = {
  "unequal-timers": ["StrikeTime", "EntryWindow", "ExitUnlock"],
  "egress-with-ept-fault": ["AllowEPTBreak"],
  "MAG-1/unequal-timers": ["GrantTicks", "RexTicks", "PushTicks"],
  "DLY-1/no-nuisance": ["NuisanceTicks"],
  // The ELR openings' regression for NewStrokeStartsAtZero: design's constants, fewer checks.
  "stroke-restart": [],
  "LE-1/edge-wait": ["EdgeWait"],
  "LE-1/timer-or-confirm": ["TimerOrConfirm"],
  "LE-1/ack-wait": ["AckWait"],
};
const supporting = (id: ModelId, short: string) => SUPPORTING[`${id}/${short}`] ?? SUPPORTING[short];

/**
 * Faults that change more than one switch, or a setting, as the earlier project's configs do: a short timer, or a fault
 * that only shows with a longer stroke or a second fault beside it.
 */
const FAULT_CHANGES: Readonly<Record<string, readonly string[]>> = {
  "ELR-2/retraction-exceeds-grant": ["StrikeTime"],
  "ELR-1/early-monitor": ["EarlyMonitor", "RetractionTicks"],
  "ELR-1/timer-before-retraction": ["BypassGate", "TimerOrConfirm"],
  "ELR-1/hold-shorter-than-clearance": ["EntryWindow", "ExitUnlock", "StrikeTime"],
  "LE-1/short-entry-hold": ["StrikeTime"],
  "LE-1/short-exit-hold": ["ExitUnlock"],
};

const OPENINGS = MODEL_IDS.map((id) => ({ id, model: OPENING_MODELS[id], dir: openingDir(id), cases: loadCases(openingDir(id)) }));

describe.each(OPENINGS)("$id cases, checked as TLC checks them", ({ id, model, dir, cases }) => {
  const liveness: readonly string[] = model.livenessProperties ?? [];
  /** The cfg's properties the explorer can check: all but the liveness ones, which are TLC's alone. */
  const safety = (cfg: CaseRow["cfg"]) => cfg.properties.filter((p) => !liveness.includes(p));
  const checkLikeTlc = (cfg: CaseRow["cfg"]) =>
    explore(model.spec(cfg.constants, { invariants: cfg.invariants, properties: safety(cfg) }), { stopAtFirstViolation: true, checkDeadlock: true });
  const design = cases.find((c) => c.short === "design")!.cfg;

  it("cases.json lists the expected verdicts", () => {
    expect(cases.map((c) => [c.short, c.expected.kind, c.expected.name ?? null])).toEqual(EXPECTED[id]);
  });

  it("design.cfg's constants and checks are the ones the port and the rules use; its liveness properties are the model's TLC-only list", () => {
    expect(design.constants).toEqual(model.design);
    expect([design.invariants, safety(design)]).toEqual([[...model.designInvariants], [...model.designProperties]]);
    expect(design.properties.filter((p) => liveness.includes(p))).toEqual([...liveness]);
  });

  it("the cases.json category is design, fault or qualification where it is given (a qualification may pass), and every qualification is listed", () => {
    const rows = cases;
    const given = rows.filter((c) => c.category !== undefined);
    expect(given.every((c) => ["design", "fault", "qualification"].includes(c.category!) && (c.category === "qualification" || (c.category === "design") === (c.expected.kind === "pass")))).toBe(true);
    expect(rows.filter((c) => c.category === "qualification").map((c) => c.short)).toEqual([...(QUALIFICATIONS[id] ?? [])]);
  });

  it.each(cases.filter((c) => c.expected.kind === "pass").map((c) => [c.short, c] as const))("%s passes: the whole graph explored, every check holds, no deadlock", (_, c) => {
    const x = checkLikeTlc(c.cfg);
    expect([x.complete, x.violations, x.distinct]).toEqual([true, [], c.completeGraph.states]);
  });

  it.each(cases.map((c) => [c.short, c] as const))("%s: no reachable state deadlocks (complete graph, deadlock checked)", (_, c) => {
    const x = explore(model.spec(c.cfg.constants, { invariants: [], properties: [] }), { checkDeadlock: true });
    expect([x.complete, x.violations]).toEqual([true, []]);
  });

  it.each(cases.filter((c) => c.expected.kind !== "pass").map((c) => [c.short, c] as const))("%s: reproduces its expected violation with TLC's witness length", (_, c) => {
    const x = checkLikeTlc(c.cfg);
    expect(x.complete).toBe(false);
    expect(x.violations.map((v) => [v.kind, v.property, v.trace.length])).toEqual([[c.expected.kind, c.expected.name, c.expected.witnessStates]]);
  });

  it("each fault breaks only its own switch or setting; a qualification changes nothing and checks what design doesn't; each supporting pass case changes only what it names, and checks a subset of design's", () => {
    const changed = (c: CaseRow) => Object.keys(design.constants).filter((k) => design.constants[k] !== c.cfg.constants[k]);
    const qualifications = QUALIFICATIONS[id] ?? [];
    for (const c of cases.filter((k) => k.expected.kind !== "pass" && !qualifications.includes(k.short))) {
      const named = FAULT_CHANGES[`${id}/${c.short}`];
      if (named) {
        expect([c.short, [...changed(c)].sort()]).toEqual([c.short, named]);
        continue;
      }
      // A switch, or (DLY-1) one of the controller's two settings: its nuisance or total delay.
      const settings = id === "DLY-1" ? ["NuisanceTicks", "ReleaseTicks"] : [];
      expect([c.short, changed(c).length, [...model.switches, ...settings].includes(changed(c)[0]!)]).toEqual([c.short, 1, true]);
    }
    for (const c of cases.filter((k) => qualifications.includes(k.short))) {
      const added = c.cfg.invariants.filter((n) => !design.invariants.includes(n));
      // A failing qualification adds exactly the check it fails; a passing one (LE-1's all-power-exit) adds what it holds.
      expect([c.short, changed(c), c.expected.kind === "pass" ? added.length > 0 : added]).toEqual([c.short, [], c.expected.kind === "pass" ? true : [c.expected.name]]);
      expect([c.short, added.every((n) => (model.qualificationInvariants ?? []).includes(n))]).toEqual([c.short, true]);
    }
    for (const c of cases.filter((k) => k.expected.kind === "pass" && k.short !== "design" && !qualifications.includes(k.short))) {
      expect([c.short, changed(c)]).toEqual([c.short, supporting(id, c.short)]);
      expect(c.cfg.invariants.every((n) => design.invariants.includes(n)) && c.cfg.properties.every((n) => design.properties.includes(n))).toBe(true);
    }
  });

  if (existsSync(pendingFile(dir))) {
    it.todo(`${id}: TLC's receipt, its counterexamples state for state and its counts (waits on the TLC run)`);
    return;
  }

  const receipt = loadReceipt(dir);

  it("TLC's receipt is committed (mandatory)", () => {
    expect(receipt).not.toBeNull();
  });

  it("every counterexample is TLC's own, action for action and state for state", () => {
    for (const c of cases.filter((k) => k.expected.kind !== "pass")) {
      const tlc = receipt!.cases.find((k) => k.id === c.short)!;
      const ours = checkLikeTlc(c.cfg).violations[0]!;
      expect([c.short, tlc.actual.name, tlc.traceStates]).toEqual([c.short, ours.property, ours.trace.length]);
      expect(tlc.trace.map((s) => [s.action, s.state])).toEqual(ours.trace.map((s) => [s.action, s.state]));
    }
  });

  it("where TLC printed its counts, the explorer's are the same; TLC prints none for a failure among the initial states", () => {
    for (const c of cases) {
      const tlc = receipt!.cases.find((k) => k.id === c.short)!;
      const ours = checkLikeTlc(c.cfg);
      const initialFailure = ours.violations[0]?.trace.length === 1;
      // Those runs record null: the explorer's 1/1 there is not a TLC measurement.
      expect([c.short, tlc.generated, tlc.distinct]).toEqual(initialFailure ? [c.short, null, null] : [c.short, ours.generated, ours.distinct]);
    }
  });
});
