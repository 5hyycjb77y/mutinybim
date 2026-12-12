// Bookcase mechanics for the twin, with the corrections from the 12 Dec review (P5). This is a design sanity tool, not an
// engineered design. The app's own helpers (src/bookcases.ts: tipCheck, stopLiftG) get the same fixes in build brief C2;
// this file doesn't touch them. It recomputes, for the twin's report:
//   - mass and centre of mass, with the along-wall coordinate y and a fill pattern (shelf × bay, full or empty), unrounded;
//   - the top guide: the MINIMUM guide force at incipient rear-wheel lift (not a design load), for a 50 lb pull at the top
//     shelf and at the cap, and a 120 lb child (60 lb × 2 for sudden application) + 25 lb; and the case where the guide
//     carries the whole pull; plus the pull that tips an unrestrained leaf;
//   - stops: global tipping g = (b − |y_c|)/h and first-row lift g = (Σy²/(n·b) − |y_c|)/h for n equal wheel rows
//     (b = w/2 − 2.5, the drawn wheel centres), worst over every shelf × bay fill; and soft-close sizing against a 0.20 g peak.
// Conventions: inches and lb; x from the carcass back, y along the wall from the leaf centre (+ = local +y), z up.
import type { LeafSpec } from "../src/bookcases";

export interface Item { name: string; lb: number; x: number; y: number; z: number }
export type Fill = boolean[][]; // [shelf][bay]: true = books

const T = 0.75, sq = (a: number, b: number) => (a * b) / 144;
export const bays = (s: LeafSpec) => {
  const nb = (s.dividers ?? 0) + 1, inner = s.width - 2 * T, bay = (inner - (nb - 1) * T) / nb;
  return { nb, inner, bay, ys: [...Array(nb)].map((_, k) => -inner / 2 + k * (bay + T) + bay / 2) };
};
export const fullFill = (s: LeafSpec, on = true): Fill => s.shelves.map(() => Array(bays(s).nb).fill(on));

export function massY(s: LeafSpec, fill: Fill, perFt = s.booksPerFt[1]) {
  const items: Item[] = [], tall = s.height - s.bottom, { nb, inner, bay, ys } = bays(s);
  items.push({ name: "sides", lb: 2 * sq(s.depth, tall) * s.ply.lbPerSqft34, x: s.depth / 2, y: 0, z: s.bottom + tall / 2 });
  items.push({ name: "back", lb: sq(s.width - 2 * T, tall) * s.ply.lbPerSqftBack, x: 0.25, y: 0, z: s.bottom + tall / 2 });
  if (s.dividers) items.push({ name: "dividers", lb: s.dividers * sq(s.depth - 0.5, tall) * s.ply.lbPerSqft34, x: s.depth / 2 + 0.25, y: 0, z: s.bottom + tall / 2 });
  for (const z of s.panels) items.push({ name: "panels", lb: sq(s.depth - 0.5, s.width - 2 * T) * s.ply.lbPerSqft34, x: s.depth / 2 + 0.25, y: 0, z: z + T / 2 });
  items.push({ name: "hardware", lb: s.hardwareLb, x: s.depth / 2, y: 0, z: 1.5 });
  if (s.tv) {
    const ty = s.tvOffset ?? 0, steel = s.tv.plate.width * s.tv.plate.height * s.tv.plate.thick * 0.2836;
    items.push({ name: "TV plate (steel)", lb: steel, x: s.depth + s.tv.plate.thick / 2, y: ty, z: s.tv.base + s.tv.height / 2 });
    items.push({ name: "TV", lb: s.tv.lb, x: s.depth + s.tv.plate.thick + 1 + s.tv.depth / 2, y: ty, z: s.tv.base + s.tv.height / 2 });
  }
  // Books at x = 4.75 (biased forward of where they're drawn: conservative), 4.5 in above the shelf, one row per bay.
  s.shelves.forEach((z, i) => { for (let k = 0; k < nb; k++) if (fill[i]?.[k]) items.push({ name: "books", lb: perFt * bay / 12, x: Math.min(s.depth, 9) / 2 + 0.5, y: ys[k], z: z + 4.5 }); });
  void inner;
  const lb = items.reduce((a, i) => a + i.lb, 0), c = (k: "x" | "y" | "z") => items.reduce((a, i) => a + i.lb * i[k], 0) / lb;
  return { lb, x: c("x"), y: c("y"), z: c("z") };
}

const G = 9.80665;
export function guide(s: LeafSpec, m: { lb: number; x: number }) {
  const front = s.depth - s.wheels.inset - s.wheels.wide / 2, H = s.height + 0.75, hp = Math.max(...s.shelves);
  const restore = m.lb * (front - m.x);
  const minGuide = (overturn: number) => Math.max(0, overturn - restore) / H;
  return {
    restoreInLb: restore,
    minGuide50AtTopShelfLb: minGuide(50 * hp),
    minGuide50AtCapLb: minGuide(50 * s.height),
    minGuideChildLb: minGuide(120 * (s.depth - front) + 25 * hp), // 60 lb child × 2 (sudden application, no drop) at the shelf front + 25 lb outward
    guideCarriesWholePullLb: 50, // if the floor rail gives no lateral hold
    unrestrainedTipPullLb: restore / hp,
    topShelfIn: hp, guideAtIn: H,
  };
}

export function stops(s: LeafSpec) {
  const b = s.width / 2 - 2.5, n = s.wheelsPerRail ?? 2, rows = [...Array(n)].map((_, i) => -b + (2 * b * i) / (n - 1));
  const first = rows.reduce((a, y) => a + y * y, 0) / (n * b); // first-row lift arm: 2b/3 for three rows, b for two
  const g = (m: { y: number; z: number }) => ({ global: (b - Math.abs(m.y)) / m.z, firstRow: (first - Math.abs(m.y)) / m.z });
  const uniform = { full: g(massY(s, fullFill(s))), empty: g(massY(s, fullFill(s, false))) };
  // Every shelf × bay fill pattern (full at the high book load, or empty).
  const cells = s.shelves.length * bays(s).nb;
  let worst = { firstRow: Infinity, global: Infinity, lb: 0, yc: 0, zc: 0, pattern: "" };
  for (let mask = 0; mask < 1 << cells; mask++) {
    const fill: Fill = s.shelves.map((_, i) => [...Array(bays(s).nb)].map((__, k) => !!(mask & (1 << (i * bays(s).nb + k)))));
    const m = massY(s, fill), r = g(m);
    if (r.firstRow < worst.firstRow) worst = { ...r, lb: m.lb, yc: m.y, zc: m.z, pattern: fill.map(row => row.map(v => (v ? "#" : ".")).join("")).join(" ") };
  }
  // One bay loaded (Mike's brief, P5): every shelf of one bay full, the other bay(s) empty; the worse bay.
  const oneBay = [...Array(bays(s).nb)].map((_, k) => {
    const m = massY(s, s.shelves.map(() => [...Array(bays(s).nb)].map((__, j) => j === k))), r = g(m);
    return { bay: k, ...r, lb: m.lb, yc: m.y, zc: m.z };
  }).sort((a, c) => a.firstRow - c.firstRow)[0];
  return { halfSpanIn: b, rows: n, uniform, oneBay, worst, cells };
}

/** Soft-close against a 0.20 g peak: energy ½mv², and usable stroke k·v²/(2·a) (k = 1 for a constant force, 2 if the peak is twice the average). */
export function softClose(lb: number, v = 0.5, peakG = 0.2) {
  const kg = lb * 0.45359237, a = peakG * G;
  return { energyJ: 0.5 * kg * v * v, strokeMmK1: (v * v) / (2 * a) * 1000, strokeMmK2: 2 * (v * v) / (2 * a) * 1000, peakG, vMs: v };
}

export function mechanics(s: LeafSpec) {
  const full = massY(s, fullFill(s)), empty = massY(s, fullFill(s, false)), st = stops(s);
  return {
    weightLb: { full, empty },
    guide: { full: guide(s, full), empty: guide(s, empty), label: "MINIMUM top-guide force at incipient rear-wheel lift; NOT a design load. If the floor rail gives no lateral hold the guide carries the whole pull." },
    stops: st, softClose: softClose(full.lb),
    // The 0.20 g target against this leaf's own one-bay trailing-row lift: if the lift g is lower, the target lifts that row.
    softCloseCheck: { targetG: 0.2, oneBayLiftG: st.oneBay.firstRow, worstLiftG: st.worst.firstRow, liftsAtTarget: st.oneBay.firstRow < 0.2,
      keepDown: softClose(full.lb, 0.5, Math.floor(st.worst.firstRow * 0.8 * 100) / 100) },
    warning: "A leaf must never stand on its rail without the top track captured (installation, a pulled pin, maintenance).",
  };
}
