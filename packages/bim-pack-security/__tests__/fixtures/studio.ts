import { asElementId, asRevision, DEFAULT_SETTINGS, type BimElement, type Level, type ModelState, type Opening, type Room, type Wall } from "@permitzip/bim-kernel";
const base = (id: string) => ({
  id: asElementId(id),
  version: 0,
  authoredRev: {}
});
export const level: Level = {
  ...base("L1"),
  kind: "level",
  name: "Fixture level",
  elevationMm: 0
};
export const wall = (id: string, a: number[], b: number[]): Wall => ({
  ...base(id),
  kind: "wall",
  start: {
    x: a[0]!,
    y: a[1]!
  },
  end: {
    x: b[0]!,
    y: b[1]!
  },
  height: 3000,
  thickness: 150,
  wallType: "synthetic"
});
export function outlineWalls(points: number[][], prefix = "W") {
  return points.map((p, i) => wall(prefix + i, p, points[(i + 1) % points.length]!));
}
export const rectangle = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
export function room(id: string, outline: number[][]): Room {
  return {
    ...base(id),
    kind: "room",
    number: id,
    name: id,
    areaSqM: 0,
    outline: outline.map(([x, y]) => ({
      x: x!,
      y: y!
    }))
  };
}
export function opening(id = "D1", x = 1500): Opening {
  return {
    ...base(id),
    kind: "opening",
    openingType: "door",
    mark: id,
    hostId: asElementId("W0"),
    offset: x,
    position: {
      x,
      y: 0
    },
    width: 1000,
    height: 2000,
    values: {
      "architecture.door_operation": "SINGLE_SWING_LEFT"
    }
  };
}
export function model(...els: BimElement[]): ModelState {
  return {
    modelId: "Synthetic rectangle",
    revision: asRevision(0),
    settings: DEFAULT_SETTINGS,
    connections: [],
    elements: Object.fromEntries(els.map(el => [el.id, el]))
  };
}
export const specimen = () => model(level, ...outlineWalls(rectangle), room("R1", rectangle), opening());
export const source = {
  sourceY: "south"
} as const;
