// SPDX-License-Identifier: Apache-2.0
/**
 * Whether a body is a wheel: round about its axle as drawn, so it stands the same however it is turned.
 *
 * A box as high as it is long doesn't show that: a square has one too. So this goes by the solids themselves. A full
 * turn about the axle is round, and so is a circle extruded along it. Anything else, such as blocks on a tread or a mesh
 * from a file, can only be as round as its corners make it. Flat ground comes in between two corners no further than the
 * straight line that joins them, and that may be no more than `ROUND_MM`. A cut that isn't round itself and may reach
 * the tread leaves a flat or a gap, so then nothing is claimed.
 */
import { applyMat4, convexHullCcw, inFrame, type PartModel3, type ResolvedBody } from "@permitzip/bim-kernel";

type Point = ReturnType<typeof applyMat4>;
type Step = ResolvedBody["program"]["steps"][number];
type Span = readonly [from: number, to: number];
/** One drawn corner, or the circle a turned one goes round. */
interface Circle { readonly middle: Point; readonly along: Point; readonly r: number }
/** Along the axle, and out from it. */
type Outline = readonly (readonly [number, number])[];
/** A line along one of the part's axes, as drawn. */
export interface Axle { readonly at: Point; readonly along: 0 | 1 | 2 }
export interface RoundWheel {
  /** On the axle, in the middle of its tread, as drawn. */
  readonly middle: Point;
  readonly radiusMm: number;
  /** How much nearer the axle flat ground may come, between two corners of its tread. Zero for a true circle. */
  readonly dipMm: number;
}

/** Drawn sizes are exact, so this is only for what turning a wheel rounds off. */
export const SAME_MM = 0.01;
/** As far as the part model lets a small circle be drawn from a true one. */
const ROUND_MM = 0.5;
/** What is this far out, over the radius, is its tread. */
const TREAD = 0.99;
const NOT_ROUND = "it isn't drawn round about its axle", OFF_AXLE = "its axle doesn't run through its middle", CUT = "a cut may reach its tread and leave a flat or a gap";

/** Every corner a step draws. */
function corners({ op, transform }: Step): Circle[] {
  const to = (p: Point): Point => (transform ? applyMat4(transform, p) : p), corner = (p: Point): Circle => ({ middle: to(p), along: [0, 0, 1], r: 0 });
  switch (op.kind) {
    case "extrude": return op.loops.flatMap(loop => loop.flatMap(([u, v]) => [op.start, op.end].map(w => corner(inFrame(op.frame, u, v, w)))));
    case "loft": return op.sections.flatMap(({ frame, loop }) => loop.map(([u, v]) => corner(inFrame(frame, u, v, 0))));
    case "mesh": return Array.from({ length: op.positions.length / 3 }, (_, i) => corner([op.positions[3 * i] ?? NaN, op.positions[3 * i + 1] ?? NaN, op.positions[3 * i + 2] ?? NaN]));
    case "revolve": {
      const [au, av] = op.axisPoint, [du, dv] = op.axisDirection, l = Math.hypot(du, dv);
      const on = (t: number) => to(inFrame(op.frame, au + (du / l) * t, av + (dv / l) * t, 0)), from = on(0), next = on(1);
      const along: Point = [next[0] - from[0], next[1] - from[1], next[2] - from[2]];
      return op.loops.flatMap(loop => loop.map(([u, v]) => ({ middle: on(((u - au) * du + (v - av) * dv) / l), along, r: Math.abs((u - au) * dv - (v - av) * du) / l })));
    }
  }
}

/** Every corner of a body's solids as drawn, cuts left out. For a skin, the corners of the box round it. */
function drawnCorners(model: PartModel3, body: ResolvedBody): Circle[] {
  const skins = new Set(model.features.flatMap(f => (f.kind === "skin" ? [f.id] : [])));
  const boxes = body.drawnBounds.filter(b => skins.has(b.id)).flatMap(({ min, max }) => [min[0], max[0]].flatMap(x => [min[1], max[1]].flatMap(y => [min[2], max[2]].map((z): Circle => ({ middle: [x, y, z], along: [0, 0, 1], r: 0 })))));
  return [...boxes, ...body.program.steps.flatMap(s => (s.operation === "join" ? corners(s) : []))];
}

/** No part of a body is lower than this where it is now. A part turn counts as a whole one. Endless when nothing is drawn. */
export function lowest(model: PartModel3, body: ResolvedBody): number {
  const m = body.transform;
  return drawnCorners(model, body).reduce((low, { middle, along, r }) => {
    const rise = m[2] * along[0] + m[6] * along[1] + m[10] * along[2];
    return Math.min(low, applyMat4(m, middle)[2] - r * Math.sqrt(Math.max(0, 1 - rise * rise)));
  }, Infinity);
}

/** Whether the outline a step extrudes is drawn with circles and arcs only. */
function curved(model: PartModel3, stepId: string): boolean {
  // A sweep's pieces are "id.1", and a repeat's copies "id~repeat1".
  const id = stepId.split(/[.~]/)[0], feature = model.features.find(f => f.id === id);
  const profile = feature && "profile" in feature ? model.profiles.find(p => p.id === feature.profile) : undefined, entities = model.sketches.find(s => s.id === profile?.sketch)?.entities;
  return !!profile && profile.outer.edges.every(edge => { const kind = entities?.find(e => e.id === edge)?.kind; return kind === "circle" || kind === "arc"; });
}

/** Where outlines are solid at one distance from the axle. */
function slice(outlines: readonly Outline[], r: number): Span[] {
  const at = outlines.flatMap(line => line.flatMap(([x, y], i) => {
    const [u, v] = line[(i + 1) % line.length] ?? [x, y];
    return y > r !== v > r ? [x + ((u - x) * (r - y)) / (v - y)] : [];
  })).sort((a, b) => a - b);
  return at.flatMap((x, i): Span[] => (i % 2 ? [] : [[x, at[i + 1] ?? x]]));
}
function combined(a: readonly Span[], b: readonly Span[], how: Step["operation"]): Span[] {
  const ends = [...a, ...b].flat().sort((p, q) => p - q), has = (all: readonly Span[], x: number) => all.some(([from, to]) => from <= x && x <= to);
  return ends.flatMap((from, i): Span[] => {
    const to = ends[i + 1] ?? from, x = (from + to) / 2, inA = has(a, x), inB = has(b, x);
    return to > from && (how === "join" ? inA || inB : how === "cut" ? inA && !inB : inA && inB) ? [[from, to]] : [];
  });
}

/** A body as a wheel on that axle, or why it can't be shown to be one. */
export function roundWheel(model: PartModel3, body: ResolvedBody, { at, along }: Axle): RoundWheel | string {
  const [p, q] = ([[1, 2], [0, 2], [0, 1]] as const)[along];
  const off = (c: Point) => Math.hypot(c[p] - at[p], c[q] - at[q]), reach = (c: Circle) => off(c.middle) + c.r;
  const furthest = (all: readonly Circle[]) => all.reduce((far, c) => Math.max(far, reach(c)), 0), level = ({ along: a }: Circle) => Math.hypot(a[p], a[q]) < 1e-9;
  const wide = (all: readonly Circle[]): Span => all.reduce<Span>(([from, to], { middle: m, along: a, r }) => {
    const half = r * Math.sqrt(Math.max(0, 1 - a[along] * a[along]));
    return [Math.min(from, m[along] - half), Math.max(to, m[along] + half)];
  }, [Infinity, -Infinity]);
  /** A step that is round about the axle, as outlines to turn about it. Null when that isn't shown. */
  const outlinesOf = ({ id, op }: Step, all: readonly Circle[]): readonly Outline[] | null => {
    if (op.kind === "revolve") {
      if (op.endDeg - op.startDeg < 360 - 1e-9 || !all.every(c => level(c) && off(c.middle) <= SAME_MM)) return null;
      const line = all.map(c => [c.middle[along], c.r] as const), starts = op.loops.map((_, i) => op.loops.slice(0, i).reduce((n, loop) => n + loop.length, 0));
      return op.loops.map((loop, i) => line.slice(starts[i], (starts[i] ?? 0) + loop.length));
    }
    if (op.kind !== "extrude" || !curved(model, id)) return null;
    // Two corners for each point of an outline, one at each end. Holes need not be round: only what is past them counts.
    const n = 2 * (op.loops[0]?.length ?? 0), outer = all.slice(0, n), r = furthest(outer), hole = furthest(all.slice(n)), a = outer[0]?.middle, b = outer[1]?.middle;
    if (!a || !b || Math.hypot(a[p] - b[p], a[q] - b[q]) > 1e-6 || outer.some(c => r - reach(c) > SAME_MM) || hole >= r) return null;
    return [[[a[along], hole], [a[along], r], [b[along], r], [b[along], hole]]];
  };
  const steps = body.program.steps.map(step => { const all = corners(step); return { step, all, far: furthest(all), round: outlinesOf(step, all) }; });
  const joined = steps.filter(s => s.step.operation === "join"), drawn = drawnCorners(model, body);
  if (!drawn.length) return "nothing is drawn for it";
  const radiusMm = furthest(drawn), circle = Math.max(0, ...joined.map(s => (s.round ? s.far : 0))), limit = TREAD * radiusMm;
  if (!Number.isFinite(radiusMm) || !(radiusMm > SAME_MM)) return "its size can't be read";
  /** What makes it up that far out, when that isn't a true circle. */
  const blocks = radiusMm > circle + SAME_MM ? joined.filter(s => !s.round && s.far >= limit) : [];
  const roundAt = (r: number) => steps.reduce<Span[]>((spans, s) => (s.round ? combined(spans, slice(s.round, r), s.step.operation) : spans), []);

  const spoiled = steps.some((s, i) => {
    if (s.step.operation === "join" || s.round && !blocks.length) return false;
    const [from, to] = wide(s.all);
    return s.step.operation === "intersect" || s.far >= limit && steps.slice(0, i).some(b => b.step.operation === "join" && b.far >= limit && (b.round ? slice(b.round, limit) : [wide(b.all)]).some(([x, y]) => x < to && from < y));
  });
  let dipMm = 0;
  if (radiusMm > circle + SAME_MM) {
    const hull = convexHullCcw(blocks.flatMap(b => b.all.flatMap(({ middle: m, r }) => (r ? [] : [{ x: m[p] - at[p], y: m[q] - at[q] }]))));
    const sides = hull.length < 3 ? [0] : hull.map((a, i) => { const b = hull[(i + 1) % hull.length] ?? a; return (a.x * b.y - a.y * b.x) / Math.hypot(b.x - a.x, b.y - a.y); });
    dipMm = radiusMm - Math.max(circle > limit && roundAt(circle - SAME_MM).length ? circle : 0, Math.min(...sides));
    if (!(dipMm <= Math.min(ROUND_MM, radiusMm - limit))) {
      const big = circle > 0 ? undefined : joined.find(s => s.far >= radiusMm - SAME_MM);
      return big && circleElsewhere(big.step, big.all) ? OFF_AXLE : NOT_ROUND;
    }
  } else if (!roundAt(circle - SAME_MM).length) return CUT;
  if (spoiled) return CUT;
  /** A circle about some other line than the axle. */
  function circleElsewhere({ id, op }: Step, all: readonly Circle[]): boolean {
    if (op.kind === "revolve") return all.every(level) && op.endDeg - op.startDeg >= 360 - 1e-9;
    const mean = (k: 0 | 1 | 2) => all.reduce((sum, c) => sum + c.middle[k], 0) / all.length, [u, v] = [mean(p), mean(q)], out = all.map(c => Math.hypot(c.middle[p] - u, c.middle[q] - v));
    return op.kind === "extrude" && curved(model, id) && Math.max(...out) - Math.min(...out) <= SAME_MM;
  }

  /** From its first tread to its last at one distance from the axle, and the widest gap between them. */
  const tread = (r: number) => {
    const spans = [...roundAt(r), ...blocks.flatMap(b => { const out = b.all.filter(c => !c.r && reach(c) >= r); return out.length ? [wide(out)] : []; })].sort((a, b) => a[0] - b[0]);
    return spans.reduce((all, [from, to]) => ({ from: Math.min(all.from, from), to: Math.max(all.to, to), gap: Math.max(all.gap, from - all.to) }), { from: Infinity, to: spans[0]?.[0] ?? NaN, gap: 0 });
  };
  const on = tread(radiusMm - dipMm - SAME_MM), pressed = tread(limit), x = (on.from + on.to) / 2;
  if (on.gap > 0 && on.to - on.from > 2 * radiusMm) return "it touches the ground in two places too far apart to be one wheel";
  // Pressed in a little, a tire or a roller still stands on the same middle. One that slopes doesn't.
  if (!(Math.abs(x - (pressed.from + pressed.to) / 2) <= radiusMm - limit)) return "its tread slopes to one side, so where it stands isn't clear";
  const middle: [number, number, number] = [at[0], at[1], at[2]];
  middle[along] = x;
  return { middle, radiusMm, dipMm };
}
