// Input is a read model. The only free text we accept from a user is an opted-in note.
// Finish names come from the app's swatch lists, never model values or custom material names.
import type { Piece, Point, Room, Wall } from "./house";
import type { Line, Run } from "./kitchen";
import { PRESETS } from "./presets";
import type { BookcaseChoice, SharedDesign } from "./share-format";
import type { TapeObservation } from "./tape";

interface CurrentDesign {
  rooms: Pick<Room, "id" | "name" | "outline">[];
  walls: Pick<Wall, "from" | "to">[];
  pieces: (Pick<Piece, "name" | "footprint"> & { roomId?: string; finish?: string })[];
  selectedId: string;
  finishes: (roomId: string) => string[];
  kitchen: { line: Line; built: boolean; twin: boolean; runs: Pick<Run, "items" | "id">[] };
  bookcases: BookcaseChoice;
  observations: (TapeObservation & { note?: string })[];
}

const roomKinds = ["Kitchen", "Living room", "Family room", "Dining room", "Bedroom", "Bedroom (north)",
  "Primary bedroom", "Bathroom", "Bath", "Ensuite", "Hall", "Hallway", "Laundry", "Laundry room",
  "Garage", "Pantry", "Closet", "Entry", "Foyer", "Office", "Den", "Storage", "Porch"];
function knownName(names: string[], name: string) {
  return names.find(label => label.toLowerCase() === name.trim().toLowerCase());
}

export function captureDesign(source: CurrentDesign, includeNotes: boolean): SharedDesign {
  const { rooms, walls, pieces, kitchen } = source;
  const indices = new Map(rooms.map((r, i) => [r.id, i]));
  // Draw only relative layout at preview resolution. Neither coordinates in metres nor a
  // transform back to the model is needed for this picture.
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (const group of [...rooms.map(r => r.outline), ...pieces.map(p => p.footprint), ...walls.map(w => [w.from, w.to])]) {
    for (const p of group) {
      left = Math.min(left, p.x); right = Math.max(right, p.x);
      top = Math.max(top, p.y); bottom = Math.min(bottom, p.y);
    }
  }
  const scale = 1000 / Math.max(right - left, top - bottom, 1e-6);
  const draw = (points: Point[]) => points.flatMap(p => [Math.round((p.x - left) * scale), Math.round((top - p.y) * scale)]);
  const { openingWidth, frontWall, backWall, depth, books, tv, book, receptacle } = source.bookcases;
  return {
    kind: "chester-view", version: 1, selected: indices.get(source.selectedId) ?? null,
    rooms: rooms.map((r, i) => ({
      name: knownName(roomKinds, r.name) ?? "Room " + (i + 1),
      shape: draw(r.outline), finishes: source.finishes(r.id),
    })),
    walls: walls.map(w => draw([w.from, w.to])),
    pieces: pieces.map((p, i) => ({
      name: knownName(Object.keys(PRESETS), p.name) ?? "Piece " + (i + 1),
      room: p.roomId ? indices.get(p.roomId) ?? null : null,
      shape: p.footprint.length >= 3 ? draw(p.footprint) : null,
      ...(p.finish ? { finish: p.finish } : {}),
    })),
    kitchen: {
      line: kitchen.line, source: kitchen.built ? "kit" : kitchen.twin ? "twin" : "reference",
      runs: kitchen.runs.map(run => ({
        id: run.id as "N" | "E" | "P", // validated again before serialization
        items: run.items.map(({ kind, w, model }) => ({ kind, w, ...(model ? { model } : {}) })),
      })),
    },
    bookcases: { openingWidth, frontWall, backWall, depth, books, tv, book, receptacle },
    tape: source.observations.map(({ measurementId, measuredMm, modelMmAtCapture, modelRevision, observedAt, note }) => ({
      measurementId, measuredMm, modelMmAtCapture, modelRevision, observedAt,
      ...(includeNotes && typeof note === "string" && note ? { note } : {}),
    })),
  };
}
