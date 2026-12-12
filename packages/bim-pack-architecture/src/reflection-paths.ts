// SPDX-License-Identifier: Apache-2.0
import {
  localBounds, onMountingPlane, partToWorld, placedGeometry, rayIntersectsAabb, wallFaceFrame,
  type Command, type ModelState, type PartInstance,
} from "@permitzip/bim-kernel";
import { measure, measureIn, type Measure } from "@permitzip/bim-units";
import { treatmentMounted, treatmentRow } from "./acoustic-treatment";

type Point = { x: number; y: number; z: number };
type Elements = ModelState["elements"];
export type ReflectionStudy = {
  speakerId: string;
  listenerId: string;
  /** Assumed height above both part insertion points. */
  height: Measure;
  panelIds: readonly string[];
};
const tolerance = 0.001; // kernel wall frames are rounded to 0.001 mm
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
const length = (mm: number) => measure("length", mm, "mm");

function seat(elements: Elements, id: string, height: number) {
  const part = elements[id];
  if (part?.kind !== "part" || part.planned || elements[part.typeId]?.kind !== "part_type") return null;
  const level = elements[part.levelId];
  if (level?.kind !== "level" || treatmentRow(part, elements)) return null;
  return { ...part.position, z: level.elevationMm + part.offsetMm + height };
}

function frameMatches(el: PartInstance, elements: Elements, halfWidth: number) {
  const host = el.host;
  if (host?.kind !== "wall_face") return false;
  const wall = elements[host.elementId];
  if (wall?.kind !== "wall" || wall.placement?.kind !== "line" || wall.placement.levelId !== el.levelId) return false;
  const frame = wallFaceFrame(wall, host.stationMm, host.side);
  const angle = (frame.rotationDeg - el.rotationDeg) * Math.PI / 180;
  return Math.cos(angle) > 1 - 1e-12
    && Math.hypot(frame.position.x - el.position.x, frame.position.y - el.position.y) <= tolerance
    && host.stationMm >= halfWidth && host.stationMm + halfWidth <= frame.wallLengthMm;
}

/** Transform both legs into the actual installed box frame. Its front is +Y on a wall, -Z under a cloud. */
function panelBox(elements: Elements, id: string) {
  const element = elements[id];
  if (element?.kind !== "part") return null;
  const p = element;
  const level = elements[p.levelId];
  const type = elements[p.typeId];
  const row = treatmentRow(p, elements);
  if (!row?.cut || row.gapMm === null || row.gapMm < 0
    || level?.kind !== "level" || type?.kind !== "part_type" || type.definition.model
    || !treatmentMounted(p, type.definition, elements)) return null;
  const geometry = placedGeometry(type, p);
  if (geometry.length !== 1 || geometry[0]?.kind !== "box") return null;
  const { min, max } = localBounds(geometry);
  const wall = type.definition.hosting === "wall_face";
  if (wall) {
    if (!frameMatches(p, elements, row.cut.widthMm / 2)) return null;
  } else {
    const plane = p.planeId && elements[p.planeId];
    if (!plane || plane.kind !== "mounting_plane") return null;
    for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) {
      if (!onMountingPlane(plane, partToWorld(p, { x, y }), tolerance)) return null;
    }
  }
  const radians = p.rotationDeg * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  const base = level.elevationMm + p.offsetMm;
  function local(q: Point) {
    const dx = q.x - p.position.x, dy = q.y - p.position.y;
    return { x: dx * c + dy * s, y: dy * c - dx * s, z: q.z - base };
  }
  function crosses(a: Point, b: Point) {
    const u = local(a), v = local(b);
    return rayIntersectsAabb(min[0], max[0], min[1], max[1], min[2], max[2], u.x, u.y, u.z, v.x - u.x, v.y - u.y, v.z - u.z);
  }
  function bounce(a: Point, b: Point) {
    const u = local(a), v = local(b);
    const da = wall ? u.y - max[1] : min[2] - u.z;
    const db = wall ? v.y - max[1] : min[2] - v.z;
    if (da <= tolerance || db <= tolerance) return null;
    // First-order image source. Intersect the mirror-to-receiver segment with the facing plane.
    // https://interactiveacoustics.info/html/GA_IS.html
    const t = da / (da + db);
    const x = u.x + t * (v.x - u.x);
    const y = wall ? max[1] : u.y + t * (v.y - u.y);
    const z = wall ? u.z + t * (v.z - u.z) : min[2];
    if (x < min[0] - tolerance || x > max[0] + tolerance || y < min[1] - tolerance
      || y > max[1] + tolerance || z < min[2] - tolerance || z > max[2] + tolerance) return null;
    return { ...partToWorld(p, { x, y }), z: base + z };
  }
  return { row, crosses, bounce };
}

/** Only selected treatment boxes obstruct these candidate segments. No optical coefficients or acoustic gain. */
export function reflectionPaths(model: ModelState, study: ReflectionStudy) {
  const { elements } = model;
  const ids = [...new Set(study.panelIds)].sort();
  const height = measureIn(study.height, "mm");
  const from = seat(elements, study.speakerId, height), to = seat(elements, study.listenerId, height);
  const unknown = (reason: string) => ({ status: "Not proven" as const, reason });
  if (!from || !to || !Number.isFinite(height) || height <= 0 || !(distance(from, to) > tolerance)) {
    return unknown("Choose two distinct placed seats and a positive listening height.");
  }
  if (!ids.length || ids.length > 64) return unknown("Select between 1 and 64 treatment panels.");
  const boxes: NonNullable<ReturnType<typeof panelBox>>[] = [];
  for (const id of ids) {
    const box = panelBox(elements, id);
    if (!box) return unknown("Check the panel, mounting frame and gap for " + id + ".");
    boxes.push(box);
  }
  const direct = distance(from, to);
  const reflections = boxes.flatMap(({ row, bounce }) => {
    const hitMm = bounce(from, to);
    if (!hitMm) return [];
    const path = distance(from, hitMm) + distance(hitMm, to);
    const blockedBy = boxes.filter((b) => b.row.id !== row.id && (b.crosses(from, hitMm) || b.crosses(hitMm, to))).map((b) => b.row.id);
    return [{ panelId: row.id, mark: row.mark, role: row.role, product: row.product, evidence: row.basis,
      hitMm, length: length(path), extra: length(Math.max(0, path - direct)), blockedBy }];
  });
  return { status: "Geometry only" as const, scope: "Selected panels only" as const, speakerMm: from, listenerMm: to,
    direct: { length: length(direct), blockedBy: boxes.filter((box) => box.crosses(from, to)).map((box) => box.row.id) },
    reflections };
}

/** Exchange stock between two compatible placements in one undo step. Never trade the hosts or instance gaps. */
export function exchangeTreatment(model: ModelState, a: string, b: string): Extract<Command, { type: "set_part_type" }>[] {
  const first = panelBox(model.elements, a)?.row, second = panelBox(model.elements, b)?.row;
  const u = first?.cut, v = second?.cut;
  const p = model.elements[a], q = model.elements[b];
  if (!first || !second || !u || !v || first.typeId === second.typeId || p?.kind !== "part" || q?.kind !== "part"
    || p.host?.kind !== q.host?.kind || u.widthMm !== v.widthMm || u.lengthMm !== v.lengthMm || u.thicknessMm !== v.thicknessMm) {
    throw new Error("Choose different panel types with equal cut dimensions and the same mounting kind.");
  }
  return [
    { type: "set_part_type", partIds: [a], typeId: second.typeId },
    { type: "set_part_type", partIds: [b], typeId: first.typeId },
  ];
}
