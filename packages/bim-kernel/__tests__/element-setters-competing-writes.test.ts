/**
 * @jest-environment node
 *
 * The typed-element setters (class, type, values, placement, thickness)
 * record what each editor chose. Before this, they committed with no authored
 * writes, so two people setting the same field from the same revision both
 * saved and the later one silently replaced the earlier, though the commit
 * policy promises a conflict for competing authored values (`set_parameters`
 * already kept that promise). Values are recorded per key: edits to
 * different keys of one element still merge.
 */
import {
  applyChangeset,
  asElementId,
  authoredFieldValue,
  canonicalJson,
  commandSchema,
  DEFAULT_SETTINGS,
  planCommit,
  withUpgradePolicy,
  type BimElement,
  type Changeset,
  type ModelState,
} from "../src";

const NOW = () => "2026-11-28T00:00:00.000Z";
const L = asElementId("lvl-1");
const base = { version: 1, authoredRev: {}, partition: { level: "Level 1", zone: "Z1", discipline: "architecture" as const } };

function start(): ModelState {
  const els: BimElement[] = [
    { id: L, version: 1, authoredRev: {}, kind: "level", name: "Level 1", elevationMm: 0 },
    { ...base, id: asElementId("w1"), kind: "wall", start: { x: 0, y: 0 }, end: { x: 6000, y: 0 }, thickness: 200, height: 3000, wallType: "Exterior" },
    { ...base, id: asElementId("w2"), kind: "wall", start: { x: 6000, y: 0 }, end: { x: 6000, y: 4000 }, thickness: 200, height: 3000, wallType: "Exterior" },
    { ...base, id: asElementId("c1"), kind: "column", material: "steel", position: { x: 0, y: 0 }, size: { x: 300, y: 300 } },
    { ...base, id: asElementId("s1"), kind: "slab", outline: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 4000 }, { x: 0, y: 4000 }], thickness: 150 },
    { id: asElementId("wt-a"), version: 1, authoredRev: {}, partition: base.partition, kind: "element_type", name: "Type A", forKinds: ["wall"] },
    { id: asElementId("wt-b"), version: 1, authoredRev: {}, partition: base.partition, kind: "element_type", name: "Type B", forKinds: ["wall"] },
  ];
  return { modelId: "competing-writes", revision: 3 as ModelState["revision"], elements: Object.fromEntries(els.map((e) => [e.id, e])), connections: [], settings: DEFAULT_SETTINGS };
}

const ANN = { id: "ann", name: "Ann", session: "tab-ann" };
const BEN = { id: "ben", name: "Ben", session: "tab-ben" };
type Person = typeof ANN;

/** In-test sequencer: the authority's planCommit, the whole log as undo history, every changeset replayed as a client would. */
class Model {
  head = start();
  readonly log: Changeset[] = [];
  private counter = 0;
  submit(who: Person, raw: unknown, baseRevision: number = this.head.revision) {
    this.counter += 1;
    const request = { idempotencyKey: `${who.id}-${this.counter}-key`, baseRevision, actor: { id: who.id, name: who.name, kind: "human" as const }, command: commandSchema.parse(raw), clientSessionId: who.session };
    const decision = withUpgradePolicy(() => true, () => planCommit(this.head, this.log.filter((cs) => cs.revision > baseRevision), request, NOW, this.log));
    if (decision.ok) {
      expect(canonicalJson(applyChangeset(this.head, decision.changeset))).toBe(canonicalJson(decision.model));
      this.head = decision.model;
      this.log.push(decision.changeset);
    }
    return decision;
  }
  ok(who: Person, raw: unknown, baseRevision?: number): Changeset {
    const d = this.submit(who, raw, baseRevision);
    if (!d.ok) throw new Error(`expected it to commit: ${d.error.message}`);
    return d.changeset;
  }
  el(id: string): Record<string, unknown> {
    const found = this.head.elements[id];
    if (!found) throw new Error(`missing ${id}`);
    return found as unknown as Record<string, unknown>;
  }
}

/** Ann and Ben both start from the same revision; Ann saves first. */
function race(first: unknown, second: unknown) {
  const m = new Model();
  const from = m.head.revision;
  const ann = m.ok(ANN, first, from);
  const ben = m.submit(BEN, second, from);
  return { m, ann, ben };
}

describe("competing writes to one element field from the same revision", () => {
  it.each([
    ["a wall's thickness", { type: "set_element_thickness", elementIds: ["w1"], thicknessMm: 150 }, { type: "set_element_thickness", elementIds: ["w1"], thicknessMm: 300 }, "w1", "thickness", 150],
    ["a floor's thickness", { type: "set_element_thickness", elementIds: ["s1"], thicknessMm: 200 }, { type: "set_element_thickness", elementIds: ["s1"], thicknessMm: 250 }, "s1", "thickness", 200],
    ["a wall's type", { type: "set_element_type", elementIds: ["w1"], typeId: "wt-a" }, { type: "set_element_type", elementIds: ["w1"], typeId: "wt-b" }, "w1", "typeId", "wt-a"],
    ["a wall's class", { type: "set_element_class", elementIds: ["w1"], classId: "arch.wall" }, { type: "set_element_class", elementIds: ["w1"], classId: "gen.building_element" }, "w1", "classId", "arch.wall"],
  ])("%s: the second save conflicts and the first stands", (_what, first, second, id, field, kept) => {
    const { m, ann, ben } = race(first, second);
    expect(ann.authored).toEqual([{ elementId: id, field, value: kept }]);
    expect(ann.intents).toEqual([{ kind: "field_equals", elementId: id, field, value: kept }]);
    expect(!ben.ok && ben.error.code).toBe("conflict");
    expect(!ben.ok && ben.error.message).toBe(`Ann changed ${id} ${field} while you were editing`);
    expect(!ben.ok && ben.conflict?.reason).toBe("competing_authored_value");
    expect(m.el(id)[field]).toBe(kept);
  });

  it("a column's placement: the second save conflicts and the first stands", () => {
    const at = (x: number) => ({ type: "set_element_placement", elementId: "c1", placement: { kind: "point", levelId: "lvl-1", position: { x, y: 0 }, offsetMm: 0, rotationDeg: 0 } });
    const { m, ann, ben } = race(at(2000), at(5000));
    expect(ann.authored.map((w) => w.field)).toEqual(["placement"]);
    expect(!ben.ok && ben.error.code).toBe("conflict");
    expect(m.el("c1").position).toEqual({ x: 2000, y: 0 });
  });

  it("one key of an element's values: the second save conflicts and the first stands", () => {
    const { m, ben } = race({ type: "set_element_values", elementIds: ["w1"], values: { note: "first" } }, { type: "set_element_values", elementIds: ["w1"], values: { note: "second" } });
    expect(!ben.ok && ben.error.message).toBe("Ann changed w1 values.note while you were editing");
    expect(m.el("w1").values).toEqual({ note: "first" });
  });

  it("the same choice made twice is compatible, within the existing number tolerance", () => {
    expect(race({ type: "set_element_type", elementIds: ["w1"], typeId: "wt-a" }, { type: "set_element_type", elementIds: ["w1"], typeId: "wt-a" }).ben.ok).toBe(true);
    expect(race({ type: "set_element_values", elementIds: ["w1"], values: { "arch.fire_rating_hr": 1 } }, { type: "set_element_values", elementIds: ["w1"], values: { "arch.fire_rating_hr": 1 + 1e-9 } }).ben.ok).toBe(true);
  });

  it("different fields, and different keys of one element's values, still merge", () => {
    const keys = race({ type: "set_element_values", elementIds: ["w1"], values: { "material.layer_set": "ext-2x6" } }, { type: "set_element_values", elementIds: ["w1"], values: { "arch.fire_rating_hr": 1 } });
    expect(keys.ben.ok && keys.ben.changeset.rebased).toBe(true);
    expect(keys.m.el("w1").values).toEqual({ "material.layer_set": "ext-2x6", "arch.fire_rating_hr": 1 });
    const fields = race({ type: "set_element_thickness", elementIds: ["w1"], thicknessMm: 150 }, { type: "set_element_type", elementIds: ["w1"], typeId: "wt-a" });
    expect(fields.ben.ok).toBe(true);
    expect([fields.m.el("w1").thickness, fields.m.el("w1").typeId]).toEqual([150, "wt-a"]);
  });

  it("a removed key is recorded as chosen absence: set against remove conflicts, remove against remove is compatible", () => {
    const m = new Model();
    m.ok(ANN, { type: "set_element_values", elementIds: ["w1"], values: { note: "kept", flag: false } });
    const from = m.head.revision;
    const removed = m.ok(ANN, { type: "set_element_values", elementIds: ["w1"], values: { flag: null } }, from);
    expect(removed.authored).toEqual([{ elementId: "w1", field: "values.flag", value: null }]);
    const set = m.submit(BEN, { type: "set_element_values", elementIds: ["w1"], values: { flag: true } }, from);
    expect(!set.ok && set.error.code).toBe("conflict");
    expect(m.submit(BEN, { type: "set_element_values", elementIds: ["w1"], values: { flag: null } }, from).ok).toBe(true);
    expect(m.el("w1").values).toEqual({ note: "kept" });
  });

  it("false, zero and empty text are values, not absence", () => {
    const m = new Model();
    const from = m.head.revision;
    m.ok(ANN, { type: "set_element_values", elementIds: ["w1"], values: { flag: false, count: 0, label: "" } }, from);
    for (const v of [{ flag: null }, { count: null }, { label: null }]) {
      const d = m.submit(BEN, { type: "set_element_values", elementIds: ["w1"], values: v }, from);
      expect(!d.ok && d.error.code).toBe("conflict");
    }
  });

  it("a cleared type or class is a choice too", () => {
    const m = new Model();
    m.ok(ANN, { type: "set_element_type", elementIds: ["w1"], typeId: "wt-a" });
    m.ok(ANN, { type: "set_element_class", elementIds: ["w1"], classId: "arch.wall" });
    const from = m.head.revision;
    expect(m.ok(ANN, { type: "set_element_type", elementIds: ["w1"], typeId: null }, from).authored).toEqual([{ elementId: "w1", field: "typeId", value: null }]);
    expect(m.ok(ANN, { type: "set_element_class", elementIds: ["w1"], classId: null }, from).authored).toEqual([{ elementId: "w1", field: "classId", value: null }]);
    expect(m.submit(BEN, { type: "set_element_type", elementIds: ["w1"], typeId: "wt-b" }, from).ok).toBe(false);
    expect(m.submit(BEN, { type: "set_element_class", elementIds: ["w1"], classId: "gen.building_element" }, from).ok).toBe(false);
  });

  it("a class recognition filled in is not an authored choice", () => {
    const m = new Model();
    m.ok(ANN, { type: "set_element_values", elementIds: ["w1"], values: { note: "x" } });
    expect(m.el("w1")).toMatchObject({ classId: "arch.wall", classSource: "recognised" });
    expect(authoredFieldValue(m.head.elements["w1"] as BimElement, "classId")).toBeNull();
  });

  it("several elements: one write per element and key; nothing is written when one target is refused", () => {
    const m = new Model();
    const cs = m.ok(ANN, { type: "set_element_values", elementIds: ["w1", "w2"], values: { a: 1, b: "x" } });
    expect(cs.authored.map((w) => `${w.elementId} ${w.field}`)).toEqual(["w1 values.a", "w1 values.b", "w2 values.a", "w2 values.b"]);
    const before = m.head;
    const refused = m.submit(ANN, { type: "set_element_thickness", elementIds: ["w1", "c1"], thicknessMm: 100 });
    expect(!refused.ok && refused.error.code).toBe("wrong_kind");
    expect(m.head).toBe(before);
  });

  it("undo and redo restore exact values and key presence; a later edit to another key still blocks undo", () => {
    const m = new Model();
    const edit = m.ok(ANN, { type: "set_element_values", elementIds: ["w1"], values: { flag: false, count: 0 } });
    const undo = m.ok(ANN, { type: "undo", revision: edit.revision });
    expect(m.el("w1").values).toBeUndefined();
    expect(undo.authored).toEqual([
      { elementId: "w1", field: "values.flag", value: null },
      { elementId: "w1", field: "values.count", value: null },
    ]);
    m.ok(ANN, { type: "undo", revision: undo.revision });
    expect(m.el("w1").values).toEqual({ flag: false, count: 0 });
    const later = m.ok(ANN, { type: "set_element_values", elementIds: ["w1"], values: { other: "y" } });
    const blocked = m.submit(ANN, { type: "undo", revision: later.revision - 1 });
    expect(!blocked.ok && blocked.error.code).toBe("undo_refused");
  });

  it("a load point's quantities are not read as parameter values", () => {
    const lp = { id: asElementId("lp1"), version: 1, authoredRev: {}, kind: "load_point", values: { flow: { kind: "volume_flow", value: 1 } } } as unknown as BimElement;
    expect(authoredFieldValue(lp, "values.flow")).toBeUndefined();
    expect(authoredFieldValue(lp, "values.missing")).toBeUndefined();
  });
});
