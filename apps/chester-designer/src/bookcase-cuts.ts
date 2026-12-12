// SPDX-License-Identifier: Apache-2.0
import { nestSheets, type NestPart, type SheetNest } from "@permitzip/bim-kernel";
import { measure } from "@permitzip/bim-units";
import type { LeafSpec } from "./bookcases";

type Kind = "Side" | "Back" | "Divider" | "Base" | "Shelf" | "Top" | "Kick" | "Cap";
type Leaf = "tv" | "book";
export type BookcasePair = Readonly<Record<Leaf, LeafSpec>>;
export interface BookcaseBlank extends NestPart {
  readonly leaf: Leaf;
  readonly kind: Kind;
  readonly widthIn: number;
  readonly heightIn: number;
  readonly stock: "¾ in" | "¼ in";
  readonly band: "front" | "bottom" | "none";
}

const inches = (n: number) => measure("length", n, "in");
const ply = 0.75, back = 0.25;
const stock = ["¾ in", "¼ in"].map(id => ({ id, width: inches(48), height: inches(96) }));

// A *different* sheet-goods scheme from the half-inch-backed mass study. No writes
// to the LeafSpec and no inferred change to the model, loads, hardware or travel.
function blanks(leaf: Leaf, s: LeafSpec): BookcaseBlank[] {
  const name = leaf === "tv" ? "TV leaf" : "Book leaf";
  if (!s || ![s.width, s.depth, s.height, s.bottom].every(Number.isFinite) ||
      s.width <= 3 * ply || s.depth <= back + ply || s.bottom < 0 ||
      s.dividers !== 1 || !Array.isArray(s.panels) || s.panels.length < 2 || s.panels.length > 200) {
    throw new Error(name + ": requires a single centre divider, complete dimensions and panel elevations.");
  }
  const lower = s.panels[0], upper = s.panels[s.panels.length - 1];
  if (lower <= s.bottom || upper + ply !== s.height ||
      Array.from(s.panels).some((z, i) => !Number.isFinite(z) || (i > 0 && z <= s.panels[i - 1] + ply))) {
    throw new Error(name + ": inconsistent panel elevations or missing kick space.");
  }
  const parts: BookcaseBlank[] = [];
  function add(kind: Kind, widthIn: number, heightIn: number, grain: "width" | "height", band: BookcaseBlank["band"]) {
    const id = (leaf === "tv" ? "T" : "B") + String(parts.length + 1).padStart(2, "0");
    parts.push({ id, leaf, kind, widthIn, heightIn, width: inches(widthIn), height: inches(heightIn),
      stock: kind === "Back" ? "¼ in" : "¾ in", grain, band });
  }

  const inside = s.width - 2 * ply, tall = s.height - s.bottom, depth = s.depth - back;
  // Split wide backs at the centreline. Continuous base and top; the divider
  // stops between them, so the shelves end at its faces instead of intersecting it.
  for (let i = 0; i < 2; i++) add("Side", s.depth, tall, "height", "front");
  for (let i = 0; i < 2; i++) add("Back", inside / 2, tall, "height", "none");
  add("Base", inside, depth, "width", "front");
  add("Divider", depth, upper - lower - ply, "height", "front");
  for (let row = 1; row < s.panels.length - 1; row++) {
    for (let i = 0; i < 2; i++) add("Shelf", (inside - ply) / 2, depth, "width", "front");
  }
  // Proposed cap replaces the front strip of the top, not a second top
  // above the guide pins. Kick is a blank only: no lock or wheel machining.
  add("Top", inside, depth - ply, "width", "none");
  add("Cap", inside, ply, "width", "front");
  add("Kick", inside, lower - s.bottom, "width", "bottom");
  return parts;
}

export function planBookcaseAlternate(pair: BookcasePair): { parts: BookcaseBlank[]; nest: SheetNest } {
  const parts = [...blanks("tv", pair.tv), ...blanks("book", pair.book)];
  return { parts, nest: nestSheets(parts, stock, { kerf: inches(1 / 8), grain: "height" }) };
}
