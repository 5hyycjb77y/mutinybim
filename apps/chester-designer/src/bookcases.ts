// 519 Chester living room: sliding bookcase walls across the big cased opening to the entry (design riff, not engineered).
// Read ../../../../CHESTER-SLIDING-SHELVES.md for the idea. This file holds the numbers, the leaf builder, and the weight
// and tip-over arithmetic. Inches in, pounds out; the model is millimetres. Every number is labelled: "model" (measured in
// the baked model), "photo" (estimated from Mike's photos), "design" (our choice), "tape" (needs a tape on site).

export const IN = 25.4;
export const mm = (inches: number) => Math.round(inches * IN * 100) / 100;

export type Source = "model" | "photo" | "design" | "tape" | "taped";
export interface Dim { name: string; inches: number; source: Source; note: string }

/** The room around the opening. The opening's width and height are read from the model (door LIV); the photos suggest it
 * is wider (5–6 ft), so the width is the first tape item. */
export const ROOM: Record<string, Dim> = {
  openingWidth: { name: "Cased opening, clear width", inches: 48, source: "model", note: "door LIV in the model is 1219 mm; the photos look more like 60–72 in: TAPE FIRST" },
  openingHeight: { name: "Cased opening, clear height", inches: 84, source: "model", note: "2134 mm in the model; photos agree (~7 ft)" },
  ceiling: { name: "Ceiling height", inches: 96, source: "model", note: "8 ft; trusses above: hang nothing from the ceiling" },
  casingWidth: { name: "Casing face width", inches: 3.5, source: "photo", note: "dark-stained casing; width and thickness need a tape" },
  casingProud: { name: "Casing stands proud of the wall", inches: 0.75, source: "tape", note: "older casings can be 1 in or more; the leaf stand-off must beat it" },
  baseHeight: { name: "Baseboard height", inches: 3.5, source: "tape", note: "" },
  baseProud: { name: "Baseboard thickness", inches: 0.5, source: "tape", note: "" },
  wallFront: { name: "Free wall, street side of the opening (living room)", inches: 48, source: "model", note: "jamb to where the wall steps out ¾ in (1219 mm); it then runs on to the front wall; casing eats 3.5 in" },
  wallBack: { name: "Free wall, family-room side of the opening (living room)", inches: 37.4, source: "model", note: "jamb to the family-room wall, 949 mm; the receptacle is on this stretch" },
  receptacleFromJamb: { name: "Receptacle centre from the jamb (family-room side)", inches: 14.5, source: "photo", note: "\"low, right of the opening\" from the living room; spot is a guess: tape" },
  receptacleHeight: { name: "Receptacle centre above the floor", inches: 14, source: "photo", note: "low; tape" },
  plugProud: { name: "A plug in the receptacle stands out", inches: 1.5, source: "design", note: "a typical cord cap; a right-angle plug is ~1 in" },
  switchFromJamb: { name: "Living-room switch centre from the jamb (street side)", inches: 7.5, source: "design", note: "ASSUMED beside the opening at 48 in; where is it really? tape" },
  switchHeight: { name: "Switch centre above the floor", inches: 48, source: "design", note: "typical; tape" },
};

export interface LeafSpec {
  id: string; label: string;
  width: number; depth: number; height: number; // carcass, inches
  bottom: number; // carcass underside above the finished floor
  shelves: number[]; // book-shelf tops, inches above the finished floor (each carries books)
  panels: number[]; // every horizontal panel (bottom, shelves, top), inches above the floor, its underside
  booksPerFt: [number, number]; // lb per linear foot of shelf, low–high
  tv?: { diag: number; width: number; height: number; depth: number; lb: number; base: number; plate: { width: number; height: number; thick: number } };
  wheels: { dia: number; wide: number; inset: number }; // inset: from the carcass front/back to the wheel's side
  pins: { size: number; tall: number; fromEnd: number };
  bumper?: 1 | -1; // which end (local ±y) carries the meeting-edge bumper
  ply: { lbPerSqft34: number; lbPerSqftBack: number }; // ¾ in birch ply, ½ in back
  hardwareLb: number; // wheels, base frame, pins, lock
  dividers?: number; // vertical dividers splitting a wide leaf into bays (a 4 ft shelf sags without one)
  wheelsPerRail?: number; // default 2 (four wheels); a long leaf carries 3 per rail
  tvOffset?: number; // TV centre along the leaf from the leaf centre (local +y), inches
}

/** ¾ in birch ply ~2.3 lb/ft², ½ in ~1.6 lb/ft² (design averages; MDF is ~40 % heavier). */
const PLY = { lbPerSqft34: 2.3, lbPerSqftBack: 1.6 };

/** Option 1 (Mike's): biparting leaves. Each covers half the opening plus the casing and a 1 in lap past it. */
export function option1Leaf(id: string, opts: { tv?: boolean; depth?: number; booksPerFt?: [number, number]; openingWidth?: number } = {}): LeafSpec {
  const ow = opts.openingWidth ?? ROOM.openingWidth.inches, depth = opts.depth ?? 12;
  const width = Math.ceil((ow / 2 - 0.25 + ROOM.casingWidth.inches + 1) * 2) / 2; // 28.5 in at 48 in
  const bottom = 0.75, height = 88; // top covers the casing head (87.5 in) by ½ in
  const panels = [3.5, 15.75, 28.5, 41.25, 54, 66.75, 79.5, height - 0.75]; // a 3½ in plinth hides the wheels
  let shelves = panels.slice(0, 7).map(z => z + 0.75);
  let tv: LeafSpec["tv"];
  if (opts.tv) {
    // 43 in TV (37.6 × 21.9 in, ~25 lb with a slim VESA mount) on a steel plate across the front, centre at ~46 in.
    tv = { diag: 43, width: 37.6, height: 21.9, depth: 2.5, lb: 25, base: 35.5, plate: { width: width - 1.5, height: 18, thick: 0.1875 } };
    shelves = shelves.filter(z => z < tv!.base - 6 || z > tv!.base + tv!.height); // the TV hides the shelves behind it
  }
  return {
    id, label: opts.tv ? "leaf with the TV" : "book leaf", width, depth, height, bottom, shelves, panels,
    booksPerFt: opts.booksPerFt ?? [20, 25], tv,
    wheels: { dia: 3, wide: 1.25, inset: 1 }, pins: { size: 0.5, tall: 1.5, fromEnd: 3 }, ply: PLY, hardwareLb: opts.tv ? 32 : 24,
  };
}

// ---------- weight and centre of mass ----------
export interface Mass { lb: number; x: number; z: number; parts: { name: string; lb: number }[] }
/** Weight and centre of mass of a leaf. x is measured from the carcass back (inches), z from the floor. `books` 0..1
 * picks between the low and high book load; `empty` leaves the books out (the worst case for tipping). */
export function leafMass(s: LeafSpec, books: "low" | "high" | "empty" = "high"): Mass {
  const items: { name: string; lb: number; x: number; z: number }[] = [];
  const t = 0.75, sq = (a: number, b: number) => (a * b) / 144;
  const tall = s.height - s.bottom;
  items.push({ name: "sides", lb: 2 * sq(s.depth, tall) * s.ply.lbPerSqft34, x: s.depth / 2, z: s.bottom + tall / 2 });
  items.push({ name: "back", lb: sq(s.width - 2 * t, tall) * s.ply.lbPerSqftBack, x: 0.25, z: s.bottom + tall / 2 });
  if (s.dividers) items.push({ name: "dividers", lb: s.dividers * sq(s.depth - 0.5, tall) * s.ply.lbPerSqft34, x: s.depth / 2 + 0.25, z: s.bottom + tall / 2 });
  for (const z of s.panels) items.push({ name: "panels", lb: sq(s.depth - 0.5, s.width - 2 * t) * s.ply.lbPerSqft34, x: s.depth / 2 + 0.25, z: z + t / 2 });
  items.push({ name: "hardware", lb: s.hardwareLb, x: s.depth / 2, z: 1.5 });
  if (s.tv) {
    const steelLb = s.tv.plate.width * s.tv.plate.height * s.tv.plate.thick * 0.2836;
    items.push({ name: "TV plate (steel)", lb: steelLb, x: s.depth + s.tv.plate.thick / 2, z: s.tv.base + s.tv.height / 2 });
    items.push({ name: "TV", lb: s.tv.lb, x: s.depth + s.tv.plate.thick + 1 + s.tv.depth / 2, z: s.tv.base + s.tv.height / 2 });
  }
  if (books !== "empty") {
    const perFt = books === "low" ? s.booksPerFt[0] : s.booksPerFt[1], run = (s.width - 2 * t - (s.dividers ?? 0) * t) / 12;
    for (const z of s.shelves) items.push({ name: "books", lb: perFt * run, x: Math.min(s.depth, 9) / 2 + 0.5, z: z + 4.5 });
  }
  const lb = items.reduce((a, i) => a + i.lb, 0);
  const grouped = new Map<string, number>(); for (const i of items) grouped.set(i.name, (grouped.get(i.name) ?? 0) + i.lb);
  return {
    lb: round1(lb), x: round2(items.reduce((a, i) => a + i.lb * i.x, 0) / lb), z: round2(items.reduce((a, i) => a + i.lb * i.z, 0) / lb),
    parts: [...grouped].map(([name, v]) => ({ name, lb: round1(v) })),
  };
}
export const bookFeet = (s: LeafSpec) => round2(s.shelves.length * (s.width - 1.5 - (s.dividers ?? 0) * 0.75) / 12);

// ---------- tip-over ----------
export interface TipLoad { name: string; pullLb: number; pullAt: number; hangLb: number; hangAt: number }
/** The loads we check (stand-ins). ASTM F2057 (clothing storage units) is the reference test for a child on a unit; it
 * is not written for rolling bookcases, and an engineer or the hardware maker sets the real number. */
export const TIP_LOADS = (s: LeafSpec): TipLoad[] => {
  const top = Math.max(...s.shelves, s.panels[s.panels.length - 2]);
  return [
    { name: `50 lb pull outward on the top shelf edge (${top} in)`, pullLb: 50, pullAt: top, hangLb: 0, hangAt: 0 },
    { name: `60 lb child hanging on the top shelf front edge + 25 lb outward pull`, pullLb: 25, pullAt: top, hangLb: 60, hangAt: s.depth },
  ];
};
export interface Tip {
  load: string; leafLb: number; restoreInLb: number; overturnInLb: number; tipsWithoutTrack: boolean;
  trackReactionLb: number; frontWheelsLb: number; backWheelsLb: number;
}
/** Tipping forward (away from the wall) about the front wheels' contact line. x from the carcass back, inches.
 * The top track's reaction is the horizontal force, at the guide height, that holds the leaf when the load would tip it.
 * Wheels: the front pair's and back pair's share of the vertical load (back pair goes to 0 when the leaf would lift). */
export function tipCheck(s: LeafSpec, m: Mass, load: TipLoad, guideAt = s.height + 0.75): Tip {
  const front = s.depth - s.wheels.inset - s.wheels.wide / 2, back = s.wheels.inset + s.wheels.wide / 2;
  const restore = m.lb * (front - m.x);
  const overturn = load.pullLb * load.pullAt + load.hangLb * (load.hangAt - front);
  const net = overturn - restore;
  const R = net > 0 ? net / guideAt : 0;
  const down = m.lb + load.hangLb;
  // Moments about the front line: back wheels × wheelbase = restore − overturn + R × guide height.
  const backWheels = Math.max(0, (restore - overturn + R * guideAt) / (front - back));
  return {
    load: load.name, leafLb: m.lb, restoreInLb: Math.round(restore), overturnInLb: Math.round(overturn), tipsWithoutTrack: net > 0,
    trackReactionLb: round1(R), frontWheelsLb: round1(down - backWheels), backWheelsLb: round1(backWheels),
  };
}
/** The deceleration (in g) at which a leaf stopped along its travel starts to lift its trailing wheels. */
export const stopLiftG = (s: LeafSpec, m: Mass) => round2(((s.width - 2 * s.wheels.inset - 2) / 2) / m.z);
/** A pivot leaf (option B) hangs its centre of mass off the pivot axis: the head pivot pulls on the header with this. */
export const pivotHeadLb = (m: Mass, offsetIn: number, pivotSpanIn: number) => round1(m.lb * offsetIn / pivotSpanIn);

const round1 = (v: number) => Math.round(v * 10) / 10, round2 = (v: number) => Math.round(v * 100) / 100;

// ---------- Mutiny part types ----------
const BOOKS = ["architecture.brick_red", "architecture.cedar_siding", "architecture.leather_cognac", "architecture.fabric_boucle", "architecture.corten_steel", "architecture.walnut_wood", "architecture.limestone"];
// Plain primitive part types (centred boxes and cylinders, mm). Not the part builder: Moves V1 reads a builder part's
// sketch-line extrusions as "unsupported-modeled-or-intake-body" (a moving leaf would always be not-proven), while
// primitive boxes and cylinders are exact pieces to it (DESIGNER-ASKS, bookcases lane).
type Prim = { kind: "box"; center: number[]; size: number[]; material: string } | { kind: "cylinder"; center: number[]; radius: number; height: number; axis: "x" | "y" | "z"; material: string };
type B = Prim[];
let ox = 0, oy = 0;
const box = (b: B, x: number, y: number, z: number, lx: number, wy: number, hz: number, material: string) =>
  { b.push({ kind: "box", center: [mm(x + ox), mm(y + oy), mm(z + hz / 2)], size: [mm(lx), mm(wy), mm(hz)], material }); };
const typeOf = (name: string, typeName: string, geometry: B) => ({
  familyName: name, typeName, category: "generic", description: "519 Chester bookcases lane (design riff)",
  typeParams: [], typeValues: {}, instanceParams: [], geometry, connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
  // The plan symbol: each piece's footprint (a cylinder's is its box across the axle).
  symbol: geometry.map(g => g.kind === "box" ? { kind: "rect", center: [g.center[0], g.center[1]], size: [g.size[0], g.size[1]] } : { kind: "rect", center: [g.center[0], g.center[1]], size: [g.height, 2 * g.radius] }),
});

/** A leaf as a Mutiny part type: part x is depth (front +), y along the wall, z up from the floor level. The origin is the
 * carcass footprint centre at floor level; `floorZ` lifts it all onto the finished floor + rail. */
export function leafPartType(s: LeafSpec, opts: { floorZ: number; carcass?: string; railTop?: number; pivot?: { x: number; y: number }; fixed?: boolean } = { floorZ: 0 }) {
  ox = opts.pivot ? -opts.pivot.x : 0; oy = opts.pivot ? -opts.pivot.y : 0;
  const b: B = [];
  const mat = opts.carcass ?? "architecture.wood_oak", d = s.depth, w = s.width, t = 0.75, f = opts.floorZ / IN;
  const tall = s.height - s.bottom, x0 = -d / 2;
  box(b, 0, w / 2 - t / 2, f + s.bottom, d, t, tall, mat); // the first body is the envelope's anchor: a side
  box(b, 0, -w / 2 + t / 2, f + s.bottom, d, t, tall, mat);
  box(b, x0 + 0.25, 0, f + s.bottom, 0.5, w - 2 * t, tall, mat);
  for (const z of s.panels) box(b, 0.25, 0, f + z, d - 0.5, w - 2 * t, t, mat);
  // Bays: dividers split the inside width evenly; each bay gets its own row of books.
  const nb = (s.dividers ?? 0) + 1, inner = w - 2 * t, bay = (inner - (nb - 1) * t) / nb;
  for (let k = 1; k < nb; k++) box(b, 0.25, -inner / 2 + k * bay + (k - 0.5) * t, f + s.bottom, d - 0.5, t, tall, mat);
  s.shelves.forEach((z, i) => {
    const above = Math.min(...s.panels.filter(p => p > z - 0.01), s.height) - z; // room up to the next panel
    for (let k = 0; k < nb; k++)
      box(b, x0 + 0.5 + Math.min(d - 1.5, 9) / 2, -inner / 2 + k * (bay + t) + bay / 2, f + z, Math.min(d - 1.5, 9), bay - 1, Math.min(9, above - 0.75), BOOKS[(i + 3 * k) % BOOKS.length]);
  });
  // Wheels: four fixed 3 in polyurethane wheels in the plinth, rolling along y; they ride 0.5 mm over the rail (Moves
  // has no "rides on": a touching wheel would read as a contact). Drawn as 3 × 3 × 1¼ in blocks.
  const rail = (opts.railTop ?? 0) / IN, wx = d / 2 - s.wheels.inset - s.wheels.wide / 2, wy = w / 2 - 2.5;
  if (opts.pivot) {
    // A pivot leaf: a floor pivot plate just inside the pivot corner (the part turns about that corner), nothing rolling.
    box(b, opts.pivot.x - 1.25, opts.pivot.y + (opts.pivot.y < 0 ? 1.25 : -1.25), f + 0.05, 2, 2, s.bottom - 0.1, "architecture.brushed_stainless");
  } else if (!opts.fixed) {
    const nw = s.wheelsPerRail ?? 2, ys = [...Array(nw)].map((_, k) => -wy + (2 * wy * k) / (nw - 1));
    for (const sx of [-1, 1]) for (const sy of ys)
      box(b, sx * wx, sy, rail + 0.02, s.wheels.wide, s.wheels.dia, s.wheels.dia, "architecture.charcoal_metal"); // a block, not a round: Moves reads a cylinder as an outer hull
    // Guide pins up into the top channel.
    for (const sy of [-1, 1]) box(b, 0, sy * (w / 2 - s.pins.fromEnd), f + s.height, s.pins.size, s.pins.size, s.pins.tall, "architecture.brushed_stainless");
    // A foot-operated floor lock on the front of the plinth.
    box(b, d / 2 - 0.75, 0, f + 0.5, 1.5, 2, 0.25 + s.bottom, "architecture.brushed_stainless");
  }
  if (s.bumper) box(b, 0, s.bumper * (w / 2 + 3 / 32), f + s.bottom + 1, d - 1, 3 / 16, tall - 2, "architecture.charcoal_metal");
  if (s.tv) {
    const ty = s.tvOffset ?? 0;
    box(b, d / 2 + s.tv.plate.thick / 2, 0, f + s.tv.base - 1, s.tv.plate.thick, s.tv.plate.width, s.tv.plate.height + 2, "architecture.painted_steel");
    box(b, d / 2 + s.tv.plate.thick + 0.5, ty, f + s.tv.base + 4, 1, 8, 12, "architecture.charcoal_metal"); // VESA arm
    box(b, d / 2 + s.tv.plate.thick + 1 + s.tv.depth / 2, ty, f + s.tv.base, s.tv.depth, s.tv.width, s.tv.height, "architecture.charcoal_metal");
  }
  ox = oy = 0;
  return typeOf(opts.pivot ? "Pivot bookcase leaf" : opts.fixed ? "Built-in bookcase" : "Sliding bookcase leaf", `${s.label} ${s.width}×${s.depth}×${s.height} in`, b);
}

/** A plain box part (casing legs, plates, stand-ins). */
export function boxPartType(name: string, lx: number, wy: number, hz: number, material: string, z = 0) {
  const b: B = []; box(b, 0, 0, z, lx, wy, hz, material);
  return typeOf(name, name, b);
}

/** Several boxes as one part: [x, y, z, lx, wy, hz, material] in inches about the part origin. */
export function boxesPartType(name: string, boxes: [number, number, number, number, number, number, string][]) {
  const b: B = []; for (const [x, y, z, lx, wy, hz, m] of boxes) box(b, x, y, z, lx, wy, hz, m);
  return typeOf(name, name, b);
}

// ---------- proof v2 (11 Dec): option A maxed out on Mike's taped walls ----------
/** What Mike taped on 11 Dec (four photos, reference only, never copied). Inches. */
export const TAPED: Record<string, Dim> = {
  wallToCasing: { name: "Inside corner to the casing, along the wall", inches: 53.25, source: "taped", note: "two photos, one each side of the opening (mirror views, same tape): ~53 to the wall/casing line" },
  cornerToJamb: { name: "Inside corner to the casing's opening edge", inches: 56, source: "taped", note: "56 at the floor corner of the casing (photo 2); 55¾–56 in photos 1 and 3" },
  casingWidth: { name: "Casing face width", inches: 2.75, source: "taped", note: "56 − 53¼; the photos read 2½–3" },
};
export interface V2Layout {
  openingWidth: number; tvLeaf: LeafSpec; bookLeaf: LeafSpec;
  // Positions along the wall, inches from the opening centreline (+ = family-room side), of each leaf's centre.
  tvParked: number; tvClosed: number; bookParked: number; bookClosed: number; corner: number; meetGap: number;
}
/** Option A v2: two maxed-out shallow leaves, one per wall. The TV leaf alone closes the whole opening and stops centred
 * on it, so the TV is dead centre; the book leaf can also slide across (TV leaf parked) to close the opening the other
 * way or to reach the receptacle behind it. Each leaf parks ½ in back from its jamb (the opening stays clear; the leaf
 * covers the casing, which stands ¾ in proud against a 1 in stand-off) and 1 in short of its inside corner. */
export function optionAv2(opts: { openingWidth?: number; cornerToJamb?: number; frontWall?: number; backWall?: number; height?: number; depth?: number; booksPerFt?: [number, number] } = {}): V2Layout {
  const ow = opts.openingWidth ?? ROOM.openingWidth.inches, c2j = opts.cornerToJamb ?? TAPED.cornerToJamb.inches;
  const jamb = ow / 2, corner = jamb + c2j, frontCorner = jamb + (opts.frontWall ?? c2j), backCorner = jamb + (opts.backWall ?? c2j), endGap = 1, back = 0.5, meetGap = 0.5; // ½ in between carcasses: two 3/16 bumpers + ⅛
  const floorToTop = opts.height ?? 92.5, depth = opts.depth ?? 8.5, booksPerFt = opts.booksPerFt ?? [14, 18];
  const q = (v: number) => Math.floor(v * 4) / 4;
  const tvW = q(frontCorner - endGap - (jamb + back));
  const bookInner = tvW / 2 + meetGap, bookW = q(backCorner - endGap - bookInner);
  const panels = [3.5, 15.75, 28.5, 41.25, 54, 66.75, 79.5, floorToTop - 0.75];
  const shelves = panels.slice(0, 7).map(z => z + 0.75);
  const mk = (id: string, label: string, width: number, tv: boolean): LeafSpec => {
    const t: LeafSpec["tv"] = tv ? { diag: 43, width: 37.6, height: 21.9, depth: 2.5, lb: 25, base: 35.5, plate: { width: 40, height: 18, thick: 0.1875 } } : undefined;
    return {
      id, label, width, depth, height: floorToTop, bottom: 0.75, panels, booksPerFt, tv: t,
      shelves: tv ? shelves.filter(z => z < t!.base - 6 || z > t!.base + t!.height) : shelves,
      wheels: { dia: 3, wide: 1.25, inset: 1 }, pins: { size: 0.5, tall: 1.5, fromEnd: 3 }, ply: PLY,
      hardwareLb: tv ? 40 : 34, dividers: 1, wheelsPerRail: 3, tvOffset: 0,
    };
  };
  const tvLeaf = mk("A2-F", "TV leaf (closes the opening)", tvW, true), bookLeaf = mk("A2-B", "book leaf", bookW, false);
  return {
    openingWidth: ow, tvLeaf, bookLeaf, corner, meetGap,
    tvParked: -(jamb + back + tvW / 2), tvClosed: 0,
    bookParked: bookInner + bookW / 2, bookClosed: -(jamb + back) + meetGap + bookW / 2, // stops against the parked TV leaf
  };
}
