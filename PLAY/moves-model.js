// SPDX-License-Identifier: Apache-2.0
import { towerCrane, tierFixture } from "../packages/bim-moves/src/geometry/tier-pave-templates";
import { paveTier } from "../packages/bim-moves/src/geometry/tier-pave";
import { checkTierWitness } from "../packages/bim-moves/src/geometry/tier-pave-witness";
import { paveNdFixture } from "../packages/bim-moves/src/geometry/pave-nd-templates";
import { paveNd } from "../packages/bim-moves/src/geometry/pave-nd";
import { checkPaveNdWitness } from "../packages/bim-moves/src/geometry/pave-nd-witness";
import { checkSpatialLoop, spatialLoopFixture } from "../packages/bim-moves/src/geometry/spatial-loop";
import { checkSpatialLoopWitness } from "../packages/bim-moves/src/geometry/spatial-loop-witness";

export const machines = [
  { id: "M100", name: "The Tower Crane", scope: "A rolling trolley carries a level load on a taut two-part fall. The load must stay above the roof at every slew angle.",
    controls: [["Roof height", 2, 7, 0.1, "m"], ["Maximum payout", 3, 8, 0.1, "m"], ["Slew either side", 5, 40, 1, "°"], ["Split depth", 0, 7, 1, ""]],
    presets: [[4, 6, 30, 6], [6.4, 6, 30, 6], [4.7, 6, 30, 6], [4.7, 6, 30, 0]] },
  { id: "M247", name: "The SCARA", scope: "Two parallel hinges carry a vertical quill and a turning tool. Check four rigid pieces against a screen and a bench.",
    controls: [["Bench height", 0, 0.6, 0.01, "m"], ["Minimum quill", 0.1, 0.4, 0.01, "m"], ["Split level", 0, 3, 1, ""]],
    presets: [[0.03, 0.12, 2], [0.55, 0.12, 1], [0.04, 0.12, 0]] },
  { id: "M333", name: "The Sarrus Lift", scope: "Two perpendicular pairs of equal arms carry the same deck. Check its height between two inclusive stops. A flat elbow is singular.",
    controls: [["Ceiling", 0.45, 1, 0.01, "m"], ["Start angle", 0, 45, 1, "°"], ["End angle", 46, 90, 1, "°"]],
    presets: [[0.95, 30, 60], [0.7, 30, 60], [0.95, 0, 60]] },
  { id: "M255", name: "The Five-Axis Mill", scope: "Three lead screws move the spindle. Two rotary joints turn the stock. Check the squared distance between the tip and the stock datum, plus slab clearance.",
    controls: [["Minimum span²", 0.001, 0.2, 0.001, "m²"], ["Screw travel ±", 180, 1800, 180, "°"], ["Split depth", 0, 6, 1, ""]],
    presets: [[0.002, 1800, 4], [0.2, 180, 4], [0.04, 1800, 0]] },
  { id: "M246", name: "The Six-Axis Arm", scope: "Six geared hinges turn in their parent frames. Check tool-centre height and link clearance above the slab, with all six motors independent.",
    controls: [["Minimum height", 0.5, 3, 0.05, "m"], ["Motor travel ±", 5, 30, 1, "°"], ["Split depth", 0, 6, 1, ""]],
    presets: [[0.6, 30, 4], [2.8, 20, 4], [1.8, 30, 0]] },
  { id: "M250", name: "The Stewart Platform", scope: "Six independently adjustable struts hold one platform. A contraction must certify the same assembly throughout the box before its height can be checked.",
    controls: [["Upper stop", 0.998, 1.003, 0.0001, "m"], ["Length spread ±", 0.1, 5, 0.1, "mm"]],
    presets: [[1.001, 0.1], [0.999, 0.1], [1.001, 5]] },
];
const format = (x) => Number(x.toFixed(6));
const band = ([a, b]) => format(a) + "–" + format(b);
const pretty = s => (s ?? "none").replaceAll("_", " ").replaceAll("-", " ");
function scenario(i, [a, b, c, d]) {
  if (i === 0) return towerCrane({ roof: a, payout: b, slew: c, depth: d });
  if (i === 1) {
    const f = paveNdFixture("M247");
    f.maxLevel = c;
    f.joints[2].range = [b, 0.46];
    f.obstacles[1].w = [-0.1, a];
    return f;
  }
  if (i === 2) return { ...spatialLoopFixture("sarrus"), limits: [0.4, a], drivers: [[b, c]] };
  if (i === 5) {
    const move = spatialLoopFixture("stewart");
    move.limits = [0.997, a];
    move.drivers = [1, 1, 1, 1.25, 1.25, 1.25].map(x => [x - b / 1000, x + b / 1000]);
    return move;
  }
  const f = tierFixture(machines[i].id);
  f.maxDepth = c;
  f.requirements[0].limit = a;
  f.drivers.slice(i === 3 ? 2 : 0).forEach(v => { v.range = [-b, b]; });
  return f;
}

function prefixBoxes(proof, box, remaining, out = []) {
  if (out.length >= remaining) return out;
  if (!("split" in proof)) { out.push(box); return out; }
  const i = proof.split, [l, h] = box[i], m = (l + h) / 2;
  prefixBoxes(proof.left, box.map((q, j) => j === i ? [l, m] : q), remaining, out);
  prefixBoxes(proof.right, box.map((q, j) => j === i ? [m, h] : q), remaining, out);
  return out;
}
const relations = { ">": ">", ">=": "≥", "<=": "≤" };
export function run(i, settings) {
  const f = scenario(i, settings);
  const planar = i === 1, loop = i === 2 || i === 5;
  const request = planar ? f.joints.map(j => j.range) : null;
  const result = planar ? paveNd(f, request) : loop ? checkSpatialLoop(f) : paveTier(f);
  // The clipboard, the fallback and the reader all receive this exact string.
  const json = JSON.stringify(result.witness);
  const w = JSON.parse(json);
  const read = planar ? checkPaveNdWitness(w, { receiving: f, request }) : loop ? checkSpatialLoopWitness(w) : checkTierWitness(w, f);
  const ok = loop ? read.ok : read.status === "ok";
  const status = planar || loop ? result.row.status : result.rows[0].status;
  const reading = planar ? "All declared pieces strictly clear" : loop ? f.limits[0] + " m ≤ height ≤ " + f.limits[1] + " m"
    : ["Load underside", "", "", "Tip to datum²", "Tool height"][i] + " " + relations[f.requirements[0].relation] + " " + settings[0] + (i === 3 ? " m²" : " m");
  const requested = planar ? f.joints.map(j => j.id + " " + band(j.range) + (j.kind === "R" ? "°" : " m")).join(" · ")
    : loop ? (i === 2 ? band(f.drivers[0]) + "°" : "3 × " + band(f.drivers[0]) + " m · 3 × " + band(f.drivers[3]) + " m")
    : f.drivers.map(x => x.id + " " + band(x.range) + (x.unit === "deg" ? "°" : " m")).join(" · ");
  let verified = "Reader rejected the evidence", boxes = [], at = null;
  if (ok) {
    if (loop) {
      verified = read.verified ? "Full kinematic range · " + read.cells + (read.cells === 1 ? " cell" : " cells") : "EMPTY prefix · no closure certified";
      at = result.row.at;
    } else if (planar) {
      const { clear, total } = read.verified;
      verified = clear === total ? "Full box · " + read.count.clear + " clear cells" : clear === "0" ? "EMPTY clear prefix · no clear cells"
        : clear + " / " + total + " volume units clear · disjoint cells";
    } else {
      const { prefix, leaves, contact } = read.summary;
      verified = prefix === leaves ? "Full box · " + leaves + (leaves === 1 ? " clear cell" : " clear cells")
        : !prefix ? "EMPTY clear prefix · first cell did not pass" : "Clear prefix only · first " + prefix + " of " + leaves + " cells";
      if (prefix < leaves) boxes = prefixBoxes(w.obstacles.proof, result.requested, prefix);
      at = contact?.at ?? result.rows[0].at;
    }
  }
  return { json, ok, status: pretty(status), verdict: pretty(result.verdict), stop: pretty(result.stop === "certified" ? null : result.stop),
    reader: ok ? "Accepted" : "Rejected", requested, verified, reading, boxes, at, digest: w.digest };
}
