// node --import tsx apps/chester-designer/scripts/walls-report.mts <house.json>: every wall's call and the beams, in the terminal.
import fs from "node:fs";
import { House } from "../src/house";
import { callWalls, wallName, type Framing } from "../src/walls";
import { sizeBeam } from "../src/beam";
import { OLD_WALLS } from "../src/chester";

const d = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const h = new House(d.model ?? d);
for (const framing of ["joists", "trusses"] as Framing[]) {
  console.log(`\n== ${framing}`);
  const calls = callWalls(h.walls(), h.rooms(), framing, OLD_WALLS.map(o => o.wall));
  for (const c of calls) if (c.verdict !== "outside") console.log(c.verdict.padEnd(8), c.id.padEnd(28), `${c.length.toFixed(2)} m`, c.tributary ? `trib ${c.tributary.toFixed(2)} m` : "", "|", wallName(c.rooms), "|", c.why);
  for (const c of calls.filter(c => c.verdict === "likely")) {
    const b = sizeBeam(c.length, c.tributary!);
    console.log(`  beam ${c.id}: span ${b.spanFt.toFixed(1)} ft, trib ${b.tributaryFt.toFixed(1)} ft, ${b.plf.toFixed(0)} plf, M ${b.momentLbFt.toFixed(0)} lb-ft, ends ${b.endLb.toFixed(0)} lb -> ${b.pick?.section.name ?? "none"} (M ${b.pick?.moment.toFixed(2)}, V ${b.pick?.shear.toFixed(2)}, defl ${b.pick?.deflectionIn.toFixed(2)} in) ~$${b.ballpark}`);
  }
}
