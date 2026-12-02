import type { Mat4Tuple, SolidStep, Vec3Tuple } from "@permitzip/bim-geometry";
import { fineLengthText, lengthText, type UnitSystem } from "../display-units";
import type { Dim } from "../part-dim";
import { AXIS, apply, boxCorners, modelDims2, mul, resolveSolidFeatures, rotation, solidModelIssues, translation, type Bounds } from "./resolve-2";
import { boundsOf, safeNum, type ResolvedBody, type ResolvedClosure, type ResolvedJoint, type ResolvedPartModel, type ResolveOptions } from "./resolve-common";
import { DEFAULT_CLOSURE_TOLERANCE_MM, GROUND_BODY, type BodyPoint, type PartJoint, type PartModel3 } from "./schema-3";

/**
 * Part model schema 3 → bodies and where each one is. Features resolve
 * exactly as in schema 2; each then goes to the body that lists it (or to
 * the fixed piece, `ground`). The joints are walked from ground outward: a
 * body's place is its parent's place, then its own joint's turn or slide, so
 * every body gets one rigid move. Closures and limits are checked against
 * the result. Nothing is solved or iterated: the same model and values give
 * the same numbers everywhere.
 */

const IDENTITY: Mat4Tuple = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** A joint value a rounding hair past its limit is still at the limit. */
const LIMIT_SLACK = 1e-9;

const sub = (a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3Tuple): number => Math.hypot(a[0], a[1], a[2]);
const cross = (a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/** The finest length a message shows, millimetres: a thousandth of an inch, or a tenth of a millimetre. */
const FINEST_SHOWN_MM: Record<UnitSystem, number> = { imperial: 0.0254, metric: 0.1 };

/** How far open a closure is, as a sentence says it. A gap too small to print is "less than" the finest length that does. */
function openText(mm: number, units: UnitSystem | undefined): string {
  const finest = FINEST_SHOWN_MM[units ?? "imperial"];
  return mm < finest ? `less than ${fineLengthText(finest, units)}` : fineLengthText(mm, units);
}

export function resolvePartModel3(model: PartModel3, num: (d: Dim, field: string) => number, options: ResolveOptions = {}): ResolvedPartModel {
  const { sketches, stepsBy, boundsBy, order, segments, issues, notes, unloaded } = resolveSolidFeatures(model, num, options);
  const safe = safeNum(num, issues);

  // Which body each feature belongs to.
  const bodyNames = new Map<string, string>([[GROUND_BODY, "the fixed piece"]]);
  const bodyOfFeature = new Map<string, string>();
  const featureIds = new Set(model.features.map((f) => f.id));
  for (const b of model.bodies) {
    if (b.id === GROUND_BODY) {
      issues.push({ field: b.id, message: `"${GROUND_BODY}" is the part's fixed piece; give body "${b.name}" another id` });
      continue;
    }
    if (bodyNames.has(b.id)) {
      issues.push({ field: b.id, message: `Body ${b.id} is defined twice` });
      continue;
    }
    bodyNames.set(b.id, b.name);
    for (const f of b.features) {
      if (!featureIds.has(f)) issues.push({ field: b.id, message: `Body "${b.name}" lists feature ${f}, which isn't in the model` });
      else if (bodyOfFeature.has(f)) issues.push({ field: b.id, message: `Feature ${f} is in body "${bodyNames.get(bodyOfFeature.get(f) ?? "") ?? ""}" and in body "${b.name}"; a feature belongs to one body` });
      else bodyOfFeature.set(f, b.id);
    }
  }

  // The joint that moves each body.
  const jointOfBody = new Map<string, PartJoint>();
  const jointIds = new Set<string>();
  for (const j of model.joints) {
    if (jointIds.has(j.id)) {
      issues.push({ field: j.id, message: `Joint ${j.id} is defined twice` });
      continue;
    }
    jointIds.add(j.id);
    if (j.child === GROUND_BODY || !bodyNames.has(j.child)) {
      issues.push({ field: j.id, message: j.child === GROUND_BODY ? `Joint "${j.name}" moves the part's fixed piece; a joint moves a body` : `Joint "${j.name}" moves body ${j.child}, which doesn't exist` });
      continue;
    }
    if (!bodyNames.has(j.parent)) {
      issues.push({ field: j.id, message: `Joint "${j.name}" rides on body ${j.parent}, which doesn't exist (use "${GROUND_BODY}" for the part's fixed piece)` });
      continue;
    }
    const other = jointOfBody.get(j.child);
    if (other) {
      issues.push({ field: j.id, message: `Body "${bodyNames.get(j.child) ?? j.child}" is moved by joint "${other.name}" and by joint "${j.name}"; a body has one joint (say what else holds it with a closure)` });
      continue;
    }
    jointOfBody.set(j.child, j);
  }

  // Each body's place: its parent's, then its own joint's move.
  const places = new Map<string, Mat4Tuple>([[GROUND_BODY, IDENTITY]]);
  const values = new Map<string, number | null>();
  const walking = new Set<string>();
  const ownMove = (j: PartJoint): Mat4Tuple => {
    if (j.kind === "fixed") {
      values.set(j.id, null);
      return IDENTITY;
    }
    const turn = j.kind === "revolute";
    const value = safe(j.value, `"${j.name}" ${turn ? "angle" : "travel"}`);
    const x = safe(j.axis.at.x, `"${j.name}" axis`);
    const y = safe(j.axis.at.y, `"${j.name}" axis`);
    const z = safe(j.axis.at.z, `"${j.name}" axis`);
    values.set(j.id, value);
    if (value === null || x === null || y === null || z === null) return IDENTITY;
    if (j.limits) {
      const min = safe(j.limits.min, `"${j.name}" least`);
      const max = safe(j.limits.max, `"${j.name}" most`);
      // A turn reads in degrees; a slide is a length, in the units the model is shown in.
      const text = (v: number): string => (turn ? `${round(v)}°` : lengthText(v, options.units));
      if (min !== null && max !== null && min > max) issues.push({ field: j.id, message: `"${j.name}" has its limits the wrong way round: least ${text(min)}, most ${text(max)}` });
      else if (min !== null && value < min - LIMIT_SLACK) issues.push({ field: j.id, message: `"${j.name}" is at ${text(value)}; it goes no lower than ${text(min)}` });
      else if (max !== null && value > max + LIMIT_SLACK) issues.push({ field: j.id, message: `"${j.name}" is at ${text(value)}; it goes no further than ${text(max)}` });
    }
    const k = AXIS[j.axis.along];
    return turn ? rotation(k, value, [x, y, z]) : translation([k[0] * value, k[1] * value, k[2] * value]);
  };
  const placeOf = (body: string): Mat4Tuple => {
    const known = places.get(body);
    if (known) return known;
    const j = jointOfBody.get(body);
    if (!j) {
      // No joint: the body stays where it was drawn.
      places.set(body, IDENTITY);
      return IDENTITY;
    }
    if (walking.has(body)) {
      issues.push({ field: j.id, message: `Body "${bodyNames.get(body) ?? body}" rides on itself through joint "${j.name}"; joints must lead back to "${GROUND_BODY}"` });
      return IDENTITY;
    }
    walking.add(body);
    const place = mul(placeOf(j.parent), ownMove(j));
    walking.delete(body);
    places.set(body, place);
    return place;
  };
  for (const b of model.bodies) if (bodyNames.has(b.id) && b.id !== GROUND_BODY) placeOf(b.id);

  // Each body's own program, in the model's feature order.
  const stepsOf = new Map<string, SolidStep[]>([[GROUND_BODY, []]]);
  for (const id of bodyNames.keys()) if (!stepsOf.has(id)) stepsOf.set(id, []);
  const featureBounds: Bounds[] = [];
  for (const id of order) {
    const body = bodyOfFeature.get(id) ?? GROUND_BODY;
    stepsOf.get(body)?.push(...(stepsBy.get(id) ?? []));
    const place = places.get(body) ?? IDENTITY;
    for (const b of boundsBy.get(id) ?? []) featureBounds.push(place === IDENTITY ? b : { id: b.id, ...boundsOf(boxCorners(b).map((q) => apply(place, q))) });
  }
  const bodies: ResolvedBody[] = [];
  for (const [id, name] of bodyNames) {
    const steps = stepsOf.get(id) ?? [];
    const first = steps[0];
    if (first && first.operation !== "join" && unloaded.length === 0) issues.push({ field: first.id, message: id === GROUND_BODY ? "The first solid feature must add material (join); there is nothing yet to cut or intersect" : `Body "${name}": its first solid feature must add material (join); there is nothing yet in the body to cut or intersect` });
    bodies.push({ id, name: id === GROUND_BODY ? GROUND_BODY : name, program: { steps, circularSegments: segments }, transform: places.get(id) ?? IDENTITY });
  }
  solidModelIssues(model, sketches, issues);

  // Closures: what the joints alone don't hold, checked where the bodies now are.
  const at = (p: BodyPoint, label: string): Vec3Tuple | null => {
    if (!bodyNames.has(p.body)) {
      issues.push({ field: label, message: `${label} names body ${p.body}, which doesn't exist (use "${GROUND_BODY}" for the part's fixed piece)` });
      return null;
    }
    const x = safe(p.at.x, label);
    const y = safe(p.at.y, label);
    const z = safe(p.at.z, label);
    return x === null || y === null || z === null ? null : apply(places.get(p.body) ?? IDENTITY, [x, y, z]);
  };
  const closures: ResolvedClosure[] = [];
  const closureIds = new Set<string>();
  for (const c of model.closures) {
    if (closureIds.has(c.id)) {
      issues.push({ field: c.id, message: `Closure ${c.id} is defined twice` });
      continue;
    }
    closureIds.add(c.id);
    const label = `Closure "${c.name}"`;
    const toleranceMm = c.toleranceMm ?? DEFAULT_CLOSURE_TOLERANCE_MM;
    let openMm: number | null = null;
    if (c.kind === "coincident") {
      const a = at(c.a, label);
      const b = at(c.b, label);
      if (a && b) openMm = len(sub(a, b));
    } else {
      const p = at(c.point, label);
      const p0 = at(c.line, label);
      const k = AXIS[c.line.along];
      const place = places.get(c.line.body) ?? IDENTITY;
      // The line's direction where its body now is (a rigid move keeps it a unit vector).
      const d = sub(apply(place, k), apply(place, [0, 0, 0]));
      if (p && p0) openMm = len(cross(sub(p, p0), d));
    }
    if (openMm === null) continue;
    closures.push({ id: c.id, openMm, toleranceMm });
    if (openMm > toleranceMm) issues.push({ field: c.id, message: `${label} is open by ${openText(openMm, options.units)}: the joint values don't keep ${c.kind === "coincident" ? "its two points together" : "its point on its line"}. Check the formulas of the joints between them` });
  }

  const joints: ResolvedJoint[] = model.joints.filter((j) => jointOfBody.get(j.child) === j).map((j) => ({ id: j.id, kind: j.kind, parent: j.parent, child: j.child, value: values.get(j.id) ?? null }));
  const ground = bodies[0];
  return { sketches, program: ground ? ground.program : { steps: [], circularSegments: segments }, bodies, joints, closures, featureBounds, issues, notes, unloaded };
}

/** The dimensions only motion reads: joint axes, values and limits, and closure points. A body's drawn shape never depends on them. */
export function mechanismDims(model: PartModel3): Dim[] {
  const out: Dim[] = [];
  for (const j of model.joints) {
    if (j.kind === "fixed") continue;
    out.push(j.axis.at.x, j.axis.at.y, j.axis.at.z, j.value);
    if (j.limits) out.push(j.limits.min, j.limits.max);
  }
  for (const c of model.closures) {
    const points = c.kind === "coincident" ? [c.a.at, c.b.at] : [c.point.at, c.line.at];
    for (const p of points) out.push(p.x, p.y, p.z);
  }
  return out;
}

/** Every dimension in a schema 3 model (for finding the parameters it reads). */
export function modelDims3(model: PartModel3): Dim[] {
  return [...modelDims2(model), ...mechanismDims(model)];
}
