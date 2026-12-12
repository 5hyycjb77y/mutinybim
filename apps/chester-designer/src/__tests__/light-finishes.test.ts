// @mutinybim-bare-kernel: boot the app and its geometry engine once in this suite.
import * as THREE from "three";
import { type ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { boot, House } from "../house";
import { FLOORS, PIECES, WALLS } from "../finishes";
import { floorFinish, pieceFinish, setPieceFinish, mountFinishMaps, surfacePattern } from "../light-finishes";
import { demoKitchenOptions } from "./kitchen-compare-fixture";

beforeAll(boot);

it("chooses generated grain, tile joints, paint and counter patterns from registered swatches", () => {
  const find = (name: string) => [...FLOORS(), ...PIECES(), ...WALLS()].find(s => s.name === name)!.id;
  expect(surfacePattern(find("Oak boards"))).toBe("wood");
  expect(surfacePattern(find("Ceramic tile"))).toBe("tile");
  expect(surfacePattern(find("Soft white paint"))).toBe("gypsum");
  expect(surfacePattern(find("White quartz"))).toBe("stone");
  const tile = find("Ceramic tile");
  expect(floorFinish(5, tile)).toEqual({ "material.top_id": tile, "material.id": tile });
  expect(floorFinish(100, tile)).toEqual({ "material.top_id": tile });
});

it("round trips a finish through kernel edit, save, undo and redo, including asynchronously mounted pieces", () => {
  const house = new House(demoKitchenOptions().A!.state);
  const part = house.furniture()[0];
  const before = pieceFinish(house.raw, part.id);
  const selected = PIECES().find(s => s.name === "Charcoal")!;
  const edited = setPieceFinish(house, part.id, selected.id);
  if (!edited.ok) throw new Error(edited.error);
  expect(pieceFinish(JSON.parse(JSON.stringify(house.raw)), part.id)).toBe(selected.id);
  expect(house.undo()).toBe(true);
  expect(pieceFinish(house.raw, part.id)).toBe(before);
  expect(house.redo()).toBe(true);
  expect(pieceFinish(house.raw, part.id)).toBe(selected.id);
  const viewer = { nativeRoot: new THREE.Group(), visualAssetRoot: new THREE.Group() };
  const mounted = new THREE.Group(), mesh = new THREE.Mesh(), previous = mesh.material;
  mesh.userData.elementId = part.id;
  const dispose = mountFinishMaps(viewer as unknown as ModelViewer3D, house);
  viewer.visualAssetRoot.add(mounted);
  mounted.add(mesh);
  expect(mesh.material).not.toBe(previous);
  viewer.visualAssetRoot.remove(mounted);
  const stale = new THREE.Mesh();
  stale.userData.elementId = part.id;
  mounted.add(stale);
  expect(stale.material).toBeInstanceOf(THREE.MeshBasicMaterial);
  dispose();
});
