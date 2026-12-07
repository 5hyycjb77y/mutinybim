/**
 * @jest-environment node
 *
 * Versioning fixture: a real model `Connection` through `threeWayMerge` (its `mergeConnections` step), when Main
 * changed the element the connection ends on.
 *
 * The records are the Mechanical add-on's demo supply network (createDemoModel), which stores real Connection
 * records. No kernel command adds a Connection on 00bc2a0e (read: only delete_elements cuts them, and undo puts back
 * what a change cut, part-commands.ts:1150-1154), so the branch adds one the only way it can: it undoes a delete.
 * Every change is committed with planCommit, the server's commit planner, so the changesets are real.
 *
 * - The common history: delete the diffuser sd-1 (policy "disconnect"), cutting c-run-1-sd (seg-run-1.end - sd-1.in).
 *   The branch starts after it.
 * - Branch: undo that delete. sd-1 comes back and the changeset adds c-run-1-sd.
 * - Main: change the connection's other end, seg-run-1 (kept id), or remove it (the control).
 */
import { planCommit, validateModel, type Changeset, type Command, type CommandRequest, type ElementId, type ModelState } from "../../src";
import { landMergePart, threeWayMerge } from "../../src/branches/merge";
import { createDemoModel } from "@permitzip/bim-pack-mechanical/seed";

const FT = 304.8;
const NOW = () => "2026-12-07T00:00:00.000Z";
const DESIGNER = { id: "designer-1", name: "Designer", kind: "human" as const };

function commit(head: ModelState, command: Command, history: readonly Changeset[] = []) {
  const request = { idempotencyKey: `fixture-r${head.revision}-${command.type}`, baseRevision: head.revision, actor: DESIGNER, command } as CommandRequest;
  const decision = planCommit(head, [], request, NOW, history);
  if (!decision.ok) throw new Error(`${command.type}: ${decision.error.message}`);
  return decision;
}
const touched = (cs: Changeset) => [...cs.elements.map((e) => e.id), ...(cs.removedIds ?? [])] as ElementId[];
const at = (m: ModelState) => (id: ElementId) => m.elements[id] ?? null;
const run1 = (m: ModelState) => {
  const e = m.elements["seg-run-1"];
  return e?.kind === "duct_segment" ? { start: e.start, end: e.end } : undefined;
};

function fixture(mainCommand: Command) {
  const cut = commit(createDemoModel(), { type: "delete_elements", ids: ["sd-1"], policy: "disconnect" } as Command);
  const base = cut.model;
  const branch = commit(base, { type: "undo", revision: cut.changeset.revision } as Command, [cut.changeset]);
  const main = commit(base, mainCommand);
  const merged = threeWayMerge(at(base), at(main.model), at(branch.model), touched(branch.changeset), touched(main.changeset), {
    branch: { added: branch.changeset.addedConnections ?? [], removed: branch.changeset.removedConnections ?? [] },
    main: { added: main.changeset.addedConnections ?? [], removed: main.changeset.removedConnections ?? [] },
  });
  const landed = landMergePart(main.model, merged.writes, { add: merged.addConnections, remove: merged.removeConnections });
  return { cut, base, branch, main, merged, landed };
}

const C_RUN_1_SD = { id: "c-run-1-sd", a: { elementId: "seg-run-1", end: "end" }, b: { elementId: "sd-1", end: "in" } };

describe("versioning fixture: a branch's Connection to an element Main changed (today, 00bc2a0e)", () => {
  it("the setup: the delete cuts c-run-1-sd, and the branch's undo adds it back (a real Connection, from the changesets)", () => {
    const { cut, base, branch } = fixture({ type: "slide_branch", tapId: "tap-1", s: 6 * FT } as Command);
    expect(cut.changeset.removedConnections).toEqual([C_RUN_1_SD]);
    expect(base.connections.map((c) => c.id)).not.toContain("c-run-1-sd");
    expect(branch.changeset.addedConnections).toEqual([C_RUN_1_SD]);
    expect(touched(branch.changeset)).toEqual(["sd-1", "seg-run-1", "seg-riser-1", "seg-trunk", "ahu-1"]);
    expect(validateModel(branch.model)).toEqual([]);
  });

  it("Main slid the tap, so seg-run-1 (the connection's other end) changed, id kept: no conflict, the connection is added, and it lands clean", () => {
    const { base, main, merged, landed } = fixture({ type: "slide_branch", tapId: "tap-1", s: 6 * FT } as Command);
    expect(touched(main.changeset)).toEqual(["tap-1", "seg-riser-1", "elbow-1", "seg-run-1"]);
    expect(run1(base)).toEqual({ start: { x: 3657.6, y: 3048 }, end: { x: 5486.400000000001, y: 3048 } });
    expect(run1(main.model)).toEqual({ start: { x: 1828.8, y: 3048 }, end: { x: 5486.400000000001, y: 3048 } });
    expect(validateModel(main.model)).toEqual([]);

    // mergeConnections asks only whether an end was removed on Main; seg-run-1 was changed, so nothing is raised.
    expect(merged.conflicts).toEqual([]);
    expect(merged.addConnections).toEqual([C_RUN_1_SD]);
    expect(merged.autoMerged).toEqual(["seg-run-1", "seg-riser-1"]);
    expect(merged.writes.map((w) => w.elementId)).toEqual(["sd-1", "seg-run-1", "seg-riser-1", "seg-trunk", "ahu-1"]);

    // It lands, and here the result is still right: the run's end didn't move, so sd-1 sits where it connects.
    if (!landed.ok) throw new Error(landed.error.message);
    expect(landed.model.connections.map((c) => c.id)).toContain("c-run-1-sd");
    expect(run1(landed.model)).toEqual({ start: { x: 1828.8, y: 3048 }, end: { x: 5486.400000000001, y: 3048 } });
    expect(validateModel(landed.model)).toEqual([]);
  });

  it("Main moved the unit 2 ft east, so the whole branch path shifted and seg-run-1 changed: the same, no conflict and a clean landing", () => {
    const { main, merged, landed } = fixture({ type: "move_equipment", equipmentId: "ahu-1", delta: { x: 2 * FT, y: 0 } } as Command);
    expect(run1(main.model)).toEqual({ start: { x: 4267.2, y: 3048 }, end: { x: 5486.400000000001, y: 3048 } });
    expect(merged.conflicts).toEqual([]);
    expect(merged.addConnections).toEqual([C_RUN_1_SD]);
    expect(landed.ok && validateModel(landed.model)).toEqual([]);
  });

  it("control: Main removed seg-run-1, and mergeConnections raises its one check, a connection conflict", () => {
    const { merged } = fixture({ type: "delete_elements", ids: ["seg-run-1"], policy: "disconnect" } as Command);
    expect(merged.addConnections).toEqual([]);
    expect(merged.conflicts).toContainEqual({ elementId: "seg-run-1", kind: "connection", words: "This branch connects to duct segment seg-run-1, which was removed on Main since. Reconnect on the branch, then propose again." });
  });
});
