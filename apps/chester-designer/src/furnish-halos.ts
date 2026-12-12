import type { Point } from "./house";
import { offset, overlaps, rectangle, type Pose } from "./furnish-geometry";
import { leafPartType, mm } from "./bookcases";
import { bookcasePreview, type CardInputs, type Receptacle } from "./bookcases-card-model";
import { readSlide } from "./bookcase-playback";

export type Verdict = "pass" | "fail" | "not proven";
export interface Obstacle { name: string; ring: Point[]; rug?: boolean }
export interface Zone { name: string; ring: Point[]; uncertain?: boolean; leaf?: "tv" | "book" }
export interface Halo { name: string; verdict: Verdict; reason: string; rings: Point[][] }
export type Access = "chair" | "walk" | "rug" | "wall";
export interface Context {
  obstacles: Obstacle[];
  swings: Zone[];
  kitchen: Zone[];
  travel: Zone[];
  missing: string[];
}
export const guidance = "Assumed thresholds · typical guidance, not code";
export const limits = { walkway: .9, pullback: .75, work: 1.07 };

// An outward approximation of the pack's swing arc, padded for the leaf's far corner.
export function sweptArc(centre: Point, radius: number, startDeg: number, sweepDeg: number) {
  const n = Math.max(1, Math.ceil(Math.abs(sweepDeg) / 5));
  const r = Math.hypot(radius, .045) / Math.cos(Math.abs(sweepDeg) * Math.PI / (360 * n));
  return [centre, ...Array.from({ length: n + 1 }, (_, i) => offset(centre, r, 0, startDeg + sweepDeg * i / n))];
}

// Geometry only, never a claim that the saved mechanical study applies to this house.
// Carry the entire box envelope through its signed stroke, including the TV, plate and bumpers.
export function travelZones(anchorMm: Point | undefined, input: CardInputs, report: unknown, receptacle: Receptacle): Zone[] {
  const preview = bookcasePreview(input);
  if (!preview || !anchorMm) return [];
  const l = preview.layout;
  return (["tv", "book"] as const).flatMap(leaf => {
    const slide = readSlide(report, input, leaf, receptacle);
    if (!slide) return [];
    const tv = leaf === "tv";
    const spec = tv ? l.tvLeaf : l.bookLeaf;
    const bodies = leafPartType({ ...spec, bumper: tv ? 1 : -1 }).geometry;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of bodies) {
      if (b.kind !== "box") return [];
      const [x, y] = b.center, [d, w] = b.size;
      x0 = Math.min(x0, x - d / 2); x1 = Math.max(x1, x + d / 2);
      y0 = Math.min(y0, y - w / 2); y1 = Math.max(y1, y + w / 2);
    }
    const stroke = slide.direction * slide.travelMm;
    const x = anchorMm.x + mm(1.5 + l.tvLeaf.depth / 2);
    const y = anchorMm.y + mm(tv ? l.tvParked : l.bookParked);
    return [{
      name: tv ? "TV leaf travel" : "Book leaf travel",
      leaf, uncertain: slide.state !== "clear",
      ring: rectangle({
        at: { x: (x + (x0 + x1) / 2) / 1000, y: (y + (y0 + y1 + stroke) / 2) / 1000 },
        turn: 0, depth: (x1 - x0) / 1000, width: (y1 - y0 + Math.abs(stroke)) / 1000,
      }),
    }];
  });
}

export function summarize(halos: Halo[]): Verdict {
  return halos.some(h => h.verdict === "fail") ? "fail" :
    halos.length && halos.every(h => h.verdict === "pass") ? "pass" : "not proven";
}

// Evaluate the proposed footprint against a frozen context. No scene or model traversal on pointermove.
export function halos(p: Pose, access: Access, context: Context): Halo[] {
  const result: Halo[] = [], body = rectangle(p);
  const missing = (name: string, reason: string) => result.push({ name, reason, verdict: "not proven", rings: [] });
  const test = (name: string, ring: Point[], zones: Zone[], why: string, unknown: boolean) => {
    const usable = zones.filter(z => z.ring.length >= 3 && Math.abs(z.ring.reduce((sum, point, i, points) => {
      const next = points[(i + 1) % points.length];
      return sum + point.x * next.y - point.y * next.x;
    }, 0)) > 1e-10);
    unknown ||= usable.length !== zones.length || usable.some(z => z.uncertain);
    const hits = usable.filter(z => overlaps(ring, z.ring));
    result.push({
      name,
      verdict: hits.length ? "fail" : unknown ? "not proven" : "pass",
      reason: hits.length ? "Overlaps " + hits[0].name : unknown ? why : "No plan overlap",
      rings: hits.map(hit => hit.ring),
    });
  };
  if (![p.at.x, p.at.y, p.turn, p.width, p.depth].every(Number.isFinite) || p.width <= 0 || p.depth <= 0) {
    missing("Footprint", "The piece has no usable outline.");
    return result;
  }
  const solid = context.obstacles.filter(z => !z.rug);
  const incomplete = !solid.length || context.missing.includes("obstacles");
  if (access !== "rug") {
    test("Footprint", body, solid, "No reliable obstacles", incomplete);
    if (access !== "wall") {
      const chair = access === "chair", span = chair ? limits.pullback : limits.walkway;
      const at = offset(p.at, (chair ? -1 : 1) * (p.depth + span) / 2, 0, p.turn);
      const ring = rectangle({ ...p, at, depth: span });
      test((chair ? "Chair pull-back" : "Front walkway") + " · assumed " + Math.round(span * 1000) + " mm", ring, solid,
        "No reliable obstacles", incomplete);
      result[result.length - 1].rings = [ring];
    }
    test("Kitchen · assumed " + Math.round(limits.work * 1000) + " mm", body, context.kitchen,
      "No verified kitchen run", !context.kitchen.length || context.missing.includes("kitchen"));
  }
  test("Door swing", body, context.swings, "No usable swing or incomplete door data",
    !context.swings.length || context.missing.includes("swings"));
  test("Bookcase travel", body, context.travel, "Load matching travel in Bookcases. Both saved strokes are needed.",
    context.travel.length !== 2 || !context.travel.some(z => z.leaf === "tv") || !context.travel.some(z => z.leaf === "book"));
  return result;
}
