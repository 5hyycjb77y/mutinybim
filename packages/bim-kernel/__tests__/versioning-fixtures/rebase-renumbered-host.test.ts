/**
 * @jest-environment node
 *
 * Versioning fixture, part A: a branch's duct takeoff, rebased with `rebaseCommands` and merged with
 * `threeWayMerge` + `landMergePart`, after Main deleted, dragged, split or rebuilt the trunk piece it takes off
 * from. Real commands only (see renumbered-host.ts).
 *
 * The `it(...)` tests pin today's behaviour on upstream main 00bc2a0e. The `it.failing(...)` tests state the
 * result we'd want; each fails today, and passes once a rebase re-finds the host by position (or refuses when
 * nothing is under the drawn point). Flip them to `it` when that lands.
 */
import { rebaseCommands, validateModel, type Command, type ModelState } from "../../src";
import { landMergePart, threeWayMerge } from "../../src/branches/merge";
import { L3, MAIN, SERPENTINE, SERPENTINE_TAKEOFF, at, model, pieceUnder, refusal, seg, side, takeoff, tapOf, type P } from "./renumbered-host";

interface Case {
  readonly trunk: P[];
  readonly main: (base: ModelState) => Command[];
  readonly branch: Command;
}

const CASES = {
  delete: { trunk: L3, main: () => MAIN.delete(), branch: takeoff("trunk-s2") },
  drag: { trunk: L3, main: () => MAIN.drag(), branch: takeoff("trunk-s2") },
  split: { trunk: L3, main: () => MAIN.split(), branch: takeoff("trunk-s2") },
  /** trunk-s2 becomes the next leg along, as Station 9's d03-s2 did after #505. */
  rebuild: { trunk: L3, main: (b: ModelState) => MAIN.rebuild(b, L3, 1), branch: takeoff("trunk-s2") },
  /** C2: a serpentine trunk rebuilt without its first two points; trunk-s2 is now a parallel leg 20 ft away. */
  c2: { trunk: SERPENTINE, main: (b: ModelState) => MAIN.rebuild(b, SERPENTINE, 2), branch: takeoff("trunk-s2", SERPENTINE_TAKEOFF) },
} satisfies Record<string, Case>;

function fixture(c: Case) {
  const base = model(c.trunk);
  const main = side(base, c.main(base));
  const rebase = rebaseCommands(base, main.head, [c.branch]);
  const branch = side(base, [c.branch]);
  const merged = threeWayMerge(at(base), at(main.head), at(branch.head), branch.changed, main.changed, {
    branch: { added: branch.added, removed: branch.removed },
    main: { added: main.added, removed: main.removed },
  });
  const landed = landMergePart(main.head, merged.writes, { add: merged.addConnections, remove: merged.removeConnections });
  const drawnAt = (c.branch as Extract<Command, { type: "route_run" }>).points[0] as P;
  return { base, main, rebase, merged, landed, pieceUnderDrawn: pieceUnder(main.head, drawnAt) };
}

const conflictOf = (r: ReturnType<typeof rebaseCommands>) => r.conflicts.map((c) => ({ code: c.code, message: c.message, elementIds: c.elementIds, fieldConflicts: c.fieldConflicts }));
const mergeOf = (f: ReturnType<typeof fixture>) => ({
  conflicts: f.merged.conflicts.map((c) => ({ elementId: c.elementId, kind: c.kind })),
  autoMerged: f.merged.autoMerged ?? [],
  writes: f.merged.writes.map((w) => w.elementId),
  landing: refusal(f.landed),
});

describe("versioning fixture A: a takeoff on a trunk piece Main changed, rebased and merged (today, 00bc2a0e)", () => {
  it("delete: the rebase conflicts (the host is gone); the merge conflicts on the host", () => {
    const f = fixture(CASES.delete);
    expect(f.rebase.status).toBe("conflict");
    expect(conflictOf(f.rebase)).toEqual([{ code: "element_not_found", message: "Element trunk-s2 does not exist", elementIds: ["trunk-s2"], fieldConflicts: [] }]);
    expect(tapOf(f.rebase.originalAfter)?.host).toEqual({ segmentId: "trunk-s2", s: 3048, side: -1 });
    expect(f.rebase.rebasedAfter).toBeNull();
    expect(mergeOf(f)).toEqual({ conflicts: [{ elementId: "trunk-s2", kind: "deleted_on_main" }], autoMerged: [], writes: ["br-s1", "br-f1"], landing: { code: "disconnected", message: "Conical tap isn't on a trunk" } });
  });

  it("split: the rebase conflicts (the station is past the shortened head); the merge auto-merges the host and only the landing refuses", () => {
    const f = fixture(CASES.split);
    expect(f.pieceUnderDrawn).toBe("sp-s1");
    expect(f.rebase.status).toBe("conflict");
    expect(conflictOf(f.rebase)).toEqual([{ code: "outside_host", message: "Conical tap (8\"Ø) would be within 0'-11 13/16\" of the end of 14\"x10\" supply air duct", elementIds: ["br-f1", "trunk-s2"], fieldConflicts: [] }]);
    expect(mergeOf(f)).toEqual({ conflicts: [], autoMerged: ["trunk-s2"], writes: ["br-s1", "br-f1", "trunk-s2"], landing: { code: "outside_host", message: "Conical tap (8\"Ø) would be within 0'-11 13/16\" of the end of 14\"x10\" supply air duct" } });
  });

  it("rebuild (trunk-s2 is the next leg along): the rebase conflicts (the branch would leave along the new leg); the merge auto-merges the host and only the landing refuses", () => {
    const f = fixture(CASES.rebuild);
    expect(f.pieceUnderDrawn).toBe("trunk-s1");
    expect(f.rebase.status).toBe("conflict");
    expect(conflictOf(f.rebase)).toEqual([{ code: "unsupported_geometry", message: "The branch has to leave 14\"x10\" supply air duct from its side", elementIds: ["trunk-s2"], fieldConflicts: [] }]);
    expect(mergeOf(f)).toEqual({ conflicts: [], autoMerged: ["trunk-s2"], writes: ["br-s1", "br-f1", "trunk-s2"], landing: { code: "disconnected", message: "8\"Ø supply air duct is 159.806\" away from what it connects to" } });
  });

  it("drag (the leg moved 2 ft, id kept): the rebase says rebased, the tap follows the leg at the same station and the branch duct is 2 ft shorter", () => {
    const f = fixture(CASES.drag);
    expect(f.pieceUnderDrawn).toBeUndefined();
    expect(f.rebase.status).toBe("rebased");
    expect(tapOf(f.rebase.originalAfter)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: -1 }, position: { x: 6096, y: 3048 } });
    expect(tapOf(f.rebase.rebasedAfter)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: -1 }, position: { x: 6705.6, y: 3048 } });
    expect(seg(f.rebase.rebasedAfter, "br-s1")).toMatchObject({ start: { x: 6883.4, y: 3048 }, end: { x: 8534.4, y: 3048 } });
    expect(mergeOf(f)).toEqual({ conflicts: [], autoMerged: ["trunk-s2"], writes: ["br-s1", "br-f1", "trunk-s2"], landing: { code: "disconnected", message: "8\"Ø supply air duct is 24\" away from what it connects to" } });
  });

  it("C2, current behaviour (the hole, #638): the rebase says rebased, the tap lands on the parallel leg 20 ft from where it was drawn, and the model checks clean", () => {
    const f = fixture(CASES.c2);
    expect(f.pieceUnderDrawn).toBeUndefined();
    expect(f.rebase.status).toBe("rebased");
    expect(f.rebase.conflicts).toEqual([]);
    // Drawn on the leg at x = 10 ft; replayed by id onto the leg at x = 30 ft, on its other side.
    expect(tapOf(f.rebase.originalAfter)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: -1 }, position: { x: 3048, y: 3048 } });
    expect(tapOf(f.rebase.rebasedAfter)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: 1 }, position: { x: 9144, y: 3048 } });
    expect(seg(f.rebase.rebasedAfter, "br-s1")).toMatchObject({ start: { x: 9321.8, y: 3048 }, end: { x: 15240, y: 3048 } });
    expect(validateModel(f.rebase.rebasedAfter as ModelState)).toEqual([]);
    // The two diffs name the same ids and the same modified field: the move is inside the added records.
    expect(f.rebase.originalDiff?.changedIds).toEqual(["br-f1", "br-s1", "trunk-s2"]);
    expect(f.rebase.rebasedDiff?.changedIds).toEqual(["br-f1", "br-s1", "trunk-s2"]);
    expect(f.rebase.rebasedDiff?.modified.map((m) => [m.id, m.fields.map((x) => x.path)])).toEqual([["trunk-s2", ["branches"]]]);
    // The merge path still stops it, at the landing only.
    expect(mergeOf(f)).toEqual({ conflicts: [], autoMerged: ["trunk-s2"], writes: ["br-s1", "br-f1", "trunk-s2"], landing: { code: "disconnected", message: "8\"Ø supply air duct is 226\" away from what it connects to" } });
  });
});

describe("versioning fixture A: the result we'd want (fails today; flip to it() when the rebase re-finds hosts by position)", () => {
  it.failing("C2: nothing of the system is under the drawn point, so the rebase conflicts", () => {
    expect(fixture(CASES.c2).rebase.status).toBe("conflict");
  });

  it.failing("rebuild: the drawn point is on trunk-s1 now, so the rebase re-finds the host there and says rebased", () => {
    const f = fixture(CASES.rebuild);
    expect(f.rebase.status).toBe("rebased");
    expect(tapOf(f.rebase.rebasedAfter)?.host?.segmentId).toBe("trunk-s1");
  });

  it.failing("split: the drawn point is on the new tail sp-s1, so the rebase re-finds the host there and says rebased", () => {
    const f = fixture(CASES.split);
    expect(f.rebase.status).toBe("rebased");
    expect(tapOf(f.rebase.rebasedAfter)?.host?.segmentId).toBe("sp-s1");
  });
});
