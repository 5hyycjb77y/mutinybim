/**
 * @jest-environment node
 *
 * #718: Showcase sheet A-105 (Level 1 overview, 1:100 on A3) as the crowded
 * view for automatic tag placement. Take the 13 hand-placed `tag-a105-*` tags
 * off, run `planAutoTags` on their hosts, and every one finds a clear spot:
 * the tags of one run make room for each other.
 */
import { AUTO_TAG_CATEGORIES, annotationBoxes, commandSchema, documentIndex, executeCommand, paperMapping, planAutoTags, tagSituation, withUpgradePolicy, type DrawingItem, type ModelState, type TagSpec } from "@permitzip/bim-kernel";
import { createShowcaseDemoModel } from "../src/seed";

const VIEW = "view-plan-l1-overview";

function run(model: ModelState, command: Record<string, unknown> & { type: string }): ModelState {
  // Every peer reads name-and-number tags, as on the Showcase's own server.
  const r = withUpgradePolicy(() => true, () => executeCommand(model, commandSchema.parse(command)));
  if (!r.ok) throw new Error(r.error.message);
  return { ...r.model, revision: (model.revision + 1) as ModelState["revision"] };
}

describe("A-105 automatic tags (#718)", () => {
  const showcase = createShowcaseDemoModel("showcase-a105-auto-tags");
  const handTags = (documentIndex(showcase).itemsByOwner.get(VIEW) ?? []).filter((i) => i.id.startsWith("tag-a105-") && i.tag && !i.deleted);
  // The hand tags' own words and sizes; `mask: false` is the default, left off so a plain command stores it.
  const specs = new Map<string, TagSpec>(handTags.map((i) => {
    const { mask: _mask, ...spec } = i.tag!;
    return [spec.elementId, spec];
  }));
  const bare = handTags.reduce((m, i) => run(m, { type: "delete_drawing_item", itemId: i.id }), showcase);
  const opts = { categories: [...AUTO_TAG_CATEGORIES], idPrefix: "auto", onlyElementIds: new Set(specs.keys()), specFor: (id: string) => specs.get(id) ?? null };

  const apply = (model: ModelState, plan: ReturnType<typeof planAutoTags>) =>
    run(model, { type: "batch_documents", commands: plan.items.map((it) => ({ type: "add_drawing_item", itemId: it.itemId, ownerId: VIEW, shape: "tag", points: [it.at], tag: it.tag })) });

  it("places all 13 with nothing overlapping, the same way every time", () => {
    expect(handTags).toHaveLength(13);
    const plan = planAutoTags(bare, VIEW, opts);
    expect(plan.skipped).toEqual([]);
    expect(plan.items).toHaveLength(13);
    expect(planAutoTags(bare, VIEW, opts)).toEqual(plan);
    // Before #718 this run placed 8 and refused 5 (sp-102, sp-103, sp-104, sp-105, wc-102).
    // RECEPTION & BREAK is wider (33 mm) than the room beside the north-south cut (30 mm):
    // it is the one label that sits across a line, and the plan says which. MEP / ELECTRICAL stays clear of the cuts.
    expect(plan.items.filter((i) => i.crosses).map((i) => [i.elementId, i.crosses])).toEqual([["sp-103", ["view-sec-ns"]]]);

    const tagged = apply(bare, plan);
    const view = tagged.elements[VIEW];
    if (view?.kind !== "view") throw new Error("no overview view");
    const items = (documentIndex(tagged).itemsByOwner.get(VIEW) ?? []).filter((i): i is DrawingItem => !i.deleted);
    const fresh = items.filter((i) => i.id.startsWith("auto-"));
    expect(fresh).toHaveLength(13);
    // The kernel's own read of each new tag: no annotation under it, no wall or run through it.
    for (const item of fresh) expect({ id: item.id, clear: tagSituation(tagged, VIEW, item)?.clear }).toEqual({ id: item.id, clear: true });
    // And a plain box check over every annotation in the view, as printed.
    const boxes = annotationBoxes(tagged, view, items, paperMapping(view).toPaper);
    const freshIds = new Set<string>(fresh.map((i) => i.id));
    for (const a of boxes.filter((b) => freshIds.has(b.itemId)))
      for (const b of boxes) {
        if (a.itemId === b.itemId) continue;
        const apart = a.max.x <= b.min.x || b.max.x <= a.min.x || a.max.y <= b.min.y || b.max.y <= a.min.y;
        expect({ a: a.itemId, b: b.itemId, apart }).toEqual({ a: a.itemId, b: b.itemId, apart: true });
      }
  });

  it("leaves a tag the person placed where it is and plans the rest around it", () => {
    const kept = handTags.find((i) => i.tag!.elementId === "win-101")!;
    const handId = "hand-win-101";
    const withOne = run(bare, { type: "add_drawing_item", itemId: handId, ownerId: VIEW, shape: "tag", points: kept.points, tag: specs.get("win-101") });
    const plan = planAutoTags(withOne, VIEW, opts);
    expect(plan.alreadyTagged).toBe(1);
    expect(plan.items.map((i) => i.elementId)).not.toContain("win-101");
    expect(plan.items).toHaveLength(12);
    expect(plan.skipped).toEqual([]);
    const after = apply(withOne, plan);
    const item = after.elements[handId];
    expect(item?.kind === "drawing_item" ? item.points : null).toEqual(kept.points);
  });
});
