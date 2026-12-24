// SPDX-License-Identifier: Apache-2.0
import { OPENING_SILL_KEY, type Command, type WalkProfile } from "@permitzip/bim-kernel";
import {
  HOLLOW_METAL_CUT_LIST, HOLLOW_METAL_DEFAULT, hollowMetalApartType, hollowMetalDetail, hollowMetalOpeningType, hollowMetalPieceTypes,
  type HollowMetalDetail, type HollowMetalMember, type HollowMetalOpening, type HollowMetalPrep, type HollowMetalResult,
} from "@permitzip/bim-pack-architecture";
import { showcaseTable } from "./showcase-table";

/**
 * G-458: one hollow metal opening from one set of inputs. The door in its wall, the same frame taken apart, its steel
 * laid flat, and the drawings a shop would work from. Every dimension and table row is worked from the detail.
 */

const sheetId = "sheet-g458-hollow-metal";
const VIEW = {
  elevation: "view-g458-elevation", jamb: "view-g458-jamb", head: "view-g458-head", plan: "view-g458-plan",
  walk: "view-g458-walk", flat: "view-g458-flat", cut: "view-g458-cut-list",
} as const;
/** Samples, so the building's own schedules leave them out. */
export const HOLLOW_METAL_GROUP = "group-g458-hollow-metal";
/** The hole in the wall, never shown: the wall stays cut, and the hole's own lines stay off the jamb detail. */
export const HOLLOW_METAL_HOLE_GROUP = "group-g458-hole";
const origin = { x: 60_000, y: 980_000 };
type XY = { readonly x: number; readonly y: number };
const at = (x: number, y: number): XY => ({ x: origin.x + x, y: origin.y + y });

/** What the sheet and its tests share. */
export const SHOWCASE_HOLLOW_METAL = {
  origin, sheet: sheetId, views: VIEW,
  opening: { partId: "showcase-hollow-metal-opening", mark: "HM-1" },
  apart: { partId: "showcase-hollow-metal-apart", mark: "HM-1 APART", x: 3500 },
  /** The prefix of every flat blank and loose piece. */
  piece: "showcase-hollow-metal-piece",
} as const;

/** Walking and looking is all this needs. */
const ON_FOOT: WalkProfile = { abilities: { sprint: false, fly: false, changeSpeed: false, jump: false, climb: false } };
const FLOOR = { x0: -1900, y0: -4600, x1: 5000, y1: 1400 } as const;
const WALL = { from: -1700, to: 1500, height: 2700 } as const;
/** Half the length the elevation is cut along, so mid-opening is at this x on it. */
const ELEVATION_HALF = 600;
/** The steel laid flat. The rows of dimensions, a blank's name and the loose pieces keep these gaps, in paper millimeters. It is kept `lift` millimeters off the floor, because thin sheet flickers in 3D against a slab it touches. */
const FLAT = { x: 1500, top: -1980, row: 6, name: 6, clear: 8, pieces: 24, lift: 12 } as const;
/** The head is cut here, through the closer's plate. */
const HEAD_CUT = -110;
const MEMBERS = ["HJ", "SJ", "HD"] as const;
/** The scale the blanks are drawn at: a step smaller when three wide ones would run off the sheet. */
const flatScale = ({ profile }: HollowMetalDetail) => (profile.blankWidth > 330 ? 8 : 6);

const words = (n: number, digits = 2) => String(Number(n.toFixed(digits)) + 0);

type Direction = "horizontal" | "vertical";
/** The distance between two points in words. A native dimension prints feet and inches in this model, so the words are worked from the points it is drawn to. */
export const measuredWords = (a: XY, b: XY, direction: Direction) => words(Math.abs(direction === "horizontal" ? b.x - a.x : b.y - a.y));

/** A dimension on a view, in millimeters. Paper offset from `a`: + is down for a horizontal one and left for a vertical one. */
type MmDim = (a: XY, b: XY, direction: Direction, offsetMm: number, prefix?: string) => Command;
function mmDims(viewId: string): MmDim {
  let n = 0;
  return (a, b, direction, offsetMm, prefix) => ({
    type: "add_drawing_item", itemId: `dim-${viewId.replace("view-", "")}-${++n}`, ownerId: viewId, shape: "dimension", points: [a, b],
    dim: { kind: "linear", direction, offsetMm, textOverride: `${prefix ? `${prefix} ` : ""}${measuredWords(a, b, direction)}` },
  });
}
const viewText = (viewId: string, key: string, point: XY, text: string): Command => ({ type: "add_drawing_item", itemId: `text-${viewId.replace("view-", "")}-${key}`, ownerId: viewId, shape: "text", points: [point], text, textSize: 2.4 });

/** The detail of an opening the seed knows is sound. */
function sound(result: HollowMetalResult): HollowMetalDetail {
  if (!result.ok) throw new Error(`The hollow metal opening on G-458: ${result.problems.join(" ")}`);
  return result.detail;
}

// ── Where the steel lies ─────────────────────────────────────────────────────

interface Laid { readonly mark: string; readonly x: number; readonly y: number }

/** Whether a blank's pull-side edge is at the top, and how many rows of dimensions it has over and under it. */
function flatRows(detail: HollowMetalDetail, id: HollowMetalMember["id"]) {
  const { preps } = detail.members[id], count = (kind: "rect" | "circle") => preps.filter(({ hole }) => hole?.kind === kind).length;
  const pullAtTop = (id === "SJ") === (detail.h === -1);
  const pull = count("rect"), far = 1 + (pull > 1 ? 1 : count("circle"));
  return pullAtTop ? { pullAtTop, over: pull, under: far } : { pullAtTop, over: far, under: pull };
}

/** The three blanks one under another, and the loose pieces in columns beside the head. */
function layFlat(detail: HollowMetalDetail): { readonly blanks: Readonly<Record<HollowMetalMember["id"], XY>>; readonly loose: readonly Laid[]; readonly columns: readonly { readonly x: number; readonly y: number; readonly text: string }[] } {
  const width = detail.profile.blankWidth, { HD } = detail.members, scale = flatScale(detail);
  const between = (upper: HollowMetalMember["id"], lower: HollowMetalMember["id"]) =>
    (FLAT.row * (flatRows(detail, upper).under + flatRows(detail, lower).over) + FLAT.name + FLAT.clear) * scale;
  const hinge = FLAT.top - width, strike = hinge - between("HJ", "SJ") - width, head = strike - between("SJ", "HD") - width;
  // Down a column as far as the head's blank is wide, then the next. Each kind starts under its own name.
  const loose: Laid[] = [], columns: { x: number; y: number; text: string }[] = [];
  const top = head + width, apart = scale * 2, name = scale * 5, column = 35;
  let x = FLAT.x + HD.length + FLAT.pieces * scale, y = top, wide = 0;
  const next = () => { x += wide + column; y = top; wide = 0; };
  for (const piece of detail.pieces.filter(({ member }) => member === null)) {
    if (y - name - piece.widthMm < head) next();
    y -= name;
    columns.push({ x, y: y + scale, text: `${piece.mark}, QTY ${piece.qty}` });
    for (let n = 0; n < piece.qty; n++) {
      if (y - piece.widthMm < head) { next(); y -= name; }
      y -= piece.widthMm;
      loose.push({ mark: piece.mark, x, y });
      y -= apart;
      wide = Math.max(wide, piece.lengthMm);
    }
  }
  return { blanks: { HJ: { x: FLAT.x, y: hinge }, SJ: { x: FLAT.x, y: strike }, HD: { x: FLAT.x, y: head } }, loose, columns };
}

// ── Dimensions ───────────────────────────────────────────────────────────────

function elevationDims({ size, members, opening, h }: HollowMetalDetail): Command[] {
  const dim = mmDims(VIEW.elevation);
  const p = (x: number, z: number): XY => ({ x: ELEVATION_HALF + x, y: z });
  const { halfRabbet: J, rabbetHeight: H, frameHeight } = size, outer = size.frameWidth / 2;
  const seats = members.HJ.preps.filter(({ hole }) => hole?.kind === "rect").map(({ centreFromFloor }) => centreFromFloor).sort((a, b) => b - a);
  const strike = members.SJ.preps.find(({ hole }) => hole?.kind === "rect");
  // Down the hinge side from the head's rabbet, then each to the next. The strike and the lever are across from them.
  const hingeSide = -h * outer, strikeSide = h * outer, out = h;
  return [
    ...[H, ...seats].slice(0, -1).map((z, i) => dim(p(hingeSide, z), p(hingeSide, seats[i] ?? 0), "vertical", out * 9)),
    dim(p(hingeSide, seats.at(-1) ?? 0), p(hingeSide, 0), "vertical", out * 9),
    dim(p(hingeSide, 0), p(hingeSide, H), "vertical", out * 22),
    dim(p(hingeSide, 0), p(hingeSide, frameHeight), "vertical", out * 35),
    ...(strike ? [
      dim(p(strikeSide, 0), p(strikeSide, strike.centreFromFloor), "vertical", -out * 9, "STRIKE"),
      dim(p(strikeSide, strike.centreFromFloor), p(strikeSide, H), "vertical", -out * 9),
    ] : []),
    dim(p(strikeSide, 0), p(strikeSide, opening.lock.leverMm), "vertical", -out * 35, "LEVER"),
    dim(p(-J, frameHeight), p(J, frameHeight), "horizontal", -7, "RABBET"),
    dim(p(-outer, frameHeight), p(outer, frameHeight), "horizontal", -15, "FRAME"),
  ];
}

/** The hinge jamb's section. */
function jambDims(detail: HollowMetalDetail, scale: number): Command[] {
  const dim = mmDims(VIEW.jamb), { size: { depth, halfRabbet: J, wallY }, opening: { wall, steel, profile, gapMm, leaf }, profile: { blankWidth }, h } = detail;
  const p = (q: number, y: number): XY => at(-h * (J + q), y);
  const F = profile.faceMm, R = profile.returnMm, S = profile.stopMm, back = depth - profile.rabbet2Mm;
  const wallSide = h, openSide = -h;
  /** Words start here inside the hollow, whichever way it is handed. */
  const inside = (y: number) => p(h === 1 ? 31 : -S + 6, y);
  return [
    dim(p(F, R), p(F, depth - R), "vertical", wallSide * 14, "THROAT"),
    dim(p(F, 0), p(F, R), "vertical", wallSide * 14),
    dim(p(F, depth - R), p(F, depth), "vertical", wallSide * 14),
    dim(p(F, wallY - wall.thicknessMm / 2), p(F, wallY + wall.thicknessMm / 2), "vertical", wallSide * 37, "WALL"),
    dim(p(F, 0), p(F, depth), "vertical", wallSide * 58, "DEPTH"),
    dim(p(0, 0), p(0, profile.rabbetMm), "vertical", openSide * 46, "RABBET"),
    dim(p(0, profile.rabbetMm), p(0, back), "vertical", openSide * 46, "SOFFIT"),
    dim(p(0, back), p(0, depth), "vertical", openSide * 46, "RABBET"),
    dim(p(F, depth), p(0, depth), "horizontal", -9, "FACE"),
    dim(p(0, depth), p(-S, depth), "horizontal", -9),
    ...[`STEEL ${words(steel.thicknessMm)}`, `INSIDE R ${words(steel.insideRadiusMm)}`, `BLANK ${words(blankWidth)}`].map((text, i) => viewText(VIEW.jamb, `steel-${i + 1}`, inside(depth / 2 + (6 - 6 * i) * scale), text)),
    ...[`LEAF ${words(leaf.thicknessMm)}`, `GAP ${words(gapMm)}`].map((text, i) => viewText(VIEW.jamb, `leaf-${i + 1}`, p(h === 1 ? -9 : -37, leaf.thicknessMm / 2 + (2 - 6 * i) * scale), text)),
  ];
}

/** Coordinates on the section are the same as the scene's: y through the wall, then height. */
function headDims({ size: { depth, rabbetHeight: H, frameHeight, holeHeight }, opening: { profile } }: HollowMetalDetail, from: number): Command[] {
  const dim = mmDims(VIEW.head), p = (y: number, z: number): XY => ({ x: y - from, y: z });
  return [
    dim(p(0, frameHeight), p(depth, frameHeight), "horizontal", -32, "DEPTH"),
    dim(p(0, H), p(0, frameHeight), "vertical", 9, "FACE"),
    dim(p(depth, H - profile.stopMm), p(depth, H), "vertical", -9, "STOP"),
    dim(p(depth, holeHeight), p(depth, frameHeight), "vertical", -9, "INTO FRAME"),
  ];
}

function planDims({ size, h }: HollowMetalDetail): Command[] {
  const dim = mmDims(VIEW.plan), { depth } = size;
  return ([[size.rabbetWidth, "RABBET"], [size.holeWidth, "HOLE IN WALL"], [size.frameWidth, "FRAME"]] as const)
    .map(([width, name], i) => dim(at(-h * width / 2, depth), at(h * width / 2, depth), "horizontal", -(8 + 7.5 * i), name));
}

const holeBox = ({ hole }: HollowMetalPrep) => {
  if (hole === null) return null;
  const points = hole.kind === "rect" ? hole.drawn : [hole.drawn], xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return { round: hole.kind === "circle", x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

/** Every blank from the same two edges: its floor or hinge-side end, and the free edge of the pull-side return. */
function flatDims(detail: HollowMetalDetail, blanks: Readonly<Record<HollowMetalMember["id"], XY>>): Command[] {
  const dim = mmDims(VIEW.flat), width = detail.profile.blankWidth;
  return MEMBERS.flatMap((id) => {
    const member = detail.members[id], corner = blanks[id];
    const p = (x: number, y: number): XY => at(corner.x + x, corner.y + y);
    const boxes = member.preps.flatMap((prep) => holeBox(prep) ?? []);
    const seats = boxes.filter(({ round }) => !round), holes = boxes.filter(({ round }) => round).sort((a, b) => a.x0 - b.x0);
    const { pullAtTop } = flatRows(detail, id);
    const edge = pullAtTop ? width : 0, side = pullAtTop ? -1 : 1;
    const near = (y0: number, y1: number) => (pullAtTop ? [y1, y0] as const : [y0, y1] as const);
    const out: Command[] = [];
    // Along the piece: seats on the pull side, round holes and the whole length on the other.
    if (seats.length === 1 && seats[0]) out.push(dim(p(0, edge), p(seats[0].x0, edge), "horizontal", side * 6), dim(p(seats[0].x0, edge), p(seats[0].x1, edge), "horizontal", side * 6));
    else {
      out.push(...[...seats].sort((a, b) => a.x0 - b.x0).map((seat, i) => dim(p(0, edge), p((seat.x0 + seat.x1) / 2, edge), "horizontal", side * (6 + 6 * i))));
      // On the far side, where the lines to their centers don't cross the figures.
      out.push(...seats.map((seat) => dim(p(seat.x0, width - edge), p(seat.x1, width - edge), "horizontal", -side * 6)));
    }
    const rows = seats.length > 1 ? 1 : holes.length;
    out.push(...holes.map((hole, i) => dim(p(0, width - edge), p(hole.x0, width - edge), "horizontal", -side * (6 + 6 * i))));
    out.push(dim(p(0, width - edge), p(member.length, width - edge), "horizontal", -side * (6 + 6 * rows)));
    // Across it, from the same free edge.
    const seat = seats[0], hole = holes[0];
    if (seat) {
      const [first, last] = near(seat.y0, seat.y1);
      out.push(dim(p(0, edge), p(0, first), "vertical", 6), dim(p(0, first), p(0, last), "vertical", 6));
    }
    if (hole) out.push(dim(p(0, edge), p(0, hole.y0), "vertical", 20));
    out.push(dim(p(0, 0), p(0, width), "vertical", 6 + 14 * ((seat ? 1 : 0) + (hole ? 1 : 0))));
    return out;
  });
}

// ── Tables ───────────────────────────────────────────────────────────────────

const row = (...cells: readonly (string | number)[]) => cells.map((cell) => (typeof cell === "number" ? words(cell) : cell)).join(" | ");
const spanWords = (a: number, b: number) => (Math.abs(b - a) < 0.005 ? words(a) : `${words(a)} to ${words(b)}`);

/** Each frame prep with the leaf's that it has to meet under it, so the same hinge's two measurements sit together. */
function prepRows(detail: HollowMetalDetail): string[] {
  const frame = MEMBERS.flatMap((id) => [...detail.members[id].preps].reverse());
  const pairs = frame.flatMap((prep) => [prep, ...detail.leafPreps.filter(({ id }) => id === prep.mate)]);
  const line = (prep: HollowMetalPrep) => row(prep.id, prep.on === "LEAF" ? "Leaf" : detail.members[prep.on].name, prep.centreFromFloor, prep.centreFromTop,
    spanWords(Math.max(0, prep.fromPullFace[0]), prep.fromPullFace[1]),
    prep.hole === null ? "-" : prep.hole.kind === "rect" ? spanWords(...prep.hole.u) : words(prep.hole.u), prep.height);
  return [...pairs, ...detail.leafPreps.filter((prep) => !pairs.includes(prep))].map(line);
}

const sameHoles = (a: HollowMetalDetail, b: HollowMetalDetail) => {
  const holes = (d: HollowMetalDetail) => JSON.stringify((["HJ", "SJ"] as const).map((id) => d.members[id].preps.map(({ hole }) => (hole === null ? null : hole.kind === "rect" ? [...hole.u, ...hole.s].map((n) => words(n)) : [words(hole.u), words(hole.s)]))));
  return holes(a) === holes(b);
};

/** The opening with one input changed at a time, worked again from the start. */
function changeRows(opening: HollowMetalOpening, base: HollowMetalDetail): string[] {
  const wall = opening.wall.thicknessMm === 190 ? 124 : 190, hand = base.h === 1 ? "RHR" : "LHR";
  const cases: readonly (readonly [string, Partial<HollowMetalOpening>])[] = [
    ["As drawn", {}],
    [`Wall ${wall}`, { wall: { ...opening.wall, thicknessMm: wall } }],
    [`Hand ${hand}`, { hand }],
    ["Depth typed 150, wall 130", { wall: { ...opening.wall, thicknessMm: 130 }, jamb: { by: "depth", depthMm: 150 } }],
  ];
  return cases.map(([name, change], i) => {
    const result = hollowMetalDetail({ ...opening, ...change });
    if (!result.ok) return row(name, "-", "-", "Refused", result.problems.join(" "));
    const { size, profile, h } = result.detail;
    const moved = i === 0 ? [`${opening.hand}, wall ${words(opening.wall.thicknessMm)}`].join("") : [
      ...(size.soffit === base.size.soffit ? [] : [`Soffit ${words(base.size.soffit)} to ${words(size.soffit)}`]),
      ...(h === base.h ? [] : [`Hinges on the ${h === 1 ? "left" : "right"} from the pull side`]),
      ...(sameHoles(base, result.detail) ? ["every prep stays where it was on the flat"] : []),
    ].join("; ");
    return row(name, size.depth, size.throat, profile.blankWidth, `${moved.charAt(0).toUpperCase()}${moved.slice(1)}.`);
  });
}

function swingRows(opening: HollowMetalOpening, { mechanism: m }: HollowMetalDetail): string[] {
  const square = hollowMetalDetail({ ...opening, leaf: { ...opening.leaf, lockBevel: 0 } });
  return [
    row("Least gap as it opens", m.leastGap),
    ...(square.ok ? [row("The same with a square edge", square.detail.mechanism.leastGap)] : []),
    row("Clear width at 90°", m.clearAt90),
    row("Latch in the strike", m.latchEngaged),
    row("Latch must draw back", m.latchDraw),
  ];
}

const bendLines = ({ profile: { bends } }: HollowMetalDetail) => [
  row("Bend", ...bends.map(({ id, fold }) => (fold === "up" ? `${id} UP` : String(id)))),
  row("Center line, from edge", ...bends.map(({ centreU }) => centreU)),
];

// ── The sheet ────────────────────────────────────────────────────────────────

/** G-458: the opening, the frame taken apart, its steel laid flat, and the drawings and lists worked from one set of inputs. */
export function showcaseHollowMetalSheet(opening: HollowMetalOpening = HOLLOW_METAL_DEFAULT): readonly Command[] {
  const detail = sound(hollowMetalDetail(opening)), { size, profile, h } = detail;
  const J = size.halfRabbet, { opening: door, apart, piece } = SHOWCASE_HOLLOW_METAL;
  const floorId = "showcase-hollow-metal-floor", wallId = "showcase-hollow-metal-wall", holeId = "showcase-hollow-metal-hole";
  const show = { discipline: "architecture", detailLevel: "fine", groupDisplay: { [HOLLOW_METAL_GROUP]: "show" } } as const;
  /** The sheet names each piece itself. */
  const plain = { ...show, hiddenCategories: ["part_marks"] satisfies ["part_marks"] };
  const { blanks, loose, columns } = layFlat(detail);
  const types = hollowMetalPieceTypes(detail);
  const lying = [
    ...MEMBERS.map((id): Laid => ({ mark: detail.members[id].mark, ...blanks[id] })),
    ...loose,
  ];
  const seen = new Set<string>();
  const pieceIds = lying.map((_, i) => `${piece}-${i + 1}`);
  const placed = lying.map((laid, i): Command => {
    const type = types.find(({ mark }) => mark === laid.mark);
    if (!type) throw new Error(`No piece type for ${laid.mark}`);
    const first = !seen.has(laid.mark);
    seen.add(laid.mark);
    return { type: "place_part", partId: pieceIds[i] ?? "", typeId: `${piece}-type-${laid.mark.toLowerCase()}`, ...(first ? { partType: type.definition } : {}), levelId: "L1", position: at(laid.x, laid.y), offsetMm: FLAT.lift, mark: laid.mark };
  });
  const headFrom = -200;
  const scale = flatScale(detail), paper = (mm: number) => mm * scale;
  const flatName = (id: HollowMetalMember["id"]): Command => {
    const { mark, name, length } = detail.members[id];
    return viewText(VIEW.flat, id.toLowerCase(), at(blanks[id].x, blanks[id].y - paper(FLAT.row * flatRows(detail, id).under + FLAT.name)), `${mark}  ${name.toUpperCase()}, VISIBLE SIDE UP. ${words(opening.steel.thicknessMm)} x ${words(profile.blankWidth)} x ${words(length)}`);
  };
  const jambX = -h * J;
  /** Full size while the section fits the top row of the sheet. */
  const jambScale = size.depth > 180 ? 2 : 1;
  const jambCrop = { min: at(jambX - (h === 1 ? 60 : 40), -7), max: at(jambX + (h === 1 ? 40 : 60), size.depth + 8) };
  const flatCrop = {
    min: at(FLAT.x - paper(6), blanks.HD.y - paper(FLAT.row * flatRows(detail, "HD").under + FLAT.name + 3)),
    max: at(Math.max(FLAT.x + size.frameHeight + paper(14), ...loose.map(({ x }) => x + 220)), FLAT.top + paper(2)),
  };
  /** A viewport's center, from where its top goes on the sheet. */
  const under = (top: number, { min, max }: { readonly min: XY; readonly max: XY }, scale: number) => top + (max.y - min.y) / scale / 2;
  const middle = at((FLOOR.x0 + FLOOR.x1) / 2, (FLOOR.y0 + FLOOR.y1) / 2);

  return [
    { type: "create_group", groupId: HOLLOW_METAL_GROUP, name: "G-458 Hollow metal", description: "Synthetic opening; show on its own views only.", defaultVisibility: "hide" },
    { type: "create_group", groupId: HOLLOW_METAL_HOLE_GROUP, name: "G-458 Hole in the wall", description: "Cuts the wall for HM-1. Leave it hidden: the wall stays cut.", defaultVisibility: "hide" },
    { type: "create_element", elementId: floorId, levelId: "L1", kind: "slab", placement: { kind: "area", outline: [at(FLOOR.x0, FLOOR.y0), at(FLOOR.x1, FLOOR.y0), at(FLOOR.x1, FLOOR.y1), at(FLOOR.x0, FLOOR.y1)] }, size: { thicknessMm: 150 } },
    { type: "create_element", elementId: wallId, levelId: "L1", kind: "wall", placement: { kind: "line", start: at(WALL.from, size.wallY), end: at(WALL.to, size.wallY) }, size: { heightMm: WALL.height, thicknessMm: opening.wall.thicknessMm } },
    { type: "create_hosted", elementId: holeId, kind: "opening", openingType: "opening", hostId: wallId, s: -WALL.from, side: 1, size: { widthMm: size.holeWidth, heightMm: size.holeHeight }, values: { [OPENING_SILL_KEY]: 0 } },
    { type: "place_part", partId: door.partId, typeId: `${door.partId}-type`, partType: hollowMetalOpeningType(detail), levelId: "L1", position: at(0, 0), mark: door.mark },
    { type: "place_part", partId: apart.partId, typeId: `${apart.partId}-type`, partType: hollowMetalApartType(detail), levelId: "L1", position: at(apart.x, 0), mark: apart.mark },
    ...placed,
    { type: "assign_elements_to_group", groupId: HOLLOW_METAL_GROUP, ids: [floorId, wallId, door.partId, apart.partId, ...pieceIds] },
    { type: "assign_elements_to_group", groupId: HOLLOW_METAL_HOLE_GROUP, ids: [holeId] },

    {
      type: "create_view", viewId: VIEW.elevation, name: `${opening.mark} frame elevation, pull side`, viewType: "elevation",
      crop: { min: { x: 60, y: -40 }, max: { x: 1140, y: size.frameHeight + 40 } },
      props: { ...plain, hiddenElementIds: ["L1"], scale: 10, section: { start: at(-ELEVATION_HALF, -1200), end: at(ELEVATION_HALF, -1200), depthMm: 1200 + opening.steel.thicknessMm + opening.steel.insideRadiusMm + 0.1, direction: 1 } },
    },
    ...elevationDims(detail),
    {
      type: "create_view", viewId: VIEW.jamb, name: "Hinge jamb in the wall", viewType: "floor_plan",
      crop: jambCrop, props: { ...plain, level: "Level 1", scale: jambScale },
    },
    ...jambDims(detail, jambScale),
    {
      type: "create_view", viewId: VIEW.head, name: "Head section", viewType: "section",
      crop: { min: { x: -headFrom - 15, y: size.rabbetHeight - 55 }, max: { x: -headFrom + size.depth + 15, y: size.frameHeight + 45 } },
      props: { ...plain, scale: 2, section: { start: at(HEAD_CUT * h, headFrom), end: at(HEAD_CUT * h, 400), depthMm: 1, direction: 1 } },
    },
    ...headDims(detail, headFrom),
    {
      type: "create_view", viewId: VIEW.plan, name: "Plan and swing", viewType: "floor_plan",
      crop: { min: at(-650, -980), max: at(650, size.depth + 40) }, props: { ...plain, level: "Level 1", scale: 10 },
    },
    ...planDims(detail),
    {
      type: "create_view", viewId: VIEW.flat, name: "Laid flat, visible side up", viewType: "floor_plan",
      crop: flatCrop,
      props: { ...plain, level: "Level 1", scale },
    },
    ...flatDims(detail, blanks),
    ...MEMBERS.map(flatName),
    ...columns.map(({ x, y, text }, i) => viewText(VIEW.flat, `loose-${i + 1}`, at(x, y), text)),
    {
      type: "create_3d_view", viewId: VIEW.walk, name: "Take the frame apart", projection: "perspective", showCropBox: false,
      // A view's box cuts whatever leaves it, so the one to walk in goes past the floor.
      cropBox: { center: { ...middle, z: 1400 }, halfSize: { x: 4300, y: 4000, z: 1900 }, rotationDeg: 0 },
      camera: { eye: { ...at(1700, -4300), z: 1650 }, target: { ...at(1800, 0), z: 900 }, up: { x: 0, y: 0, z: 1 }, fovDeg: 60, orthoHeightMm: 3000 },
      walkProfile: ON_FOOT,
    },
    { type: "set_view_properties", viewId: VIEW.walk, props: { ...show, visualStyle: "shaded_edges" } },
    { type: "create_view", viewId: VIEW.cut, name: "Cut list", viewType: "schedule", props: { discipline: "architecture", scheduleV2: { ...HOLLOW_METAL_CUT_LIST, name: `CUT LIST, ${opening.mark}` } } },

    { type: "create_sheet", sheetId, number: "G-458", name: "HOLLOW METAL FRAME, SHOP DRAWING", discipline: "general", group: "Coordination", sortOrder: 8458 },
    { type: "place_viewport", viewportId: "vp-g458-elevation", sheetId, viewId: VIEW.elevation, center: { x: h === 1 ? 114 : 131, y: 158 }, scale: 10 },
    { type: "place_viewport", viewportId: "vp-g458-jamb", sheetId, viewId: VIEW.jamb, center: { x: h === 1 ? 330 : 295, y: under(48, jambCrop, jambScale) }, scale: jambScale },
    { type: "place_viewport", viewportId: "vp-g458-head", sheetId, viewId: VIEW.head, center: { x: 480, y: 76 }, scale: 2 },
    { type: "place_viewport", viewportId: "vp-g458-plan", sheetId, viewId: VIEW.plan, center: { x: 480, y: 219 }, scale: 10 },
    { type: "place_viewport", viewportId: "vp-g458-walk", sheetId, viewId: VIEW.walk, center: { x: 672, y: 92 }, scale: 38 },
    { type: "place_viewport", viewportId: "vp-g458-flat", sheetId, viewId: VIEW.flat, center: { x: 258, y: under(313 + FLAT.row * Math.max(0, flatRows(detail, "HJ").over - 1), flatCrop, scale) }, scale },
    { type: "place_viewport", viewportId: "vp-g458-cut-list", sheetId, viewId: VIEW.cut, center: { x: 680, y: 228 } },
    ...(["jamb", "plan", "flat"] as const).map((key): Command => ({ type: "set_viewport_north_arrow", viewportId: `vp-g458-${key}`, show: false })),

    showcaseTable(sheetId, "note-g458-swing", 2.5, 238, 250, 130, "HOW IT SWINGS, WORKED FROM THESE SIZES", ["Check | Millimeters", ...swingRows(opening, detail)]),
    showcaseTable(sheetId, "note-g458-preps", 2.5, 458, 300, 326, "PREPS IN MILLIMETERS, FRAME AND LEAF TOGETHER", [
      "Prep | On | Center, from floor | From rabbet or leaf top | From pull face | On the flat, from edge | Height",
      ...prepRows(detail),
    ]),
    showcaseTable(sheetId, "note-g458-change", 2.5, 458, 410, 326, "CHANGE ONE INPUT, AND THE REST FOLLOWS (MILLIMETERS)", [
      "Input | Depth | Throat | Blank | What moved",
      ...changeRows(opening, detail),
    ]),
    showcaseTable(sheetId, "note-g458-bends", 2.5, 458, 465, 326, `BENDS, 90° EACH: INSIDE RADIUS ${words(opening.steel.insideRadiusMm)}, K ${words(opening.steel.kFactor)}, ALLOW ${words(profile.bendAllowance)} A BEND`, bendLines(detail)),
    {
      type: "create_text_note", itemId: "note-g458-hollow-metal", ownerId: sheetId, at: { x: 458, y: 500 }, width: 326, textSize: 2.6,
      paragraphs: [
        { runs: [{ text: "TRY IT", bold: true }] },
        { runs: [{ text: `Open the 3D view Take the frame apart and you are walking in it. Face the door and press E: it swings on its hinges. Face ${apart.mark} and press E: the jambs, head, plates and clips come together. Its steel lies flat on the floor in front.` }] },
        { runs: [{ text: "ON THE BLANKS", bold: true }] },
        { runs: [{ text: "Thin lines are bends, numbered at the right-hand end. All fold down except the two marked UP. Jambs measure from the floor end. Across, everything measures from the free edge of the pull-side return." }] },
        { runs: [{ text: "CHECK WITH THE SHOP", bold: true }] },
        { runs: [{ text: detail.notes.join(" ") }] },
        { runs: [{ text: "HOW SURE", bold: true }] },
        { runs: [{ text: `Exact: the geometry, the blanks for this steel, radius and k-factor, and where the preps go. Typical, check with the shop: every size, plate, clip, radius and the ${words(opening.steel.kFactor)} k-factor. Made up, no maker's. Not for fabrication until a shop checks it. No rating, listing or code approval is claimed. Left out: screw holes, welds, the leaf's own blanks, forces.` }] },
      ],
    },
  ];
}
