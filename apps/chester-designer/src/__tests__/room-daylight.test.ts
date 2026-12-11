// @mutinybim-bare-kernel: synthetic, renderer-free solar geometry.
import { bestSunRooms, estimateRoomSun, type DaylightContext, type SunWindow } from "../room-daylight";

const site = { latBandDeg: 45, trueNorthDeg: 0 };
const windowAt = (side: keyof typeof normals): SunWindow => {
  const outward = normals[side];
  return {
    hostId: side, centre: { x: 2 * outward.x, y: 2 * outward.y, z: 1.5 },
    along: { x: outward.y, y: -outward.x }, outward, width: 1, height: 1,
  };
};
const normals = {
  North: { x: 0, y: 1 }, East: { x: 1, y: 0 },
  South: { x: 0, y: -1 }, West: { x: -1, y: 0 },
};
const faces = Object.keys(normals) as (keyof typeof normals)[];
const box = (both = false): DaylightContext => ({
  rooms: both ? [{ id: "all", name: "All windows", windows: faces.map(windowAt) }]
    : faces.map(side => ({ id: side, name: side, windows: [windowAt(side)] })),
  walls: faces.map(id => {
    const { centre: c, along: a } = windowAt(id);
    return { id, a: { x: c.x - a.x * 2, y: c.y - a.y * 2 }, b: { x: c.x + a.x * 2, y: c.y + a.y * 2 },
      spanAt: () => [0, 3] };
  }),
  eaves: [],
  incomplete: false,
});

it("orders the four single-window views of a synthetic box in winter", () => {
  const [north, east, south, west] = estimateRoomSun(site, box());
  expect(south.dates![0].total).toBeGreaterThan(east.dates![0].total);
  expect(south.dates![0].total).toBeGreaterThan(west.dates![0].total);
  expect(north.dates![0].total).toBe(0);
  const rotated = estimateRoomSun({ ...site, trueNorthDeg: 180 }, box());
  expect(rotated[0].dates![0].total).toEqual(south.dates![0].total);
});

it("counts the room once per sample and admits more total sun in summer", () => {
  const [room] = estimateRoomSun(site, box(true));
  expect(room.dates![2].total).toBeGreaterThan(room.dates![1].total);
  expect(room.dates![1].total).toBeGreaterThan(room.dates![0].total);
  expect(room.dates![2].total).toBeLessThan(17);
});

it("subtracts shadows from a modeled wall and roof overhang without inventing unmodeled shade", () => {
  const open = box(), wall = {
    id: "return", a: { x: -4, y: -3 }, b: { x: 4, y: -3 }, spanAt: (): [number, number] => [0, 5],
  };
  const roof = { outline: [{ x: -3, y: -3.5 }, { x: 3, y: -3.5 }, { x: 3, y: -1 }, { x: -3, y: -1 }],
    thickness: 0.2, undersideAt: () => 2.2 };
  const [,, hasSun] = estimateRoomSun(site, open);
  const [,, behindWall] = estimateRoomSun(site, { ...open, walls: [...open.walls, wall] });
  const [,, underEave] = estimateRoomSun(site, { ...open, eaves: [roof] });
  expect(behindWall.dates![0].total).toBeLessThan(hasSun.dates![0].total);
  expect(underEave.dates![2].total).toBeLessThan(hasSun.dates![2].total);
  const [,, outsideFootprint] = estimateRoomSun(site, { ...open, eaves: [{ ...roof, outline: roof.outline.map(p => ({ x: p.x + 20, y: p.y })) }] });
  expect(outsideFootprint.dates![2].total).toEqual(hasSun.dates![2].total);
});

it("picks only rooms with positive ranked sun and refuses missing modeled geometry", () => {
  const eastWest = box();
  eastWest.rooms = eastWest.rooms.filter(r => r.id === "East" || r.id === "West");
  const rows = estimateRoomSun(site, eastWest);
  expect(bestSunRooms(rows, 2, "morning")).toEqual(["East"]);
  expect(bestSunRooms(rows, 2, "evening")).toEqual(["West"]);
  const unknown = estimateRoomSun(site, { ...eastWest, incomplete: true });
  expect(unknown.every(r => r.dates === null)).toBe(true);
  expect(bestSunRooms(unknown, 2, "evening")).toEqual([]);
});
