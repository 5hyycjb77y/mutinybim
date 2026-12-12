// The Circuits tab: Mike in the house with his phone, mapping the existing electrical one breaker at a time, then
// asking what it can take. The sums live in ./circuits.ts (pure, tested); this file draws and listens.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server.browser";
import { Button, themeStyleSheet } from "@permitzip/bim-ui";
import type { House, Point } from "./house";
import { planSvg } from "./plan";
import { LaundryCard } from "./laundry-card";
import { LAUNDRY_DEFAULTS, type LaundryInputs } from "./laundry-planner";
import { saveBlob } from "./store";
import { panelScheme } from "./panel-scheme";
import {
  DESIGN_CHECK, KINDS, STORAGE_KEY, breakerMappingCoverage, circuitGrouping, circuitReport, recordObservation, findLaundry, houseLoad, kw, newId, parseMap, seedMap, spacesFree, spacesUsed, stampMap, whatIf,
  type Breaker, type BreakerKind, type CircuitMap, type Device, type Kind, type WhatIf,
} from "./circuits";

const esc = (s: string) => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
type View = "panel" | "flip" | "results" | "whatif" | "load" | "laundry";
let laundry: LaundryInputs = { ...LAUNDRY_DEFAULTS };
// Keep manual planner assumptions separate in each design. No breaker mapping is inferred from a note.
const laundryChoices = new Map<string, LaundryInputs>();
let laundryKey = "";
export interface CircuitsHost { design?: import("./schemes").Scheme; house: House; say: (kind: "ok" | "no" | "warn", head: string, body?: string) => void; tellMike: (prefill: string) => void }

let map: CircuitMap | null = null;
let view: View = "panel";
let flipping: string | null = null;
let zoom = "";                       // a room name, or the whole house
let adding: { at: Point; room: string } | null = null;
let openCircuit: string | null = null;
let wi: { kind: Kind; room: string; watts?: number; replaces?: string; result?: WhatIf } | null = null;

const livingArea = (h: House) => h.rooms().filter(r => !/garage/i.test(r.name)).reduce((a, r) => a + r.area, 0);
export function circuitsMap(h: House): CircuitMap {
  if (map) return map;
  try { const t = localStorage.getItem(STORAGE_KEY); if (t) map = parseMap(t); } catch { /* start fresh */ }
  map ??= seedMap(h.rooms(), livingArea(h));
  return map;
}
export function setCircuitsMap(m: CircuitMap) { map = m; keep(); }
const mapListeners = new Set<() => void>();
export function onCircuitMapChange(fn: () => void) {
  mapListeners.add(fn);
  return () => { mapListeners.delete(fn); };
}
function keep() {
  if (!map) return;
  map = stampMap(map);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* full or private: export instead */ }
  mapListeners.forEach(fn => fn());
}

const shortLocalDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date) : "Date unavailable";
};
const nameOf = (d: Device) => d.label ?? KINDS[d.kind].label;
const bName = (b: Breaker) => `${b.slot}${b.poles === 2 ? `/${b.slot + 2}` : ""} · ${b.amps} A${b.poles === 2 ? " 2-pole" : ""}${b.label ? ` · ${b.label}` : ""}`;
const pctTag = (p: number) => `<span class="tag ${p > 1 ? "no" : p > 0.8 ? "warn" : ""}">${Math.round(p * 100)} %</span>`;
const meter = (p: number) => `<div class="meter"><i style="width:${Math.min(100, p * 100).toFixed(0)}%;${p > 1 ? "background:var(--bad)" : p > 0.8 ? "background:var(--warn)" : "background:var(--good)"}"></i></div>`;
const kindOptions = (sel?: Kind, only?: Kind[]) => (only ?? Object.keys(KINDS) as Kind[]).map(k => `<option value="${k}"${k === sel ? " selected" : ""}>${esc(KINDS[k].label)}</option>`).join("");
const overlaps = (m: CircuitMap) => { const seen = new Map<number, Breaker>(), clash: string[] = []; for (const b of m.breakers) for (const s of b.poles === 2 ? [b.slot, b.slot + 2] : [b.slot]) { const o = seen.get(s); if (o && !(o.tandem && b.tandem)) clash.push(`${o.slot} and ${b.slot} both use space ${s}`); seen.set(s, b); } return clash; };

export function renderCircuits(P: HTMLElement, host: CircuitsHost) {
  const m = circuitsMap(host.house), h = host.house, scheme = panelScheme(P);
  const key = host.design?.name ?? "";
  if (key !== laundryKey) {
    laundryChoices.set(laundryKey, laundry);
    laundryKey = key;
    laundry = laundryChoices.get(key) ?? {
      ...LAUNDRY_DEFAULTS, layout: host.design?.edits[6].value === "Stacked" ? "stacked" : "side-by-side",
    };
  }
  const tabs: [View, string][] = [["panel", "Panel"], ["flip", "Map breakers"], ["results", "Circuits"], ["whatif", "What if"], ["laundry", "Laundry"], ["load", "House load"]];
  const lastLaundryField = P.ownerDocument.activeElement?.getAttribute("data-laundry");
  const lastObservation = P.ownerDocument.activeElement?.getAttribute("data-observation-key");
  let body = "";
  if (view === "panel") body = panelView(m);
  else if (view === "flip") body = flipView(m, h, scheme);
  else if (view === "results") body = resultsView(m);
  else if (view === "whatif") body = whatIfView(m, h);
  else if (view === "laundry") body = `<div class="laundry-planner" data-mutiny-scheme="${scheme}">
    <style>${themeStyleSheet({ selector: ".laundry-planner" })}
      .laundry-planner { color: var(--mutiny-text); font-family: var(--mutiny-font-body); }
      .laundry-planner [data-slot=card] { padding: 0.75rem; border: 1px solid var(--mutiny-border); border-radius: var(--mutiny-radius); background: var(--mutiny-panel); }
      .laundry-planner h3, .laundry-planner [data-slot=card-title] { color: var(--mutiny-text); font-family: var(--mutiny-font-heading); }
      .laundry-planner [data-slot=field] { display: grid; gap: 0.2rem; }
      .laundry-planner [data-slot=input], .laundry-planner [data-slot=native-select] { font: inherit; color: var(--mutiny-text); background: var(--mutiny-field); border: 1px solid var(--mutiny-border); border-radius: var(--mutiny-radius); }
      .laundry-planner :focus-visible { outline: 2px solid var(--mutiny-focus-ring); }
    </style>${renderToStaticMarkup(createElement(LaundryCard, { map: m, room: findLaundry(h.rooms()).room, input: laundry }))}</div>`;
  else body = loadView(m);
  const mapped = m.devices.filter(d => circuitGrouping(m, d).basis === "observed").length;
  P.innerHTML = `<h2>Circuits</h2><p class="lede">${m.breakers.length} breakers · ${mapped} of ${m.devices.length} things mapped. <b>${esc(DESIGN_CHECK)}</b></p>
    ${host.design ? '<p class="small"><b>Design note</b> · ' + esc(host.design.edits[7].value) + '. Breaker assignment not proven.</p>' : ""}
    <div class="btns" id="c-tabs">${tabs.map(([v, l]) => `<button class="chip${v === view ? " on" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
    ${body}
    <h3>Keep the map</h3><div class="btns"><button class="btn" id="c-export">Save map to file</button><button class="btn" id="c-import">Open a map</button><button class="btn accent" id="c-tell">Send the map to Mike</button></div>
    <p class="small muted">Kept on this phone as you go. <button class="chip" id="c-reset">Start the map over</button></p>
    <input id="c-file" type="file" accept=".json,application/json" hidden>`;
  const redraw = () => renderCircuits(P, host);
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => P.querySelector(sel) as T | null;
  const all = <T extends HTMLElement = HTMLElement>(sel: string) => [...P.querySelectorAll<T>(sel)];
  const change = (fn: () => void) => { fn(); if (wi) delete wi.result; keep(); redraw(); };
  all("#c-tabs [data-v]").forEach(b => b.onclick = () => { view = b.dataset.v as View; adding = null; redraw(); });

  all<HTMLInputElement | HTMLSelectElement>("[data-laundry]").forEach(field => {
    if (lastLaundryField === field.dataset.laundry) field.focus({ preventScroll: true });
    field.onchange = () => {
      const key = field.dataset.laundry as keyof LaundryInputs;
      const number = key === "straightFt" || key === "elbows90" || key === "penaltyFt" || key === "maximumFt";
      laundry = { ...laundry, [key]: number ? (field as HTMLInputElement).valueAsNumber : field.value };
      redraw();
    };
  });

  // ---- panel ----
  all("[data-pf]").forEach(i => i.onchange = () => change(() => { (m.panel as any)[i.dataset.pf!] = i.dataset.num ? Number((i as HTMLInputElement).value) : (i as HTMLInputElement).value; }));
  q("#c-add-b")?.addEventListener("click", () => change(() => {
    const v = (id: string) => (q<HTMLInputElement>(`#${id}`)!).value;
    const b: Breaker = { id: newId("b"), slot: Number(v("nb-slot")) || 1, poles: Number(v("nb-poles")) === 2 ? 2 : 1, amps: Number(v("nb-amps")) || 15, label: v("nb-label").trim(), kind: v("nb-kind") as BreakerKind, ...(q<HTMLInputElement>("#nb-tandem")?.checked ? { tandem: true } : {}) };
    m.breakers.push(b); m.breakers.sort((a, c) => a.slot - c.slot);
    const clash = overlaps(m); if (clash.length) host.say("warn", "Two breakers in one space?", `<div>${esc(clash.join("; "))}. A 2-pole takes its number and the one two below it (1 and 3). Tandems: tick both.</div>`);
  }));
  all("[data-del-b]").forEach(x => x.onclick = () => change(() => { const id = x.dataset.delB!; m.breakers = m.breakers.filter(b => b.id !== id); for (const d of m.devices) if (d.breaker === id) d.breaker = null; m.observations = m.observations?.filter(o => o.breakerId !== id); }));
  all("[data-flip]").forEach(x => x.onclick = () => { flipping = x.dataset.flip!; view = "flip"; redraw(); });
  all("[data-bf]").forEach(i => i.onchange = () => change(() => { const b = m.breakers.find(x => x.id === i.dataset.b)!, f = i.dataset.bf!, el = i as HTMLInputElement; (b as any)[f] = f === "label" || f === "kind" ? el.value : f === "tandem" ? el.checked : Number(el.value); if (f === "poles") b.poles = Number(el.value) === 2 ? 2 : 1; }));

  // ---- flip ----
  q<HTMLSelectElement>("#c-flip-pick")?.addEventListener("change", e => { flipping = (e.target as HTMLSelectElement).value || null; adding = null; redraw(); });
  q<HTMLSelectElement>("#c-zoom")?.addEventListener("change", e => { zoom = (e.target as HTMLSelectElement).value; redraw(); });
  all("[data-observation-key]").forEach(el => {
    el.onclick = () => {
      const status = el.dataset.reading === "dead" ? "dead" : el.dataset.reading === "live" ? "live" : null;
      const breaker = flipping; if (!breaker) return;
      const deviceId = el.dataset.observationDevice!;
      const fromPlan = el.hasAttribute("data-map-from-plan");
      change(() => recordObservation(m, deviceId, breaker, status));
      if (fromPlan) all("[data-observation-key]").find(button => button.dataset.observationKey === `${deviceId}:dead`)?.focus({ preventScroll: true });
    };
    if (!el.hidden && el.dataset.observationKey === lastObservation) el.focus({ preventScroll: true });
  });
  all("[data-dev]").forEach(el => {
    const reveal = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      const row = all("[data-device-row]").find(item => item.dataset.deviceRow === el.dataset.dev);
      const action = row?.querySelector<HTMLButtonElement>("[data-map-from-plan]");
      if (!action) return;
      for (const button of all<HTMLButtonElement>("[data-map-from-plan]")) button.hidden = button !== action;
      row?.scrollIntoView({ block: "nearest" });
      action.focus({ preventScroll: true });
    };
    el.addEventListener("click", reveal);
    el.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") reveal(event);
    });
  });
  const svg = P.querySelector<SVGSVGElement>("#c-plan svg");
  if (svg && flipping) svg.addEventListener("click", e => {
    if ((e.target as Element).closest("[data-dev]")) return;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const ctm = svg.getScreenCTM(); if (!ctm) return; const loc = pt.matrixTransform(ctm.inverse());
    const at = { x: loc.x + Number(svg.dataset.x0), y: Number(svg.dataset.y1) - loc.y };
    adding = { at, room: h.roomAt(at)?.name ?? "Outside" }; redraw();
    setTimeout(() => q("#c-adding")?.scrollIntoView({ block: "nearest" }), 0);
  });
  q("#c-add-d")?.addEventListener("click", () => change(() => {
    const v = (id: string) => (q<HTMLInputElement>(`#${id}`)!).value;
    const d: Device = { id: newId("d"), kind: v("nd-kind") as Kind, room: v("nd-room"), at: adding!.at, heightIn: Number(v("nd-h")) || undefined, breaker: null, from: "field", ...(v("nd-label").trim() ? { label: v("nd-label").trim() } : {}), ...(q<HTMLInputElement>("#nd-gfci")?.checked ? { gfci: true } : {}) };
    m.devices.push(d); adding = null;
  }));
  q("#c-add-x")?.addEventListener("click", () => { adding = null; redraw(); });
  q("#c-flip-done")?.addEventListener("click", () => { openCircuit = flipping; flipping = null; view = "results"; redraw(); });

  // ---- results ----
  all("[data-open]").forEach(x => x.onclick = () => { openCircuit = openCircuit === x.dataset.open ? null : x.dataset.open!; redraw(); });
  all("[data-df]").forEach(i => i.onchange = () => change(() => {
    const d = m.devices.find(x => x.id === i.dataset.d)!, f = i.dataset.df!, el = i as HTMLInputElement;
    if (f === "watts" || f === "mca") { const n = Number(el.value); if (el.value === "" || !isFinite(n)) delete (d as any)[f]; else (d as any)[f] = n; }
    else if (f === "gfci" || f === "tslot" || f === "off") (d as any)[f] = el.checked;
    else if (f === "kind") d.kind = el.value as Kind;
    else (d as any)[f] = el.value;
  }));
  all("[data-unmap]").forEach(x => x.onclick = () => change(() => { m.devices.find(d => d.id === x.dataset.unmap)!.breaker = null; }));
  all("[data-del-d]").forEach(x => x.onclick = () => change(() => { m.devices = m.devices.filter(d => d.id !== x.dataset.delD); m.observations = m.observations?.filter(o => o.deviceId !== x.dataset.delD); }));

  // ---- what if ----
  const readWi = () => { wi = { kind: (q<HTMLSelectElement>("#w-kind")!.value as Kind), room: q<HTMLSelectElement>("#w-room")!.value, ...(q<HTMLInputElement>("#w-watts")!.value ? { watts: Number(q<HTMLInputElement>("#w-watts")!.value) } : {}), ...(q<HTMLSelectElement>("#w-rep")!.value ? { replaces: q<HTMLSelectElement>("#w-rep")!.value } : {}) }; };
  all("#w-kind, #w-room").forEach(x => x.addEventListener("change", () => { readWi(); wi!.watts = undefined; wi!.replaces = undefined; redraw(); }));
  q("#w-go")?.addEventListener("click", () => { readWi(); wi!.result = whatIf(m, wi!); redraw(); });
  all("[data-quick]").forEach(x => x.onclick = () => {
    const [kind, room, rep] = x.dataset.quick!.split("|"); const replaces = rep ? m.devices.find(d => d.room === room && d.kind === rep)?.id : undefined;
    wi = { kind: kind as Kind, room, ...(replaces ? { replaces } : {}) }; wi.result = whatIf(m, wi); redraw();
  });

  // ---- house load ----
  all("[data-hf]").forEach(i => i.onchange = () => change(() => { const el = i as HTMLInputElement, f = i.dataset.hf!; (m.house as any)[f] = el.type === "checkbox" ? el.checked : Number(el.value); }));

  // ---- keep ----
  q("#c-export")!.onclick = () => { keep(); saveBlob(new Blob([JSON.stringify(map)], { type: "application/json" }), `519-chester-circuits-${map!.savedAt.slice(0, 16).replace(/[T:]/g, "-")}.json`); };
  q("#c-import")!.onclick = () => q<HTMLInputElement>("#c-file")!.click();
  q<HTMLInputElement>("#c-file")!.onchange = async () => {
    const f = q<HTMLInputElement>("#c-file")!.files?.[0]; if (!f) return;
    try { setCircuitsMap(parseMap(await f.text())); host.say("ok", "Map opened", `<div>${esc(f.name)}</div>`); redraw(); }
    catch (e) { host.say("no", "Couldn't open that", `<div>${esc((e as Error).message)}</div>`); }
  };
  q("#c-tell")!.onclick = () => { keep(); const lm = houseLoad(map!); host.tellMike(`Circuit map: ${map!.breakers.length} breakers, ${map!.devices.filter(d => circuitGrouping(map!, d).basis === "observed").length} of ${map!.devices.length} things mapped. House load about ${lm.amps} A of ${lm.serviceA} A (design estimate).`); };
  q("#c-reset")!.onclick = () => { if (confirm("Start the circuit map over? Save it to a file first if you want to keep it.")) { map = seedMap(h.rooms(), livingArea(h)); keep(); flipping = null; redraw(); } };
}

function panelView(m: CircuitMap): string {
  const free = spacesFree(m), next = (() => { const used = new Set(m.breakers.flatMap(b => b.poles === 2 ? [b.slot, b.slot + 2] : [b.slot])); let s = 1; while (used.has(s)) s++; return s; })();
  const clash = overlaps(m);
  return `<div class="card"><div class="t">${esc(m.panel.make)}, ${m.panel.mainA} A main</div>
    <div class="small muted">${esc(m.panel.location)} · ${esc(m.panel.system)}</div><p class="small">${esc(m.panel.note)}</p>
    <div class="field"><label>Spaces</label><input type="number" inputmode="numeric" data-pf="spaces" data-num="1" value="${m.panel.spaces}"></div>
    <div class="field"><label>Service, A</label><input type="number" inputmode="numeric" data-pf="serviceA" data-num="1" value="${m.panel.serviceA}"></div>
    <div class="small">${spacesUsed(m)} spaces used · <b>${free} free</b></div></div>
    ${clash.length ? `<p class="small" style="color:var(--bad)">${esc(clash.join("; "))}</p>` : ""}
    <h3>Breakers, as the door says</h3>
    ${m.breakers.length ? `<div class="list">${m.breakers.map(b => { const r = circuitReport(m, b.id)!; return `<div class="card" style="margin:4px 0;padding:8px 10px">
      <div class="runhead"><b>${esc(bName(b))}</b><span>${r.count ? pctTag(r.pct) : `<span class="small muted">not mapped</span>`}</span></div>
      <div class="field"><label>Door label</label><input data-b="${b.id}" data-bf="label" value="${esc(b.label)}"></div>
      <div class="sizes"><div><input type="number" inputmode="numeric" data-b="${b.id}" data-bf="slot" value="${b.slot}"><small>number</small></div><div><select data-b="${b.id}" data-bf="amps">${[15, 20, 25, 30, 40, 50, 60].map(a => `<option${a === b.amps ? " selected" : ""}>${a}</option>`).join("")}</select><small>amps</small></div><div><select data-b="${b.id}" data-bf="poles"><option value="1"${b.poles === 1 ? " selected" : ""}>120 V</option><option value="2"${b.poles === 2 ? " selected" : ""}>240 V</option></select><small>poles</small></div></div>
      <div class="btns"><select data-b="${b.id}" data-bf="kind" class="chip">${(["standard", "gfci", "afci", "dual"] as BreakerKind[]).map(k => `<option value="${k}"${k === b.kind ? " selected" : ""}>${k === "standard" ? "plain breaker" : k === "dual" ? "AFCI + GFCI" : k.toUpperCase()}</option>`).join("")}</select>
      <button class="btn primary" data-flip="${b.id}">Map breaker</button><button class="chip" data-del-b="${b.id}">Remove</button></div></div>`; }).join("")}</div>` : `<p class="small muted">None yet. Open the panel door and add them top to bottom: left column odd (1, 3, 5…), right column even.</p>`}
    <h3>Add a breaker</h3>
    <div class="sizes"><div><input id="nb-slot" type="number" inputmode="numeric" value="${next}"><small>number</small></div><div><select id="nb-amps">${[15, 20, 25, 30, 40, 50, 60].map(a => `<option>${a}</option>`).join("")}</select><small>amps</small></div><div><select id="nb-poles"><option value="1">120 V</option><option value="2">240 V</option></select><small>1 or 2 pole</small></div></div>
    <div class="field"><label>Door label</label><input id="nb-label" placeholder="as written, e.g. KIT PLUGS"></div>
    <div class="field"><label>Kind</label><select id="nb-kind"><option value="standard">plain breaker</option><option value="gfci">GFCI (test button)</option><option value="afci">AFCI</option><option value="dual">AFCI + GFCI</option></select></div>
    <label class="small"><input type="checkbox" id="nb-tandem"> tandem (two in one space)</label>
    <div class="btns"><button class="btn primary" id="c-add-b">Add breaker</button></div>`;
}

function devicesSvg(m: CircuitMap, h: House): string {
  return planSvg(h, {
    labels: !zoom, ...(zoom ? { room: zoom } : {}),
    overlay: (X, Y) => m.devices.filter(d => d.at).map(d => {
      const group = circuitGrouping(m, d);
      const mine = flipping && group.breaker === flipping, other = group.breaker && !mine, r = zoom ? 0.2 : 0.26;
      const fill = mine ? "var(--accent)" : other ? "#9b8d78" : "#fffdf8", stroke = mine ? "#fff" : other ? "#fffdf8" : "var(--ink)";
      return `<g data-dev="${esc(d.id)}" role="button" tabindex="0" aria-label="Find ${esc(nameOf(d))} in device observations" style="cursor:pointer"><circle cx="${X(d.at!.x)}" cy="${Y(d.at!.y)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${r / 4}" opacity="${d.off ? 0.4 : 1}"/><circle cx="${X(d.at!.x)}" cy="${Y(d.at!.y)}" r="${r * 2.2}" fill="transparent"/><title>${esc(nameOf(d))}${group.breaker ? ` · breaker ${m.breakers.find(b => b.id === group.breaker)?.slot ?? "?"}` : " · not mapped"}</title></g>`;
    }).join("") + (adding ? `<circle cx="${X(adding.at.x)}" cy="${Y(adding.at.y)}" r="0.22" fill="none" stroke="var(--accent)" stroke-width="0.08" stroke-dasharray="0.1 0.06"/>` : ""),
  });
}

function flipView(m: CircuitMap, h: House, scheme: ReturnType<typeof panelScheme>): string {
  if (!m.breakers.length) return `<p class="small">Add the panel's breakers first (Panel).</p>`;
  const b = m.breakers.find(x => x.id === flipping);
  const rooms = h.rooms().filter(r => r.area > 1).map(r => r.name);
  const pick = `<div class="field"><label for="c-flip-pick">Breaker being mapped</label><select id="c-flip-pick"><option value="">pick one…</option>${m.breakers.map(x => `<option value="${x.id}"${x.id === flipping ? " selected" : ""}>${esc(bName(x))}</option>`).join("")}</select></div>`;
  if (!b) return `${pick}<p class="small">Pick the breaker for the electrician's observations. Blank means not checked.</p>`;
  const r = circuitReport(m, b.id)!;
  const visible = m.devices.filter(d => !zoom || d.room === zoom);
  return `${pick}
    <p><b>Recording observations for ${esc(bName(b))}.</b> Record only a confirmed change or a device observed still powered. Do not use this map to verify safe isolation. ${esc(DESIGN_CHECK)}</p>
    <div class="field"><label>Look at</label><select id="c-zoom"><option value="">the whole house</option>${rooms.map(n => `<option${n === zoom ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
    <div id="c-plan">${devicesSvg(m, h)}</div>
    ${adding ? `<div class="card" id="c-adding"><div class="t">Add something here</div>
      <div class="field"><label>What</label><select id="nd-kind">${kindOptions("receptacle")}</select></div>
      <div class="field"><label>Room</label><select id="nd-room">${[...rooms, "Outside"].map(n => `<option${n === adding!.room ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
      <div class="field"><label>Height, in</label><input id="nd-h" type="number" inputmode="numeric" placeholder="16 for a plug, 44 at a counter"></div>
      <div class="field"><label>Label</label><input id="nd-label" placeholder="optional"></div>
      <label class="small"><input type="checkbox" id="nd-gfci"> has GFCI (test/reset buttons)</label>
      <div class="btns"><button class="btn primary" id="c-add-d">Add device</button><button class="btn" id="c-add-x">Cancel</button></div></div>` : ""}
    <h3>Device observations</h3>
    <div class="c-observations" data-mutiny-scheme="${scheme}">
      <style>${themeStyleSheet({ selector: ".c-observations" })}
        .c-observations [data-slot=button] {
          padding: 0 0.55rem; font-family: var(--mutiny-font-body);
          color: var(--mutiny-text); background: var(--mutiny-panel);
          border: 1px solid var(--mutiny-border); border-radius: var(--mutiny-radius);
        }
        .c-observations [aria-pressed=true] {
          color: var(--mutiny-accent-foreground); background: var(--mutiny-accent);
        }
        .c-observations [data-map-from-plan][hidden] { display: none; }
        .c-observations [data-slot=button]:focus-visible { outline: 2px solid var(--mutiny-focus-ring); }
      </style>
      <ul aria-label="Device observations">${visible.map(d => observationRow(m, b.id, d)).join("")}</ul>
    </div>
    <p class="small">${r.count} on this breaker: ${r.rooms.map(esc).join(", ") || "nothing yet"} · ${kw(r.watts)} ${r.count ? pctTag(r.pct) : ""}</p>
    <div class="btns"><button class="btn primary" id="c-flip-done">Done recording</button></div>`;
}

function observationRow(m: CircuitMap, breakerId: string, d: Device): string {
  const group = circuitGrouping(m, d);
  const readings = (m.observations ?? []).filter(o => o.deviceId === d.id && o.breakerId === breakerId);
  const observation = readings.at(-1);
  const slot = (id: string | null) => id ? String(m.breakers.find(b => b.id === id)?.slot ?? "unknown") : "none";
  const controls = (["dead", "live", "unset"] as const).map(reading => renderToStaticMarkup(createElement(Button, {
    type: "button", variant: "outline",
    style: { minHeight: 44, minWidth: 60 },
    "aria-label": `${nameOf(d)}: ${reading === "dead" ? "lost power" : reading === "live" ? "still powered" : "not checked"}`,
    "aria-pressed": (observation?.reading ?? "unset") === reading,
    ...{ "data-reading": reading, "data-observation-device": d.id, "data-observation-key": `${d.id}:${reading}` },
  }, reading === "dead" ? "Lost power" : reading === "live" ? "Still powered" : "Not checked"))).join("");
  const fromPlan = renderToStaticMarkup(createElement(Button, {
    type: "button", variant: "outline", hidden: true, style: { minHeight: 44 },
    ...{ "data-map-from-plan": "", "data-reading": "dead", "data-observation-device": d.id, "data-observation-key": `${d.id}:map-from-plan` },
  }, "Map to the breaker that's off"));
  return `<li data-device-row="${esc(d.id)}"><b>${esc(nameOf(d))}</b> · ${esc(d.room)}
    <div>Assumed: ${slot(group.guessed)} · Observed: ${group.basis === "conflict" ? "conflict, recheck" : group.basis === "observed" ? slot(group.breaker) : "not assigned"}</div>
    <div class="btns">${controls}${fromPlan}</div>
    ${observation ? `<div class="small" aria-live="polite">${observation.reading === "dead" ? "Lost power" : "Still powered"} · <time datetime="${esc(observation.observedAt)}">${esc(shortLocalDate(observation.observedAt))}</time></div>` : ""}</li>`;
}

function deviceRow(d: Device): string {
  const counter = d.kind === "counter", outlet = d.kind === "receptacle" || counter, heat = d.kind === "heat-pump";
  return `<li><b>${esc(nameOf(d))}</b> <span class="muted">· ${esc(d.room)}${d.off ? " · off" : ""}</span>${d.note ? `<div class="small muted">${esc(d.note)}</div>` : ""}
    <div class="sizes" style="grid-template-columns:1fr 1fr;margin-top:4px"><div><input type="number" inputmode="numeric" data-d="${d.id}" data-df="watts" value="${d.watts ?? ""}" placeholder="${KINDS[d.kind].watts} typ."><small>watts (nameplate)</small></div>${heat ? `<div><input type="number" inputmode="numeric" data-d="${d.id}" data-df="mca" value="${d.mca ?? ""}" placeholder="read it"><small>nameplate MCA, A</small></div>` : `<div><select data-d="${d.id}" data-df="kind">${kindOptions(d.kind)}</select><small>what it is</small></div>`}</div>
    <div class="btns" style="margin:4px 0">${outlet ? `<label class="small"><input type="checkbox" data-d="${d.id}" data-df="gfci"${d.gfci ? " checked" : ""}> GFCI</label>` : ""}${counter ? `<label class="small"><input type="checkbox" data-d="${d.id}" data-df="tslot"${d.tslot ? " checked" : ""}> 20 A T-slot</label>` : ""}<label class="small"><input type="checkbox" data-d="${d.id}" data-df="off"${d.off ? " checked" : ""}> not in use</label>
    ${d.breaker ? `<button class="chip" data-unmap="${d.id}">Clear assumption</button>` : ""}${d.from === "field" ? `<button class="chip" data-del-d="${d.id}">Delete</button>` : ""}</div></li>`;
}

function resultsView(m: CircuitMap): string {
  const unmapped = m.devices.filter(d => !circuitGrouping(m, d).breaker);
  const cards = m.breakers.map(b => {
    const r = circuitReport(m, b.id)!, open = openCircuit === b.id;
    return `<div class="card"><div class="runhead"><span class="t">${esc(bName(b))}</span>${r.count ? pctTag(r.pct) : ""}</div>
      ${r.count ? `${meter(r.pct)}<div class="small">${r.count} thing${r.count === 1 ? "" : "s"} · ${esc(r.rooms.join(", "))} · ${kw(r.watts)} · ${r.amps} A of ${b.amps} A · ${r.marginW} W left under 80 %</div>` : ""}
      ${r.flags.length ? `<ul class="issues">${r.flags.map(f => `<li class="${f.level === "over" ? "error" : ""}"><b>${f.level === "over" ? "Over" : f.level === "check" ? "Check" : "Note"}</b> · ${esc(f.words)}</li>`).join("")}</ul>` : ""}
      ${r.count ? `<div class="btns"><button class="chip" data-open="${b.id}">${open ? "Hide" : "What's on it"}</button><button class="chip" data-flip="${b.id}">Map again</button></div>` : `<div class="btns"><button class="chip" data-flip="${b.id}">Map breaker</button></div>`}
      ${open ? `<ul class="issues">${r.devices.map(deviceRow).join("")}</ul>` : ""}</div>`;
  }).join("");
  return `${cards || `<p class="small muted">No breakers yet.</p>`}
    <p class="small muted">Loads use observed assignments where unambiguous. Assumed assignments are provisional; conflicts are excluded from circuit totals. Load per thing: the nameplate if you type it, else a typical figure. % is of the breaker if everything ran at once; 80 % is the planning line. ${esc(DESIGN_CHECK)}</p>
    <h3>Not mapped yet (${unmapped.length})</h3><ul class="issues">${unmapped.map(deviceRow).join("")}</ul>`;
}

const QUICK: [string, string][] = [["dryer-hp-240", "Heat-pump dryer, 240 V (swap)"], ["dryer-hp-120", "Heat-pump dryer, 120 V (swap)"], ["dryer", "Electric dryer, 30 A"], ["receptacle", "New laundry receptacle"], ["washer", "Washer on its own circuit"]];
const WI_KINDS: Kind[] = ["receptacle", "counter", "light", "fan", "washer", "dryer", "dryer-hp-240", "dryer-hp-120", "dishwasher", "microwave", "ev-charger", "heat-pump", "baseboard", "freezer", "other"];
function whatIfView(m: CircuitMap, h: House): string {
  const laundry = findLaundry(h.rooms());
  const rooms = [...h.rooms().filter(r => r.area > 1).map(r => r.name), "Outside"];
  const w = wi ?? { kind: "dryer-hp-240" as Kind, room: laundry.room ?? rooms[0] };
  const inRoom = m.devices.filter(d => d.room === w.room && !d.off);
  const res = wi?.result;
  return `<p class="small">${esc(laundry.words)} New laundry electrical went in with the Oct 2026 heat-pump job: map those breakers first.</p>
    <h3>The laundry</h3>
    <p class="small">Breaker observations do not establish suitable wiring, available panel positions, or service capacity. Treat the figures below as planning estimates and bring the nameplate and panel details to your electrician.</p><div class="btns">${QUICK.map(([k, l]) => `<button class="chip" data-quick="${k}|${esc(laundry.room ?? "Laundry")}|${k.startsWith("dryer") ? "dryer" : ""}">${esc(l)}</button>`).join("")}</div>
    <h3>Anything, anywhere</h3>
    <div class="field"><label>Add</label><select id="w-kind">${kindOptions(w.kind, WI_KINDS)}</select></div>
    <div class="field"><label>In</label><select id="w-room">${rooms.map(n => `<option${n === w.room ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
    <div class="field"><label>Watts</label><input id="w-watts" type="number" inputmode="numeric" value="${w.watts ?? ""}" placeholder="${KINDS[w.kind].watts} typical"></div>
    <div class="field"><label>Replacing</label><select id="w-rep"><option value="">nothing</option>${inRoom.map(d => `<option value="${d.id}"${d.id === w.replaces ? " selected" : ""}>${esc(nameOf(d))}</option>`).join("")}</select></div>
    <div class="btns"><button class="btn primary" id="w-go">What would it take?</button></div>
    ${res ? `<div class="card"><div class="t">${esc(KINDS[res.kind].label)} in ${esc(wi!.room)}${wi!.replaces ? `<div class="small muted">replacing: ${esc(nameOf(m.devices.find(d => d.id === wi!.replaces)!))}</div>` : ""}</div>
      <div class="small muted">${kw(res.watts)} at ${KINDS[res.kind].volts} V</div>
      <ul class="issues">${planningWords(m, res).map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      ${!m.observations?.length && res.candidates.length > 1 ? `<h4>Other circuits</h4><ul class="issues">${res.candidates.slice(1, 4).map(c => `<li>Breaker ${c.breaker.slot} (${esc(c.breaker.label || "no label")}): ${Math.round(c.pctAfter * 100)} % after${c.ok ? "" : ", too full"}</li>`).join("")}</ul>` : ""}
      <h4>Service</h4>${meter(res.service.afterA / m.panel.serviceA)}<div class="small">${res.service.afterA} A of ${m.panel.serviceA} A after</div>
      <p class="stamp" style="color:var(--warn)">${esc(DESIGN_CHECK)}</p></div>` : ""}`;
}

function planningWords(m: CircuitMap, result: WhatIf): string[] {
  if (!m.observations?.length) return result.words;
  const { circuit, reuse, spaces } = result;
  return [
    ...(circuit ? [`Typical equipment input: ${circuit.poles === 2 ? "240 V" : "120 V"}${circuit.amps ? `, ${circuit.amps} A assumption` : ""}; verify the nameplate and installation requirements.`] : []),
    ...(reuse ? [`Breaker ${reuse.breaker.slot} is the current estimate's association. Reuse is not verified.`] : []),
    `Panel entries suggest ${spaces.free} unlisted spaces. Actual availability and branch-circuit suitability are not assessed.`,
    `Dwelling design estimate: ${result.service.beforeA} A before, ${result.service.afterA} A after. Available capacity is not assessed.`,
  ];
}

function loadView(m: CircuitMap): string {
  const l = houseLoad(m), hp = m.devices.find(d => d.kind === "heat-pump");
  const { mapped, listed } = breakerMappingCoverage(m);
  const allMapped = listed > 0 && mapped === listed;
  const margin = l.headroomA >= 0 ? `${l.headroomA} A to spare` : `${-l.headroomA} A over`;
  return `<div class="card"><div class="readout">About ${l.amps} A of ${l.serviceA} A</div>${meter(l.amps / l.serviceA)}
    <div class="small">${(l.watts / 1000).toFixed(1)} kW calculated load · CEC Rule 8-200(1)(a), single dwelling</div>
    <div class="small" data-load-margin>About ${margin} ${allMapped ? "in the design estimate" : "in the design estimate, from assumptions"}</div>
    <div class="small" data-breaker-coverage>${mapped} of ${listed} breakers mapped${allMapped ? " · All listed breakers mapped; load still estimated" : ""}</div>
    <ul class="issues">${l.lines.map(x => `<li><b style="color:var(--ink)">${esc(x.label)}: ${kw(x.watts)}</b><div class="small muted">${esc(x.how)}</div></li>`).join("")}</ul>
    ${l.note.map(n => `<p class="small" style="color:var(--warn)">${esc(n)}</p>`).join("")}
    <p class="stamp" style="color:var(--warn)">Design estimate. ${esc(DESIGN_CHECK)}</p></div>
    <p class="small">Breaker observations regroup the circuit estimates. They do not remove known devices from the dwelling estimate or establish spare service capacity.</p>
    <h3>What it assumes</h3>
    <div class="field"><label>Living area, m²</label><input type="number" inputmode="decimal" data-hf="livingM2" value="${m.house.livingM2}"></div>
    <div class="field"><label>Heat, W/m²</label><input type="number" inputmode="numeric" data-hf="heatWPerM2" value="${m.house.heatWPerM2}"></div>
    <label class="small"><input type="checkbox" data-hf="heatAllMapped"${m.house.heatAllMapped ? " checked" : ""}> every baseboard is mapped with its watts (stop estimating)</label><br>
    <label class="small"><input type="checkbox" data-hf="heatPumpInterlocked"${m.house.heatPumpInterlocked ? " checked" : ""}> heat pump and baseboards can't run together (interlocked)</label>
    <p class="small muted">With heat: the heat pump counts on top of the baseboards (both), unless an interlock keeps them from running together; only then does the larger alone count.</p>
    ${hp ? `<div class="field"><label>Heat pump MCA</label><input type="number" inputmode="decimal" data-d="${hp.id}" data-df="mca" value="${hp.mca ?? ""}" placeholder="off the outdoor unit's plate"></div>${hp.mocp ? `<p class="small muted">Breaker: ${hp.mocp} A max per maker; confirm the breaker on site. The ducted indoor units are fed from the outdoor unit: no circuit of their own.</p>` : ""}` : ""}
    <p class="small muted">Living area is the rooms' inside area, garage left out; the code measures outside walls, a little more, which changes nothing here until 180 m². The Aztec radiant panels were disconnected in Oct 2026 and count nothing.</p>`;
}

