import * as THREE from "three";
import { isMesh } from "./scene-objects";

const TO_BOXES = new THREE.Matrix4();
const BOUNDS = new THREE.Box3();
const TRIANGLE = new THREE.Triangle();
const CORNERS = [TRIANGLE.a, TRIANGLE.b, TRIANGLE.c] as const;

/** The meshes a collider's own rays are cast at, when it is a stand-in for several (walk-door.ts). */
const piecesOf = (object: THREE.Object3D): readonly THREE.Object3D[] => (Array.isArray(object.userData.pieces) ? object.userData.pieces as THREE.Object3D[] : [object]);

/** Whether a mesh is just its triangles. One with rays of its own knows its shape, and only its rays can tell. */
export function hasTriangles(object: THREE.Object3D): boolean {
  return piecesOf(object).every((mesh) => isMesh(mesh) && mesh.raycast === THREE.Mesh.prototype.raycast && !mesh.geometry.morphAttributes.position?.length);
}

/** A mesh in more pieces than this is taken whole. */
const MAX_PIECES = 32;
const MEASURED = new WeakMap<THREE.BufferGeometry, readonly THREE.Box3[]>();

/**
 * A box round each piece of a mesh that touches no other, in the mesh's own
 * frame. One round two forks would hold the gap between them, and what stands
 * in it. Worked out once for each geometry.
 */
export function pieceBoxes(geometry: THREE.BufferGeometry): readonly THREE.Box3[] {
  const known = MEASURED.get(geometry);
  if (known) return known;
  const position = geometry.getAttribute("position"), index = geometry.getIndex();
  const joined: number[] = [];
  const root = (i: number): number => { let at = i; while (joined[at] !== undefined && joined[at] !== at) at = joined[at] ?? at; return at; };
  // Corners drawn twice, once for each face, are one.
  const seen = new Map<string, number>();
  const point = new THREE.Vector3();
  const corners = Array.from({ length: position?.count ?? 0 }, (_, i) => {
    const key = point.fromBufferAttribute(position, i).toArray().map((n) => Math.round(n * 1e5)).join();
    const corner = seen.get(key) ?? seen.size;
    if (corner === seen.size) { seen.set(key, corner); joined.push(corner); }
    return corner;
  });
  const count = index?.count ?? corners.length;
  const cornerAt = (i: number) => corners[index ? index.getX(i) : i] ?? 0;
  for (let i = 0; i + 2 < count; i += 3) for (const k of [1, 2]) joined[root(cornerAt(i + k))] = root(cornerAt(i));
  const pieces = new Map<number, THREE.Box3>();
  for (let i = 0; i < count; i++) {
    const piece = root(cornerAt(i));
    let box = pieces.get(piece);
    if (!box) pieces.set(piece, box = new THREE.Box3());
    box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(i) : i));
  }
  const boxes = pieces.size <= MAX_PIECES ? [...pieces.values()] : [[...pieces.values()].reduce((all, box) => all.union(box), new THREE.Box3())];
  MEASURED.set(geometry, boxes);
  return boxes;
}

/**
 * The first drawn triangle that comes into any of these boxes, however thin
 * what it belongs to is and wherever it lies in the box. `sceneToBoxes` takes
 * the scene to the frame the boxes are square in. It answers as a ray would,
 * so whoever asks can name what it hit. Reads no triangle of a mesh whose own
 * bounds are clear of them all.
 */
export function touchedBy(boxes: readonly THREE.Box3[], sceneToBoxes: THREE.Matrix4, near: readonly THREE.Object3D[]): THREE.Intersection | null {
  if (boxes.length === 0) return null;
  for (const object of near) for (const mesh of piecesOf(object)) {
    if (!isMesh(mesh)) continue;
    const { geometry, material } = mesh;
    const position = geometry.getAttribute("position");
    if (!position || !material) continue;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox) continue;
    const to = TO_BOXES.multiplyMatrices(sceneToBoxes, mesh.matrixWorld);
    BOUNDS.copy(geometry.boundingBox).applyMatrix4(to);
    const close = boxes.filter((box) => box.intersectsBox(BOUNDS));
    if (close.length === 0) continue;
    const index = geometry.getIndex();
    const first = Math.max(0, geometry.drawRange.start);
    const last = Math.min(index?.count ?? position.count, first + geometry.drawRange.count);
    // As three draws it: with several materials, only the triangles in a group exist.
    const groups = Array.isArray(material) ? geometry.groups.filter(({ materialIndex }) => material[materialIndex ?? 0]) : [{ start: first, count: last - first }];
    for (const { start, count } of groups) {
      for (let i = Math.max(first, start); i + 2 < Math.min(last, start + count); i += 3) {
        for (const [k, corner] of CORNERS.entries()) corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(to);
        const { a, b, c } = TRIANGLE;
        for (const box of close) {
          const { min, max } = box;
          // Most are nowhere near, and a corner that isn't a number is near nothing.
          if (!(Math.min(a.x, b.x, c.x) <= max.x && Math.max(a.x, b.x, c.x) >= min.x && Math.min(a.y, b.y, c.y) <= max.y && Math.max(a.y, b.y, c.y) >= min.y
            && Math.min(a.z, b.z, c.z) <= max.z && Math.max(a.z, b.z, c.z) >= min.z) || !box.intersectsTriangle(TRIANGLE)) continue;
          return { distance: 0, point: TRIANGLE.getMidpoint(new THREE.Vector3()).applyMatrix4(sceneToBoxes.clone().invert()), object: mesh, faceIndex: Math.floor(i / 3) };
        }
      }
    }
  }
  return null;
}
