/** @jest-environment node */
import { asRevision, canonicalJson, commandSchema, DEFAULT_SETTINGS, planCommit, withUpgradePolicy, type Changeset, type ModelState } from "../src";

const level = { type: "create_level", levelId: "L", name: "Ground", elevationMm: 0 };
const wall = {
  type: "create_element", kind: "wall", levelId: "L", elementId: "w",
  placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 6000, y: 0 } },
  size: { thicknessMm: 150, heightMm: 3000 },
};

function empty(): ModelState {
  return { modelId: "level-undo", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
}

function decide(head: ModelState, history: Changeset[], input: unknown, session = "a") {
  return withUpgradePolicy(() => true, () => planCommit(head, [], {
    command: commandSchema.parse(input), actor: { id: "test", name: "Test", kind: "human" },
    clientSessionId: session, idempotencyKey: `level-undo-${session}-${head.revision}`, baseRevision: head.revision,
  }, () => "2026-12-12T00:00:00Z", history));
}

describe("undo of a level used by a wall", () => {
  it("refuses to remove a level under a wall added in a later session", () => {
    const a = decide(empty(), [], level);
    if (!a.ok) throw new Error(a.error.message);
    const b = decide(a.model, [a.changeset], wall, "b");
    if (!b.ok) throw new Error(b.error.message);
    const before = canonicalJson(b.model);
    const undo = decide(b.model, [a.changeset, b.changeset], { type: "undo", revision: a.changeset.revision });
    expect(undo).toMatchObject({
      ok: false, error: { code: "undo_refused", elementIds: ["w"], message: expect.stringContaining("1 other element") },
    });
    expect(canonicalJson(b.model)).toBe(before);
  });

  it("removes the level and its only wall when undoing their creation together", () => {
    const a = decide(empty(), [], { type: "batch_edits", commands: [level, wall] });
    if (!a.ok) throw new Error(a.error.message);
    const undo = decide(a.model, [a.changeset], { type: "undo", revision: a.changeset.revision });
    if (!undo.ok) throw new Error(undo.error.message);
    expect(Object.keys(undo.model.elements)).toEqual([]);
  });
});
