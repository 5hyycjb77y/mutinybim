import { localBounds, partGeometryReady, resolveGeometry, type ModelState } from "@permitzip/bim-kernel";
import { evaluateClashes } from "@permitzip/bim-script";
import { House } from "./house";
import { inch, isAppliance, place, sinkBaseMin } from "./kitchen";
import { KITCHEN_PRICE_NOTE, nameKitchen, readKitchen } from "./kitchen-model";
import { planSvg } from "./plan";
import { roughKitchenWords } from "./rough-price";
import type { Saved } from "./store";

export const KITCHEN_SLOTS = ["A", "B", "C"] as const satisfies readonly (keyof Saved["options"])[];
type OptionSlot = typeof KITCHEN_SLOTS[number];
type Check = { state: "ok" | "clash" | "unknown"; words: string };
type KitchenSummary = {
  thumbnail?: string;
  cabinetCount?: number;
  runs: { id: string; name: string; length: number }[];
  sinkBase?: string;
  sinkWidth: Check;
  wye: Check;
  dishwasher: Check;
  rough?: string;
};
export type KitchenComparison = KitchenSummary & { slot: OptionSlot; note: string };

export const KITCHEN_COMPARE_PRICE_NOTE = KITCHEN_PRICE_NOTE;
const unknown = (why: string): Check => ({ state: "unknown", words: why });
const noClash = (): Check => ({ state: "ok", words: "No modeled clash found" });
const isCabinet = (kind: Parameters<typeof isAppliance>[0]) => kind !== "filler" && !isAppliance(kind);

/** Plan cut height: parts that start above it (hood, soffit, ceiling light, uppers) are left out of the thumbnail. */
const PLAN_CUT_MM = 1200;
function startsAboveCut(model: ModelState, id: string): boolean {
  const part = model.elements[id];
  if (part?.kind !== "part") return false;
  const type = model.elements[part.typeId];
  if (type?.kind !== "part_type") return false;
  try {
    const shapes = resolveGeometry(type.definition, part.values);
    return shapes.length > 0 && localBounds(shapes).min[2] > PLAN_CUT_MM;
  } catch { return false; }
}
/** The real house has roof rings, gutters, soffits and fences as parts; drawn whole they bury the kitchen crop.
 * The thumbnail keeps rooms and walls, and only the kitchen's own parts below the plan cut, plus the wye. */
function thumbnailModel(model: ModelState, keep: ReadonlySet<string>): ModelState {
  const elements = Object.fromEntries(Object.entries(model.elements).filter(([id, e]) =>
    e.kind !== "part" || ((keep.has(id) || /^K-/.test(e.mark ?? "") || e.mark === "P-WYE") && !startsAboveCut(model, id))));
  return { ...model, elements } as ModelState;
}

function readSummary(model: ModelState): KitchenSummary {
  const house = new House(model);
  const kitchen = readKitchen(model);
  const measured = kitchen.built || kitchen.twin;
  // The older untagged layout falls back to stock estimates in the editor. Do not compare them as saved evidence.
  const runs = measured ? kitchen.runs.filter(r => r.items.length || (kitchen.ups[r.id]?.length ?? 0) > 0) : [];
  const cabinetCount = measured ? runs.reduce((n, r) => n + r.items.filter(i => isCabinet(i.kind)).length
    + (kitchen.ups[r.id] ?? []).filter(u => u.kind === "wall").length, 0) : undefined;
  const items = runs.flatMap(r => r.items.map((item, i) => ({ item, run: r, id: kitchen.partIds[r.id]?.[i] })));
  const sink = items.find(i => i.item.kind === "sink");
  const dishwasher = items.find(i => i.item.kind === "dw");
  // This is the existing twin part mark, not a test for any particular nominal sink width.
  const wyes = Object.values(model.elements).filter(e => e.kind === "part" && e.mark === "P-WYE");
  const wyeId = wyes.length === 1 ? wyes[0].id : undefined;
  const ids = [sink?.id, dishwasher?.id].filter((id): id is string => typeof id === "string");
  const findings = ids.length ? evaluateClashes(model, { types: ["hard"], scope: "touched", ids }) : [];
  const wyeHit = sink?.id && wyeId && findings.find(f => f.elementIds.some(id => id === sink.id) && f.elementIds.includes(wyeId));
  const dishwasherHit = dishwasher?.id && findings.find(f => f.elementIds.some(id => id === dishwasher.id));
  const minWidth = sink && sinkBaseMin(sink.run);
  const hasBody = (id?: string) => {
    const part = id ? model.elements[id] : undefined;
    if (part?.kind !== "part" || part.planned !== undefined) return false;
    const type = model.elements[part.typeId];
    return type?.kind === "part_type" && (type.definition.geometry.length > 0
      || (type.definition.model !== undefined && partGeometryReady()));
  };
  const widthPass = sink && minWidth !== undefined && sink.item.w >= minWidth - 1e-6;

  const crop = runs.flatMap(r => place(r).flatMap(p => p.footprint));
  const room = house.rooms().find(r => /kitchen/i.test(r.name));
  const focus = crop.length ? crop : room?.outline;
  nameKitchen(house);
  return {
    thumbnail: focus?.length ? planSvg(thumbnailModel(model, new Set(Object.values(kitchen.partIds).flat())), { focus }) : undefined,
    cabinetCount,
    runs: runs.map(r => ({ id: r.id, name: r.name, length: r.length })),
    sinkBase: sink ? kitchen.line === "flat" ? `${Math.round(sink.item.w * 2.54)} cm` : inch(sink.item.w) : undefined,
    sinkWidth: sink && minWidth !== undefined
      ? { state: widthPass ? "ok" : "clash", words: `${widthPass ? "Pass" : "Too narrow"} · needs at least ${inch(minWidth)}` }
      : unknown("Sink dimensions not available"),
    wye: wyeHit ? { state: "clash", words: "Sink base hits the modeled wye" }
      : hasBody(sink?.id) && hasBody(wyeId) ? noClash() : unknown("Sink base or wye not modeled"),
    dishwasher: dishwasherHit ? { state: "clash", words: "Clash in the modeled bay" }
      : hasBody(dishwasher?.id) ? noClash() : unknown("Dishwasher not modeled"),
    rough: measured ? roughKitchenWords(house) : undefined,
  };
}

// Saved option states are immutable snapshots. Reuse expensive model plans/checks if the panel redraws.
const cache = new WeakMap<ModelState, KitchenSummary>();
export function compareSavedKitchens(options: Saved["options"]): KitchenComparison[] {
  return KITCHEN_SLOTS.flatMap(slot => {
    const option = options[slot]; if (!option) return [];
    let row = cache.get(option.state);
    if (!row) { row = readSummary(option.state); cache.set(option.state, row); }
    return [{ slot, note: option.note, ...row }];
  });
}
