// A view, not a Saved file. No model records, commands, element IDs, georeference or assets.
import { z } from "zod";
import { editList, starters, type Scheme } from "./schemes";
import { APPLIANCES, WORDS } from "./kitchen";
import { tapeMeasurements } from "./tape-measurements";

export const MAX_LINK = 4096;
export const MAX_FILE = 2_000_000;
const PREFIX = "#design=";
export const FILE_VIEW = "#design-file";
export const tapeLabels = new Map(tapeMeasurements({}, { runs: [], built: false, twin: false }, []).map(r => [r.id, r.label]));
const positive = z.number().positive();
const pixel = z.int().min(0).max(1000);
const ring = z.array(pixel).min(6).max(8192).refine(values => values.length % 2 === 0);
const stroke = z.number().min(0).max(100);
const roomIndex = z.int().nonnegative().nullable();
const short = z.string().min(1).max(100);
const receipt = z.strictObject({
  measurementId: short.refine(id => tapeLabels.has(id)), observedAt: z.iso.datetime({ offset: true }),
  measuredMm: positive, modelMmAtCapture: positive.nullable(), modelRevision: z.int().nonnegative(),
  note: z.string().max(1000).optional(),
});
// No arbitrary scheme names, model references, stored results or comments in this view-only export.
const sharedScheme = z.strictObject({ name: z.enum([...starters, "Custom design"]), edits: editList });
export function shareScheme(scheme: Scheme): z.infer<typeof sharedScheme> {
  return sharedScheme.parse({ name: starters.find(n => n === scheme.name) ?? "Custom design", edits: scheme.edits });
}

const snapshot = z.strictObject({
  scheme: sharedScheme.optional(),
  kind: z.literal("chester-view"), version: z.literal(1), selected: roomIndex,
  rooms: z.array(z.strictObject({ name: short, shape: ring, finishes: z.array(short).max(100) })).max(256),
  walls: z.array(z.array(pixel).length(4)).max(4096),
  pieces: z.array(z.strictObject({ name: short, room: roomIndex, shape: ring.nullable(), finish: short.optional() })).max(4096),
  kitchen: z.strictObject({
    line: z.enum(["inch", "flat"]), source: z.enum(["kit", "twin", "reference"]),
    runs: z.array(z.strictObject({
      id: z.enum(["N", "P", "E"]),
      items: z.array(z.strictObject({
        kind: z.enum(Object.keys(WORDS)), w: positive,
        model: short.refine(m => Object.hasOwn(APPLIANCES, m)).optional(),
      })).max(128),
    })).max(3),
  }),
  bookcases: z.strictObject({
    openingWidth: positive, frontWall: positive, backWall: positive, depth: positive, books: z.number().nonnegative(),
    receptacle: z.enum(["plug", "recessed"]), tv: stroke, book: stroke,
  }),
  tape: z.array(receipt).max(10000),
}).refine(s => [s.selected, ...s.pieces.map(p => p.room)].every(i => i === null || i < s.rooms.length));
export type SharedDesign = z.infer<typeof snapshot>;
export type BookcaseChoice = SharedDesign["bookcases"];

export function parseShareFile(text: string): SharedDesign {
  if (new TextEncoder().encode(text).length > MAX_FILE) throw Error("Snapshot too large");
  return snapshot.parse(JSON.parse(text));
}

export function designShare(href: string, design: SharedDesign, limit = MAX_LINK) {
  const json = JSON.stringify(snapshot.parse(design));
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > MAX_FILE) throw Error("Snapshot too large");
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  // Measure the complete link, not just the unencoded design. Never truncate a reading.
  if (url.href.length + PREFIX.length + Math.ceil(bytes.length * 4 / 3) <= Math.min(limit, MAX_LINK)) {
    const payload = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    return { type: "link", url: url.href + PREFIX + payload, json } as const;
  }
  return { type: "file", json } as const;
}

export function parseShareLink(hash: string): SharedDesign {
  if (hash.length > MAX_LINK || !/^#design=[\w-]+$/.test(hash)) throw Error("Invalid link");
  const raw = atob(hash.slice(PREFIX.length).replaceAll("-", "+").replaceAll("_", "/"));
  return parseShareFile(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(raw, ch => ch.charCodeAt(0))));
}
