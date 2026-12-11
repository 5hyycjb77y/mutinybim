// The Shower tab: the configurator for 519 Chester's bath and ensuite. Every choice goes through the engine
// (shower.ts) for its refusals and checks; once the shower is in the house every change lands through house.apply()
// (shower-house.ts), so Mutiny checks it too. She drags the glass in the plan or in the view and the way in follows;
// pins a version as A and wipes between A and B in the 3D view; and saves a Shower sheet with no prices on it.
import * as THREE from "three";
import { allMaterials } from "@permitzip/bim-kernel";
import type { ModelState } from "@permitzip/bim-kernel";
import type { House, Result } from "./house";
import type { Framing } from "./walls";
import { derive, DEFAULTS, SIZES, T, type Derived, type RoomKey, type RoomSite, type ShowerDesign } from "./shower";
import { siteFor, landShower, removeShower, showerIn, priceShower, MARK } from "./shower-house";
import { showerRough } from "./shower-price";
import { showerPlanSvg, showerElevationSvg, DRAW_CSS } from "./shower-draw";
import { sheetData, sheetHtml } from "./shower-sheet";
import { showerGroup, disposeGroup, wipePlanes, GLAZE } from "./shower-3d";
import { SHOWER_WORDS as W, inch, gpm, money, CODE_NOTE, SPLASH_LABEL } from "./words";

export interface ShowerCtx {
  house: House; viewer: any;
  say(kind: "ok" | "no" | "warn", head: string, body?: string, actions?: [string, () => void][]): void;
  land(r: Result, done: string, retry?: () => Result): boolean;
  redraw(): void;
  renderPanel(): void;
  isOn(): boolean;
  walkInto(roomId: string): void;
  framing(): Framing;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const KEEP = "chester-shower-v1";
const CSS = `${DRAW_CSS}
.chip.on{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.chips{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 8px}
.sh-refused{border:1px solid #a8342a55;background:#a8342a0d;border-radius:12px;padding:9px 11px;margin:8px 0;color:var(--bad);font-size:13px}
.sh-refused b{display:block;margin-bottom:2px}
.sh-live{font:600 15px/1.3 var(--serif);margin:4px 0}
.sh-checks{margin:0;padding:0;list-style:none}.sh-checks li{padding:6px 0 6px 20px;border-top:1px solid var(--line);font-size:12.5px;position:relative}
.sh-checks li:before{content:"✓";position:absolute;left:2px;color:var(--good);font-weight:700}.sh-checks li.warn:before{content:"!";color:var(--warn)}.sh-checks li.no:before{content:"✕";color:var(--bad)}
.sh-facts{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:12.5px}.sh-facts .k{color:var(--dim)}
#shower-wipe{position:fixed;top:0;bottom:0;width:0;z-index:3;display:none;pointer-events:none}
#shower-wipe.on{display:block}#shower-wipe .bar{position:absolute;top:0;bottom:0;left:-1.5px;width:3px;background:#fffdf8;box-shadow:0 0 8px #0006}
#shower-wipe .grip{position:absolute;top:50%;left:-19px;width:38px;height:38px;margin-top:-19px;border-radius:50%;background:var(--ink);color:var(--paper);display:grid;place-items:center;font:700 13px var(--sans);cursor:ew-resize;pointer-events:auto;box-shadow:0 4px 14px #0005}
#shower-wipe .lab{position:absolute;top:84px;padding:5px 10px;border-radius:999px;background:var(--ink);color:var(--paper);font:700 12px var(--sans);white-space:nowrap}
#shower-wipe .lab.a{right:12px}#shower-wipe .lab.b{left:12px}
#panel.shower{width:min(600px,calc(100vw - 460px));min-width:340px}
#compare .sheet{background:#fff;border-radius:12px;max-width:1120px;margin:0 auto;height:calc(100vh - 140px)}#compare .sheet iframe{width:100%;height:100%;border:0;border-radius:12px}
#compare .sheet-bar{display:flex;gap:8px;justify-content:center;margin:0 0 14px}`;

export function mountShower(ctx: ShowerCtx) {
  const { house, viewer } = ctx;
  if (!document.getElementById("shower-css")) { const st = document.createElement("style"); st.id = "shower-css"; st.textContent = CSS; document.head.appendChild(st); }
  const wipeEl = document.createElement("div"); wipeEl.id = "shower-wipe"; wipeEl.innerHTML = `<div class="bar"></div><div class="lab a">A</div><div class="lab b">B · now</div><div class="grip">⇆</div>`; document.body.appendChild(wipeEl);

  // The shower's look comes from its own drawing (tile, glass, fixtures, water); the Mutiny part underneath carries the
  // same solids for checking and pricing, so the viewer is handed the house without it.
  const setAuthored = viewer.setAuthored.bind(viewer);
  viewer.setAuthored = (state: ModelState) => setAuthored(hideShowers(state));

  let kept: { designs?: Partial<Record<RoomKey, ShowerDesign>>; room?: RoomKey } = {};
  try { kept = JSON.parse(localStorage.getItem(KEEP) ?? "{}"); } catch { /* a fresh browser */ }
  let room: RoomKey = kept.room ?? "bath";
  const designs: Record<RoomKey, ShowerDesign> = { bath: clone(DEFAULTS.bath), ensuite: clone(DEFAULTS.ensuite), ...(kept.designs ?? {}) } as any;
  let refused: string[] = [];
  let compare: { a?: ShowerDesign; on: boolean; at: number } = { on: false, at: 0.5 };
  let drag: { design: ShowerDesign; d: Derived; ok: ShowerDesign; release?: () => void } | null = null;
  const persist = () => { try { localStorage.setItem(KEEP, JSON.stringify({ designs, room })); } catch { /* private mode: it lives in the house */ } };
  const mats = new Map((allMaterials() as any[]).map(m => [m.id, m]));
  const color = (id: string) => mats.get(id)?.color ?? "#d8d4cb";
  const NAMES: [string, string][] = [["architecture.ceramic_tile", "White ceramic"], ["architecture.marble_carrara", "Carrara marble"], ["architecture.terrazzo", "Terrazzo"], ["architecture.limestone", "Limestone"], ["architecture.plaster_warm", "Lime plaster, sealed"], ["architecture.quartz_counter", "Solid quartz panels"]];
  const finishName = (id: string) => NAMES.find(([k]) => k === id)?.[1] ?? id.replace(/^architecture\./, "").replace(/_/g, " ");

  const site = (key: RoomKey): RoomSite | null => siteFor(house, key, ctx.framing());
  /** The landed shower is the truth (Undo, Redo, a file, an option bring it back); otherwise her working design. */
  const current = (key: RoomKey): ShowerDesign => showerIn(house, key)?.design ?? designs[key];

  // ---------- the 3D view ----------
  const groups = new Map<string, THREE.Object3D>();
  const clipA = [new THREE.Plane()], clipB = [new THREE.Plane()];
  function refresh3d(preview?: { design: ShowerDesign; d: Derived }) {
    for (const g of groups.values()) disposeGroup(g); groups.clear();
    for (const key of ["bath", "ensuite"] as RoomKey[]) {
      const s = site(key); if (!s) continue;
      const landed = showerIn(house, key)?.design, active = ctx.isOn() && key === room;
      const design = preview && key === room ? preview.design : landed ?? (active ? designs[key] : null); if (!design) continue;
      const d = preview && key === room ? preview.d : derive(design, s); if (!d.ok && !(preview && key === room)) continue;
      if (active && compare.on && compare.a) {
        const da = derive(compare.a, s);
        const a = showerGroup(compare.a, da, { color, water: true, clip: clipA }), b = showerGroup(design, d, { color, water: true, clip: clipB });
        viewer.scene.add(a, b); groups.set(`${key}-a`, a); groups.set(`${key}-b`, b);
      } else { const g = showerGroup(design, d, { color, water: active }); viewer.scene.add(g); groups.set(key, g); }
    }
    viewer.renderer.shadowMap.needsUpdate = true; viewer.renderDirty = true;
  }
  let wipeLoop = 0;
  function wipeTick() {
    if (!compare.on) return;
    const cam = viewer.camera?.() ?? viewer.perspective, rect = (viewer.renderer.domElement as HTMLCanvasElement).getBoundingClientRect();
    cam.updateMatrixWorld();
    const { a, b } = wipePlanes(cam, compare.at);
    if (!clipA[0].normal.equals(a.normal) || clipA[0].constant !== a.constant) { clipA[0].copy(a); clipB[0].copy(b); viewer.renderDirty = true; }
    wipeEl.style.left = `${rect.left + rect.width * compare.at}px`;
    wipeLoop = requestAnimationFrame(wipeTick);
  }
  function setCompare(on: boolean) {
    compare.on = on && !!compare.a;
    viewer.renderer.localClippingEnabled = compare.on;
    wipeEl.classList.toggle("on", compare.on);
    cancelAnimationFrame(wipeLoop); if (compare.on) wipeTick();
    refresh3d();
  }
  wipeEl.querySelector<HTMLElement>(".grip")!.addEventListener("pointerdown", e => {
    const grip = e.currentTarget as HTMLElement; grip.setPointerCapture(e.pointerId);
    const rect = (viewer.renderer.domElement as HTMLCanvasElement).getBoundingClientRect();
    const move = (ev: PointerEvent) => { compare.at = Math.min(0.95, Math.max(0.05, (ev.clientX - rect.left) / rect.width)); };
    const up = () => { grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); };
    grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up);
    e.stopPropagation(); e.preventDefault();
  });

  // ---------- changing it ----------
  function change(next: ShowerDesign, done = "") {
    const s = site(next.room); if (!s) { ctx.say("no", "The house said no", `<div>${esc("This house has no " + W.rooms[next.room].toLowerCase() + ".")}</div>`); return false; }
    const d = derive(next, s);
    if (!d.ok) { refused = d.refusals; ctx.say("no", "The house said no", `<ul>${d.refusals.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`); ctx.renderPanel(); refresh3d(); return false; }
    refused = [];
    if (showerIn(house, next.room)) {
      const r = landShower(house, next, s);
      if (r.ok) { designs[next.room] = next; persist(); }
      ctx.land(r, done, () => { const f = landShower(house, next, s, { force: true }); if (f.ok) { designs[next.room] = next; persist(); } return f; });
      if (!r.ok) { ctx.renderPanel(); refresh3d(); }
      return r.ok;
    }
    designs[next.room] = next; persist(); refresh3d(); ctx.renderPanel(); return true;
  }
  const put = () => {
    const s = site(room)!, next = designs[room], r = landShower(house, next, s);
    ctx.land(r, `The shower is in the ${s.name.toLowerCase()}. Every change from here lands in the house.`, () => landShower(house, next, s, { force: true }));
  };

  // ---------- dragging the glass: the plan's gold edge, or the glass edge in the view ----------
  const glassX = (ds: ShowerDesign) => ds.glass === "none" ? null : ds.w - ds.glassIn;
  function dragTo(localX: number) {
    if (!drag) return;
    const s = site(room)!, glassIn = Math.round(Math.max(0, Math.min(drag.design.w, drag.design.w - localX)) * 2) / 2;
    const next = { ...drag.design, glassIn }, d = derive(next, s);
    drag.design = next; drag.d = d; if (d.ok) drag.ok = next;
    refused = d.refusals;
    refresh3d({ design: next, d });
    const live = document.getElementById("sh-live"); if (live) live.innerHTML = liveHtml(next, d);
    const plan = document.getElementById("sh-plan");
    if (plan) { const h = plan.querySelectorAll<SVGCircleElement>("circle[data-handle]")[0], gx = glassX(next); if (h && gx !== null) { h.setAttribute("cx", gx.toFixed(2)); h.classList.toggle("bad", !d.ok); } const t = [...plan.querySelectorAll("text")].find(x => /^way in/.test(x.textContent ?? "")); if (t) { t.textContent = `way in ${inch(d.entryClear)}`; t.classList.toggle("bad", !d.ok); } }
  }
  function endDrag() {
    if (!drag) return; const dd = drag; drag = null; dd.release?.();
    if (!dd.d.ok) {
      ctx.say("no", "The house said no", `<ul>${dd.d.refusals.map(r => `<li>${esc(r)}</li>`).join("")}</ul><div class="small">The glass went back to ${inch(dd.ok.glassIn)}.</div>`);
      refused = dd.d.refusals;
      if (JSON.stringify(dd.ok) !== JSON.stringify(current(room))) change(dd.ok); else { ctx.renderPanel(); refresh3d(); }
      return;
    }
    change(dd.design, `The way in is ${inch(dd.d.entryClear)} now.`);
  }
  const startDrag = () => { const ds = current(room), s = site(room)!; drag = { design: ds, d: derive(ds, s), ok: ds }; };
  addEventListener("pointerdown", e => {
    if (!ctx.isOn() || e.button !== 0 || viewer.gameWalking() || compare.on) return;
    if (!(e.target as HTMLElement)?.closest?.("#stage")) return;
    const ds = current(room), s = site(room), gx = glassX(ds); if (!s || gx === null) return;
    const at = viewer.planPointAt(e.clientX, e.clientY, 1000); if (!at) return;
    const d = derive(ds, s), p = d.frame.toLocal({ x: at.x / 1000, y: at.y / 1000 });
    if (Math.abs(p.x - gx) > 7 || Math.abs(p.y - d.geo.front) > 12) return;
    startDrag(); drag!.release = viewer.claimPointer("chester-shower-glass");
    e.stopPropagation(); e.preventDefault();
    const move = (ev: PointerEvent) => { const q = viewer.planPointAt(ev.clientX, ev.clientY, 1000); if (q) dragTo(d.frame.toLocal({ x: q.x / 1000, y: q.y / 1000 }).x); };
    const up = () => { removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); endDrag(); };
    addEventListener("pointermove", move, true); addEventListener("pointerup", up, true);
  }, { capture: true });

  // ---------- the panel ----------
  const chips = (k: string, opts: [string, string][], on: string, dis: (v: string) => boolean = () => false) =>
    `<div class="chips">${opts.map(([v, l]) => `<button class="chip${v === on ? " on" : ""}" data-k="${k}" data-v="${esc(v)}"${dis(v) ? " disabled" : ""}>${esc(l)}</button>`).join("")}</div>`;
  const liveHtml = (ds: ShowerDesign, d: Derived) => d.ok
    ? `${ds.glass === "none" ? "Open: no glass" : `${inch(ds.glassIn)} of glass`} · way in <b>${inch(d.entryClear)}</b>`
    : `<span style="color:var(--bad)">${esc(d.refusals[0])}</span>`;
  const checksHtml = (d: Derived) => `<ul class="sh-checks">${d.refusals.map(r => `<li class="no">${esc(r)}</li>`).join("")}${d.checks.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join("")}</ul>`;

  function render(P: HTMLElement) {
    P.classList.add("shower");
    const s = site(room);
    if (!s) { P.innerHTML = `<h2>${W.title}</h2><p class="lede">This house has no ${esc(W.rooms[room].toLowerCase())}.</p>`; return; }
    const ds = current(room), d = derive(ds, s), inHouse = showerIn(house, room), g = d.geo;
    const rough = showerRough(ds, d), kit = inHouse ? priceShower(house.raw, inHouse.id, (rough.low + rough.high) / 2) : null;
    const tub = ds.layout === "tub", sides: [string, string][] = (["n", "e", "s", "w"] as const).map(k => [k, `${({ n: "North", e: "East", s: "South", w: "West" })[k]} wall`]);
    const aFor = compare.a && compare.a.room === room ? compare.a : undefined;
    const diff = aFor ? diffs(aFor, ds) : [];
    P.innerHTML = `<h2>${W.title}</h2><p class="lede">${esc(W.lede)}</p>
      ${chips("room", [["bath", W.rooms.bath], ["ensuite", W.rooms.ensuite]], room)}
      <div class="card"><div class="t">${esc(s.name)}: ${esc(tub ? W.layouts.tub : W.layouts.shower)}</div>
        <p class="small">${esc(inHouse ? W.inHouse : W.notInHouse)}</p>
        <div class="btns">${inHouse ? `<button class="btn" id="sh-out">Take it out of the house</button>` : `<button class="btn accent" id="sh-put" ${d.ok ? "" : "disabled"}>Put it in the house</button>`}
        <button class="btn" id="sh-look">Look at it</button><button class="btn" id="sh-walk">Walk in</button><button class="btn primary" id="sh-sheet" ${d.ok ? "" : "disabled"}>Shower sheet</button></div></div>
      ${refused.length ? `<div class="sh-refused"><b>The house said no</b>${refused.map(esc).join("<br>")}</div>` : ""}
      <div style="display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:14px;align-items:start">
      <div>
        ${showerPlanSvg(ds, d, s, { handle: true, bad: !d.ok, id: "sh-plan" })}
        <div class="sh-live" id="sh-live">${liveHtml(ds, d)}</div>
        <p class="small muted">Drag the gold edge, here or on the glass in the view. Orange lines are spray that gets out.</p>
        ${showerElevationSvg(ds, d)}
        <h3>Checks</h3>${checksHtml(d)}
      </div>
      <div>
        <h3>Size</h3>${chips("size", SIZES[room].map((z, i) => [String(i), z.label]), String(SIZES[room].findIndex(z => z.w === ds.w && z.d === ds.d && z.layout === ds.layout)))}
        ${room === "bath" ? chips("layout", [["tub", W.layouts.tub], ["shower", W.layouts.shower]], ds.layout) : ""}
        <div class="field"><label>Wide × deep</label><div class="sizes" style="grid-template-columns:1fr 1fr"><div><input id="sh-w" type="number" min="30" max="96" step="1" value="${ds.w}" ${tub ? "disabled" : ""}><small>along the wall (in)</small></div><div><input id="sh-d" type="number" min="30" max="60" step="1" value="${ds.d}" ${tub ? "disabled" : ""}><small>out from it (in)</small></div></div></div>
        <div class="field"><label>Against the</label><select id="sh-back">${sides.map(([v, l]) => `<option value="${v}"${v === ds.back ? " selected" : ""}>${l}</option>`).join("")}</select></div>
        ${chips("wetEnd", [["left", W.wetEnd.left], ["right", W.wetEnd.right]], ds.wetEnd)}
        <h3>Glass</h3>${chips("glass", Object.entries(W.glass), ds.glass, v => tub && v === "hinged")}
        ${ds.glass === "none" ? "" : `<input id="sh-glass" type="range" min="0" max="${ds.w}" step="0.5" value="${ds.glassIn}">`}
        <h3>Water</h3>${chips("rain", [["1", W.outlets.rain]], ds.water.rain ? "1" : "")}${chips("hand", [["1", W.outlets.hand]], ds.water.hand ? "1" : "")}
        ${chips("sprays", [["0", "No sprays"], ["2", "2 body sprays"], ["4", "4 body sprays"]], String(ds.water.sprays))}${chips("together", [["1", W.together.all], ["0", W.together.one]], ds.water.together ? "1" : "0")}
        <div class="sh-facts"><span class="k">Water</span><span>${gpm(d.water.peak)}${ds.water.together ? "" : " (one at a time)"} from ${d.water.outlets} outlet${d.water.outlets === 1 ? "" : "s"}</span><span class="k">Trap</span><span>${d.water.trapIn ? inch(d.water.trapIn) : "plumber sizes it"}</span><span class="k">Fall</span><span>${g.tub ? "in the tub" : `${inch(d.fall.fall)} over ${inch(d.fall.run)}`}</span><span class="k">Splash</span><span>${d.splash.doorShut ? "door shut: stays in" : `${(d.splash.share * 100).toFixed(1)}% out · ${SPLASH_LABEL}`}</span></div>
        <h3>Drain and floor</h3>${chips("drain", Object.entries(W.drains), ds.drain, () => tub)}${chips("threshold", Object.entries(W.thresholds), ds.threshold, () => tub)}
        <h3>Seat and niche</h3>${chips("bench", Object.entries(W.benches), ds.bench, v => tub && v !== "none")}${chips("niche", Object.entries(W.niches), ds.niche)}
        <h3>Finishes</h3>
        <div class="swatches">${NAMES.map(([id, name]) => `<button class="swatch${id === ds.finish.wall ? " on" : ""}" data-wall="${id}"><i style="background:${GLAZE[ds.finish.colour ?? ""] && id === ds.finish.wall ? GLAZE[ds.finish.colour!] : color(id)}"></i>${esc(name)}</button>`).join("")}</div>
        ${chips("tile", Object.entries(W.tiles), ds.finish.tile)}${chips("colour", Object.entries(W.colours), ds.finish.colour ?? "natural")}${chips("grout", Object.entries(W.grouts), ds.finish.grout)}
        ${tub ? "" : `<div class="field"><label>Floor</label><select id="sh-floor">${NAMES.map(([id, name]) => `<option value="${id}"${id === ds.finish.floor ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></div>`}
        ${chips("metal", Object.entries(W.metals), ds.finish.metal)}
        <h3>Compare</h3>
        <div class="btns"><button class="btn" id="sh-pin">${aFor ? "Pin this as A again" : "Pin this as A"}</button>${aFor ? `<button class="btn${compare.on ? " primary" : ""}" id="sh-wipe">${compare.on ? "Stop the wipe" : "Wipe A | B in the view"}</button>` : ""}</div>
        ${aFor ? `<p class="small muted">${diff.length ? `B changes: ${esc(diff.join(" · "))}` : "A and B are the same so far: change something."}</p>` : `<p class="small muted">Pin a version, change things, then wipe between them in the view.</p>`}
        <h3>Rough price</h3>
        <p class="price"><b>${kit != null ? `About ${money(kit)}` : `${money(rough.low)}–${money(rough.high)}`}</b> <span class="tag warn">rough</span>${kit != null ? `<br><span class="small muted">${money(rough.low)}–${money(rough.high)}</span>` : ""}</p>
        <ul class="issues small">${rough.lines.map(l => `<li>${esc(l.what)} · ${money(l.low)}–${money(l.high)}</li>`).join("")}</ul>
        <p class="small muted">${esc(W.priceNote)} Never on the Shower sheet.</p>
        <p class="small muted">${esc(W.assumptions)} ${esc(CODE_NOTE)}</p>
      </div></div>`;
    wire(P, ds, d, s);
  }

  function diffs(a: ShowerDesign, b: ShowerDesign): string[] {
    const out: string[] = [];
    if (a.w !== b.w || a.d !== b.d) out.push(`${inch(b.w)} × ${inch(b.d)}`);
    if (a.layout !== b.layout) out.push(W.layouts[b.layout].toLowerCase());
    if (a.glass !== b.glass || a.glassIn !== b.glassIn) out.push(`${W.glass[b.glass].toLowerCase()}${b.glass === "none" ? "" : ` ${inch(b.glassIn)}`}`);
    if (JSON.stringify(a.water) !== JSON.stringify(b.water)) out.push("water");
    for (const k of ["drain", "bench", "niche", "threshold"] as const) if (a[k] !== b[k]) out.push(({ drain: W.drains, bench: W.benches, niche: W.niches, threshold: W.thresholds } as any)[k][b[k]].toLowerCase());
    if (JSON.stringify(a.finish) !== JSON.stringify(b.finish)) out.push("finishes");
    return out;
  }

  function wire(P: HTMLElement, ds: ShowerDesign, d: Derived, s: RoomSite) {
    const set = (patch: Partial<ShowerDesign>, done = "") => change({ ...ds, ...patch }, done);
    P.querySelectorAll<HTMLButtonElement>("[data-k]").forEach(b => b.onclick = () => {
      const k = b.dataset.k!, v = b.dataset.v!;
      if (k === "room") { room = v as RoomKey; refused = []; persist(); if (compare.on) setCompare(false); refresh3d(); ctx.renderPanel(); return; }
      if (k === "size") { const z = SIZES[room][Number(v)]; set({ w: z.w, d: z.d, layout: z.layout, glassIn: Math.min(ds.glassIn + (z.w - ds.w), z.w - T.entryMin - (z.layout === "tub" ? 4 : 8)), ...(z.layout === "tub" ? { bench: "none", glass: ds.glass === "hinged" ? "fixed" : ds.glass } as Partial<ShowerDesign> : {}) }); return; }
      if (k === "layout") { const tubSize = v === "tub" ? { w: 60, d: 30, bench: "none" as const, glass: ds.glass === "hinged" ? "fixed" as const : ds.glass } : { d: Math.max(ds.d, 34) }; set({ layout: v as any, ...tubSize }); return; }
      if (k === "glass") { set({ glass: v as any, glassIn: v === "hinged" ? Math.max(0, ds.w - 30) : v === "slider" ? Math.round(ds.w / 2) : Math.max(T.glassMin, Math.min(ds.glassIn || 30, ds.w - T.entryMin)) }); return; }
      if (k === "rain" || k === "hand") { set({ water: { ...ds.water, [k]: !ds.water[k] } }); return; }
      if (k === "sprays") { set({ water: { ...ds.water, sprays: Number(v) as 0 | 2 | 4 } }); return; }
      if (k === "together") { set({ water: { ...ds.water, together: v === "1" } }); return; }
      if (["tile", "grout", "metal", "colour"].includes(k)) { set({ finish: { ...ds.finish, [k]: v } }); return; }
      set({ [k]: v } as any);
    });
    P.querySelectorAll<HTMLElement>("[data-wall]").forEach(b => b.onclick = () => set({ finish: { ...ds.finish, wall: b.dataset.wall! } }));
    const num = (id: string, key: "w" | "d") => { const el = P.querySelector<HTMLInputElement>(id); if (el) el.onchange = () => set({ [key]: Math.round(Number(el.value) || ds[key]) } as any); };
    num("#sh-w", "w"); num("#sh-d", "d");
    const back = P.querySelector<HTMLSelectElement>("#sh-back"); if (back) back.onchange = () => set({ back: back.value as any });
    const floor = P.querySelector<HTMLSelectElement>("#sh-floor"); if (floor) floor.onchange = () => set({ finish: { ...ds.finish, floor: floor.value } });
    const slider = P.querySelector<HTMLInputElement>("#sh-glass");
    if (slider) { slider.oninput = () => { if (!drag) startDrag(); dragTo(ds.w - Number(slider.value)); }; slider.onchange = () => endDrag(); }
    // The gold edge in the plan.
    const svg = P.querySelector<SVGSVGElement>("#sh-plan");
    svg?.querySelectorAll<SVGElement>("[data-handle]").forEach(h => h.addEventListener("pointerdown", e => {
      startDrag(); h.setPointerCapture(e.pointerId); e.preventDefault();
      const toLocal = (ev: PointerEvent) => { const m = svg.getScreenCTM()!.inverse(), p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); return p.x; };
      const move = (ev: PointerEvent) => dragTo(toLocal(ev));
      const up = () => { h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); endDrag(); };
      h.addEventListener("pointermove", move); h.addEventListener("pointerup", up);
    }));
    document.getElementById("sh-put")?.addEventListener("click", put);
    document.getElementById("sh-out")?.addEventListener("click", () => { designs[room] = current(room); persist(); ctx.land(removeShower(house, room), `The shower is out of the house. ${room === "bath" ? "" : ""}Undo puts it back.`); });
    document.getElementById("sh-look")?.addEventListener("click", () => lookAt(d));
    document.getElementById("sh-walk")?.addEventListener("click", () => { const r = house.rooms().find(x => x.name === s.name); if (r) ctx.walkInto(r.id); });
    document.getElementById("sh-sheet")?.addEventListener("click", () => openSheet(ds, d, s));
    document.getElementById("sh-pin")?.addEventListener("click", () => { compare.a = clone(ds); ctx.say("ok", "Pinned as A", `<div>${esc(W.rooms[room])}: ${esc(inch(ds.w))} × ${esc(inch(ds.d))}, ${esc(W.glass[ds.glass].toLowerCase())}. Change things, then wipe.</div>`); if (compare.on) refresh3d(); ctx.renderPanel(); });
    document.getElementById("sh-wipe")?.addEventListener("click", () => { setCompare(!compare.on); if (compare.on) lookAt(d); ctx.renderPanel(); });
  }

  /** Stand back from the shower, a little above eye height, looking at it through the way in. */
  function lookAt(d: Derived) {
    viewer.setGameWalk?.(false);
    // From the far side of the room, up near the ceiling: the whole shower, its glass and the floor in front.
    const g = d.geo, f = d.frame, mid = f.toPlan(g.w / 2, g.d * 0.45), eye = f.toPlan(g.w * 0.25, Math.min(f.across - 6, g.d + 66));
    const c = viewer.controls; if (!c) return;
    void c.setLookAt(eye.x, 2.15, -eye.y, mid.x, 0.95, -mid.y, true);
  }

  function openSheet(ds: ShowerDesign, d: Derived, s: RoomSite) {
    let html: string;
    try { html = sheetHtml(sheetData(ds, d, s, finishName)); } catch (e) { ctx.say("no", "No sheet", `<div>${esc((e as Error).message)}</div>`); return; }
    const C = document.getElementById("compare")!;
    C.innerHTML = `<div class="sheet-bar"><button class="btn primary" id="sh-save">Save the sheet</button><button class="btn" id="sh-print">Print</button><button class="btn" id="sh-close">Close</button></div><div class="sheet"><iframe id="sh-frame" title="Shower sheet"></iframe></div>`;
    C.classList.add("on");
    (document.getElementById("sh-frame") as HTMLIFrameElement).srcdoc = html;
    document.getElementById("sh-close")!.onclick = () => C.classList.remove("on");
    document.getElementById("sh-print")!.onclick = () => (document.getElementById("sh-frame") as HTMLIFrameElement).contentWindow?.print();
    document.getElementById("sh-save")!.onclick = () => {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" })); a.download = `519-chester-shower-sheet-${ds.room}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  house.on(() => { if (!drag) refresh3d(); });
  // Opening or leaving the tab shows or hides the working design and its water.
  document.getElementById("tabs")?.addEventListener("click", () => setTimeout(() => { if (!ctx.isOn()) { document.getElementById("panel")?.classList.remove("shower"); if (compare.on) setCompare(false); } refresh3d(); }, 0));
  ctx.redraw(); refresh3d();
  return {
    render,
    marks: Object.values(MARK),
  };
}

/** The house as the viewer draws it: without the shower parts (their own drawing stands in). */
function hideShowers(state: ModelState): ModelState {
  const els = state.elements as any, marks = new Set(Object.values(MARK));
  const ids = Object.keys(els).filter(id => els[id]?.kind === "part" && marks.has(els[id].mark)); if (!ids.length) return state;
  const elements = { ...els }; for (const id of ids) delete elements[id];
  return { ...state, elements } as ModelState;
}
