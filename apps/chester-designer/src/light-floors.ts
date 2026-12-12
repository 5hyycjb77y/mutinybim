import * as THREE from "three";
import { flatSlabTopOffsetMm, levelOf } from "@permitzip/bim-kernel";
import { roomSlab } from "./finishes";
import type { House } from "./house";
import { sunPatches, type DaylightContext, type PlanPoint } from "./room-daylight";

type Ray = PlanPoint & { z: number };
const contour = (points: readonly PlanPoint[]) => {
  const path = new Path2D();
  points.forEach((p, i) => i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y));
  path.closePath();
  return path;
};

/** One floor decal per lit room. Bake the ambient contribution once on phones.
 * Only the small textures change on a scrub. Walking recomputes nothing here. */
export function lightFloors(house: House, model: DaylightContext, compact: boolean) {
  const group = new THREE.Group();
  group.name = "Estimated window light";
  const updates: Array<(dir: Ray) => void> = [];
  const cleanup: Array<() => void> = [];
  const rooms = new Map(house.rooms().map(room => [room.id, room]));
  for (const entry of model.rooms) {
    if (!compact && !entry.windows.length) continue;
    const room = rooms.get(entry.id);
    if (!room || room.outline.length < 3 || model.incomplete) continue;
    const under = roomSlab(house, room.id);
    const slab = under && house.raw.elements[under.id];
    if (slab?.kind !== "slab" || (slab.placement?.kind === "area" && (slab.placement.slope || slab.placement.holes?.length))) continue;
    const level = levelOf(house.raw.elements, slab);
    if (!level && slab.placement) continue;
    const floor = ((level?.elevationMm ?? 0) + flatSlabTopOffsetMm(slab)) / 1000;
    const ring = room.outline.map(p => new THREE.Vector2(p.x, p.y));
    const box = new THREE.Box2().setFromPoints(ring), size = box.getSize(new THREE.Vector2());
    if (!(size.x > 0 && size.y > 0 && Number.isFinite(floor))) continue;
    const canvas = document.createElement("canvas"), bake = document.createElement("canvas");
    const side = compact ? 128 : 256;
    canvas.width = canvas.height = bake.width = bake.height = side;
    const ctx = canvas.getContext("2d"), ambient = bake.getContext("2d");
    if (!ctx || !ambient) continue;
    const sx = side / size.x, sy = side / size.y;
    const plan = (c: CanvasRenderingContext2D) => c.setTransform(sx, 0, 0, -sy, -box.min.x * sx, box.max.y * sy);
    if (compact) {
      plan(ambient);
      // Soft edge occlusion and sky wash, anchored to the actual ring and glass.
      const edge = contour(room.outline);
      for (const width of [0.8, 0.4, 0.2, 0.08]) {
        ambient.strokeStyle = "rgba(30,24,18,0.055)";
        ambient.lineWidth = width;
        ambient.stroke(edge);
      }
      for (const w of entry.windows) {
        const { x, y } = w.centre, r = Math.max(1, w.width);
        const sky = ambient.createRadialGradient(x, y, 0, x, y, r);
        sky.addColorStop(0, "rgba(223,237,255,0.17)");
        sky.addColorStop(1, "rgba(223,237,255,0)");
        ambient.fillStyle = sky;
        ambient.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
    const geom = new THREE.ShapeGeometry(new THREE.Shape(ring));
    const uv = geom.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - box.min.x) / size.x, (uv.getY(i) - box.min.y) / size.y);
    geom.rotateX(-Math.PI / 2);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.y = floor + 0.002;
    mesh.raycast = () => {};
    group.add(mesh);
    updates.push(dir => {
      const panes = sunPatches(entry, model, dir, floor, compact);
      mesh.visible = compact || panes.length > 0;
      if (!mesh.visible) return;
      ctx.resetTransform();
      ctx.clearRect(0, 0, side, side);
      if (compact) ctx.drawImage(bake, 0, 0);
      if (panes.length) {
        plan(ctx);
        const path = new Path2D();
        for (const pane of panes) path.addPath(contour(pane));
        ctx.save();
        // A single path prevents seams between neighbouring samples. The
        // shadow blur softens edges on browsers without context.filter.
        ctx.fillStyle = dir.z < 0.35 ? "rgba(255,202,126,0.28)" : "rgba(255,245,209,0.28)";
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = side * 0.024;
        ctx.fill(path);
        ctx.restore();
      }
      map.needsUpdate = true;
    });
    cleanup.push(() => { geom.dispose(); material.dispose(); map.dispose(); });
  }
  return {
    group,
    update(dir: Ray) { for (const f of updates) f(dir); },
    dispose() { group.removeFromParent(); group.clear(); for (const f of cleanup) f(); },
  };
}
