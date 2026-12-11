// F1, push 2: put the 519 Chester furniture back where the photos have it, and say what Mutiny's check finds before and after.
//   node --import tsx apps/chester-designer/scripts/fix-model.mts [--write] [model.json ...]
// With no files it reads CHESTER-REAL/model/chester-base.model.json and chester-dressed.model.json (dressed last, so the
// build, which bakes the newest, still takes the dressed house). Without --write it only reports. With --write it keeps
// the untouched file once as model/pre-f1/<name> and writes the fix in place.
//
// What was wrong (11 Dec): the room names are right. "Family / kitchen" is the north room with the hearth, the kitchen U
// and the pocket door from the entry (chester.ts); the sofa, chair, coffee table and dining table are the family room's,
// read off Mike's 7 Dec photos (chester-family.ts). "Living / dining" really is empty but for the trestle: nobody has
// furnished it yet. The one real fault is the sofa: the photos put it at x 23.0 ft on the cedar wall, but by the 8 Dec
// house it had been dragged 4 ft 5 in west, through the walk-in closet's 4 ½ in south wall and into the closet. This
// script puts it back on its photo spot, a little clear of the cedar wall, and checks that nothing else sits in the W.I.C.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { boot, House, inside, type Point } from "../src/house";
import { nameFurniture, problemWords } from "../src/words";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL", "model");
const write = process.argv.includes("--write");
const files = process.argv.slice(2).filter(a => !a.startsWith("--"));
const targets = files.length ? files : ["chester-base.model.json", "chester-dressed.model.json"].map(f => path.join(shared, f));

const FT = 0.3048;
// The photo spots (chester-family.ts PLACE, feet). The sofa's back stands 12 mm off the cedar wall's face rather than
// the photo's 4 mm, so a rounding of the wall can't make it touch.
const PHOTO: Record<string, { x: number; y: number; turn: number; nudgeX?: number }> = {
  "F-SOFA": { x: 23.0 * FT, y: 44.0 * FT, turn: 0, nudgeX: 0.008 },
};

const roomOf = (h: House, footprint: Point[]) => {
  const c = footprint.reduce((a, p) => ({ x: a.x + p.x / footprint.length, y: a.y + p.y / footprint.length }), { x: 0, y: 0 });
  return h.roomAt(c)?.name ?? "outside every room";
};
const closets = (h: House) => h.rooms().filter(r => /w\.?\s*i\.?\s*c\.?|walk.?in|closet/i.test(r.name));
const inCloset = (h: House) => h.furniture().filter(p => closets(h).some(r => p.footprint.some(q => inside(q, r.outline)) || inside(roomCentre(p.footprint), r.outline)));
const roomCentre = (f: Point[]) => f.reduce((a, p) => ({ x: a.x + p.x / f.length, y: a.y + p.y / f.length }), { x: 0, y: 0 });

function describe(h: House, label: string) {
  nameFurniture(h);
  const problems = h.check();
  console.log(`\n  ${label}: ${problems.length} thing${problems.length === 1 ? "" : "s"} worth a look`);
  for (const w of problemWords(h, problems)) console.log(`    - ${w}`);
  const byRoom = new Map<string, string[]>();
  for (const p of h.furniture()) { const r = roomOf(h, p.footprint); byRoom.set(r, [...(byRoom.get(r) ?? []), p.name]); }
  for (const [r, names] of byRoom) console.log(`    ${r}: ${names.join(", ")}`);
  const bad = inCloset(h);
  console.log(bad.length ? `    In a closet: ${bad.map(p => p.name).join(", ")}` : "    Nothing sits in a closet.");
  return { problems: problems.length, closet: bad.length };
}

await boot();
for (const file of targets) {
  console.log(`\n${path.basename(file)}`);
  const original = fs.readFileSync(file, "utf8");
  const h = new House(JSON.parse(original));
  const before = describe(h, "Before");

  const moved: string[] = [];
  for (const [mark, spot] of Object.entries(PHOTO)) {
    const piece = h.find(mark); if (!piece) continue;
    const to = { x: spot.x + (spot.nudgeX ?? 0), y: spot.y, turn: spot.turn };
    if (Math.hypot(piece.at.x - to.x, piece.at.y - to.y) < 0.001 && piece.turn === to.turn) continue;
    const r = h.apply(h.moveCommands(piece.id, to), `F1: ${piece.name} back to its photo spot`, [piece.id], { force: true });
    if (!r.ok) throw new Error(`Couldn't move ${piece.name}: ${r.error}`);
    moved.push(`${piece.name} from x ${(piece.at.x / FT).toFixed(2)} ft to ${(to.x / FT).toFixed(2)} ft`);
  }
  // Anything else still in a closet is a fault this script doesn't know how to place: stop rather than guess.
  const stillIn = inCloset(h);
  if (stillIn.length) throw new Error(`Still in a closet after the fix: ${stillIn.map(p => p.name).join(", ")}`);

  const after = describe(h, moved.length ? `After (moved ${moved.join("; ")})` : "After (nothing to move)");
  console.log(`  Worth a look ${before.problems} → ${after.problems}; in a closet ${before.closet} → ${after.closet}`);

  if (write && moved.length) {
    const keep = path.join(path.dirname(file), "pre-f1", path.basename(file));
    if (!fs.existsSync(keep)) { fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.writeFileSync(keep, original); }
    fs.writeFileSync(file, JSON.stringify(h.raw, null, original.includes("\n  ") ? 2 : undefined));
    console.log(`  wrote ${file} (the untouched copy is ${keep})`);
  }
}
