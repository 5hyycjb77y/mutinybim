// The three-leaf folding screen of move-chain-self.test.ts, shared with self-witness.test.ts.
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import type { ChainMove } from "../../src";

// A three-leaf folding screen in plan, in mm. Leaf A (1000 long) turns on a floor pivot at the
// origin (the driver, θ). Leaf B (400) is held square to A at A's far end. Leaf C (1000) hangs
// on B's far end and turns with the driver: C's angle to B is 90° + θ. Every leaf is 20 mm thick.
// At θ = 0 leaf C lies parallel to A, 400 mm above it, pointing back; as θ grows C swings down.
export const L = 1000, H = 400, T = 10;
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

export function screenModel(cOffsetMm = 0): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, len: number, position: { x: number; y: number }, rotationDeg: number, offsetMm: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Leaf", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [box([len / 2, 0, 0], [len, 2 * T, 100])], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg, values: {}, mark: id }));
  };
  part("leaf-a", L, { x: 0, y: 0 }, 0, 0);
  part("leaf-b", H, { x: L, y: 0 }, 90, 0);
  part("leaf-c", L, { x: L, y: H }, 180, cOffsetMm);
  return { modelId: "screen", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
export const screenSpec = (to: number, selfContact?: ChainMove["selfContact"]): ChainMove => ({
  kind: "chain", frame: { originMm: [0, 0, 0], plane: "xy" },
  chain: {
    ground: "floor", driver: "pivot", links: [{ id: "floor" }, { id: "A" }, { id: "B" }, { id: "C" }],
    joints: [
      { id: "pivot", kind: "R", a: "floor", b: "A", at: { a: [0, 0], b: [0, 0] } },
      { id: "ab", kind: "R", a: "A", b: "B", at: { a: [L, 0], b: [0, 0] } },
      { id: "bc", kind: "R", a: "B", b: "C", at: { a: [H, 0], b: [0, 0] } },
    ],
    couplings: [
      { id: "square", terms: [{ joint: "ab", ratio: 1 }], offset: 90 },
      { id: "swing", terms: [{ joint: "bc", ratio: 1 }, { joint: "pivot", ratio: -1 }], offset: 90 },
    ],
  },
  links: { A: "leaf-a", B: "leaf-b", C: "leaf-c" },
  start: { A: { x: 0, y: 0, deg: 0 }, B: { x: L, y: 0, deg: 90 }, C: { x: L, y: H, deg: 180 } },
  from: 0, to, ...(selfContact ? { selfContact } : {}),
});

