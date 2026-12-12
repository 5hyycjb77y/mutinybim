// 519 Chester: the designer's own app. Pictures and plain words on top; MutinyBIM's kernel underneath keeps the room
// true (sizes, clearances, clashes). Runs on main's realistic viewer (#882) with the kernel in the browser; a static
// site, no server. See ../README.md.
import * as THREE from "three";
import { ModelViewer3D, VisualAssetManager, kernelToScene } from "@permitzip/bim-viewer-3d";
import { partFootprint, type ElementId, type ModelState } from "@permitzip/bim-kernel";
import { boot, House, inside, partTypeFor, beamTypeFor, type Problem, type Result } from "./house";
import { callWalls, wallName, type Framing, type WallCall } from "./walls";
import { sizeBeam, DEFAULT_LOADS, type BeamResult, type Loads } from "./beam";
import { priceBeam, PRICE_NOTE } from "./price";
import { OLD_WALLS } from "./chester";
import { fitPiece, type FitResult } from "./fit";
import { plain, nameFurniture, cm, ftin, area, VERDICT_WORDS, DESIGN_LEVEL, STAMP, money, pounds, feet, pct } from "./words";
import { WALLS, FLOORS, PIECES, roomWallFaces, roomSlab, type Swatch } from "./finishes";
import { sunAt, daylight, applySun, says, clock, type SunSite } from "./sun";
import { planSvg } from "./plan";
import { PRESETS } from "./presets";
import { ask, summarize, tryOption, type Tried } from "./ask";
import { roughWords } from "./rough-price";
import { load, save, forget, download, saveBlob, parseFile, type Saved } from "./store";
import { isStale, keepCopy, UPDATE_WORDS } from "./fresh";
import { packJob, moodsFor, jobFileName, sceneToModelMm, slug, QUALITY, type RenderJob } from "./render-job";
import { openTellMike, FEEDBACK_URL } from "./feedback";
import { APPLIANCES, GUIDE, LINE_NAME, WORDS, checkKitchen, elevationSvg, inch, sizesFor, swap, toLine, type Finding, type Line, type Reflow, type Run } from "./kitchen";
import { renderCircuits, circuitsMap, setCircuitsMap, onCircuitMapChange } from "./circuits-ui";
import { parseMap } from "./circuits";
import { KITCHEN_PRICE_NOTE, kitchenCommands, nameKitchen, priceKitchen, readKitchen } from "./kitchen-model";
import { mountShower } from "./shower-tab";
import { mountHeatLoss, unmountHeatLoss } from "./heat-loss-tab";
import { daylightModel } from "./daylight-model";
import { estimateRoomSun, type RoomSunEstimate } from "./room-daylight";
import { mountRoomDaylight, unmountRoomDaylight } from "./room-daylight-card";
import { renderChanges, unmountChanges } from "./changes-card";
import { renderShare, unmountShare } from "./share-action";
import { captureDesign } from "./share-capture";
import { shareScheme } from "./share-format";
import { SchemeSession } from "./scheme-session";
import { mountSchemes } from "./scheme-gallery";
import { loadTape } from "./tape";
import { bookcaseAnchor } from "./bookcase-stage";
import { renderBookcases, unmountBookcases, shareBookcases } from "./bookcases-card";
import { tapeMeasurements } from "./tape-measurements";
import { renderTape, unmountTape } from "./tape-tab";
import { mountXray } from "./xray";
import { chesterViewModel, OVERHEAD } from "./xray-model";
import { mountKitchenCompare, unmountKitchenCompare } from "./kitchen-compare-card";

declare const __ASK_URL__: string;
const ASK_URL = typeof __ASK_URL__ === "string" ? __ASK_URL__ : "";
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Tab = "rooms" | "share" | "walls" | "kitchen" | "shower" | "circuits" | "bookcases" | "tape" | "pieces" | "finishes" | "heat" | "light" | "options" | "changes" | "ask";
type Slot = "A" | "B" | "C";

// The furniture GLBs are Draco-compressed. The viewer asks for the decoder from a CDN by default; this site ships its
// own copy at /draco/ (scripts/build.mjs), so nothing is fetched from a third party.
const configure = VisualAssetManager.prototype.configureDecoders;
VisualAssetManager.prototype.configureDecoders = function (renderer, config) { return configure.call(this, renderer, { dracoDecoderPath: new URL("./draco/", location.href).href, ...config }); };

// ---------- open the house ----------
const data = await (await fetch("./house.json", { cache: "no-cache" })).json() as { model: ModelState; sun: SunSite; baked?: string };
await boot();
const original = data.model, site = data.sun;
const saved = await load();
// A copy kept from an older baked house: she keeps working on hers until she chooses (the banner at the bottom).
const stale = isStale(saved, data.baked);
/** The stamp of the baked house her work is built on: kept with every save, so a newer site can tell. */
let workBaked = saved ? saved.baked : data.baked;
const house = new House(clone(saved?.current ?? original));
let appliedTape: Saved["appliedTape"] = saved?.appliedTape;
let options: Saved["options"] = saved?.options ?? {};
nameFurniture(house); nameKitchen(house);

const viewer = new ModelViewer3D($("stage"), { workerUrl: "./fragments-worker.mjs" });
viewer.setAuthored(Object.values(house.raw.elements).some(e => ["architecture.roof", "roof", "ceiling"].includes((e as any).kind)) ? { ...house.raw, elements: Object.fromEntries(Object.entries(house.raw.elements).filter(([, e]) => !["architecture.roof", "roof", "ceiling"].includes((e as any).kind))) } as ModelState : house.raw);
const sequenceViewer = {
  frameElements: viewer.frameElements.bind(viewer),
  setGroupSelection(ids: ReadonlySet<string> | null) {
    viewer.setGroupSelection(ids);
    Object.assign(viewer, { renderDirty: true }); // Wake the idle renderer even when only clearing.
  },
};
viewer.setVisualStyle("realistic");
viewer.setOriginGizmo([0, 0, 0], false);
await viewer.frame(undefined, false);
Object.assign(window, { chester: { house, viewer } });

let tab: Tab = "rooms";
let selected: string | null = null;
let roomId: string = house.rooms().find(r => /living/i.test(r.name))?.id ?? house.rooms()[0]?.id ?? "";
let light = { month: 12, day: 21, hour: 11 };
let fitState: { running: boolean; done: number; of: number; result?: FitResult; def?: any; fp?: [number, number]; moving?: string } = { running: false, done: 0, of: 0 };

// ---------- saying things ----------
function say(kind: "ok" | "no" | "warn", head: string, body = "", actions: [string, () => void][] = []) {
  const el = document.createElement("div"); el.className = `note glass ${kind}`;
  el.innerHTML = `<div class="k">${esc(head)}</div>${body}`;
  if (actions.length) { const b = document.createElement("div"); b.className = "btns"; for (const [label, fn] of actions) { const x = document.createElement("button"); x.className = "btn"; x.textContent = label; x.onclick = () => { el.remove(); fn(); }; b.appendChild(x); } el.appendChild(b); }
  const box = $("say"); box.prepend(el); while (box.children.length > 3) box.lastElementChild!.remove();
  setTimeout(() => el.remove(), actions.length ? 14000 : 6000);
}
const list = (lines: string[]) => `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>`;

/** Every change goes through here: Mutiny checks it first, and a refusal comes back in plain words. */
function land(r: Result, done: string, retry?: () => Result) {
  if (r.ok) {
    if (r.problems?.length) say("warn", "Done, but worth a look", list(r.problems.map(p => plain(house, p.message))));
    else if (done) say("ok", "Done", `<div>${esc(done)}</div>`);
    return true;
  }
  if (r.problems?.length) say("no", "That doesn't fit", list(r.problems.map(p => plain(house, p.message))), retry ? [["Do it anyway", () => land(retry(), done)]] : []);
  else say("no", "The house said no", `<div>${esc(plain(house, r.error ?? "That change can't be made."))}</div>`);
  return false;
}

// ---------- drawing ----------
let drawQueued = false;
// From above she needs to see in: the roof and ceilings lift off while she looks around, and are there when she walks.
let roofOn = false;
const hasRoof = () => Object.values(house.raw.elements).some(e => OVERHEAD.has(e.kind));
function redraw(state: ModelState = house.raw) {
  viewer.setAuthored(chesterViewModel(state, roofOn || viewer.gameWalking() || xray.active));
  if (selected && state.elements[selected]) void viewer.selectElement(selected as ElementId); else void viewer.selectElement(null);
  if (xray.active) xray.draw(state, house.rooms().find(room => /\bgarage\b/i.test(room.name))?.centre);
}
const xray = mountXray($("chester-xray"), viewer, () => circuitsMap(house), () => redraw(), onCircuitMapChange, renderBar);
let saveTimer = 0;
house.on(why => {
  comparison.changed(why);
  if (!house.el(roomId)) roomId = house.rooms().find(r => /living/i.test(r.name))?.id ?? house.rooms()[0]?.id ?? "";
  if (why === "compare scheme") { opened = null; wallSel = null; selected = null; }
  nameFurniture(house); nameKitchen(house);
  // Any other change after Try it builds on the option: it's her design from there, so "Back to mine" goes.
  if (askState.trying && !why.startsWith("try option")) askState.trying = undefined;
  // The kitchen card says what the last kitchen change did; after anything else it would be stale.
  if (!why.startsWith("kitchen: ")) { kLast = null; kSel = null; }
  if (selected && !house.el(selected)) selected = null;
  redraw(); renderPanel(); renderBar();
  clearTimeout(saveTimer); saveTimer = window.setTimeout(persist, 300);
  gallery.publish();
});
async function persist() {
  const ok = await save({ app: "519-chester-designer", version: 1, savedAt: new Date().toISOString(), current: house.raw, appliedTape, options, baked: workBaked, comparison: comparison.saved });
  const s = document.querySelector("#saved"); if (s) s.textContent = ok ? `Kept in this browser · ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Couldn't keep it in this browser: use Save to file";
}

// ---------- camera ----------
function roomBox(id: string): THREE.Box3 {
  const r = house.rooms().find(x => x.id === id)!; const box = new THREE.Box3();
  for (const p of r.outline) for (const z of [0, 2600]) box.expandByPoint(new THREE.Vector3(...kernelToScene(p.x * 1000, p.y * 1000, z)));
  return box;
}
function lookAtRoom(id: string) { roomId = id; void viewer.frame(roomBox(id)); renderPanel(); }
/** Spots to stand in a room, best first: deep inside it (an L-shaped room's middle can be outside it) and clear of
 * every piece, each with the heading that runs furthest across the room. */
function standSpots(id: string): { at: { x: number; y: number }; yaw: number }[] {
  const r = house.rooms().find(x => x.id === id)!, ring = r.outline, pieces = house.furniture().map(p => p.footprint).filter(f => f.length > 2);
  const seg = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  const edge = (p: { x: number; y: number }, poly: { x: number; y: number }[]) => Math.min(...poly.map((a, i) => seg(p, a, poly[(i + 1) % poly.length])));
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y), spots: { at: { x: number; y: number }; d: number }[] = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.2) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.2) {
    const p = { x, y }; if (!inside(p, ring)) continue;
    if (pieces.some(f => inside(p, f) || edge(p, f) < 0.45)) continue;
    spots.push({ at: p, d: edge(p, ring) });
  }
  if (!spots.length) spots.push({ at: r.centre, d: 0 });
  return spots.sort((a, b) => b.d - a.d).slice(0, 4).map(({ at }) => {
    // Look the longest clear way: eight headings, keep the one that runs furthest before leaving the room.
    let yaw = 0, far = -1;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; let t = 0; while (t < 30 && inside({ x: at.x + Math.cos(a) * t, y: at.y + Math.sin(a) * t }, ring)) t += 0.1; if (t > far) { far = t; yaw = k * 45 - 90; } }
    return { at, yaw };
  });
}
function walkInto(id: string, attempt = 0, how?: { x: number; y: number } | { at: { x: number; y: number }; yaw: number }[]) {
  // `how`: stand at these spots (the walls tab looks through an opening), or the usual spots facing a point (Ask the house faces what changed).
  const chosen = Array.isArray(how) ? how : undefined, face = Array.isArray(how) ? undefined : how;
  roomId = id; const spots = chosen ?? standSpots(id), s = { ...spots[Math.min(attempt, spots.length - 1)] };
  if (face) s.yaw = Math.atan2(face.y - s.at.y, face.x - s.at.x) * 180 / Math.PI - 90;
  // #882's teleportCamera, called while walking, stops the walker and its exit hook switches walk mode off (then the
  // walker restarts half on); called while orbiting, it flies there, and a walk started mid-flight starts in the wrong
  // place. So: leave walk mode, put the camera there at once (no flight), and step into walk mode on the next frame.
  viewer.setGameWalk(false);
  const walker = (viewer as any).gameWalk; if (walker?.active) walker.stop();
  const [x, y, z] = kernelToScene(s.at.x * 1000, s.at.y * 1000, 1600), yaw = (s.yaw * Math.PI) / 180, pitch = (-4 * Math.PI) / 180;
  const dx = -Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = -Math.cos(yaw) * Math.cos(pitch);
  const controls = (viewer as any).controls, cam = (viewer as any).perspective as THREE.Camera;
  void Promise.resolve(controls.setLookAt(x, y, z, x + dx * 4, y + dy * 4, z + dz * 4, false)).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
    viewer.setGameWalk(true); renderBar();
    // If the walker found no floor under that spot and dropped through, try the next spot.
    setTimeout(() => { if (viewer.gameWalking() && cam.position.y < 0.5 && attempt < spots.length - 1) walkInto(id, attempt + 1, how); }, 700);
  })));
}
viewer.onGameWalkChange(on => { document.body.classList.toggle("walking", on); if (!roofOn && hasRoof()) redraw(); renderBar(); });

// ---------- dragging a piece ----------
const stage = $("stage");
let drag: { id: string; release: () => void; grab: { x: number; y: number }; moved: boolean; preview?: ModelState; x: number; y: number } | null = null;
stage.addEventListener("pointerdown", e => {
  if (e.button !== 0 || viewer.gameWalking()) return;
  if (tab === "kitchen") {
    // In the kitchen, a click picks a cabinet or an appliance (they move as a run, never one by one).
    const hit = viewer.pickNative(e.clientX, e.clientY, id => /^K-[A-Z]\d+$/.test(house.el(id)?.mark ?? ""));
    if (hit) { pickKitchenPart((hit as any).elementId as string); e.stopPropagation(); }
    return;
  }
  if (tab === "walls") {
    const w = viewer.pickNative(e.clientX, e.clientY, id => house.el(id)?.kind === "wall");
    if (w) { pickWall((w as any).elementId as string); e.stopPropagation(); }
    return;
  }
  const hit = viewer.pickNative(e.clientX, e.clientY, id => house.el(id)?.kind === "part");
  if (!hit) return;
  const id = (hit as any).elementId as string, part = house.el(id), at = viewer.planPointAt(e.clientX, e.clientY, 0);
  if (!at) return;
  selected = id; void viewer.selectElement(id as ElementId); renderPanel();
  drag = { id, release: viewer.claimPointer("chester-drag"), grab: { x: at.x - part.position.x, y: at.y - part.position.y }, moved: false, x: e.clientX, y: e.clientY };
  stage.setPointerCapture(e.pointerId);
  e.stopPropagation();
}, { capture: true });
stage.addEventListener("pointermove", e => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
  drag.moved = true;
  const at = viewer.planPointAt(e.clientX, e.clientY, 0); if (!at) return;
  const to = { x: (at.x - drag.grab.x) / 1000, y: (at.y - drag.grab.y) / 1000 };
  const r = house.run(house.moveCommands(drag.id, to)); if ("error" in r) return;
  drag.preview = r.state;
  if (!drawQueued) { drawQueued = true; requestAnimationFrame(() => { drawQueued = false; if (drag?.preview) redraw(drag.preview); }); }
});
const endDrag = () => {
  if (!drag) return; const d = drag; drag = null; d.release();
  if (!d.moved || !d.preview) return;
  const to = d.preview.elements[d.id] as any;
  const move = (force = false) => house.apply(house.moveCommands(d.id, { x: to.position.x / 1000, y: to.position.y / 1000 }), `move ${house.nameOf(d.id)}`, [d.id], { force });
  const r = move();
  if (!r.ok) redraw();
  land(r, "", () => move(true));
};
stage.addEventListener("pointerup", endDrag); stage.addEventListener("pointercancel", endDrag);
addEventListener("keydown", e => {
  if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? house.redo() : house.undo(); }
  else if (selected && (e.key === "Delete" || e.key === "Backspace")) removeSelected();
  else if (selected && e.key.toLowerCase() === "r" && !viewer.gameWalking()) turnSelected();
});
function turnSelected() {
  if (!selected) return; const id = selected, p = house.find(id)!;
  const turn = (force = false) => house.apply(house.moveCommands(id, { turn: (p.turn + 90) % 360 }), `turn ${p.name}`, [id], { force });
  land(turn(), "", () => turn(true));
}
function removeSelected() { if (!selected) return; const name = house.nameOf(selected); land(house.remove(selected), `Took the ${name} out. Undo brings it back.`); selected = null; renderPanel(); }

// ---------- panels ----------
const TABS: [Tab, string][] = [["rooms", "Rooms"], ["share", "Share"], ["walls", "Walls"], ["tape", "Tape"], ["kitchen", "Kitchen"], ["shower", "Shower"], ["circuits", "Circuits"], ["bookcases", "Bookcases"], ["pieces", "Pieces"], ["finishes", "Finishes"], ["heat", "Heat loss"], ["light", "Light"], ["options", "Options"], ["changes", "Changes"], ...(ASK_URL ? [["ask", "Ask the house"]] as [Tab, string][] : [])];
function renderTabs() {
  $("tabs").innerHTML = TABS.map(([t, label]) => `<button data-tab="${t}" class="${t === tab ? "on" : ""}">${label}</button>`).join("");
  $("tabs").querySelectorAll<HTMLButtonElement>("button").forEach(b => b.onclick = () => { tab = b.dataset.tab as Tab; renderTabs(); renderPanel(); if (tab === "light") showSun(); });
}
const issuesHtml = (problems: Problem[]) => problems.length
  ? `<ul class="issues">${problems.map(p => `<li class="${p.severity}"><b>${p.severity === "error" ? "Clash" : "Tight"}</b> · ${esc(plain(house, p.message))}</li>`).join("")}</ul>`
  : `<p class="muted small">Nothing. Every piece has its room.</p>`;
function roomOf(id: string) { const p = house.find(id); return p ? house.roomAt(p.at)?.name ?? "Outside" : ""; }
const rooms = () => house.rooms().filter(r => r.area > 1).sort((a, b) => b.area - a.area);

function currentSnapshot(includeNotes: boolean) {
  const rooms = house.rooms(), walls = WALLS(), floors = FLOORS(), pieces = PIECES();
  const swatch = (list: Swatch[], id: string, key: string) =>
    list.find(m => m.id === house.el(id)?.values?.[key])?.name;
  const snapshot = captureDesign({
    rooms, walls: house.walls(), selectedId: roomId,
    pieces: house.furniture().map(p => ({
      name: p.name, footprint: p.footprint, roomId: rooms.find(r => inside(p.at, r.outline))?.id,
      finish: swatch(pieces, p.id, "material.id"),
    })),
    finishes(id) {
      const result = new Set<string>();
      const slab = roomSlab(house, id), floor = slab && swatch(floors, slab.id, "material.top_id");
      if (floor) result.add("Floor: " + floor);
      for (const face of roomWallFaces(house, id)) {
        const finish = swatch(walls, face.id, face.key);
        if (finish) result.add("Wall: " + finish);
      }
      return [...result];
    },
    kitchen: readKitchen(house.raw), bookcases: shareBookcases(),
    observations: loadTape(house.raw.modelId, window.localStorage),
  }, includeNotes);
  if (comparison.active) snapshot.scheme = shareScheme(comparison.active);
  return snapshot;
}

function renderPanel() {
  const P = $("panel"); const problems = house.check();
  unmountKitchenCompare(P);
  P.classList.toggle("wide", tab === "ask" && askState.tried.length > 0);
  P.classList.toggle("tall", tab === "share" || tab === "circuits" || tab === "bookcases" || tab === "tape" || tab === "changes" || tab === "light");
  if (tab !== "changes") unmountChanges();
  if (tab !== "share") unmountShare();
  if (tab !== "bookcases") unmountBookcases();
  if (tab !== "tape") unmountTape();
  if (tab !== "light") unmountRoomDaylight();
  if (tab !== "heat") unmountHeatLoss();
  else P.classList.add("tall");
  if (tab === "rooms") {
    P.innerHTML = `<h2>The house</h2><p class="lede">${rooms().length} rooms. Pick one to look at it, or walk in.</p>
      <div class="list">${rooms().map(r => `<div class="row${r.id === roomId ? " on" : ""}" data-room="${r.id}"><span class="name">${esc(r.name)}</span><span class="meta">${area(r.area)}</span><button class="go" data-walk="${r.id}">Walk in</button></div>`).join("")}</div>
      <h3>Worth a look</h3>${issuesHtml(problems)}<p class="small muted" id="saved"></p>`;
    P.querySelectorAll<HTMLElement>("[data-room]").forEach(el => el.onclick = () => lookAtRoom(el.dataset.room!));
    P.querySelectorAll<HTMLElement>("[data-walk]").forEach(el => el.onclick = e => { e.stopPropagation(); walkInto(el.dataset.walk!); });
  } else if (tab === "walls") renderWalls(P);
  else if (tab === "kitchen") renderKitchen(P);
  else if (tab === "circuits") renderCircuits(P, { house, design: comparison.active, say, tellMike: prefill => tellMike(prefill) });
  else if (tab === "changes") renderChanges(P, {
    viewer: sequenceViewer,
    base: original, now: house.raw, map: circuitsMap(house), tape: appliedTape, differentBase: workBaked !== data.baked,
  });
  else if (tab === "share") renderShare(P, currentSnapshot);
  else if (tab === "bookcases") {
    const anchor = bookcaseAnchor(house.raw.elements);
    renderBookcases(P, anchor ? {
      scene: viewer.scene, anchor,
      frame: box => { void viewer.frame(box, false); },
      // As in Shower, a scene helper doesn't change the model or wake the idle renderer.
      invalidate: () => { Object.assign(viewer, { renderDirty: true }); },
    } : undefined, comparison.active?.edits[4].value);
  }
  else if (tab === "tape") {
    const model = house.raw;
    const pads = Object.values(model.elements).filter(e => e.kind === "part" && e.mark === "X-HP-PAD");
    const pad = pads.length === 1 && pads[0]?.kind === "part" ? pads[0] : undefined;
    const padType = pad && model.elements[pad.typeId];
    const footprint = pad && padType?.kind === "part_type" ? partFootprint(padType, pad) : [];
    renderTape(P, model.modelId, model.revision, tapeMeasurements(model.elements, readKitchen(model), footprint));
  }
  else if (tab === "pieces") renderPieces(P);
  else if (tab === "finishes") renderFinishes(P);
  else if (tab === "heat") mountHeatLoss(P, house.raw);
  else if (tab === "light") renderLight(P);
  else if (tab === "ask") renderAsk(P);
  else if (tab === "shower") shower.render(P);
  else renderOptions(P);
  if (tab === "rooms") gallery.show(P);
}

// ----- walls: which hold the house up, and taking one out -----
// The inspection report (Sept 2026) saw trusses in the attic (not over the garage): trusses are the default, the old
// rafters-and-ceiling-joists reading stays as the switch.
let framing: Framing = "trusses";
let loads: Loads = { ...DEFAULT_LOADS };
let wallSel: string | null = null;
/** The last wall she took out: the before plan, the beam and its numbers, to show after. */
let opened: { name: string; before: ModelState; beamId?: string; beam?: BeamResult; price?: number | null; room?: string; wallId: string } | null = null;
const calls = () => callWalls(house.walls(), house.rooms(), framing, OLD_WALLS.map(o => o.wall));
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
function pickWall(id: string) { wallSel = id; opened = null; void viewer.selectElement(house.el(id) ? id as ElementId : null); renderPanel(); }
/** A beam as a Mutiny part: as long as the wall, as wide and deep as the picked section. */
function beamFor(c: WallCall, b: BeamResult) { const s = b.pick!.section; return { def: beamTypeFor(`Beam ${s.short}`, c.length, (s.plies * s.b * 0.0254), s.d * 0.0254), name: `Beam ${s.short}` }; }
function beamHtml(c: WallCall, b: BeamResult, price?: number | null, after = false, title?: string) {
  const p = b.pick;
  const rows = [
    `Opening ${feet(c.length)} · the strip of ceiling and roof resting on it is ${feet(c.tributary!)} wide (half the joist span each side)`,
    `Snow ${b.loads.snowPsf} lb per sq ft + roof and ceiling weight ${b.loads.deadPsf} lb per sq ft = ${pounds(b.plf)} on every foot of beam`,
  ];
  if (!p) return `<div class="card beam"><div class="t">No common beam reaches that far</div><p class="small muted">${rows.map(esc).join("<br>")}</p><p class="small">An engineer would look at a steel beam or a post in the middle.</p></div>`;
  return `<div class="card beam"><div class="t">${title ?? (after ? "The beam in its place" : "The beam it would take")}: ${esc(p.section.name)}</div>
    <p class="small">Up in the attic, with the ceiling joists hung from it, so the ceiling stays flat. ${feet(c.length)} long.</p>
    ${after ? "" : `<div class="field"><label>Snow (lb/sq ft)</label><input id="ld-snow" type="number" min="0" max="200" step="5" value="${loads.snowPsf}"></div>
    <div class="field"><label>Roof + ceiling weight</label><input id="ld-dead" type="number" min="5" max="80" step="5" value="${loads.deadPsf}"></div>`}
    <ul class="issues">${rows.map(r => `<li>${esc(r)}</li>`).join("")}
      <li>Bending: ${pct(p.moment)} of what it can take · sag ${p.deflectionIn.toFixed(2)} in (allowed ${(b.spanFt * 12 / 240).toFixed(2)} in)</li>
      <li>Each end puts about ${pounds(b.endLb)} onto a post, and the post onto the floor: the slab may need a footing under each one.</li>
      ${price != null ? `<li><b>About ${money(price)}</b> · ${esc(PRICE_NOTE)}</li>` : ""}</ul>
    <p class="stamp">${esc(STAMP)}</p><p class="small muted">${esc(DESIGN_LEVEL)} Sized from the house plan with the structural kit's simple-beam check; never an approved size.</p></div>`;
}
function wireLoads(P: HTMLElement) {
  for (const [id, key] of [["ld-snow", "snowPsf"], ["ld-dead", "deadPsf"]] as const) {
    const el = P.querySelector<HTMLInputElement>(`#${id}`); if (el) el.onchange = () => { loads = { ...loads, [key]: Math.max(0, Number(el.value) || 0) }; renderPanel(); };
  }
}
function renderWalls(P: HTMLElement) {
  const all = calls(), byId = new Map(all.map(c => [c.id, c])), sel = wallSel ? byId.get(wallSel) : undefined;
  const old = OLD_WALLS.filter(o => !house.walls().some(w => w.id.startsWith("wall-back-") && Math.hypot(w.from.y - o.wall.from.y, w.from.x - o.wall.from.x) < 0.05));
  const ghosts = old.map(o => ({ id: o.wall.id, from: o.wall.from, to: o.wall.to, cls: byId.get(o.wall.id)?.verdict }));
  const plan = planSvg(house, { labels: true, walls: true, wallClass: id => byId.get(id)?.verdict ?? "", ghosts, highlight: wallSel ?? undefined });
  const group = (v: WallCall["verdict"]) => all.filter(c => c.verdict === v && !c.id.startsWith("old-"));
  let card = "";
  if (opened) {
    card = `<div class="card"><div class="t">Opened up: ${esc(opened.name)}</div>
      ${(() => { const focus = house.rooms().find(r => r.id === opened!.room)?.outline; return `<div class="pair"><div><div class="small muted">Before</div>${planSvg(opened.before, { highlight: opened.wallId, focus })}</div><div><div class="small muted">After: one room, the beam in red</div>${planSvg(house, { focus, room: house.rooms().find(r => r.id === opened!.room)?.name })}</div></div>`; })()}
      ${opened.beam && opened.beamId ? beamHtml(byIdOld(opened), opened.beam, opened.price, true) : `<p class="small">Nothing above needed it, so no beam. ${esc(DESIGN_LEVEL)}</p>`}
      <div class="btns">${opened.room ? `<button class="btn primary" id="w-walk">Walk the room</button>` : ""}<button class="btn" id="w-render" title="Two pictures from where you're looking: the wall in, and the wall out">Render before and after</button><button class="btn" id="w-undo">Put it back</button></div></div>`;
  } else if (sel) {
    const o = OLD_WALLS.find(x => x.wall.id === sel.id), v = VERDICT_WORDS[sel.verdict];
    const b = sel.tributary && (sel.verdict === "likely" || sel.verdict === "maybe") ? sizeBeam(sel.length, sel.tributary, loads) : undefined;
    const name = o ? "where the old wall stood" : wallName(sel.rooms);
    card = `<div class="card"><div class="t">${esc(cap(name))}</div><div class="small muted">${feet(sel.length)} long · the joists run ${sel.joists} here</div>
      <p><span class="tag ${sel.verdict}">${esc(v.tag)}</span></p><p>${esc(o ? o.story : v.head + ".")} ${esc(o ? sel.why.replace(/they likely rest on it\./, "they likely rested on it.") : sel.why)}</p><p class="small muted">${esc(DESIGN_LEVEL)}${framing === "joists" ? " The inspection report (Sept 2026) saw trusses in the attic: with trusses, the inside walls carry little or nothing." : " Trusses, per the inspection report (Sept 2026): they span outside wall to outside wall, so this wall likely carries little or nothing. Confirm on site, and with an engineer before taking it out; the attic over the garage wasn't seen."}</p>
      ${o ? (sel.verdict === "likely" ? `<p class="small"><b>Look up where it stood.</b> If it held up the ceiling, a beam should be there now: a ridge in the ceiling, or a big timber in the attic. If there isn't one, have it looked at.</p>` : "") : ""}
      ${b ? (sel.verdict === "maybe" ? `<p class="small">If it does carry some, this would do:</p>` : "") + beamHtml(sel, b, b.ballpark, false, o ? "The beam that should be up there" : undefined) : ""}
      <div class="btns">${sel.verdict === "outside" ? `<span class="small muted">The roof sits on it and it keeps the weather out: not one to take out here.</span>` : o ? `<button class="btn" id="w-back">Put it back</button>` : `<button class="btn accent" id="w-out">${b?.pick && sel.verdict === "likely" ? "Take it out, beam in" : "Take it out"}</button>`}</div></div>`;
  }
  P.innerHTML = `<h2>Walls</h2><p class="lede">Which walls hold the house up, and what opening one up would take. Click a wall in the plan or the view.</p>
    <div class="field"><label>The roof</label><select id="w-frame"><option value="trusses"${framing === "trusses" ? " selected" : ""}>Trusses (inspection report, Sept 2026)</option><option value="joists"${framing === "joists" ? " selected" : ""}>Rafters and ceiling joists</option></select></div>
    ${plan}<div class="legend small"><i class="likely"></i>likely holds up the ceiling <i class="maybe"></i>might carry some <i class="unlikely"></i>holds nothing up <i class="gone"></i>a wall that came out</div>
    ${card}
    <h3>${VERDICT_WORDS.likely.tag}</h3>${listWalls(group("likely"))}
    <h3>${VERDICT_WORDS.maybe.tag}</h3>${listWalls(group("maybe"))}
    ${old.length ? `<h3>Came out once</h3>${old.map(o => `<button class="row${o.wall.id === wallSel ? " on" : ""}" data-w="${o.wall.id}"><span class="name">${esc(o.story)}</span></button>`).join("")}` : ""}
    <h3>${VERDICT_WORDS.unlikely.tag}</h3>${listWalls(group("unlikely"))}
    <p class="small muted">${esc(DESIGN_LEVEL)} ${framing === "trusses" ? "Trusses, as the inspection report (Sept 2026) found in the attic: they span outside wall to outside wall, so the inside walls likely carry little or nothing. Still confirm on site, and with an engineer, before a wall comes out." : "Read from the plan: ceiling joists spanning the short way between the outside walls, a hip roof on the outside walls, and joists that reach about 16 ft on their own."}</p>`;
  P.querySelectorAll<HTMLElement>("[data-w]").forEach(el => el.onclick = () => pickWall(el.dataset.w!));
  P.querySelectorAll<SVGElement>("[data-wall]").forEach(el => el.addEventListener("click", () => pickWall(el.dataset.wall!)));
  $("w-frame").onchange = () => { framing = ($("w-frame") as HTMLSelectElement).value as Framing; renderPanel(); };
  wireLoads(P);
  document.getElementById("w-out")?.addEventListener("click", () => takeOut(sel!));
  document.getElementById("w-back")?.addEventListener("click", () => { const o = OLD_WALLS.find(x => x.wall.id === sel!.id)!; if (land(house.putWallBack(o.wall.from, o.wall.to, o.wall.thickness, o.wall.height, ["Bedroom", "Bedroom (north)"]), "The wall is back: two rooms again.")) { wallSel = null; renderPanel(); } });
  document.getElementById("w-walk")?.addEventListener("click", () => { if (opened?.room) walkInto(opened.room, 0, lookThrough(opened)); });
  document.getElementById("w-undo")?.addEventListener("click", () => { house.undo(); opened = null; renderPanel(); });
  document.getElementById("w-render")?.addEventListener("click", () => void renderThisView(true));
}
/** Where to stand to see an opening: a few metres back from where the wall stood, either side, clear of furniture,
 * looking at the middle of the opening (the beam overhead). Then the room's usual spots. */
function lookThrough(o: NonNullable<typeof opened>) {
  const w = new House(o.before).walls().find(x => x.id === o.wallId)!, room = house.rooms().find(r => r.id === o.room)!;
  const m = { x: (w.from.x + w.to.x) / 2, y: (w.from.y + w.to.y) / 2 }, L = Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y) || 1;
  const n = { x: -(w.to.y - w.from.y) / L, y: (w.to.x - w.from.x) / L }, along = { x: (w.to.x - w.from.x) / L, y: (w.to.y - w.from.y) / L };
  const pieces = house.furniture().map(p => p.footprint).filter(f => f.length > 2), spots: { at: { x: number; y: number }; yaw: number }[] = [];
  for (const d of [3.2, 2.6, 2.0, 1.5]) for (const side of [1, -1]) for (const slide of [0.3, -0.3, 0]) {
    const at = { x: m.x + n.x * d * side + along.x * slide * d, y: m.y + n.y * d * side + along.y * slide * d };
    if (!inside(at, room.outline) || clearOf(at, room.outline) < 0.6 || pieces.some(f => inside(at, f) || clearOf(at, f) < 0.45)) continue;
    spots.push({ at, yaw: (Math.atan2(m.y - at.y, m.x - at.x) * 180) / Math.PI - 90 });
  }
  return [...spots, ...standSpots(room.id)];
}
function clearOf(p: { x: number; y: number }, ring: { x: number; y: number }[]) {
  return Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }));
}
function byIdOld(o: NonNullable<typeof opened>): WallCall { return callWalls(new House(o.before).walls(), new House(o.before).rooms(), framing).find(c => c.id === o.wallId)!; }
function listWalls(list: WallCall[]) {
  return list.length ? `<div class="list">${list.map(c => `<button class="row${c.id === wallSel ? " on" : ""}" data-w="${c.id}"><span class="name">${esc(cap(wallName(c.rooms)))}</span><span class="meta">${feet(c.length)}</span></button>`).join("")}</div>` : `<p class="small muted">None.</p>`;
}
function takeOut(c: WallCall) {
  const before = house.raw, name = wallName(c.rooms);
  const b = c.verdict === "likely" && c.tributary ? sizeBeam(c.length, c.tributary, loads) : undefined;
  if (c.verdict === "likely" && !b?.pick) { say("no", "Not without an engineer", `<div>No common beam reaches that far. ${esc(STAMP)}</div>`); return; }
  const r = house.takeOutWall(c.id, b?.pick ? beamFor(c, b) : undefined);
  if (!land(r, `Took out ${name}.${b ? " The beam is in, up in the attic." : ""}`)) return;
  const room = house.rooms().filter(x => c.rooms.some(n => x.name.toLowerCase().includes(n.toLowerCase()))).sort((p, q) => q.area - p.area)[0];
  opened = { name, before, wallId: c.id, beamId: r.id, beam: b, price: r.id && b ? priceBeam(house.raw, r.id, b) : null, room: room?.id };
  wallSel = null; roomId = room?.id ?? roomId; renderPanel();
}

// ----- kitchen: real cabinet runs, appliances by model, the checks, the elevations, a rough price -----
// The kitchen is read back out of the model every time (src/kitchen-model.ts), so what she sees is what's there. A
// change re-flows a run on its line's steps (src/kitchen.ts), then the whole kitchen goes back in through house.apply(),
// so Mutiny checks it. The checks are design guidance, never code compliance.
let kSel: { run: string; index: number } | null = null;
let kLast: { head: string; lines: string[] } | null = null;
const VERDICT: Record<Finding["verdict"], string> = { clash: "Hits", tight: "Tight", ok: "Good" };
function kitchenRoom() { const k = readKitchen(house.raw), p = k.runs[0].start; return house.roomAt({ x: p.x + 0.5, y: p.y - 0.5 }); }
function lookAtKitchen() {
  // From the family room (west, over the peninsula), at about eye height, looking into the U: viewer.frame() of the kitchen's box puts the camera
  // outside the north wall, where the wall hides it, and up high the exterior twin's roof and ceiling hide it.
  viewer.setGameWalk(false);
  const k = readKitchen(house.raw), pts = k.runs.flatMap(r => [r.start, { x: r.start.x + r.dir.x * r.length * 0.0254, y: r.start.y + r.dir.y * r.length * 0.0254 }]);
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  // setCamera3d, not the raw controls: after a change lands, a pinned orbit point can leave a focal offset that
  // setLookAt keeps, and the view then aims at the sky.
  const fovDeg = (viewer as any).perspective?.fov ?? 50;
  void viewer.setCamera3d({ eye: { x: (cx - 3.8) * 1000, y: (cy - 1.6) * 1000, z: 2000 }, target: { x: (cx + 0.3) * 1000, y: (cy + 0.1) * 1000, z: 600 }, fovDeg, orthoHeightMm: 6000 } as any, true);
}
function pickKitchenPart(id: string) {
  const k = readKitchen(house.raw);
  for (const r of k.runs) { const i = (k.partIds[r.id] ?? []).indexOf(id); if (i >= 0) { kSel = { run: r.id, index: i }; break; } }
  void viewer.selectElement(id as ElementId); renderPanel();
}
/** Put a whole kitchen in through house.apply(): Mutiny checks it, a refusal comes back in plain words. */
function landKitchen(runs: Run[], line: Line, why: string, done: string, lines: string[] = []) {
  const c = kitchenCommands(house.raw, runs, line), go = (force = false) => house.apply(c.commands, `kitchen: ${why}`, c.ids, { force });
  // Where a pipe passes through a cabinet, the cabinet gets a hole sawn for it: say how many, and which saws.
  const saws = [...new Set(c.sawn.map(x => x.saw))];
  const holes = c.sawn.length ? [`${c.sawn.length} hole${c.sawn.length === 1 ? "" : "s"} sawn where the pipes pass through the cabinets (${saws.join(", ")} saws). The pipes stay where they are.`] : [];
  if (land(go(), done, () => go(true))) { kLast = { head: done, lines: [...lines, ...holes] }; renderPanel(); return true; }
  return false;
}
function reflowed(k: ReturnType<typeof readKitchen>, runId: string, r: Reflow, what: string) {
  if (!r.ok) { say("no", "That doesn't fit", `<div>${esc(r.why ?? "")}</div>`); return; }
  const runs = k.runs.map(x => (x.id === runId ? { ...x, items: r.items } : x));
  landKitchen(runs, k.line, what, `${what}. The house checked the run.`, [...r.changed, ...(r.why ? [r.why] : [])]);
}
function renderKitchen(P: HTMLElement) {
  const k = readKitchen(house.raw), room = kitchenRoom(), findings = checkKitchen(k.runs, room?.outline);
  const flagged = new Set(findings.filter(f => f.verdict !== "ok").flatMap(f => f.ids ?? []));
  const range = k.runs.flatMap(r => r.items.map((it, i) => ({ r, it, i }))).find(x => x.it.kind === "range");
  const price = k.built ? priceKitchen(house.raw) : null;
  const sel = kSel ? (() => { const r = k.runs.find(x => x.id === kSel!.run), it = r?.items[kSel!.index]; return r && it ? { r, it, i: kSel!.index } : null; })() : null;
  let card = "";
  if (sel && k.built) {
    const { r, it } = sel, name = it.model ? APPLIANCES[it.model]?.name ?? WORDS[it.kind] : `${inch(it.w)} ${WORDS[it.kind]}`;
    const sizes = it.model ? undefined : sizesFor(it.kind, k.line, r);
    const models = it.model ? Object.values(APPLIANCES).filter(a => a.kind === it.kind) : [];
    card = `<div class="card"><div class="t">${esc(cap(name))}</div><div class="small muted">${esc(r.name)} · ${it.model ? `model ${esc(it.model)}, ` : ""}${inch(it.w)} wide</div>
      ${sizes ? `<div class="field"><label>Width</label><select id="k-w">${sizes.map(w => `<option value="${w}"${Math.abs(w - it.w) < 1e-6 ? " selected" : ""}>${inch(w)}</option>`).join("")}</select></div><p class="small muted">The cabinets beside it shift or resize to suit, on the line's own sizes.</p>` : ""}
      ${models.length > 1 ? `<div class="field"><label>Model</label><select id="k-m">${models.map(a => `<option value="${a.model}"${a.model === it.model ? " selected" : ""}>${esc(a.model)} · ${esc(a.name)}</option>`).join("")}</select></div>` : ""}
      ${it.kind === "filler" ? `<p class="small">A filler strip takes up what the cabinets' sizes can't.</p>` : ""}</div>`;
  }
  // What a run's length runs between, in her words; past a corner cabinet, how far it is to the wall too.
  const span = (r: Run) => `${inch(r.length)} ${r.between ?? (r.overhangBack ? "wall to end" : "wall to wall")}${r.cornerAdd?.end && !r.overhangBack ? ` (${inch(r.length + r.cornerAdd.end)} to the wall)` : ""}`;
  const runHtml = (r: Run) => `<div class="runhead"><h3 style="margin:0">${esc(r.name)}</h3><span class="small">${esc(span(r))}</span></div>
    ${elevationSvg(r, k.ups[r.id] ?? [], { highlight: sel?.r.id === r.id ? sel.i : undefined }).replace(/<g class="item ([a-z]+)( on)?" data-i="(\d+)"/g, (_m, kind, on, i) => `<g class="item ${kind}${on ?? ""}${flagged.has(`${r.id}${i}`) ? " flag" : ""}" data-run="${r.id}" data-i="${i}"`)}`;
  const lede = k.built ? "Real cabinets and appliances, checked by the house. Click any piece in a drawing or the view to change it."
    : k.twin ? "The kitchen as it stands, measured from the photos: the sink under the window, the range and fridge on the east wall, the peninsula with the new dishwasher in its bay, and the plumbing under it all."
    : "The kitchen as it is today: a U, the sink under the window, the range and fridge on the east wall, a peninsula to the family room. The sizes are standard guesses from the photo.";
  P.innerHTML = `<h2>Kitchen</h2><p class="lede">${lede}</p>
    <div id="k-compare"></div>
    ${k.built ? "" : `<div class="btns"><button class="btn primary" id="k-build">Make it real cabinets</button></div><p class="small muted">Puts each cabinet and appliance in as a real piece, on 3 in steps. The house checks every one.${k.twin ? " The sink, the dishwasher and every pipe stay where they are: cabinets get holes where the pipes pass through, and new wall cabinets take the old ones' place." : ""}</p>`}
    <div class="field"><label>Cabinets</label><select id="k-line">${(Object.keys(LINE_NAME) as Line[]).map(l => `<option value="${l}"${l === k.line ? " selected" : ""}>${esc(LINE_NAME[l])}</option>`).join("")}</select></div>
    ${range ? `<div class="btns">${Object.values(APPLIANCES).filter(a => a.kind === "range").map(a => `<button class="btn${a.model === range.it.model ? " on" : " accent"}" data-range="${a.model}" ${a.model === range.it.model ? "disabled" : ""}>${a.model === range.it.model ? `The ${a.w} in range is in` : `Swap to a ${a.w} in range`}</button>`).join("")}<button class="btn" id="k-look">Look at it</button></div>` : ""}
    ${kLast ? `<div class="card"><div class="t">${esc(kLast.head)}</div>${kLast.lines.length ? `<ul class="issues">${kLast.lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}</div>` : ""}
    ${card}
    ${k.runs.map(runHtml).join("")}
    <h3>How it works</h3><ul class="issues checks">${findings.map(f => `<li class="${f.verdict}"><b>${VERDICT[f.verdict]}</b> · ${esc(f.words)}</li>`).join("")}</ul>
    <p class="small muted">${esc(GUIDE)} ${k.twin || k.runs.some(r => r.anchors?.length) ? "Sizes are read off photos against the house's walls: tape them before ordering." : "Sizes are standard guesses until someone tapes the room."}</p>
    ${price ? `<p class="price"><b>About ${money(price.total)}</b> <span class="tag warn">rough</span><br><span class="small muted">${price.lines.map(l => `${l.what} ${money(l.amount)}`).join(" · ")}. ${esc(KITCHEN_PRICE_NOTE)}</span></p>` : ""}`;
  mountKitchenCompare($("k-compare"), P, options);
  document.getElementById("k-build")?.addEventListener("click", () => {
    // Onto the 3 in line first: a measured kitchen's odd widths become the nearest cabinets, the rest goes to fillers.
    const out = k.runs.map(r => ({ r, f: toLine(r, "inch") })), bad = out.find(x => !x.f.ok);
    if (bad) { say("no", "That doesn't fit", `<div>${esc(bad.r.name)}: ${esc(bad.f.why ?? "")}</div>`); return; }
    if (landKitchen(out.map(x => ({ ...x.r, items: x.f.items })), "inch", "build the kitchen", "The kitchen is real cabinets now.", out.flatMap(x => [...x.f.changed.slice(0, 3), ...(x.f.why ? [`${x.r.name}: ${x.f.why}`] : [])]))) setTimeout(lookAtKitchen, 400); // after the redraw settles
  });
  document.getElementById("k-look")?.addEventListener("click", lookAtKitchen);
  $("k-line").onchange = () => {
    const line = ($("k-line") as HTMLSelectElement).value as Line, out = k.runs.map(r => ({ r, f: toLine(r, line) })), bad = out.find(x => !x.f.ok);
    if (bad) { say("no", "That doesn't fit", `<div>${esc(bad.r.name)}: ${esc(bad.f.why ?? "")}</div>`); renderPanel(); return; }
    landKitchen(out.map(x => ({ ...x.r, items: x.f.items })), line, `cabinets: ${LINE_NAME[line]}`, `Cabinets: ${LINE_NAME[line].toLowerCase()}.`, out.flatMap(x => [...x.f.changed.slice(0, 3), ...(x.f.why ? [`${x.r.name}: ${x.f.why}`] : [])]));
  };
  P.querySelectorAll<HTMLElement>("[data-range]").forEach(b => b.onclick = () => {
    if (!range) return; const a = APPLIANCES[b.dataset.range!];
    if (!k.built) { say("warn", "Make it real first", "<div>Put the cabinets in, then swap the range.</div>"); return; }
    kSel = { run: range.r.id, index: range.i };
    reflowed(k, range.r.id, swap(range.r, k.line, range.i, { kind: "range", w: a.w, model: a.model }), `Swapped to the ${a.w} in range`);
  });
  P.querySelectorAll<SVGElement>(".elev [data-i]").forEach(g => g.addEventListener("click", () => {
    const run = (g as any).dataset.run as string, i = Number((g as any).dataset.i); kSel = { run, index: i };
    const id = k.partIds[run]?.[i]; if (id) void viewer.selectElement(id as ElementId);
    renderPanel();
  }));
  if (sel) {
    document.getElementById("k-w")?.addEventListener("change", () => { const w = Number(($("k-w") as HTMLSelectElement).value); reflowed(k, sel.r.id, swap(sel.r, k.line, sel.i, { kind: sel.it.kind, w }), `The ${WORDS[sel.it.kind]} is ${inch(w)} now`); });
    document.getElementById("k-m")?.addEventListener("change", () => { const a = APPLIANCES[($("k-m") as HTMLSelectElement).value]; reflowed(k, sel.r.id, swap(sel.r, k.line, sel.i, { kind: a.kind, w: a.w, model: a.model }), `Swapped to the ${a.name.toLowerCase()}`); });
  }
}

// ----- pieces + Does it fit? -----
let fitForm = { preset: "Sofa", ...PRESETS["Sofa"], room: "" };

function renderPieces(P: HTMLElement) {
  const pieces = house.furniture(), byRoom = new Map<string, typeof pieces>();
  for (const p of pieces) { const r = house.roomAt(p.at)?.name ?? "Outside"; byRoom.set(r, [...(byRoom.get(r) ?? []), p]); }
  const sel = selected ? house.find(selected) : undefined;
  const size = (p: NonNullable<typeof sel>) => { const xs = p.footprint.map(q => q.x), ys = p.footprint.map(q => q.y); const a = Math.max(...xs) - Math.min(...xs), b = Math.max(...ys) - Math.min(...ys); return `${cm(Math.max(a, b))} × ${cm(Math.min(a, b))}`; };
  if (!fitForm.room) fitForm.room = house.rooms().find(r => r.id === roomId)?.name ?? rooms()[0].name;
  P.innerHTML = `<h2>Pieces</h2><p class="lede">Drag a piece in the view to move it. The house checks every move.</p>
    ${sel ? `<div class="card"><div class="t">The ${esc(sel.name)}</div><div class="muted small">${esc(sel.type)} · ${size(sel)} · in the ${esc(roomOf(sel.id).toLowerCase())}</div>
      <div class="btns"><button class="btn" id="turn">Turn a quarter</button><button class="btn" id="spot">Find it a better spot</button><button class="btn" id="rm">Take it out</button></div></div>` : ""}
    <div class="list">${[...byRoom].map(([r, ps]) => `<div class="group">${esc(r)}</div>` + ps.map(p => `<button class="row${p.id === selected ? " on" : ""}" data-piece="${p.id}"><span class="name">${esc(p.name[0].toUpperCase() + p.name.slice(1))}</span><span class="meta">${esc(p.type).slice(0, 28)}</span></button>`).join("")).join("")}</div>
    <h3>Does it fit?</h3>
    <div class="field"><label>A piece</label><select id="f-preset">${Object.keys(PRESETS).map(k => `<option${k === fitForm.preset ? " selected" : ""}>${k}</option>`).join("")}</select></div>
    <div class="field"><label>Size (cm)</label><div class="sizes"><div><input id="f-w" type="number" min="20" max="600" value="${Math.round(fitForm.across * 100)}"><small>wide ${ftin(fitForm.across)}</small></div><div><input id="f-d" type="number" min="20" max="600" value="${Math.round(fitForm.deep * 100)}" ${fitForm.shape === "round" ? "disabled" : ""}><small>deep ${ftin(fitForm.deep)}</small></div><div><input id="f-h" type="number" min="10" max="300" value="${Math.round(fitForm.height * 100)}"><small>tall ${ftin(fitForm.height)}</small></div></div></div>
    <div class="field"><label>Room in front</label><select id="f-front"><option value="0"${fitForm.front === 0 ? " selected" : ""}>none</option><option value="0.6"${fitForm.front === 0.6 ? " selected" : ""}>to sit (60 cm)</option><option value="0.9"${fitForm.front === 0.9 ? " selected" : ""}>to walk in (90 cm)</option></select></div>
    <div class="field"><label>In the</label><select id="f-room">${rooms().map(r => `<option${r.name === fitForm.room ? " selected" : ""}>${esc(r.name)}</option>`).join("")}</select></div>
    <div class="btns"><button class="btn primary" id="f-go" ${fitState.running ? "disabled" : ""}>Try every spot</button></div>
    <div id="fit-out">${fitOut()}</div>`;
  P.querySelectorAll<HTMLElement>("[data-piece]").forEach(el => el.onclick = () => { selected = el.dataset.piece!; void viewer.selectElement(selected as ElementId); void viewer.frameElements([selected as ElementId]); renderPanel(); });
  if (sel) { $("turn").onclick = turnSelected; $("rm").onclick = removeSelected; $("spot").onclick = () => findSpotFor(sel.id); }
  const read = () => { fitForm.across = Number(($("f-w") as HTMLInputElement).value) / 100; fitForm.deep = fitForm.shape === "round" ? fitForm.across : Number(($("f-d") as HTMLInputElement).value) / 100; fitForm.height = Number(($("f-h") as HTMLInputElement).value) / 100; fitForm.front = Number(($("f-front") as HTMLSelectElement).value); fitForm.room = ($("f-room") as HTMLSelectElement).value; };
  $("f-preset").onchange = () => { const k = ($("f-preset") as HTMLSelectElement).value; fitForm = { ...fitForm, preset: k, ...PRESETS[k] }; renderPanel(); };
  for (const id of ["f-w", "f-d", "f-h", "f-front", "f-room"]) $(id).onchange = () => { read(); renderPanel(); };
  $("f-go").onclick = () => { read(); const pr = PRESETS[fitForm.preset]; runFit(partTypeFor(fitForm.preset, fitForm.shape, fitForm.across, fitForm.deep, fitForm.height, fitForm.front, pr?.sitAround), [fitForm.deep, fitForm.across], fitForm.room, pr?.prefer ?? "wall"); };
  const put = document.getElementById("f-put"); if (put) put.onclick = placeFit;
}
function fitOut(): string {
  if (fitState.running) return `<div class="meter"><i style="width:${(100 * fitState.done / Math.max(1, fitState.of)).toFixed(0)}%"></i></div><p class="small muted">Trying every spot and every quarter turn, with the full check at each…</p>`;
  const r = fitState.result; if (!r) return `<p class="small muted">Pick a piece and a room. The house tries it everywhere, at every turn, against the walls, the doors and everyone's elbow room.</p>`;
  const what = fitState.moving ? `the ${house.nameOf(fitState.moving)}` : fitForm.preset.toLowerCase();
  if (!r.best) return `<div class="card"><div class="t">No spot in the ${esc(r.room.toLowerCase())}</div><p class="small muted">${r.tried.toLocaleString()} tries, none clear. Try it smaller, with less room in front, or another room.</p></div>`;
  const pct = Math.round(100 * r.fits.length / r.tried);
  return `<div class="card"><div class="t">It fits: ${r.fits.length.toLocaleString()} ways</div><p class="small muted">${r.tried.toLocaleString()} tries in the ${esc(r.room.toLowerCase())} (${pct}% clear), in ${(r.ms / 1000).toFixed(1)} s. The dot is the best: ${fitState.moving ? "its" : "the"} back nearest a wall.</p>
    ${planSvg(house, { room: r.room, dots: [...r.fits.map(f => ({ at: f.at })), { at: r.best.at, best: true }], highlight: fitState.moving })}
    <div class="btns"><button class="btn accent" id="f-put">${fitState.moving ? `Move ${esc(what)} there` : `Put a ${esc(what)} there`}</button></div></div>`;
}
async function runFit(def: any, fp: [number, number], room: string, prefer: "wall" | "middle", moving?: string) {
  fitState = { running: true, done: 0, of: 1, def, fp, moving };
  renderPanel();
  try {
    const r = await fitPiece(house, def, room, fp, { prefer, without: moving, onProgress: (done, of) => { fitState.done = done; fitState.of = of; const o = document.getElementById("fit-out"); if (o) o.innerHTML = fitOut(); } });
    fitState = { ...fitState, running: false, result: r };
  } catch (e) { fitState = { running: false, done: 0, of: 0 }; say("no", "Couldn't try it", `<div>${esc(plain(house, String((e as Error).message)))}</div>`); }
  renderPanel();
}
function placeFit() {
  const r = fitState.result; if (!r?.best) return;
  const { at, turn } = r.best;
  if (fitState.moving) { const id = fitState.moving; land(house.apply(house.moveCommands(id, { x: at.x, y: at.y, turn }), `move ${house.nameOf(id)}`, [id]), `Moved the ${house.nameOf(id)}.`); }
  else { const res = house.place(fitState.def, at, turn); if (land(res, `Put a ${fitForm.preset.toLowerCase()} in the ${r.room.toLowerCase()}. Drag it to fine-tune.`) && res.id) { selected = res.id; redraw(); } }
  fitState = { running: false, done: 0, of: 0 };
  renderPanel();
}
function findSpotFor(id: string) {
  const part = house.el(id), type = house.el(part.typeId), p = house.find(id)!;
  // Its own size, from the footprint at no turn: the part's frame has its front on +x.
  const rot = -(p.turn * Math.PI) / 180, c = Math.cos(rot), s = Math.sin(rot);
  const local = p.footprint.map(q => ({ x: (q.x - p.at.x) * c - (q.y - p.at.y) * s, y: (q.x - p.at.x) * s + (q.y - p.at.y) * c }));
  const d = Math.max(...local.map(q => q.x)) - Math.min(...local.map(q => q.x)), w = Math.max(...local.map(q => q.y)) - Math.min(...local.map(q => q.y));
  const room = house.roomAt(p.at)?.name ?? rooms()[0].name;
  void runFit(type.definition, [d, w], room, /table/i.test(p.name) ? "middle" : "wall", id);
}

// ----- finishes -----
const chosen = (key: string, ids: string[]) => { const v = ids.map(id => house.el(id)?.values?.[key]); return v.length && v.every(x => x === v[0]) ? v[0] : undefined; };
function swatchesHtml(list: Swatch[], on: string | undefined, kind: string) {
  return `<div class="swatches">${list.map(s => `<button class="swatch${s.id === on ? " on" : ""}" data-kind="${kind}" data-mat="${s.id}"><i style="background:${s.color}"></i>${esc(s.name)}</button>`).join("")}</div>`;
}
function renderFinishes(P: HTMLElement) {
  const room = house.rooms().find(r => r.id === roomId) ?? rooms()[0]; roomId = room.id;
  const faces = roomWallFaces(house, room.id), under = roomSlab(house, room.id), slab = under?.id;
  const wallOn = chosen("material.interior_id", faces.filter(f => f.key === "material.interior_id").map(f => f.id));
  const floorOn = slab ? house.el(slab)?.values?.["material.top_id"] : undefined;
  const sel = selected ? house.find(selected) : undefined;
  P.innerHTML = `<h2>Finishes</h2><p class="lede">Real materials: they catch the light the way the real thing does.</p>
    <div class="field"><label>Room</label><select id="fin-room">${rooms().map(r => `<option value="${r.id}"${r.id === room.id ? " selected" : ""}>${esc(r.name)}</option>`).join("")}</select></div>
    <h3>Walls in the ${esc(room.name.toLowerCase())}</h3>${swatchesHtml(WALLS(), wallOn, "wall")}
    <h3>Floor${under?.shared ? ` <span class="muted" style="text-transform:none;letter-spacing:0">(shared with other rooms)</span>` : ` in the ${esc(room.name.toLowerCase())}`}</h3>${slab ? swatchesHtml(FLOORS(), floorOn, "floor") : `<p class="small muted">No floor under this room.</p>`}
    <h3>${sel ? `The ${esc(sel.name)}` : "A piece"}</h3>${sel ? swatchesHtml(PIECES(), house.el(sel.id)?.values?.["material.id"], "piece") : `<p class="small muted">Click a piece in the view to change what it's made of.</p>`}`;
  $("fin-room").onchange = () => { lookAtRoom(($("fin-room") as HTMLSelectElement).value); };
  P.querySelectorAll<HTMLElement>("[data-mat]").forEach(el => el.onclick = () => {
    const mat = el.dataset.mat!, name = el.textContent!.trim().toLowerCase();
    if (el.dataset.kind === "wall") {
      const groups = new Map<string, string[]>(); for (const f of faces) groups.set(f.key, [...(groups.get(f.key) ?? []), f.id]);
      land(house.apply([...groups].map(([key, ids]) => ({ type: "set_element_values", elementIds: ids, values: { [key]: mat } })), `walls ${name}`, faces.map(f => f.id), { allowNew: true }), `The ${room.name.toLowerCase()} walls are ${name} now.`);
    } else if (el.dataset.kind === "floor" && slab) land(house.setValues([slab], { "material.top_id": mat }, `floor ${name}`), `The floor is ${name} now.`);
    else if (el.dataset.kind === "piece" && sel) land(house.setValues([sel.id], { "material.id": mat }, `${sel.name} ${name}`), `The ${sel.name} is ${name} now.`);
  });
}

// ----- light -----
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function showSun() {
  const s = sunAt(site, light.month, light.day, light.hour);
  applySun(viewer, site, s, light.hour);
  const o = document.getElementById("sun-says"); if (o) o.innerHTML = `${MONTHS[light.month - 1].slice(0, 3)} ${light.day}, ${clock(light.hour)}<div class="small muted">The sun is ${says(s)}.</div>`;
}
let daylightCache: { model: ModelState; rows: RoomSunEstimate[] } | undefined;
function renderLight(P: HTMLElement) {
  unmountRoomDaylight();
  const [rise, set] = daylight(site, light.month, light.day);
  light.hour = Math.min(set, Math.max(rise, light.hour));
  P.innerHTML = `<h2>Light</h2><p class="lede">Scrub the sun through the day and the year and watch it move across the rooms. Times are sun time: noon is the sun at its highest.</p>
    <div class="readout" id="sun-says"></div>
    <h3>Time of day</h3><input id="sun-h" type="range" min="${rise.toFixed(2)}" max="${set.toFixed(2)}" step="0.05" value="${light.hour}">
    <div class="small muted" style="display:flex;justify-content:space-between"><span>Sunrise ${clock(rise)}</span><span>Sunset ${clock(set)}</span></div>
    <h3>Time of year</h3><input id="sun-m" type="range" min="1" max="12" step="1" value="${light.month}">
    <div class="small muted" style="display:flex;justify-content:space-between"><span>Jan</span><span>Jun</span><span>Dec</span></div>
    <div class="btns"><button class="btn" data-at="6,21,9">June morning</button><button class="btn" data-at="12,21,12">Winter noon</button><button class="btn" data-at="9,21,17.5">Autumn evening</button></div><div id="room-daylight-card"></div>`;
  $("sun-h").oninput = () => { light.hour = Number(($("sun-h") as HTMLInputElement).value); showSun(); };
  $("sun-m").oninput = () => { light.month = Number(($("sun-m") as HTMLInputElement).value); renderLight(P); showSun(); };
  P.querySelectorAll<HTMLElement>("[data-at]").forEach(b => b.onclick = () => { const [m, d, h] = b.dataset.at!.split(",").map(Number); light = { month: m, day: d, hour: h }; renderLight(P); showSun(); });
  showSun();
  if (!daylightCache || daylightCache.model !== house.raw) {
    daylightCache = { model: house.raw, rows: estimateRoomSun(site, daylightModel(house)) };
  }
  mountRoomDaylight($("room-daylight-card"), daylightCache.rows);
}

// ----- render this view -----
// One file per view: the viewer's own GLB of what she sees (finishes, furniture, a wall taken out and its beam) with the
// camera, the Light tab's sun and the rooms written into it. It saves like Save to file; Mike's render notebook
// (scripts/render/) turns it into a draft in seconds and a final in minutes, by day, at dusk and with the lights on.
let rendering = false;
/** Wait for the scene to stop changing (furniture mounts after a redraw), up to about 4 s. */
async function settle() {
  let last = -1;
  for (let i = 0; i < 28; i++) { await new Promise(r => setTimeout(r, 150)); let n = 0; viewer.scene.traverse(() => { n++; }); if (n === last && i > 2) return; last = n; }
}
async function captureJob(label: string, state: ModelState, pair?: RenderJob["pair"]): Promise<{ job: RenderJob; bytes: Uint8Array }> {
  const cam = (viewer as any).perspective as THREE.PerspectiveCamera;
  cam.updateMatrixWorld();
  const dir = cam.getWorldDirection(new THREE.Vector3()), eye = cam.position.clone(), target = eye.clone().addScaledVector(dir, 4);
  const sun = sunAt(site, light.month, light.day, light.hour), [, sunset] = daylight(site, light.month, light.day);
  const ceilings = Object.values(state.elements).filter((e: any) => e.kind === "ceiling") as any[];
  const view = new House(state);
  const job: RenderJob = {
    version: 1, app: "519-chester-designer", createdAt: new Date().toISOString(), label, pair,
    camera: { eyeMm: sceneToModelMm(eye), targetMm: sceneToModelMm(target), fovDegVertical: cam.fov, aspect: cam.aspect, walking: viewer.gameWalking() },
    sun: { month: light.month, day: light.day, hourSunTime: light.hour, azimuthDeg: sun.azimuthDeg, elevationDeg: sun.elevationDeg, trueNorthDeg: site.trueNorthDeg },
    moods: moodsFor(site, light, sunAt, sunset, sun),
    rooms: view.rooms().map(r => ({ name: r.name, outline: r.outline, areaM2: r.area, ceilingM: (ceilings.find(c => c.spaceId === r.id)?.heightMm ?? 2438.4) / 1000 })),
    design: { elements: Object.keys(state.elements).length, roofShown: roofOn || viewer.gameWalking(), opened: opened && state === house.raw ? { wall: opened.name, beam: opened.beam?.pick?.section.name } : undefined },
    quality: QUALITY,
  };
  const keep = selected; void viewer.selectElement(null);
  try { return { job, bytes: packJob(await viewer.exportGlb(), job) }; }
  finally { if (keep && house.el(keep)) void viewer.selectElement(keep as ElementId); }
}
const roomHere = () => house.roomAt(sceneToKernelXY())?.name ?? house.rooms().find(r => r.id === roomId)?.name ?? "house";
function sceneToKernelXY() { const p = ((viewer as any).perspective as THREE.Camera).position; return { x: p.x, y: -p.z }; }
async function renderThisView(beforeAfter = false) {
  if (rendering) return; rendering = true; renderBar();
  say("ok", "Getting this view ready", `<div>${beforeAfter ? "Before and after, from right here." : "Exactly what you see, with the sun where you set it."} A few seconds…</div>`);
  try {
    const where = slug(roomHere()), stamp = new Date().toISOString();
    if (beforeAfter && opened) {
      const key = `${where}-${stamp.slice(11, 19).replace(/:/g, "")}`;
      const after = await captureJob(`${where}-after`, house.raw, { key, side: "after" });
      viewer.setAuthored(chesterViewModel(opened.before, roofOn || viewer.gameWalking() || xray.active)); await settle();
      let before;
      try { before = await captureJob(`${where}-before`, opened.before, { key, side: "before" }); }
      finally { redraw(); }
      saveBlob(new Blob([before.bytes as BlobPart], { type: "model/gltf-binary" }), jobFileName(before.job));
      saveBlob(new Blob([after.bytes as BlobPart], { type: "model/gltf-binary" }), jobFileName(after.job));
    } else {
      const { job, bytes } = await captureJob(where + (opened ? "-after" : ""), house.raw);
      saveBlob(new Blob([bytes as BlobPart], { type: "model/gltf-binary" }), jobFileName(job));
    }
    say("ok", beforeAfter ? "Saved: before and after" : "Saved for rendering", `<div>Send ${beforeAfter ? "both files" : "the file"} to Mike. On the render computer a rough look comes back in seconds and the finished picture in a few minutes: by day, at dusk and with the lights on.</div>`);
  } catch (e) {
    say("no", "Couldn't get this view ready", `<div>${esc((e as Error).message || "Something went wrong.")} Try again, or use Tell Mike.</div>`);
  } finally { rendering = false; renderBar(); }
}

// ----- options A / B / C -----
function optionCard(slot: Slot, big = false) {
  const o = options[slot];
  if (!o) return `<div class="card"><div class="t">Option ${slot}</div><p class="small muted">Empty. Keep what you have now as ${slot}, then try something else.</p><div class="field"><label>A few words</label><input data-note="${slot}" placeholder="Sofa under the window"></div><div class="btns"><button class="btn" data-keep="${slot}">Keep this as ${slot}</button></div></div>`;
  const h = new House(o.state); nameFurniture(h); const n = h.check().length;
  return `<div class="card"><div class="t">Option ${slot} <span class="tag${n ? " warn" : ""}">${n ? `${n} to look at` : "all clear"}</span></div><div class="small muted">${esc(o.note)} · ${new Date(o.savedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
    ${planSvg(h, { labels: big })}${big && n ? `<ul class="issues">${h.check().map(p => `<li>${esc(plain(h, p.message))}</li>`).join("")}</ul>` : ""}
    <div class="btns"><button class="btn primary" data-open="${slot}">Open ${slot}</button>${big ? "" : `<button class="btn" data-keep="${slot}">Replace with now</button><button class="btn" data-drop="${slot}">Clear</button>`}</div></div>`;
}
function wireOptions(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-keep]").forEach(b => b.onclick = () => {
    const slot = b.dataset.keep as Slot, note = (root.querySelector<HTMLInputElement>(`[data-note="${slot}"]`)?.value.trim() || options[slot]?.note) ?? "";
    options[slot] = { state: clone(house.raw), appliedTape, note: note || `Option ${slot}`, savedAt: new Date().toISOString() }; void persist(); renderPanel(); say("ok", "Kept", `<div>What you have now is option ${slot}.</div>`);
  });
  root.querySelectorAll<HTMLElement>("[data-open]").forEach(b => b.onclick = () => { const slot = b.dataset.open as Slot; appliedTape = options[slot]!.appliedTape; house.adopt(clone(options[slot]!.state), `option ${slot}`); $("compare").classList.remove("on"); say("ok", `Option ${slot}`, `<div>You're working on option ${slot}. Keep it again when you like it.</div>`); });
  root.querySelectorAll<HTMLElement>("[data-drop]").forEach(b => b.onclick = () => { delete options[b.dataset.drop as Slot]; void persist(); renderPanel(); });
}
function renderOptions(P: HTMLElement) {
  P.innerHTML = `<h2>Options</h2><p class="lede">Keep up to three versions of the house and set them side by side.</p>
    <div class="btns"><button class="btn primary" id="compare-go" ${Object.keys(options).length < 2 ? "disabled" : ""}>Side by side</button></div>
    <div class="options">${(["A", "B", "C"] as Slot[]).map(s => optionCard(s)).join("")}</div>`;
  wireOptions(P);
  $("compare-go").onclick = () => {
    const C = $("compare"); C.innerHTML = `<button class="btn close">Close</button><h2>Options side by side</h2><div class="cols">${(["A", "B", "C"] as Slot[]).map(s => optionCard(s, true)).join("")}</div>`;
    C.classList.add("on"); (C.querySelector(".close") as HTMLElement).onclick = () => C.classList.remove("on"); wireOptions(C);
  };
}

// ----- ask the house (only when built with --ask <url> or --ask mock: see ASK-THE-HOUSE.md) -----
// Her words and a summary go to the Worker; options come back as the app's own steps. Each runs on a copy of her house
// through house.apply() (src/ask.ts), so every card she sees has been checked by Mutiny. Try it puts the option in an
// A/B/C slot and walks her into it, as one Undo step; Keep makes it her design.
const SUGGEST = ["Warm it up and give me somewhere to read", "Open up the family room", "Make the dining feel bigger"];
let askState: { busy: boolean; step: string; request: string; reply?: string; tried: Tried[]; trying?: { idx: number; slot: Slot }; kept?: number } = { busy: false, step: "", request: "", tried: [] };
function askCard(t: Tried, i: number) {
  const on = askState.trying?.idx === i, kept = askState.kept === i;
  if (!t.ok) return `<div class="card refused"><div class="t">${esc(t.option.pitch)}</div><div class="small"><span class="tag no">The house said no</span></div><p class="small">${esc(t.refused ?? "")}</p>${t.changed.length ? `<p class="small muted">It got as far as: ${esc(t.changed.join(" "))}</p>` : ""}</div>`;
  const h = new House(t.state!); nameFurniture(h);
  return `<div class="card option${on ? " on" : ""}"><div class="t">${esc(t.option.pitch)}</div>
    <div class="small"><span class="tag${t.problems.length ? " warn" : ""}">${t.problems.length ? `Checked · ${t.problems.length} to look at` : "Checked · all clear"}</span>${on ? ` <span class="tag">In option ${askState.trying!.slot}</span>` : ""}${kept ? ` <span class="tag">Yours now</span>` : ""}</div>
    ${planSvg(h, { labels: true })}
    <h4>What changes</h4><ul class="issues">${t.changed.map(c => `<li>${esc(c)}</li>`).join("")}</ul>
    <h4>Still worth a look</h4>${t.problems.length ? `<ul class="issues">${t.problems.map(p => `<li class="warning"><b>Tight</b> · ${esc(p)}</li>`).join("")}</ul>` : `<p class="small muted">Nothing new. Every piece keeps its room.</p>`}
    ${t.price ? `<p class="price"><b>${esc(roughWords(t.price))}</b> <span class="tag warn">rough</span><br><span class="small muted">${esc(t.price.lines.join(" · ") || "Moves and turns only")}. Sample prices, installed, not a quote.</span></p>` : ""}
    <div class="btns">${on ? `<button class="btn" data-back="${i}">Back to mine</button><button class="btn" data-walkopt="${i}">Walk in again</button>` : `<button class="btn primary" data-try="${i}">Try it</button>`}${kept ? "" : `<button class="btn accent" data-keepopt="${i}">Keep</button>`}</div></div>`;
}
function renderAsk(P: HTMLElement) {
  const a = askState;
  P.innerHTML = `<h2>Ask the house</h2><p class="lede">Say what you'd like. The house comes back with options, and checks every one before you see it.</p>
    <div id="ask"><textarea id="ask-q" placeholder="Open the kitchen to the family room, keep the breakfast light">${esc(a.request)}</textarea>
    <div class="btns">${SUGGEST.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    <div class="btns"><button class="btn primary" id="ask-go" ${a.busy ? "disabled" : ""}>Ask</button>${ASK_URL === "mock" ? `<span class="small muted">Practice answers: no Worker in this build.</span>` : ""}</div></div>
    ${a.busy ? `<div class="meter"><i style="width:${a.tried.length ? 33 + 22 * a.tried.length : 15}%"></i></div><p class="small muted">${esc(a.step)}</p>` : ""}
    ${a.reply ? `<p class="small">${esc(a.reply)}</p>` : ""}
    <div class="options">${a.tried.map(askCard).join("")}</div>`;
  $("ask-q").oninput = () => { a.request = ($("ask-q") as HTMLTextAreaElement).value; };
  P.querySelectorAll<HTMLElement>("[data-q]").forEach(b => b.onclick = () => { a.request = b.dataset.q!; ($("ask-q") as HTMLTextAreaElement).value = a.request; });
  $("ask-go").onclick = () => void askNow();
  P.querySelectorAll<HTMLElement>("[data-try]").forEach(b => b.onclick = () => tryIt(Number(b.dataset.try)));
  P.querySelectorAll<HTMLElement>("[data-walkopt]").forEach(b => b.onclick = () => walkOption(a.tried[Number(b.dataset.walkopt)]));
  P.querySelectorAll<HTMLElement>("[data-back]").forEach(b => b.onclick = backToMine);
  P.querySelectorAll<HTMLElement>("[data-keepopt]").forEach(b => b.onclick = () => keepIt(Number(b.dataset.keepopt)));
}
const askPanel = () => { if (tab === "ask") renderPanel(); };
async function askNow() {
  const a = askState, q = a.request.trim(); if (!q || a.busy) return;
  if (a.trying) backToMine();
  Object.assign(a, { busy: true, step: "Asking the house…", reply: undefined, tried: [], kept: undefined }); askPanel();
  try {
    const answer = await ask(ASK_URL, q, summarize(house));
    a.reply = answer.reply;
    for (const [i, o] of answer.options.entries()) {
      a.step = `Checking option ${i + 1} of ${answer.options.length} against the walls, the doors and everyone's elbow room…`; askPanel();
      await new Promise(r => setTimeout(r, 0));
      a.tried.push(await tryOption(house, o, answer.shapeErrors.get(i)));
    }
    if (!answer.options.length) say("warn", "No options", `<div>${esc(answer.reply ?? "The house had nothing to suggest for that.")}</div>`);
  } catch (e) { say("no", "The house couldn't answer", `<div>${esc((e as Error).message)}</div>`); }
  a.busy = false; askPanel();
}
function walkOption(t: Tried) { const r = house.rooms().find(x => x.name === t.room) ?? house.rooms().find(x => x.id === roomId); if (r) walkInto(r.id, 0, t.focus); }
function tryIt(i: number) {
  const a = askState, t = a.tried[i]; if (!t?.ok || !t.state) return;
  if (a.trying) house.undo();
  const free = (["A", "B", "C"] as Slot[]).find(s => !options[s]) ?? (["A", "B", "C"] as Slot[]).sort((x, y) => options[x]!.savedAt.localeCompare(options[y]!.savedAt))[0];
  options[free] = { state: clone(t.state), appliedTape, note: t.option.pitch.slice(0, 60), savedAt: new Date().toISOString() };
  a.trying = { idx: i, slot: free };
  house.take(clone(t.state), `try option ${free}`);
  void persist();
  say("ok", `Option ${free}`, `<div>You're in it now: ${esc(t.option.pitch)} <b>Keep</b> makes it yours; <b>Back to mine</b> undoes it.</div>`);
  // The viewer rebuilds the house after take(); a walk started in the same frame starts outside it. Let it settle.
  setTimeout(() => walkOption(t), 700);
}
function backToMine() { if (!askState.trying) return; askState.trying = undefined; house.undo(); viewer.setGameWalk(false); askPanel(); }
function keepIt(i: number) {
  const a = askState, t = a.tried[i]; if (!t?.ok || !t.state) return;
  if (a.trying?.idx !== i) { if (a.trying) house.undo(); house.take(clone(t.state), "keep option"); }
  a.trying = undefined; a.kept = i; askPanel();
  say("ok", "It's your design now", `<div>${esc(t.option.pitch)} Undo takes it back.</div>`);
}

// ---------- the bar ----------
/** What Save to file and Tell Mike carry: the house, her options, and the circuit map. */
const designFile = (): Saved => ({ app: "519-chester-designer", version: 1, savedAt: new Date().toISOString(), current: house.raw, appliedTape, options, circuits: circuitsMap(house), baked: workBaked });
function tellMike(prefill = "") {
  openTellMike(designFile,
    () => ({ room: house.rooms().find(r => r.id === roomId)?.name, looking: tab === "circuits" ? "mapping circuits" : viewer.gameWalking() ? "walking through" : "looking around" }),
    how => say("ok", how === "sent" ? "Sent to Mike" : "Saved for Mike", how === "sent" ? "<div>Your note and your design are with him.</div>" : `<div>Email or text the file to Mike.${FEEDBACK_URL ? " (Couldn't reach him just now, so it saved instead.)" : ""}</div>`),
    prefill);
}
function renderBar() {
  const walking = viewer.gameWalking();
  $("bar").innerHTML = `<button class="btn${walking ? "" : " on"}" id="b-look">Look around</button><button class="btn${walking ? " on" : ""}" id="b-walk">Walk through</button>${hasRoof() && !walking && !xray.active ? `<button class="btn${roofOn ? " on" : ""}" id="b-roof">${roofOn ? "Roof on" : "Roof off"}</button>` : ""}<span class="sep"></span>
    <button class="btn" id="b-undo" ${house.canUndo() ? "" : "disabled"}>Undo</button><button class="btn" id="b-redo" ${house.canRedo() ? "" : "disabled"}>Redo</button><span class="sep"></span>
    <button class="btn" id="b-save">Save to file</button><button class="btn" id="b-open">Open file</button><button class="btn" id="b-reset">Start over</button><span class="sep"></span><button class="btn" id="b-render" ${rendering ? "disabled" : ""} title="A finished picture of exactly this view">${rendering ? "Getting it ready…" : "Render this view"}</button><button class="btn accent" id="b-tell">Tell Mike</button>`;
  $("b-look").onclick = () => { viewer.setGameWalk(false); void viewer.frame(); };
  $("b-walk").onclick = () => walkInto(roomId);
  $("b-render").onclick = () => void renderThisView();
  document.getElementById("b-roof")?.addEventListener("click", () => { roofOn = !roofOn; redraw(); renderBar(); });
  $("b-undo").onclick = () => house.undo(); $("b-redo").onclick = () => house.redo();
  $("b-save").onclick = () => download(designFile());
  $("b-tell").onclick = () => tellMike();
  $("b-open").onclick = () => ($("file") as HTMLInputElement).click();
  $("b-reset").onclick = () => say("warn", "Start over?", `<div>Back to the house as it is today. Your options A, B and C stay.</div>`, [["Start over", () => { workBaked = data.baked; appliedTape = undefined; hideUpdate(); house.adopt(clone(original), "start over"); say("ok", "Fresh start", "<div>The house is as it is today. Undo won't bring your changes back, but your options still can.</div>"); }]]);
}
($("file") as HTMLInputElement).onchange = async () => {
  const f = ($("file") as HTMLInputElement).files?.[0]; if (!f) return;
  const text = await f.text();
  try { const c = parseMap(text); if (!(JSON.parse(text)?.current)) { setCircuitsMap(c); tab = "circuits"; renderTabs(); renderPanel(); say("ok", "Circuit map opened", `<div>${esc(f.name)}</div>`); ($("file") as HTMLInputElement).value = ""; return; } setCircuitsMap(c); } catch { /* not a circuit map, or a design without one */ }
  try { const w = parseFile(text); new House(w.current); workBaked = w.baked; appliedTape = w.appliedTape; house.adopt(clone(w.current), "open file"); options = { ...options, ...(w.options ?? {}) }; void persist(); renderPanel(); say("ok", "Opened", `<div>${esc(f.name)}</div>`); }
  catch (e) { say("no", "Couldn't open that", `<div>${esc((e as Error).message)}</div>`); }
  ($("file") as HTMLInputElement).value = "";
};

// ----- the shower (src/shower-tab.ts) -----
const shower = mountShower({ house, viewer, say, land, redraw: () => redraw(), renderPanel, isOn: () => tab === "shower", walkInto: id => walkInto(id), framing: () => framing });

const comparison = new SchemeSession({
  house, base: original, prior: stale ? undefined : saved?.comparison, circuits: () => circuitsMap(house),
  storage: () => window.localStorage, tape: () => appliedTape, setTape: value => { appliedTape = value; },
  furnish: detail => { window.dispatchEvent(new CustomEvent("chester:furnish", { detail })); },
});
const gallery = mountSchemes(comparison, viewer);
gallery.publish();
onCircuitMapChange(() => { comparison.invalidateCircuits(); if (tab === "changes") renderPanel(); });
renderTabs(); renderPanel(); renderBar();
// ----- a newer house (src/fresh.ts) -----
function hideUpdate() { document.getElementById("update")?.remove(); }
function loadNewHouse(done: string) {
  workBaked = data.baked; appliedTape = undefined; hideUpdate();
  house.adopt(clone(original), "load the new house");
  void persist(); renderPanel();
  say("ok", "The new house is here", `<div>${esc(done)}</div>`);
}
function showUpdate() {
  const el = document.createElement("div"); el.id = "update"; el.className = "glass"; el.setAttribute("role", "alert");
  el.innerHTML = `<div class="k">${esc(UPDATE_WORDS.head)}</div><div>${esc(UPDATE_WORDS.body)} Load the new house?</div><div class="btns"><button class="btn accent" id="u-keep">${esc(UPDATE_WORDS.keep)}</button><button class="btn" id="u-discard">${esc(UPDATE_WORDS.discard)}</button><button class="btn" id="u-later">${esc(UPDATE_WORDS.later)}</button></div>`;
  document.body.appendChild(el);
  $("u-keep").onclick = () => {
    // Her house goes to a file first, and into a free option if there is one, so she can open it again either way.
    download(designFile());
    const k = keepCopy(options, clone(house.raw)); options = k.options;
    if (k.slot) options[k.slot]!.appliedTape = appliedTape;
    loadNewHouse(k.slot ? `Your changes are saved to a file, and kept as option ${k.slot}.` : "Your changes are saved to a file (options A, B and C were full). Open file brings them back.");
  };
  $("u-discard").onclick = () => say("warn", "Discard your changes?", "<div>The new house replaces yours, and Undo won't bring your changes back. Your options A, B and C stay.</div>", [["Discard and load", () => loadNewHouse("Your changes are gone; your options stay.")], ["Keep a copy first", () => $("u-keep")?.click()]]);
  $("u-later").onclick = () => { hideUpdate(); say("ok", "Still yours", "<div>You're working on your copy. The new house will be offered next time, or use Start over.</div>"); };
}
if (stale) showUpdate();
else if (saved) say("ok", "Welcome back", "<div>Your changes are here, just as you left them.</div>");
void forget; // kept for a future "forget this browser's copy"
$("loading").style.opacity = "0"; setTimeout(() => $("loading").remove(), 600);
