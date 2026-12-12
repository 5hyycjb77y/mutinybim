import * as THREE from "three";
import { mutinyDefaultTheme } from "@permitzip/bim-ui";
import { leafPartType, mm, type V2Layout } from "./bookcases";
import type { LeafKey } from "./bookcases-card-model";

type Anchor = { x: number; y: number; floor: number };
export interface BookcaseStage {
  scene: THREE.Scene;
  anchor: Anchor;
  invalidate(): void;
  frame(box: THREE.Box3): void;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Like bookcases-twin.mts, the A2 template faces east and slides north/south.
 * Anchor only a schematic at the current opening, never move or resize LIV. */
export function bookcaseAnchor(elements: Record<string, unknown>): Anchor | undefined {
  const list = Object.values(elements).filter(record);
  const doors = list.filter(e => e.kind === "opening" && e.mark === "LIV");
  const floors = list.filter(e => e.kind === "slab" && record(e.values) && e.values.mark === "FF-LIVING-DINING");
  const door = doors[0], floor = floors[0];
  if (doors.length !== 1 || floors.length !== 1 || typeof door.hostId !== "string" || !record(door.position)) return;
  const wall = elements[door.hostId];
  if (!record(wall) || wall.kind !== "wall" || !record(wall.start) || !record(wall.end)) return;
  const { x } = wall.start, { y } = door.position, top = (record(floor.placement) ? floor.placement.offsetMm : null) ?? floor.thickness;
  if (typeof x !== "number" || typeof y !== "number" || typeof top !== "number" ||
      typeof wall.thickness !== "number" || wall.thickness <= 0 || wall.end.x !== x ||
      ![x, y, top, wall.thickness].every(Number.isFinite)) return;
  return { x: x + wall.thickness / 2, y, floor: top };
}

/** Scene-only, unpickable helper (also excluded from the viewer's GLB export).
 * Use the same primitive builder, stand-off, rail and bumpers as A2; no authored writes. */
export function mountLeafStudy(stage: BookcaseStage, layout: V2Layout) {
  const root = new THREE.Group(), { x, y, floor } = stage.anchor;
  root.name = "Bookcase travel helper";
  root.userData.nonPickable = true;
  root.position.set((x + mm(1.5 + layout.tvLeaf.depth / 2)) / 1000, 0, -y / 1000);
  const palette = mutinyDefaultTheme.viewer;
  const materials = [palette.provisional, palette.edges, palette.hover].map(color =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  function build(leaf: LeafKey) {
    const group = new THREE.Group(), tv = leaf === "tv";
    group.name = leaf;
    const part = leafPartType({ ...(tv ? layout.tvLeaf : layout.bookLeaf), bumper: tv ? 1 : -1 },
      { floorZ: floor, railTop: floor + mm(0.25) });
    for (const body of part.geometry) {
      if (body.kind !== "box") continue; // A2 consists entirely of native box primitives.
      const [dx, dy, dz] = body.size, [u, v, w] = body.center;
      const paint = body.material === "architecture.wood_oak" ? 0 : body.material.includes("metal") ? 1 : 2;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(dx / 1000, dz / 1000, dy / 1000), materials[paint]);
      mesh.position.set(u / 1000, w / 1000, -v / 1000);
      group.add(mesh);
    }
    root.add(group);
    return group;
  }
  const tv = build("tv"), book = build("book");
  const pose = (leaf: LeafKey, dyMm: number) => {
    tv.position.z = -(mm(layout.tvParked) + (leaf === "tv" ? dyMm : 0)) / 1000;
    book.position.z = -(mm(layout.bookParked) + (leaf === "book" ? dyMm : 0)) / 1000;
    stage.invalidate();
  };
  stage.scene.add(root);
  pose("tv", 0);
  stage.frame(new THREE.Box3().setFromObject(root));
  return {
    pose,
    dispose() {
      root.removeFromParent();
      root.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
      materials.forEach(material => material.dispose());
      stage.invalidate();
    },
  };
}
