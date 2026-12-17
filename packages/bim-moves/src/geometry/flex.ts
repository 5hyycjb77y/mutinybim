// SPDX-License-Identifier: Apache-2.0
/**
 * FLEX parts as outer envelopes (Moves workshop: flex-bounding-envelopes.md).
 *
 * A fabric curtain, a coiled shade or a belt span has no shape we can certify, so we never
 * solve one. Each flexible part is replaced, per certified chain segment, by a convex region
 * built from declared limits that holds every shape the part can take while they hold:
 *
 *  - BAND (a span between two anchors): every point lies within `dev` of the chord, and the
 *    chord lies in the hull of the anchor boxes, so hull(A ∪ B) grown by dev + thick/2 holds it.
 *  - COIL (a roll on a drum): cross-section area is conserved, so the roll fits in a disc of
 *    R = √(coreR² + L·t(1+g)/π) + t(1+g) about the axis (one layer added for the leading
 *    edge). L is the wound length: `woundMax`, or less where a joint says how much is out.
 *  - STACK (pleats, slats or folds gathered on a rail or a bar): the bundle is a box from the
 *    rail point along `dir`, `depth` either side of that line. Pleats fold one at a time (a
 *    listed assumption), so with r of fabric gathered k = min(n, ⌊r/s⌋) pleats are folded,
 *    each at most p(1+g) deep in the stack, and while k < n one more pleat is folding, at most
 *    max(s, p(1+g)) long: h(r) = k·p(1+g) + (k < n ? max(s, p(1+g)) : 0). h drops when the last
 *    pleat lies flat, so an interval of r takes its worst value, not its end. r comes from a
 *    joint (`stacked`) or, without one, is any value in [0, n·s].
 *  - BLOB (an inflated bag or seal): either a declared box (`halfW`, `halfH`, in the carrier's
 *    frame, holding the bag at every pressure up to relief), or a membrane bound: a loop of
 *    perimeter P through the carrier point, stretched at most ε, lies within P(1+ε)/2 of that
 *    point along the loop, so within a disc of P(1+ε)/2 + t/2. The second needs no pressure.
 *    With both declared, each is an alternative region: separation from either one clears.
 *
 * Discs are written as circumscribed octagons. Every step is in outward-rounded intervals.
 * An envelope can clear (it is graded "outer") but never witnesses a contact.
 *
 * 3D: the section is extruded over the part's extent across the plane, `w`, grown by the edge
 * allowance `edge` at both ends (flexWidth). Sectioned across its width, that is how far the
 * fabric's edge can run past w into (or out of) its side guides; drawn in its own plane (w is
 * then its thickness), it is how far it can bulge out of that plane between the guides. A part
 * that says it runs in guides (`guided`) must declare `edge`; one that declares no edge rests
 * on staying inside w, and that is listed.
 *
 * Defeaters (flex-bounding-envelopes.md §5): ways the declared limits stop holding that the
 * kernel can't see (a curtain knocked out of its guides, a coil telescoping). Each template's
 * defeaters, and the ones every template shares, are listed with every answer as assumptions
 * (flex:<id>:defeater-off:<defeater>). A part that marks one active (`activeDefeaters`) proves
 * nothing: Not proven, flex-defeater-active:<defeater>. An id not in its list is refused
 * (flex-defeater-unknown:<defeater>), so a typo can never pass for "nothing active".
 */
import { add, mul, pt, recip, sqrtI, sub, cosI, sinI, type I } from "./interval";

type P2 = readonly [number, number];
/** A declared limit: a finite non-negative value, its unit and where it comes from. */
export interface FlexLimit { readonly value: number; readonly unit: "mm" | "ratio" | "count"; readonly source: string }
interface FlexBase {
  readonly id: string;
  /** The part's extent across the chain's plane (plane w, mm). */
  readonly w: readonly [number, number];
  /** Obstacles the part is carried by and may touch (its drum, its head box). Listed on the answer. */
  readonly carriedBy?: readonly string[];
  /** The part's ends across the plane run in guides (zip guides, shutter channels): `limits.edge` is then required. */
  readonly guided?: boolean;
  /** Defeaters the model marks active (ids from flexDefeaters). Any one ⇒ Not proven. A spec input
   *  for now; it should become a part-model field the inspection or the door controller sets
   *  (e.g. part.values["flex.activeDefeaters"], written when a breakaway switch trips). */
  readonly activeDefeaters?: readonly string[];
}
/** Limits every template may declare: `edge` (mm), the allowance past w at each end (see flexWidth). */
interface EdgeLimit { readonly edge?: FlexLimit }
export interface FlexBand extends FlexBase {
  readonly template: "BAND";
  readonly a: { readonly link: string; readonly at: P2 };
  readonly b: { readonly link: string; readonly at: P2 };
  readonly limits: EdgeLimit & { readonly dev?: FlexLimit; readonly thick?: FlexLimit };
}
export interface FlexCoil extends FlexBase {
  readonly template: "COIL";
  readonly axis: { readonly link: string; readonly at: P2 };
  readonly limits: EdgeLimit & { readonly coreR?: FlexLimit; readonly thick?: FlexLimit; readonly loose?: FlexLimit; readonly woundMax?: FlexLimit };
  /** Wound length = base + ratio · value(joint), capped by woundMax: what a slide pays out. */
  readonly wound?: { readonly joint: string; readonly base: number; readonly ratio: number };
}
export interface FlexStack extends FlexBase {
  readonly template: "STACK";
  /** Where the bundle starts (a rail's face, a bar's top) and the way it grows, in that link's frame. */
  readonly rail: { readonly link: string; readonly at: P2; readonly dir: P2 };
  /** count n pleats; pitch p = stacked depth of one folded pleat (its layers of material);
   *  loose g; fold s = fabric length per pleat; depth = how far any pleat, folded or folding,
   *  reaches either side of the rail line (material included). count and fold are the shade's
   *  own dimensions, not upper limits: a longer fold means fewer pleats gathered for the same r. */
  readonly limits: EdgeLimit & { readonly count?: FlexLimit; readonly pitch?: FlexLimit; readonly loose?: FlexLimit; readonly fold?: FlexLimit; readonly depth?: FlexLimit };
  /** Gathered length r = base + ratio · value(joint), clamped to [0, n·s]: what a lift has taken up. */
  readonly stacked?: { readonly joint: string; readonly base: number; readonly ratio: number };
}
export interface FlexBlob extends FlexBase {
  readonly template: "BLOB";
  /** The box's centre (box limits), or a point the membrane loop passes through (membrane limits), in the carrier link's frame. */
  readonly carrier: { readonly link: string; readonly at: P2 };
  readonly limits: EdgeLimit & { readonly halfW?: FlexLimit; readonly halfH?: FlexLimit; readonly perimeter?: FlexLimit; readonly stretch?: FlexLimit; readonly thick?: FlexLimit };
}
export type FlexPart = FlexBand | FlexCoil | FlexStack | FlexBlob;

export const FLEX_REQUIRED: Record<FlexPart["template"], readonly string[]> = {
  BAND: ["dev", "thick"],
  COIL: ["coreR", "thick", "loose", "woundMax"],
  STACK: ["count", "pitch", "loose", "fold", "depth"],
  BLOB: [], // one of BLOB_BOX or BLOB_MEMBRANE, complete
};
const BLOB_BOX = ["halfW", "halfH"] as const, BLOB_MEMBRANE = ["perimeter", "stretch", "thick"] as const;

/** The limit keys this part's envelope uses. A BLOB uses each set it declares any key of (the box
 *  when it declares none). `edge` is used when the part is guided or declares one. */
export function flexRequired(part: FlexPart): readonly string[] {
  const has = (k: string) => (part.limits as Record<string, unknown>)[k] !== undefined;
  const edge = part.guided || has("edge") ? ["edge"] : [];
  if (part.template !== "BLOB") return [...FLEX_REQUIRED[part.template], ...edge];
  const box = BLOB_BOX.some(has), membrane = BLOB_MEMBRANE.some(has);
  return [...(box || !membrane ? BLOB_BOX : []), ...(membrane ? BLOB_MEMBRANE : []), ...edge];
}

/** A defeater: a declared limit that may stop holding in a way the kernel can't detect. */
export interface FlexDefeater { readonly id: string; readonly statement: string }
const def = (id: string, statement: string): FlexDefeater => ({ id, statement });
/** §5 of flex-bounding-envelopes.md, per template, then the ones every template shares. */
export const FLEX_DEFEATERS: Record<FlexPart["template"] | "ALL", readonly FlexDefeater[]> = {
  COIL: [
    def("coil-telescoping", "the roll does not telescope or cone along its drum"),
    def("fabric-creased", "the fabric is not creased or doubled on the roll"),
    def("debris-wound-in", "no debris is wound into the roll"),
    def("bar-inside-coil", "the bottom bar is not stored inside the coil when the declaration says outside"),
  ],
  BAND: [
    def("over-design-pressure", "wind or smoke pressure stays at or below the design pressure behind dev"),
    def("off-guide", "the fabric stays in its side guides (no zipper disengaged, no breakaway knocked out)"),
    def("tension-lost", "the span keeps its tension (no take-up failure, broken spring or jammed counterweight)"),
    def("ice-snow-load", "no ice or snow load sits on it"),
    def("fire-shrink-bulge", "it does not shrink or bulge from fire heat beyond its limits"),
    def("end-overrun", "its end does not overrun the anchors (no bunched lead edge)"),
  ],
  STACK: [
    def("uneven-bunching", "the pleats bunch evenly"),
    def("ladder-out-of-order", "no ladder tape or lift cord is out of order"),
    def("fold-not-nesting", "every fold nests"),
  ],
  BLOB: [
    def("relief-failed", "the relief valve works and the blower cannot over-pressure it"),
    def("creep-set", "the elastomer has not crept or taken a set that grows its free size"),
    def("temperature", "it stays within the temperature its limits were declared at"),
    def("burst", "it has not burst past its envelope"),
    def("outside-housing", "it stays inside its housing during service"),
  ],
  ALL: [
    def("limit-not-tested", "every declared limit comes from a test or a standard"),
    def("seismic-not-covered", "no seismic case beyond the declared limits applies"),
    def("wear-past-inspection", "it is not worn past its inspection interval"),
  ],
};
/** The defeaters listed for a part: its template's, then the shared ones. */
export function flexDefeaters(part: FlexPart): readonly FlexDefeater[] {
  return [...(FLEX_DEFEATERS[part.template] ?? []), ...FLEX_DEFEATERS.ALL];
}
/** Unknown defeater ids (refused), then active ones, as reasons; empty when none is marked. */
export function flexDefeaterProblems(part: FlexPart): string[] {
  const marked = part.activeDefeaters ?? [];
  if (!Array.isArray(marked)) return ["flex-defeater-unknown:activeDefeaters"];
  const known = new Set(flexDefeaters(part).map((x) => x.id));
  const ids = marked.map((x) => String(x));
  return [...ids.filter((x) => !known.has(x)).map((x) => `flex-defeater-unknown:${x}`),
    ...[...new Set(ids.filter((x) => known.has(x)))].map((x) => `flex-defeater-active:${x}`)];
}
/** Every defeater not marked active, as an assumption the answer rests on. */
export function flexDefeaterAssumptions(part: FlexPart): { id: string; statement: string; source: string }[] {
  const active = new Set((Array.isArray(part.activeDefeaters) ? part.activeDefeaters : []).map(String));
  return flexDefeaters(part).filter((x) => !active.has(x.id)).map((x) => ({
    id: `flex:${part.id}:defeater-off:${x.id}`, statement: `${part.id} (${part.template}): ${x.statement}.`, source: "FLEX defeaters (flex.ts); not detectable by the kernel" }));
}

/** The envelope's extent across the plane: w grown by `edge` at both ends, rounded outward. */
export function flexWidth(part: FlexPart): I {
  if (!flexRequired(part).includes("edge")) return [part.w[0], part.w[1]];
  const e = pt((part.limits as EdgeLimit).edge!.value);
  return [sub(pt(part.w[0]), e)[0], add(pt(part.w[1]), e)[1]];
}
/** The links the envelope hangs on. */
export function flexLinks(part: FlexPart): string[] {
  switch (part.template) {
    case "BAND": return [part.a.link, part.b.link];
    case "COIL": return [part.axis.link];
    case "STACK": return [part.rail.link];
    case "BLOB": return [part.carrier.link];
  }
}

/** The first missing or invalid limit, as a reason; null when every required limit is good. */
export function flexLimitProblem(part: FlexPart): string | null {
  const limits = part.limits as Record<string, FlexLimit | undefined>;
  const keys = flexRequired(part);
  for (const key of keys) {
    const l = limits[key];
    if (!l || typeof l.source !== "string" || !l.source.trim()) return `flex-limit-undeclared:${key}`;
    if (!Number.isFinite(l.value) || l.value < 0) return `flex-limit-invalid:${key}`;
  }
  if (keys.includes("thick") && !(limits.thick!.value > 0)) return "flex-limit-invalid:thick";
  if (part.template === "STACK") {
    const { count, pitch, fold } = part.limits;
    if (!Number.isInteger(count!.value) || count!.value < 1) return "flex-limit-invalid:count";
    if (!(pitch!.value > 0)) return "flex-limit-invalid:pitch";
    if (!(fold!.value > 0)) return "flex-limit-invalid:fold";
    const d = part.rail.dir;
    if (d.length !== 2 || !d.every(Number.isFinite) || Math.hypot(d[0], d[1]) === 0) return "flex-limit-invalid:dir";
    if (part.stacked && ![part.stacked.base, part.stacked.ratio].every(Number.isFinite)) return "flex-limit-invalid:stacked";
  }
  if (part.w.length !== 2 || !part.w.every(Number.isFinite) || !(part.w[1] > part.w[0])) return "flex-limit-invalid:w";
  return null;
}

/** A pose enclosure in radians, as the chain segments give (after conversion). */
export interface PoseBox { readonly x: I; readonly y: I; readonly phi: I }
const pointBox = (pose: PoseBox | null, at: P2): [I, I] => {
  if (!pose) return [pt(at[0]), pt(at[1])]; // the ground link: a fixed point
  const c = cosI(pose.phi), s = sinI(pose.phi);
  return [add(pose.x, sub(mul(c, pt(at[0])), mul(s, pt(at[1])))), add(pose.y, add(mul(s, pt(at[0])), mul(c, pt(at[1]))))];
};
const ONE_OVER_PI: I = [0.31830988618379064, 0.3183098861837907];
const OCT = 1 / Math.cos(Math.PI / 8) * (1 + 1e-12);

/** Octagons of radius r (upper bound) about each corner of a point box. */
function grown([x, y]: [I, I], r: number): [number, number][] {
  const out: [number, number][] = [], R = r * OCT + 1e-9 * Math.max(1, r);
  for (const cx of x) for (const cy of y) for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * Math.PI / 4;
    out.push([cx + R * Math.cos(a) + Math.sign(Math.cos(a)) * 1e-9 * Math.max(1, Math.abs(cx)), cy + R * Math.sin(a) + Math.sign(Math.sin(a)) * 1e-9 * Math.max(1, Math.abs(cy))]);
  }
  return out;
}
/** Convex hull, counter-clockwise (monotone chain). */
export function hull2(points: readonly [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: readonly number[], a: readonly number[], b: readonly number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const half = (pts: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of pts) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); }
    h.pop(); return h;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** The coil's outer radius for a wound-length interval. */
export function coilRadius(part: FlexCoil, wound: I): number {
  const { coreR, thick, loose } = part.limits;
  const layer = mul(pt(thick!.value), add(pt(1), pt(loose!.value)));
  const L: I = [0, Math.min(Math.max(0, wound[1]), part.limits.woundMax!.value)];
  return add(sqrtI(add(mul(pt(coreR!.value), pt(coreR!.value)), mul(mul(L, layer), ONE_OVER_PI))), layer)[1];
}

/** The stack's height along `dir` (upper bound) over a gathered-length interval. h is not
 *  monotone (the last pleat folding flat shortens the stack), so the fully gathered height is
 *  used only when every r in the interval is certainly the whole length. */
export function stackHeight(part: FlexStack, gathered: I): number {
  const { count, pitch, loose, fold } = part.limits;
  const n = count!.value, s = fold!.value;
  const per = mul(pt(pitch!.value), add(pt(1), pt(loose!.value)))[1];
  if (Math.max(0, gathered[0]) >= mul(pt(n), pt(s))[1]) return mul(pt(n), pt(per))[1];
  // At most n − 1 pleats folded, ⌊r/s⌋ from the upper bound of r/s (an exact multiple is never
  // undercounted), plus the one still folding, no longer than a fold or a stacked pleat.
  const k = Math.min(n - 1, Math.floor(mul(pt(Math.max(0, gathered[1])), recip(pt(s)))[1]));
  return add(mul(pt(k), pt(per)), pt(Math.max(s, per)))[1];
}
/** The gathered length a STACK's joint gives over a segment, or every value when it has none. */
const gatheredOf = (part: FlexStack, joints: Readonly<Record<string, I>>): I => {
  const v = part.stacked ? joints[part.stacked.joint] : undefined;
  return part.stacked && v ? add(pt(part.stacked.base), mul(pt(part.stacked.ratio), v)) : [0, Infinity];
};
/** Corners (a, b) in a link's frame, each as a world point box over the pose box, then nudged out and hulled. */
function hullOfLocal(pose: PoseBox | null, corners: readonly P2[]): [number, number][] {
  const pts: [number, number][] = [];
  for (const c of corners) {
    const [x, y] = pointBox(pose, c);
    for (const cx of [x[0] - 1e-9 * Math.max(1, Math.abs(x[0])), x[1] + 1e-9 * Math.max(1, Math.abs(x[1]))])
      for (const cy of [y[0] - 1e-9 * Math.max(1, Math.abs(y[0])), y[1] + 1e-9 * Math.max(1, Math.abs(y[1]))]) pts.push([cx, cy]);
  }
  return hull2(pts);
}
/** The membrane disc radius of a BLOB (upper bound). */
export function blobMembraneRadius(part: FlexBlob): number {
  const { perimeter, stretch, thick } = part.limits;
  return add(mul(mul(pt(perimeter!.value), add(pt(1), pt(stretch!.value))), pt(0.5)), mul(pt(thick!.value), pt(0.5)))[1];
}
const area = (ring: readonly [number, number][]) => ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Every outline that holds the part over one segment: one per template, two for a BLOB that
 *  declares both a box and a membrane. The part lies in all of them, so clearing any one clears it. */
export function flexOutlines(part: FlexPart, poseOf: (link: string) => PoseBox | null, joints: Readonly<Record<string, I>>): [number, number][][] {
  if (part.template !== "BLOB") return [flexOutline(part, poseOf, joints)];
  const keys = flexRequired(part), pose = poseOf(part.carrier.link), [ax, ay] = part.carrier.at;
  const rings: [number, number][][] = [];
  if (keys.includes("halfW")) {
    const hw = part.limits.halfW!.value * (1 + 1e-12) + 1e-9, hh = part.limits.halfH!.value * (1 + 1e-12) + 1e-9;
    rings.push(hullOfLocal(pose, [[ax - hw, ay - hh], [ax + hw, ay - hh], [ax + hw, ay + hh], [ax - hw, ay + hh]]));
  }
  if (keys.includes("perimeter")) rings.push(hull2(grown(pointBox(pose, part.carrier.at), blobMembraneRadius(part))));
  return rings;
}

/** The envelope's outline in plane (u, v) over one segment (for a BLOB with two, the smaller). `joints` gives joint value enclosures. */
export function flexOutline(part: FlexPart, poseOf: (link: string) => PoseBox | null, joints: Readonly<Record<string, I>>): [number, number][] {
  if (part.template === "STACK") {
    const h = stackHeight(part, gatheredOf(part, joints)), d = part.limits.depth!.value;
    // A box in the rail link's frame: unit u along dir, v across; the corners are rounded outward.
    const [dx, dy] = part.rail.dir, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const grow = (x: number) => x * (1 + 1e-12) + 1e-9;
    const H = grow(h), D = grow(d), back = grow(0), [ax, ay] = part.rail.at;
    const corners: P2[] = [];
    for (const a of [-back, H]) for (const b of [-D, D]) corners.push([ax + a * ux - b * uy, ay + a * uy + b * ux]);
    // Float error in the corners (ux, uy are near-unit) is far below the growth above.
    return hullOfLocal(poseOf(part.rail.link), corners);
  }
  if (part.template === "BLOB") return flexOutlines(part, poseOf, joints).reduce((best, r) => (area(r) < area(best) ? r : best));
  if (part.template === "BAND") {
    const r = part.limits.dev!.value + part.limits.thick!.value / 2;
    return hull2([...grown(pointBox(poseOf(part.a.link), part.a.at), r), ...grown(pointBox(poseOf(part.b.link), part.b.at), r)]);
  }
  const wv = part.wound ? joints[part.wound.joint] : undefined;
  const wound: I = part.wound && wv ? add(pt(part.wound.base), mul(pt(part.wound.ratio), wv)) : [0, part.limits.woundMax!.value];
  return hull2(grown(pointBox(poseOf(part.axis.link), part.axis.at), coilRadius(part, wound)));
}

/** Declared limits as plain statements, for the answer's assumes list (D1). */
export function flexAssumptions(part: FlexPart): { id: string; statement: string; source: string }[] {
  const limits = part.limits as Record<string, FlexLimit | undefined>;
  const rows = flexRequired(part).map((key) => {
    const l = limits[key]!;
    const rel = part.template === "STACK" && (key === "count" || key === "fold") ? "=" : "≤";
    return { id: `flex:${part.id}:${key}`, statement: `${part.id} (${part.template}) ${key} ${rel} ${l.value}${l.unit === "mm" ? " mm" : ""}.`, source: l.source };
  });
  if (part.template === "STACK") rows.push({ id: `flex:${part.id}:folds-in-order`, statement: `${part.id} gathers one pleat at a time from its rail; a pleat still folding spans at most one fold length, and no pleat reaches past depth either side.`, source: "STACK template (flex.ts)" });
  if (part.template === "BLOB" && flexRequired(part).includes("halfW")) rows.push({ id: `flex:${part.id}:relief-holds`, statement: `${part.id}'s declared box holds it at every pressure up to relief, and the relief works.`, source: "BLOB template (flex.ts)" });
  if (part.template === "BLOB" && flexRequired(part).includes("perimeter")) rows.push({ id: `flex:${part.id}:membrane-intact`, statement: `${part.id}'s membrane is intact and passes through its carrier point; it stretches no more than declared.`, source: "BLOB template (flex.ts)" });
  const w = `[${part.w[0]}, ${part.w[1]}] mm`;
  rows.push(flexRequired(part).includes("edge")
    ? { id: `flex:${part.id}:edge-in-guides`, statement: `${part.id} is extruded over w ${w} plus its edge allowance at each end: its edge runs no further into its guides, or out of plane between them, than declared.`, source: "FLEX 3D edge allowance (flex.ts)" }
    : { id: `flex:${part.id}:within-w`, statement: `${part.id} stays within w ${w} across the plane (no edge allowance declared).`, source: "declared on the move" });
  for (const o of part.carriedBy ?? []) rows.push({ id: `flex:${part.id}:carried-by:${o}`, statement: `${part.id} is carried by ${o}; touching it is expected and not checked.`, source: "declared on the move" });
  return rows;
}
