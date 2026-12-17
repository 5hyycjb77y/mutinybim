// A two-leaf folding door in plan (fourFold, mm) beside a 100 mm square column: the fixture the
// obstacle-witness and IFC re-check tests share. Leaves are 450 × 40 × 2100 boxes drawn at the
// chain's pose at 0°; the column stands 3000 mm tall. Synthetic.
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import type { ChainMove } from "../../src/move-chain";
import { fourFold } from "../../src/geometry/chain-templates";

export const DOOR = fourFold({ a: 450, b: 450, e: 20 });
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

export function doorModel(column: { x: number; y: number }): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, geometry: unknown[], position: { x: number; y: number }, rotationDeg: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Folding door part", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry, symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm: 0, rotationDeg, values: {}, mark: id }));
  };
  const s = DOOR.start;
  part("jamb-leaf", [box([225, 0, 1050], [450, 40, 2100])], { x: s.jambLeaf!.x, y: s.jambLeaf!.y }, s.jambLeaf!.deg);
  part("far-leaf", [box([225, 0, 1050], [450, 40, 2100])], { x: s.farLeaf!.x, y: s.farLeaf!.y }, s.farLeaf!.deg);
  part("column", [box([0, 0, 1500], [100, 100, 3000])], column, 0);
  return { modelId: "folding-door", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

export const doorSpec = (to = 85): ChainMove => ({ kind: "chain", chain: DOOR.chain, frame: { originMm: [0, 0, 0], plane: "xy" },
  links: { jambLeaf: "jamb-leaf", farLeaf: "far-leaf" }, from: 0, to, start: DOOR.start });

/** Clear of the column at (520, 300); the column at (300, 300) stands in the leaves' fold. */
export const CLEAR_AT = { x: 520, y: 300 }, BLOCKED_AT = { x: 300, y: 300 };

/** The model with one more box part (a duct, a shelf: anything the sender's model didn't have), position in plan mm. */
export function withBox(model: ModelState, id: string, size: readonly [number, number, number], position: { x: number; y: number }, offsetMm = 0): ModelState {
  const t = row(id + "-type", "part_type", { definition: {
    familyName: "Added box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
    geometry: [box([0, 0, size[2] / 2], [...size])], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
  } }), p = row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg: 0, values: {}, mark: id });
  return { ...model, elements: { ...model.elements, [t.id]: t, [p.id]: p } };
}
