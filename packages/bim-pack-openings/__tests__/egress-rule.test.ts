/** @jest-environment node */
// OP-6: egress on an electrified opening. Made-up doors, sets and tables only; no device is named.
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import { commandSchema, executeCommand, withUpgradePolicy, type BimElement, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { DEFAULT_LINT_CONFIG, LintEngine, lintEdit } from "@permitzip/bim-lint";
import { LOCK_STATES, OCCUPANT_LOAD_KEY, RULE_IDS, blockedStates } from "../src";
import { saveExitTable } from "./fixtures/exit-table";
import { apply, door, emptyModel, level, openingsSet, saveSet, setValues, wall, withElement } from "./helpers/model";

const set = openingsSet();
const R = RULE_IDS;

interface Opts {
  readonly lock?: string;
  readonly side?: string;
  readonly load?: unknown;
  readonly assign?: boolean;
}

/** One unrated exit door D-1 that swings with egress, with a good set HW-1; only the lock fields vary. */
function exitDoor(o: Opts = {}): ModelState {
  const values: Record<string, unknown> = { "architecture.door_operation": "SINGLE_SWING_LEFT", "openings.egress_direction": "INWARD" };
  if (o.load !== null) values[OCCUPANT_LOAD_KEY] = o.load ?? 60;
  return apply(set, emptyModel("openings-egress-rule"), [
    level,
    wall("W-1", 0),
    { ...door("D-1", "W-1", values, 900), side: 1 },
    saveSet("HW-1", { electrifiedLock: o.lock, egressSide: o.side }),
    ...(o.assign === false ? [] : [setValues(["D-1"], { "openings.hardware_set": "HW-1" })]),
    saveExitTable(),
  ]);
}

const onDoor = (m: ModelState) => runPackLint(m, set).filter((f) => f.rule.startsWith("openings.") && f.elementIds.includes("D-1"));
const rules = (m: ModelState) => onDoor(m).map((f) => f.rule).sort();

describe("the lock's states", () => {
  const name = (s: (typeof LOCK_STATES)[number]) => `power ${s.power}, ${s.command}`;

  it("are power on or off, times secured or released", () => {
    expect(LOCK_STATES.map(name)).toEqual(["power on, released", "power on, secured", "power off, released", "power off, secured"]);
  });

  it.each([
    [undefined, undefined, []],
    ["none", undefined, []],
    ["fail_safe", "free", []],
    ["fail_secure", "free", []],
    ["fail_safe", "held_when_locked", ["power on, secured"]],
    ["fail_secure", "held_when_locked", ["power on, secured", "power off, released", "power off, secured"]],
  ] as const)("a %s lock whose egress side is %s blocks egress in %j", (lock, side, want) => {
    expect(blockedStates({ electrifiedLock: lock, egressSide: side }).map(name)).toEqual(want);
  });
});

describe("egress_blocked", () => {
  it("a fail-secure lock that holds the egress side blocks egress while secured and when power is lost", () => {
    const out = onDoor(exitDoor({ lock: "fail_secure", side: "held_when_locked" }));
    expect(out.map((f) => [f.rule, f.severity, f.elementIds])).toEqual([[R.egressBlocked, "error", ["D-1"]]]);
    expect(out[0]!.message).toBe("D-1: hardware set HW-1's fail-secure electrified lock holds the egress side, so people can't get out in one motion while it's secured or whenever power is lost.");
  });

  it("a fail-safe lock that holds the egress side blocks egress while powered and secured", () => {
    const out = onDoor(exitDoor({ lock: "fail_safe", side: "held_when_locked" }));
    expect(out.map((f) => f.rule)).toEqual([R.egressBlocked]);
    expect(out[0]!.message).toBe("D-1: hardware set HW-1's fail-safe electrified lock holds the egress side, so people can't get out in one motion while it's powered and secured.");
  });

  it.each([
    ["fail_safe", "free"],
    ["fail_secure", "free"],
    ["none", undefined],
    [undefined, undefined],
  ])("a %s lock whose egress side is %s passes", (lock, side) => {
    expect(rules(exitDoor({ lock, side }))).toEqual([]);
  });

  it("a door that isn't an exit door (no occupant load) isn't checked", () => {
    expect(rules(exitDoor({ lock: "fail_secure", side: "held_when_locked", load: null }))).toEqual([]);
  });

  it("an exit door whose load doesn't read is still checked for its lock", () => {
    const m = exitDoor({ lock: "fail_secure", side: "held_when_locked" });
    const d = m.elements["D-1"] as BimElement & { values?: Record<string, unknown> };
    const odd = withElement(m, { ...d, values: { ...(d.values ?? {}), [OCCUPANT_LOAD_KEY]: "lots" } } as BimElement);
    expect(rules(odd)).toEqual([R.egressBlocked, R.exitNotChecked].sort());
  });

  it("a door with no readable set is hardware_set_missing's claim, not this rule's", () => {
    expect(rules(exitDoor({ lock: "fail_secure", side: "held_when_locked", assign: false }))).toEqual([R.hardwareSetMissing]);
  });
});

describe("reads: editing the set re-checks the door per edit", () => {
  function edit(before: ModelState, raw: unknown) {
    return withPackSet(set, () =>
      withUpgradePolicy(() => true, () => {
        const engine = new LintEngine();
        engine.build(before);
        const res = executeCommand(before, commandSchema.parse(raw));
        if (!res.ok) throw new Error(res.error.message);
        const after = { ...res.model, revision: (before.revision + 1) as Revision };
        return lintEdit(engine, { before, after, changedIds: [...res.changedIds, ...res.removedIds].map(String), options: { config: DEFAULT_LINT_CONFIG } });
      }),
    );
  }

  it("holding the egress side raises the finding, and freeing it resolves it", () => {
    const free = exitDoor({ lock: "fail_secure", side: "free" });
    const raised = edit(free, saveSet("HW-1", { electrifiedLock: "fail_secure", egressSide: "held_when_locked" }, "HW-1"));
    expect(raised.status).toBe("ok");
    expect(raised.new.map((f) => f.rule)).toContain(R.egressBlocked);
    const held = exitDoor({ lock: "fail_secure", side: "held_when_locked" });
    const id = onDoor(held)[0]!.id;
    const freed = edit(held, saveSet("HW-1", { electrifiedLock: "fail_secure", egressSide: "free" }, "HW-1"));
    expect(freed.status).toBe("ok");
    expect(freed.resolved).toContain(id);
  });
});
