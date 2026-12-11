// A small drawn plan: rooms, walls and pieces from the house, for option cards and "Does it fit?" results.
import type { House, Point } from "./house";
import type { ModelState } from "@permitzip/bim-kernel";
import { House as H } from "./house";

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

export function planSvg(houseOrState: House | ModelState, opts: { dots?: { at: Point; best?: boolean }[]; highlight?: string; room?: string; width?: number; labels?: boolean; wallClass?: (id: string) => string; ghosts?: { id: string; from: Point; to: Point; cls?: string }[]; walls?: boolean; focus?: Point[]; overlay?: (X: (x: number) => string, Y: (y: number) => string) => string } = {}): string {
  const house = houseOrState instanceof H ? houseOrState : new H(houseOrState as ModelState);
  const rooms = house.rooms(), walls = house.walls();
  const all = opts.focus ?? (opts.room ? rooms.filter(r => r.name === opts.room) : rooms).flatMap(r => r.outline);
  const pts = all.length ? all : walls.flatMap(w => [w.from, w.to]);
  const pad = 0.6, x0 = Math.min(...pts.map(p => p.x)) - pad, x1 = Math.max(...pts.map(p => p.x)) + pad, y0 = Math.min(...pts.map(p => p.y)) - pad, y1 = Math.max(...pts.map(p => p.y)) + pad;
  // Plan north up: model +y is up the page, so flip y.
  const X = (x: number) => (x - x0).toFixed(3), Y = (y: number) => (y1 - y).toFixed(3);
  const ring = (r: Point[]) => r.map((p, i) => `${i ? "L" : "M"}${X(p.x)} ${Y(p.y)}`).join("") + "Z";
  let s = `<svg viewBox="0 0 ${(x1 - x0).toFixed(2)} ${(y1 - y0).toFixed(2)}" xmlns="http://www.w3.org/2000/svg" class="plan" data-x0="${x0.toFixed(3)}" data-y1="${y1.toFixed(3)}">`;
  for (const r of rooms) s += `<path d="${ring(r.outline)}" class="room${r.name === opts.room ? " on" : ""}"/>`;
  for (const w of walls) s += `<line x1="${X(w.from.x)}" y1="${Y(w.from.y)}" x2="${X(w.to.x)}" y2="${Y(w.to.y)}" stroke-width="${Math.max(0.08, w.thickness).toFixed(3)}" class="wall ${opts.wallClass?.(w.id) ?? ""}${w.id === opts.highlight ? " on" : ""}"${opts.walls ? ` data-wall="${w.id}"` : ""}/>`;
  for (const g of opts.ghosts ?? []) s += `<line x1="${X(g.from.x)}" y1="${Y(g.from.y)}" x2="${X(g.to.x)}" y2="${Y(g.to.y)}" class="ghost ${g.cls ?? ""}${g.id === opts.highlight ? " on" : ""}"${opts.walls ? ` data-wall="${g.id}"` : ""}/>`;
  for (const p of house.furniture()) if (p.footprint.length > 2) s += `<path d="${ring(p.footprint)}" class="piece${p.id === opts.highlight ? " on" : ""}${/^part-beam-/.test(p.id) ? " beam" : ""}"><title>${esc(p.name)}</title></path>`;
  for (const d of opts.dots ?? []) s += `<circle cx="${X(d.at.x)}" cy="${Y(d.at.y)}" r="${d.best ? 0.22 : 0.07}" class="dot${d.best ? " best" : ""}"/>`;
  if (opts.labels) for (const r of rooms) if (r.area > 4) s += `<text x="${X(r.centre.x)}" y="${Y(r.centre.y)}" class="label">${esc(r.name)}</text>`;
  if (opts.overlay) s += opts.overlay(X, Y);
  return s + "</svg>";
}
