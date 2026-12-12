// @mutinybim-bare-kernel: exercise the actual pointer listeners with a phone-width host.
import { lookAround, stickAxis, walkInput, walkStep } from "../walk-input";

function setup() {
  const surface = document.createElement("div"), stick = document.createElement("button"), knob = document.createElement("span");
  surface.style.width = "375px";
  surface.setPointerCapture = stick.setPointerCapture = jest.fn();
  stick.getBoundingClientRect = () => ({ left: 10, top: 500, width: 100, height: 100 }) as DOMRect;
  const actions = { tap: jest.fn(), turn: jest.fn(), exit: jest.fn() };
  return { surface, stick, actions, input: walkInput(surface, stick, knob, actions) };
}
function send(host: HTMLElement, type: string, pointerId: number, clientX: number, clientY: number) {
  host.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY, button: 0 }), { pointerId }));
}

it("supports independent simultaneous thumbs and releases the stick after cancellation", () => {
  const { surface, stick, actions, input } = setup();
  try {
    send(stick, "pointerdown", 4, 60, 502);
    send(surface, "pointerdown", 9, 259, 510);
    send(surface, "pointermove", 9, 329, 516);
    send(surface, "pointerup", 9, 329, 516);
    expect(actions.turn).toHaveBeenCalledWith(70, 6);
    expect(actions.tap).not.toHaveBeenCalled();
    expect(input.axis()).toEqual({ x: 0, y: 1 });
    send(stick, "pointercancel", 4, 60, 502);
    expect(input.axis()).toEqual({ x: 0, y: 0 });
    send(surface, "pointerdown", 7, 295, 512);
    send(surface, "pointerup", 7, 297, 511);
    expect(actions.tap).toHaveBeenCalledWith(297, 511);
  } finally { input.dispose(); }
});
it("turns movement with the camera and clamps look and diagonal speed", () => {
  const step = walkStep(Math.PI / 2, stickAxis(0, 1), 0.05);
  expect(step.x).toBeCloseTo(-0.0825);
  expect(step.y).toBeCloseTo(0);
  const axis = stickAxis(1, 1);
  expect(Math.hypot(axis.x, axis.y)).toBeCloseTo(1);
  expect(lookAround({ x: 0, y: 0, yaw: 0, pitch: 0 }, 20, 9999)).toMatchObject({ yaw: -0.1, pitch: -1.4 });
});
it("releases keys on blur and removes listeners on exit", () => {
  const { input, actions } = setup();
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
  expect(input.axis().x).toBe(-1);
  window.dispatchEvent(new Event("blur"));
  expect(input.axis().x).toBe(0);
  input.dispose();
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" }));
  expect(actions.exit).not.toHaveBeenCalled();
});
