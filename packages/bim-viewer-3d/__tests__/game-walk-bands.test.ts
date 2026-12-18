/** @jest-environment jsdom */
import * as THREE from "three";
import {
  bandedHorizontalResolver,
  GameWalkController,
  resolveHorizontalSlide,
  type HorizontalResolver,
} from "../src/game-walk";

const footY = 3;
const eye = new THREE.Vector3(0, footY + 1.65, 0);
const forward = new THREE.Vector3(0, 0, -2);
const radius = 0.32;
const low = bandedHorizontalResolver({ bands: [50, 250, 450], maxStepMm: 13 });

// Front face 1 m ahead, on a raised storey. Dimensions in mm above the floor.
function obstacle(top: number, bottom = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, (top - bottom) / 1000, 0.1));
  mesh.position.set(0, footY + (top + bottom) / 2000, -1.05);
  return mesh;
}

describe("foot-relative horizontal collision (#1508)", () => {
  it.each([15, 165, 450])("stops short of a %i mm obstacle missed by standing probes", top => {
    const scene = [obstacle(top)];
    expect(resolveHorizontalSlide(eye, forward, scene, radius)).toEqual(forward);
    expect(low(eye, forward, scene, radius, undefined, footY).z).toBeCloseTo(-0.679, 5);
  });

  it("passes exactly the limit and catches the next mm below the first body band", () => {
    const resolve = bandedHorizontalResolver({ bands: [5, 50], maxStepMm: 13 });
    expect(resolve(eye, forward, [obstacle(13)], radius, undefined, footY)).toEqual(forward);
    expect(resolve(eye, forward, [obstacle(14)], radius, undefined, footY).z).toBeCloseTo(-0.679, 5);
  });

  it("catches a suspended tabletop only when sampled at that height", () => {
    const scene = [obstacle(760, 720)];
    const tall = bandedHorizontalResolver({ bands: [50, 450, 740], maxStepMm: 13 });
    expect(low(eye, forward, scene, radius, undefined, footY)).toEqual(forward);
    expect(tall(eye, forward, scene, radius, undefined, footY).z).toBeCloseTo(-0.679, 5);
  });

  it("uses the same low probes on the secondary slide into a corner", () => {
    const side = obstacle(165);
    side.rotation.y = Math.PI / 2;
    side.position.set(1.45, side.position.y, 0);
    const delta = new THREE.Vector3(2, 0, -2);
    const slide = low(eye, delta, [obstacle(165)], radius, undefined, footY);
    const corner = low(eye, delta, [obstacle(165), side], radius, undefined, footY);
    expect(slide.x).toBeCloseTo(2);
    expect(corner.x).toBeCloseTo(1.079, 5);
    expect(corner.z).toBeCloseTo(slide.z);
  });

  it("rejects invalid profile heights before walking", () => {
    expect(() => bandedHorizontalResolver({ bands: [NaN], maxStepMm: 13 })).toThrow(RangeError);
    expect(() => bandedHorizontalResolver({ bands: [50], maxStepMm: -1 })).toThrow(RangeError);
  });
});

function walk(top: number, resolveHorizontal?: HorizontalResolver) {
  const camera = new THREE.PerspectiveCamera();
  camera.position.copy(eye);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 8));
  floor.position.y = footY - 0.1;
  const scene = [floor, obstacle(top)];
  const controller = new GameWalkController({ resolveHorizontal, maxStepUpM: 0.013 });
  controller.start(camera, null, () => scene);
  try {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    controller.setCrouch(true);
    for (let i = 0; i < 30; i++) controller.step(1 / 60);
    return camera.position.z;
  } finally {
    controller.stop();
  }
}

it("passes the indexed scene and foot level through the controller while crouching", () => {
  const resolve: HorizontalResolver = (origin, delta, colliders, r, index, y) => {
    expect(index?.size()).toBe(2);
    expect(y).toBeCloseTo(footY);
    return low(origin, delta, colliders, r, index, y);
  };
  expect(walk(15, resolve)).toBeCloseTo(-0.679, 5);
  expect(walk(13, low)).toBeLessThan(-1.1);
  expect(walk(15)).toBeLessThan(-1.1);
});
