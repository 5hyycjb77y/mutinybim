// The shower drawn: a plan (the back wall at the top, the wet end on the right, whatever way the room faces) and an
// elevation of the back wall. Pure SVG strings, used by the Shower tab and its sheet. Inches.
import { doorSwing, assumedSwitch, T, type Derived, type RoomSite, type ShowerDesign, type V2 } from "./shower";
import { inch } from "./words";

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const n = (v: number) => v.toFixed(2);
const ring = (r: V2[]) => r.map((p, i) => `${i ? "L" : "M"}${n(p.x)} ${n(p.y)}`).join("") + "Z";
const rect = (x0: number, y0: number, x1: number, y1: number, cls: string, extra = "") => `<rect x="${n(Math.min(x0, x1))}" y="${n(Math.min(y0, y1))}" width="${n(Math.abs(x1 - x0))}" height="${n(Math.abs(y1 - y0))}" class="${cls}"${extra}/>`;
const line = (a: V2, b: V2, cls: string, extra = "") => `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" class="${cls}"${extra}/>`;
const text = (p: V2, t: string, cls = "lbl", anchor = "middle") => `<text x="${n(p.x)}" y="${n(p.y)}" class="${cls}" text-anchor="${anchor}">${esc(t)}</text>`;

export const DRAW_CSS = `.sh{width:100%;height:auto;display:block;background:#fbf8f2;border-radius:10px;font-family:inherit}
.sh .room{fill:#f3ede2}.sh .wall{stroke:#3c352c;stroke-width:4.5;stroke-linecap:square}.sh .win{stroke:#7fb2d9;stroke-width:4.5}
.sh .pan{fill:#e6e9ea;stroke:#9aa2a6;stroke-width:.4}.sh .tub{fill:#fff;stroke:#9aa2a6;stroke-width:.8}.sh .curb,.sh .stub,.sh .seat{fill:#cfc6b8;stroke:#8d8373;stroke-width:.4}
.sh .stub{fill:#8d8373}.sh .niche{fill:#5a5148}.sh .glass{stroke:#4aa3df;stroke-width:1.4}.sh .leaf{stroke:#4aa3df;stroke-width:1.4;stroke-dasharray:3 1.5}
.sh .swing{fill:none;stroke:#9a8f80;stroke-width:.4;stroke-dasharray:2 1.5}.sh .swing.shower{stroke:#4aa3df}
.sh .step{fill:#56663a14;stroke:#56663a;stroke-width:.5;stroke-dasharray:2 1}.sh .step.warn{fill:#b07a1c1c;stroke:#b07a1c}
.sh .drain{fill:#2e2a25}.sh .fall{stroke:#7a7368;stroke-width:.35;marker-end:url(#ar)}.sh .rain{fill:#4aa3df22;stroke:#4aa3df;stroke-width:.4;stroke-dasharray:1.5 1}
.sh .spray{fill:#4aa3df}.sh .out{stroke:#e0683f;stroke-width:.35;opacity:.7}.sh .dev{fill:#a8342a}.sh .zone{fill:none;stroke:#a8342a;stroke-width:.35;stroke-dasharray:1.5 1}
.sh .dim{stroke:#23201b;stroke-width:.35}.sh .lbl{font-size:3.4px;fill:#5b5348}.sh .lbl.big{font-size:4.2px;font-weight:700;fill:#23201b}.sh .lbl.bad{fill:#a8342a;font-weight:700}
.sh .handle{fill:#d4a23a;stroke:#fff;stroke-width:.8;cursor:ew-resize}.sh .handle.bad{fill:#a8342a}.sh .grab{fill:transparent;cursor:ew-resize}
.sh .tile{fill:#ece6db}.sh .valve{fill:#8d8373}.sh .ceil{stroke:#9a8f80;stroke-width:.4;stroke-dasharray:2 1.5}.sh .glassel{fill:#4aa3df14;stroke:#4aa3df;stroke-width:.5}`;

/** The plan. `handle`: draw the gold glass edge she can drag; `bad`: that edge is where the house said no. */
export function showerPlanSvg(design: ShowerDesign, d: Derived, site: RoomSite, opts: { handle?: boolean; bad?: boolean; splash?: boolean; id?: string } = {}): string {
  const f = d.frame, g = d.geo;
  const room = [f.toLocal({ x: site.rect.x0, y: site.rect.y0 }), f.toLocal({ x: site.rect.x1, y: site.rect.y0 }), f.toLocal({ x: site.rect.x1, y: site.rect.y1 }), f.toLocal({ x: site.rect.x0, y: site.rect.y1 })];
  const xs = room.map(p => p.x), ys = room.map(p => p.y), pad = 9, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad + 6;
  let s = `<svg ${opts.id ? `id="${opts.id}" ` : ""}viewBox="${n(x0)} ${n(y0)} ${n(x1 - x0)} ${n(y1 - y0)}" xmlns="http://www.w3.org/2000/svg" class="sh"><defs><marker id="ar" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6z" fill="#7a7368"/></marker></defs>`;
  s += `<path d="${ring(room)}" class="room"/>`;
  for (let i = 0; i < 4; i++) s += line(room[i], room[(i + 1) % 4], "wall");
  for (const w of site.windows) { const c = f.toLocal(w.at), hw = w.width / 0.0254 / 2, horiz = Math.abs(c.y - Math.min(...ys)) < 6 || Math.abs(c.y - Math.max(...ys)) < 6; s += line(horiz ? { x: c.x - hw, y: c.y } : { x: c.x, y: c.y - hw }, horiz ? { x: c.x + hw, y: c.y } : { x: c.x, y: c.y + hw }, "win"); }
  // The step-out room, then the shower over it.
  const stepWarn = d.checks.some(c => c.level === "warn" && /step out/.test(c.text));
  s += rect(g.stepOut.x0, g.stepOut.y0, g.stepOut.x1, g.stepOut.y1, `step${stepWarn ? " warn" : ""}`);
  s += text({ x: (g.stepOut.x0 + g.stepOut.x1) / 2, y: g.stepOut.y1 - 2.5 }, "step out");
  s += g.tub ? `<rect x="0" y="0" width="${n(g.w)}" height="${n(g.d)}" rx="3" class="tub"/><rect x="3" y="3" width="${n(g.w - 6)}" height="${n(g.inside - 3)}" rx="6" class="pan"/>` : rect(0, 0, g.w, g.inside, "pan");
  if (!g.tub && !g.curbless) s += rect(0, g.inside, g.w, g.d, "curb");
  if (g.stub) s += rect(g.stub.x0, g.stub.y0, g.stub.x1, g.stub.y1, "stub");
  if (g.bench) s += `<path d="${ring(g.bench.ring)}" class="seat"/>${text({ x: g.bench.ring.reduce((a, p) => a + p.x, 0) / g.bench.ring.length, y: g.bench.ring.reduce((a, p) => a + p.y, 0) / g.bench.ring.length + 1 }, "seat")}`;
  if (g.niche) s += g.niche.wall === "back" ? rect(g.niche.at, -3.5, g.niche.at + g.niche.w, -0.3, "niche") : rect(g.w + 0.3, g.niche.at, g.w + 3.5, g.niche.at + g.niche.w, "niche");
  // Drain and its fall.
  if (g.drain.kind === "point") {
    const c = g.drain.at;
    if (!g.tub) for (const [cx, cy] of [[0, 0], [g.w, 0], [0, g.inside], [g.w, g.inside]]) { const k = 0.82; s += line({ x: cx, y: cy }, { x: cx + (c.x - cx) * k, y: cy + (c.y - cy) * k }, "fall"); }
    s += `<circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(g.drain.r)}" class="drain"/>`;
  } else { const r = g.drain.rect; s += rect(r.x0, r.y0, r.x1, r.y1, "drain"); }
  // Water.
  for (const o of g.outlets) {
    if (o.kind === "rain") s += `<circle cx="${n(o.at[0])}" cy="${n(o.at[1])}" r="5" class="rain"/>`;
    else s += `<circle cx="${n(o.at[0] - 0.6)}" cy="${n(o.at[1])}" r="${o.kind === "hand" ? 1.4 : 0.9}" class="spray"/>`;
  }
  if (opts.splash !== false) for (const l of d.splash.lines.filter(x => x.out).slice(0, 40)) { const p = l.pts; s += line({ x: p[p.length - 6] ?? p[0], y: p[p.length - 5] ?? p[1] }, { x: p[p.length - 3], y: p[p.length - 2] }, "out"); }
  // Glass, its swing, the way in.
  for (const p of g.panels) s += line({ x: Math.max(0, p.x0), y: g.front + (p.kind === "leaf" && design.glass === "slider" ? 0.8 : 0) }, { x: Math.min(g.w, p.x1), y: g.front + (p.kind === "leaf" && design.glass === "slider" ? 0.8 : 0) }, p.kind === "leaf" ? "leaf" : "glass");
  if (g.leaf) s += `<path d="M${n(g.leaf.hinge + g.leaf.width)} ${n(g.front)} A${n(g.leaf.width)} ${n(g.leaf.width)} 0 0 1 ${n(g.leaf.hinge)} ${n(g.front + g.leaf.width)}" class="swing shower"/>`;
  const ey = g.d + 3.2;
  s += line({ x: g.entry[0], y: ey }, { x: g.entry[1], y: ey }, "dim") + line({ x: g.entry[0], y: ey - 1.5 }, { x: g.entry[0], y: ey + 1.5 }, "dim") + line({ x: g.entry[1], y: ey - 1.5 }, { x: g.entry[1], y: ey + 1.5 }, "dim");
  s += text({ x: (g.entry[0] + g.entry[1]) / 2, y: ey + 5 }, `way in ${inch(d.entryClear)}`, `lbl big${opts.bad ? " bad" : ""}`);
  // The bathroom door and the switch by it.
  for (const door of site.doors) {
    const sw = doorSwing(door, site, f), w = door.width / 0.0254, end = sw.ring[sw.ring.length - 1];
    s += `<path d="M${n(sw.hinge.x)} ${n(sw.hinge.y)}L${n(end.x)} ${n(end.y)}" class="swing"/><path d="${ring(sw.ring)}" class="swing"/>`;
    s += line(sw.hinge, sw.latch, "room", ` stroke="#f3ede2" stroke-width="5"`);
    void w;
  }
  const devices = site.devices.length ? site.devices : site.doors.map(dd => assumedSwitch(dd, site));
  for (const dv of devices) { const p = f.toLocal(dv.at); s += `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="1.4" class="dev"/>`; }
  s += text({ x: g.w / 2, y: -5 }, "back wall") + text({ x: g.w - 2, y: g.inside - 3 }, "wet end", "lbl", "end");
  s += text({ x: g.w / 2, y: g.inside / 2 - 7 }, `${inch(g.w)} × ${inch(g.d)}`, "lbl big");
  if (opts.handle && design.glass !== "none") {
    const hx = design.glass === "hinged" ? g.w - Math.max(0, design.glassIn) : g.w - design.glassIn;
    s += `<rect x="${n(hx - 5)}" y="${n(g.front - 7)}" width="10" height="14" class="grab" data-handle="1"/><circle cx="${n(hx)}" cy="${n(g.front)}" r="2.6" class="handle${opts.bad ? " bad" : ""}" data-handle="1"/>`;
  }
  return s + "</svg>";
}

/** The back wall, seen from inside the shower: tile, niche, seat, outlets, the glass in front, 8 ft ceiling. */
export function showerElevationSvg(design: ShowerDesign, d: Derived): string {
  const g = d.geo, x0 = (g.stub ? -T.stub : 0) - 8, x1 = g.w + 26, top = T.ceiling + 6, H = (z: number) => top - z;
  let s = `<svg viewBox="${n(x0)} 0 ${n(x1 - x0)} ${n(top + 10)}" xmlns="http://www.w3.org/2000/svg" class="sh">`;
  s += rect(0, H(80), g.w, H(0), "tile") + line({ x: x0 + 2, y: H(T.ceiling) }, { x: x1 - 2, y: H(T.ceiling) }, "ceil") + text({ x: x1 - 3, y: H(T.ceiling) - 1.5 }, "8 ft ceiling", "lbl", "end");
  s += line({ x: x0 + 2, y: H(0) }, { x: x1 - 2, y: H(0) }, "dim");
  if (g.stub) s += rect(-T.stub, H(T.ceiling - 1), 0, H(0), "stub");
  if (g.tub) s += rect(0, H(T.tubH), g.w, H(0), "tub");
  else if (!g.curbless) s += rect(0, H(T.curbH), g.w, H(0), "curb");
  if (g.bench && g.bench.kind !== "recessed") { const xs = g.bench.ring.map(p => p.x); s += rect(Math.min(...xs), H(g.bench.h), g.bench.kind === "corner" ? 16 : Math.max(...xs), H(0), "seat") + text({ x: 7.5, y: H(g.bench.h) - 1.5 }, `seat ${inch(g.bench.h)}`); }
  if (g.bench?.kind === "recessed") s += rect(-T.stub - 0.5, H(g.bench.h), 0, H(0), "niche");
  if (g.niche?.wall === "back") s += rect(g.niche.at, H(g.niche.z + g.niche.h), g.niche.at + g.niche.w, H(g.niche.z), "niche") + text({ x: g.niche.at + g.niche.w / 2, y: H(g.niche.z) + 4 }, `niche ${inch(g.niche.z)} up`);
  if (g.niche?.wall === "wet") s += rect(g.w - 1, H(g.niche.z + g.niche.h), g.w + 2, H(g.niche.z), "niche");
  // The wet wall: valve, sprays, handheld; the rain head on its arm.
  s += `<circle cx="${n(g.w - 0.5)}" cy="${n(H(40))}" r="2.2" class="valve"/>` + text({ x: g.w + 3, y: H(40) + 1 }, "valve 40 in", "lbl", "start");
  for (const o of g.outlets) {
    if (o.kind === "rain") s += line({ x: o.at[0], y: H(T.ceiling) }, { x: o.at[0], y: H(o.at[2]) }, "dim") + rect(o.at[0] - 5, H(o.at[2]) - 0.6, o.at[0] + 5, H(o.at[2]) + 0.6, "drain") + text({ x: o.at[0], y: H(o.at[2]) + 4.5 }, `rain head ${inch(o.at[2])}`);
    else s += `<circle cx="${n(g.w - 0.6)}" cy="${n(H(o.at[2]))}" r="${o.kind === "hand" ? 1.6 : 1}" class="spray"/>`;
  }
  if (design.water.hand) s += line({ x: g.w - 0.6, y: H(66) }, { x: g.w - 0.6, y: H(42) }, "glass");
  // The glass in front, drawn light.
  const lip = g.tub ? T.tubH : g.curbless ? 0 : T.curbH;
  for (const p of g.panels) s += rect(Math.max(0, p.x0), H(T.glassTop), Math.min(g.w, p.x1), H(lip), "glassel");
  if (g.panels.length) s += text({ x: 1.5, y: H(T.glassTop) + 4 }, `glass to ${inch(T.glassTop)}`, "lbl", "start");
  s += text({ x: g.w / 2, y: top + 7 }, `${inch(g.w)} wide · tile to 80 in`, "lbl big");
  return s + "</svg>";
}
