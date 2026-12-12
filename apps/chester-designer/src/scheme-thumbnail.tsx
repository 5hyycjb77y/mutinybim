// SPDX-License-Identifier: Apache-2.0
import { memo } from "react";
import type { ModelState } from "@permitzip/bim-kernel";
import { House, inside, type Point } from "./house";

const project = (p: Point, height = 0) => ({ x: .88 * p.x + .48 * p.y, y: .32 * p.x - .58 * p.y - .78 * height });
const points = (ring: Point[], z = 0) => ring.map(p => {
  const { x, y } = project(p, z);
  return x.toFixed(3) + "," + y.toFixed(3);
}).join(" ");

/** Axonometric cutaway from the staged model. Extrude plan footprints rather than
 * allocating another WebGL context for every card. Axes and sizes are schematic. */
export const SchemeThumbnail = memo(function SchemeThumbnail({ model, title }: { model: ModelState; title: string }) {
  const h = new House(model);
  const rooms = h.rooms().filter(r => /living|family|kitchen/i.test(r.name));
  const floor = rooms.flatMap(r => r.outline).map(p => project(p));
  if (!floor.length) return null;
  const x = floor.map(p => p.x), y = floor.map(p => p.y);
  const box = [Math.min(...x) - .55, Math.min(...y) - 1.9, Math.max(...x) - Math.min(...x) + 1.1, Math.max(...y) - Math.min(...y) + 2.65];
  const shapes: { ring: Point[]; height: number; accent: boolean; depth: number }[] = [];
  const opening = h.openings();
  const inView = (p: Point) => rooms.some(r => inside(p, r.outline));
  for (const w of h.walls()) {
    const dx = w.to.x - w.from.x, dy = w.to.y - w.from.y, length = Math.hypot(dx, dy);
    if (length < .01) continue;
    const point = (t: number, d: number) => ({ x: w.from.x + (dx * t - dy * d) / length, y: w.from.y + (dy * t + dx * d) / length });
    const cuts = [0, length];
    for (const o of opening.filter(o => o.wallId === w.id && o.kind === "door")) {
      const along = Math.hypot(o.at.x - w.from.x, o.at.y - w.from.y);
      cuts.push(along - o.width / 2, along + o.width / 2);
    }
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i += 2) {
      const a = cuts[i - 1], b = cuts[i], mid = (a + b) / 2, d = w.thickness / 2;
      if (!inView(point(mid, d + .02)) && !inView(point(mid, -d - .02))) continue;
      shapes.push({ ring: [point(a, -d), point(b, -d), point(b, d), point(a, d)], height: Math.min(1.24, w.height),
        accent: false, depth: project(point(mid, 0)).y });
    }
  }
  for (const p of h.furniture()) {
    if (!inView(p.at) || p.footprint.length < 3 || !/^(BC-|F-|K-|sofa|club-chair|floor-lamp)/i.test(p.mark ?? "")) continue;
    const bookcase = p.mark?.startsWith("BC-");
    shapes.push({ ring: p.footprint, height: bookcase ? 2 : .7, accent: true, depth: project(p.at).y });
  }
  return <svg role="img" aria-label={title + " · modelled living area cutaway"} viewBox={box.join(" ")}>
    {rooms.map((r, i) => <polygon key={i} points={points(r.outline)} fill="var(--mutiny-accent-subtle)"/>)}
    {shapes.sort((a, b) => a.depth - b.depth).map(({ ring, height, accent }, i) => {
      const fill = accent ? "var(--mutiny-accent)" : "var(--mutiny-muted)";
      return <g key={i} stroke="var(--mutiny-panel)" strokeWidth=".018">
        {ring.map((p, j) => {
          const q = ring[(j + 1) % ring.length];
          return <polygon key={j} points={points([p, q]) + " " + points([q, p], height)} fill={fill} fillOpacity=".86"/>;
        })}
        <polygon points={points(ring, height)} fill={accent ? "var(--mutiny-selection)" : "var(--mutiny-text)"} />
      </g>;
    })}
  </svg>;
});
