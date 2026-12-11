// Which walls hold the house up: a design-level guess from the plan alone, never a finding. Pure: plain walls and rooms
// in, a call per wall out, so it tests without the kernel. Metres throughout.
//
// The assumption, said out loud on every card: a one-storey house with ceiling joists spanning the short way across it,
// and a hip roof that sits on the outside walls. Joists can only reach so far on their own (about 16 ft for a 2×6), so
// an inside wall that runs across the joists, where they would otherwise have to span too far, is "likely bearing".
// If the roof is trusses instead, they span outside wall to outside wall and the inside walls carry little or nothing.

export type Pt = { x: number; y: number };
export interface PlanWall { id: string; from: Pt; to: Pt; thickness: number; height: number }
export interface PlanRoom { id: string; name: string; outline: Pt[] }
export type Framing = "joists" | "trusses";
export type Verdict = "outside" | "likely" | "maybe" | "unlikely";
export interface WallCall {
  id: string;
  verdict: Verdict;
  /** One line, plain words: why. */
  why: string;
  length: number;
  /** The rooms either side (an outside wall has one). */
  rooms: string[];
  /** Which way the joists run where this wall is. */
  joists: "north–south" | "east–west";
  /** Inside walls across the joists: how far the joists span from the nearest support on one side to the other with this wall gone. */
  without?: number;
  /** The strip of ceiling and roof resting on this wall: half the joist span each side. */
  tributary?: number;
}

/** About how far a 2×6 ceiling joist reaches on its own: past this, it needs a wall or a beam under it. */
export const JOIST_REACH = 4.88;
const SHORT = 0.9, LOW = 1.5;
export const LABEL = "Design-level, unverified: confirm the framing on site.";

export const insideRing = (p: Pt, ring: Pt[]) => { let k = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) k = !k; } return k; };
const len = (w: PlanWall) => Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y);
const mid = (w: PlanWall): Pt => ({ x: (w.from.x + w.to.x) / 2, y: (w.from.y + w.to.y) / 2 });
export const ft = (m: number) => { const t = Math.round(m / 0.3048); return `${t} ft`; };

/** The room at a point; a garage counts as outdoors (it has its own roof framing, and the house wall facing it was built as an outside wall). */
function roomAt(p: Pt, rooms: PlanRoom[]) { return rooms.find(r => insideRing(p, r.outline)); }

/** A hand's width off the middle of a wall, on one side (0) or the other (1). */
function probe(w: PlanWall, k: number): Pt {
  const m = mid(w), L = len(w) || 1, nx = -(w.to.y - w.from.y) / L, ny = (w.to.x - w.from.x) / L, off = (w.thickness / 2 + 0.25) * (k ? -1 : 1);
  return { x: m.x + nx * off, y: m.y + ny * off };
}
/** What lies either side of a wall. */
function sides(w: PlanWall, rooms: PlanRoom[]): [PlanRoom | undefined, PlanRoom | undefined] {
  return [roomAt(probe(w, 0), rooms), roomAt(probe(w, 1), rooms)];
}

/** How far from p along d until the first of these walls (Infinity if none). */
function ray(p: Pt, d: Pt, walls: PlanWall[]): number {
  let best = Infinity;
  for (const w of walls) {
    const ex = w.to.x - w.from.x, ey = w.to.y - w.from.y, den = d.x * ey - d.y * ex;
    if (Math.abs(den) < 1e-9) continue;
    const qx = w.from.x - p.x, qy = w.from.y - p.y, t = (qx * ey - qy * ex) / den, u = (qx * d.y - qy * d.x) / den;
    if (t > 1e-3 && u >= -1e-3 && u <= 1 + 1e-3 && t < best) best = t;
  }
  return best;
}

function runs(w: PlanWall): "ns" | "ew" | "angled" {
  const dx = Math.abs(w.to.x - w.from.x), dy = Math.abs(w.to.y - w.from.y);
  return dx < 0.1 * dy ? "ns" : dy < 0.1 * dx ? "ew" : "angled";
}

export function wallName(rooms: string[]): string {
  const r = [...new Set(rooms.map(n => n.toLowerCase()))].sort();
  return r.length === 2 ? `the wall between the ${r[0]} and the ${r[1]}` : r.length === 1 ? `a wall of the ${r[0]}` : "a wall";
}

/**
 * Call every wall. `extra` are walls the plan doesn't hold any more (one that came out once) to call against the rest.
 */
export function callWalls(walls: PlanWall[], rooms: PlanRoom[], framing: Framing = "joists", extra: PlanWall[] = []): WallCall[] {
  const all = [...walls, ...extra];
  const side = new Map(all.map(w => [w.id, sides(w, rooms)]));
  // Outdoors: the garage, or a spot in no room from which some straight line gets out of the house without meeting a
  // wall (a spot in no room but walled in all round is a chimney or a chase, not outdoors).
  const tall = all.filter(w => w.height >= LOW);
  const escapes = (p: Pt) => [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }].some(d => ray(p, d, tall) === Infinity);
  const out = (w: PlanWall, r: PlanRoom | undefined, k: number) => (r ? /garage/i.test(r.name) : escapes(probe(w, k)));
  const outside = new Set(walls.filter(w => w.height >= LOW && side.get(w.id)!.some((r, k) => out(w, r, k))).map(w => w.id));
  const shell = walls.filter(w => outside.has(w.id));
  return all.map(w => {
    const [a, b] = side.get(w.id)!, names = [a, b].filter((r): r is PlanRoom => !!r && !/garage/i.test(r.name)).map(r => r.name), L = len(w), m = mid(w);
    // The short way across the house here: outside wall to outside wall, both ways through the wall's middle.
    const across = (d: Pt) => ray(m, d, shell) + ray(m, { x: -d.x, y: -d.y }, shell);
    const ns = across({ x: 0, y: 1 }), ew = across({ x: 1, y: 0 });
    const joists = ns <= ew ? "north–south" : "east–west", jd: Pt = joists === "north–south" ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const base = { id: w.id, length: L, rooms: names, joists } as const;
    if (outside.has(w.id)) return { ...base, verdict: "outside", why: "An outside wall: the roof sits on it." };
    if (w.height < LOW) return { ...base, verdict: "unlikely", why: "A low wall: it doesn't reach the ceiling, so it holds nothing up." };
    if (L < SHORT) return { ...base, verdict: "unlikely", why: `A short piece (${ft(L)}): too short to be holding up the ceiling.` };
    const run = runs(w), crosses = (joists === "north–south" && run === "ew") || (joists === "east–west" && run === "ns");
    if (run === "angled") return { ...base, verdict: "maybe", why: "It runs at an angle, so the joists cross it on a slant. Worth a look in the attic." };
    if (!crosses) return { ...base, verdict: "unlikely", why: `The ceiling joists run ${joists}, the same way as this wall, so they don't rest on it.` };
    // Along the joist line through its middle: the nearest other support each side (an outside wall, or another long
    // inside wall across the joists). With this wall gone, the joists must span from one to the other.
    const others = all.filter(o => o.id !== w.id && o.height >= LOW && (outside.has(o.id) || (len(o) >= 1.2 && runs(o) === run)));
    const fwd = ray(m, jd, others), back = ray(m, { x: -jd.x, y: -jd.y }, others), without = fwd + back, tributary = without / 2;
    if (!Number.isFinite(without)) return { ...base, verdict: "maybe", why: "The plan doesn't show what the joists rest on either side. Worth a look in the attic." };
    const more = { without, tributary };
    if (framing === "trusses") return { ...base, ...more, verdict: "unlikely", why: `If the roof is trusses, they span outside wall to outside wall (${ft(ns <= ew ? ns : ew)}) and this wall carries little or nothing.` };
    if (without > JOIST_REACH) return { ...base, ...more, verdict: "likely", why: `The ceiling joists run ${joists}. Without this wall they'd have to span ${ft(without)}, past the ${ft(JOIST_REACH)} a 2×6 joist reaches, so they likely rest on it.` };
    const span = joists === "north–south" ? ns : ew;
    if (span > JOIST_REACH) return { ...base, ...more, verdict: "maybe", why: `The joists cross it, but other walls are close enough to hold them (${ft(without)} without it). It may still carry some ceiling.` };
    return { ...base, ...more, verdict: "unlikely", why: `The joists reach the outside walls on their own here (${ft(span)}), so they likely don't need it.` };
  });
}
