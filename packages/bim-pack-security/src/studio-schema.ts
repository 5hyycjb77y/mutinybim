import { z } from "zod";
import { buildPlan, dot, encloses, EPS, GeometryError, minus, move, near, onSegment, sameRing, simple, unit, type Point } from "./studio-plan";
export const studioId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
export const point = z.tuple([z.number().min(-1_000_000).max(1_000_000), z.number().min(-1_000_000).max(1_000_000)]);
const ring = z.array(point).min(3).max(2048).refine(simple, "A polygon must be simple and have positive area magnitude.");
const name = z.string().min(1),
  positive = z.number().positive(),
  id = studioId;
const level = z.strictObject({
  id,
  name,
  elevation: z.number(),
  wallHeight: positive,
  slabHeight: positive
}).refine(l => l.slabHeight >= l.wallHeight, "Slab height must reach wall height.");
const wall = z.strictObject({
  id,
  a: point,
  b: point,
  thickness: positive,
  level: id,
  exterior: z.boolean(),
  evidence: z.literal("authored")
});
const leaf = z.strictObject({
  hinge: point,
  closed: point,
  open: point.nullable(),
  width: positive
});
const opening = z.strictObject({
  id,
  name,
  tag: z.string(),
  kind: z.enum(["door", "pair", "slider", "window", "opening"]),
  at: point,
  wall: id,
  level: id,
  width: positive,
  leaf: z.number().nonnegative().nullable().optional(),
  leafWidths: z.array(positive).length(2).optional(),
  pair: z.boolean(),
  ext: z.boolean(),
  hinge: z.enum(["a", "b", "both", "none"]),
  rooms: z.tuple([id.nullable(), id.nullable()]),
  room: id.nullable(),
  swingInto: id.nullable().optional(),
  swingSide: z.enum(["left", "right"]).optional(),
  tangent: point,
  normal: point.nullable(),
  jambs: z.tuple([point, point]),
  leaves: z.array(leaf).max(2),
  headHeight: positive,
  sillHeight: z.number().nonnegative()
});
const shape = z.strictObject({
  schema: z.literal("studio.building.v1"),
  name,
  frame: z.literal("metres:+x-east,+y-south"),
  site: ring,
  masses: z.array(z.strictObject({
    id,
    name,
    pts: ring,
    h: positive,
    level: id
  })).min(1),
  levels: z.array(level).length(1),
  rooms: z.array(z.strictObject({
    id,
    name,
    pts: ring,
    zone: z.null(),
    level: id
  })).min(1),
  walls: z.array(wall).min(3),
  openings: z.array(opening),
  provenance: z.strictObject({
    reading: z.null(),
    inferred: z.array(name),
    source: name,
    notes: z.array(name).optional()
  })
});
export type StudioBuilding = z.output<typeof shape>;
export type StudioOpening = StudioBuilding["openings"][number];
export function leafGeometry(jambs: [Point, Point], tangent: Point, normal: Point | null, widths: number[], hinge: StudioOpening["hinge"]) {
  return widths.map((width, i) => {
    const side = i === 1 || hinge === "b" ? 1 : 0,
      at = jambs[side];
    return {
      width,
      hinge: at,
      closed: move(at, tangent, side === 1 ? -width : width),
      open: normal ? move(at, normal, width) : null
    };
  });
}
function expectedRingOrder(rows: {
  pts: Point[];
}[], rings: Point[][]) {
  if (rows.length !== rings.length) throw new GeometryError("Document must include every traced boundary or face.");
  const indices = rows.map(r => rings.findIndex(p => sameRing(r.pts, p)));
  if (indices.includes(-1) || new Set(indices).size !== indices.length) throw new GeometryError("Ambiguous or unmatched planar face.");
  return indices;
}
function validate(doc: StudioBuilding) {
  const l = doc.levels[0]!;
  const rows = [...doc.walls, ...doc.masses, ...doc.rooms, ...doc.openings];
  if (rows.some(r => r.level !== l.id) || new Set([l.id, ...rows.map(r => r.id)]).size !== rows.length + 1) throw new GeometryError("All collection ids must be unique and refer to the single level.");
  const plan = buildPlan(doc.walls);
  if (plan.edges.length !== doc.walls.length) throw new GeometryError("Document contains unresolved wall intersections or duplicates.");
  expectedRingOrder(doc.masses, plan.masses);
  const faces = expectedRingOrder(doc.rooms, plan.faces);
  if (doc.masses.some(m => !encloses(doc.site, m.pts) || Math.abs(m.h - l.slabHeight) > EPS)) throw new GeometryError("Mass must fit its site and level height.");
  const edges = new Map(plan.edges.map(e => [e.id, e]));
  if (doc.walls.some(w => edges.get(w.id)?.exterior !== w.exterior)) throw new GeometryError("Exterior flags must agree with the boundary.");
  const occupied = new Map<string, [number, number][]>();
  for (const op of doc.openings) {
    const e = edges.get(op.wall);
    if (!e || op.ext !== e.exterior) throw new GeometryError("Opening requires a matching host and exterior flag.");
    const tangent = unit(e.a, e.b),
      left: Point = [-tangent[1], tangent[0]];
    const actualRooms = [e.left, e.right].map(f => f === undefined ? null : doc.rooms[faces.indexOf(f)]!.id);
    if (JSON.stringify(actualRooms) !== JSON.stringify(op.rooms) || op.room !== null && !actualRooms.includes(op.room)) throw new GeometryError("Opening rooms must belong to its host.");
    if (op.swingInto !== undefined) {
      const target = actualRooms.indexOf(op.swingInto);
      if (target < 0 || actualRooms[0] === actualRooms[1] || op.swingSide !== (target === 0 ? "left" : "right")) throw new GeometryError("Opening swing must agree with its adjacent room or exterior.");
    }
    const normal = op.swingSide === undefined ? null : move([0, 0], left, op.swingSide === "left" ? 1 : -1);
    if (!near(tangent, op.tangent) || (normal === null ? op.normal !== null : !op.normal || !near(normal, op.normal))) throw new GeometryError("Invalid opening tangent or normal.");
    const jambs: [Point, Point] = [move(op.at, tangent, -op.width / 2), move(op.at, tangent, op.width / 2)];
    if (jambs.some((p, i) => !onSegment(p, e.a, e.b) || !near(p, op.jambs[i]!))) throw new GeometryError("Opening must fit its resolved split host.");
    const lo = dot(minus(jambs[0], e.a), tangent),
      hi = lo + op.width;
    const spans = occupied.get(e.id) ?? [];
    if (spans.some(([a, b]) => Math.min(b, hi) - Math.max(a, lo) > EPS)) throw new GeometryError("Sibling openings overlap.");
    spans.push([lo, hi]);
    occupied.set(e.id, spans);
    const count = op.kind === "door" ? 1 : op.kind === "pair" ? 2 : 0;
    const widths = op.leafWidths ?? op.leaves.map(leaf => leaf.width);
    const handed = count === 0 ? op.hinge === "none" : count === 2 ? op.hinge === "both" : op.hinge === "a" || op.hinge === "b";
    if (!handed || op.leaves.length !== count || widths.length !== count || op.pair !== (count === 2)) throw new GeometryError("Opening kind, hinge and leaf count must agree.");
    if (count === 0 && (op.normal !== null || op.swingInto !== undefined)) throw new GeometryError("Non-hinged openings cannot have a swing direction.");
    if (count > 0 && (op.leaf == null || Math.abs(op.leaf - widths[0]!) > EPS || Math.abs(widths.reduce((a,b)=>a+b,0)-op.width)>EPS)) throw new GeometryError("Opening leaf widths must span its clear width.");
    const leaves = leafGeometry(jambs, tangent, normal, widths, op.hinge);
    if (leaves.some((leaf, i) => {
      const other = op.leaves[i]!;
      return Math.abs(leaf.width - other.width) > EPS || !near(leaf.hinge, other.hinge) || !near(leaf.closed, other.closed) || (leaf.open === null ? other.open !== null : !other.open || !near(leaf.open, other.open));
    })) throw new GeometryError("Leaf geometry must agree with jambs, tangent and normal.");
    if (op.headHeight <= op.sillHeight || op.headHeight > l.wallHeight + EPS) throw new GeometryError("Opening heights exceed the host level or have no clear height.");
  }
}
/** Public authored-contract mirror. The external consumer is an independent check. */
export const studioBuildingSchema = shape.superRefine((doc, ctx) => {
  try {
    validate(doc);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      message: error instanceof Error ? error.message : "Invalid planar geometry."
    });
  }
});
