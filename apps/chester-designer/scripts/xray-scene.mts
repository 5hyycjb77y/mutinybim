// 519 Chester "x-ray house" film: the scene and its timeline, one JSON that both renderers read.
//   node --import tsx apps/chester-designer/scripts/xray-scene.mts [model.json] [out dir]
// Defaults: the floors twin (CHESTER-REAL/model/floors/chester-floors.model.json, the model the app bakes) and
// CHESTER-REAL/renders/xray/work/. Writes xray-scene.json. Never writes a model file.
//
// The browser preview (xray-driver.js, in the app's own viewer) and the Cycles render (render/xray_anim.py) both read
// this file, so the cut that gets approved is the cut the GPU renders: the layer of every element (shell = fades to
// glass, interior, site, equip = stays solid), the circuit and duct overlays as orthogonal polylines in model metres
// (X east, Y north, Z up), the two findings, the text cards and one row per frame (camera, glass, reveals, card alphas).
//
// What is real and what is schematic (the BRIEF repeats this):
// - RAN here, on the twin: Mutiny's clash report (the heat pump's 14 in valve-side zone against the bump-out) and the
//   app's house-load estimate (CEC 8-200, seeded circuit map). The script stops if either is missing or has moved.
// - REAL positions: the house, the heat-pump unit, its pad, disconnect, line-set cover and the bump-out (exterior twin);
//   the kitchen devices (kitchen twin); the room each other device sits in (inspection report, HVAC job).
// - SCHEMATIC: no breaker has been field-mapped yet, so the circuits are the seed's devices grouped the way a 1983 panel
//   usually splits them, one colour per group; the panel's spot on the garage wall; every wire route; the two air
//   handlers' spots in the attic and every duct route. The register count per room is the HVAC job's list.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { boot, House, inside, type Point } from "../src/house";
import { houseLoad, seedMap, type Device } from "../src/circuits";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL");
const modelFile = process.argv[2] ?? path.join(shared, "model", "floors", "chester-floors.model.json");
const out = path.resolve(process.argv[3] ?? path.join(shared, "renders", "xray", "work"));
type V3 = [number, number, number];
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const v = (x: number, y: number, z: number): V3 => [r3(x), r3(y), r3(z)];

await boot();
const model = JSON.parse(fs.readFileSync(modelFile, "utf8"));
const house = new House(model);
const E = model.elements as Record<string, any>;
const rooms = house.rooms();
const room = (name: string) => { const r = rooms.find(x => x.name === name); if (!r) throw new Error(`no room "${name}" in the model`); return r; };

// ── 1. layers: what fades to glass ──────────────────────────────────────────────────────────────────────────────────
const EQUIP = new Set(["X-HP", "X-HP-PAD", "X-HP-DISC", "X-LINESET", "X-BUMP"]);
const layers: Record<string, string> = {};
for (const [id, e] of Object.entries(E)) {
  const mark: string = e.mark ?? e.values?.mark ?? "";
  if (["wall", "opening", "architecture.roof", "roof", "ceiling"].includes(e.kind)) layers[id] = "shell";
  else if (e.kind === "slab") layers[id] = id.startsWith("slab-x-site") ? "site" : "interior";
  else if (e.kind === "part") layers[id] = EQUIP.has(mark) ? "equip" : /^X-(FENCE|GATE)/.test(mark) ? "site" : mark.startsWith("X-") && mark !== "X-FLUE" ? "shell" : "interior";
  else if (e.kind === "run_segment" || e.kind === "run_fitting") layers[id] = "interior";
}

// ── 2. the two findings, run here ───────────────────────────────────────────────────────────────────────────────────
const problems = house.check();
const hpF = problems.find(p => p.ids.includes("part-x-x-bump") && p.ids.includes("part-x-x-hp"));
if (!hpF) throw new Error("Mutiny no longer reports the bump-out in the heat pump's service zone: re-check the film's card.");
const m = hpF.message.match(/(\d+)'-(\d+)(?: (\d+)\/(\d+))?"/);
const intoIn = m ? Number(m[1]) * 12 + Number(m[2]) + (m[3] ? Number(m[3]) / Number(m[4]) : 0) : NaN;
const pieces = house.furniture();
const hp = pieces.find(p => p.mark === "X-HP")!, bump = pieces.find(p => p.mark === "X-BUMP")!;
const zone = hp.clearances.find(z => /valve side/i.test(z.name));
if (!zone) throw new Error("X-HP has no valve-side clearance zone");
const bb = (pts: Point[]) => ({ x0: Math.min(...pts.map(p => p.x)), x1: Math.max(...pts.map(p => p.x)), y0: Math.min(...pts.map(p => p.y)), y1: Math.max(...pts.map(p => p.y)) });
const zb = bb(zone.outline), hb = bb(hp.footprint), kb = bb(bump.footprint);
const HP_TOP = (6 + 0.625 + 31.89) * 0.0254; // pad + feet + body (exterior-twin.mts DIM: hpStand, hpFeet, hpH)
const ov = { x0: Math.max(zb.x0, kb.x0), x1: Math.min(zb.x1, kb.x1), y0: Math.max(zb.y0, kb.y0), y1: Math.min(zb.y1, kb.y1) };
const living = rooms.filter(r => !/garage/i.test(r.name)).reduce((a, r) => a + r.area, 0);
const map = seedMap(rooms, living);
const load = houseLoad(map);
if (Math.round(load.amps) !== 89 || load.serviceA !== 125) throw new Error(`house load is now ${load.amps} A of ${load.serviceA} A: re-check the film's card`);

// ── 3. circuits (schematic groups of the seed's real devices) ───────────────────────────────────────────────────────
const garage = room("Garage"), gb = bb(garage.outline);
const PANEL: V3 = v(gb.x1 - 0.75, gb.y1 - 0.06, 1.2); // on the garage's inside (north) wall, toward the meter side: schematic spot
const ATTIC = 2.56, CEIL = 2.438;
const Z: Partial<Record<Device["kind"], number>> = { light: 2.36, switch: 1.22, box: 1.12, dishwasher: 0.3, range: 0.9, fridge: 1.0, hood: 1.55, dryer: 0.9, washer: 0.9, "water-heater": 1.2, opener: 2.3, receptacle: 0.4, radiant: 2.4, baseboard: 0.15 };
const hpPart = E["part-x-x-hp"], disc = E["part-x-x-hp-disc"];
const atOf = (d: Device): V3 => {
  if (d.kind === "heat-pump") return v((hb.x0 + hb.x1) / 2, hb.y0 + 0.15, 0.6);
  const p = d.at ?? room(d.room).centre;
  return v(p.x, p.y, d.heightIn ? d.heightIn * 0.0254 : Z[d.kind] ?? 0.5);
};
const GROUPS = [
  { key: "wh", label: "Water heater, 240 V", color: "#ffd23f", ids: ["g-wh"] },
  { key: "garage", label: "Garage: opener and light", color: "#a0e85b", ids: ["g-opener", "g-light"] },
  { key: "dryer", label: "Dryer, 240 V", color: "#3ddc97", ids: ["l-dryer"] },
  { key: "washer", label: "Washer", color: "#2ec4e6", ids: ["l-washer"] },
  { key: "entry", label: "Entry lights", color: "#4d7cff", ids: ["e-light-1", "e-light-2"] },
  { key: "dw", label: "Dishwasher", color: "#8c6bff", ids: ["k-dw"] },
  { key: "counter", label: "Kitchen counter receptacles", color: "#d45bff", ids: ["k-e-r1", "k-e-r2", "k-sink-recep"] },
  { key: "kitchen", label: "Kitchen: fridge, hood, light", color: "#ff5bc8", ids: ["k-fridge", "k-hood", "k-light", "k-e-sw-pocket", "k-e-box-nw"] },
  { key: "range", label: "Range, 240 V", color: "#ff8a3d", ids: ["k-range"] },
  { key: "hp", label: "Heat pump, 240 V (35 A max, per maker)", color: "#fff1b8", ids: ["hp-outdoor"] },
];
const byId = new Map(map.devices.map(d => [d.id, d]));
const used = new Set(GROUPS.flatMap(g => g.ids));
const missing = map.devices.filter(d => !d.off && !used.has(d.id));
if (missing.length) throw new Error(`seed devices not in any film circuit: ${missing.map(d => d.id).join(", ")}`);
const up = (p: V3, z: number): V3 => v(p[0], p[1], z);
const circuits = GROUPS.map((g, k) => {
  const za = ATTIC + 0.03 * k; // each circuit on its own height in the attic, so the runs don't hide each other
  const devices = g.ids.map(id => { const d = byId.get(id); if (!d) throw new Error(`no seed device ${id}`); return { id, label: d.label ?? d.kind, kind: d.kind, from: d.from, at: atOf(d) }; });
  const runs = devices.map(d => {
    const a = d.at;
    if (d.kind === "heat-pump") { // through the attic to the east wall, down inside it, out to the disconnect, then the unit
      const dx = disc.position.x / 1000, dy = disc.position.y / 1000;
      return [PANEL, up(PANEL, za), v(dx - 0.35, PANEL[1], za), v(dx - 0.35, dy, za), v(dx - 0.35, dy, 1.2), v(dx, dy, 1.2), v(dx, a[1], 1.2), v(a[0], a[1], 1.2), a];
    }
    return [PANEL, up(PANEL, za), v(a[0], PANEL[1], za), v(a[0], a[1], za), a];
  });
  return { key: g.key, label: g.label, color: g.color, devices, runs };
});
const off = map.devices.filter(d => d.off).map(d => ({ id: d.id, label: d.label ?? d.kind, at: atOf(d), note: "disconnected / not in use" }));

// ── 4. heat-pump ducts (schematic, from the HVAC job's register list) ───────────────────────────────────────────────
const ZD = 2.8;
const AHU = {
  a24: { key: "a24", label: "Air handler 24k (main living)", at: v(9.2, 12.0, 2.745), size: v(1.0, 0.75, 0.245) },
  a12: { key: "a12", label: "Air handler 12k (bedroom wing)", at: v(3.85, 11.2, 2.745), size: v(0.7, 0.75, 0.245) },
};
// Rooms the HVAC job names, on the model's rooms. Spots inside each room are schematic.
const SUP: { room: string; job: string; ahu: "a24" | "a12"; at: [number, number]; note?: string }[] = [
  { room: "Family / kitchen", job: "Kitchen", ahu: "a24", at: [12.3, 14.5] },
  { room: "Family / kitchen", job: "Kitchen", ahu: "a24", at: [8.6, 15.4] },
  { room: "Family / kitchen", job: "Pantry", ahu: "a24", at: [7.2, 12.0], note: "the model has no pantry: spot assumed" },
  { room: "Living / dining", job: "Living room", ahu: "a24", at: [12.6, 8.0] },
  { room: "Living / dining", job: "Living room", ahu: "a24", at: [12.6, 11.8] },
  { room: "Entry / hall", job: "Entry", ahu: "a24", at: [7.2, 9.0] },
  { room: "Laundry", job: "Laundry", ahu: "a12", at: [4.4, 7.4], note: "the job doesn't say which unit: assumed the 12k" },
  { room: "Bedroom", job: "Office", ahu: "a12", at: [1.0, 8.2], note: "office = the model's second bedroom: assumed" },
  { room: "Bedroom", job: "Office", ahu: "a12", at: [1.0, 11.6], note: "office = the model's second bedroom: assumed" },
  { room: "Bath", job: "Main bathroom", ahu: "a12", at: [5.5, 11.5] },
  { room: "Primary bedroom", job: "Primary bedroom", ahu: "a12", at: [1.4, 15.6] },
  { room: "Ensuite", job: "Ensuite", ahu: "a12", at: [5.5, 15.9] },
];
const RET: { room: string; ahu: "a24" | "a12"; at: [number, number] }[] = [
  { room: "Living / dining", ahu: "a24", at: [9.4, 9.0] },
  { room: "Entry / hall", ahu: "a12", at: [3.85, 12.3] },
];
for (const s of [...SUP, ...RET]) if (!inside({ x: s.at[0], y: s.at[1] }, room(s.room).outline)) throw new Error(`duct spot ${s.at} is not inside ${s.room}`);
const duct = (ahu: "a24" | "a12", at: [number, number], z: number) => { const a = AHU[ahu].at; return [v(a[0], a[1], z), v(at[0], a[1], z), v(at[0], at[1], z), v(at[0], at[1], CEIL)]; };
const supplies = SUP.map(s => ({ ...s, run: duct(s.ahu, s.at, ZD) }));
const returns = RET.map(s => ({ ...s, run: duct(s.ahu, s.at, ZD + 0.12) }));
const ls = E["part-x-x-lineset"].position;
const lsx = ls.x / 1000, lsy = ls.y / 1000;
const lineset = [[v(hb.x0 + 0.05, lsy, 0.5), v(lsx, lsy, 0.5), v(lsx, lsy, 2.62), v(13.9, lsy, 2.62), v(13.9, lsy, 2.68), v(AHU.a24.at[0] + 0.5, lsy, 2.68), v(AHU.a24.at[0] + 0.5, AHU.a24.at[1], 2.68)],
  [v(13.9, lsy, 2.68), v(13.9, 10.5, 2.68), v(AHU.a12.at[0] + 0.35, 10.5, 2.68), v(AHU.a12.at[0] + 0.35, AHU.a12.at[1], 2.68)]];

// ── 5. text cards (drawn by the driver as transparent 1920x1080 PNGs; the same PNGs go into the GPU package) ────────
const inch = (n: number) => { const w = Math.floor(n + 1e-6), f = Math.round((n - w) * 8); return f ? `${w}${["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"][f]}` : `${w}`; };
const cards = [
  { id: "title", from: 8, to: 66, kind: "lower", title: "519 Chester", lines: ["A 1983 slab-on-grade rancher, as its MutinyBIM twin", "Dusk. Now look through it."] },
  { id: "circuits", from: 140, to: 258, kind: "lower", title: "Electrical: one colour per circuit, from the garage panel", lines: [`${circuits.reduce((a, c) => a + c.devices.length, 0)} known devices, from the twin, the inspection and the heat-pump job`, "Breakers not field-mapped yet: the groups and every route are schematic"] },
  { id: "ducts", from: 270, to: 352, kind: "lower", title: `Heat pump: 2 attic air handlers, ${supplies.length} supply registers, ${returns.length} returns`, lines: ["Register count per room from the HVAC job; the copper line set from the outdoor unit", "Duct routes and air-handler spots are schematic, not surveyed"] },
  { id: "hp", from: 398, to: 462, kind: "finding", title: "Mutiny clearance check: fails", lines: [`The outdoor unit's valve side needs ${inch(14)} in clear (maker's manual).`, `The bump-out sits ${inch(intoIn)} in inside it.`], small: "Mutiny clash report, run on the twin · unit spot from photos: tape it before moving anything" },
  { id: "load", from: 486, to: 540, kind: "load", title: `House load: about ${Math.round(load.amps)} A on a ${load.serviceA} A panel`, lines: load.lines.map(l => `${l.label}: ${(l.watts / 1000).toFixed(1)} kW`), small: "CEC 8-200 design estimate, run by the app on the twin · your electrician decides", amps: load.amps, serviceA: load.serviceA },
  { id: "end", from: 552, to: 600, kind: "end", title: "519 Chester · built in MutinyBIM", lines: [] },
];

// ── 6. timeline: 600 frames at 24 fps (25 s) ────────────────────────────────────────────────────────────────────────
const FPS = 24, N = 600;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const ramp = (i: number, a: number, b: number) => ease((i - a) / (b - a));
const keys: { f: number; eye: V3; target: V3; fov: number }[] = [
  { f: 0, eye: [-7, -21, 4.6], target: [7, 7, 1.4], fov: 40 },
  { f: 72, eye: [-5.5, -18, 5.2], target: [7, 7.5, 1.2], fov: 40 },
  { f: 132, eye: [-6, -9.5, 14.5], target: [7, 8.5, 0], fov: 45 },
  { f: 258, eye: [0.5, -7.5, 16.5], target: [7.5, 9, 0], fov: 45 },
  { f: 360, eye: [21.5, -3.5, 15], target: [8, 9.5, 0.3], fov: 45 },
  { f: 396, eye: [18.6, 6.4, 3.7], target: [14.75, 10.25, 0.55], fov: 42 },
  { f: 462, eye: [18.3, 6.9, 3.4], target: [14.75, 10.3, 0.55], fov: 42 },
  { f: 486, eye: [6.5, -9.5, 13.5], target: [6.8, 8, 0.3], fov: 45 },
  { f: 540, eye: [6, -10.5, 12.5], target: [6.8, 8, 0.3], fov: 45 },
  { f: 576, eye: [12, -17, 4.0], target: [7, 7, 2.0], fov: 40 },
  { f: 600, eye: [12.5, -17.5, 4.0], target: [7, 7, 2.0], fov: 40 },
];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cam = (i: number) => {
  const k = keys.findIndex((x, j) => j < keys.length - 1 && i >= x.f && i <= keys[j + 1].f);
  const a = keys[k], b = keys[k + 1], t = ease((i - a.f) / (b.f - a.f));
  return { eye: a.eye.map((x, j) => r3(lerp(x, b.eye[j], t))) as V3, target: a.target.map((x, j) => r3(lerp(x, b.target[j], t))) as V3, fov: r3(lerp(a.fov, b.fov, t)) };
};
const r2 = (n: number) => Math.round(n * 1000) / 1000;
const frames = [...Array(N)].map((_, i) => {
  // glass on for the systems, solid again for the close-up on the outdoor unit, on again for the panel, solid to end
  const glass = Math.max(ramp(i, 72, 132) * (1 - ramp(i, 366, 390)), ramp(i, 462, 480) * (1 - ramp(i, 540, 570)));
  const overlay = 1 - ramp(i, 540, 564); // everything drawn on top goes as the glass goes
  const circ = circuits.map((_, k) => r2(ramp(i, 132 + 11 * k, 150 + 11 * k)));
  const circDim = r2(overlay * (i < 366 ? 1 - 0.75 * ramp(i, 258, 276) : i < 462 ? lerp(0.25, 0.1, ramp(i, 366, 384)) : lerp(0.1, 1, ramp(i, 462, 480))));
  const ductDim = r2(overlay * (i < 366 ? 1 : i < 462 ? lerp(1, 0.1, ramp(i, 366, 384)) : lerp(0.1, 0.3, ramp(i, 462, 480))));
  const fade = (c: { from: number; to: number }) => r2(ramp(i, c.from, c.from + 10) * (1 - ramp(i, c.to - 10, c.to)));
  const pulse = (a: number, b: number) => i >= a && i <= b ? r2(0.5 + 0.5 * Math.sin((i - a) / FPS * Math.PI * 2 * 1.2)) : 0;
  return {
    i, cam: cam(i), glass: r2(glass), circ, circDim,
    duct: { lineset: r2(ramp(i, 258, 282)), ahu: r2(ramp(i, 264, 276)), a24: r2(ramp(i, 272, 308)), a12: r2(ramp(i, 290, 326)), ret: r2(ramp(i, 316, 340)) }, ductDim,
    zone: r2(ramp(i, 384, 396) * (1 - ramp(i, 462, 474))), zonePulse: pulse(396, 462),
    panel: r2(ramp(i, 126, 138) * overlay), panelPulse: pulse(486, 540),
    cards: Object.fromEntries(cards.map(c => [c.id, c.id === "end" ? r2(ramp(i, c.from, c.from + 14)) : fade(c)])),
  };
});

const scene = {
  app: "519-chester-xray", version: 1, builtAt: new Date().toISOString(),
  note: "519 Chester x-ray film. Model metres, X east, Y north, Z up (glTF from the viewer lands the same way in Blender). Design visual, not engineered.",
  fps: FPS, frames: N, res: [1920, 1080],
  source: { model: path.relative(shared, modelFile) },
  labels: {
    ran: ["Mutiny clash report on the twin: " + hpF.message, `House load (CEC 8-200 design estimate, app's houseLoad on the seeded map): ${load.amps} A of ${load.serviceA} A`],
    real: ["house, roofs, windows, doors, floors, furniture, kitchen (the twins)", "heat-pump outdoor unit, pad, disconnect, line-set cover, bump-out (exterior twin; maker's sizes, photo spots)", "the 14 in valve-side zone (maker's manual) and the bump-out overlap Mutiny reports", "each device's room; the kitchen devices' spots (kitchen twin)", "register count per room, 2 air handlers, 2 returns (HVAC job)"],
    schematic: ["circuit groups (no breaker field-mapped yet) and every wire route", "the panel's spot on the garage's inside wall", "the air handlers' attic spots, every duct route and register spot", "the line set's route in the attic", "dusk light, room lights and glass look"],
  },
  layers, panel: { at: PANEL, size: v(0.36, 0.1, 0.76) },
  rooms: rooms.filter(r => !/garage/i.test(r.name)).map(r => ({ name: r.name, centre: v(r.centre.x, r.centre.y, 2.3), area: r2(r.area) })),
  circuits, off,
  hvac: { ahus: Object.values(AHU), supplies, returns, lineset },
  findings: {
    hp: { message: hpF.message, intoIn, zone: { min: v(zb.x0, zb.y0, 0), max: v(zb.x1, zb.y1, HP_TOP) }, overlap: { min: v(ov.x0, ov.y0, 0), max: v(ov.x1, ov.y1, HP_TOP) }, unit: { min: v(hb.x0, hb.y0, 0), max: v(hb.x1, hb.y1, HP_TOP) } },
    load: { amps: load.amps, serviceA: load.serviceA, lines: load.lines.map(l => ({ label: l.label, watts: l.watts })) },
  },
  cards, camera: keys, timeline: frames,
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "xray-scene.json"), JSON.stringify(scene));
console.log(`wrote ${path.join(out, "xray-scene.json")}: ${N} frames at ${FPS} fps (${N / FPS} s); ${circuits.length} circuits, ${circuits.reduce((a, c) => a + c.devices.length, 0)} devices, ${supplies.length} supplies + ${returns.length} returns`);
console.log(`ran: ${hpF.message}`);
console.log(`ran: house load ${load.amps} A of ${load.serviceA} A`);
