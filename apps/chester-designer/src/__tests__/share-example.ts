import type { SharedDesign } from "../share-format";
export const example: SharedDesign = {
  kind: "chester-view", version: 1, selected: 0,
  rooms: [{ name: "Kitchen", shape: [0, 0, 600, 0, 600, 930], finishes: ["Oak boards"] }],
  pieces: [], walls: [],
  kitchen: { line: "flat", source: "kit", runs: [{ id: "N", items: [{ kind: "base", w: 12 }] }] },
  bookcases: { openingWidth: 52, frontWall: 55, backWall: 55, depth: 9, books: 10, receptacle: "plug", tv: 0, book: 90 },
  tape: [{ measurementId: "kitchen.sink-wall", measuredMm: 1120, observedAt: "2026-01-01T12:00:00Z",
    modelRevision: 4, modelMmAtCapture: null, note: "Check ¼″ 📐" }],
};
