// The Shower sheet: one printable page with the plan, the back-wall elevation, every choice and every check, for the
// tile setter, the plumber and the glass shop. The rough price never goes on it: like the earlier configurator's decision sheet, a
// guard refuses any money field or dollar figure, and checks the finished page again before it leaves.
import { showerPlanSvg, showerElevationSvg, DRAW_CSS } from "./shower-draw";
import { MODELS, FLOW, T, type Derived, type RoomSite, type ShowerDesign } from "./shower";
import { SHOWER_WORDS as S, CODE_NOTE, SPLASH_LABEL, inch, gpm } from "./words";

export interface SheetData {
  title: string; room: string; made: string;
  choices: [string, string][];
  water: [string, string][];
  checks: { level: string; text: string }[];
  refusals: string[];
  notes: string[];
  plan: string; elevation: string;
}

/** Refuse anything that carries money: a field named for it, or a dollar figure anywhere. */
export function assertNoMoney(v: unknown, at = "sheet"): void {
  if (typeof v === "string") { if (/\$\s?\d|\bUSD\b|\bCAD\b/.test(v)) throw new Error(`The Shower sheet carries no prices: refused a dollar figure at ${at}.`); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => assertNoMoney(x, `${at}[${i}]`)); return; }
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
    if (/price|cost|budget|money|rough|quote|amount|allowance/i.test(k)) throw new Error(`The Shower sheet carries no prices: refused the "${k}" field.`);
    assertNoMoney(x, `${at}.${k}`);
  }
}

export function sheetData(design: ShowerDesign, d: Derived, site: RoomSite, finishName: (id: string) => string): SheetData {
  const g = d.geo, W = S;
  const choices: [string, string][] = [
    ["Room", site.name], ["Layout", W.layouts[design.layout]], ["Size", `${inch(g.w)} × ${inch(g.d)} (inside ${inch(g.w)} × ${inch(g.inside)})`],
    ["Against", `the ${({ n: "north", e: "east", s: "south", w: "west" } as const)[design.back]} wall, water on the ${design.wetEnd}`],
    ["Glass", design.glass === "none" ? W.glass.none : `${W.glass[design.glass]}, ${design.glass === "hinged" ? `${inch(g.w - design.glassIn)} door${design.glassIn ? ` beside ${inch(design.glassIn)} fixed` : ""}` : `${inch(design.glassIn)} fixed`}, ${inch(T.glassTop)} tall`],
    ["Way in", inch(d.entryClear)],
    ["Threshold", g.tub ? "Tub edge, 15 in" : W.thresholds[design.threshold]],
    ["Drain", g.tub ? "Tub drain" : W.drains[design.drain]],
    ["Seat", W.benches[design.bench]], ["Niche", W.niches[design.niche]],
    ["Walls", `${finishName(design.finish.wall)}, ${W.tiles[design.finish.tile]}, ${W.grouts[design.finish.grout].toLowerCase()}, to 80 in`],
    ["Floor", g.tub ? "Tub" : finishName(design.finish.floor)],
    ["Fixtures", W.metals[design.finish.metal]],
  ];
  const outlets: [string, string][] = g.outlets.map(o => [o.kind === "rain" ? W.outlets.rain : o.kind === "hand" ? W.outlets.hand : W.outlets.sprays, `${o.name} · ${gpm(o.gpm)}${o.kind === "rain" ? " (Table 604.3)" : " (assumed)"} · ${inch(o.at[2])} up`]);
  const water: [string, string][] = [
    ...outlets,
    ["Valve", MODELS.valve],
    ["Running", `${design.water.together ? W.together.all : W.together.one}: ${gpm(d.water.peak)} at the most`],
    ["Trap", d.water.trapIn ? `${inch(d.water.trapIn)} at least (${d.water.row?.toLowerCase()})` : "Plumber sizes it"],
    ["Fall", g.tub ? "In the tub" : `${inch(d.fall.fall)} over ${inch(d.fall.run)} at ¼ in per ft${d.fall.recess ? `; slab dropped about ${inch(d.fall.recess)}` : ""}`],
    ["Splash", d.splash.doorShut ? "Door shut: stays in" : `${(d.splash.share * 100).toFixed(1)}% out (${SPLASH_LABEL})`],
  ];
  return {
    title: `519 Chester · Shower sheet · ${site.name}`, room: site.name, made: new Date().toISOString().slice(0, 10), choices, water,
    checks: d.checks.map(c => ({ level: c.level, text: c.text })), refusals: d.refusals,
    notes: [S.sheetNote, CODE_NOTE, S.assumptions, `Flows: rain head ${FLOW.rain} gpm (Table 604.3); handheld ${FLOW.hand} gpm and each body spray ${FLOW.spray} gpm assumed.`],
    plan: showerPlanSvg(design, d, site, { splash: false }), elevation: showerElevationSvg(design, d),
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export function sheetHtml(data: SheetData): string {
  assertNoMoney(data);
  const rows = (r: [string, string][]) => r.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(data.title)}</title><style>
body{font:13px/1.45 "Avenir Next","Segoe UI",system-ui,sans-serif;color:#000;background:#fff;max-width:1050px;margin:24px auto;padding:0 24px}
h1{font:600 24px Georgia,serif;margin:0}h2{font:600 12px system-ui;letter-spacing:.09em;text-transform:uppercase;margin:18px 0 6px;color:#333}
.meta{color:#555;margin:2px 0 14px}.two{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start}
table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:4px 6px;border-top:1px solid #ccc}th{width:30%;color:#333;font-weight:600}
ul{margin:0;padding-left:18px}li{margin:2px 0}li.warn{color:#7a4f00}li.no{color:#8a1f16;font-weight:600}.notes{color:#444;font-size:11.5px}
${DRAW_CSS.replace(/background:#fbf8f2;/, "background:#fff;border:1px solid #ccc;")}
@media print{body{margin:0}.two{break-inside:avoid}}
</style></head><body>
<h1>${esc(data.title)}</h1><div class="meta">Made ${esc(data.made)} · design only, not measured on site · ${esc(SPLASH_LABEL)} for the splash</div>
<div class="two"><div><h2>Plan</h2>${data.plan}</div><div><h2>Back wall</h2>${data.elevation}</div></div>
<div class="two"><div><h2>Choices</h2><table>${rows(data.choices)}</table></div><div><h2>Water and drain</h2><table>${rows(data.water)}</table></div></div>
${data.refusals.length ? `<h2>Refused</h2><ul>${data.refusals.map(r => `<li class="no">${esc(r)}</li>`).join("")}</ul>` : ""}
<h2>Checks</h2><ul>${data.checks.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join("")}</ul>
<h2>Notes</h2><ul class="notes">${data.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
</body></html>`;
  assertNoMoney(html, "the finished page");
  return html;
}
