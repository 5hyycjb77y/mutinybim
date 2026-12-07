import { elementsOfKind, float32Ulp, isPartModel3, paramValue, resolveDim, turningBoxBounds, partBodyPieces, partGeometryReady, partSweep, partConnectorUsesParam, type BimElement, type ParamValue, type PartInstance, type PartTypeDefinition, type SweepState } from "@permitzip/bim-kernel";
import { aabbOfPoints, aabbOverlap, growAabb, hullConvex, measureMotionPair, measurePair, p3, sharedCentre, unionAabb, type Aabb, type Convex, type P3 } from "../../geometry/convex";
import type { BodyRecord } from "../../index-state";
import { hasPlacedIntakes, levelElevation, partIntakePieces, partPointsInModel } from "../../shapes";
import { UniformGrid } from "../../spatial/grid";
import type { Finding, FindingMotion, MotionContactResult, MotionInterval } from "../../types";
import { clip, feet, fineInches, inches } from "../format";
import type { RuleContext, RuleDef } from "../registry";
import { boxGap, clashReachMm, obstaclesFor, otherName } from "./coordination";

/**
 * Pose each medium-detail convex body once per state. The standing clash
 * rules supply the obstacles and clearances, and each obstacle stays parked
 * while the mover sweeps. Separate coverage findings name unsampled travel,
 * inaccessible geometry, and overlapping reach between independent movers.
 */

const MM_PER_IN = 25.4;

type Sweep = NonNullable<NonNullable<PartTypeDefinition["positions"]>[number]["sweep"]>;
type RigidMat4 = SweepState["bodies"][number]["transform"];

const IDENTITY_MAT4: RigidMat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const EMPTY_AABB: Aabb = { min: p3(Infinity, Infinity, Infinity), max: p3(-Infinity, -Infinity, -Infinity) };
const BOX_BOUNDS = new Float64Array(6);
/** The reach of a travel that can't be taken through or vouched for: anywhere. */
const EVERYWHERE: Aabb = { min: p3(-Infinity, -Infinity, -Infinity), max: p3(Infinity, Infinity, Infinity) };

interface Track {
  readonly missedMm: number;
  /** Per state: the overlap depth (> 0), or minus the gap (<= 0), or null when the boxes were further apart than the clearance. */
  readonly signed: Array<number | null>;
  /** Per state: the body of the part that set that number. */
  readonly by: Array<string | null>;
  /** A measured overlap used a conservative union depth. The reported maximum is then an upper bound. */
  depthIsUpperBound?: true;
  uncertainGap?: boolean;
}

interface ObstacleTrack extends Track {
  readonly other: BodyRecord;
  readonly candidates: readonly number[];
  readonly clearanceMm: number;
  failed?: string;
  uncertainClash?: boolean;
  hasHardClash?: boolean;
}

interface SelfTrack extends Track {
  readonly bodies: readonly [string, string];
  readonly bodyIdx: readonly [number, number];
}

interface SweepRun {
  readonly positionId: string;
  readonly positionName: string;
  readonly sweep: Sweep;
  readonly states: readonly SweepState[];
  readonly bodyNames: ReadonlyMap<string, string>;
  readonly box: Aabb;
  readonly tracks: readonly ObstacleTrack[];
  readonly self: readonly SelfTrack[];
  /** Why the sampling bound can't be shown, when it can't (the states are still measured). */
  readonly uncertified: string | null;
}

interface RestBody {
  readonly id: string;
  readonly name: string;
  readonly restBox: Aabb;
  readonly restConvexes: readonly Convex[];
  readonly stationary: boolean;
  readonly firstTransform: RigidMat4;
  /** Maximum displacement from storing a local posed vertex in Float32. */
  readonly roundoff: number;
  /** Ground with its mounted intake geometry, already in model coordinates. */
  readonly placedGround?: { readonly box: Aabb; readonly pieces: Convex[] };
}

export interface RefineMotionContactOptions {
  /** Maximum width of the final parameter bracket. Defaults to 0.00001. */
  readonly driverTolerance?: number;
}

/** Resolve the first sampled contact for a reported single-mover motion clash. */
export function refineMotionContactInContext(ctx: RuleContext, finding: Finding, options: RefineMotionContactOptions = {}): MotionContactResult {
  const motion = finding.motion;
  if (!motion || !finding.rule.startsWith("clash-motion") || motion.clashes.length === 0) {
    return { status: "unresolved", reason: "This finding has no measured motion clash to resolve." };
  }
  if (motion.missedMm === null) {
    return { status: "unresolved", reason: "The travel between tested states is uncertified, so its first contact cannot be established." };
  }
  const toleranceDriver = options.driverTolerance ?? 0.00001;
  if (!Number.isFinite(toleranceDriver) || toleranceDriver <= 0) {
    return { status: "unresolved", reason: "The contact refinement tolerance must be a positive finite parameter value." };
  }
  const mover = ctx.model.elements[motion.moverElementId];
  if (!mover || mover.kind !== "part" || mover.planned !== undefined) {
    return { status: "unresolved", reason: "The moving part is unavailable in the saved model." };
  }
  const found = partOf(ctx, mover);
  if (!found) return { status: "unresolved", reason: "The moving part type is unavailable." };
  const position = found.def.positions?.find((p) => p.id === motion.position && p.role === "travel" && p.sweep);
  if (!position?.sweep || position.sweep.param !== motion.param) {
    return { status: "unresolved", reason: "The reported travel no longer matches the saved part type." };
  }
  if (position.sweep.from !== motion.from || position.sweep.to !== motion.to) {
    return { status: "unresolved", reason: "The reported travel range no longer matches the saved part type." };
  }
  const otherElementId = finding.elementIds.find((id) => id !== mover.id);
  const selfPair: readonly [string, string] | undefined = finding.rule === "clash-motion-self" && motion.otherBodyId
    ? [motion.bodyId, motion.otherBodyId]
    : undefined;
  if (finding.rule === "clash-motion-self" && !selfPair) return { status: "unresolved", reason: "The self-clash finding does not identify its second body." };
  const targetBody = otherElementId ? ctx.body(otherElementId) : undefined;
  if (!selfPair && !targetBody) return { status: "unresolved", reason: "The clash obstacle geometry is unavailable in the saved model." };
  const sampleSweep = position.sweep;
  const sampled = partSweep(found.def, mover.values, sampleSweep, "medium");
  if ("refusedAt" in sampled) return { status: "unresolved", reason: `The travel could not be evaluated: ${sampled.why}` };
  if (sampled.states.length !== motion.states) return { status: "unresolved", reason: "The saved travel's sampling no longer matches the finding." };
  let rest;
  try {
    rest = partBodyPieces(found.def, { ...mover.values, [position.sweep.param]: position.sweep.from }, "medium");
  } catch (error) {
    return { status: "unresolved", reason: error instanceof Error ? error.message : String(error) };
  }
  if (rest.length === 0) return { status: "unresolved", reason: "The moving part has no represented medium-detail bodies." };
  const restById = new Map(rest.map((partBody) => [partBody.id, partBody.pieces.pieces.map((piece) => hullConvex(flatToP3(piece.positions), piece.indices))]));
  if (!restById.has(motion.bodyId)) return { status: "unresolved", reason: "The body named by the finding is unavailable at medium detail." };
  const world = partWorldMatrix(ctx.model.elements, mover);
  let targetPieces: readonly Convex[] | undefined;
  try {
    targetPieces = targetBody?.pieces();
  } catch (error) {
    return { status: "unresolved", reason: `The obstacle geometry could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
  const firstState = sampled.states[0];
  if (!firstState) return { status: "unresolved", reason: "The travel has no sampled poses." };
  const movingBodies = new Set<string>();
  for (const state of sampled.states.slice(1)) {
    for (const body of state.bodies) {
      const first = firstState.bodies.find((candidate) => candidate.id === body.id);
      if (first && !sameMat4(first.transform, body.transform)) movingBodies.add(body.id);
    }
  }
  if (!selfPair && !movingBodies.size) return { status: "unresolved", reason: "The selected part has no represented body that moves through this travel." };
  const signedFor = (state: SweepState): { signed: number; bodyId: string } | null => {
    const posed = new Map<string, readonly Convex[]>();
    for (const body of state.bodies) {
      if (selfPair ? !selfPair.includes(body.id) : !movingBodies.has(body.id)) continue;
      const convexes = restById.get(body.id);
      if (convexes) posed.set(body.id, convexes.map((convex) => moveConvex(mulRigid(world, body.transform), convex, body.transform, world)));
    }
    if (selfPair) {
      const first = posed.get(selfPair[0]);
      const second = posed.get(selfPair[1]);
      if (!first || !second) return null;
      const measured = measurePair(first, second, Infinity, true);
      return { signed: measured.kind === "overlap" ? measured.depthMm : -measured.gapMm, bodyId: selfPair[0] };
    }
    if (!targetPieces) return null;
    let best: { signed: number; bodyId: string } | null = null;
    for (const [bodyId, pieces] of posed) {
      const measured = measurePair(pieces, targetPieces, Infinity, true);
      const signed = measured.kind === "overlap" ? measured.depthMm : -measured.gapMm;
      if (!best || signed > best.signed) best = { signed, bodyId };
    }
    return best;
  };
  const samples = sampled.states.map((state) => ({ value: state.value, measurement: signedFor(state) }));
  if (samples.some((sample) => sample.measurement === null)) return { status: "unresolved", reason: "A saved body pair could not be measured through the travel." };
  if ((samples[0]?.measurement?.signed ?? 0) >= 0) return { status: "unresolved", reason: "The mover starts in contact or overlap, so there is no first contact along this travel." };
  const firstContact = samples.findIndex((sample) => (sample.measurement?.signed ?? -Infinity) > 0);
  if (firstContact <= 0) return { status: "unresolved", reason: "The reported clash was not bracketed by sampled clear and overlapping poses." };
  const outside = samples[firstContact - 1]!;
  const inside = samples[firstContact]!;
  let before = outside.value;
  let after = inside.value;
  let beforeSigned = outside.measurement!.signed;
  let afterMeasure = inside.measurement!;
  while (Math.abs(after - before) > toleranceDriver) {
    const middle = (before + after) / 2;
    if (middle === before || middle === after) break;
    const half = partSweep(found.def, mover.values, { ...sampleSweep, from: before, to: middle, steps: 1 }, "medium");
    if ("refusedAt" in half) return { status: "unresolved", reason: `The contact midpoint could not be evaluated: ${half.why}` };
    const state = half.states.at(-1);
    if (!state) return { status: "unresolved", reason: "The contact midpoint could not be evaluated." };
    const measured = signedFor(state);
    if (!measured) return { status: "unresolved", reason: "The contact midpoint body pair could not be measured." };
    if (measured.signed > 0) {
      after = middle;
      afterMeasure = measured;
    } else {
      beforeSigned = measured.signed;
      before = middle;
    }
  }
  if (beforeSigned > 0 || afterMeasure.signed <= 0) return { status: "unresolved", reason: "The final bracket does not straddle measured contact." };
  const reportValue = position.sweep.reportAs ? paramValue(found.def, { ...mover.values, [position.sweep.param]: before }, position.sweep.reportAs) : undefined;
  return {
    status: "resolved", moverElementId: mover.id, ...(otherElementId ? { otherElementId } : {}),
    positionId: position.id, param: position.sweep.param, value: before,
    ...(position.sweep.reportAs ? { reportAs: position.sweep.reportAs } : {}),
    ...(typeof reportValue === "number" ? { reportValue } : {}), bracket: { before, after }, toleranceDriver,
    coarseStepDriver: Math.abs(position.sweep.to - position.sweep.from) / Math.max(1, motion.states - 1),
    geometryDetail: "medium",
    bodyId: afterMeasure.bodyId, ...(motion.otherBodyId ? { otherBodyId: motion.otherBodyId } : {}),
  };
}

const cache = new WeakMap<RuleContext, Map<string, SweepRun[]>>();
/** What couldn't be checked, and why: a part's own travels (no `other`), or one obstacle it couldn't read. */
interface Untested {
  readonly refine?: true;
  readonly why: string;
  readonly other?: BodyRecord;
  readonly selfPair?: { readonly position: string; readonly bodyIds: readonly [string, string] };
  /** The pair is untested because the part's own travel is: fix the part, not the other. */
  readonly ownFault?: true;
}
/** Per check, per part: what couldn't be checked (said by clash-motion-untested). */
const untested = new WeakMap<RuleContext, Map<string, Untested[]>>();

function flatToP3(positions: Float32Array): P3[] {
  const pts: P3[] = [];
  for (let i = 0; i + 2 < positions.length; i += 3) pts.push(p3(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0));
  return pts;
}

/** Proper rigid matrix mapping a part's local frame through `el.mount`, plan rotation, place and elevation into model world space (mm). */
function partWorldMatrix(elements: RuleContext["model"]["elements"], el: PartInstance): RigidMat4 {
  const z = levelElevation(elements, el.levelId) + el.offsetMm;
  const rad = (el.rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const px = el.position.x;
  const py = el.position.y;
  if (el.mount === "turned_over") return [c, s, 0, 0, s, -c, 0, 0, 0, 0, -1, 0, px, py, z, 1];
  if (el.mount === "on_side") return [0, 0, 1, 0, -s, c, 0, 0, -c, -s, 0, 0, px, py, z, 1];
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, px, py, z, 1];
}

/** Column-major 4×4 product `a * b` for rigid transforms (bottom row `[0, 0, 0, 1]`). */
function mulRigid(a: RigidMat4, b: RigidMat4): RigidMat4 {
  return [
    a[0] * b[0] + a[4] * b[1] + a[8] * b[2],
    a[1] * b[0] + a[5] * b[1] + a[9] * b[2],
    a[2] * b[0] + a[6] * b[1] + a[10] * b[2],
    0,
    a[0] * b[4] + a[4] * b[5] + a[8] * b[6],
    a[1] * b[4] + a[5] * b[5] + a[9] * b[6],
    a[2] * b[4] + a[6] * b[5] + a[10] * b[6],
    0,
    a[0] * b[8] + a[4] * b[9] + a[8] * b[10],
    a[1] * b[8] + a[5] * b[9] + a[9] * b[10],
    a[2] * b[8] + a[6] * b[9] + a[10] * b[10],
    0,
    a[0] * b[12] + a[4] * b[13] + a[8] * b[14] + a[12],
    a[1] * b[12] + a[5] * b[13] + a[9] * b[14] + a[13],
    a[2] * b[12] + a[6] * b[13] + a[10] * b[14] + a[14],
    1,
  ];
}

function sameMat4(a: RigidMat4, b: RigidMat4): boolean {
  for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Tight world AABB of a rest-frame AABB moved by a rigid transform (Arvo's method: 9 multiplies, exact for boxes, conservative for other shapes). */
function boxOfRigid(m: RigidMat4, b: Aabb): Aabb {
  if (b.min.x > b.max.x) return EMPTY_AABB;
  boxOfRigidInto(m, b, 0, BOX_BOUNDS, 0);
  return { min: p3(BOX_BOUNDS[0]!, BOX_BOUNDS[1]!, BOX_BOUNDS[2]!), max: p3(BOX_BOUNDS[3]!, BOX_BOUNDS[4]!, BOX_BOUNDS[5]!) };
}

/** Write tight world AABB (grown by `pad`) of a rest-frame AABB moved by a rigid transform into `out[off..off+5]`. */
function boxOfRigidInto(m: RigidMat4, b: Aabb, pad: number, out: Float64Array, off: number): void {
  if (b.min.x > b.max.x) {
    out[off] = out[off + 1] = out[off + 2] = Infinity;
    out[off + 3] = out[off + 4] = out[off + 5] = -Infinity;
    return;
  }
  const cx = (b.min.x + b.max.x) / 2;
  const cy = (b.min.y + b.max.y) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const hx = (b.max.x - b.min.x) / 2;
  const hy = (b.max.y - b.min.y) / 2;
  const hz = (b.max.z - b.min.z) / 2;
  const tx = m[0] * cx + m[4] * cy + m[8] * cz + m[12];
  const ty = m[1] * cx + m[5] * cy + m[9] * cz + m[13];
  const tz = m[2] * cx + m[6] * cy + m[10] * cz + m[14];
  const ex = Math.abs(m[0]) * hx + Math.abs(m[4]) * hy + Math.abs(m[8]) * hz + pad;
  const ey = Math.abs(m[1]) * hx + Math.abs(m[5]) * hy + Math.abs(m[9]) * hz + pad;
  const ez = Math.abs(m[2]) * hx + Math.abs(m[6]) * hy + Math.abs(m[10]) * hz + pad;
  out[off] = tx - ex;
  out[off + 1] = ty - ey;
  out[off + 2] = tz - ez;
  out[off + 3] = tx + ex;
  out[off + 4] = ty + ey;
  out[off + 5] = tz + ez;
}

function boxGapFlat(boxes: Float64Array, off: number, b: Aabb): number {
  const dx = Math.max(0, boxes[off]! - b.max.x, b.min.x - boxes[off + 3]!);
  const dy = Math.max(0, boxes[off + 1]! - b.max.y, b.min.y - boxes[off + 4]!);
  const dz = Math.max(0, boxes[off + 2]! - b.max.z, b.min.z - boxes[off + 5]!);
  return dx === 0 && dy === 0 && dz === 0 ? 0 : Math.hypot(dx, dy, dz);
}

function boxGapFlatPair(a: Float64Array, aOff: number, b: Float64Array, bOff: number): number {
  const dx = Math.max(0, a[aOff]! - b[bOff + 3]!, b[bOff]! - a[aOff + 3]!);
  const dy = Math.max(0, a[aOff + 1]! - b[bOff + 4]!, b[bOff + 1]! - a[aOff + 4]!);
  const dz = Math.max(0, a[aOff + 2]! - b[bOff + 5]!, b[bOff + 2]! - a[aOff + 5]!);
  return dx === 0 && dy === 0 && dz === 0 ? 0 : Math.hypot(dx, dy, dz);
}

/** A rest-frame convex piece moved by a proper rigid transform: points shift and turn, unit normals and crease edges only turn (no hull rebuild). */
function moveConvex(m: RigidMat4, c: Convex, local: RigidMat4, world: RigidMat4): Convex {
  const m0 = m[0], m1 = m[1], m2 = m[2];
  const m4 = m[4], m5 = m[5], m6 = m[6];
  const m8 = m[8], m9 = m[9], m10 = m[10];
  const m12 = m[12], m13 = m[13], m14 = m[14];
  const pLen = c.points.length;
  const points = new Array<P3>(pLen);
  // Match standing geometry: pose into Float32 in part coordinates, then place in model doubles.
  if (sameMat4(local, IDENTITY_MAT4)) {
    for (let i = 0; i < pLen; i++) {
      const p = c.points[i]!;
      points[i] = { x: m0 * p.x + m4 * p.y + m8 * p.z + m12, y: m1 * p.x + m5 * p.y + m9 * p.z + m13, z: m2 * p.x + m6 * p.y + m10 * p.z + m14 };
    }
  } else {
    const l0 = local[0], l1 = local[1], l2 = local[2], l4 = local[4], l5 = local[5], l6 = local[6], l8 = local[8], l9 = local[9], l10 = local[10], l12 = local[12], l13 = local[13], l14 = local[14];
    const w0 = world[0], w1 = world[1], w2 = world[2], w4 = world[4], w5 = world[5], w6 = world[6], w8 = world[8], w9 = world[9], w10 = world[10], w12 = world[12], w13 = world[13], w14 = world[14];
    for (let i = 0; i < pLen; i++) {
      const p = c.points[i]!;
      const x = Math.fround(l0 * p.x + l4 * p.y + l8 * p.z + l12);
      const y = Math.fround(l1 * p.x + l5 * p.y + l9 * p.z + l13);
      const z = Math.fround(l2 * p.x + l6 * p.y + l10 * p.z + l14);
      points[i] = { x: w0 * x + w4 * y + w8 * z + w12, y: w1 * x + w5 * y + w9 * z + w13, z: w2 * x + w6 * y + w10 * z + w14 };
    }
  }
  const nLen = c.normals.length;
  const normals = new Array<P3>(nLen);
  for (let i = 0; i < nLen; i++) {
    const v = c.normals[i]!;
    normals[i] = { x: m0 * v.x + m4 * v.y + m8 * v.z, y: m1 * v.x + m5 * v.y + m9 * v.z, z: m2 * v.x + m6 * v.y + m10 * v.z };
  }
  const eLen = c.edges.length;
  const edges = new Array<P3>(eLen);
  for (let i = 0; i < eLen; i++) {
    const v = c.edges[i]!;
    edges[i] = { x: m0 * v.x + m4 * v.y + m8 * v.z, y: m1 * v.x + m5 * v.y + m9 * v.z, z: m2 * v.x + m6 * v.y + m10 * v.z };
  }
  return { points, normals, edges };
}

function partOf(ctx: RuleContext, el: BimElement): { part: PartInstance; def: PartTypeDefinition } | null {
  if (el.kind !== "part" || el.planned !== undefined) return null;
  const type = ctx.model.elements[el.typeId];
  if (type?.kind !== "part_type") return null;
  return { part: el, def: type.definition };
}

function hasTravel(def: PartTypeDefinition): boolean {
  return def.positions?.some((p) => p.role === "travel" && Boolean(p.sweep)) ?? false;
}

/** The medium solid may omit material shown at fine detail. Fine-only voids keep the medium solid conservative. */
function losesMaterialAtMedium(def: PartTypeDefinition): boolean {
  return def.model !== undefined && "features" in def.model && def.model.features.some((f) => {
    if (!("operation" in f) || !("visibility" in f) || !f.visibility) return false;
    return f.operation === "join" ? f.visibility.includes("fine") && !f.visibility.includes("medium")
      : f.visibility.includes("medium") && !f.visibility.includes("fine");
  });
}

/** A box in a placed part's own frame, as a box in the model. */
function boxInModel(elements: RuleContext["model"]["elements"], part: PartInstance, min: readonly [number, number, number], max: readonly [number, number, number]): Aabb {
  return aabbOfPoints(partPointsInModel(elements, part, [min[0], min[1], min[2], max[0], min[1], min[2], min[0], max[1], min[2], max[0], max[1], min[2], min[0], min[1], max[2], max[0], min[1], max[2], min[0], max[1], max[2], max[0], max[1], max[2]]));
}

const reaches = new WeakMap<RuleContext, Map<string, Aabb | null>>();

function sweepReach(ctx: RuleContext, part: PartInstance, swept: ReturnType<typeof partSweep>, def: PartTypeDefinition, param: string): Aabb {
  if (partConnectorUsesParam(def, param)) return EVERYWHERE;
  const held = "refusedAt" in swept ? null : swept.uncertified ? swept.reach : swept.bounds;
  if (!held) return EVERYWHERE;
  let box = boxInModel(ctx.model.elements, part, held.min, held.max);
  // The standing box encloses the fixed intake throughout travel.
  const standing = hasPlacedIntakes(def, part) && ctx.body(part.id);
  if (standing) box = unionAabb(box, standing.box);
  return growAabb(box, clashReachMm(ctx));
}

/** Use certified bounds or the links' possible reach. A travel without either may reach anywhere. */
function travelReach(ctx: RuleContext, el: BimElement): Aabb | null {
  let byEl = reaches.get(ctx);
  if (!byEl) {
    byEl = new Map();
    reaches.set(ctx, byEl);
  }
  const known = byEl.get(el.id);
  if (known !== undefined) return known;
  let out: Aabb | null = null;
  const found = partOf(ctx, el);
  for (const position of found?.def.positions ?? []) {
    if (!found || position.role !== "travel" || !position.sweep) continue;
    const swept = partSweep(found.def, found.part.values, position.sweep, "medium");
    const box = sweepReach(ctx, found.part, swept, found.def, position.sweep.param);
    out = out ? unionAabb(out, box) : box;
    if (box === EVERYWHERE) break;
  }
  byEl.set(el.id, out);
  return out;
}

const travelIndexes = new WeakMap<RuleContext, { grid: UniformGrid; ids: string[] }>();

function overlappingTravels(ctx: RuleContext, el: BimElement): string[] {
  const reach = travelReach(ctx, el);
  if (!reach) return [];
  let index = travelIndexes.get(ctx);
  if (!index) {
    index = { grid: new UniformGrid(), ids: [] };
    index.grid.beginBulk();
    for (const part of elementsOfKind(ctx.model.elements, "part")) {
      const box = travelReach(ctx, part);
      if (!box) continue;
      index.grid.insert(index.ids.length, box);
      index.ids.push(part.id);
    }
    index.grid.endBulk();
    travelIndexes.set(ctx, index);
  }
  const { grid, ids } = index;
  return grid.query(reach).flatMap((slot) => {
    const other = ids[slot];
    if (!other || other === el.id) return [];
    if (ctx.changed.size > 0 && !ctx.changed.has(el.id) && !ctx.changed.has(other)) return [];
    if (ctx.pairsFrom && !ctx.pairsFrom.has(el.id) && !ctx.pairsFrom.has(other)) return [];
    return [other];
  });
}

/** Every sweep of the part's type, run once per element per check. */
function sweepsOf(ctx: RuleContext, el: BimElement): SweepRun[] {
  let byEl = cache.get(ctx);
  if (!byEl) {
    byEl = new Map();
    cache.set(ctx, byEl);
  }
  const known = byEl.get(el.id);
  if (known) return known;
  const out: SweepRun[] = [];
  byEl.set(el.id, out);
  const found = partOf(ctx, el);
  if (!found || !hasTravel(found.def) || !partGeometryReady()) return out;
  const body = ctx.body(el.id);
  const { part, def } = found;
  const why: Untested[] = [];
  const faults: { why: string; reach: Aabb; volume: number; refused: boolean }[] = [];
  for (const position of def.positions ?? []) {
    if (position.role !== "travel" || !position.sweep) continue;
    const name = position.name.toLowerCase();
    let own = losesMaterialAtMedium(def) ? `${name} can omit material at medium detail, so the omitted material's travel wasn't checked` : null;
    if (own) why.push({ why: own });
    for (const other of ctx.unavailableBodies()) {
      if (!other.elementId || other.elementId === el.id || ctx.joined(el.id, other.elementId)) continue;
      if (ctx.pairsFrom && !ctx.pairsFrom.has(el.id) && !ctx.pairsFrom.has(other.elementId)) continue;
      why.push({ why: `${name} can't be checked against ${otherName(ctx, other)}: ${other.unavailable}`, other });
    }
    // A placed part with no body here has nothing to step: why not is said, never read as a part with nothing in its way.
    const swept = partSweep(def, part.values, position.sweep, "medium");
    const run = runSweep(ctx, part, def, body, position.id, position.name, position.sweep, swept);
    if (typeof run === "string") {
      own = `${name} can't be checked for clashes: ${run}`;
      why.push({ why: own });
    }
    else {
      out.push(run);
      if (run.uncertified) {
        const reason = `${name} can't be vouched for between its tested states: ${run.uncertified}`;
        why.push({ why: reason });
        own ??= reason;
      }
      for (const { other, failed } of run.tracks) {
        const obstacle = other.elementId ? ctx.model.elements[other.elementId] : undefined;
        const obstaclePart = obstacle && partOf(ctx, obstacle);
        if (failed) why.push({ why: `${name} can't be checked against ${otherName(ctx, other)}: ${failed}`, other });
        else if (obstaclePart && losesMaterialAtMedium(obstaclePart.def)) {
          why.push({ why: `${name} wasn't checked against material that ${otherName(ctx, other)} can omit at medium detail`, other });
        }
      }
      for (const t of run.tracks) {
        if (!t.uncertainGap || t.failed) continue;
        const sampled = t.signed.some((v) => v !== null);
        if (sampled && (!t.uncertainClash || t.signed.some((v) => v !== null && v > ctx.config.tolerance_in * MM_PER_IN))) continue;
        const risk = sampled ? "may clash with" : "may cross the clearance to";
        why.push({ why: `${name} ${risk} ${otherName(ctx, t.other)} between tested states; give the sweep more steps`, other: t.other, refine: true });
      }
      const names = new Map<string, number>();
      for (const name of run.bodyNames.values()) names.set(name, (names.get(name) ?? 0) + 1);
      const labels = new Map([...run.bodyNames].map(([id, name]) => [id, names.get(name) === 1 ? name : `${name} (${id})`]));
      const collisions = new Set<string>();
      const seen = new Set<string>();
      for (const label of labels.values()) {
        if (seen.has(label)) collisions.add(label);
        seen.add(label);
      }
      for (const t of run.self) {
        if (!t.uncertainGap) continue;
        const pair = t.bodies.map((id) => {
          const label = labels.get(id) ?? id;
          return collisions.has(label) && label === run.bodyNames.get(id) ? `${label} (${id})` : label;
        }).join(" and ");
        why.push({ why: `${name} may bring its ${pair} through each other between tested states; give the sweep more steps`, refine: true,
          selfPair: { position: position.id, bodyIds: t.bodies } });
      }
    }
    if (own) {
      const reach = sweepReach(ctx, part, swept, def, position.sweep.param);
      const volume = (reach.max.x - reach.min.x) * (reach.max.y - reach.min.y) * (reach.max.z - reach.min.z);
      faults.push({ why: own, reach, volume, refused: "refusedAt" in swept });
    }
  }
  // A check around other elements (ids, or what an edit changed) is never clear of a travel this part couldn't check: each
  // of them with a body in the travel's reach gets its own untested pair, so a filter by element keeps it.
  if (faults.length) {
    // Stable order breaks ties between equally wide sweeps.
    faults.sort((a, b) => Number(b.refused) - Number(a.refused) || (a.volume === b.volume ? 0 : b.volume - a.volume));
    const reach = faults.map((f) => f.reach).reduce(unionAabb);
    const covered = new Set(why.flatMap((u) => u.other ? [u.other.key] : []));
    for (const { other } of obstaclesFor(ctx, el, body ?? null, reach)) {
      if (ctx.pairsFrom && !ctx.pairsFrom.has(el.id) && (!other.elementId || !ctx.pairsFrom.has(other.elementId))) continue;
      if (covered.has(other.key)) continue;
      const own = faults.find((f) => aabbOverlap(f.reach, other.box));
      if (own) why.push({ why: `${own.why}, so ${otherName(ctx, other)} isn't shown clear of it`, other, ownFault: true });
    }
  }
  if (why.length > 0) {
    let byPart = untested.get(ctx);
    if (!byPart) untested.set(ctx, (byPart = new Map()));
    byPart.set(el.id, why);
  }
  return out;
}

type LocalBox = { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] };

/** A translation along any one coordinate that clears both boxes bounds their penetration. */
function boxesClearAtTolerance(a: LocalBox, b: LocalBox, tolerance: number): boolean {
  return ([0, 1, 2] as const).some((i) => Math.min(a.max[i] - b.min[i], b.max[i] - a.min[i]) <= tolerance);
}

/** Adjacent leaves meet at their hinge even when clear. In the parent's frame the only relative
 * motion is a single turn. Test each whole arc against the parent's stationary box. */
function hingeClear(def: PartTypeDefinition, values: PartInstance["values"], states: readonly SweepState[], a: RestBody, b: RestBody, tolerance: number): boolean {
  if (!def.model || !isPartModel3(def.model)) return false;
  const joint = def.model.joints.find((j) => (j.parent === a.id && j.child === b.id) || (j.parent === b.id && j.child === a.id));
  if (joint?.kind !== "revolute") return false;
  const local = (box: Aabb): LocalBox => ({ min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] });
  const parent = local((a.id === joint.parent ? a : b).restBox);
  const child = local((a.id === joint.child ? a : b).restBox);
  const center = (["x", "y", "z"] as const).map((axis) => axis === joint.axis.along ? 0 : resolveDim(def, values, joint.axis.at[axis])) as [number, number, number];
  let prev: number | null = null;
  for (const state of states) {
    const value = state.joints.find((j) => j.id === joint.id)?.value;
    if (value === undefined || value === null) return false;
    if (prev !== null) {
      const delta = value - prev;
      const end = joint.value === undefined ? value - 360 * Math.round(delta / 360) : value;
      if (!boxesClearAtTolerance(parent, turningBoxBounds(child, joint.axis.along, center, prev, end), tolerance)) return false;
    }
    prev = value;
  }
  return true;
}

/** The sweep's states and what each body passes, or why it can't be tested. */
function runSweep(ctx: RuleContext, part: PartInstance, def: PartTypeDefinition, body: BodyRecord | undefined, positionId: string, positionName: string, sweep: Sweep, swept: ReturnType<typeof partSweep>): SweepRun | string {
  if ("refusedAt" in swept) return swept.why;
  const movingConnector = partConnectorUsesParam(def, sweep.param);
  const uncertified = movingConnector
    ? [swept.uncertified, `a connector moves with ${sweep.param}`].filter(Boolean).join(", and ")
    : swept.uncertified ?? null;
  let rest;
  try {
    rest = partBodyPieces(def, { ...part.values, [sweep.param]: sweep.from }, "medium");
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  if (!body) return "it has no solid that can be built at medium detail";
  if (rest.length === 0) return "it has no solid represented at medium detail";
  const elements = ctx.model.elements;
  const n = swept.states.length;
  const worldOfPart = partWorldMatrix(elements, part);

  // Build each body's rest-frame convex pieces (normals + crease edges) once, detect stationary bodies,
  // and record each body's world swept box for per-body broad-phase culling and honest `missedMm`.
  const firstPlaces = new Map((swept.states[0]?.bodies ?? []).map((b) => [b.id, b.transform]));
  const restBodies: RestBody[] = rest.map((b) => {
    const restConvexes = b.pieces.pieces.map((piece) => hullConvex(flatToP3(piece.positions), piece.indices));
    const restBox = restConvexes.length > 0 ? aabbOfPoints(restConvexes.flatMap((c) => c.points)) : EMPTY_AABB;
    const firstTransform = firstPlaces.get(b.id) ?? IDENTITY_MAT4;
    let stationary = true;
    for (let s = 1; s < n; s++) {
      const t = swept.states[s]?.bodies.find((x) => x.id === b.id)?.transform ?? IDENTITY_MAT4;
      if (!sameMat4(t, firstTransform)) {
        stationary = false;
        break;
      }
    }
    const local = swept.bounds.byBody[b.id];
    const restMagnitude = Math.max(Math.abs(restBox.min.x), Math.abs(restBox.min.y), Math.abs(restBox.min.z), Math.abs(restBox.max.x), Math.abs(restBox.max.y), Math.abs(restBox.max.z));
    const roundoff = local && Number.isFinite(restMagnitude) && !(stationary && sameMat4(firstTransform, IDENTITY_MAT4))
      ? Math.hypot(...local.min.map((lo, i) => float32Ulp(Math.max(Math.abs(lo), Math.abs(local.max[i]!))) / 2)) + Math.sqrt(3) * float32Ulp(restMagnitude) / 2 : 0;
    return { id: b.id, name: b.name, restBox, restConvexes, stationary, firstTransform, roundoff };
  });
  const type = elements[part.typeId];
  if (!movingConnector && type?.kind === "part_type" && hasPlacedIntakes(def, part)) {
    const pieces = partIntakePieces(type, part, levelElevation(elements, part.levelId) + part.offsetMm);
    if (pieces.length) {
      const i = restBodies.findIndex((rb) => rb.id === "ground" && rb.stationary);
      const ground = restBodies[i] ?? { id: "ground", name: "Ground", stationary: true,
        restBox: EMPTY_AABB, restConvexes: [], firstTransform: IDENTITY_MAT4, roundoff: 0 };
      const world = mulRigid(worldOfPart, ground.firstTransform);
      for (const piece of ground.restConvexes) pieces.push(moveConvex(world, piece, ground.firstTransform, worldOfPart));
      const box = growAabb(aabbOfPoints(pieces.flatMap((piece) => piece.points)), ground.roundoff);
      restBodies[i < 0 ? restBodies.length : i] = { ...ground, placedGround: { box, pieces } };
    }
  }
  const missedByBody = restBodies.map((b) => {
    const travel = swept.bounds.missedByBody[b.id] ?? 0;
    return travel > 0 ? travel + 2 * b.roundoff : 0;
  });

  // Per-body transform index lookup: map each body id to its slot in `state.bodies` (order is fixed across states).
  const bodySlotInState = restBodies.map((b) => swept.states[0]?.bodies.findIndex((x) => x.id === b.id) ?? -1);
  const bodyTransformAt = (state: SweepState, bi: number, rb: RestBody): RigidMat4 => {
    const slot = bodySlotInState[bi] ?? -1;
    const direct = slot >= 0 ? state.bodies[slot] : undefined;
    if (direct?.id === rb.id) return direct.transform;
    return state.bodies.find((x) => x.id === rb.id)?.transform ?? IDENTITY_MAT4;
  };

  // Precompute each body's per-state world AABB (flat Float64Array) and swept world AABB across all states.
  const bodyStateBoxes: Array<Float64Array | null> = new Array(restBodies.length).fill(null);
  const bodySweptBoxes: Aabb[] = restBodies.map((rb, bi) => {
    if (rb.placedGround) return rb.placedGround.box;
    if (rb.restBox.min.x > rb.restBox.max.x) return EMPTY_AABB;
    if (rb.stationary && !swept.bounds.missedByBody[rb.id]) return growAabb(boxOfRigid(mulRigid(worldOfPart, rb.firstTransform), rb.restBox), rb.roundoff);
    const boxes = new Float64Array(n * 6);
    bodyStateBoxes[bi] = boxes;
    let ux0 = Infinity, uy0 = Infinity, uz0 = Infinity, ux1 = -Infinity, uy1 = -Infinity, uz1 = -Infinity;
    for (let s = 0; s < n; s++) {
      const state = swept.states[s];
      if (!state) continue;
      const off = s * 6;
      boxOfRigidInto(mulRigid(worldOfPart, bodyTransformAt(state, bi, rb)), rb.restBox, rb.roundoff, boxes, off);
      if (boxes[off]! < ux0) ux0 = boxes[off]!;
      if (boxes[off + 1]! < uy0) uy0 = boxes[off + 1]!;
      if (boxes[off + 2]! < uz0) uz0 = boxes[off + 2]!;
      if (boxes[off + 3]! > ux1) ux1 = boxes[off + 3]!;
      if (boxes[off + 4]! > uy1) uy1 = boxes[off + 4]!;
      if (boxes[off + 5]! > uz1) uz1 = boxes[off + 5]!;
    }
    const missed = missedByBody[bi]!;
    return { min: p3(ux0 - missed, uy0 - missed, uz0 - missed), max: p3(ux1 + missed, uy1 + missed, uz1 + missed) };
  });

  // Use the represented geometry to find obstacles at sampled poses, including when rounding widens it.
  const box = bodySweptBoxes.reduce(unionAabb, EMPTY_AABB);
  const far = clashReachMm(ctx);
  // A part the edit didn't change is here for what did (`RuleDef.reach`): only its pairs with those can be new.
  const pairsFrom = ctx.pairsFrom !== null && !ctx.pairsFrom.has(part.id) ? ctx.pairsFrom : null;
  const obstacles = obstaclesFor(ctx, part, body, growAabb(box, far)).filter((o) => pairsFrom === null || (o.other.elementId !== null && pairsFrom.has(o.other.elementId)));

  // Only keep obstacle tracks and candidate bodies whose swept box can reach within the obstacle's clearance.
  const readings = () => ({ signed: new Array<number | null>(n).fill(null), by: new Array<string | null>(n).fill(null) });
  const tracks: ObstacleTrack[] = [];
  for (const o of obstacles) {
    const candidates: number[] = [];
    for (let bi = 0; bi < restBodies.length; bi++) {
      const sb = bodySweptBoxes[bi];
      if (!sb || sb.min.x > sb.max.x) continue;
      const bg = boxGap(sb, o.other.box);
      if (bg > 0 && bg >= o.clearanceMm) continue;
      candidates.push(bi);
    }
    if (candidates.length === 0) continue;
    const missedMm = candidates.reduce((most, i) => Math.max(most, missedByBody[i]!), 0);
    tracks.push({
      other: o.other, candidates, clearanceMm: o.clearanceMm, missedMm, ...readings(),
      uncertainGap: false, uncertainClash: false, failed: undefined, depthIsUpperBound: undefined,
    });
  }

  const self: SelfTrack[] = [];
  for (let i = 0; i < restBodies.length; i++) {
    for (let j = i + 1; j < restBodies.length; j++) {
      const a = restBodies[i];
      const b = restBodies[j];
      const sa = bodySweptBoxes[i];
      const sb = bodySweptBoxes[j];
      if (!a || !b || !sa || !sb || boxGap(sa, sb) > 0) continue;
      self.push({ bodies: [a.id, b.id], bodyIdx: [i, j], missedMm: missedByBody[i]! + missedByBody[j]!, ...readings() });
    }
  }

  const fixedPosed = restBodies.map((rb) => {
    if (!rb.stationary) return null;
    const placed = rb.placedGround;
    if (placed) return { id: rb.id, box: placed.box, pieces: () => placed.pieces };
    const world = mulRigid(worldOfPart, rb.firstTransform);
    const fixedBox = growAabb(boxOfRigid(world, rb.restBox), rb.roundoff);
    let pieces: Convex[] | null = null;
    return {
      id: rb.id,
      box: fixedBox,
      pieces: (): Convex[] => (pieces ??= rb.restConvexes.map((c) => moveConvex(world, c, rb.firstTransform, worldOfPart))),
    };
  });

  // Pairs of two stationary bodies only need one overlap test (broadcast across every state).
  const dynamicSelf: SelfTrack[] = [];
  for (const track of self) {
    const [ai, bi] = track.bodyIdx;
    const fa = fixedPosed[ai];
    const fb = fixedPosed[bi];
    if (fa && fb && track.missedMm === 0) {
      if (boxGap(fa.box, fb.box) <= 0) {
        const m = measurePair(fa.pieces(), fb.pieces(), 0, true);
        if (m.kind === "overlap") {
          track.signed.fill(m.depthMm);
          track.by.fill(fa.id);
          if (m.depthIsUpperBound) track.depthIsUpperBound = true;
        }
      }
      continue;
    }
    dynamicSelf.push(track);
  }

  // Skip the state loop altogether when nothing can touch or come near any body.
  if (tracks.length > 0 || dynamicSelf.length > 0) {
    // Only pose bodies referenced by at least one active obstacle track or dynamic self-clash pair.
    const activeBody = new Uint8Array(restBodies.length);
    for (const track of tracks) for (const bi of track.candidates) activeBody[bi] = 1;
    for (const track of dynamicSelf) {
      for (const bi of track.bodyIdx) activeBody[bi] = 1;
    }

    const hardTol = ctx.config.tolerance_in * MM_PER_IN;
    const activeIndices: number[] = [];
    for (let bi = 0; bi < restBodies.length; bi++) if (activeBody[bi]) activeIndices.push(bi);
    const statePieces: Array<Convex[] | null> = new Array(restBodies.length).fill(null);
    const getPieces = (s: number, bi: number): readonly Convex[] => {
      const fixed = fixedPosed[bi];
      if (fixed) return fixed.pieces();
      let cached = statePieces[bi];
      if (cached) return cached;
      const rb = restBodies[bi]!;
      const local = bodyTransformAt(swept.states[s]!, bi, rb);
      const world = mulRigid(worldOfPart, local);
      const rc = rb.restConvexes;
      cached = new Array<Convex>(rc.length);
      for (let i = 0; i < rc.length; i++) cached[i] = moveConvex(world, rc[i]!, local, worldOfPart);
      statePieces[bi] = cached;
      return cached;
    };
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < activeIndices.length; i++) statePieces[activeIndices[i]!] = null;
      const off = s * 6;
      for (let ti = 0; ti < tracks.length; ti++) {
        const track = tracks[ti]!;
        const other = track.other;
        if (track.failed) continue;
        const candidates = track.candidates;
        for (let ci = 0; ci < candidates.length; ci++) {
          const bi = candidates[ci]!;
          const rb = restBodies[bi]!;
          const fixed = fixedPosed[bi];
          const bg = fixed ? boxGap(fixed.box, other.box) : boxGapFlat(bodyStateBoxes[bi]!, off, other.box);
          const missed = missedByBody[bi]!;
          const required = track.clearanceMm + missed;
          if (bg > 0 && bg >= required) continue;
          // An obstacle whose pieces can't be read here (a body file not loaded) costs that pair, not the check.
          let theirs: readonly Convex[];
          try {
            theirs = other.pieces();
          } catch (e) {
            track.failed = e instanceof Error ? e.message : String(e);
            break;
          }
          const checkUGap = missed > 0 && !uncertified && !track.hasHardClash && !track.uncertainGap;
          const checkUClash = missed > 0 && !uncertified && !track.hasHardClash && !track.uncertainClash && bg < missed;
          const needMeasure = bg === 0 || bg < track.clearanceMm;
          if (!checkUGap && !checkUClash && !needMeasure) continue;
          const res = measureMotionPair(getPieces(s, bi), theirs, track.clearanceMm, true, needMeasure, checkUGap, checkUClash, bg, required, missed);
          if (res.uncertainGap) track.uncertainGap = true;
          if (res.uncertainClash) track.uncertainClash = true;
          const m = res.measure;
          if (!m) continue;
          const signed = m.kind === "overlap" ? m.depthMm : -m.gapMm;
          if (m.kind === "gap" && m.gapMm >= track.clearanceMm) continue;
          if (m.kind === "overlap" && m.depthIsUpperBound) track.depthIsUpperBound = true;
          if (signed > hardTol) track.hasHardClash = true;
          const was = track.signed[s];
          if (was === null || was === undefined || signed > was) {
            track.signed[s] = signed;
            track.by[s] = rb.id;
          }
        }
      }
      for (let ti = 0; ti < dynamicSelf.length; ti++) {
        const track = dynamicSelf[ti]!;
        const [ai, bi] = track.bodyIdx;
        const fa = fixedPosed[ai];
        const fb = fixedPosed[bi];
        const gap = fa && fb ? boxGap(fa.box, fb.box)
          : fa ? boxGapFlat(bodyStateBoxes[bi]!, off, fa.box)
          : fb ? boxGapFlat(bodyStateBoxes[ai]!, off, fb.box)
          : boxGapFlatPair(bodyStateBoxes[ai]!, off, bodyStateBoxes[bi]!, off);
        const ra = restBodies[ai]!;
        const relative = track.missedMm;
        if (relative > 0 && gap <= relative && !uncertified) track.uncertainGap = true;
        if (gap > 0) continue;
        const m = measurePair(getPieces(s, ai), getPieces(s, bi), 0, true);
        if (m.kind !== "overlap") continue;
        track.signed[s] = m.depthMm;
        track.by[s] = ra.id;
        if (m.depthIsUpperBound) track.depthIsUpperBound = true;
      }
    }
  }

  const selfTolerance = ctx.config.self_clash_tolerance_in * MM_PER_IN;
  for (const track of self) {
    if (!track.uncertainGap) continue;
    const a = restBodies[track.bodyIdx[0]]!;
    const b = restBodies[track.bodyIdx[1]]!;
    const ab = swept.bounds.byBody[a.id];
    const bb = swept.bounds.byBody[b.id];
    if (track.signed.some((v) => v !== null && v > selfTolerance) ||
        (!a.placedGround && !b.placedGround && ((ab && bb && boxesClearAtTolerance(ab, bb, selfTolerance)) ||
          hingeClear(def, part.values, swept.states, a, b, selfTolerance - a.roundoff - b.roundoff)))) track.uncertainGap = false;
  }

  return {
    positionId,
    positionName,
    sweep,
    states: swept.states,
    bodyNames: new Map(restBodies.map((b) => [b.id, b.name])),
    box,
    tracks,
    self,
    uncertified,
  };
}

/** The stretches of consecutive states `want` holds for. */
function intervals(run: SweepRun, def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>>, want: (state: number) => boolean): MotionInterval[] {
  const out: MotionInterval[] = [];
  let start = -1;
  const close = (end: number): void => {
    const from = run.states[start]?.value ?? 0;
    const to = run.states[end]?.value ?? 0;
    const reportFrom = run.sweep.reportAs ? reported(run, def, values, from) : null;
    const reportTo = run.sweep.reportAs ? reported(run, def, values, to) : null;
    out.push({ from, to, states: end - start + 1, ...(reportFrom !== null ? { reportFrom } : {}), ...(reportTo !== null ? { reportTo } : {}) });
    start = -1;
  };
  for (let s = 0; s < run.states.length; s++) {
    if (want(s)) {
      if (start < 0) start = s;
    } else if (start >= 0) close(s - 1);
  }
  if (start >= 0) close(run.states.length - 1);
  return out;
}

/**
 * The value of the parameter a sweep reads as, with the driver at `at` (the
 * driver itself when it names none). Null where that parameter has no number
 * (its formula fails there): the driver is never passed off as it.
 */
function reported(run: SweepRun, def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>>, at: number): number | null {
  const shown = run.sweep.reportAs;
  if (!shown) return at;
  try {
    const v = paramValue(def, { ...values, [run.sweep.param]: at }, shown);
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** A value of the travel as a sentence says it: degrees for an angle, inches for a length, a plain number otherwise. */
function say(run: SweepRun, def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>>, at: number): string {
  const v = reported(run, def, values, at);
  // Where the reported parameter has no value, the driver is said by its own name.
  if (v === null) return `${run.sweep.param} ${Math.round(at * 1000) / 1000}`;
  const name = run.sweep.reportAs ?? run.sweep.param;
  const kind = [...def.instanceParams, ...def.typeParams].find((p) => p.name === name)?.kind;
  if (kind === "angle") return `${Math.round(v * 10) / 10}°`;
  if (kind === "length") return inches(v);
  return `${name} ${Math.round(v * 1000) / 1000}`;
}

interface Measured {
  /** The numbers, but for the part said to move (`emit` names it). */
  readonly motion: Omit<FindingMotion, "moverElementId">;
  readonly bodyName: string;
  readonly otherBodyName?: string;
  readonly spans: string;
  readonly nearestAt: string | null;
}

/** What one track amounts to, or null when the part neither clashes with the other nor comes inside its clearance. */
function measured(ctx: RuleContext, run: SweepRun, def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>>, track: ObstacleTrack | SelfTrack): Measured | null {
  // Two bodies of one part answer to the self-clash tolerance: the model's own would let thin links pass through each other.
  const bodies = "bodies" in track ? track.bodies : undefined;
  const tol = (bodies ? ctx.config.self_clash_tolerance_in : ctx.config.tolerance_in) * MM_PER_IN;
  const hard = (s: number): boolean => (track.signed[s] ?? -Infinity) > tol;
  const close = (s: number): boolean => track.signed[s] !== null && track.signed[s] !== undefined && !hard(s);
  const clashes = intervals(run, def, values, hard);
  const near = bodies ? [] : intervals(run, def, values, close);
  if (clashes.length === 0 && near.length === 0) return null;
  let deepest = 0;
  let deepestAt: number | null = null;
  let gap: number | null = null;
  let gapAt: number | null = null;
  for (let s = 0; s < run.states.length; s++) {
    const v = track.signed[s];
    if (v === null || v === undefined) continue;
    if (v > deepest) {
      deepest = v;
      deepestAt = s;
    }
    if (v <= 0 && (gap === null || -v < gap)) {
      gap = -v;
      gapAt = s;
    }
  }
  // When any state overlaps (hard clash or within-tolerance contact), that state sets the body and worst point; otherwise the smallest gap does.
  const at = clashes.length > 0 || deepest > 0 ? deepestAt : gapAt;
  const bodyId = (at !== null ? track.by[at] : null) ?? bodies?.[0] ?? "";
  const shown = run.sweep.reportAs;
  const first = clashes[0];
  let spans = "";
  if (first) {
    const a = say(run, def, values, first.from);
    const b = say(run, def, values, first.to);
    const lead = a === b ? `at ${a}` : `from ${a} to ${b}`;
    spans = `${lead}${clashes.length > 1 ? ` and ${clashes.length - 1} more stretch${clashes.length > 2 ? "es" : ""}` : ""}`;
  }
  const valueAt = (s: number | null): number | null => (s === null ? null : (run.states[s]?.value ?? null));
  const nearIdx = clashes.length === 0 && deepest > 0 ? deepestAt : gapAt;
  return {
    motion: {
      position: run.positionId,
      param: run.sweep.param,
      from: run.sweep.from,
      to: run.sweep.to,
      states: run.states.length,
      ...(shown ? { reportAs: shown } : {}),
      clashes,
      near,
      bodyId,
      ...(bodies ? { otherBodyId: bodies[1] } : {}),
      depthMm: deepest,
      ...(track.depthIsUpperBound ? { depthIsUpperBound: true } : {}),
      depthAt: valueAt(deepestAt),
      gapMm: gap,
      gapAt: valueAt(gapAt),
      missedMm: run.uncertified ? null : track.missedMm,
    },
    bodyName: run.bodyNames.get(bodyId) ?? bodyId,
    ...(bodies ? { otherBodyName: run.bodyNames.get(bodies[1]) ?? bodies[1] } : {}),
    spans,
    nearestAt: nearIdx !== null ? say(run, def, values, run.states[nearIdx]?.value ?? 0) : null,
  };
}

function emit(ctx: RuleContext, rule: string, severity: "error" | "warning", el: BimElement, run: SweepRun, other: BodyRecord | null, m: Measured, message: string, hint: string): void {
  const c = other ? sharedCentre(run.box, other.box) : { x: (run.box.min.x + run.box.max.x) / 2, y: (run.box.min.y + run.box.max.y) / 2, z: (run.box.min.z + run.box.max.z) / 2 };
  ctx.emit({
    rule,
    severity,
    elementIds: other?.elementId ? [el.id, other.elementId] : [el.id],
    ...(other?.linked ? { linked: [other.linked] } : {}),
    at: { level: ctx.levelNameOf(el), x_ft: feet(c.x), y_ft: feet(c.y), z_ft: feet(c.z) },
    message: clip(message),
    fix: { tool: "bim_move_elements", hint: clip(hint, 120) },
    motion: { ...m.motion, moverElementId: el.id },
  });
}

/** Proximity score for comparing two non-clashing sweeps against the same obstacle (higher is worse: contact depth > 0, else minus gap). */
function nearScore(m: Measured): number {
  if (m.motion.depthMm > 0) return m.motion.depthMm;
  return m.motion.gapMm === null ? 0 : -m.motion.gapMm;
}

/** What a part's travel does to one other body: the worst of its sweeps against it. */
interface BestForOther {
  readonly other: BodyRecord;
  readonly run: SweepRun;
  readonly track: ObstacleTrack;
  readonly m: Measured;
  readonly clash: boolean;
}

/** Whether `a` is the worse of two readings of one pair: a clash beats a near miss, then the deeper clash or the closer approach. Null: level. */
function worse(a: BestForOther, b: BestForOther): boolean | null {
  if (a.clash !== b.clash) return a.clash;
  const sa = a.clash ? a.m.motion.depthMm : nearScore(a.m);
  const sb = b.clash ? b.m.motion.depthMm : nearScore(b.m);
  return sa === sb ? null : sa > sb;
}

const bests = new WeakMap<RuleContext, Map<string, ReadonlyMap<string, BestForOther>>>();

/** A part's travel against everything else, by the other body's key: across all its travel sweeps, the worst for each. */
function bestOf(ctx: RuleContext, el: BimElement): ReadonlyMap<string, BestForOther> {
  let byEl = bests.get(ctx);
  if (!byEl) {
    byEl = new Map();
    bests.set(ctx, byEl);
  }
  const known = byEl.get(el.id);
  if (known) return known;
  const out = new Map<string, BestForOther>();
  byEl.set(el.id, out);
  const found = partOf(ctx, el);
  if (!found) return out;
  for (const run of sweepsOf(ctx, el)) {
    for (const track of run.tracks) {
      if (track.failed) continue;
      const m = measured(ctx, run, found.def, found.part.values, track);
      if (!m) continue;
      const next: BestForOther = { other: track.other, run, track, m, clash: m.motion.clashes.length > 0 };
      const prev = out.get(track.other.key);
      // Level between two sweeps: the first in the type's order keeps it.
      if (!prev || worse(next, prev) === true) out.set(track.other.key, next);
    }
  }
  return out;
}

/**
 * One finding per pair, whichever part is asked. Each moving part is swept
 * against the other standing where it is, so a pair of two moving parts has
 * two readings, one from each side, and a finding names its elements, not
 * a side. The worse reading speaks for the pair (a clash beats a near miss,
 * then the deeper clash or the closer approach); level, the part whose id
 * sorts first is the one said to move. Both parts reach the same answer, so
 * the pair never reads as a clash from one and a near miss from the other,
 * and what is emitted doesn't depend on which was asked first.
 */
function againstOthers(ctx: RuleContext, el: BimElement, wantClash: boolean): void {
  const tol = ctx.config.tolerance_in * MM_PER_IN;
  const own = ctx.body(el.id);
  for (const mine of bestOf(ctx, el).values()) {
    let mover = el;
    let best = mine;
    const otherEl = mine.other.elementId !== null ? ctx.model.elements[mine.other.elementId] : undefined;
    const back = otherEl && own ? bestOf(ctx, otherEl).get(own.key) : undefined;
    if (otherEl && back) {
      const w = worse(back, mine);
      if (w === true || (w === null && otherEl.id < el.id)) {
        mover = otherEl;
        best = back;
      }
    }
    const { other, run, track, m, clash } = best;
    if (clash !== wantClash) continue;
    const a = ctx.name(mover.id);
    const b = otherName(ctx, other);
    if (wantClash) {
      emit(ctx, "clash-motion", "error", mover, run, other, m, `${a}'s ${m.bodyName} passes ${fineInches(m.motion.depthMm)} into ${b} in its ${run.positionName.toLowerCase()}, ${m.spans}`, `move ${b} or ${a} clear of the travel by at least ${fineInches(m.motion.depthMm + tol, true)}`);
    } else {
      const touching = m.motion.depthMm > 0 || m.motion.gapMm === null || m.motion.gapMm === 0;
      const gap = touching ? 0 : (m.motion.gapMm ?? 0);
      const how = touching ? `touches ${b}` : `comes within ${fineInches(gap)} of ${b}`;
      const room = touching ? track.clearanceMm + m.motion.depthMm : track.clearanceMm - gap;
      emit(ctx, "clash-motion-near", "warning", mover, run, other, m, `${a}'s ${m.bodyName} ${how} in its ${run.positionName.toLowerCase()}${m.nearestAt ? `, at ${m.nearestAt}` : ""} (clearance ${inches(track.clearanceMm)})`, `give ${a}'s travel ${fineInches(room, true)} more room`);
    }
  }
}

function againstItself(ctx: RuleContext, el: BimElement): void {
  const found = partOf(ctx, el);
  if (!found) return;
  let worst: { run: SweepRun; m: Measured } | null = null;
  const pairs = new Set<string>();
  const runs = sweepsOf(ctx, el);
  for (const run of runs) {
    for (const track of run.self) {
      const m = measured(ctx, run, found.def, found.part.values, track);
      if (!m || m.motion.clashes.length === 0) continue;
      pairs.add(track.bodies.join("|"));
      if (!worst || m.motion.depthMm > worst.m.motion.depthMm) worst = { run, m };
    }
  }
  if (!worst) return;
  const a = ctx.name(el.id);
  const { run, m } = worst;
  const more = pairs.size > 1 ? ` (and ${pairs.size - 1} more pair${pairs.size > 2 ? "s" : ""} of its bodies)` : "";
  emit(ctx, "clash-motion-self", "error", el, run, null, m, `${a}'s ${m.bodyName} passes ${fineInches(m.motion.depthMm)} into its own ${m.otherBodyName ?? ""} in its ${run.positionName.toLowerCase()}, ${m.spans}${more}`, `change the part type so the two bodies clear each other through the travel`);
}

/** What couldn't be checked of a part's travel: its own travels in one finding, each obstacle it couldn't read in one for that pair. */
function untestedOf(ctx: RuleContext, el: BimElement): void {
  const found = partOf(ctx, el);
  if (!found) return;
  const own = ctx.body(el.id);
  const missing = ctx.changed.has(el.id) ? own?.unavailable : undefined;
  if (!missing && !hasTravel(found.def)) return;
  const a = ctx.name(el.id);
  const { part } = found;
  const c = own ? sharedCentre(own.box, own.box) : { ...part.position, z: levelElevation(ctx.model.elements, part.levelId) + part.offsetMm };
  const at = { level: ctx.levelNameOf(el), x_ft: feet(c.x), y_ft: feet(c.y), z_ft: feet(c.z) };
  for (const other of overlappingTravels(ctx, el)) {
    const ids = [el.id, other].sort();
    const names = ids.map((id) => ctx.name(id)).join(" and ");
    ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: ids, at,
      message: `${names} have overlapping swept reach; their simultaneous travel was not checked`,
      fix: { tool: "bim_move_elements", hint: "Separate the two swept spaces or check their travel together." } });
  }
  // An edited obstacle of unknown extent can be in any travel, even when the edit's scope is just its anchor.
  if (missing) {
    for (const mover of elementsOfKind(ctx.model.elements, "part")) {
      const eligible = partOf(ctx, mover);
      if (!eligible || !hasTravel(eligible.def) || mover.id === el.id || ctx.joined(mover.id, el.id)) continue;
      ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: [mover.id, el.id],
        at: { level: ctx.levelNameOf(mover), x_ft: feet(mover.position.x), y_ft: feet(mover.position.y), z_ft: feet(levelElevation(ctx.model.elements, mover.levelId) + mover.offsetMm) },
        message: clip(`${ctx.name(mover.id)}'s travel can't be checked against ${ctx.name(el.id)}: ${missing}`),
        fix: { tool: "bim_move_elements", hint: clip(`load what ${ctx.name(el.id)} is drawn from, then check again`, 120) } });
    }
  }
  sweepsOf(ctx, el);
  const all = untested.get(ctx)?.get(el.id) ?? [];
  if (all.length === 0) return;
  const mine = all.filter((u) => !u.other);
  const refineSweep = { tool: "bim_check_part_definition", hint: clip(`give ${a} more steps in its travel and check again`, 120) };
  if (mine[0]) {
    const reasons = [...new Set(mine.filter((u) => !u.selfPair).map((u) => u.why)), ...mine.flatMap((u) => u.selfPair ? [u.why] : [])];
    const untestedSelfPairs = mine.flatMap((u) => u.selfPair ? [u.selfPair] : []);
    ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: [el.id], at, message: `${a}'s ${reasons.join(". ")}`,
      ...(untestedSelfPairs.length ? { untestedSelfPairs } : {}),
      fix: mine[0].refine ? refineSweep : { tool: "bim_set_parameters", hint: clip(`give ${a} values its travel can be taken through, or load what it is drawn from`, 120) } });
  }
  for (const u of all) {
    if (!u.other) continue;
    ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: u.other.elementId ? [el.id, u.other.elementId] : [el.id], ...(u.other.linked ? { linked: [u.other.linked] } : {}), at, message: clip(`${a}'s ${u.why}`), fix: u.refine ? refineSweep : u.ownFault ? { tool: "bim_set_parameters", hint: clip(`give ${a} values its travel can be taken through, or load what it is drawn from`, 120) } : { tool: "bim_move_elements", hint: clip(`load what ${otherName(ctx, u.other)} is drawn from, then check again`, 120) } });
  }
}

const sweeps = (ctx: { readonly model: RuleContext["model"] }): string | null => {
  for (const el of elementsOfKind(ctx.model.elements, "part_type")) {
    if (!hasTravel(el.definition)) continue;
    return partGeometryReady() ? null : "the geometry engine isn't loaded here, so a moving part's travel can't be checked";
  }
  return "no part type in the model has a travel position that sweeps a range";
};

export const motionRules: readonly RuleDef[] = [
  {
    id: "clash-motion",
    version: 1,
    pack: "motion",
    pairsOnly: true,
    severity: "error",
    title: "A moving part overlaps another solid somewhere in its travel",
    scope: "element",
    kinds: ["part"],
    available: sweeps,
    reach: travelReach,
    run: (ctx, el) => againstOthers(ctx, el, true),
  },
  {
    id: "clash-motion-near",
    version: 1,
    pack: "motion",
    pairsOnly: true,
    severity: "warning",
    title: "A moving part comes closer than the clearance somewhere in its travel",
    scope: "element",
    kinds: ["part"],
    available: sweeps,
    reach: travelReach,
    run: (ctx, el) => againstOthers(ctx, el, false),
  },
  {
    id: "clash-motion-self",
    version: 1,
    pack: "motion",
    severity: "error",
    title: "Two bodies of a moving part overlap somewhere in its travel",
    scope: "element",
    kinds: ["part"],
    available: sweeps,
    run: (ctx, el) => againstItself(ctx, el),
  },
  {
    id: "clash-motion-untested",
    version: 1,
    pack: "motion",
    severity: "warning",
    title: "Part of a moving part's travel can't be checked here",
    scope: "element",
    kinds: ["part"],
    available: sweeps,
    reach: travelReach,
    run: (ctx, el) => untestedOf(ctx, el),
  },
];
