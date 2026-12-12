// @mutinybim-bare-kernel: synthetic window over a finished floor.
import { sunPatches, type DaylightContext, type LightRoom, type SunWall } from "../room-daylight";

const room: LightRoom = { id: "room", name: "Reading room", windows: [{
  hostId: "outside", centre: { x: 0, y: 0, z: 1.5 }, width: 2, height: 1,
  along: { x: 1, y: 0 }, outward: { x: 0, y: -1 },
}] };
const wall = (y: number): SunWall => ({
  id: "other", a: { x: -4, y }, b: { x: 4, y }, spanAt: () => [0, 3],
});
const model: DaylightContext = { rooms: [room], walls: [wall(3)], eaves: [], incomplete: false };
const sun = { x: 0, y: -Math.SQRT1_2, z: Math.SQRT1_2 };

it("projects window corners onto the actual floor at the incoming angle", () => {
  const patch = sunPatches(room, model, sun, 0.02).flat();
  const compact = sunPatches(room, model, sun, 0.02, true).flat();
  expect(compact.length).toBeLessThan(patch.length);
  expect(Math.min(...compact.map(p => p.y))).toBeCloseTo(0.98);
  expect(Math.max(...compact.map(p => p.y))).toBeCloseTo(1.98);
  expect(Math.min(...patch.map(p => p.y))).toBeCloseTo(0.98);
  expect(Math.max(...patch.map(p => p.y))).toBeCloseTo(1.98);
  expect(Math.min(...patch.map(p => p.x))).toBe(-1);
  expect(Math.max(...patch.map(p => p.x))).toBe(1);
});

it("clips beams at a return, exterior wall and partially shading eave", () => {
  for (const y of [-0.5, 0.5]) expect(sunPatches(room, { ...model, walls: [wall(y)] }, sun, 0)).toEqual([]);
  const roof = { outline: [{ x: -3, y: -1 }, { x: 3, y: -1 }, { x: 3, y: 1 }, { x: -3, y: 1 }],
    thickness: 0.2, undersideAt: () => 2.5 };
  const shaded = sunPatches(room, { ...model, eaves: [roof] }, sun, 0);
  expect(shaded.length).toBeGreaterThan(0);
  expect(shaded.length).toBeLessThan(sunPatches(room, model, sun, 0).length);
});

it("does not invent patches without direct light or verified geometry", () => {
  expect(sunPatches(room, model, { ...sun, y: -sun.y }, 0)).toEqual([]);
  expect(sunPatches(room, model, { ...sun, z: -sun.z }, 0)).toEqual([]);
  expect(sunPatches(room, { ...model, incomplete: true }, sun, 0)).toEqual([]);
  expect(sunPatches({ ...room, windows: [] }, model, sun, 0)).toEqual([]);
});
