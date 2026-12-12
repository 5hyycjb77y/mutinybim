// 519 Chester bookcases: Mutiny's Moves V1 travel checks on every moving leaf, and the frame timeline for the animations.
//   node --import tsx apps/chester-designer/scripts/bookcases-travel.mts [--moves <checkout>] [--dir <bookcases dir>]
// Moves V1 (straight moves of parked parts: clear / blocked / not-proven, exact convex pieces, contact intervals) isn't on
// this line yet: it lives on the Moves V1 release-candidate checkout (default ~/mutinybim-worktrees/moves-v1-blockers), so
// this script loads that checkout's own bim-lint and kernel by path and only READS our models.
// Reads bookcases-twin.report.json (the move plan) and writes bookcases-travel.json:
//   per option, per mover: parked → closed, an over-travel run (what stops it past closed), the meeting edge with the other
//   leaf closed, the fix variants (no plug, recessed receptacle); for the pivot doors (option B) Moves has no swing, so each
//   10° pose is a SAMPLE: the leaf is turned by the kernel and probed with a 0.5 mm straight move (contacts at the pose).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TAPED } from "../src/bookcases.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const moves = path.resolve(arg("moves") ?? path.join(os.homedir(), "mutinybim-worktrees", "moves-v1-blockers"));
const dir = path.resolve(arg("dir") ?? path.resolve(here, "../../../..", "CHESTER-REAL", "model", "bookcases"));
const imp = (p: string) => import(pathToFileURL(path.join(moves, p)).href);
const lint = await imp("packages/bim-lint/src/index.ts");
const kernel = await imp("packages/bim-kernel/src/index.ts");
(await imp("packages/bim-first-party/src/index.ts")).installFirstPartyAddOns();
const sha = (() => { try { return execFileSync("git", ["-C", moves, "log", "-1", "--format=%h %s"], { encoding: "utf8" }).trim(); } catch { return ""; } })();

const V2 = process.argv.includes("--v2") ? "v2" : process.argv.includes("--v2b") ? "v2b" : process.argv.includes("--v3") ? "v3" : "";
const plan = JSON.parse(fs.readFileSync(path.join(dir, V2 ? `bookcases-${V2}.report.json` : "bookcases-twin.report.json"), "utf8"));
const leftOut: Record<string, { mark: string; awayMm: number }[]> = {};
const load = (f: string) => { const s = sliceNear(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))); leftOut[f] = s.left; return s.model; };
const run = (m: any, cmds: object[]) => { let s = m; for (const c of cmds) { const r = kernel.executeCommand(s, c); if (!r.ok) throw new Error(r.error.message); s = r.model; } return s; };
const mark = (m: any, id: string) => m.elements[id]?.mark ?? (m.elements[id]?.kind === "wall" ? "wall" : id);
const world = (m: any, partId: string, axis: number[]) => { const a = (m.elements[partId].rotationDeg ?? 0) * Math.PI / 180; return { x: axis[0] * Math.cos(a) - axis[1] * Math.sin(a), y: axis[0] * Math.sin(a) + axis[1] * Math.cos(a) }; };

function check(m: any, partId: string, axis: number[], toMm: number, fromMm = 0) {
  const a = lint.checkStraightMove(m, { partId, kind: "slide", localAxis: axis, fromMm, toMm });
  return {
    // Keep the proof coordinates at solver precision. Only the video and display values are rounded.
    state: a.state as string, firstContactMm: a.firstContactMm, clearBeforeMm: a.clearBeforeMm,
    contacts: a.contacts.map((c: any) => ({ obstacle: mark(m, c.obstacleId), obstacleId: c.obstacleId, enterMm: c.enterMm, exitMm: c.exitMm })),
    unresolved: a.unresolved as string[], coverage: tally(a.coverage),
  };
}
const r1 = (v: number) => Math.round(v * 10) / 10;
const tally = (cov: { grade: string }[]) => cov.reduce((t: Record<string, number>, c) => ({ ...t, [c.grade]: (t[c.grade] ?? 0) + 1 }), {});

// Moves V1 can't read part-builder parts (sketch-line extrusions: the kitchen, the exterior, the furniture) and gives them no
// spatial bound, so any one of them anywhere in the house makes every answer not-proven. The run uses a SLICE: every part
// whose kernel footprint comes within SLICE_MM (plan) of the leaves' neighbourhood (the wall faces ± 400 mm, the opening ± 1 m) stays; the rest are left out, each
// with its distance, in the output. Walls, slabs, ceilings, openings and roofs all stay.
const SLICE_MM = 600;
function sliceNear(m: any) {
  // The neighbourhood: both faces of the wall, from the parked leaves' far ends (± 1 m of wall each side), plus SLICE_MM.
  const r = plan.room, box = { minX: r.hallFaceX - 400 - SLICE_MM, maxX: r.wallFaceX + 400 - 0 + SLICE_MM, minY: r.jambs[0] - (r.reachMm ?? 1000) - SLICE_MM, maxY: r.jambs[1] + (r.reachMm ?? 1000) + SLICE_MM };
  const out = { ...m, elements: { ...m.elements } }, left: { mark: string; awayMm: number }[] = [];
  for (const e of Object.values(m.elements) as any[]) {
    if (e.kind !== "part" || e.id.startsWith("part-bc-")) continue;
    // The exterior twin's parts (marks X-*: gutter, downspouts, fence...) are outside the exterior walls; the gutter and
    // downspouts are single parts that ring the house, so their footprint box covers everything. Left out by name.
    if (/^X-/.test(e.mark ?? "")) { delete out.elements[e.id]; left.push({ mark: e.mark, awayMm: -1 }); continue; }
    let fp: { x: number; y: number }[] = [];
    try { fp = kernel.partFootprint(m.elements[e.typeId], e); } catch { /* no footprint: keep it */ }
    if (!fp.length) continue;
    const xs = fp.map(p => p.x), ys = fp.map(p => p.y);
    const dx = Math.max(0, box.minX - Math.max(...xs), Math.min(...xs) - box.maxX), dy = Math.max(0, box.minY - Math.max(...ys), Math.min(...ys) - box.maxY);
    if (dx > 0 || dy > 0) { delete out.elements[e.id]; left.push({ mark: e.mark ?? e.id, awayMm: Math.round(Math.hypot(dx, dy) + SLICE_MM) }); }
  }
  return { model: out, left };
}

const out: any = { moves: { checkout: moves, head: sha || "(see git -C <checkout> log -1)" }, ran: new Date().toISOString(), options: [] };
// Attach the checked design dimensions, not the model or its coordinates. The local card does not assert that
// a saved receipt applies to a changed layout (or to the current house).
const a2 = plan.options.find((option: any) => option.key === "A2");
const tvSize = a2?.leaves.find((leaf: any) => leaf.partId === "part-bc-a2-front")?.sizeIn;
const bookSize = a2?.leaves.find((leaf: any) => leaf.partId === "part-bc-a2-back")?.sizeIn;
if (V2 && tvSize && bookSize && tvSize[1] === bookSize[1] && tvSize[2] === bookSize[2]) {
  out.bookcaseCardBasis = {
    version: 2, openingMm: plan.room.openingMm[0],
    frontWallIn: TAPED.cornerToJamb.inches, backWallIn: TAPED.cornerToJamb.inches,
    depthIn: tvSize[1], tvWidthIn: tvSize[0], bookWidthIn: bookSize[0], heightIn: tvSize[2],
  };
}

for (const opt of plan.options) {
  const m = load(opt.file);
  const res: any = { key: opt.key, title: opt.title, movers: [], static: [] };
  const sliders = opt.movers.filter((v: any) => v.kind === "slide");
  for (const mv of sliders) {
    const other = sliders.find((v: any) => v !== mv);
    const r: any = { mark: mv.mark, label: mv.label, travelMm: mv.travelMm, travelIn: r1(mv.travelMm / 25.4), world: world(m, mv.partId, mv.axis) };
    r.parkedToClosed = check(m, mv.partId, mv.axis, mv.travelMm);
    r.overTravel = check(m, mv.partId, mv.axis, mv.travelMm + 60);
    if (other && !mv.alone) {
      const w = world(m, other.partId, other.axis);
      const closedOther = run(m, [{ type: "move_elements", ids: [other.partId], delta: { x: w.x * other.travelMm, y: w.y * other.travelMm } }]);
      r.meetingEdge = check(closedOther, mv.partId, mv.axis, mv.travelMm + 60, mv.travelMm - 1);
    }
    for (const [tag, f] of Object.entries(opt.variants ?? {})) r[`fix_${tag}`] = check(load(f as string), mv.partId, mv.axis, mv.travelMm);
    res.movers.push(r);
    console.log(`${opt.key} ${mv.mark}: ${r.parkedToClosed.state}${r.parkedToClosed.contacts.map((c: any) => ` [${c.obstacle} ${c.enterMm}–${c.exitMm} mm]`).join("")}; over-travel first contact ${r.overTravel.firstContactMm} mm (${r.overTravel.contacts[0]?.obstacle ?? "-"})${r.meetingEdge ? `; meeting edge first contact ${r.meetingEdge.firstContactMm} (${r.meetingEdge.contacts.map((c: any) => c.obstacle).join(", ")})` : ""}${Object.keys(opt.variants ?? {}).map(t => `; ${t}: ${r[`fix_${t}`].state}`).join("")}`);
    if (r.parkedToClosed.unresolved.length) console.log(`   unresolved: ${r.parkedToClosed.unresolved.join(", ")}`);
  }
  // Pose probes (sampled): the swing doors at each 10°, and the fixed units of option C where they stand.
  const probe = (state: any, id: string) => check(state, id, [0, 0, 1], 0.5);
  for (const mv of opt.movers.filter((v: any) => v.kind === "swing")) {
    const poses = [];
    for (let deg = 0; deg <= mv.travelMm; deg += 10) {
      const s = deg ? run(m, [{ type: "rotate_elements", ids: [mv.partId], angleDeg: deg * mv.axis[2] }]) : m;
      const p = probe(s, mv.partId);
      poses.push({ deg, state: p.state, contacts: p.contacts.map((c: any) => c.obstacle), unresolved: p.unresolved });
    }
    res.movers.push({ mark: mv.mark, label: mv.label, kind: "swing (sampled every 10°)", poses });
    console.log(`${opt.key} ${mv.mark} swing: ${poses.map(p => `${p.deg}°${p.state === "clear" ? "" : `:${p.state}${p.contacts.length ? `(${p.contacts.join(",")})` : ""}`}`).join(" ")}`);
  }
  if (opt.key === "C") for (const id of ["part-bc-c-front", "part-bc-c-back"]) {
    const p = probe(m, id);
    res.static.push({ mark: mark(m, id), ...p });
    console.log(`C ${mark(m, id)} where it stands: ${p.state}${p.contacts.map((c: any) => ` [${c.obstacle}]`).join("")}`);
  }
  out.options.push(res);
}

// ── Frame timeline: open (parked) → closed → open, with the contact flags from the runs above. ──
const STEPS = 24, HOLD = 5;
const ease = (t: number) => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
const ramp = [...Array(STEPS + 1)].map((_, i) => ease(i / STEPS));
const seq = [...Array(HOLD).fill(0), ...ramp, ...Array(HOLD).fill(1), ...[...ramp].reverse(), ...Array(HOLD).fill(0)];
out.frames = out.options.map((o: any) => {
  const opt = plan.options.find((p: any) => p.key === o.key);
  const m = load(opt.file);
  return {
    key: o.key, file: opt.file, frames: seq.map((s, i) => ({
      i, s: Math.round(s * 1000) / 1000,
      moves: opt.movers.filter((mv: any) => mv.animate !== false).map((mv: any) => mv.kind === "slide"
        ? { partId: mv.partId, dx: r1(world(m, mv.partId, mv.axis).x * s * mv.travelMm), dy: r1(world(m, mv.partId, mv.axis).y * s * mv.travelMm) }
        : { partId: mv.partId, turn: Math.round(s * mv.travelMm * mv.axis[2] * 10) / 10 }),
      contacts: o.movers.filter((r: any) => opt.movers.find((mv: any) => mv.mark === r.mark)?.animate !== false).flatMap((r: any) => r.parkedToClosed
        ? r.parkedToClosed.contacts.filter((c: any) => s * r.travelMm >= c.enterMm - 0.01 && s * r.travelMm <= c.exitMm + 0.01).map((c: any) => ({ leaf: r.mark, obstacle: c.obstacle, obstacleId: c.obstacleId }))
        : (r.poses ?? []).filter((p: any) => p.contacts.length && Math.abs(p.deg - s * 90) < 5).flatMap((p: any) => p.contacts.map((ob: string) => ({ leaf: r.mark, obstacle: ob })))),
    })),
  };
});
out.slice = { rule: `parts more than ${SLICE_MM} mm (plan) beyond the leaves' neighbourhood (wall faces ± 400 mm, opening ± 1 m) left out, each with its distance; Moves V1 can't read part-builder parts`, leftOut: leftOut[plan.options[0].file] };
const outFile = path.join(dir, V2 ? `bookcases-${V2}-travel.json` : "bookcases-travel.json");
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`wrote ${outFile}`);
