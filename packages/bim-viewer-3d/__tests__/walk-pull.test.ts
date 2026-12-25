/** Changing the wall under a walker's finger, in the whole viewer: what is asked for, and that the walk edits nothing itself. */
import { walkGameSchema } from "@permitzip/bim-kernel";
import { AHEAD, leave, thick, walkIn, wall } from "./wall-walk";

jest.mock("three", () => jest.requireActual("./headless-viewer").headlessThree(jest.requireActual("three")));
jest.mock("@thatopen/fragments", () => jest.requireActual("./headless-viewer").headlessFragments());

afterEach(leave);

/** Someone who may edit, with their finger on a wall. */
function editing(...place: Parameters<typeof walkIn>) {
  const me = walkIn(...place);
  const edits: [string, number][] = [];
  const stop = me.viewer.startWallPull({ edit: (id, mm) => edits.push([id, mm]) });
  return { ...me, edits, stop };
}
const press = (code: string, more: KeyboardEventInit = {}, on: EventTarget = window) => {
  const event = new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true, ...more });
  on.dispatchEvent(event);
  return event;
};

it("asks for 10 mm more or less with + and -, once a press, and leaves the wall to whoever edits", () => {
  const me = editing([0, 0], [0, 5000], "metric", AHEAD);
  expect(press("Equal", { shiftKey: true }).defaultPrevented).toBe(true);
  press("Equal", { repeat: true });
  press("NumpadSubtract");
  expect(me.edits).toEqual([["w", 134], ["w", 114]]);
  me.pass(0.2);
  expect(me.text()?.main).toBe("124 mm");
  // It counts from what the model has now.
  me.edit(thick("w", 190));
  press("Minus");
  expect(me.edits.at(-1)).toEqual(["w", 180]);
});

it("leaves + and - alone with no wall in reach, in a browser shortcut, in a field and once it stops", () => {
  const far = editing([0, -1350], [0, 5000], "metric", AHEAD);
  expect(press("Equal").defaultPrevented).toBe(false);
  expect(far.edits).toEqual([]);
  leave();
  const me = editing([0, 0], [0, 5000], "metric", AHEAD);
  expect(press("Equal", { metaKey: true }).defaultPrevented).toBe(false);
  press("Minus", { ctrlKey: true });
  const field = document.body.appendChild(document.createElement("input"));
  press("Equal", {}, field);
  field.remove();
  me.stop();
  press("Equal");
  expect(me.edits).toEqual([]);
});

it("is out of a player's hands: a game keeps them, and leaving the walk ends it", () => {
  const me = editing([0, 0], [0, 5000], "metric", AHEAD);
  const game = me.viewer.startWalkGame(walkGameSchema.parse({
    version: 1, title: "Tag", bindings: { levels: { floor: "L1" }, places: { start: { level: "floor", x: 0, y: 0, turnDeg: 90 } } }, roles: [{ id: "it", name: "It", start: "start" }],
  }), () => {});
  press("Equal");
  me.pass(1);
  expect(me.viewer.touchedWall()).toBeNull();
  press("Equal");
  expect(me.edits).toEqual([]);
  game?.dispose();
  me.pass(1);
  press("Equal");
  expect(me.edits).toEqual([["w", 134]]);
  me.viewer.setGameWalk(false);
  press("Equal");
  expect(me.edits).toHaveLength(1);
});

it.each([["in front of", 0, 1], ["behind", 1424, -1]])("moves someone who stands right %s a wall out of it when it grows, with room to walk off", (_, y, away) => {
  // As near as walking lets them: 320 mm from the face, which comes 98 mm nearer.
  const face = 712 - away * 62;
  const me = walkIn([0, y], [0, 712], "metric", AHEAD, wall("back", [-3000, 712 - away * 2500], [3000, 712 - away * 2500], 124));
  me.stand([0, face - away * 320], 0.2);
  me.edit(thick("w", 320));
  me.pass(0.5);
  const at = me.at();
  expect(Math.abs(at.y - 712)).toBeGreaterThanOrEqual(160 + 320 - 1);
  // Still on the side they were on, and no more than a small step back.
  expect(Math.sign(712 - at.y)).toBe(away);
  expect(Math.abs(at.y - (face - away * 320))).toBeLessThan(250);
  me.walk("KeyS", 0.5);
  expect(Math.hypot(me.at().x - at.x, me.at().y - at.y)).toBeGreaterThan(500);
});
