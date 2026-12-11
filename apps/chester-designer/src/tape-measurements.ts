import type { ModelState, Opening, Vec2 } from "@permitzip/bim-kernel";
import { MM_PER_INCH } from "./tape";

export interface TapeMeasurement {
  id: string;
  label: string;
  directions: string;
  modelMm: number | null;
  basis?: string;
}

interface KitchenRead {
  runs: readonly { id: string; length: number; cornerAdd?: { end?: number } }[];
  built: boolean;
  twin: boolean;
}

type Elements = ModelState["elements"];
const GARAGE_DOOR = "door-002a22dcd0377ff4";
const asPositive = (length: number | null | undefined) => length != null && Number.isFinite(length) && length > 0 ? length : null;

function bookcaseSpans(elements: Elements, opening: Opening | undefined): [number | null, number | null] {
  const host = opening && elements[opening.hostId];
  // The bookcase twin is authored on the east face of a north/south wall. Do not
  // guess which side or corner the tape refers to if that basis no longer holds.
  if (!opening || host?.kind !== "wall" || Math.abs(host.start.x - host.end.x) >= 1) return [null, null];
  const faceX = host.start.x + host.thickness / 2;
  const lo = opening.position.y - opening.width / 2, hi = opening.position.y + opening.width / 2;
  let front = -Infinity, back = Infinity;
  for (const w of Object.values(elements)) {
    if (w.kind !== "wall" || w.id === host.id || w.partition?.level !== host.partition?.level ||
        Math.abs(w.start.y - w.end.y) >= 1 || Math.min(w.start.x, w.end.x) > faceX || Math.max(w.start.x, w.end.x) <= faceX) continue;
    if (w.start.y < lo) front = Math.max(front, w.start.y + w.thickness / 2);
    if (w.start.y > hi) back = Math.min(back, w.start.y - w.thickness / 2);
  }
  return [asPositive(lo - front), asPositive(back - hi)];
}

/** Only use a simple rectangular pad footprint. Report unavailable for other outlines, not a guessed diagonal. */
function padLongEdgeMm(pad: readonly Vec2[]): number | null {
  if (pad.length !== 4) return null;
  const edges = pad.map((a, i) => { const b = pad[(i + 1) % 4]!; return { x: b.x - a.x, y: b.y - a.y }; });
  const lengths = edges.map(edge => Math.hypot(edge.x, edge.y));
  if (lengths.some(n => !asPositive(n))) return null;
  if (edges.some((a, i) => { const j = (i + 1) % 4, b = edges[j]!; return Math.abs(a.x * b.x + a.y * b.y) > 1e-6 * lengths[i]! * lengths[j]!; })) return null;
  return Math.max(...lengths);
}

/** These stable keys are the handoff to a later twin script; the card never writes model records. */
export function tapeMeasurements(elements: Elements, kitchen: KitchenRead, pad: readonly Vec2[]): TapeMeasurement[] {
  const k = (id: string, part: "run" | "toInsideCorner") => {
    const run = kitchen.runs.find(r => r.id === id);
    return run ? (run.length + (part === "toInsideCorner" ? run.cornerAdd?.end ?? 0 : 0)) * MM_PER_INCH : null;
  };
  const basis = kitchen.built || kitchen.twin ? "Kitchen run in this model" : "Kitchen layout reference";
  const named = Object.values(elements).filter((e): e is Opening => e.kind === "opening" && e.mark === "LIV");
  const opening = named.length === 1 ? named[0] : undefined;
  const garage = elements[GARAGE_DOOR];
  const [front, back] = bookcaseSpans(elements, opening);
  const entries: TapeMeasurement[] = [
    { id: "kitchen.sink-wall", label: "Sink wall", directions: "Hook at the plane of the peninsula’s kitchen-facing edge, where it meets the sink wall. Read the inside corner at the range wall.", modelMm: k("N", "toInsideCorner"), basis },
    { id: "kitchen.range-wall", label: "Range wall", directions: "Hook at the inside corner beside the sink. Read the opposite inside wall along the range and fridge wall.", modelMm: k("E", "run"), basis },
    { id: "kitchen.peninsula", label: "Peninsula run", directions: "Hook at the finished sink-wall face. Run the tape along the peninsula to the end of the base, not the worktop overhang.", modelMm: k("P", "run"), basis },
    { id: "bookcase.front-wall", label: "Bookcase wall, front side", directions: "Stand in the living room. Hook the cased opening’s inside edge on the front side and read the finished inside corner along that wall.", modelMm: front },
    { id: "bookcase.back-wall", label: "Bookcase wall, family-room side", directions: "Stand in the living room. Hook the cased opening’s inside edge on the family-room side and read the finished inside corner along that wall.", modelMm: back },
    { id: "bookcase.opening-width", label: "Cased opening width", directions: "Read the clear gap from one inside jamb edge to the other, not across the outer trim.", modelMm: opening?.width ?? null },
    { id: "bookcase.opening-height", label: "Cased opening height", directions: "Read from finished floor to the underside of the opening head.", modelMm: opening?.height ?? null },
    { id: "garage.opening-width", label: "Garage opening width", directions: "Read horizontally from the inside edge of one jamb to the other, not across the door leaf.", modelMm: garage?.kind === "opening" ? garage.width : null },
    { id: "garage.opening-height", label: "Garage opening height", directions: "Read from the finished slab to the underside of the opening head.", modelMm: garage?.kind === "opening" ? garage.height : null },
    { id: "heat-pump.pad-long-edge", label: "Heat-pump pad, long edge", directions: "Hook one corner of the equipment pad and read the other corner along its longest edge. Measure the pad, not the unit.", modelMm: padLongEdgeMm(pad) },
  ];
  return entries.map(entry => ({ ...entry, modelMm: asPositive(entry.modelMm) }));
}
