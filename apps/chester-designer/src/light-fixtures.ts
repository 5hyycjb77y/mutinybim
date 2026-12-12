import { elementsOfKind, levelOf, type ModelState } from "@permitzip/bim-kernel";
import { elementSolids, type SceneLightEmitter, type Solid } from "@permitzip/bim-viewer-3d";
import type { Tint } from "./light-time";

export interface Lamp {
  id: string;
  body: Pick<Solid, "center" | "size" | "yaw">;
  floorMm: number;
}

export function modelLamps(model: ModelState) {
  const lamps: Lamp[] = [];
  for (const part of elementsOfKind(model.elements, "part")) {
    const type = model.elements[part.typeId];
    if (type?.kind !== "part_type" || type.definition.category !== "lighting_fixture") continue;
    const level = levelOf(model.elements, part);
    if (!level) continue;
    const solids = elementSolids(part, undefined, model);
    const body = solids.find(s => /glass|glazing|diffuser/.test(s.materialId ?? "")) ?? solids[0];
    if (!body || !body.center.every(Number.isFinite) || !body.size.every(v => v > 0 && Number.isFinite(v))) continue;
    lamps.push({ id: part.id, body, floorMm: level.elevationMm });
  }
  return lamps;
}

/** Preview assumptions only. Lens positions follow rendered bodies rather
 * than part insertion points, which may be on the floor. */
export function emitters(lamps: readonly Lamp[], tint: Tint): SceneLightEmitter[] {
  return lamps.map(({ id, body, floorMm }) => {
    const [x, y, z] = body.center;
    const [width, height, depth] = body.size;
    const lantern = height > Math.max(width, depth);
    const turned = depth > width;
    return {
      id, mountKind: lantern ? "wall" : "ceiling", floorElevationMm: floorMm,
      positionMm: [x * 1000, -z * 1000, lantern ? y * 1000 : (y - height / 2) * 1000 - 2],
      apertureMm: lantern ? [Math.min(width, depth) * 620, height * 510] : [width * 960, depth * 960],
      ...(lantern ? { diffuserPlane: "vertical_double_face" as const, signDepthMm: Math.max(width, depth) * 1000 } : {}),
      rotationDeg: body.yaw * 180 / Math.PI + (lantern && !turned ? 90 : 0),
      direction: [0, 0, -1], beamAngleDeg: lantern ? 86 : 110, penumbra: 0.7,
      colorHex: tint === "warm" ? 0xffcc88 : 0xcde7ff,
      intensityCandela: lantern ? 240 : 950, lumens: lantern ? 600 : 3400, rangeMm: 4200,
    };
  });
}
