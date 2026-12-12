// Millimetres in the catalogue and local solids. The part's front is +X, across is Y.
export type Form = "sofa" | "chaise-left" | "chaise-right" | "chair" | "seat" | "stool" |
  "table" | "disc" | "bed" | "dresser" | "desk" | "rug" | "lamp" | "tv" | "bench";
export interface Size { width: number; depth: number; height: number }
export interface Design extends Size { key: string; label: string; group: string; form: Form }
type Row = [key: string, label: string, form: Form, width: number, depth: number, height: number];
const groups: Record<string, Row[]> = {
  Lounge: [
    ["sofa", "Sofa", "sofa", 2130, 970, 880],
    ["loveseat", "Loveseat", "sofa", 1560, 870, 810],
    ["apartment", "Apartment sofa", "sofa", 1850, 880, 790],
    ["deep-sofa", "Deep sofa", "sofa", 2460, 1080, 820],
    ["sectional-left", "Left chaise sectional", "chaise-left", 2730, 1720, 860],
    ["sectional-right", "Right chaise sectional", "chaise-right", 2730, 1720, 860],
    ["corner", "Wide corner sectional", "chaise-right", 3160, 2130, 880],
    ["club-chair", "Club chair", "chair", 780, 830, 840],
    ["reading-chair", "Reading chair", "chair", 880, 930, 990],
    ["slipper-chair", "Slipper chair", "seat", 690, 740, 810],
    ["ottoman", "Ottoman", "bench", 840, 650, 440],
  ],
  Tables: [
    ["coffee", "Coffee table", "table", 1200, 600, 400],
    ["coffee-square", "Square coffee table", "table", 900, 900, 360],
    ["coffee-round", "Round coffee table", "disc", 860, 860, 395],
    ["side", "Side table", "table", 500, 440, 540],
    ["side-round", "Round side table", "disc", 460, 460, 580],
    ["console", "Console table", "table", 1370, 375, 795],
  ],
  Dining: [
    ["dining", "Dining table", "table", 1800, 900, 760],
    ["extension", "Dining table extended", "table", 2400, 1000, 760],
    ["pedestal", "Round dining table", "disc", 1220, 1220, 760],
    ["bistro", "Bistro table", "disc", 760, 760, 750],
    ["dining-chair", "Dining chair", "seat", 460, 545, 850],
    ["carver", "Dining armchair", "chair", 600, 625, 880],
    ["bar-stool", "Bar stool", "stool", 420, 420, 760],
    ["counter-stool", "Counter stool", "stool", 400, 400, 640],
    ["bench", "Dining bench", "bench", 1400, 385, 450],
  ],
  Bedroom: [
    ["twin", "Twin bed", "bed", 1020, 1990, 980],
    ["full", "Double bed", "bed", 1430, 1990, 1000],
    ["queen", "Queen bed", "bed", 1600, 2140, 1110],
    ["king", "King bed", "bed", 2010, 2140, 1110],
    ["dresser", "Dresser", "dresser", 1500, 510, 815],
    ["chest", "Tall chest", "dresser", 830, 490, 1240],
    ["nightstand", "Bedside chest", "dresser", 470, 425, 610],
  ],
  Study: [
    ["writing", "Writing desk", "desk", 1200, 590, 740],
    ["workstation", "Work desk", "desk", 1650, 790, 750],
    ["desk-chair", "Desk chair", "seat", 580, 620, 970],
  ],
  Accents: [
    ["media-tv", "Bookcase wall TV", "tv", 1250, 65, 720],
    ["rug", "Area rug", "rug", 2300, 1600, 8],
    ["large-rug", "Large rug", "rug", 3050, 2440, 10],
    ["runner", "Runner", "rug", 2600, 760, 7],
    ["floor-lamp", "Floor lamp", "lamp", 420, 420, 1620],
    ["reading-lamp", "Reading lamp", "lamp", 315, 315, 1330],
  ],
};
export const catalogue: Design[] = Object.entries(groups).flatMap(([group, rows]) =>
  rows.map(([key, label, form, width, depth, height]) => ({ key, label, group, form, width, depth, height })));
export const typical = "Assumed · typical size, adjust to your piece";
export const round = (p: Design) => ["disc", "stool", "lamp"].includes(p.form);
export function sized(key: string, edits: Partial<Size> = {}): Design | undefined {
  const base = catalogue.find(d => d.key === key);
  if (!base) return;
  const { width = base.width, depth = base.depth, height = base.height } = edits;
  const size = { width, depth: round(base) ? width : depth, height };
  // Scale every detail, but refuse inputs which collapse feet or exceed the room scale.
  for (const axis of ["width", "depth", "height"] as const) {
    const n = size[axis];
    if (!Number.isInteger(n) || n < base[axis] * .4 || n > Math.min(6000, base[axis] * 2.5)) return;
  }
  return { ...base, ...size };
}

export interface Solid extends Size {
  shape: "box" | "cylinder"; x: number; y: number; base: number; material: string;
}
const oak = "architecture.wood_oak", ivory = "architecture.powder_coat_white", steel = "architecture.brushed_stainless";
export function solids({ form, width: w, depth: d, height: h }: Design): Solid[] {
  const out: Solid[] = [];
  function box(depth: number, width: number, height: number, base = 0, x = 0, y = 0, material = oak) {
    out.push({ shape: "box", depth, width, height, x, y, base, material });
  }
  function cylinder(diameter: number, height: number, base = 0, material = steel) {
    out.push({ shape: "cylinder", depth: diameter, width: diameter, height, x: 0, y: 0, base, material });
  }
  function legs(z: number) {
    const size = Math.min(w, d, h) * .088;
    for (const x of [-1, 1]) for (const y of [-1, 1]) box(size, size, z, 0, x * d * .4, y * w * .4);
  }
  switch (form) {
    case "table": case "desk": case "bench":
      legs(h * .89);
      box(d, w, h * .11, h * .89);
      if (form === "desk") box(.65 * d, .44 * w, .12 * h, .77 * h, 0, .2 * w, ivory);
      break;
    case "disc": case "stool":
      cylinder(.65 * w, .06 * h);
      cylinder(.15 * w, .84 * h, .06 * h);
      cylinder(w, .1 * h, .9 * h, oak);
      break;
    case "sofa": case "chair": case "seat": case "chaise-left": case "chaise-right": {
      const side = form === "chaise-left" ? 1 : form === "chaise-right" ? -1 : 0;
      const body = side ? d * .53 : d, cx = (body - d) / 2;
      if (form === "seat") legs(h * .4);
      else box(body * .89, w * .93, .4 * h, 0, cx);
      box(body, w, .1 * h, .4 * h, cx, 0, ivory);
      box(body * .18, w, .5 * h, .5 * h, body * .09 - d / 2, 0, ivory);
      if (form !== "seat") for (const sign of [-1, 1])
        box(body * .82, .085 * w, h * .19, .5 * h, cx + body * .09, sign * w * .4575, ivory);
      if (side) box(d - body, .34 * w, .5 * h, 0, body / 2, side * .33 * w, ivory);
      break;
    }
    case "bed":
      box(d, w, .32 * h);
      box(.045 * d, w, .68 * h, .32 * h, -.4775 * d);
      box(.955 * d, .98 * w, .23 * h, .32 * h, .0225 * d, 0, ivory);
      for (const sign of [-1, 1]) box(.2 * d, .42 * w, .095 * h, .55 * h, -.33 * d, sign * .24 * w, ivory);
      break;
    case "dresser":
      box(.92 * d, w, h, 0, -.04 * d);
      for (const i of [0, 1, 2]) box(.08 * d, .97 * w, .297 * h, (.03 + i / 3) * h, .46 * d, 0, ivory);
      break;
    case "lamp":
      cylinder(w * .72, h * .035);
      cylinder(w * .07, h * .745, h * .035);
      cylinder(w, .22 * h, .78 * h, ivory);
      break;
    case "tv":
      box(.88 * d, w, h, 1200, -.06 * d, 0, steel);
      box(.12 * d, .96 * w, .94 * h, 1200 + .03 * h, .44 * d, 0, "architecture.charcoal_metal");
      break;
    case "rug": box(d, w, h, 0, 0, 0, ivory); break;
  }
  return out;
}
