import { elementsOfKind, float32Ulp, isPartModel3, paramValue, resolveDim, turningBoxBounds, partBodyPieces, partGeometryReady, partSweep, type BimElement, type ParamValue, type PartInstance, type PartTypeDefinition, type SweepState } from "@permitzip/bim-kernel";
import { aabbOfPoints, distance, growAabb, hullConvex, measurePair, p3, sharedCentre, unionAabb, type Aabb, type Convex, type P3 } from "../../geometry/convex";
import type { BodyRecord } from "../../index-state";
import { levelElevation, partPointsInModel } from "../../shapes";
import { UniformGrid } from "../../spatial/grid";
import type { FindingMotion, MotionInterval } from "../../types";
import { clip, feet, fineInches, inches } from "../format";
import type { RuleContext, RuleDef } from "../registry";
import { boxGap, clashReachMm, obstaclesFor, otherName } from "./coordination";

/**
 * Motion: a part that moves, checked through its travel, not only where it
 * stands now. A part type's travel position names a sweep (a parameter and
 * its range, `part-model/clearance.ts`); these rules step the part through
 * it and test its bodies at every state.
 *
 * - clash-motion: somewhere in its travel a body of the part overlaps
 *   another solid by more than the tolerance. One finding per pair, with the
 *   stretches of the travel it clashes over, the body, and the deepest it
 *   goes.
 * - clash-motion-near: it never clashes with that solid in any sweep, but
 *   comes closer than the clearance (or touches within the tolerance).
 * - clash-motion-self: two of the part's own bodies overlap somewhere in the
 *   travel by more than the self-clash tolerance (`self_clash_tolerance_in`,
 *   1/16 in. unless set: tighter than the model's, which thin links would
 *   pass through each other under).
 * - clash-motion-untested: what couldn't be checked, and why: a travel that
 *   can't be taken through here, a part with nothing this host can build, an
 *   obstacle whose pieces can't be read (said for that pair only), or a
 *   travel whose sampling bound can't be shown (its states are checked, the
 *   stretch between them isn't vouched for). Its own finding, so it never
 *   stands in for a clash another travel measured.
 *
 * Each body's solid and convex hull topology (face normals and crease edges)
 * are built once as drawn at `"medium"` detail, matching `partSweep(...,
 * "medium")`. A state is one proper rigid move per body composed with the
 * part's mount and world placement, so stepping builds neither a solid nor a
 * hull. Whole obstacles are skipped outside the travel's swept box, then per
 * body outside each body's swept box, then state by state whenever the body's
 * transformed box is further than the clearance. What an obstacle is, and its
 * clearance, are the clash rules' own (`obstaclesFor`), so a state tested
 * here reads as clash-hard and clash-soft read the part put there. Other
 * moving parts are tested as currently posed. A pair of moving parts is
 * read from both sides and the worse reading is the one measured finding
 * (`againstOthers`). Overlapping travel reach also gets a coverage finding
 * for simultaneous travel, since the measurements hold one part still.
 *
 * A part's travel reaches further than where it stands, so the two pair
 * rules say how far (`reach`): a check around something else (ids, or the
 * elements an edit changed) runs them on a parked part whose travel that
 * thing stands in. For a part the edit didn't change, only its pairs with
 * what the edit did change are measured.
 *
 * Sampling can miss what happens between two tested states. Every finding
 * carries `missedMm`: for part-against-obstacle findings, the largest
 * sampling bound among the part's bodies whose swept box reaches within the
 * obstacle's clearance; for self-clash, the sum of both bodies' bounds; null
 * when the sweep's bound can't be shown (`PartSweepResult.uncertified`).
 *
 * These rules are in the `motion` pack, which the `coordination` and `issue`
 * rulesets run and the check after every edit does not.
 */

const MM_PER_IN = 25.4;

type Sweep = NonNullable<NonNullable<PartTypeDefinition["positions"]>[number]["sweep"]>;
type RigidMat4 = SweepState["bodies"][number]["transform"];

const IDENTITY_MAT4: RigidMat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const EMPTY_AABB: Aabb = { min: p3(Infinity, Infinity, Infinity), max: p3(-Infinity, -Infinity, -Infinity) };
/** The reach of a travel that can't be taken through or vouched for: anywhere. */
const EVERYWHERE: Aabb = { min: p3(-Infinity, -Infinity, -Infinity), max: p3(Infinity, Infinity, Infinity) };

/** One other body (or one self-clash body pair) through one travel sweep. */
interface Track {
  readonly other: BodyRecord | null;
  /** A self-clash: the two body indices and ids of the part. */
  readonly bodies?: readonly [string, string];
  readonly bodyIdx?: readonly [number, number];
  /** Part-vs-obstacle: indices of bodies whose swept box comes within clearance of `other.box`. */
  readonly candidates?: readonly number[];
  readonly clearanceMm: number;
  /** Per state: the overlap depth (> 0), or minus the gap (<= 0), or null when the boxes were further apart than the clearance. */
  readonly signed: Array<number | null>;
  /** Per state: the body of the part that set that number. */
  readonly by: Array<string | null>;
  /** Why the other body's pieces couldn't be read here: the pair isn't measured, and that is said. */
  failed?: string;
  uncertainGap?: boolean;
  uncertainClash?: boolean;
}

interface SweepRun {
  readonly positionId: string;
  readonly positionName: string;
  readonly sweep: Sweep;
  readonly states: readonly SweepState[];
  readonly missedByBody: Readonly<Record<string, number>>;
  readonly bodyIds: readonly string[];
  readonly bodyNames: ReadonlyMap<string, string>;
  readonly box: Aabb;
  readonly tracks: readonly Track[];
  readonly self: readonly Track[];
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
}

const cache = new WeakMap<RuleContext, Map<string, SweepRun[]>>();
/** What couldn't be checked, and why: a part's own travels (no `other`), or one obstacle it couldn't read. */
interface Untested {
  readonly refine?: true;
  readonly why: string;
  readonly other?: BodyRecord;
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
  const cx = (b.min.x + b.max.x) / 2;
  const cy = (b.min.y + b.max.y) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const hx = (b.max.x - b.min.x) / 2;
  const hy = (b.max.y - b.min.y) / 2;
  const hz = (b.max.z - b.min.z) / 2;
  const tx = m[0] * cx + m[4] * cy + m[8] * cz + m[12];
  const ty = m[1] * cx + m[5] * cy + m[9] * cz + m[13];
  const tz = m[2] * cx + m[6] * cy + m[10] * cz + m[14];
  const ex = Math.abs(m[0]) * hx + Math.abs(m[4]) * hy + Math.abs(m[8]) * hz;
  const ey = Math.abs(m[1]) * hx + Math.abs(m[5]) * hy + Math.abs(m[9]) * hz;
  const ez = Math.abs(m[2]) * hx + Math.abs(m[6]) * hy + Math.abs(m[10]) * hz;
  return { min: p3(tx - ex, ty - ey, tz - ez), max: p3(tx + ex, ty + ey, tz + ez) };
}

/** A rest-frame convex piece moved by a proper rigid transform: points shift and turn, unit normals and crease edges only turn (no hull rebuild). */
function moveConvex(m: RigidMat4, c: Convex, local: RigidMat4, world: RigidMat4): Convex {
  const m0 = m[0], m1 = m[1], m2 = m[2];
  const m4 = m[4], m5 = m[5], m6 = m[6];
  const m8 = m[8], m9 = m[9], m10 = m[10];
  const m12 = m[12], m13 = m[13], m14 = m[14];
  // Match standing geometry: pose into Float32 in part coordinates, then place in model doubles.
  const points = sameMat4(local, IDENTITY_MAT4)
    ? c.points.map((p) => p3(m0 * p.x + m4 * p.y + m8 * p.z + m12, m1 * p.x + m5 * p.y + m9 * p.z + m13, m2 * p.x + m6 * p.y + m10 * p.z + m14))
    : c.points.map((p) => {
        const x = Math.fround(local[0] * p.x + local[4] * p.y + local[8] * p.z + local[12]);
        const y = Math.fround(local[1] * p.x + local[5] * p.y + local[9] * p.z + local[13]);
        const z = Math.fround(local[2] * p.x + local[6] * p.y + local[10] * p.z + local[14]);
        return p3(world[0] * x + world[4] * y + world[8] * z + world[12], world[1] * x + world[5] * y + world[9] * z + world[13], world[2] * x + world[6] * y + world[10] * z + world[14]);
      });
  const normals = c.normals.map((v) => p3(m0 * v.x + m4 * v.y + m8 * v.z, m1 * v.x + m5 * v.y + m9 * v.z, m2 * v.x + m6 * v.y + m10 * v.z));
  const edges = c.edges.map((v) => p3(m0 * v.x + m4 * v.y + m8 * v.z, m1 * v.x + m5 * v.y + m9 * v.z, m2 * v.x + m6 * v.y + m10 * v.z));
  return { points, normals, edges };
}

function partOf(ctx: RuleContext, el: BimElement): { part: PartInstance; def: PartTypeDefinition } | null {
  if (el.kind !== "part" || el.planned !== undefined) return null;
  const type = ctx.model.elements[el.typeId];
  if (type?.kind !== "part_type") return null;
  return { part: el, def: type.definition };
}

/** A box in a placed part's own frame, as a box in the model. */
function boxInModel(elements: RuleContext["model"]["elements"], part: PartInstance, min: readonly [number, number, number], max: readonly [number, number, number]): Aabb {
  return aabbOfPoints(partPointsInModel(elements, part, [min[0], min[1], min[2], max[0], min[1], min[2], min[0], max[1], min[2], max[0], max[1], min[2], min[0], min[1], max[2], max[0], min[1], max[2], min[0], max[1], max[2], max[0], max[1], max[2]]));
}

const reaches = new WeakMap<RuleContext, Map<string, Aabb | null>>();

/**
 * Everywhere a part's travel can meet something: the boxes its sweeps pass
 * through, grown by the widest clearance. Null for a part that doesn't
 * travel. A travel whose box holds only at its tested states
 * (`uncertified`) reaches as far as its rigid links can carry its bodies
 * (`PartSweepResult.reach`), so a check around anything in that reach runs
 * it and says what it couldn't check (`sweepsOf`), and a check further off
 * hears nothing of it. A travel that can't be taken through at all, or
 * whose links can't be bounded (an axis or a stop that moves, a slide with
 * no stops), could be anywhere: its reach is everywhere. Resolving only
 * (`partSweep`, kept per type and values): no solid is built to answer it.
 */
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
    const held = "refusedAt" in swept ? null : !swept.uncertified ? swept.bounds : swept.reach;
    if (!held) {
      out = EVERYWHERE;
      break;
    }
    const box = boxInModel(ctx.model.elements, found.part, held.min, held.max);
    out = out ? unionAabb(out, box) : box;
  }
  if (out) out = growAabb(out, clashReachMm(ctx));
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
  const body = ctx.body(el.id);
  // With no geometry engine the rules say they aren't available (`sweeps`), never that the travel is clear.
  if (!found || !partGeometryReady()) return out;
  const { part, def } = found;
  const why: Untested[] = [];
  for (const position of def.positions ?? []) {
    if (position.role !== "travel" || !position.sweep) continue;
    const name = position.name.toLowerCase();
    const hidden = def.model && isPartModel3(def.model) && def.model.features.some((f) =>
      "operation" in f && f.operation === "join" && "visibility" in f && f.visibility && !f.visibility.includes("medium"));
    if (hidden) why.push({ why: `${name} has solid features hidden at medium detail, so their travel wasn't checked` });
    for (const other of ctx.unavailableBodies()) {
      if (!other.elementId || other.elementId === el.id || ctx.joined(el.id, other.elementId)) continue;
      if (ctx.pairsFrom && !ctx.pairsFrom.has(el.id) && !ctx.pairsFrom.has(other.elementId)) continue;
      why.push({ why: `${name} can't be checked against ${otherName(ctx, other)}: ${other.unavailable}`, other });
    }
    // A placed part with no body here has nothing to step: why not is said, never read as a part with nothing in its way.
    const run = body ? runSweep(ctx, part, def, body, position.id, position.name, position.sweep) : unbuilt(def, part, position.sweep);
    if (typeof run === "string") why.push({ why: `${name} can't be checked for clashes: ${run}` });
    else if (run) {
      out.push(run);
      if (run.uncertified) why.push({ why: `${name} can't be vouched for between its tested states: ${run.uncertified}` });
      for (const t of run.tracks) if (t.failed && t.other) why.push({ why: `${name} can't be checked against ${otherName(ctx, t.other)}: ${t.failed}`, other: t.other });
      for (const t of run.tracks) {
        if (!t.other || !t.uncertainGap || t.failed) continue;
        const sampled = t.signed.some((v) => v !== null);
        if (sampled && (!t.uncertainClash || t.signed.some((v) => v !== null && v > ctx.config.tolerance_in * MM_PER_IN))) continue;
        const risk = sampled ? "may clash with" : "may cross the clearance to";
        why.push({ why: `${name} ${risk} ${otherName(ctx, t.other)} between tested states; give the sweep more steps`, other: t.other, refine: true });
      }
      const seenNames = new Set<string>();
      const repeatedNames = new Set<string>();
      for (const name of run.bodyNames.values()) {
        if (seenNames.has(name)) repeatedNames.add(name);
        seenNames.add(name);
      }
      for (const t of run.self) {
        if (!t.uncertainGap || !t.bodies) continue;
        const pair = t.bodies.map((id) => {
          const bodyName = run.bodyNames.get(id) ?? id;
          return repeatedNames.has(bodyName) ? `${bodyName} (${id})` : bodyName;
        }).join(" and ");
        why.push({ why: `${name} may bring its ${pair} through each other between tested states; give the sweep more steps`, refine: true });
      }
    }
  }
  // A check around other elements (ids, or what an edit changed) is never clear of a travel this part couldn't check: each
  // of them with a body in the travel's reach gets its own untested pair, so a filter by element keeps it.
  const own = why.find((u) => !u.other && !u.refine);
  const reach = own ? travelReach(ctx, el) : null;
  if (own && reach && body) {
    const covered = new Set(why.flatMap((u) => u.other ? [u.other.key] : []));
    for (const { other } of obstaclesFor(ctx, el, body, reach)) {
      if (ctx.pairsFrom && !ctx.pairsFrom.has(el.id) && (!other.elementId || !ctx.pairsFrom.has(other.elementId))) continue;
      if (!covered.has(other.key)) why.push({ why: `${own.why}, so ${otherName(ctx, other)} isn't shown clear of it`, other, ownFault: true });
    }
  }
  if (why.length > 0) {
    let byPart = untested.get(ctx);
    if (!byPart) untested.set(ctx, (byPart = new Map()));
    byPart.set(el.id, why);
  }
  return out;
}

/** Why a placed part with no body this host can build can't have its travel stepped. */
function unbuilt(def: PartTypeDefinition, part: PartInstance, sweep: Sweep): string {
  const swept = partSweep(def, part.values, sweep, "medium");
  if ("refusedAt" in swept) return swept.why;
  try {
    partBodyPieces(def, { ...part.values, [sweep.param]: sweep.from }, "medium");
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  return "it has no solid that can be built at medium detail";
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
function runSweep(ctx: RuleContext, part: PartInstance, def: PartTypeDefinition, body: BodyRecord, positionId: string, positionName: string, sweep: Sweep): SweepRun | string {
  // Resolve at "medium" detail to match `partBodyPieces(..., "medium")` so feature visibility can't disagree between bounds and solids.
  // A sweep the part can't make gives nothing to test: the commands that write a part's values refuse one, so here it is
  // a part stored before them or a body this host hasn't loaded, and it is said, never read as clear.
  const swept = partSweep(def, part.values, sweep, "medium");
  if ("refusedAt" in swept) return swept.why;
  let rest;
  try {
    rest = partBodyPieces(def, { ...part.values, [sweep.param]: sweep.from }, "medium");
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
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
  const missedByBody = Object.fromEntries(restBodies.map((b) => {
    const travel = swept.bounds.missedByBody[b.id] ?? 0;
    return [b.id, travel > 0 ? travel + 2 * b.roundoff : 0];
  }));

  // Per-body transform index lookup: map each body id to its slot in `state.bodies` (order is fixed across states).
  const bodySlotInState = restBodies.map((b) => swept.states[0]?.bodies.findIndex((x) => x.id === b.id) ?? -1);
  const bodyTransformAt = (state: SweepState, bi: number, rb: RestBody): RigidMat4 => {
    const slot = bodySlotInState[bi] ?? -1;
    const direct = slot >= 0 ? state.bodies[slot] : undefined;
    if (direct?.id === rb.id) return direct.transform;
    return state.bodies.find((x) => x.id === rb.id)?.transform ?? IDENTITY_MAT4;
  };

  // Precompute each body's swept world AABB across all states (grown by its sampling bound) for per-body culling.
  const bodySweptBoxes: Aabb[] = restBodies.map((rb, bi) => {
    if (rb.restBox.min.x > rb.restBox.max.x) return EMPTY_AABB;
    if (rb.stationary && !swept.bounds.missedByBody[rb.id]) return growAabb(boxOfRigid(mulRigid(worldOfPart, rb.firstTransform), rb.restBox), rb.roundoff);
    let u = EMPTY_AABB;
    for (let s = 0; s < n; s++) {
      const state = swept.states[s];
      if (!state) continue;
      const b = boxOfRigid(mulRigid(worldOfPart, bodyTransformAt(state, bi, rb)), rb.restBox);
      u = u === EMPTY_AABB ? b : unionAabb(u, b);
    }
    const missed = missedByBody[rb.id] ?? 0;
    return growAabb(u, missed + rb.roundoff);
  });

  // Use the represented geometry to find obstacles at sampled poses, including when rounding widens it.
  const box = bodySweptBoxes.reduce(unionAabb, EMPTY_AABB);
  const far = clashReachMm(ctx);
  // A part the edit didn't change is here for what did (`RuleDef.reach`): only its pairs with those can be new.
  const pairsFrom = ctx.pairsFrom !== null && !ctx.pairsFrom.has(part.id) ? ctx.pairsFrom : null;
  const obstacles = obstaclesFor(ctx, part, body, growAabb(box, far)).filter((o) => pairsFrom === null || (o.other.elementId !== null && pairsFrom.has(o.other.elementId)));

  // Only keep obstacle tracks and candidate bodies whose swept box can reach within the obstacle's clearance.
  const tracks: Track[] = [];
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
    tracks.push({ other: o.other, candidates, clearanceMm: o.clearanceMm, signed: new Array<number | null>(n).fill(null), by: new Array<string | null>(n).fill(null) });
  }

  const self: Track[] = [];
  for (let i = 0; i < restBodies.length; i++) {
    for (let j = i + 1; j < restBodies.length; j++) {
      const a = restBodies[i];
      const b = restBodies[j];
      const sa = bodySweptBoxes[i];
      const sb = bodySweptBoxes[j];
      if (!a || !b || !sa || !sb || boxGap(sa, sb) > 0) continue;
      self.push({ other: null, bodies: [a.id, b.id], bodyIdx: [i, j], clearanceMm: 0, signed: new Array<number | null>(n).fill(null), by: new Array<string | null>(n).fill(null) });
    }
  }

  // Stationary bodies build their world box and convex pieces at most once across the entire sweep.
  const fixedPosed = restBodies.map((rb) => {
    if (!rb.stationary) return null;
    const world = mulRigid(worldOfPart, rb.firstTransform);
    const fixedBox = growAabb(boxOfRigid(world, rb.restBox), rb.roundoff);
    let pieces: Convex[] | null = null;
    return {
      id: rb.id,
      box: fixedBox,
      roundoff: rb.roundoff,
      pieces: (): Convex[] => (pieces ??= rb.restConvexes.map((c) => moveConvex(world, c, rb.firstTransform, worldOfPart))),
    };
  });

  // Pairs of two stationary bodies only need one overlap test (broadcast across every state).
  const dynamicSelf: Track[] = [];
  for (const track of self) {
    const [ai, bi] = track.bodyIdx ?? [-1, -1];
    const fa = fixedPosed[ai];
    const fb = fixedPosed[bi];
    if (fa && fb && !(track.bodies ?? []).some((id) => swept.bounds.missedByBody[id])) {
      if (boxGap(fa.box, fb.box) <= 0) {
        const m = measurePair(fa.pieces(), fb.pieces(), 0, true);
        if (m.kind === "overlap") {
          track.signed.fill(m.depthMm);
          track.by.fill(fa.id);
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
    for (const track of tracks) for (const bi of track.candidates ?? []) activeBody[bi] = 1;
    for (const track of dynamicSelf) {
      const [ai, bi] = track.bodyIdx ?? [-1, -1];
      if (ai >= 0) activeBody[ai] = 1;
      if (bi >= 0) activeBody[bi] = 1;
    }

    const posed: Array<{ readonly id: string; readonly box: Aabb; readonly pieces: () => Convex[] } | null> = new Array(restBodies.length).fill(null);
    for (let s = 0; s < n; s++) {
      const state = swept.states[s];
      if (!state) continue;
      for (let bi = 0; bi < restBodies.length; bi++) {
        if (!activeBody[bi]) continue;
        const fixed = fixedPosed[bi];
        if (fixed) {
          posed[bi] = fixed;
          continue;
        }
        const rb = restBodies[bi];
        if (!rb) continue;
        const local = bodyTransformAt(state, bi, rb);
        const world = mulRigid(worldOfPart, local);
        let pieces: Convex[] | null = null;
        posed[bi] = {
          id: rb.id,
          box: growAabb(boxOfRigid(world, rb.restBox), rb.roundoff),
          pieces: (): Convex[] => (pieces ??= rb.restConvexes.map((c) => moveConvex(world, c, local, worldOfPart))),
        };
      }
      for (const track of tracks) {
        const other = track.other;
        if (!other || track.failed) continue;
        for (const bi of track.candidates ?? []) {
          const b = posed[bi];
          if (!b) continue;
          // Boxes farther apart than the clearance can't hold solids closer than it (overlapping boxes have gap 0 and must still be tested when clearance is 0).
          const bg = boxGap(b.box, other.box);
          const missed = missedByBody[b.id] ?? 0;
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
          if (missed > 0 && !track.uncertainClash && !swept.uncertified) {
            // A distance estimate from GJK is an upper bound. Its supporting plane gives the lower bound needed here.
            for (const piece of b.pieces()) for (const target of theirs) {
              const lower = Math.max(bg, distance(piece, target, true));
              if (lower < required) track.uncertainGap = true;
              if (lower < missed) track.uncertainClash = true;
            }
          }
          if (bg > 0 && bg >= track.clearanceMm) continue;
          const m = measurePair(b.pieces(), theirs, track.clearanceMm, true);
          const signed = m.kind === "overlap" ? m.depthMm : -m.gapMm;
          if (m.kind === "gap" && m.gapMm >= track.clearanceMm) continue;
          const was = track.signed[s];
          if (was === null || was === undefined || signed > was) {
            track.signed[s] = signed;
            track.by[s] = b.id;
          }
        }
      }
      for (const track of dynamicSelf) {
        const [ai, bi] = track.bodyIdx ?? [-1, -1];
        const a = posed[ai];
        const b = posed[bi];
        if (!a || !b) continue;
        const gap = boxGap(a.box, b.box);
        const relative = (missedByBody[a.id] ?? 0) + (missedByBody[b.id] ?? 0);
        if (relative > 0 && gap <= relative && !swept.uncertified) track.uncertainGap = true;
        if (gap > 0) continue;
        const m = measurePair(a.pieces(), b.pieces(), 0, true);
        if (m.kind !== "overlap") continue;
        track.signed[s] = m.depthMm;
        track.by[s] = a.id;
      }
    }
  }

  const selfTolerance = ctx.config.self_clash_tolerance_in * MM_PER_IN;
  for (const track of self) {
    if (!track.uncertainGap || !track.bodyIdx) continue;
    const a = restBodies[track.bodyIdx[0]]!;
    const b = restBodies[track.bodyIdx[1]]!;
    const ab = swept.bounds.byBody[a.id];
    const bb = swept.bounds.byBody[b.id];
    if (track.signed.some((v) => v !== null && v > selfTolerance) ||
        (ab && bb && boxesClearAtTolerance(ab, bb, selfTolerance)) ||
        hingeClear(def, part.values, swept.states, a, b, selfTolerance - a.roundoff - b.roundoff)) track.uncertainGap = false;
  }

  return {
    positionId,
    positionName,
    sweep,
    states: swept.states,
    missedByBody,
    bodyIds: restBodies.map((b) => b.id),
    bodyNames: new Map(restBodies.map((b) => [b.id, b.name])),
    box,
    tracks,
    self,
    uncertified: swept.uncertified ?? null,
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
function measured(ctx: RuleContext, run: SweepRun, def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>>, track: Track): Measured | null {
  // Two bodies of one part answer to the self-clash tolerance: the model's own would let thin links pass through each other.
  const tol = (track.bodies ? ctx.config.self_clash_tolerance_in : ctx.config.tolerance_in) * MM_PER_IN;
  const hard = (s: number): boolean => (track.signed[s] ?? -Infinity) > tol;
  const close = (s: number): boolean => track.signed[s] !== null && track.signed[s] !== undefined && !hard(s);
  const clashes = intervals(run, def, values, hard);
  const near = track.bodies ? [] : intervals(run, def, values, close);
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
  const bodyId = (at !== null ? track.by[at] : null) ?? track.bodies?.[0] ?? "";
  // Against something still, the largest sampling bound among all bodies whose swept box reaches the obstacle's clearance
  // (so a still or slower body can't mask a faster one that also swept the same obstacle); two bodies of the part can each be off by its own.
  let missedMm: number | null;
  if (run.uncertified) missedMm = null;
  else if (track.bodies) {
    missedMm = (run.missedByBody[track.bodies[0]] ?? 0) + (run.missedByBody[track.bodies[1]] ?? 0);
  } else {
    missedMm = run.missedByBody[bodyId] ?? 0;
    for (const bi of track.candidates ?? []) {
      const id = run.bodyIds[bi];
      if (id !== undefined) missedMm = Math.max(missedMm, run.missedByBody[id] ?? 0);
    }
  }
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
      ...(track.bodies ? { otherBodyId: track.bodies[1] } : {}),
      depthMm: deepest,
      depthAt: valueAt(deepestAt),
      gapMm: gap,
      gapAt: valueAt(gapAt),
      missedMm,
    },
    bodyName: run.bodyNames.get(bodyId) ?? bodyId,
    ...(track.bodies ? { otherBodyName: run.bodyNames.get(track.bodies[1]) ?? track.bodies[1] } : {}),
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
  readonly track: Track;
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
      if (!track.other || track.failed) continue;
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
  const a = ctx.name(el.id);
  let worst: { run: SweepRun; m: Measured } | null = null;
  const pairs = new Set<string>();
  const runs = sweepsOf(ctx, el);
  for (const run of runs) {
    for (const track of run.self) {
      const m = measured(ctx, run, found.def, found.part.values, track);
      if (!m || m.motion.clashes.length === 0) continue;
      if (track.bodies) pairs.add(`${track.bodies[0]}|${track.bodies[1]}`);
      if (!worst || m.motion.depthMm > worst.m.motion.depthMm) worst = { run, m };
    }
  }
  if (!worst) return;
  const { run, m } = worst;
  const more = pairs.size > 1 ? ` (and ${pairs.size - 1} more pair${pairs.size > 2 ? "s" : ""} of its bodies)` : "";
  emit(ctx, "clash-motion-self", "error", el, run, null, m, `${a}'s ${m.bodyName} passes ${fineInches(m.motion.depthMm)} into its own ${m.otherBodyName ?? ""} in its ${run.positionName.toLowerCase()}, ${m.spans}${more}`, `change the part type so the two bodies clear each other through the travel`);
}

/** What couldn't be checked of a part's travel: its own travels in one finding, each obstacle it couldn't read in one for that pair. */
function untestedOf(ctx: RuleContext, el: BimElement): void {
  if (!partOf(ctx, el)) return;
  const a = ctx.name(el.id);
  const own = ctx.body(el.id);
  const c = own ? { x: (own.box.min.x + own.box.max.x) / 2, y: (own.box.min.y + own.box.max.y) / 2, z: (own.box.min.z + own.box.max.z) / 2 } : el.kind === "part" ? { ...el.position, z: levelElevation(ctx.model.elements, el.levelId) + el.offsetMm } : { x: 0, y: 0, z: 0 };
  const at = { level: ctx.levelNameOf(el), x_ft: feet(c.x), y_ft: feet(c.y), z_ft: feet(c.z) };
  for (const other of overlappingTravels(ctx, el)) {
    const ids = [el.id, other].sort();
    const names = ids.map((id) => ctx.name(id)).join(" and ");
    ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: ids, at,
      message: `${names} have overlapping swept reach; their simultaneous travel was not checked`,
      fix: { tool: "bim_move_elements", hint: "Separate the two swept spaces or check their travel together." } });
  }
  // An edited obstacle of unknown extent can be in any travel, even when the edit's scope is just its anchor.
  const missing = ctx.body(el.id)?.unavailable;
  if (missing && ctx.changed.has(el.id)) {
    for (const mover of elementsOfKind(ctx.model.elements, "part")) {
      if (mover.id === el.id || ctx.joined(mover.id, el.id) || !partOf(ctx, mover)?.def.positions?.some((p) => p.role === "travel" && p.sweep)) continue;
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
    const reasons = [...new Set(mine.map((u) => u.why))];
    ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: [el.id], at, message: `${a}'s ${reasons.join(". ")}`, fix: mine[0].refine ? refineSweep : { tool: "bim_set_parameters", hint: clip(`give ${a} values its travel can be taken through, or load what it is drawn from`, 120) } });
  }
  for (const u of all) {
    if (!u.other) continue;
    ctx.emit({ rule: "clash-motion-untested", severity: "warning", elementIds: u.other.elementId ? [el.id, u.other.elementId] : [el.id], ...(u.other.linked ? { linked: [u.other.linked] } : {}), at, message: clip(`${a}'s ${u.why}`), fix: u.refine ? refineSweep : u.ownFault ? { tool: "bim_set_parameters", hint: clip(`give ${a} values its travel can be taken through, or load what it is drawn from`, 120) } : { tool: "bim_move_elements", hint: clip(`load what ${otherName(ctx, u.other)} is drawn from, then check again`, 120) } });
  }
}

const sweeps = (ctx: { readonly model: RuleContext["model"] }): string | null => {
  for (const el of elementsOfKind(ctx.model.elements, "part_type")) {
    if (!el.definition.positions?.some((p) => p.role === "travel" && p.sweep)) continue;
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
