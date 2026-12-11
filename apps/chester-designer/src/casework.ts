// Cabinets the way a shop builds them: two sides, a floor, a toe kick and the doors or drawer fronts, and no back, so the
// pipes that run along the wall behind them stay where they are. Every panel stands a hair clear of the next (Mutiny
// hulls touching solids together for clash, so a cabinet of touching panels would read as one solid block), and where a
// pipe crosses a panel the panel gets a hole sawn at the crossing, the way the installer would. Pure: boxes and pipes in,
// boxes with holes out, so it tests without the kernel.
//
// Coordinates are inches in the piece's own frame: `a` along the run from the piece's start, `b` out from the wall (the
// back) to the front, `z` up from the floor.

export interface Box { a0: number; a1: number; b0: number; b1: number; z0: number; z1: number; mat: string; name: string }
export type V3 = [number, number, number];
/** A straight pipe, in the same frame: from `p` to `q`, with the hole saw it needs where it passes through a panel. */
export interface Seg { p: V3; q: V3; hole: number; name: string }
/** A hole sawn in a panel: the panel's thin axis, where on its face, and the saw size. */
export interface Hole { axis: 0 | 1 | 2; at: number; u: number; v: number; d: number; pipe: string; panel: string }

export const PANEL = 0.75, TOE = 4, TOE_SET = 3, BOX_H = 34.5;
/** Every box shrinks by this much on each face, so neighbours never touch. */
export const HAIR = 0.03;
const KICK = "architecture.charcoal_metal";

/** Hole saws a plumber carries, smallest first. */
export const SAWS = [0.75, 0.875, 1, 1.125, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4.5];
/** Outside diameter of a pipe or hose by material and nominal size (inches). */
export function outside(nominal: number, material: string): number {
  if (/abs|pvc|cast/i.test(material)) return ({ 1.25: 1.66, 1.5: 1.9, 2: 2.375, 3: 3.5, 4: 4.5 } as Record<number, number>)[nominal] ?? nominal + 0.4;
  if (/^(pe|hdpe|ldpe)$|hose|rubber/i.test(material)) return nominal + 0.25;
  return nominal + 0.125; // copper, pex: CTS
}
/** The saw for a pipe: its outside diameter plus a quarter inch, up to the next saw. */
export const sawFor = (od: number) => SAWS.find(s => s >= od + 0.25 - 1e-6) ?? Math.ceil(od + 0.5);
export const sawWords = (d: number) => { const w = Math.floor(d + 1e-9), f = Math.round((d - w) * 8); const q: Record<number, string> = { 1: "⅛", 2: "¼", 3: "⅜", 4: "½", 5: "⅝", 6: "¾", 7: "⅞" }; return `${w || !f ? w : ""}${f ? (w ? " " : "") + q[f] : ""} in`; };

export type CabKind = "base" | "sink" | "drawers" | "blind" | "corner" | "filler";
export interface CabOpts {
  /** The end of the run the piece sits at, if it's tucked into a corner (blind and closed corners): its front is hidden there. */
  cornerAt?: "start" | "end";
  /** How deep the other run is, for a blind corner's hidden part. */
  cornerDepth?: number;
  finish: string;
}

/** The panels of one base cabinet, `w` wide and `d` deep. */
export function cabinetBoxes(kind: CabKind, w: number, d: number, o: CabOpts): Box[] {
  const P = PANEL, out: Box[] = [], face = d - P, add = (b: Omit<Box, "mat"> & { mat?: string }) => out.push({ mat: o.finish, ...b });
  if (kind === "filler") {
    add({ a0: 0, a1: w, b0: face, b1: d, z0: TOE, z1: BOX_H, name: "filler" });
    add({ a0: 0, a1: w, b0: face - TOE_SET, b1: face - TOE_SET + 0.5, z0: 0, z1: TOE, name: "toe kick", mat: KICK });
    return out;
  }
  // A closed corner is open on the wall side (pipes run there) and has no face: the next run's cabinet covers it.
  const corner = kind === "corner";
  const sideAt = (a0: number, nm: string) => {
    add({ a0, a1: a0 + P, b0: 0, b1: face, z0: TOE, z1: BOX_H, name: nm });
    add({ a0, a1: a0 + P, b0: 0, b1: face - TOE_SET - 0.5, z0: 0, z1: TOE, name: `${nm}, below the floor` });
  };
  if (!(corner && o.cornerAt === "start")) sideAt(0, "left side");
  if (!(corner && o.cornerAt === "end")) sideAt(w - P, "right side");
  add({ a0: P, a1: w - P, b0: 0, b1: face, z0: TOE, z1: TOE + P, name: "floor" });
  if (corner) return out;
  add({ a0: 0, a1: w, b0: face - TOE_SET, b1: face - TOE_SET + 0.5, z0: 0, z1: TOE, name: "toe kick", mat: KICK });
  // The face: what's in front of the hidden part of a blind corner is the other run's cabinet.
  const hidden = kind === "blind" ? Math.min(w - P, o.cornerDepth ?? 24) : 0;
  const f0 = kind === "blind" && o.cornerAt !== "end" ? hidden : 0, f1 = kind === "blind" && o.cornerAt === "end" ? w - hidden : w;
  const fw = f1 - f0, g = 0.125;
  const front = (a0: number, a1: number, z0: number, z1: number, nm: string) => add({ a0: a0 + g / 2, a1: a1 - g / 2, b0: face, b1: d, z0: z0 + g / 2, z1: z1 - g / 2, name: nm });
  if (kind === "drawers") { for (let i = 0; i < 4; i++) front(f0, f1, TOE + (i * (BOX_H - TOE)) / 4, TOE + ((i + 1) * (BOX_H - TOE)) / 4, "drawer front"); return out; }
  const top = BOX_H - 6;
  if (fw > 24) { front(f0, (f0 + f1) / 2, top, BOX_H, kind === "sink" ? "false front" : "drawer front"); front((f0 + f1) / 2, f1, top, BOX_H, kind === "sink" ? "false front" : "drawer front"); front(f0, (f0 + f1) / 2, TOE, top, "door"); front((f0 + f1) / 2, f1, TOE, top, "door"); }
  else { front(f0, f1, top, BOX_H, kind === "sink" ? "false front" : "drawer front"); front(f0, f1, TOE, top, "door"); }
  return out;
}

const thin = (b: Box, ax: 0 | 1 | 2) => (ax === 0 ? b.a1 - b.a0 : ax === 1 ? b.b1 - b.b0 : b.z1 - b.z0) <= 1.01;
const lo = (b: Box, ax: number) => (ax === 0 ? b.a0 : ax === 1 ? b.b0 : b.z0), hi = (b: Box, ax: number) => (ax === 0 ? b.a1 : ax === 1 ? b.b1 : b.z1);
/** The two axes across a panel whose thin axis is `ax`. */
const across = (ax: 0 | 1 | 2): [number, number] => (ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1]);

/** Where pipes pass through panels: every straight that runs square to a thin panel and crosses it inside its face. */
export function holesFor(boxes: Box[], segs: Seg[]): Hole[] {
  const out: Hole[] = [];
  for (const s of segs) {
    // Square runs, and nearly square ones (a drain's quarter inch per foot): the hole goes where it crosses.
    const dl = [0, 1, 2].map(i => s.q[i] - s.p[i]), ax = [0, 1, 2].reduce((m, i) => (Math.abs(dl[i]) > Math.abs(dl[m]) ? i : m), 0) as 0 | 1 | 2;
    const len = Math.hypot(...dl); if (len < 1e-6 || [0, 1, 2].some(i => i !== ax && Math.abs(dl[i]) > 0.05 * len)) continue;
    const [u, v] = across(ax), from = Math.min(s.p[ax], s.q[ax]), to = Math.max(s.p[ax], s.q[ax]);
    for (const b of boxes) {
      if (!thin(b, ax)) continue;
      const mid = (lo(b, ax) + hi(b, ax)) / 2;
      if (mid <= from || mid >= to) continue;
      const t = (mid - s.p[ax]) / dl[ax], pu = s.p[u] + dl[u] * t, pv = s.p[v] + dl[v] * t;
      if (pu <= lo(b, u) || pu >= hi(b, u) || pv <= lo(b, v) || pv >= hi(b, v)) continue;
      out.push({ axis: ax, at: mid, u: pu, v: pv, d: s.hole, pipe: s.name, panel: b.name });
    }
  }
  return out;
}

/** Cut square holes (stand-ins for round ones) out of each panel a pipe crosses; the panel comes back in pieces. */
export function cutHoles(boxes: Box[], holes: Hole[]): Box[] {
  return boxes.flatMap(b => {
    const mine = holes.filter(h => thin(b, h.axis) && h.at >= lo(b, h.axis) - 1e-6 && h.at <= hi(b, h.axis) + 1e-6 && (() => { const [u, v] = across(h.axis); return h.u > lo(b, u) && h.u < hi(b, u) && h.v > lo(b, v) && h.v < hi(b, v); })());
    if (!mine.length) return [b];
    const ax = mine[0].axis, [U, V] = across(ax);
    const cuts = (k: number, c: (h: Hole) => number) => [...new Set([lo(b, k), hi(b, k), ...mine.flatMap(h => [Math.max(lo(b, k), c(h) - h.d / 2), Math.min(hi(b, k), c(h) + h.d / 2)])])].sort((x, y) => x - y);
    const us = cuts(U, h => h.u), vs = cuts(V, h => h.v), pieces: Box[] = [];
    const set = (box: Box, k: number, a: number, z: number) => { const nb = { ...box } as any; const key = ["a", "b", "z"][k]; nb[`${key}0`] = a; nb[`${key}1`] = z; return nb as Box; };
    for (let i = 0; i + 1 < us.length; i++) {
      let start: number | null = null;
      for (let j = 0; j + 1 < vs.length; j++) {
        const um = (us[i] + us[i + 1]) / 2, vm = (vs[j] + vs[j + 1]) / 2, inHole = mine.some(h => Math.abs(um - h.u) < h.d / 2 && Math.abs(vm - h.v) < h.d / 2);
        if (!inHole && start === null) start = vs[j];
        if ((inHole || j + 2 === vs.length) && start !== null) {
          const end = inHole ? vs[j] : vs[j + 1];
          if (end - start > 1e-6) pieces.push(set(set(b, U, us[i], us[i + 1]), V, start, end));
          start = null;
        }
      }
    }
    return pieces;
  });
}

/** Every box a hair smaller on each face, so it never touches its neighbour; slivers drop out. */
export const apart = (boxes: Box[]) => boxes.map(b => ({ ...b, a0: b.a0 + HAIR, a1: b.a1 - HAIR, b0: b.b0 + HAIR, b1: b.b1 - HAIR, z0: b.z0 + HAIR, z1: b.z1 - HAIR })).filter(b => b.a1 - b.a0 > 0.01 && b.b1 - b.b0 > 0.01 && b.z1 - b.z0 > 0.01);
