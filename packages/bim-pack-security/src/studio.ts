import { elementTypeValue, OPENING_SILL_KEY, type Level, type Opening, type Room, type Vec2, type Wall } from "@permitzip/bim-kernel";
import type { ModelState, PackReadDef } from "@permitzip/bim-pack/runtime";
import { qty, to } from "@permitzip/bim-units";
import { z } from "zod";
import { buildPlan, cmp, derivedId, dot, EPS, GeometryError, move, near, onSegment, sameRing, unit, type Point } from "./studio-plan";
import { leafGeometry, point, studioBuildingSchema, studioId, type StudioBuilding, type StudioOpening } from "./studio-schema";
const positive = z.number().positive();
const details = z.strictObject({
  hinge: z.enum(["left", "right", "both"]).optional(),
  leafWidthsMm: z.array(positive).min(1).max(2).optional(),
  swingInto: studioId.nullable().optional(),
  swingSide: z.enum(["left", "right"]).optional()
});
const optionsSchema = z.strictObject({
  sourceY: z.enum(["north", "south"]),
  inferredHeightMm: positive.optional(),
  wallHeightMm: positive.optional(),
  slabHeightMm: positive.optional(),
  siteMm: z.array(point).min(3).optional(),
  siteMarginM: positive.optional(),
  openingDetails: z.record(studioId, details).optional(),
  name: z.string().min(1).optional(),
  source: z.string().min(1).optional()
});
export type StudioOptions = z.input<typeof optionsSchema>;
type Input = Pick<ModelState, "modelId" | "elements">;
function metres(mm: number): number {
  if (!Number.isFinite(mm)) throw new GeometryError("A geometry dimension must be finite.");
  return mm === 0 ? 0 : to(qty("length", mm, "mm"), "m");
}
function assertOnLevel(el: Wall | Room | Opening, level: Level) {
  const p = el.placement,
    partition = el.partition?.level;
  if ("levelId" in el && el.levelId !== undefined && el.levelId !== level.id || partition && partition !== "*" && partition !== level.name && partition !== level.id || p && (p.levelId !== level.id || "topLevelId" in p && p.topLevelId && p.topLevelId !== level.id)) {
    throw new GeometryError("Geometry refers to another level.");
  }
}
function inferredSite(masses: Point[][], margin: number): Point[] {
  const pts = masses.flat(),
    xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]);
  const a = Math.min(...xs) - margin,
    b = Math.max(...xs) + margin,
    c = Math.min(...ys) - margin,
    d = Math.max(...ys) + margin;
  return [[a, c], [b, c], [b, d], [a, d]];
}
function handOf(value: unknown): "left" | "right" | "both" | null {
  if (value === "SINGLE_SWING_LEFT") return "left";
  if (value === "SINGLE_SWING_RIGHT") return "right";
  if (value === "DOUBLE_DOOR_SINGLE_SWING") return "both";
  if (value === undefined || value === null || value === "NOTDEFINED") return null;
  throw new GeometryError("Unsupported authored door operation.");
}
export function serializeStudioBuilding(model: Input, options: StudioOptions): StudioBuilding {
  const opt = optionsSchema.parse(options),
    inferred: string[] = [];
  const elements = Object.values(model.elements).sort((a, b) => cmp(a.id, b.id));
  const levels = elements.filter(el => el.kind === "level");
  if (levels.length !== 1) throw new GeometryError("Studio export requires exactly one level.");
  const level = levels[0]!,
    name = opt.name ?? model.modelId;
  const xy = (p: Vec2): Point => [metres(p.x), metres(opt.sourceY === "north" ? -p.y : p.y)];
  const walls = elements.filter(el => el.kind === "wall"),
    rooms = elements.filter(el => el.kind === "room"),
    openings = elements.filter(el => el.kind === "opening");
  for (const el of [...walls, ...rooms, ...openings]) {
    studioId.parse(el.id);
    assertOnLevel(el, level);
  }
  studioId.parse(level.id);
  if (Object.keys(opt.openingDetails ?? {}).some(key => !openings.some(o => o.id === key))) throw new GeometryError("Opening details reference missing geometry.");
  const modeledHeights = walls.map(w => w.height).filter(h => h !== undefined);
  const heightMm = opt.wallHeightMm ?? modeledHeights[0] ?? opt.inferredHeightMm ?? 3000;
  if (heightMm === undefined || !Number.isFinite(heightMm) || heightMm <= 0 || modeledHeights.some(h => Math.abs(metres(h - heightMm)) > EPS)) {
    throw new GeometryError("Walls need a single positive level height.");
  }
  if (walls.some(w => w.height === undefined)) inferred.push("levels[0].wallHeight");
  const wallHeight = metres(heightMm),
    slabHeight = metres(opt.slabHeightMm ?? 3600);
  if (opt.slabHeightMm === undefined) inferred.push("levels[0].slabHeight");
  const segments = walls.map(w => {
    const p = w.placement;
    if (w.bodyProfile?.length || p && (p.kind !== "line" || p.startOffsetMm !== 0 || p.endOffsetMm !== 0 || p.rollDeg)) {
      throw new GeometryError("Export requires straight level-based walls of constant height.");
    }
    return {
      id: w.id,
      a: xy(w.start),
      b: xy(w.end),
      thickness: metres(w.thickness)
    };
  });
  const ids=new Set<string>([level.id,...walls.map(w=>w.id),...rooms.map(r=>r.id),...openings.map(o=>o.id)]);
  const plan = buildPlan(segments,ids);
  const traced = plan.faces.map((pts, i) => ({
    id: derivedId(ids,"face",i+1),
    name: "Face " + (i + 1),
    pts,
    zone: null,
    level: level.id
  }));
  const matched = new Set<number>();
  for (const r of rooms) {
    const p = r.placement;
    if (p && (p.kind !== "area" || p.holes?.length || p.slope?.rise || p.offsetMm !== 0)) throw new GeometryError("Room holes, slopes and vertical offsets cannot be represented.");
    const ring = (p?.outline ?? r.outline).map(xy);
    const matches = plan.faces.flatMap((face, i) => sameRing(face, ring) ? [i] : []);
    if (matches.length !== 1 || matched.has(matches[0]!)) throw new GeometryError("Room does not match one unambiguous whole bounded face.");
    const index = matches[0]!;
    matched.add(index);
    traced[index] = {
      ...traced[index]!,
      id: r.id,
      name: r.name || r.number || r.id
    };
  }
  if (matched.size !== traced.length) inferred.push("Unnamed rooms are bounded faces traced from the authored walls.");
  const site = opt.siteMm?.map(([x, y]) => xy({
    x,
    y
  })) ?? inferredSite(plan.masses, opt.siteMarginM ?? 10);
  if (!opt.siteMm) inferred.push("site");
  const docOpenings: StudioOpening[] = openings.map((o, openingIndex) => {
    const prefix="openings["+openingIndex+"]";
    const parent = segments.find(s => s.id === o.hostId),
      opts = opt.openingDetails?.[o.id] ?? {};
    if (!parent) throw new GeometryError("Opening requires a modeled wall host.");
    const parentDir = unit(parent.a, parent.b),
      at = xy(o.position),
      width = metres(o.width);
    if (!near(move(parent.a, parentDir, metres(o.offset)), at)) throw new GeometryError("Opening position and authored host offset disagree.");
    const ends = [move(at, parentDir, -width / 2), move(at, parentDir, width / 2)];
    const hosts = plan.aliases.get(parent.id)!.filter(host => ends.every(p => onSegment(p, host.a, host.b)));
    if (hosts.length !== 1) throw new GeometryError("Opening must fit exactly one split host.");
    const e = hosts[0]!,
      tangent = unit(e.a, e.b),
      reversed = dot(tangent, parentDir) < 0;
    const adj: [string | null, string | null] = [e.left === undefined ? null : traced[e.left]!.id, e.right === undefined ? null : traced[e.right]!.id];
    const operation=elementTypeValue(model.elements,o,"architecture.door_operation");
    const isSlider=o.openingType==="slider" || (o.openingType==="door" && typeof operation==="string" && ["SLIDING_TO_LEFT","SLIDING_TO_RIGHT","DOUBLE_DOOR_SLIDING"].includes(operation));
    let hinge=opts.hinge ?? (o.openingType==="pair" ? "both" : o.openingType==="door" && !isSlider ? handOf(operation) : null);
    if (reversed && hinge && hinge !== "both") hinge = hinge === "left" ? "right" : "left";
    if (!["door", "pair", "window", "opening", "slider"].includes(o.openingType) || hinge && (isSlider || !["door","pair"].includes(o.openingType)) || (o.openingType==="pair" && hinge!=="both")) throw new GeometryError("Unsupported or ambiguous opening kind.");
    if (o.openingType === "door" && !isSlider && hinge === null) throw new GeometryError("Door operation or explicit fixture handing is required.");
    const pair = hinge === "both",
      count = pair ? 2 : hinge ? 1 : 0;
    const widths = opts.leafWidthsMm?.map(metres) ?? Array<number>(count).fill(width / (count || 1));
    if (reversed) widths.reverse();
    if (widths.length!==count) throw new GeometryError("Leaf widths must match the declared opening kind.");
    if (pair && !opts.leafWidthsMm) inferred.push(prefix+".leafWidths");
    let swingSide = opts.swingSide;
    if (swingSide && opt.sourceY === "north" !== reversed) swingSide = swingSide === "left" ? "right" : "left";
    const swingInto = opts.swingInto;
    if (swingInto!==undefined) {
      const i=adj.indexOf(swingInto);
      if (i<0 || adj[0]===adj[1]) throw new GeometryError("Swing destination must resolve to one adjacent room or exterior.");
      const chosen = i === 0 ? "left" : "right";
      if (swingSide && swingSide !== chosen) throw new GeometryError("Swing side conflicts with destination.");
      swingSide = chosen;
    }
    const normal = swingSide ? move([0, 0], [-tangent[1], tangent[0]], swingSide === "left" ? 1 : -1) : null;
    const jambs: [Point, Point] = [move(at, tangent, -width / 2), move(at, tangent, width / 2)];
    const sill = elementTypeValue(model.elements, o, OPENING_SILL_KEY);
    if (sill != null && typeof sill !== "number") throw new GeometryError("Opening sill height must be numeric.");
    if (sill == null) inferred.push(prefix+".sillHeight");
    const sillHeight=metres(sill ?? (o.openingType==="window" ? 900 : 0)), clear=o.height ?? opt.inferredHeightMm;
    const headHeight=clear===undefined ? Math.min(2.1,wallHeight) : sillHeight+metres(clear);
    if (o.height === undefined) inferred.push(prefix+".headHeight");
    const jambHinge=hinge==="left" ? "a" : hinge==="right" ? "b" : hinge ?? "none";
    return {
      id: o.id,
      name: o.mark || o.id,
      tag: o.mark,
      kind: pair ? "pair" : hinge ? "door" : isSlider ? "slider" : o.openingType === "window" ? "window" : "opening",
      at,
      wall: e.id,
      level: level.id,
      width,
      ...(count > 0 && {leaf:widths[0]!}),
      ...(pair && {leafWidths:widths}),
      pair,
      ext: e.exterior,
      hinge: jambHinge,
      rooms: adj,
      room: swingInto ?? adj[0] ?? adj[1],
      ...(swingInto!==undefined && {
        swingInto
      }),
      ...(swingSide && {
        swingSide
      }),
      tangent,
      normal,
      jambs,
      leaves: leafGeometry(jambs, tangent, normal, widths, jambHinge),
      headHeight,
      sillHeight
    };
  });
  return studioBuildingSchema.parse({
    schema: "studio.building.v1",
    name,
    frame: "metres:+x-east,+y-south",
    site,
    masses: plan.masses.map((pts, i) => ({
      id: derivedId(ids,"mass",i+1),
      name: "Mass " + (i + 1),
      pts,
      h: slabHeight,
      level: level.id
    })),
    levels: [{
      id: level.id,
      name: level.name,
      elevation: metres(level.elevationMm),
      wallHeight,
      slabHeight
    }],
    rooms: traced,
    walls: plan.edges.map(({
      id,
      a,
      b,
      thickness,
      exterior
    }) => ({
      id,
      a,
      b,
      thickness,
      level: level.id,
      exterior,
      evidence: "authored"
    })),
    openings: docOpenings,
    provenance: {
      reading: null,
      inferred,
      source: opt.source ?? "mutinybim:@permitzip/bim-pack-security"
    }
  });
}
export const studioRead: PackReadDef = {
  id: "security.studio_building",
  label: "Synthetic Studio geometry",
  run(model, input) {
    const options = optionsSchema.safeParse(input);
    if (!options.success) return {
      refused: "Invalid Studio fixture options or source frame."
    };
    try {
      return serializeStudioBuilding(model, options.data);
    } catch (err) {
      if (err instanceof GeometryError || err instanceof z.ZodError) return {
        refused: err.message
      };
      throw err;
    }
  }
};
