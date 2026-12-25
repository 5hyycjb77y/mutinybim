/** A finger on a wall, and how thick the model says that wall is, in the whole viewer. */
import { DEFAULT_SETTINGS, planCommit, withUpgradePolicy, type ModelState, type UnitSystem, type Wall } from "@permitzip/bim-kernel";
import { ModelViewer3D } from "../src/viewer";
import { wallSide, wristText, type WallTouch, type WristText } from "../src/walk-wrist";
import { headlessViewer } from "./headless-viewer";

jest.mock("three", () => jest.requireActual("./headless-viewer").headlessThree(jest.requireActual("three")));
jest.mock("@thatopen/fragments", () => jest.requireActual("./headless-viewer").headlessFragments());

type Plan = readonly [x: number, y: number];
type Command = { readonly type: string } & Readonly<Record<string, unknown>>;
const point = ([x, y]: Plan) => ({ x, y });
const wall = (elementId: string, start: Plan, end: Plan, thicknessMm: number): Command =>
  ({ type: "create_element", elementId, levelId: "L1", kind: "wall", placement: { kind: "line", start: point(start), end: point(end) }, size: { thicknessMm, heightMm: 2700 } });
const thick = (id: string, thicknessMm: number): Command => ({ type: "set_element_thickness", elementIds: [id], thicknessMm });
const SITE: readonly Command[] = [
  { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
  { type: "create_element", elementId: "floor", levelId: "L1", kind: "slab", placement: { kind: "area", outline: [[-10_000, -10_000], [10_000, -10_000], [10_000, 10_000], [-10_000, 10_000]].map(([x, y]) => ({ x, y })) }, size: { thicknessMm: 150 } },
];

const open = new Set<() => void>();
afterEach(() => { for (const close of open) close(); open.clear(); });

/** Someone at `at`, looking level toward `to`. */
function walkIn(at: Plan, to: Plan, unitSystem: UnitSystem, ...built: readonly Command[]) {
  let model: ModelState = { modelId: "wrist", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: { ...DEFAULT_SETTINGS, unitSystem } };
  let n = 0;
  const run = (commands: readonly Command[]) => {
    for (const command of commands) {
      const request = { idempotencyKey: `edit-${++n}`, baseRevision: model.revision, actor: { id: "agent:test", name: "Test", kind: "agent" }, command } as unknown as Parameters<typeof planCommit>[2];
      const done = withUpgradePolicy(() => true, () => planCommit(model, [], request, () => "2026-12-24T00:00:00.000Z", []));
      if (!done.ok) throw new Error(`${command.type}: ${done.error.message}`);
      model = done.model;
    }
  };
  run([...SITE, ...built]);
  const { viewer, pass, dispose } = headlessViewer(ModelViewer3D);
  open.add(dispose);
  viewer.setAuthored(model);
  const scene = ([x, y]: Plan) => ({ x: x / 1000, y: 0, z: -y / 1000 });
  viewer.dropIntoGameWalk(scene(at), scene(to));
  viewer.startWalkUse(() => {});
  const heard: (WallTouch | null)[] = [];
  viewer.onWallTouch((touch) => heard.push(touch));
  const inside = viewer as unknown as {
    walkUse: { wrist: { text: WristText | null }; hands: { hands: readonly { busy(): boolean }[] } };
    gameWalk: { pose(): object; adopt(pose: object): void };
    ghostRoot: { children: readonly unknown[] };
  };
  pass(1);
  return {
    viewer, pass, heard,
    text: () => inside.walkUse.wrist.text,
    /** Which hands are on something: left, right. */
    hands: () => inside.walkUse.hands.hands.map((hand) => hand.busy()),
    ghosts: () => inside.ghostRoot.children.length,
    stand: (next: Plan, seconds = 1) => { inside.gameWalk.adopt({ ...inside.gameWalk.pose(), x: next[0] / 1000, z: -next[1] / 1000 }); pass(seconds); },
    turn: (yaw: number) => { inside.gameWalk.adopt({ ...inside.gameWalk.pose(), yaw }); pass(1); },
    edit: (...commands: readonly Command[]) => { run(commands); viewer.setAuthored(model); pass(0.05); },
  };
}

/** Its near face is 650 mm off from the origin, and the walker looks at it square. */
const AHEAD = wall("w", [-3000, 712], [3000, 712], 124);

it("reads the wall under the finger, and reads it again when the wall is edited", () => {
  const me = walkIn([0, 0], [0, 5000], "metric", AHEAD);
  expect(me.text()).toMatchObject({ over: "Wall", main: "124 mm", under: "", proposed: false });
  expect(me.hands()).toEqual([false, true]);
  const touch = me.viewer.touchedWall();
  expect(touch).toMatchObject({ wallId: "w", thicknessMm: 124, side: "right" });
  expect(touch?.at.y).toBeCloseTo(650, 0);
  expect(touch?.out.x).toBeCloseTo(0, 6);
  expect(touch?.out.y).toBeCloseTo(-1, 6);

  me.edit(thick("w", 190));
  expect(me.text()?.main).toBe("190 mm");
  expect(me.viewer.touchedWall()).toMatchObject({ thicknessMm: 190 });
  me.pass(0.3);
  expect(me.viewer.touchedWall()?.at.y).toBeCloseTo(617, 0);
  expect(me.heard.map((one) => one?.thicknessMm ?? null)).toEqual([124, 190]);
});

it("goes blank when the wall is deleted", () => {
  const me = walkIn([0, 0], [0, 5000], "metric", AHEAD);
  expect(me.text()).not.toBeNull();
  me.edit({ type: "delete_elements", ids: ["w"], policy: "cascade" });
  expect(me.text()).toBeNull();
  expect(me.viewer.touchedWall()).toBeNull();
  me.pass(1);
  expect(me.hands()).toEqual([false, false]);
  expect(me.heard.at(-1)).toBeNull();
});

it("is blank 2 m off and at arm's length reads, whichever way they get there", () => {
  const me = walkIn([0, -1350], [0, 5000], "metric", AHEAD);
  expect(me.text()).toBeNull();
  expect(me.hands()).toEqual([false, false]);
  me.stand([0, -700]);
  expect(me.text()?.main).toBe("124 mm");
  expect(me.hands()).toEqual([false, true]);
  // Backing off keeps the finger on it until it is out of reach.
  for (let y = 0; y >= -760; y -= 40) me.stand([0, y], 0.1);
  expect(me.hands()).toEqual([false, true]);
  me.stand([0, -1350], 0.2);
  expect(me.text()).toBeNull();
  me.pass(1);
  expect(me.hands()).toEqual([false, false]);
});

it("leaves the hand down as they walk by, and off anything that is not a wall", () => {
  const me = walkIn([-2000, 0], [-2000, 5000], "metric", AHEAD);
  me.turn(Math.PI);
  expect(me.text()).toBeNull();
  const by = walkIn([-2500, 0], [-2500, 5000], "metric", wall("w", [-3000, 5000], [3000, 5000], 124), wall("near", [-2000, 712], [3000, 712], 124));
  for (let x = -1900; x < 1900; x += 60) {
    by.stand([x, 0], 0.03);
    expect(by.hands()).toEqual([false, false]);
  }
});

it("prints an inch model's sizes as its sheets do, with the exact millimeters under them", () => {
  const me = walkIn([0, 0], [0, 5000], "imperial", AHEAD);
  expect(me.text()).toMatchObject({ main: '4 7/8"', under: "124 mm" });
  const one = { kind: "wall", thickness: 190, wallType: "Interior partition" } as Wall;
  // 7 1/2" is 190.5 mm, near enough to say plainly. 7" and 1/32 is not.
  expect(wristText(one, "imperial", false)).toMatchObject({ over: "Interior partition", main: '7 1/2"', under: "190 mm" });
  expect(wristText({ ...one, thickness: 178.6 }, "imperial", false).main).toMatch(/"±$/);
  expect(wristText({ ...one, thickness: 123.8 }, "metric", false).main).toBe("123.8 mm");
});

it("never shows a guest what the wall is called", () => {
  const me = walkIn([0, 0], [0, 5000], "metric", { type: "add_architecture", levelId: "L1", walls: [{ wallId: "w", start: { x: -3000, y: 712 }, end: { x: 3000, y: 712 }, thicknessMm: 124, wallType: "Vault partition P-9" }], openings: [], rooms: [], casework: [] });
  expect(me.text()?.over).toBe("Vault partition P-9");
  me.viewer.shareWalk(() => {}, () => {}, true);
  me.pass(0.2);
  expect(me.text()).toEqual({ over: "Wall", main: "124 mm", under: "", proposed: false });
});

it("shows a proposed thickness as a ghost and says so, and edits nothing", () => {
  const me = walkIn([0, 0], [0, 5000], "metric", AHEAD);
  expect(me.viewer.proposeWall({ wallId: "other", thicknessMm: 190 })).toBe(false);
  expect(me.viewer.proposeWall({ wallId: "w", thicknessMm: 190 })).toBe(true);
  me.pass(0.1);
  expect(me.text()).toEqual({ over: "Proposed", main: "190 mm", under: "now 124 mm", proposed: true });
  expect(me.ghosts()).toBeGreaterThan(0);
  expect(me.viewer.touchedWall()?.thicknessMm).toBe(124);
  // The finger stays on it wherever they look.
  me.turn(0.5);
  expect(me.viewer.touchedWall()?.wallId).toBe("w");
  // Once the edit lands the ghost has nothing left to add.
  me.edit(thick("w", 190));
  expect(me.ghosts()).toBe(0);
  expect(me.viewer.proposeWall(null)).toBe(true);
  me.pass(0.1);
  expect(me.text()).toMatchObject({ main: "190 mm", proposed: false });
});

it("drops a proposal with its wall, and with the walk", () => {
  const me = walkIn([0, 0], [0, 5000], "metric", AHEAD, wall("v", [-3000, 5000], [3000, 5000], 200));
  me.viewer.proposeWall({ wallId: "w", thicknessMm: 190, says: "Too thick" });
  me.pass(0.1);
  expect(me.text()?.over).toBe("Too thick");
  me.edit({ type: "delete_elements", ids: ["w"], policy: "cascade" });
  expect(me.ghosts()).toBe(0);
  expect(me.text()).toBeNull();
  const you = walkIn([0, 0], [0, 5000], "metric", AHEAD);
  you.viewer.proposeWall({ wallId: "w", thicknessMm: 190 });
  you.viewer.setGameWalk(false);
  expect(you.ghosts()).toBe(0);
  expect(you.viewer.touchedWall()).toBeNull();
});

it("tells a wall's sides from its ends", () => {
  const line = { start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } };
  expect(wallSide(line, { x: 0, y: 1 })).toBe("left");
  expect(wallSide(line, { x: 0, y: -1 })).toBe("right");
  expect(wallSide(line, { x: 1, y: 0 })).toBe("edge");
  expect(wallSide(line, { x: 0, y: 0 })).toBe("edge");
});
