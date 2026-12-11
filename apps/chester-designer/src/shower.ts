// The shower configurator's engine: a design (sizes, glass, water, drain, seat, niche, finishes) and the room it sits in
// go in; the shower's geometry, its refusals (with the reason) and its checks in plain words come out. Pure: no kernel,
// no browser, so every combination tests in jest. Inches inside the shower (the trades' units), metres on the plan.
//
// Ported in idea, not history, from Mike's earlier shower work: the drain fall from the far corner at ¼ in/ft, the drain
// grate refused under a seat, the way in measured past a seat in height bands, the glass edge that sets the way in, the
// outlets that each throw water, and the shower-door swing checked against what's around it. The code tables come from
// Mutiny's library (bim-calc's IPC tables).
import { TABLE_604_3, TABLE_709_1 } from "../../../packages/bim-calc/src/packs/ipc/tables";
import { SHOWER_WORDS as S, inch } from "./words";

export const IN = 0.0254;
const G = 9.81, GPM_M3S = 6.309e-5;

export type RoomKey = "bath" | "ensuite";
export type Layout = "tub" | "shower";
export type GlassKind = "none" | "fixed" | "slider" | "hinged";
export type DrainKind = "centre" | "wet" | "linear-wet" | "linear-entry";
export type BenchKind = "none" | "end" | "corner" | "recessed";
export type NicheKind = "none" | "back" | "end";
export type Threshold = "curb" | "curbless";
export type Side = "n" | "e" | "s" | "w";
export type Verdict = "outside" | "likely" | "maybe" | "unlikely";

export interface Water { rain: boolean; hand: boolean; sprays: 0 | 2 | 4; together: boolean }
export interface Finish { wall: string; floor: string; tile: string; colour?: string; grout: string; metal: string }
export interface ShowerDesign {
  room: RoomKey; layout: Layout;
  /** Along the back wall, and out from it (outside of the curb), inches. */
  w: number; d: number;
  back: Side; wetEnd: "left" | "right";
  glass: GlassKind;
  /** Fixed glass from the wet end (for a hinged door: the fixed panel beside the door; 0 = door only). Inches. */
  glassIn: number;
  water: Water; drain: DrainKind; bench: BenchKind; niche: NicheKind; threshold: Threshold;
  finish: Finish;
}

export type V2 = { x: number; y: number };
export interface RoomSite {
  key: RoomKey; name: string;
  /** Plan rectangle, metres. */
  rect: { x0: number; x1: number; y0: number; y1: number };
  doors: { at: V2; width: number; side: Side }[];
  windows: { at: V2; width: number; side: Side }[];
  devices: { name: string; at: V2; z: number }[];
  /** The wall along each edge of the room: Mutiny's id, the Walls tab's call on it, and the room behind it. */
  walls: Partial<Record<Side, { id: string; verdict: Verdict; why: string; behind: string }>>;
  slabOnGrade: boolean;
}

// ---- typical numbers (said as typical wherever they show) ----
export const T = {
  curbH: 4, curbD: 4, glassTop: 78, stub: 3.5, entryMin: 22, glassMin: 12, leafMax: 36, stepOut: 24, insideMin: 30, areaMin: 900,
  tubH: 15, tubWall: 3, benchD: 15, benchH: 18, cornerLeg: 16, recessD: 16, nicheW: 12, nicheH: 24, nicheZ: 44,
  rainZ: 80, ceiling: 96, grateR: 2.25, linearW: 2.5, overlap: 2, zone: 36, bed: 1.5, perFt: 0.25,
};
export const TUBS: [number, number][] = [[60, 30], [60, 32], [66, 32], [72, 36]];
/** Flows: the rain head from Table 604.3 (2.5 gpm, the shower head row); the rest assumed, and said so. */
export const FLOW = { rain: TABLE_604_3.find(r => /^shower/i.test(r.fixture))?.gpm ?? 2.5, hand: 1.8, spray: 1.3 };
/** Made-up model numbers for the app: generic, never a catalogue's. */
export const MODELS = { rain: "RH-10 rain head (made-up model)", hand: "HS-18 handheld (made-up model)", spray: "BS-13 body spray (made-up model)", valve: "TV-3 three-way valve (made-up model)" };

export const DEFAULTS: Record<RoomKey, ShowerDesign> = {
  bath: {
    room: "bath", layout: "tub", w: 60, d: 30, back: "n", wetEnd: "right", glass: "fixed", glassIn: 30,
    water: { rain: true, hand: false, sprays: 0, together: true }, drain: "wet", bench: "none", niche: "none", threshold: "curb",
    finish: { wall: "architecture.ceramic_tile", floor: "architecture.ceramic_tile", tile: "subway", colour: "natural", grout: "white", metal: "chrome" },
  },
  ensuite: {
    room: "ensuite", layout: "shower", w: 48, d: 36, back: "e", wetEnd: "left", glass: "fixed", glassIn: 22,
    water: { rain: true, hand: true, sprays: 0, together: true }, drain: "centre", bench: "none", niche: "back", threshold: "curb",
    finish: { wall: "architecture.marble_carrara", floor: "architecture.marble_carrara", tile: "large", colour: "natural", grout: "white", metal: "nickel" },
  },
};
/** Size picks offered per room: [label, w, d, layout]. */
export const SIZES: Record<RoomKey, { label: string; w: number; d: number; layout: Layout }[]> = {
  bath: [
    { label: "Tub as built · 60 × 30", w: 60, d: 30, layout: "tub" },
    { label: "Shower · 60 × 34", w: 60, d: 34, layout: "shower" },
    { label: "Bigger · 72 × 36", w: 72, d: 36, layout: "shower" },
    { label: "Wall to wall · 77 × 40", w: 77, d: 40, layout: "shower" },
  ],
  ensuite: [
    { label: "48 × 36", w: 48, d: 36, layout: "shower" },
    { label: "60 × 36", w: 60, d: 36, layout: "shower" },
    { label: "Wall to wall · 77 × 42", w: 77, d: 42, layout: "shower" },
  ],
};

// ---- the shower's own frame: x along the back wall from the dry end (0) to the wet end (w), y out from the back wall ----
const RIGHT: Record<Side, V2> = { n: { x: 1, y: 0 }, e: { x: 0, y: -1 }, s: { x: -1, y: 0 }, w: { x: 0, y: 1 } };
const INWARD: Record<Side, V2> = { n: { x: 0, y: -1 }, e: { x: -1, y: 0 }, s: { x: 0, y: 1 }, w: { x: 1, y: 0 } };
export interface Frame { origin: V2; along: V2; inward: V2; span: number; across: number; toPlan(x: number, y: number): V2; toLocal(p: V2): V2 }
/** The back wall's two corners and the frame that puts the wet end in the chosen corner. Plan metres in, inches local. */
export function frameFor(site: RoomSite, back: Side, wetEnd: "left" | "right", w: number): Frame {
  const r = site.rect, inward = INWARD[back], right = RIGHT[back];
  const line = back === "n" ? r.y1 : back === "s" ? r.y0 : back === "e" ? r.x1 : r.x0;
  const ends = back === "n" || back === "s" ? [r.x0, r.x1] : [r.y0, r.y1];
  const pt = (t: number): V2 => back === "n" || back === "s" ? { x: t, y: line } : { x: line, y: t };
  // The right-hand corner as you face the back wall from inside the room.
  const rightCorner = pt(right.x + right.y > 0 ? Math.max(...ends) : Math.min(...ends)), leftCorner = pt(right.x + right.y > 0 ? Math.min(...ends) : Math.max(...ends));
  const along = wetEnd === "right" ? right : { x: -right.x, y: -right.y }, wet = wetEnd === "right" ? rightCorner : leftCorner;
  const span = Math.abs(ends[1] - ends[0]) / IN, across = (back === "n" || back === "s" ? r.y1 - r.y0 : r.x1 - r.x0) / IN;
  const origin = { x: wet.x - along.x * w * IN, y: wet.y - along.y * w * IN };
  return {
    origin, along, inward, span, across,
    toPlan: (x, y) => ({ x: origin.x + (along.x * x + inward.x * y) * IN, y: origin.y + (along.y * x + inward.y * y) * IN }),
    toLocal: p => { const dx = (p.x - origin.x) / IN, dy = (p.y - origin.y) / IN; return { x: dx * along.x + dy * along.y, y: dx * inward.x + dy * inward.y }; },
  };
}
const sideOf = (f: Frame, which: "back" | "wet" | "dry", back: Side): Side => {
  if (which === "back") return back;
  const dir = which === "wet" ? f.along : { x: -f.along.x, y: -f.along.y };
  return dir.x > 0.5 ? "e" : dir.x < -0.5 ? "w" : dir.y > 0.5 ? "n" : "s";
};

// ---- geometry ----
export type Rect = { x0: number; x1: number; y0: number; y1: number };
export interface Outlet { kind: "rain" | "hand" | "spray"; name: string; at: [number, number, number]; dir: [number, number, number]; gpm: number; nozzles: number; cone: number }
export interface Geometry {
  w: number; d: number; inside: number; tub: boolean; curb: number; curbless: boolean;
  /** The glass line, out from the back wall. */
  front: number;
  stub: Rect | null;
  entry: [number, number];
  /** Glass pieces along the front: fixed panels, and the door or slider leaf. */
  panels: { x0: number; x1: number; kind: "fixed" | "leaf" }[];
  leaf?: { hinge: number; width: number; towards: 1 | -1 };
  bench: { kind: BenchKind; ring: V2[]; h: number } | null;
  niche: { wall: "back" | "wet"; at: number; z: number; w: number; h: number } | null;
  drain: { kind: "point"; at: V2; r: number } | { kind: "linear"; rect: Rect };
  outlets: Outlet[];
  stepOut: Rect;
}
export interface Check { level: "ok" | "warn" | "no"; text: string; topic: "size" | "glass" | "water" | "drain" | "seat" | "electric" | "door" | "window" | "splash" }
export interface Derived {
  ok: boolean;
  refusals: string[];
  checks: Check[];
  geo: Geometry;
  frame: Frame;
  water: { total: number; peak: number; outlets: number; trapIn: number | null; row: string | null; dfu: number | null };
  fall: { kind: "point" | "linear"; fall: number; run: number; steep?: number; recess?: number };
  splash: Splash;
  entryClear: number;
}

/** The trap a shower needs for this much water (Table 709.1, in Mutiny's code library). */
export function trapFor(flow: number): { row: string; trapIn: number | null; dfu: number | null } | null {
  for (const r of TABLE_709_1.filter(x => /^shower/i.test(x.fixture))) {
    const m = r.fixture.match(/([\d.]+) gpm or less/) ?? r.fixture.match(/to ([\d.]+) gpm/);
    if (flow <= (m ? Number(m[1]) : Infinity)) return { row: r.fixture, trapIn: r.trapIn, dfu: r.dfu };
  }
  return null;
}
export const TUB_TRAP = TABLE_709_1.find(r => r.fixture === "Bathtub")!;

/** Fall to a point drain from its farthest corner at ¼ in per ft; with a level edge, how steep the short side gets. */
export function pointFall(b: Rect, at: V2) {
  const corners = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]];
  const run = Math.max(...corners.map(([x, y]) => Math.hypot(x - at.x, y - at.y)));
  const fall = run / 12 * T.perFt, near = Math.max(0.5, Math.min(at.x - b.x0, b.x1 - at.x, at.y - b.y0, b.y1 - at.y));
  return { fall, run, steep: fall / near * 12 };
}

const polyCircle = (ring: V2[], c: V2, r: number) => {
  if (inPoly(c, ring)) return true;
  return ring.some((a, i) => { const b = ring[(i + 1) % ring.length]; return segDist(c, a, b) <= r; });
};
const rectPoly = (r: Rect): V2[] => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];
const polyRect = (ring: V2[], r: Rect) => ring.some(p => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1) || rectPoly(r).some(p => inPoly(p, ring)) || ring.some((a, i) => rectPoly(r).some((c, j) => segX(a, ring[(i + 1) % ring.length], c, rectPoly(r)[(j + 1) % 4])));
export function inPoly(p: V2, ring: V2[]) { let k = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) k = !k; } return k; }
export function segDist(p: V2, a: V2, b: V2) { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }
const segX = (a: V2, b: V2, c: V2, d: V2) => { const o = (p: V2, q: V2, r: V2) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
/** A door's swing in plan: the quarter circle swept by its leaf, as a polygon. */
export function swingRing(hinge: V2, leafDir: V2, openDir: V2, width: number, steps = 12): V2[] {
  const out = [hinge];
  for (let k = 0; k <= steps; k++) { const a = (k / steps) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); out.push({ x: hinge.x + (leafDir.x * c + openDir.x * s) * width, y: hinge.y + (leafDir.y * c + openDir.y * s) * width }); }
  return out;
}

/** The way in, past a seat: the clear width in each height band at the glass line (ported in idea from the earlier configurator). */
export function entryBands(entry: [number, number], front: number, bench: Geometry["bench"], top: number) {
  const span = entry[1] - entry[0];
  if (!bench || bench.kind === "recessed") return [{ z: [0, top] as [number, number], clear: span }];
  const ys = bench.ring.map(p => p.y), xs = bench.ring.filter(p => p.y >= front - 0.5).map(p => p.x);
  if (Math.max(...ys) < front - 0.5 || !xs.length) return [{ z: [0, top] as [number, number], clear: span }];
  const blocked = Math.max(0, Math.min(entry[1], Math.max(...xs)) - Math.max(entry[0], Math.min(...xs)));
  return [{ z: [0, bench.h] as [number, number], clear: span - blocked }, { z: [bench.h, top] as [number, number], clear: span }];
}

// ---- the water: straight out of each nozzle, then gravity (no air drag: a little farther than real) ----
export interface Splash { rays: number; out: number; share: number; doorShut: boolean; lines: { pts: number[]; out: boolean }[] }
type Vec = [number, number, number];
const norm = (v: Vec): Vec => { const n = Math.hypot(...v) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
const crossV = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Throw the water. Inches in and out; metres and seconds inside. A person stands under the water and catches some. */
export function simulateSplash(geo: Geometry, person = true): Splash {
  const lines: Splash["lines"] = []; let rays = 0, out = 0;
  const shut = geo.panels.some(p => p.kind === "leaf");
  const glassAt = (x: number) => geo.panels.some(p => x >= p.x0 && x <= p.x1) || (shut && x >= geo.entry[0] && x <= geo.entry[1]);
  const lip = geo.tub ? T.tubH : geo.curbless ? 0 : geo.curb;
  const who = { x: geo.w * 0.55, y: geo.inside * 0.5, r: 8, h: 68 };
  for (const o of geo.outlets) {
    const v0 = (o.gpm * GPM_M3S) / (o.nozzles * Math.PI * 0.0005 ** 2) / IN; // inches per second
    const n0 = norm(o.dir), up: Vec = Math.abs(n0[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], u = norm(crossV(up, n0)), v = crossV(n0, u), cone = o.cone * Math.PI / 180;
    for (let ring = 1; ring <= 4; ring++) for (let k = 0; k < 12; k++) {
      const a = cone * ring / 4, phi = ((k + ring * 0.5) / 12) * Math.PI * 2;
      const dir = n0.map((c, i) => c * Math.cos(a) + u[i] * Math.sin(a) * Math.cos(phi) + v[i] * Math.sin(a) * Math.sin(phi)) as Vec;
      let p: Vec = [...o.at], vel: Vec = dir.map(c => c * v0) as Vec; const pts = [...p]; let escaped = false;
      rays++;
      for (let i = 0; i < 500; i++) {
        const dt = 0.004, g = G / IN, np: Vec = [p[0] + vel[0] * dt, p[1] + vel[1] * dt, p[2] + vel[2] * dt - 0.5 * g * dt * dt]; vel[2] -= g * dt;
        if (p[1] < geo.front && np[1] >= geo.front) {
          const t = (geo.front - p[1]) / (np[1] - p[1]), x = p[0] + (np[0] - p[0]) * t, z = p[2] + (np[2] - p[2]) * t;
          const glass = glassAt(x), over = glass ? z > T.glassTop : z > lip;
          if (over && x >= 0 && x <= geo.w) { escaped = true; pts.push(x, geo.front, z, x + (np[0] - p[0]) * 6, geo.front + 4, Math.max(0, z - 6)); break; }
          pts.push(x, geo.front, z); break;
        }
        if (np[2] <= 0 || np[2] >= T.ceiling || np[0] <= 0 || np[0] >= geo.w || np[1] <= 0) { pts.push(np[0], np[1], Math.max(0, np[2])); break; }
        if (person && Math.hypot(np[0] - who.x, np[1] - who.y) < who.r && np[2] < who.h) { pts.push(...np); break; }
        p = np; if (i % 6 === 0) pts.push(...p);
      }
      if (escaped) out++;
      lines.push({ pts, out: escaped });
    }
  }
  return { rays, out, share: rays ? out / rays : 0, doorShut: shut, lines };
}

// ---- the whole derivation ----
export function derive(design: ShowerDesign, site: RoomSite): Derived {
  const ds = design, refusals: string[] = [], checks: Check[] = [];
  const tub = ds.layout === "tub", curbless = !tub && ds.threshold === "curbless";
  const f = frameFor(site, ds.back, ds.wetEnd, ds.w);
  const curb = tub ? T.tubWall : curbless ? 0 : T.curbD, inside = ds.d - curb, front = ds.d - curb / 2;
  // Size: in the room, no sliver, big enough.
  if (ds.w > f.span + 0.01) refusals.push(S.tooBig("along that wall", f.span, ds.w));
  if (ds.d > f.across - T.stepOut / 2) refusals.push(S.tooBig("out from that wall, leaving room to step out", f.across - T.stepOut / 2, ds.d));
  // Within half an inch of the wall's length is wall to wall (the plan is drawn to the eighth).
  const gap = f.span - ds.w <= 0.5 ? 0 : f.span - ds.w;
  if (gap > 0 && gap < T.stub + 0.5) refusals.push(S.sliver(gap, Math.floor(f.span), Math.floor(f.span - T.stub - 0.5)));
  if (!tub && (Math.min(ds.w, inside) < T.insideMin || ds.w * inside < T.areaMin)) refusals.push(S.tooSmall(`${inch(ds.w)} × ${inch(inside)}`));
  if (tub && !TUBS.some(([w, d]) => w === ds.w && d === ds.d)) refusals.push(S.tooBig("for a stock tub", TUBS[TUBS.length - 1][0], ds.w));
  const stub: Rect | null = gap >= T.stub + 0.5 ? { x0: -T.stub, x1: 0, y0: 0, y1: ds.d } : null;

  // Glass: the free edge of the fixed glass sets the way in.
  let entry: [number, number] = [0, ds.w], leaf: Geometry["leaf"]; const panels: Geometry["panels"] = [];
  const g = Math.max(0, Math.min(ds.w, ds.glassIn));
  if (tub && ds.glass === "hinged") refusals.push(S.hingedOnTub);
  if (ds.glass === "fixed") {
    if (g < T.glassMin) refusals.push(S.glassShort(g));
    panels.push({ x0: ds.w - g, x1: ds.w, kind: "fixed" }); entry = [0, ds.w - g];
  } else if (ds.glass === "hinged") {
    if (g > 0 && g < T.glassMin) refusals.push(S.glassShort(g));
    const lw = ds.w - g; if (lw > T.leafMax) refusals.push(S.leafWide(lw));
    if (g > 0) panels.push({ x0: ds.w - g, x1: ds.w, kind: "fixed" });
    panels.push({ x0: 0, x1: lw, kind: "leaf" }); entry = [0.5, lw - 0.5];
    leaf = { hinge: 0, width: lw, towards: 1 };
  } else if (ds.glass === "slider") {
    // Two panels on a track: the slider parks over the fixed one, so the way in is the narrower of the two less the overlap.
    if (g < T.glassMin) refusals.push(S.glassShort(g));
    panels.push({ x0: ds.w - g, x1: ds.w, kind: "fixed" }, { x0: 0, x1: ds.w - g + T.overlap, kind: "leaf" });
    const open = Math.min(g, ds.w - g) - T.overlap; entry = [0, Math.max(0, open)];
  }
  const entryW = entry[1] - entry[0];
  if (entryW < T.entryMin - 1e-6) refusals.push(S.entryNarrow(entryW));

  // Seat.
  let bench: Geometry["bench"] = null;
  if (ds.bench !== "none") {
    if (tub) refusals.push(S.tubOnly("seat"));
    else if (ds.bench === "end") bench = { kind: "end", h: T.benchH, ring: rectPoly({ x0: 0, x1: T.benchD, y0: 0, y1: inside }) };
    else if (ds.bench === "corner") bench = { kind: "corner", h: T.benchH, ring: [{ x: 0, y: 0 }, { x: T.cornerLeg, y: 0 }, { x: 0, y: T.cornerLeg }] };
    else {
      const dry = site.walls[sideOf(f, "dry", ds.back)];
      if (stub || !dry) refusals.push(S.recessNoWall);
      else if (dry.verdict === "outside") refusals.push(S.recessOutside);
      else bench = { kind: "recessed", h: T.benchH, ring: rectPoly({ x0: -T.recessD, x1: 0, y0: 2, y1: Math.min(inside - 2, 30) }) };
    }
  }
  const bands = entryBands(entry, inside, bench, T.glassTop), entryClear = Math.min(...bands.map(b => b.clear));
  if (bench && entryClear < T.entryMin - 1e-6 && entryW >= T.entryMin) refusals.push(S.benchEntry(entryClear));

  // Niche.
  let niche: Geometry["niche"] = null;
  if (ds.niche !== "none") {
    const wall = site.walls[sideOf(f, ds.niche === "back" ? "back" : "wet", ds.back)];
    if (!wall) refusals.push(S.nicheNoWall);
    else if (wall.verdict === "outside") refusals.push(S.nicheOutside);
    else niche = ds.niche === "back" ? { wall: "back", at: ds.w * 0.5 - T.nicheW / 2 - (ds.w > 48 ? 6 : 0), z: T.nicheZ, w: T.nicheW, h: T.nicheH } : { wall: "wet", at: inside * 0.25, z: T.nicheZ, w: T.nicheW, h: T.nicheH };
  }

  // Water.
  const outlets: Outlet[] = [];
  const wetX = ds.w - Math.min(14, ds.w * 0.25), mid = inside / 2;
  if (ds.water.rain) outlets.push({ kind: "rain", name: MODELS.rain, at: [tub ? ds.w - 18 : Math.max(ds.w * 0.55, ds.w - 20), inside * 0.45, T.rainZ], dir: [0, 0, -1], gpm: FLOW.rain, nozzles: 64, cone: 18 });
  if (ds.water.hand) outlets.push({ kind: "hand", name: MODELS.hand, at: [ds.w - 1.5, Math.min(inside - 6, inside * 0.7), 50], dir: [-0.7, -0.3, -0.6], gpm: FLOW.hand, nozzles: 30, cone: 15 });
  const sprayYs = ds.water.sprays === 4 ? [inside * 0.33, inside * 0.66] : ds.water.sprays === 2 ? [mid] : [];
  for (const y of sprayYs) for (const z of [36, 48]) outlets.push({ kind: "spray", name: MODELS.spray, at: [ds.w - 0.5, y, z], dir: [-1, 0, -0.12], gpm: FLOW.spray, nozzles: 12, cone: 18 });
  const total = outlets.reduce((a, o) => a + o.gpm, 0);
  // One at a time (a diverter): the biggest group runs alone.
  const groups = [ds.water.rain ? FLOW.rain : 0, ds.water.hand ? FLOW.hand : 0, ds.water.sprays * FLOW.spray];
  const peak = ds.water.together ? total : Math.max(...groups);
  const trap = trapFor(peak);
  const water = { total, peak, outlets: outlets.length, trapIn: tub ? Math.max(TUB_TRAP.trapIn ?? 1.5, trap?.trapIn ?? 0) : trap?.trapIn ?? null, row: tub ? TUB_TRAP.fixture : trap?.row ?? null, dfu: tub ? TUB_TRAP.dfu : trap?.dfu ?? null };
  if (!outlets.length) checks.push({ level: "warn", topic: "water", text: "No water picked: choose a rain head, a handheld or body sprays." });
  else if (tub) checks.push({ level: "ok", topic: "water", text: S.trapTub(water.trapIn ?? 1.5) });
  else if (trap?.trapIn) checks.push({ level: "ok", topic: "water", text: S.trap(trap.row, trap.trapIn, peak, ds.water.together ? outlets.length : 1) });
  else checks.push({ level: "warn", topic: "water", text: S.trapOver });
  if (outlets.length) checks.push({ level: "ok", topic: "water", text: S.flowCap });

  // Drain and fall.
  const floor: Rect = { x0: 0, x1: ds.w, y0: 0, y1: inside };
  let drain: Geometry["drain"], fall: Derived["fall"];
  if (tub) { drain = { kind: "point", at: { x: ds.w - 6, y: mid }, r: 1.5 }; fall = { kind: "point", fall: 0, run: 0 }; }
  else if (ds.drain === "linear-wet" || ds.drain === "linear-entry") {
    const atEntry = ds.drain === "linear-entry";
    drain = { kind: "linear", rect: atEntry ? { x0: 2, x1: ds.w - 2, y0: inside - 1 - T.linearW, y1: inside - 1 } : { x0: ds.w - 1 - T.linearW, x1: ds.w - 1, y0: 2, y1: inside - 2 } };
    const run = atEntry ? inside - 1 - T.linearW / 2 : ds.w - 1 - T.linearW / 2;
    fall = { kind: "linear", fall: run / 12 * T.perFt, run };
    checks.push({ level: "ok", topic: "drain", text: S.fallLinear(fall.fall, run) });
  } else {
    const at = ds.drain === "wet" && ds.water.rain ? { x: outlets[0].at[0], y: mid } : ds.drain === "wet" ? { x: wetX, y: mid } : { x: ds.w / 2, y: mid };
    drain = { kind: "point", at, r: T.grateR };
    const p = pointFall(floor, at); fall = { kind: "point", fall: p.fall, run: p.run, steep: p.steep };
    checks.push({ level: "ok", topic: "drain", text: S.fallPoint(p.fall, p.run) });
    if (p.steep > 0.5) checks.push({ level: "warn", topic: "drain", text: S.fallSteep(p.steep) });
  }
  if (tub) checks.push({ level: "ok", topic: "drain", text: S.keepTub });
  else if (curbless) { fall.recess = fall.fall + T.bed; if (site.slabOnGrade) checks.push({ level: "warn", topic: "drain", text: S.curbless(fall.recess) }); }
  else checks.push({ level: "ok", topic: "drain", text: S.curbFall(fall.fall) });
  // The drain may not sit under a seat (the earlier configurator's grate-under-the-seat refusal, for any seat shape).
  if (bench && bench.kind !== "recessed") {
    const under = drain.kind === "point" ? polyCircle(bench.ring, drain.at, drain.r) : polyRect(bench.ring, drain.rect);
    if (under) refusals.push(S.drainUnder(S.benches[bench.kind].toLowerCase()));
    else checks.push({ level: "ok", topic: "seat", text: S.benchOk(S.benches[bench.kind].toLowerCase()) });
  }
  if (bench?.kind === "recessed") { const dry = site.walls[sideOf(f, "dry", ds.back)]!; checks.push({ level: dry.verdict === "likely" ? "warn" : "ok", topic: "seat", text: S.recessWall(dry.why, dry.behind.toLowerCase() || "room") }); }
  if (niche) {
    const wall = site.walls[sideOf(f, niche.wall === "back" ? "back" : "wet", ds.back)]!;
    checks.push({ level: wall.verdict === "likely" ? "warn" : "ok", topic: "seat", text: S.nicheWall(wall.why) });
    if (niche.wall === "wet") checks.push({ level: "warn", topic: "seat", text: S.nicheWet });
  }

  // The bathroom door, step-out room, the shower door's swing, switches and plugs, windows: on the plan, in inches local.
  const step: Rect = { x0: entry[0] - Math.max(0, (T.stepOut - entryW) / 2), x1: entry[1] + Math.max(0, (T.stepOut - entryW) / 2), y0: ds.d, y1: ds.d + T.stepOut };
  const roomRing = [f.toLocal({ x: site.rect.x0, y: site.rect.y0 }), f.toLocal({ x: site.rect.x1, y: site.rect.y0 }), f.toLocal({ x: site.rect.x1, y: site.rect.y1 }), f.toLocal({ x: site.rect.x0, y: site.rect.y1 })];
  const roomY = Math.max(...roomRing.map(p => p.y)), room = roomY - ds.d;
  checks.push(room < T.stepOut - 0.01 ? { level: "warn", topic: "door", text: S.stepOutShort(room) } : { level: "ok", topic: "door", text: S.stepOut(Math.min(room, T.stepOut)) });
  const showerRing = rectPoly({ x0: stub ? -T.stub : 0, x1: ds.w, y0: 0, y1: ds.d });
  let doorHits = false;
  for (const door of site.doors) {
    const s = doorSwing(door, site, f);
    if (polyRect(showerRing, s.leafRect) || s.ring.some(p => inPoly(p, showerRing) && p.y < ds.d - 1)) { refusals.push(S.doorInside); continue; }
    if (polyRect(s.ring, step)) doorHits = true;
  }
  if (site.doors.length) checks.push({ level: doorHits ? "warn" : "ok", topic: "door", text: doorHits ? S.doorSwing : S.doorClear });
  if (leaf) {
    // The shower door opens out of the shower: its sweep must miss the bathroom door's sweep and the room's walls.
    const hinge = { x: leaf.hinge, y: ds.d }, sweep = swingRing(hinge, { x: 1, y: 0 }, { x: 0, y: 1 }, leaf.width);
    const hits: string[] = [];
    if (sweep.some(p => !inPoly(p, roomRing.map(q => ({ x: q.x, y: q.y }))) && p.x > -T.stub - 0.5)) hits.push("a wall");
    for (const door of site.doors) if (sweep.some(p => inPoly(p, doorSwing(door, site, f).ring))) { hits.push("the bathroom door"); break; }
    checks.push(hits.length ? { level: "warn", topic: "glass", text: S.showerDoorHits(hits.join(" and ")) } : { level: "ok", topic: "glass", text: S.showerDoorClear(leaf.width) });
  }
  if (!refusals.length && entryW >= T.entryMin) checks.unshift({ level: "ok", topic: "glass", text: S.okEntry(entryClear) });
  // Switches and plugs: the plan's, else the one assumed by the latch side of each door.
  const devices = site.devices.length ? site.devices : site.doors.map(d => assumedSwitch(d, site));
  if (!site.devices.length && site.doors.length) checks.push({ level: "ok", topic: "electric", text: S.deviceAssumed });
  for (const dv of devices) {
    const p = f.toLocal(dv.at), dist = segDist(p, { x: entry[0], y: ds.d }, { x: entry[1], y: ds.d });
    const inShower = p.x > 0 && p.x < ds.w && p.y < ds.d;
    checks.push(inShower || dist < T.zone ? { level: "warn", topic: "electric", text: S.device(dv.name, dist) } : { level: "ok", topic: "electric", text: S.deviceOk(dv.name, dist) });
  }
  for (const win of site.windows) {
    const p = f.toLocal(win.at), half = win.width / IN / 2, onBack = Math.abs(p.y) < 8, onWet = Math.abs(p.x - ds.w) < 8, onDry = !stub && Math.abs(p.x) < 8;
    const along = onBack ? [p.x - half, p.x + half] : [p.y - half, p.y + half], limit = onBack ? [0, ds.w] : [0, ds.d];
    if ((onBack || onWet || onDry) && along[1] > limit[0] + 1 && along[0] < limit[1] - 1) { checks.push({ level: "warn", topic: "window", text: S.windowIn }); break; }
  }

  const geo: Geometry = { w: ds.w, d: ds.d, inside, tub, curb, curbless, front, stub, entry, panels, leaf, bench, niche, drain, outlets, stepOut: step };
  const splash = simulateSplash(geo);
  if (outlets.length) {
    if (splash.doorShut) checks.push({ level: "ok", topic: "splash", text: S.splashShut });
    else checks.push({ level: splash.share > 0.02 ? "warn" : "ok", topic: "splash", text: S.splash(splash.share) + (splash.share > 0.02 ? ` ${S.splashFix}` : "") });
  }
  return { ok: refusals.length === 0, refusals: [...new Set(refusals)], checks, geo, frame: f, water, fall, splash, entryClear };
}

/** The bathroom door's swing in the shower's frame: into the room, hinged at the end nearest a room corner (assumed). */
export function doorSwing(door: RoomSite["doors"][number], site: RoomSite, f: Frame) {
  const r = site.rect, horiz = door.side === "n" || door.side === "s";
  const a: V2 = horiz ? { x: door.at.x - door.width / 2, y: door.at.y } : { x: door.at.x, y: door.at.y - door.width / 2 };
  const b: V2 = horiz ? { x: door.at.x + door.width / 2, y: door.at.y } : { x: door.at.x, y: door.at.y + door.width / 2 };
  const nearA = horiz ? Math.min(Math.abs(a.x - r.x0), Math.abs(a.x - r.x1)) : Math.min(Math.abs(a.y - r.y0), Math.abs(a.y - r.y1));
  const nearB = horiz ? Math.min(Math.abs(b.x - r.x0), Math.abs(b.x - r.x1)) : Math.min(Math.abs(b.y - r.y0), Math.abs(b.y - r.y1));
  const [hingeP, latchP] = nearA <= nearB ? [a, b] : [b, a];
  const hinge = f.toLocal(hingeP), latch = f.toLocal(latchP), into = INWARD[door.side], inL = f.toLocal({ x: hingeP.x + into.x * IN, y: hingeP.y + into.y * IN });
  const w = door.width / IN, leafDir = { x: (latch.x - hinge.x) / w, y: (latch.y - hinge.y) / w }, openDir = { x: inL.x - hinge.x, y: inL.y - hinge.y };
  const ring = swingRing(hinge, leafDir, openDir, w);
  const open = { x: hinge.x + openDir.x * w, y: hinge.y + openDir.y * w };
  const leafRect: Rect = { x0: Math.min(hinge.x, open.x) - 0.75, x1: Math.max(hinge.x, open.x) + 0.75, y0: Math.min(hinge.y, open.y) - 0.75, y1: Math.max(hinge.y, open.y) + 0.75 };
  return { hinge, latch, ring, leafRect, hingePlan: hingeP, latchPlan: latchP };
}
/** The light switch the plan doesn't have: beside the door on its latch side, 4 in off the opening, 48 in up. */
export function assumedSwitch(door: RoomSite["doors"][number], site: RoomSite): RoomSite["devices"][number] {
  const r = site.rect, horiz = door.side === "n" || door.side === "s";
  const ends: V2[] = horiz ? [{ x: door.at.x - door.width / 2, y: door.at.y }, { x: door.at.x + door.width / 2, y: door.at.y }] : [{ x: door.at.x, y: door.at.y - door.width / 2 }, { x: door.at.x, y: door.at.y + door.width / 2 }];
  const near = (p: V2) => horiz ? Math.min(Math.abs(p.x - r.x0), Math.abs(p.x - r.x1)) : Math.min(Math.abs(p.y - r.y0), Math.abs(p.y - r.y1));
  const latch = near(ends[0]) <= near(ends[1]) ? ends[1] : ends[0], other = latch === ends[0] ? ends[1] : ends[0];
  const away = { x: Math.sign(latch.x - other.x), y: Math.sign(latch.y - other.y) }, into = INWARD[door.side];
  return { name: "The light switch by the door", at: { x: latch.x + away.x * 4 * IN + into.x * 0.06, y: latch.y + away.y * 4 * IN + into.y * 0.06 }, z: 48 };
}

/** Every value a design may take, for the combination sweep and for checking a saved design. */
export const AXES = {
  glass: ["none", "fixed", "slider", "hinged"] as GlassKind[],
  drain: ["centre", "wet", "linear-wet", "linear-entry"] as DrainKind[],
  bench: ["none", "end", "corner", "recessed"] as BenchKind[],
  niche: ["none", "back", "end"] as NicheKind[],
  threshold: ["curb", "curbless"] as Threshold[],
  wetEnd: ["left", "right"] as const,
};
/** A saved design from a file: the shape and every value checked, so a bad file can't reach the house. */
export function validDesign(v: any): v is ShowerDesign {
  return !!v && (v.room === "bath" || v.room === "ensuite") && (v.layout === "tub" || v.layout === "shower") && [v.w, v.d, v.glassIn].every(n => Number.isFinite(n) && n >= 0 && n < 200)
    && ["n", "e", "s", "w"].includes(v.back) && AXES.wetEnd.includes(v.wetEnd) && AXES.glass.includes(v.glass) && AXES.drain.includes(v.drain) && AXES.bench.includes(v.bench)
    && AXES.niche.includes(v.niche) && AXES.threshold.includes(v.threshold) && !!v.water && [0, 2, 4].includes(v.water.sprays) && !!v.finish && typeof v.finish.wall === "string";
}
