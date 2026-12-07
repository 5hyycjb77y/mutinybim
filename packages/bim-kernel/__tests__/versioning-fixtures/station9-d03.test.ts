/**
 * @jest-environment node
 *
 * Versioning fixture, part B: Station 9's real case, from the heavy chain (station9-d03/, see README.md there).
 *
 * - base.json: d03 and its trunk d15 as the pre-#505 engine built them (43d4e911): d03-s2 is the leg d01 tees into.
 * - main.json: the same step-09 command for d03 on today's engine (00bc2a0e): the narrowing stub is gone, the ids
 *   shift, and d03-s2 is the leg after the elbow.
 * - branch.json: step 09's d01 command as the kit emitted it before the re-pin fix (`branchOf: "...d03-s2"`).
 *
 * Today's results on 00bc2a0e are pinned with `it`; the wanted one is `it.failing`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compareModels, executeCommand, rebaseCommands, validateModel, type BimElement, type Command, type ElementId, type ModelState, type RunFitting } from "../../src";
import { landMergePart, threeWayMerge } from "../../src/branches/merge";
import { checkOverrides, checkRebase } from "./override-check";
import { pieceUnder, refusal, seg } from "./renumbered-host";

const DIR = join(__dirname, "station9-d03");
const read = <T>(file: string): T => JSON.parse(readFileSync(join(DIR, file), "utf8")) as T;
interface ChainRecord {
  readonly checkout: string;
  readonly chain: { readonly elementsAfter09: number; readonly step09HeldNamingD01: readonly { id: string; reason: string }[] };
  readonly commands: Readonly<Record<"d15" | "d03" | "d01", readonly Command[]>>;
  readonly branchOnMinimal: { readonly ok: boolean; readonly code?: string; readonly message?: string; readonly tap?: unknown };
  readonly chainAfter09: Readonly<Record<string, BimElement>>;
}

const base = read<ModelState>("base.json");
const main = read<ModelState>("main.json");
const branch = read<Command[]>("branch.json");
const OLD = read<ChainRecord>("chain-43d4e911.json");
const NEW = read<ChainRecord>("chain-00bc2a0e.json");

const R = "s9mx-duct-m31-v1-";
const SYS = "s9mx-sys-mech-supply-air";
const DRAWN = { x: 40790, y: 10188 };
const STEP_09_REFUSAL = "The branch has to leave 17¾\"x17¾\" supply air duct from its side";
const d01Tap = (m: ModelState | null) => (m ? Object.values(m.elements).find((e): e is RunFitting => e.kind === "run_fitting" && e.id.startsWith(`${R}d01-`) && e.host !== undefined) : undefined);
const at = (m: ModelState) => (id: ElementId) => m.elements[id] ?? null;

/** The minimal model differs from the chain's own records in these fields only, for these reasons. */
const SYSTEM_TAGS = { elementId: SYS, fields: ["entryId", "values.station9.evidence", "values.station9.source", "values.station9.stage"], reason: "in the chain another run reached the system first and tagged it; the minimal model has no such run" };

describe("Station 9 d03 / d01 fixture: provenance (the files are the chain's own records)", () => {
  it("base.json is the 43d4e911 chain's d03 and d15 just before d01 joins: identical but for d01's own tap on d03-s2", () => {
    expect(OLD.checkout.slice(0, 8)).toBe("43d4e911");
    const r = checkOverrides(OLD.chainAfter09, base.elements, [
      SYSTEM_TAGS,
      { elementId: `${R}d03-s2`, fields: ["branches"], reason: "d01 joins after this snapshot, adding its tap to the list" },
    ], Object.keys(base.elements));
    expect(r).toMatchObject({ ok: true, unexplained: [], stale: [] });
    expect(seg(base, `${R}d03-s2`)?.branches).toEqual([]);
    expect((OLD.chainAfter09[`${R}d03-s2`] as { branches?: string[] }).branches).toEqual([`${R}d01-f2`]);
  });

  it("main.json is the 00bc2a0e chain's d03 and d15 (d01 never joins there): identical", () => {
    const r = checkOverrides(NEW.chainAfter09, main.elements, [SYSTEM_TAGS], Object.keys(main.elements));
    expect(r).toMatchObject({ ok: true, unexplained: [], stale: [] });
  });

  it("both engines got the same d03 command from step 09; the ids it made differ", () => {
    const route = (c: ChainRecord) => c.commands.d03.find((x) => x.type === "route_run");
    expect(route(NEW)).toEqual(route(OLD));
    expect(Object.keys(base.elements).filter((id) => id.startsWith(`${R}d03-`)).sort()).toEqual(["f1", "f2", "f3", "s1", "s2", "s3"].map((s) => `${R}d03-${s}`));
    expect(Object.keys(main.elements).filter((id) => id.startsWith(`${R}d03-`)).sort()).toEqual(["f1", "f2", "s1", "s2"].map((s) => `${R}d03-${s}`));
    // 43d4e911: s1 is a 150 mm narrowing stub, s2 the leg north, s3 the leg west. 00bc2a0e: no stub; s1 north, s2 west.
    expect(seg(base, `${R}d03-s1`)).toMatchObject({ start: { x: 40790, y: 6545 }, end: { x: 40790, y: 6695 } });
    expect(seg(base, `${R}d03-s2`)).toMatchObject({ start: { x: 40790, y: 6695 }, end: { x: 40790, y: 11564 } });
    expect(seg(main, `${R}d03-s1`)).toMatchObject({ start: { x: 40790, y: 6545 }, end: { x: 40790, y: 11564 } });
    expect(seg(main, `${R}d03-s2`)).toMatchObject({ start: { x: 40790, y: 11564 }, end: { x: 37569, y: 11564 } });
    expect(validateModel(base)).toEqual([]);
    expect(validateModel(main)).toEqual([]);
  });

  it("the branch command tees into base's d03-s2 on 43d4e911, and 00bc2a0e refuses it on main as step 09 itself did", () => {
    expect(branch).toEqual(OLD.commands.d01.filter((c) => c.type === "route_run"));
    expect(branch[0]).toMatchObject({ from: { kind: "run_branch", segmentId: `${R}d03-s2` }, points: [DRAWN, { x: 38867, y: 10188 }] });
    expect(OLD.branchOnMinimal).toEqual({ ok: true, tap: { id: `${R}d01-f2`, host: { segmentId: `${R}d03-s2`, s: 3493, side: 1 }, position: { ...DRAWN, z: 2400 } } });
    expect(NEW.branchOnMinimal).toEqual({ ok: false, code: "unsupported_geometry", message: STEP_09_REFUSAL });
    expect(NEW.chain.step09HeldNamingD01).toEqual([{ id: `${R}d01 (as branch)`, reason: `Step 1239 (route_run) was refused: ${STEP_09_REFUSAL}` }]);
  });
});

describe("Station 9 d03 / d01 fixture: rebase and merge (today, 00bc2a0e)", () => {
  it("rebaseCommands conflicts: the replay by id is refused on main, as step 09's was; the original outcome is kept", () => {
    const r = rebaseCommands(base, main, branch);
    expect(r.status).toBe("conflict");
    expect(r.conflicts.map((c) => ({ code: c.code, message: c.message, elementIds: c.elementIds }))).toEqual([{ code: "unsupported_geometry", message: STEP_09_REFUSAL, elementIds: [`${R}d03-s2`] }]);
    // Today's engine replays d01 on base without the narrowing stub: one piece and the tap, on d03-s2 where it was drawn.
    expect(r.originalDiff?.changedIds).toEqual([`${R}d01-f1`, `${R}d01-s1`, `${R}d03-s2`]);
    expect(d01Tap(r.originalAfter)).toMatchObject({ id: `${R}d01-f1`, host: { segmentId: `${R}d03-s2`, s: 3493, side: 1 }, position: DRAWN });
    expect(checkRebase(base, main, r, [])).toEqual({ status: "conflict", reasons: [`step 0 (route_run) was refused: ${STEP_09_REFUSAL}`], overrides: null });
  });

  it("threeWayMerge auto-merges d03-s2 (main's west leg, the branch's tap listed on it), no conflict; only the landing refuses", () => {
    const onBase = executeCommand(base, branch[0] as Command);
    if (!onBase.ok) throw new Error(onBase.error.message);
    const changedOnBranch = [...onBase.changedIds, ...onBase.removedIds];
    // Main isn't a history from base here (two engines built the same command), so "changed on Main" is the diff.
    const changedOnMain = compareModels(base, main).changedIds as ElementId[];
    expect([...changedOnMain].sort()).toEqual(["d03-f1", "d03-f2", "d03-f3", "d03-s1", "d03-s2", "d03-s3", "d15-s1"].map((s) => `${R}${s}`));
    const merged = threeWayMerge(at(base), at(main), at(onBase.model), changedOnBranch, changedOnMain, {
      branch: { added: onBase.addedConnections, removed: onBase.removedConnections },
      main: { added: [], removed: [] },
    });
    expect(merged.conflicts).toEqual([]);
    expect(merged.autoMerged).toEqual([`${R}d03-s2`]);
    expect(merged.writes.map((w) => w.elementId)).toEqual([`${R}d01-s1`, `${R}d01-f1`, `${R}d03-s2`]);
    const host = merged.writes.find((w) => w.elementId === `${R}d03-s2`)?.record;
    expect(host).toMatchObject({ start: { x: 40790, y: 11564 }, end: { x: 37569, y: 11564 }, branches: [`${R}d01-f1`] });
    const landed = landMergePart(main, merged.writes, { add: merged.addConnections, remove: merged.removeConnections });
    expect(refusal(landed)).toEqual({ code: "disconnected", message: "17¾\"x13¾\" supply air duct is 136.408\" away from what it connects to" });
  });

  it("re-found by position, as the re-pin does (branchOfRun): the drawn point is on main's d03-s1, and the takeoff routes there and checks clean", () => {
    expect(pieceUnder(base, DRAWN, SYS)).toBe(`${R}d03-s2`);
    expect(pieceUnder(main, DRAWN, SYS)).toBe(`${R}d03-s1`);
    const moved = executeCommand(main, { ...(branch[0] as Extract<Command, { type: "route_run" }>), from: { kind: "run_branch", segmentId: `${R}d03-s1` } });
    if (!moved.ok) throw new Error(moved.error.message);
    expect(d01Tap(moved.model)).toMatchObject({ host: { segmentId: `${R}d03-s1`, s: 3643, side: 1 }, position: DRAWN });
    expect(validateModel(moved.model)).toEqual([]);
  });

  it.failing("wanted: the rebase re-finds the host by position and says rebased, the tap on d03-s1 where it was drawn", () => {
    const r = rebaseCommands(base, main, branch);
    expect(r.status).toBe("rebased");
    expect(d01Tap(r.rebasedAfter)).toMatchObject({ host: { segmentId: `${R}d03-s1` }, position: DRAWN });
  });
});
