/**
 * @jest-environment node
 *
 * The override list (override-check.ts): the check itself on hand-made records, then fitted to `rebaseCommands`
 * on the renumbered-host models (real commands). Origin: Station 9's heavy chain at c4b03d6c
 * (expected.json:43-93, run-chain.mts:91-101).
 */
import { asElementId, rebaseCommands, type BimElement, type Command, type ModelState } from "../../src";
import { ADDED, REMOVED, checkOverrides, checkRebase, differingFields, type OverrideEntry } from "./override-check";
import { L3, MAIN, SERPENTINE, SERPENTINE_TAKEOFF, model, side, takeoff, type P } from "./renumbered-host";

function part(id: string, fields: Record<string, unknown>): BimElement {
  return { id: asElementId(id), kind: "part", typeId: "t-1", version: 1, authoredRev: {}, ...fields } as unknown as BimElement;
}

describe("checkOverrides: the fields allowed to differ, per element, with a reason", () => {
  const before = { a: part("a", { mark: "A", position: { x: 0, y: 0 }, values: { cfm: 300, serves: "Zone 1" } }) };

  it("passes when nothing differs and nothing is listed; bookkeeping (version, authoredRev) and key order don't count", () => {
    const after = { a: { ...part("a", { values: { serves: "Zone 1", cfm: 300 }, position: { y: 0, x: 0 }, mark: "A" }), version: 7, authoredRev: { mark: 7 } } as BimElement };
    expect(checkOverrides(before, after, [])).toEqual({ ok: true, unexplained: [], stale: [], explained: [] });
  });

  it("fails on a difference no entry lists", () => {
    const after = { a: part("a", { mark: "A", position: { x: 610, y: 0 }, values: { cfm: 300, serves: "Zone 1" } }) };
    expect(checkOverrides(before, after, [])).toEqual({ ok: false, unexplained: [{ elementId: "a", fields: ["position"] }], stale: [], explained: [] });
  });

  it("passes when an entry lists the difference, and says why", () => {
    const after = { a: part("a", { mark: "A", position: { x: 610, y: 0 }, values: { cfm: 300, serves: "Zone 1" } }) };
    const entries: OverrideEntry[] = [{ elementId: "a", fields: ["position"], reason: "moved 2 ft to clear the beam" }];
    expect(checkOverrides(before, after, entries)).toEqual({ ok: true, unexplained: [], stale: [], explained: [{ elementId: "a", fields: ["position"], reason: "moved 2 ft to clear the beam" }] });
  });

  it("fails on a stale entry: its element no longer differs in any field it lists", () => {
    const entries: OverrideEntry[] = [{ elementId: "a", fields: ["position"], reason: "moved 2 ft to clear the beam" }];
    expect(checkOverrides(before, before, entries)).toEqual({ ok: false, unexplained: [], stale: entries, explained: [] });
  });

  it("an entry allows its fields to differ, it doesn't require all of them to", () => {
    const after = { a: part("a", { mark: "A", position: { x: 610, y: 0 }, values: { cfm: 300, serves: "Zone 1" } }) };
    const entries: OverrideEntry[] = [{ elementId: "a", fields: ["position", "mark"], reason: "moved and maybe renamed" }];
    expect(checkOverrides(before, after, entries).ok).toBe(true);
  });

  it("opens values one level: listing values.cfm doesn't cover values.serves", () => {
    const after = { a: part("a", { mark: "A", position: { x: 0, y: 0 }, values: { cfm: 350, serves: "Zone 2" } }) };
    expect(differingFields(before.a, after.a)).toEqual(["values.cfm", "values.serves"]);
    const r = checkOverrides(before, after, [{ elementId: "a", fields: ["values.cfm"], reason: "rebalanced" }]);
    expect(r.unexplained).toEqual([{ elementId: "a", fields: ["values.serves"] }]);
  });

  it("an element only one side has differs as ADDED or REMOVED (Station 9's \"added\" and \"not built\")", () => {
    const b = part("b", { mark: "B" });
    expect(checkOverrides(before, { ...before, b }, []).unexplained).toEqual([{ elementId: "b", fields: [ADDED] }]);
    expect(checkOverrides({ ...before, b }, before, []).unexplained).toEqual([{ elementId: "b", fields: [REMOVED] }]);
    expect(checkOverrides({ ...before, b }, before, [{ elementId: "b", fields: [REMOVED], reason: "the engine no longer makes it" }]).ok).toBe(true);
  });
});

describe("checkRebase: a rebased result whose outcome differs from the original in an unlisted way is a conflict", () => {
  function rebase(trunkPoints: P[], main: (base: ModelState) => Command[], branch: Command) {
    const base = model(trunkPoints);
    const head = side(base, main(base)).head;
    return { base, head, result: rebaseCommands(base, head, [branch]) };
  }
  const c2 = () => rebase(SERPENTINE, (b) => MAIN.rebuild(b, SERPENTINE, 2), takeoff("trunk-s2", SERPENTINE_TAKEOFF));
  const drag = () => rebase(L3, () => MAIN.drag(), takeoff("trunk-s2"));
  const harmless = () => rebase(L3, () => MAIN.unrelated(), takeoff("trunk-s2"));
  /** What a reviewer accepts after Main dragged the host leg 2 ft east. */
  const DRAG_ACCEPTED: OverrideEntry[] = [
    { elementId: "br-f1", fields: ["ports", "position"], reason: "Main dragged trunk-s2 2 ft east; the tap keeps its station and moves with it" },
    { elementId: "br-s1", fields: ["start"], reason: "the branch duct starts at the moved tap, 2 ft shorter" },
  ];

  it("C2: rebaseCommands says rebased; with no entries the moved tap is caught and it becomes a conflict", () => {
    const { base, head, result } = c2();
    expect(result.status).toBe("rebased");
    expect(checkRebase(base, head, result, [])).toEqual({
      status: "conflict",
      reasons: [
        "br-f1: host, ports, position differ from the original outcome, and no override lists them",
        "br-s1: start differs from the original outcome, and no override lists it",
      ],
      overrides: { ok: false, unexplained: [{ elementId: "br-f1", fields: ["host", "ports", "position"] }, { elementId: "br-s1", fields: ["start"] }], stale: [], explained: [] },
    });
  });

  it("C2: entries written for a drag don't cover it either: the tap changed sides (host), and nothing lists that", () => {
    const { base, head, result } = c2();
    const out = checkRebase(base, head, result, DRAG_ACCEPTED);
    expect(out.status).toBe("conflict");
    expect(out.overrides?.unexplained).toEqual([{ elementId: "br-f1", fields: ["host"] }]);
  });

  it("a harmless rebase (Main added an unrelated run) passes with no entries and stays rebased", () => {
    const { base, head, result } = harmless();
    expect(result.status).toBe("rebased");
    expect(checkRebase(base, head, result, [])).toEqual({ status: "rebased", reasons: [], overrides: { ok: true, unexplained: [], stale: [], explained: [] } });
  });

  it("the harmless rebase with a stale entry fails: the entry explains a difference that isn't there", () => {
    const { base, head, result } = harmless();
    expect(checkRebase(base, head, result, DRAG_ACCEPTED)).toMatchObject({
      status: "conflict",
      reasons: [
        "br-f1: an override lists ports, position (\"Main dragged trunk-s2 2 ft east; the tap keeps its station and moves with it\"), but it no longer differs",
        "br-s1: an override lists start (\"the branch duct starts at the moved tap, 2 ft shorter\"), but it no longer differs",
      ],
    });
  });

  it("drag: the differences a reviewer listed are explained and it stays rebased; drop one entry and it is a conflict again", () => {
    const { base, head, result } = drag();
    expect(checkRebase(base, head, result, DRAG_ACCEPTED)).toMatchObject({ status: "rebased", reasons: [], overrides: { ok: true, explained: [{ elementId: "br-f1", fields: ["ports", "position"] }, { elementId: "br-s1", fields: ["start"] }] } });
    expect(checkRebase(base, head, result, DRAG_ACCEPTED.slice(0, 1)).overrides?.unexplained).toEqual([{ elementId: "br-s1", fields: ["start"] }]);
  });

  it("a rebase that already conflicts stays a conflict, with the rebase's own refusal as the reason", () => {
    const { base, head, result } = rebase(L3, () => MAIN.split(), takeoff("trunk-s2"));
    expect(checkRebase(base, head, result, [])).toEqual({
      status: "conflict",
      reasons: ["step 0 (route_run) was refused: Conical tap (8\"Ø) would be within 0'-11 13/16\" of the end of 14\"x10\" supply air duct"],
      overrides: null,
    });
  });
});
