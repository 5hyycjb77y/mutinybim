import type { XY } from "./walk-map";
import type { WalkPose } from "./walk-views";

/** Stick x = strafe right, y = forward. Clamp radial travel so a diagonal is no faster. */
export function stickAxis(right: number, forward: number): XY {
  const magnitude = Math.hypot(right, forward);
  if (magnitude < 0.08) return { x: 0, y: 0 };
  const gain = 1 / Math.max(1, magnitude);
  return { x: right * gain, y: forward * gain };
}

export function walkStep(yaw: number, stick: XY, seconds: number) {
  const s = Math.sin(yaw), c = Math.cos(yaw), travel = 1.65 * Math.min(Math.max(0, seconds), 0.1);
  return { x: travel * (stick.x * c - stick.y * s), y: travel * (stick.y * c + stick.x * s) };
}

export function lookAround(pose: WalkPose, dx: number, dy: number) {
  return { ...pose, yaw: pose.yaw - dx * 0.005, pitch: Math.min(1.4, Math.max(-1.4, pose.pitch - dy * 0.005)) };
}

const keys: Record<string, "left" | "right" | "forward" | "back"> = {
  KeyW: "forward", KeyS: "back", KeyA: "left", KeyD: "right",
  ArrowUp: "forward", ArrowDown: "back", ArrowLeft: "left", ArrowRight: "right",
};

type Actions = { tap(x: number, y: number): void; turn(dx: number, dy: number): void; exit(): void };
export function walkInput(surface: HTMLElement, stick: HTMLElement, knob: HTMLElement, actions: Actions) {
  const handlers = new AbortController(), options = { signal: handlers.signal };
  const held = new Set<string>();
  let look: { id: number; x: number; y: number; moved: boolean } | undefined;
  let thumb: number | undefined;
  let tilt = { x: 0, y: 0 };

  const resetThumb = () => {
    thumb = undefined;
    tilt = { x: 0, y: 0 };
    knob.style.transform = "";
  };
  const reset = () => { resetThumb(); look = undefined; held.clear(); };
  window.addEventListener("blur", reset, options);
  document.addEventListener("visibilitychange", reset, options);
  window.addEventListener("keydown", e => {
    if (e.code === "Escape") { actions.exit(); return; }
    if (!keys[e.code] || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    held.add(e.code);
  }, options);
  window.addEventListener("keyup", e => { held.delete(e.code); }, options);
  function dragStick(e: PointerEvent) {
    if (thumb !== e.pointerId) return;
    const box = stick.getBoundingClientRect(), reach = Math.max(1, box.width * 0.32);
    tilt = stickAxis((e.clientX - box.left - box.width / 2) / reach, (box.top + box.height / 2 - e.clientY) / reach);
    knob.style.transform = `translate(${tilt.x * reach}px,${-tilt.y * reach}px)`;
  }
  stick.addEventListener("pointerdown", e => {
    if (thumb != null || e.button !== 0) return;
    thumb = e.pointerId;
    stick.setPointerCapture(thumb);
    dragStick(e);
  }, options);
  stick.addEventListener("pointermove", dragStick, options);
  surface.addEventListener("pointerdown", e => {
    if (look || e.button !== 0) return;
    surface.setPointerCapture(e.pointerId);
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  }, options);
  surface.addEventListener("pointermove", e => {
    if (look?.id !== e.pointerId) return;
    const dx = e.clientX - look.x, dy = e.clientY - look.y;
    if (!look.moved && Math.hypot(dx, dy) < 5) return;
    actions.turn(dx, dy);
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: true };
  }, options);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    stick.addEventListener(type, e => { if (thumb === e.pointerId) resetThumb(); }, options);
    surface.addEventListener(type, e => {
      if (look?.id !== e.pointerId) return;
      const tap = !look.moved && type === "pointerup" && Math.hypot(e.clientX - look.x, e.clientY - look.y) < 5;
      look = undefined;
      if (tap) actions.tap(e.clientX, e.clientY);
    }, options);
  }
  return {
    axis() {
      const pressed = new Set(Array.from(held, code => keys[code]));
      return stickAxis(tilt.x + Number(pressed.has("right")) - Number(pressed.has("left")),
        tilt.y + Number(pressed.has("forward")) - Number(pressed.has("back")));
    },
    reset,
    dispose() { handlers.abort(); reset(); },
  };
}
