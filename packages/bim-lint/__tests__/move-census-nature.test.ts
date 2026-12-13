/** @jest-environment node */
import { DEFAULT_SETTINGS, ELEMENT_KIND_POINT, type BimElement, type ElementKindItem, type ModelState } from "@permitzip/bim-kernel";
import { PackSet, contribute, definePack, withPackSet } from "@permitzip/bim-kernel/packs";
import { chainMoveScene } from "../src/moves";

// What the move census makes of records that are not bodies: the registry's kind nature
// (contract 1.8.0), plain voids in a wall, and a pack's own moveObstacle evidence.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as unknown as BimElement);
const kinds: ElementKindItem[] = [
  { kind: "sample.target", label: "Target", nature: "intent" },
  { kind: "sample.answer", label: "Answer", nature: "record" },
  { kind: "sample.issue", label: "Issue", nature: "document" },
  { kind: "sample.study", label: "Study", nature: "sample.analysis" },
  { kind: "sample.post", label: "Post", nature: "physical" },
  { kind: "sample.drawn_target", label: "Drawn target", nature: "intent", solid: () => null },
  { kind: "sample.line", label: "Line", nature: "physical",
    moveObstacle: (el) => (el as unknown as { ok?: boolean }).ok ? { mode: "reference", reason: "line-has-no-body" } : { mode: "unresolved", reason: "line-unreadable" } },
];
const pack = definePack({ id: "sample", name: "Sample", version: "1.0.0", kernel: "^1.15.0" }, [contribute(ELEMENT_KIND_POINT, kinds)]);

function model(): ModelState {
  const els: BimElement[] = [
    row("floor", "level", { name: "Floor", elevationMm: 0 }),
    row("bar-type", "part_type", { definition: { familyName: "Bar", typeName: "bar", category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [50, 0, 0], size: [100, 20, 100] }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row("bar", "part", { typeId: "bar-type", levelId: "floor", position: { x: 0, y: 0 }, rotationDeg: 0, values: {}, mark: "B" }),
    row("wall", "wall", { levelId: "floor", start: { x: 5000, y: 0 }, end: { x: 9000, y: 0 }, height: 3000, thickness: 200 }),
    row("hole", "opening", { openingType: "opening", mark: "", hostId: "wall", offset: 1000, width: 76, height: 76, position: { x: 6000, y: 0 } }),
    row("door", "opening", { openingType: "door", mark: "D1", hostId: "wall", offset: 2500, width: 900, height: 2100, position: { x: 7500, y: 0 } }),
    row("target", "sample.target", {}), row("answer", "sample.answer", {}), row("issue", "sample.issue", {}),
    row("study", "sample.study", {}), row("post", "sample.post", {}), row("drawn", "sample.drawn_target", {}),
    row("line-ok", "sample.line", { ok: true }), row("line-bad", "sample.line", { ok: false }),
  ];
  return { modelId: "census", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(els.map((e) => [e.id, e])) };
}

const coverage = () => withPackSet(PackSet.create([pack]), () =>
  Object.fromEntries(chainMoveScene(model(), { partId: "bar" }, [], ["bar"]).obstacleBodies.map(([id, b]) => [id, b])));

describe("move census: records that are not bodies", () => {
  const c = coverage();
  it("an intent, a record or a document is listed as a reference, by its nature", () => {
    expect(c.target).toMatchObject({ grade: "reference", reason: "kind-nature-intent" });
    expect(c.answer).toMatchObject({ grade: "reference", reason: "kind-nature-record" });
    expect(c.issue).toMatchObject({ grade: "reference", reason: "kind-nature-document" });
  });

  it("a pack's own nature, a physical kind with no body, or an intent with a solid face stays unknown", () => {
    for (const id of ["study", "post", "drawn"]) expect(c[id]?.grade).toBe("unknown");
  });

  it("a plain void is part of its uncut host; a door is not a void", () => {
    expect(c.hole).toMatchObject({ grade: "reference", reason: "open-void-in-uncut-host" });
    expect(c.door?.grade).not.toBe("reference");
    expect(c.wall?.grade).toBe("outer");
  });

  it("a pack's moveObstacle evidence is honoured either way", () => {
    expect(c["line-ok"]).toMatchObject({ grade: "reference", reason: "line-has-no-body" });
    expect(c["line-bad"]).toMatchObject({ grade: "unknown", reason: "line-unreadable" });
  });
});
