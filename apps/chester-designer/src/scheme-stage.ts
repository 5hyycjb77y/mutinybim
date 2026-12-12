// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";
import { bookcaseOption } from "./bookcase-options";
import { boxesPartType, leafPartType, mm } from "./bookcases";
import { FLOORS, roomSlab, roomWallFaces, WALLS } from "./finishes";
import { House, inside, partTypeFor, type Point, type Result, type Room } from "./house";
import { IN, type Run } from "./kitchen";
import { readKitchen, kitchenCommands } from "./kitchen-model";
import { resolveHouse, SelectorError } from "./scheme-selectors";
import type { Scheme } from "./schemes";
import type { Status } from "./scheme-checks";

type Targets = ReturnType<typeof resolveHouse>;
type FurnishDetail = { action: "place"; house: House; key: "sofa" | "club-chair" | "floor-lamp"; at: Point; turn: number; result?: Result }
  | { action: "checks"; house: House; result?: Status };
export type FurnishBridge = (request: FurnishDetail) => void;
export interface StagedScheme {
  state: ModelState;
  cautions: string[];
  halos?: Status;
}

/** Stage each run against the baseline, not the previously displayed option. Reuse the kit's portable
 * peninsula frame and editable P slot. Its new start is clear of the sink run, with drawers at both ends. */
export function islandRuns(runs: Run[]): Run[] {
  const peninsula = runs.find(r => r.id === "P");
  const dw = peninsula?.items.find(item => item.kind === "dw");
  if (!peninsula || !dw || !runs.some(r => r.id === "N") || !runs.some(r => r.id === "E")) {
    throw new SelectorError("The kitchen needs a sink run, a range run and a peninsula with a dishwasher.");
  }
  return runs.map(r => r === peninsula ? {
    ...r, name: "Island", between: "the two open ends",
    start: { x: r.start.x + r.dir.x * 64 * IN, y: r.start.y + r.dir.y * 64 * IN },
    length: 36 + dw.w, depth: 24, overhangBack: 8, uppers: false, anchors: [],
    items: [{ kind: "drawers", w: 18 }, dw, { kind: "drawers", w: 18 }],
  } : r);
}

/** A local frame tied to the opening, independent of mark, origin, rotation or wall direction. */
function openingFrame({ bookcase: { wall, door }, living }: Targets) {
  const dx = wall.to.x - wall.from.x, dy = wall.to.y - wall.from.y, span = Math.hypot(dx, dy);
  const n = { x: dy / span, y: -dx / span };
  const side = (m: number) => ({ x: door.at.x + m * n.x, y: door.at.y + m * n.y });
  const sign = inside(side(wall.thickness / 2 + .03), living.outline) ? 1 : -1;
  const turn = Math.atan2(sign * n.y, sign * n.x) * 180 / Math.PI;
  const at = (out: number, along: number) => {
    const face = side(sign * (wall.thickness / 2 + out));
    return { x: face.x - sign * n.y * along, y: face.y + sign * n.x * along };
  };
  return { turn, at };
}

function run(h: House, commands: object[], what: string) {
  const attempt = h.run(commands);
  if ("error" in attempt) throw new SelectorError(`The model refused the ${what}. Review that choice before switching.`);
  h.take(attempt.state, what);
}

/** Use new identities for newly created design objects only. Never resolve an existing element by ID literal. */
function add(h: House, levelId: string, definition: unknown, at: Point, turn: number, mark: string, lift = 0) {
  let n = 1;
  while (h.el("scheme-piece-" + n) || h.el("scheme-type-" + n)) n++;
  run(h, [{
    type: "place_part", partId: "scheme-piece-" + n, typeId: "scheme-type-" + n, partType: definition,
    mark, levelId, position: { x: at.x * 1000, y: at.y * 1000 }, rotationDeg: turn, offsetMm: lift,
  }], mark);
}

function floor(h: House, room: Room) {
  const slab = roomSlab(h, room.id);
  if (!slab || slab.shared) throw new SelectorError(`No individual floor was found under the ${room.name}.`);
  const s = h.el(slab.id);
  return { id: slab.id, top: Number(s.placement?.offsetMm ?? s.thickness) };
}

function finish(h: House, scheme: Scheme, room: Room) {
  const paint = WALLS().find(s => s.name === scheme.edits[0].value), cover = FLOORS().find(s => s.name === scheme.edits[1].value);
  const faces = roomWallFaces(h, room.id), slab = floor(h, room);
  if (!paint || !cover || !faces.length) throw new SelectorError("Missing living room faces or palette entry.");
  const commands: object[] = [];
  for (const key of new Set(faces.map(f => f.key))) {
    commands.push({ type: "set_element_values", elementIds: faces.filter(f => f.key === key).map(f => f.id), values: { [key]: paint.id } });
  }
  commands.push({ type: "set_element_values", elementIds: [slab.id], values: { "material.top_id": cover.id } });
  run(h, commands, "living room finishes");
}

function kitchen(h: House, room: Room) {
  const k = readKitchen(h.raw);
  if (!k.twin && !k.built) throw new SelectorError("No fitted kitchen found. A reference layout cannot locate an island.");
  // The measured twin stores the peninsula supports separately from the kit's replaceable pieces.
  const supports = h.furniture().filter(p => /^(peninsula end panel|corbel)$/i.test(p.name) && inside(p.at, room.outline));
  if (supports.length) run(h, [{ type: "delete_elements", ids: supports.map(p => p.id) }], "old peninsula trim");
  const island = islandRuns(k.runs);
  run(h, kitchenCommands(h.raw, island, k.line).commands, "island");
}

function laundry(h: House, room: Room, level: string, stacked: boolean) {
  const xs = room.outline.map(p => p.x), ys = room.outline.map(p => p.y);
  const at = { x: Math.min(...xs) + (stacked ? .42 : .76), y: Math.min(...ys) + .43 };
  if (!inside(at, room.outline)) throw new SelectorError("No match for the laundry bay.");
  const width = 27, depth = 30, height = 38;
  const pair = boxesPartType(stacked ? "Stacked laundry" : "Side by side laundry", [
    [0, stacked ? 0 : -14, 0, depth, width, height, "architecture.powder_coat_white"],
    [0, stacked ? 0 : 14, stacked ? height + 1 : 0, depth, width, height, "architecture.charcoal_metal"],
  ]);
  add(h, level, pair, at, 90, "Laundry study", floor(h, room).top);
}

export function stageScheme(base: ModelState, scheme: Scheme, furnish?: FurnishBridge): StagedScheme {
  const h = new House(base);
  const t = resolveHouse(h);
  const level = h.el(t.bookcase.wall.id).placement?.levelId ?? h.el(t.bookcase.wall.id).levelId;
  if (!level) throw new SelectorError("The bookcase wall needs a level.");
  const frame = openingFrame(t), slab = floor(h, t.living);
  const cautions = ["Assumed laundry envelopes. Confirm hookups and breaker notes separately."];
  finish(h, scheme, t.living);
  if (scheme.edits[2].value === "Island") {
    kitchen(h, t.kitchen);
    cautions.push("Island connections, services and trim need review.");
  }
  if (scheme.edits[3].value === "Remove") {
    const plan = h.takeOutCommands(t.divider.wall.id);
    if ("error" in plan || plan.merged.length !== 2 || ![t.family.id, t.living.id].every(id => plan.merged.includes(id))) {
      throw new SelectorError("The partition did not join just Family and Living. Keep the wall and review the rooms.");
    }
    run(h, plan.commands, "wall and ceiling merge");
    cautions.push("Family and kitchen already share a room. The divider to Living is removed. Support and services need review.");
  }

  const option = bookcaseOption(scheme.edits[4].value, "model");
  const layout = scheme.edits[5].value;
  const { data, tv, book } = option;
  const centred = layout === "Movie night";
  // P5's measured opening and the model's rough opening are independent evidence. Never resize the doorway silently.
  const width = t.bookcase.door.width / IN;
  const height = h.el(t.bookcase.door.id).height / 25.4;
  if (Math.abs(width - data.opening) > .01 || Math.abs(height - 80) > .01) {
    cautions.push(`Modelled opening ${+width.toFixed(2)} × ${+height.toFixed(2)} in. Measured study ${data.opening} × 80 in. Fit is not proven.`);
  }
  const tvCentre = centred ? -(tv.tvOffset ?? 0) : -(data.opening / 2 + data.tvGap + tv.width / 2);
  const bookCentre = data.opening / 2 + data.bookGap + book.width / 2;
  if (centred) cautions.push("The centred screen covers the passage. Do not count this as an exit.");
  for (const [leaf, along, name] of [[tv, tvCentre, "BC-TV"], [book, bookCentre, "BC-BOOK"]] as const) {
    const def = leafPartType(leaf, { floorZ: slab.top, railTop: slab.top + mm(.25) });
    add(h, level, def, frame.at((1.5 + leaf.depth / 2) * IN, along * IN), frame.turn, name);
  }

  const piece = (key: "sofa" | "club-chair" | "floor-lamp", out: number, along: number, turn: number) => {
    const at = frame.at(out, along), rotation = turn + frame.turn;
    if (!inside(at, t.living.outline)) throw new SelectorError("Furniture anchor falls outside the living area.");
    const request: FurnishDetail = { action: "place", house: h, key, at, turn: rotation };
    furnish?.(request);
    if (request.result?.ok) return;
    if (request.result) throw new SelectorError("Furniture placement was refused. Try keeping the existing pieces.");
    const sizes = { "club-chair": [.78, .83, .84], "floor-lamp": [.42, .42, 1.62], sofa: [2.13, .97, .88] };
    const [w, d, z] = sizes[key];
    const def = partTypeFor(key, key === "floor-lamp" ? "round" : "box", w, d, z, key === "floor-lamp" ? 0 : .85);
    add(h, level, def, at, rotation, key, slab.top);
    if (!cautions.includes(proxy)) cautions.push(proxy);
  };
  const proxy = "Assumed furniture sizes shown as simple volumes. Adjust to your pieces.";
  if (layout === "Reading nook") { piece("club-chair", 4.9, -.9, 150); piece("floor-lamp", 5.5, -.47, 0); }
  if (layout === "Movie night") piece("sofa", 4.1, 0, 180);
  if (layout === "Lounge") { piece("club-chair", 3.5, -.56, 155); piece("club-chair", 3.5, .66, 205); }
  laundry(h, t.laundry, level, scheme.edits[6].value === "Stacked");
  const checks: FurnishDetail = { action: "checks", house: h };
  furnish?.(checks);
  return { state: h.raw, cautions, halos: checks.result };
}
