import { elementTypeValue, OPENING_SILL_KEY, type Level, type Opening, type Room, type Vec2, type Wall } from "@permitzip/bim-kernel";
import type { ModelState, PackReadDef } from "@permitzip/bim-pack/runtime";
import { qty, to } from "@permitzip/bim-units";
import { z } from "zod";
import { studioBuildingSchema, type StudioBuilding } from "./studio-schema";

const optionsSchema = z.strictObject({ sourceY: z.enum(["north", "south"]), inferredHeightMm: z.number().positive().optional() });
export type StudioOptions = z.input<typeof optionsSchema>;
class GeometryError extends Error {}

function metres(mm: number): number {
  if (!Number.isFinite(mm)) throw new GeometryError("A geometry dimension must be finite.");
  return mm === 0 ? 0 : to(qty("length", mm, "mm"), "m");
}

function heightOf(mm: number | undefined, fallback: number | undefined): StudioBuilding["walls"][number]["height"] {
  if (mm !== undefined) return { m: metres(mm), source: "model" };
  if (fallback === undefined) throw new GeometryError("Supply an explicit fixture height for geometry without a modeled height.");
  return { m: metres(fallback), source: "inferred", basis: "caller_fixture_height" };
}

function assertOnLevel(element: Wall | Room | Opening, level: Level): void {
  const partition = element.partition?.level;
  const placement = element.placement;
  if (("levelId" in element && element.levelId !== undefined && element.levelId !== level.id)
    || (partition && partition !== "*" && partition !== level.name && partition !== level.id)
    || (placement && placement.levelId !== level.id)
    || (placement && "topLevelId" in placement && placement.topLevelId && placement.topLevelId !== level.id)) {
    throw new GeometryError("Geometry refers to a level outside the single exported level.");
  }
}

/** Projects only the explicitly supported geometry. Coordinates enter this
 * function as MutinyBIM millimetres. The world-to-Studio Y transform lives here.
 */
export function serializeStudioBuilding(model: Pick<ModelState, "modelId" | "elements">, options: StudioOptions): StudioBuilding {
  const { sourceY, inferredHeightMm } = optionsSchema.parse(options);
  const elements = Object.values(model.elements).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const levels = elements.filter(el => el.kind === "level");
  if (levels.length !== 1) throw new GeometryError("Studio geometry requires exactly one level.");
  const level = levels[0]!;
  const xy = (p: Vec2): [number, number] => [metres(p.x), metres(sourceY === "north" ? -p.y : p.y)];
  const walls: StudioBuilding["walls"] = [];
  const openings: StudioBuilding["openings"] = [];
  const rooms: StudioBuilding["rooms"] = [];
  for (const el of elements) {
    if (el.kind !== "wall" && el.kind !== "room" && el.kind !== "opening") continue;
    assertOnLevel(el, level);
    const p = el.placement;
    switch (el.kind) {
      case "wall": {
        if (el.bodyProfile?.length || (p && (p.kind !== "line" || p.startOffsetMm !== p.endOffsetMm || p.rollDeg))) {
          throw new GeometryError("The local profile requires a straight wall with a constant base and height.");
        }
        walls.push({
          id: el.id, start: xy(el.start), end: xy(el.end), baseM: metres(level.elevationMm + (p?.startOffsetMm ?? 0)),
          thicknessM: metres(el.thickness), height: heightOf(el.height, inferredHeightMm),
        });
        break;
      }
      case "opening": {
        const sill = elementTypeValue(model.elements, el, OPENING_SILL_KEY);
        if (sill !== undefined && sill !== null && typeof sill !== "number") throw new GeometryError("A modeled sill needs a numeric height.");
        openings.push({
          id: el.id, type: el.openingType, hostId: el.hostId, position: xy(el.position),
          widthM: metres(el.width), height: heightOf(el.height, inferredHeightMm),
          ...(typeof sill === "number" ? { sillM: metres(sill) } : {}),
        });
        break;
      }
      case "room": {
        if (p && (p.kind !== "area" || p.slope?.rise)) throw new GeometryError("The local profile requires a flat room outline.");
        rooms.push({
          id: el.id, outline: (p?.outline ?? el.outline).map(xy), holes: (p?.holes ?? []).map(hole => hole.map(xy)),
          baseM: metres(level.elevationMm + (p?.offsetMm ?? 0)), height: heightOf(undefined, inferredHeightMm),
        });
        break;
      }
    }
  }
  return studioBuildingSchema.parse({
    schema: "studio.building.v1", units: "m", axes: { x: "east", y: "south", z: "up" }, id: model.modelId,
    level: { id: level.id, elevationM: metres(level.elevationMm) }, walls, openings, rooms,
  });
}

export const studioRead: PackReadDef = {
  id: "security.studio_building", label: "Synthetic Studio geometry",
  run(model, input) {
    const options = optionsSchema.safeParse(input);
    if (!options.success) return { refused: "Declare the source Y direction and any positive inferred fixture height in millimetres." };
    try { return serializeStudioBuilding(model, options.data); }
    catch (error) {
      if (error instanceof GeometryError) return { refused: error.message };
      if (error instanceof z.ZodError) return { refused: error.issues[0]?.message ?? "Invalid geometry." };
      throw error;
    }
  },
};
