import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";
import type { House, Point, Result } from "./house";
import { prepare } from "./furnish-context";
import { offset, snap, twist, type Pose } from "./furnish-geometry";
import { halos, type Halo } from "./furnish-halos";
import { accessFor, placeDesign, tvPose, type Item } from "./furnish-model";
import type { Design } from "./furnish-catalogue";
import { measure, previewLayer, type Hit } from "./furnish-scene";

export type FurnitureViewer = Pick<ModelViewer3D, "scene" | "claimPointer" | "pickNative" | "pickSurface" | "planPointAt" |
  "gameWalking" | "getMode" | "setMode" | "frame">;
export interface Tools {
  stage: HTMLElement;
  house: House;
  viewer: FurnitureViewer;
  active(): boolean;
  select(id: string): void;
  land(result: Result, done: string, retry?: () => Result): boolean;
}
export interface Readout { message: string; checks: Halo[]; mode: "measure" | "place" | "inspect" }
interface Drag {
  from?: Item; design?: Design; pose: Pose; release: () => void;
  pointers: Map<number, Point>; origin: Point; grab: Point; changed: boolean;
  twistStart?: Point[]; startTurn: number; valid: boolean;
}
const client = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
const idle = "Drag a piece or tap to place it. Twist with two fingers to turn.";

export function attachTools(tools: Tools, scheme: "light" | "dark", data: ReturnType<typeof prepare>,
  notify: (readout: Readout) => void) {
  const { stage, viewer, house } = tools;
  const layer = previewLayer(viewer.scene, scheme, () => { Object.assign(viewer, { renderDirty: true }); });
  let arm: Design | undefined, angle = 0, measuring = false, drag: Drag | undefined;
  let points: Hit[] = [], frame = 0, pending: Point | undefined;
  const update = (message: string, checks: Halo[] = []) => notify({
    mode: arm ? "place" : measuring ? "measure" : "inspect", message, checks,
  });
  function reset() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; pending = undefined;
    drag?.release(); drag = undefined;
    arm = undefined; points = []; measuring = false;
    layer.hide();
  }
  function cancel() { reset(); update(idle); }
  function armPiece(d: Design, turn: number) {
    reset();
    arm = d; angle = turn;
    update("Tap the floor for " + d.label.toLowerCase() + ". Twist to turn.");
  }
  function record(e: PointerEvent) {
    const hit = viewer.pickSurface(e.clientX, e.clientY);
    if (!hit) { update("Distance not proven. Tap a visible surface."); return; }
    if (points.length === 2) points = [];
    points.push(hit.point);
    layer.ruler(points);
    update(points.length === 1 ? "Tap the other surface." : measure(points[0], points[1]));
  }
  const onStage = (p: Point) => {
    const target = document.elementFromPoint(p.x, p.y);
    return !!target && stage.contains(target);
  };
  function floor(p: Point): Point | undefined {
    const at = viewer.planPointAt(p.x, p.y, 0);
    return at && { x: at.x / 1000, y: at.y / 1000 } || undefined;
  }
  function draw(d: Drag, guide: string) {
    const name = d.design?.label ?? d.from!.name;
    const checks = halos(d.pose, d.from?.access ?? accessFor(name), data.context(d.from?.id));
    layer.show(d.pose, checks, d.design ? d.design.height / 1000 : d.from!.height, !!d.design || d.changed, d.design);
    update(name + " · " + guide + " · modelled " + Math.round(d.pose.turn) + "°", checks);
  }
  function preview(cursor: Point) {
    if (!drag) return;
    const d = drag;
    const at = onStage(cursor) && floor(cursor);
    d.valid = !!at;
    if (!at) {
      layer.hide();
      update("Move over the house to preview. Release here to cancel.");
      return;
    }
    const pointers = [...d.pointers.values()];
    const turn = pointers.length === 2 && d.twistStart ? d.startTurn + twist(d.twistStart, pointers) : d.pose.turn;
    const raw = { ...d.pose, at: { x: at.x - d.grab.x, y: at.y - d.grab.y }, turn };
    const s = snap(raw, data.walls, data.rugs.filter(p => p.id !== d.from?.id));
    d.pose = { ...raw, at: s.at };
    draw(d, s.guide);
  }
  function begin(e: PointerEvent, d: Drag) {
    const target = e.currentTarget instanceof HTMLElement ? e.currentTarget : stage;
    target.setPointerCapture?.(e.pointerId);
    drag = d;
    e.stopImmediatePropagation();
    e.preventDefault();
  }
  function start(e: PointerEvent, chosen?: Design) {
    if (e.button !== 0 || !tools.active() || viewer.gameWalking()) return;
    const cursor = client(e);
    if (drag) {
      e.stopImmediatePropagation();
      if (drag.pointers.size >= 2) return;
      drag.pointers.set(e.pointerId, cursor);
      drag.startTurn = drag.pose.turn;
      drag.twistStart = [...drag.pointers.values()];
      stage.setPointerCapture?.(e.pointerId);
      return;
    }
    if (measuring) { e.stopImmediatePropagation(); e.preventDefault(); record(e); return; }
    const at = floor(cursor);
    if (!at && !chosen) return;
    const design = chosen ?? arm;
    const hit = !design && viewer.pickNative(cursor.x, cursor.y, id => data.items.some(i => i.id === id && i.loose));
    const from = hit ? data.items.find(i => i.id === hit.elementId) : undefined;
    if (!design && !from) return;
    const pose: Pose = design ? { at: at ?? { x: 0, y: 0 }, width: design.width / 1000,
      depth: design.depth / 1000, turn: angle } : { ...from! };
    begin(e, {
      from, design, pose, release: viewer.claimPointer("chester-furniture"),
      pointers: new Map([[e.pointerId, cursor]]), startTurn: pose.turn, origin: cursor, changed: false,
      grab: from && at ? { x: at.x - from.at.x, y: at.y - from.at.y } : { x: 0, y: 0 },
      valid: !chosen,
    });
    if (!chosen && !from) preview(cursor);
    else if (from) draw(drag!, "selected");
  }
  function down(e: PointerEvent) { start(e); }
  function move(e: PointerEvent) {
    if (!drag?.pointers.has(e.pointerId)) return;
    e.stopImmediatePropagation();
    drag.pointers.set(e.pointerId, client(e));
    if (!drag.changed && drag.pointers.size < 2 && Math.hypot(e.clientX - drag.origin.x, e.clientY - drag.origin.y) < 4) return;
    drag.changed = true;
    pending = [...drag.pointers.values()][0];
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (pending) preview(pending); });
  }
  function commit(d: Drag) {
    const pose = d.pose, source = d.from;
    const before = house.raw;
    const apply = (force: boolean) => {
      if (house.raw !== before) return { ok: false, error: "The house changed. Place the piece again." };
      if (!source) return placeDesign(house, d.design!, pose.at, pose.turn, force);
      const origin = house.el(source.id).position;
      const centre = offset({ x: 0, y: 0 }, source.at.x - origin.x / 1000, source.at.y - origin.y / 1000, pose.turn - source.turn);
      const commands = house.moveCommands(source.id, { x: pose.at.x - centre.x, y: pose.at.y - centre.y, turn: pose.turn });
      const r = house.apply(commands, "move " + source.name, [source.id], { force });
      return { ...r, id: source.id };
    };
    const result: Result = apply(false);
    if (tools.land(result, "", () => apply(true)) && result.id) tools.select(result.id);
    else if (!result.ok) update("Placement declined. Check the finding before trying again.");
  }
  function up(e: PointerEvent) {
    if (!drag?.pointers.has(e.pointerId)) return;
    e.stopImmediatePropagation();
    const d = drag;
    if (d.changed || d.valid && d.design) {
      d.pointers.set(e.pointerId, client(e));
      preview([...d.pointers.values()][0]);
    }
    if (d.pointers.size === 2) {
      d.pointers.delete(e.pointerId);
      const p = [...d.pointers.values()][0], at = floor(p);
      if (at) d.grab = { x: at.x - d.pose.at.x, y: at.y - d.pose.at.y };
      d.origin = p; d.twistStart = undefined;
      if (frame) cancelAnimationFrame(frame);
      frame = 0; pending = undefined;
      return;
    }
    const keepArmed = !d.valid && !d.changed && d.design;
    reset();
    if (keepArmed) { armPiece(keepArmed, d.pose.turn); return; }
    if (!d.valid || !tools.active() || viewer.gameWalking()) { update(idle); return; }
    if (d.from && !d.changed) { tools.select(d.from.id); return; }
    commit(d);
  }
  function interrupted(e: PointerEvent) { if (drag?.pointers.has(e.pointerId)) cancel(); }
  function key(e: KeyboardEvent) { if (e.key === "Escape") cancel(); }
  stage.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", interrupted, true);
  window.addEventListener("lostpointercapture", interrupted, true);
  window.addEventListener("blur", cancel);
  window.addEventListener("keydown", key);
  return {
    armPiece, cancel,
    dragIn(e: PointerEvent, d: Design, turn: number) {
      if (drag) return;
      armPiece(d, turn);
      start(e, d);
    },
    ruler() { reset(); measuring = true; update("Tap a visible surface, then a second one."); },
    tv(d: Design) {
      reset();
      const pose = tvPose(house, d);
      if (!pose) { update("Not proven. The bookcase wall needs one matching opening and floor."); return; }
      commit({ pose, design: d, startTurn: 0, pointers: new Map(), grab: pose.at, origin: pose.at, valid: true, changed: true, release() {} });
    },
    inspect(p: Item) {
      const checks = halos(p, p.access, data.context(p.id));
      layer.show(p, checks, p.height, false);
      update(p.name + " · modelled " + Math.round(p.turn) + "°", checks);
    },
    dispose() {
      reset();
      stage.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", interrupted, true);
      window.removeEventListener("lostpointercapture", interrupted, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key);
      layer.dispose();
    },
  };
}
