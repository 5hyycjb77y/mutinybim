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

/** One drawn triangle, with its corners in the scene. */
export interface DrawnTriangle {
  readonly mesh: THREE.Mesh;
  readonly faceIndex: number;
  readonly corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  /** Which of the boxes it comes into, by place in the list. */
  readonly boxes: readonly number[];
}

/**
 * Every drawn triangle that comes into any of these boxes, however thin what
 * it belongs to is and wherever it lies in the box. `sceneToBoxes` takes the
 * scene to the frame the boxes are square in. Reads no triangle of a mesh whose
 * own bounds are clear of them all, and leaves out what only its own rays can
 * tell the shape of (`hasTriangles`).
 */
export function trianglesIn(boxes: readonly THREE.Box3[], sceneToBoxes: THREE.Matrix4, near: readonly THREE.Object3D[]): DrawnTriangle[] {
  const found: DrawnTriangle[] = [];
  if (boxes.length === 0) return found;
  const all = boxes.reduce((round, box) => round.union(box), new THREE.Box3());
  for (const object of near) for (const mesh of piecesOf(object)) {
    if (!isMesh(mesh)) continue;
    const { geometry, material } = mesh;
    const position = geometry.getAttribute("position");
    if (!position || !material) continue;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox) continue;
    const to = TO_BOXES.multiplyMatrices(sceneToBoxes, mesh.matrixWorld);
    if (!all.intersectsBox(BOUNDS.copy(geometry.boundingBox).applyMatrix4(to))) continue;
    const close = boxes.flatMap((box, i) => (box.intersectsBox(BOUNDS) ? [i] : []));
    if (close.length === 0 || !hasTriangles(object)) continue;
    const index = geometry.getIndex();
    const first = Math.max(0, geometry.drawRange.start);
    const last = Math.min(index?.count ?? position.count, first + geometry.drawRange.count);
    // As three draws it: with several materials, only the triangles in a group exist.
    const groups = Array.isArray(material) ? geometry.groups.filter(({ materialIndex }) => material[materialIndex ?? 0]) : [{ start: first, count: last - first }];
    for (const { start, count } of groups) {
      for (let i = Math.max(first, start); i + 2 < Math.min(last, start + count); i += 3) {
        for (const [k, corner] of CORNERS.entries()) corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(to);
        const { a, b, c } = TRIANGLE;
        const into = close.filter((n) => {
          const box = boxes[n];
          // Most are nowhere near, and a corner that isn't a number is near nothing.
          return box && Math.min(a.x, b.x, c.x) <= box.max.x && Math.max(a.x, b.x, c.x) >= box.min.x && Math.min(a.y, b.y, c.y) <= box.max.y && Math.max(a.y, b.y, c.y) >= box.min.y
            && Math.min(a.z, b.z, c.z) <= box.max.z && Math.max(a.z, b.z, c.z) >= box.min.z && box.intersectsTriangle(TRIANGLE);
        });
        if (into.length === 0) continue;
        const [p, q, r] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld));
        if (p && q && r) found.push({ mesh, faceIndex: Math.floor(i / 3), corners: [p, q, r], boxes: into });
      }
    }
  }
  return found;
}

const SIDES = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)] as const;
const AXIS = new THREE.Vector3();
const MIDDLE = new THREE.Vector3();
const HALF = new THREE.Vector3();

/**
 * How far a triangle is into a box: the least the box would have to move to be
 * clear of it. Zero when they are apart or only touch. The corners are in the
 * box's own frame.
 */
export function depthIn(box: THREE.Box3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): number {
  box.getCenter(MIDDLE);
  box.getSize(HALF).multiplyScalar(0.5);
  let least = Infinity;
  const apart = (axis: THREE.Vector3): boolean => {
    const long = axis.length();
    // Two sides that run the same way, or a triangle with no area, say nothing here.
    if (long < 1e-9) return false;
    const reach = HALF.x * Math.abs(axis.x) + HALF.y * Math.abs(axis.y) + HALF.z * Math.abs(axis.z);
    const [p, q, r, m] = [axis.dot(a), axis.dot(b), axis.dot(c), axis.dot(MIDDLE)];
    least = Math.min(least, Math.min(m + reach - Math.min(p, q, r), Math.max(p, q, r) - (m - reach)) / long);
    return least <= 0;
  };
  for (const axis of AXES) if (apart(axis)) return 0;
  SIDES[0].subVectors(b, a);
  SIDES[1].subVectors(c, b);
  SIDES[2].subVectors(a, c);
  if (apart(AXIS.crossVectors(SIDES[0], SIDES[1]))) return 0;
  for (const side of SIDES) for (const axis of AXES) if (apart(AXIS.crossVectors(side, axis))) return 0;
  return least;
}
