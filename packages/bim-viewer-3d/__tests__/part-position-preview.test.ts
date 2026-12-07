/**
 * @jest-environment node
 *
 * A local position scrub swaps only FD-1's modeled solids and restores them
 * when the preview clears.
 */
import * as THREE from "three";
import { DEFAULT_SETTINGS, executeCommand, exampleFoldingLeaves, setPartMeshProvider, withUpgradePolicy, type ModelState, type PartInstance } from "@permitzip/bim-kernel";
import { MeshCache } from "@permitzip/bim-geometry";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { DEFAULT_ELEVATIONS, elementSolids } from "../src/native-geometry";
import { ModelViewer3D } from "../src/viewer";

let model: ModelState;
let part: PartInstance;

beforeAll(async () => {
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
  const definition = exampleFoldingLeaves();
  let state: ModelState = {
    modelId: "fd1-position-preview",
    revision: 0 as ModelState["revision"],
    elements: {},
    connections: [],
    settings: DEFAULT_SETTINGS,
  };
  const run = (command: Parameters<typeof executeCommand>[1]) => {
    const result = withUpgradePolicy(() => true, () => executeCommand(state, command));
    if (!result.ok) throw new Error(result.error.message);
    state = result.model;
  };
  run({ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  run({
    type: "place_part",
    partId: "fd1",
    typeId: "fd-type",
    partType: definition,
    levelId: "L1",
    position: { x: 0, y: 0 },
    mark: "FD-1",
    values: { fold_q: 0 },
  });
  model = state;
  const placed = model.elements.fd1;
  if (placed?.kind !== "part") throw new Error("FD-1 was not placed");
  part = placed;
});

afterAll(() => setPartMeshProvider(null));

function viewerStub() {
  const viewer = Object.create(ModelViewer3D.prototype) as ModelViewer3D;
  const previewRoot = new THREE.Group();
  const originalSolids = elementSolids(part, DEFAULT_ELEVATIONS, model);
  const savedObjects = originalSolids.map((solid) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(solid.mesh?.positions ?? new Float32Array(), 3));
    if (solid.mesh) geometry.setIndex(new THREE.BufferAttribute(solid.mesh.indices, 1));
    return Object.assign(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()), { userData: { elementId: part.id } });
  });
  const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  Object.assign(viewer, {
    lastAuthored: { accepted: model, view: model },
    positionPreviewRoot: previewRoot,
    positionPreview: null,
    nativeEntries: [...savedObjects.map(object => ({ object, elementId: part.id })), { object: other, elementId: "other" }],
    hiddenGroups: new Set(),
    elevations: DEFAULT_ELEVATIONS,
    palette: { selected: new THREE.MeshBasicMaterial(), selectedEdge: new THREE.LineBasicMaterial() },
    invalidateShadows: jest.fn(),
  });
  return { viewer, savedObjects, other, previewRoot };
}

function previewVertices(root: THREE.Group): number[][] {
  return root.children.map((mesh) => {
    const positions = (mesh as THREE.Mesh).geometry.getAttribute("position");
    return Array.from(positions.array as ArrayLike<number>);
  });
}

it("moves the real FD-1 modeled leaves through private poses and restores the saved geometry on clear", () => {
  const { viewer, savedObjects, other, previewRoot } = viewerStub();

  const refusal = viewer.setPositionPreview(part.id, { values: { fold_q: 0.5 } });
  expect(refusal).toBeNull();
  expect(savedObjects.every((object) => !object.visible)).toBe(true);
  expect(other.visible).toBe(true);
  const halfOpen = previewVertices(previewRoot);
  expect(halfOpen.length).toBeGreaterThan(0);

  const closedGeometry = elementSolids(part, DEFAULT_ELEVATIONS, model);
  const closedVertices = closedGeometry.map((solid) => Array.from(solid.mesh?.positions ?? []));
  const halfGeometry = elementSolids({ ...part, values: { ...part.values, fold_q: 0.5 } }, DEFAULT_ELEVATIONS, model);
  const halfVertices = halfGeometry.map((solid) => Array.from(solid.mesh?.positions ?? []));
  expect(halfVertices).not.toEqual(closedVertices);
  expect(halfOpen).toEqual(halfVertices);

  expect(viewer.setPositionPreview(part.id, { values: { fold_q: 0.75 } })).toBeNull();
  const threeQuarter = previewVertices(previewRoot);
  expect(threeQuarter).not.toEqual(halfOpen);
  expect(other.visible).toBe(true);

  expect(viewer.setPositionPreview(part.id, null)).toBeNull();
  expect(savedObjects.every((object) => object.visible)).toBe(true);
  expect(other.visible).toBe(true);
  expect(previewRoot.children).toHaveLength(0);
});
