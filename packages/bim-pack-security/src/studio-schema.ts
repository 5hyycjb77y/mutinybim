import { z } from "zod";

const id = z.string().min(1);
const point = z.tuple([z.number(), z.number()]);
const ring = z.array(point).min(3).refine(vertices => {
  let twiceArea = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    twiceArea += a[0] * b[1] - b[0] * a[1];
  }
  return Number.isFinite(twiceArea) && twiceArea !== 0;
}, "A room ring needs nonzero area.");
const positive = z.number().positive();
const height = z.discriminatedUnion("source", [
  z.strictObject({ m: positive, source: z.literal("model") }),
  z.strictObject({ m: positive, source: z.literal("inferred"), basis: z.literal("caller_fixture_height") }),
]);
const wall = z.strictObject({ id, start: point, end: point, baseM: z.number(), thicknessM: positive, height })
  .refine(w => w.start[0] !== w.end[0] || w.start[1] !== w.end[1], "A wall needs distinct endpoints.");
const opening = z.strictObject({
  id, hostId: id, type: id, position: point, widthM: positive, height, sillM: z.number().nonnegative().optional(),
});
const room = z.strictObject({ id, outline: ring, holes: z.array(ring), baseM: z.number(), height });

/** Geometry-only local profile for exercising the studio.building.v1 interchange. */
export const studioBuildingSchema = z.strictObject({
  schema: z.literal("studio.building.v1"), units: z.literal("m"),
  axes: z.strictObject({ x: z.literal("east"), y: z.literal("south"), z: z.literal("up") }),
  id, level: z.strictObject({ id, elevationM: z.number() }),
  walls: z.array(wall), openings: z.array(opening), rooms: z.array(room),
}).superRefine((document, ctx) => {
  const ids = new Set<string>([document.level.id]);
  for (const row of [...document.walls, ...document.openings, ...document.rooms]) {
    if (ids.has(row.id)) ctx.addIssue({ code: "custom", message: "Geometry ids must be unique." });
    ids.add(row.id);
  }
  const walls = new Set(document.walls.map(row => row.id));
  if (document.openings.some(row => !walls.has(row.hostId))) {
    ctx.addIssue({ code: "custom", message: "An opening needs a wall host in the exported geometry." });
  }
});
export type StudioBuilding = z.output<typeof studioBuildingSchema>;
