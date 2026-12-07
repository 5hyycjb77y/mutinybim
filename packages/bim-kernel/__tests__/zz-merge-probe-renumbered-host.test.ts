/**
 * @jest-environment node
 *
 * Probe (local): what main's branch merge does today when a branch adds a duct
 * takeoff on a trunk piece and Main deletes that piece, or changes it but keeps
 * its id. Every test asserts today's behaviour, not what we'd like.
 *
 * Rerun on upstream main 00bc2a0e (field-level three-way merge). What changed
 * from 4e1f8fff: a conflict now carries its `kind` (A); and when Main moved,
 * rebuilt or split the host piece (B1-B3), threeWayMerge no longer conflicts:
 * Main changed the piece's geometry, the branch changed its `branches` list,
 * the fields are disjoint and `branches` is not a graph-coupling key, so the
 * host is auto-merged and written. Only the landing (checkEdit) refuses it.
 *
 * All records come from real commands (route_run, delete_elements, drag_run,
 * split_run); none is built by hand. A takeoff is not a model `Connection`: it
 * is the tap's `host` plus the trunk piece's `branches` list, so the branch
 * edits the host piece too.
 */
import { DEFAULT_SETTINGS, executeCommand, validateModel, type Command, type ElementId, type ExecuteResult, type ModelState, type RunFitting } from "../src";
import { landMergePart, threeWayMerge } from "../src/branches/merge";

const FT = 304.8;
const IN = 25.4;
const SA = { id: "sys-sa", kind: "supply_air" as const, name: "Supply Air 1" };
const TRUNK = { shape: "rect" as const, width: 14 * IN, height: 10 * IN };
const BRANCH = { shape: "round" as const, diameter: 8 * IN };
type P = { x: number; y: number };
type Ok = Extract<ExecuteResult, { ok: true }>;

function run(head: ModelState, command: Command): Ok {
  const r = executeCommand(head, command);
  if (!r.ok) throw new Error(`${command.type}: ${r.error.message}`);
  return r;
}

const trunk = (points: P[]): Command => ({ type: "route_run", idPrefix: "trunk", levelId: "lvl-1", domain: "duct", size: TRUNK, elevationMm: 10 * FT, system: SA, points });
/** The branch: first point on the trunk's centreline, then away from it (a side tap). */
const takeoff = (segmentId: string, points: P[] = [{ x: 20 * FT, y: 10 * FT }, { x: 28 * FT, y: 10 * FT }]): Command => ({ type: "route_run", idPrefix: "br", levelId: "lvl-1", domain: "duct", size: BRANCH, elevationMm: 10 * FT, system: SA, points, from: { kind: "run_branch", segmentId } });

function model(trunkPoints: P[]): ModelState {
  const empty: ModelState = { modelId: "probe", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  return run(run(empty, { type: "create_level", levelId: "lvl-1", name: "Level 1", elevationMm: 0 }).model, trunk(trunkPoints)).model;
}
/** Base trunk: trunk-s1 east (0,0)-(20',0), trunk-s2 north (20',0)-(20',20'), trunk-s3 east (20',20')-(40',20'). */
const L3 = [{ x: 0, y: 0 }, { x: 20 * FT, y: 0 }, { x: 20 * FT, y: 20 * FT }, { x: 40 * FT, y: 20 * FT }];
const trunkIds = (m: ModelState) => Object.keys(m.elements).filter((id) => id.startsWith("trunk-"));

/** One side's commands from the base, with the ids and connections they touched (what the changesets give the server). */
function side(base: ModelState, commands: readonly Command[]) {
  let head = base;
  const changed = new Set<ElementId>();
  const added: Ok["addedConnections"][number][] = [];
  const removed: Ok["removedConnections"][number][] = [];
  for (const c of commands) {
    const r = run(head, c);
    for (const id of [...r.changedIds, ...r.removedIds]) changed.add(id);
    added.push(...r.addedConnections);
    removed.push(...r.removedConnections);
    head = r.model;
  }
  // In command order, as the server's changesets list them (changeset.ts:249); threeWayMerge's writes follow it.
  return { head, changed: [...changed], added, removed };
}

const at = (m: ModelState) => (id: ElementId) => m.elements[id] ?? null;

/** Base, branch (a takeoff on trunk-s2), Main (the given commands); then threeWayMerge and landMergePart as main's code runs them. */
function mergeProbe(mainCommands: (base: ModelState) => Command[]) {
  const base = model(L3);
  const branch = side(base, [takeoff("trunk-s2")]);
  const main = side(base, mainCommands(base));
  const merged = threeWayMerge(at(base), at(main.head), at(branch.head), branch.changed, main.changed, {
    branch: { added: branch.added, removed: branch.removed },
    main: { added: main.added, removed: main.removed },
  });
  const landed = landMergePart(main.head, merged.writes, { add: merged.addConnections, remove: merged.removeConnections });
  return { base, branch, main, merged, landed };
}

function seg(m: ModelState, id: string) {
  const el = m.elements[id];
  return el?.kind === "run_segment" ? { start: el.start, end: el.end, branches: el.branches } : undefined;
}

/** Station 9's `pieceUnder` (steps/09-mep-systems-b.ts): the piece of `run` (ids `run-s…`) whose plan line holds P, within 5 mm. */
function pieceUnderRun(m: ModelState, run: string, p: P): string | undefined {
  return pieceUnderWhere(m, p, (id) => id.startsWith(`${run}-s`));
}
/** The same test over every run segment on the trunk's system, whatever its id. */
function pieceUnderSystem(m: ModelState, p: P): string | undefined {
  return pieceUnderWhere(m, p, (id) => {
    const el = m.elements[id];
    return el?.kind === "run_segment" && el.systemId === SA.id;
  });
}
function pieceUnderWhere(m: ModelState, p: P, keep: (id: string) => boolean): string | undefined {
  return Object.values(m.elements).find((g) => {
    if (g.kind !== "run_segment" || !keep(g.id)) return false;
    const dx = g.end.x - g.start.x;
    const dy = g.end.y - g.start.y;
    const L2 = dx * dx + dy * dy;
    if (L2 < 1) return false;
    const t = ((p.x - g.start.x) * dx + (p.y - g.start.y) * dy) / L2;
    return t > 0 && t < 1 && Math.abs((p.x - g.start.x) * dy - (p.y - g.start.y) * dx) / Math.sqrt(L2) < 5;
  })?.id;
}

const tapOf = (m: ModelState): RunFitting | undefined => Object.values(m.elements).find((e): e is RunFitting => e.kind === "run_fitting" && e.host !== undefined);
const refusal = (r: ExecuteResult) => (r.ok ? null : { code: r.error.code, message: r.error.message });

const MAIN_DRAG: Command[] = [{ type: "drag_run", elementId: "trunk-s2", delta: { x: 2 * FT, y: 0, z: 0 } }];
const MAIN_SPLIT: Command[] = [{ type: "split_run", idPrefix: "sp", segmentId: "trunk-s2", atMm: 2000 }];
/** Main rebuilds the trunk without its first stub, reusing the idPrefix: trunk-s2 now names the old trunk-s3 (as d03-s2 after #505). */
const mainRebuild = (base: ModelState): Command[] => [{ type: "delete_elements", ids: trunkIds(base), policy: "cascade" }, trunk(L3.slice(1))];

/** The host record threeWayMerge writes to Main (00bc2a0e auto-merges it). */
function writtenHost(merged: ReturnType<typeof threeWayMerge>) {
  const rec = merged.writes.find((w) => w.elementId === "trunk-s2")?.record;
  return rec?.kind === "run_segment" ? { start: rec.start, end: rec.end, branches: rec.branches } : undefined;
}

describe("merge probe: a branch's duct takeoff when Main changed or deleted the host trunk piece (today's behaviour)", () => {
  it("the branch, today: a side takeoff from route_run edits the host piece's branches list and makes no model Connection", () => {
    const base = model(L3);
    const branch = side(base, [takeoff("trunk-s2")]);
    expect(branch.changed).toEqual(["br-s1", "br-f1", "trunk-s2"]);
    expect(branch.added).toEqual([]);
    expect(branch.removed).toEqual([]);
    expect(tapOf(branch.head)).toMatchObject({ id: "br-f1", fittingType: "tap", label: "Conical tap", host: { segmentId: "trunk-s2", s: 3048, side: -1 } });
    expect(seg(branch.head, "trunk-s2")?.branches).toEqual(["br-f1"]);
    expect(validateModel(branch.head)).toEqual([]);
  });

  it("case A (control, real delete_elements), today: Main deleted the host piece; threeWayMerge conflicts on the host record (not via mergeConnections), and landing the other writes is refused: the tap isn't on a trunk", () => {
    const { main, merged, landed } = mergeProbe(() => [{ type: "delete_elements", ids: ["trunk-s2"], policy: "cascade" }]);
    expect(main.head.elements["trunk-s2"]).toBeUndefined();
    expect([...main.changed].sort()).toEqual(["trunk-f1", "trunk-f1-cap-b", "trunk-f2", "trunk-f2-cap-a", "trunk-s2"]);
    expect(validateModel(main.head)).toEqual([]);

    // 00bc2a0e: the conflict now carries its kind.
    expect(merged.conflicts).toEqual([
      { elementId: "trunk-s2", kind: "deleted_on_main", words: "run segment trunk-s2 was removed on Main after this branch started, but this branch changed it. Remove it on the branch too, or put it back on Main, then propose again." },
    ]);
    expect(merged.writes.map((w) => w.elementId)).toEqual(["br-s1", "br-f1"]);
    expect(merged.alreadyOnMain).toEqual([]);
    expect(merged.addConnections).toEqual([]);
    expect(merged.removeConnections).toEqual([]);

    expect(refusal(landed)).toEqual({ code: "disconnected", message: "Conical tap isn't on a trunk" });
  });

  it("case B1 (real drag_run: the leg moved 2 ft, id kept), today (00bc2a0e): threeWayMerge auto-merges the host record, no conflict; landing is refused: the branch duct is 24\" from its re-derived tap", () => {
    const { base, main, merged, landed } = mergeProbe(() => MAIN_DRAG);
    expect(seg(base, "trunk-s2")).toMatchObject({ start: { x: 6096, y: 0 }, end: { x: 6096, y: 6096 } });
    expect(seg(main.head, "trunk-s2")).toMatchObject({ start: { x: 6705.6, y: 0 }, end: { x: 6705.6, y: 6096 }, branches: [] });
    expect([...main.changed].sort()).toEqual(["trunk-f1", "trunk-f2", "trunk-s1", "trunk-s2", "trunk-s3"]);
    expect(validateModel(main.head)).toEqual([]);

    // 4e1f8fff: a "both changed" conflict on trunk-s2. 00bc2a0e: auto-merged, Main's geometry plus the branch's branches list.
    expect(merged.conflicts).toEqual([]);
    expect(merged.autoMerged).toEqual(["trunk-s2"]);
    expect(merged.writes.map((w) => w.elementId)).toEqual(["br-s1", "br-f1", "trunk-s2"]);
    expect(writtenHost(merged)).toMatchObject({ start: { x: 6705.6, y: 0 }, end: { x: 6705.6, y: 6096 }, branches: ["br-f1"] });
    expect(merged.addConnections).toEqual([]);

    expect(refusal(landed)).toEqual({ code: "disconnected", message: "8\"Ø supply air duct is 24\" away from what it connects to" });
  });

  it("case B2 (real delete + route_run with the same idPrefix: trunk-s2 is now the next leg along, as d03-s2), today (00bc2a0e): threeWayMerge auto-merges the host record, no conflict; landing is refused: the branch duct is 159.806\" from its re-derived tap", () => {
    const { main, merged, landed } = mergeProbe(mainRebuild);
    expect(seg(main.head, "trunk-s1")).toMatchObject({ start: { x: 6096, y: 0 }, end: { x: 6096, y: 6096 } });
    expect(seg(main.head, "trunk-s2")).toMatchObject({ start: { x: 6096, y: 6096 }, end: { x: 12192, y: 6096 }, branches: [] });
    expect(main.head.elements["trunk-s3"]).toBeUndefined();
    expect([...main.changed].sort()).toEqual(["trunk-f1", "trunk-f2", "trunk-s1", "trunk-s2", "trunk-s3"]);
    expect(validateModel(main.head)).toEqual([]);

    // 4e1f8fff: a "both changed" conflict. 00bc2a0e: the branch's tap is listed on a different leg, with no conflict.
    expect(merged.conflicts).toEqual([]);
    expect(merged.autoMerged).toEqual(["trunk-s2"]);
    expect(merged.writes.map((w) => w.elementId)).toEqual(["br-s1", "br-f1", "trunk-s2"]);
    expect(writtenHost(merged)).toMatchObject({ start: { x: 6096, y: 6096 }, end: { x: 12192, y: 6096 }, branches: ["br-f1"] });
    expect(merged.addConnections).toEqual([]);

    expect(refusal(landed)).toEqual({ code: "disconnected", message: "8\"Ø supply air duct is 159.806\" away from what it connects to" });
  });

  it("case B3 (real split_run at 2000 mm: id kept on the shorter head, the tap's spot is now on the new tail sp-s1), today (00bc2a0e): threeWayMerge auto-merges the host record, no conflict; landing is refused: the tap is past the end of the shortened head", () => {
    const { main, merged, landed } = mergeProbe(() => MAIN_SPLIT);
    expect(seg(main.head, "trunk-s2")).toMatchObject({ start: { x: 6096, y: 0 }, end: { x: 6096, y: 2000 }, branches: [] });
    expect(seg(main.head, "sp-s1")).toMatchObject({ start: { x: 6096, y: 2000 }, end: { x: 6096, y: 6096 }, branches: [] });
    expect([...main.changed].sort()).toEqual(["sp-s1", "trunk-f2", "trunk-s2"]);
    expect(validateModel(main.head)).toEqual([]);

    // 4e1f8fff: a "both changed" conflict, then "isn't on a trunk" at landing. 00bc2a0e: auto-merged; the landing refusal changes
    // because the written host now lists the tap, so the tap is checked against the 2000 mm head instead.
    expect(merged.conflicts).toEqual([]);
    expect(merged.autoMerged).toEqual(["trunk-s2"]);
    expect(merged.writes.map((w) => w.elementId)).toEqual(["br-s1", "br-f1", "trunk-s2"]);
    expect(writtenHost(merged)).toMatchObject({ start: { x: 6096, y: 0 }, end: { x: 6096, y: 2000 }, branches: ["br-f1"] });
    expect(merged.addConnections).toEqual([]);

    expect(refusal(landed)).toEqual({ code: "outside_host", message: "Conical tap (8\"Ø) would be within 0'-11 13/16\" of the end of 14\"x10\" supply air duct" });
  });

  it("case C (re-found by position), today: the branch point sits on a different piece than its id after a rebuild or split, and on none after a drag; replaying the branch by id is refused after a rebuild or split but follows the dragged leg", () => {
    const point = { x: 20 * FT, y: 10 * FT };
    const base = model(L3);
    expect(pieceUnderRun(base, "trunk", point)).toBe("trunk-s2");

    // B2, rebuilt: by position trunk-s1, by id trunk-s2 (the next leg along). The replay by id is refused; by position it routes.
    const rebuilt = side(base, mainRebuild(base)).head;
    expect(pieceUnderRun(rebuilt, "trunk", point)).toBe("trunk-s1");
    expect(refusal(executeCommand(rebuilt, takeoff("trunk-s2")))).toEqual({ code: "unsupported_geometry", message: "The branch has to leave 14\"x10\" supply air duct from its side" });
    const byPosition = executeCommand(rebuilt, takeoff("trunk-s1"));
    expect(byPosition.ok && tapOf(byPosition.model)?.host).toEqual({ segmentId: "trunk-s1", s: 3048, side: -1 });

    // B3, split: the point is on the tail sp-s1, which a run-prefix locator (Station 9's pieceUnder) can't see.
    const split = side(base, MAIN_SPLIT).head;
    expect(pieceUnderRun(split, "trunk", point)).toBeUndefined();
    expect(pieceUnderSystem(split, point)).toBe("sp-s1");
    expect(refusal(executeCommand(split, takeoff("trunk-s2")))).toEqual({ code: "outside_host", message: "Conical tap (8\"Ø) would be within 0'-11 13/16\" of the end of 14\"x10\" supply air duct" });
    expect(executeCommand(split, takeoff("sp-s1")).ok).toBe(true);

    // B1, dragged: no piece is under the old point; the replay by id re-hosts the tap on the moved leg, same station, and checks clean.
    const dragged = side(base, MAIN_DRAG).head;
    expect(pieceUnderSystem(dragged, point)).toBeUndefined();
    const byId = executeCommand(dragged, takeoff("trunk-s2"));
    expect(byId.ok).toBe(true);
    if (!byId.ok) return;
    expect(tapOf(byId.model)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: -1 }, position: { x: 6705.6, y: 3048 } });
    expect(validateModel(byId.model)).toEqual([]);
  });

  it("case C2 (real rebuild of a serpentine trunk: the new trunk-s2 is a parallel leg 20 ft away), today: replaying the branch by id is not refused; the tap lands on the wrong leg and the model checks clean", () => {
    const serpentine = [{ x: 0, y: 0 }, { x: 10 * FT, y: 0 }, { x: 10 * FT, y: 20 * FT }, { x: 30 * FT, y: 20 * FT }, { x: 30 * FT, y: 0 }, { x: 50 * FT, y: 0 }];
    const drawn = [{ x: 10 * FT, y: 10 * FT }, { x: 50 * FT, y: 10 * FT }];
    const base = model(serpentine);
    const onBase = run(base, takeoff("trunk-s2", drawn));
    expect(tapOf(onBase.model)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: -1 }, position: { x: 3048, y: 3048 } });

    const rebuilt = side(base, [{ type: "delete_elements", ids: trunkIds(base), policy: "cascade" }, trunk(serpentine.slice(2))]).head;
    expect(seg(rebuilt, "trunk-s2")).toMatchObject({ start: { x: 9144, y: 6096 }, end: { x: 9144, y: 0 } });
    expect(pieceUnderSystem(rebuilt, drawn[0] as P)).toBeUndefined();

    const replayed = executeCommand(rebuilt, takeoff("trunk-s2", drawn));
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;
    // Drawn on the leg at x = 10 ft; placed on the leg at x = 30 ft, and the branch duct now starts there.
    expect(tapOf(replayed.model)).toMatchObject({ host: { segmentId: "trunk-s2", s: 3048, side: 1 }, position: { x: 9144, y: 3048 } });
    expect(seg(replayed.model, "br-s1")).toMatchObject({ start: { x: 9321.8, y: 3048 }, end: { x: 15240, y: 3048 } });
    expect(validateModel(replayed.model)).toEqual([]);
  });
});
