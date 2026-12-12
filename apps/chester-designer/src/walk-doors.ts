import * as THREE from "three";
import { DOOR_BODY, resolveDoorOperation, resolveDoorSide } from "@permitzip/bim-pack-architecture";
import type { House } from "./house";
import type { XY } from "./walk-map";
import { approach, leafPose } from "./walk-door-motion";

/** The native viewer batches frame and leaves by material. During a walk only, split
 * those same Architecture prisms into independently animated pieces. Never edit the house. */
export function walkingDoors(scene: THREE.Scene, house: House) {
  const doors = new Map(house.openings().filter(o => o.kind === "door").map(o => [o.id, o]));
  const originals = new Map<string, THREE.Mesh[]>();
  scene.traverseVisible(node => {
    const id = node.userData.elementId;
    if (!(node instanceof THREE.Mesh) || !doors.has(id)) return;
    const group = originals.get(id) ?? [];
    group.push(node);
    originals.set(id, group);
  });
  const root = new THREE.Group();
  root.userData.nonPickable = true;
  const animate: ((p: XY) => boolean)[] = [];
  const hidden: THREE.Mesh[] = [];
  for (const [id, door] of doors) {
    const source = originals.get(id), host = house.el(door.wallId), el = house.el(id);
    if (!source?.length || host?.kind !== "wall") continue;
    const elements = house.raw.elements;
    const floorMm = house.el(host.placement?.levelId)?.elevationMm ?? 0;
    const parts = DOOR_BODY.solids(el, { elements, floorMm });
    if (!parts || parts.length <= 3 || parts.some(part => part.shape.form !== "prism")) continue;
    const side = resolveDoorSide(el, elements), op = resolveDoorOperation(el, elements);
    const group = new THREE.Group();
    const yaw = Math.atan2(host.end.y - host.start.y, host.end.x - host.start.x);
    const u = { x: Math.cos(yaw), y: Math.sin(yaw) };
    group.rotation.y = yaw;
    group.position.set(door.at.x, 0, -door.at.y);
    const updates: ((amount: number) => void)[] = [];
    // DOOR_BODY emits left jamb, right jamb, head, then leaf prisms in wall coordinates.
    let clearWidth = door.width;
    parts.forEach(({ shape, look }, i) => {
      if (shape.form !== "prism") return;
      const [a, b, c] = shape.outline;
      const width = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
      const depth = Math.hypot(c.x - b.x, c.y - b.y) / 1000;
      const height = (shape.z1 - shape.z0) / 1000;
      const dx = (a.x + c.x) / 2000 - door.at.x, dy = (a.y + c.y) / 2000 - door.at.y;
      const x = dx * u.x + dy * u.y, z = dx * u.y - dy * u.x;
      const mid = (shape.z1 + shape.z0) / 2000;
      const geometry = new THREE.BoxGeometry(width, height, depth);
      const mesh = new THREE.Mesh(geometry, (look === "glazing" ? source[1] ?? source[0] : source[0]).material);
      mesh.receiveShadow = true;
      mesh.castShadow = look !== "glazing";
      mesh.position.set(x, mid, z);
      group.add(mesh);
      if (i === 2) clearWidth = width;
      if (i < 3 || (op.startsWith("SWING_FIXED") && i !== 4)) return;
      updates.push(amount => {
        const pose = leafPose(op, side, clearWidth, el.height / 1000, x, amount);
        mesh.rotation.y = pose.angle;
        mesh.position.set(pose.x, floorMm / 1000 + (mid - floorMm / 1000) * pose.scale + pose.lift, z + pose.z);
        mesh.scale.y = Math.max(0.001, pose.scale);
      });
    });
    root.add(group);
    hidden.push(...source);
    source.forEach(node => { node.visible = false; });
    let last = 0;
    animate.push(p => {
      const amount = approach(p, door.at, u, door.width);
      if (last === amount) return false;
      for (const update of updates) update(amount);
      last = amount;
      return true;
    });
  }
  scene.add(root);
  return {
    count: animate.length,
    update(point: XY) {
      let changed = false;
      for (const tick of animate) if (tick(point)) changed = true;
      return changed;
    },
    dispose() {
      hidden.forEach(node => { node.visible = true; });
      root.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
      root.removeFromParent();
    },
  };
}
