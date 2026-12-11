// Stage the GPU render package for the bookcase animations (for Colab; NOT run on the Mac).
//   node apps/chester-designer/scripts/bookcases-gpu-pkg.mjs <glb dir from bookcases-driver.js exportGlbs> [out dir]
// Writes <out>/chester-bookcases-gpu-pkg.zip holding: room-<k>.glb + leaf-<k>-<n>.glb, motion.json (each leaf's move from
// the twin/travel runs, the camera, a 24 fps eased timeline), bookcases_anim.py, bookcases_denoise.py,
// colab_bookcases.py and BRIEF.md. Default out: CHESTER-REAL/renders/bookcases/gpu-pkg/.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL");
const [glbs, outArg] = process.argv.slice(2);
const out = path.resolve(outArg ?? path.join(shared, "renders", "bookcases", "gpu-pkg"));
const dir = path.join(shared, "model", "bookcases");
const twin = JSON.parse(fs.readFileSync(path.join(dir, "bookcases-twin.report.json"), "utf8"));
const travel = JSON.parse(fs.readFileSync(path.join(dir, "bookcases-travel.json"), "utf8"));
const stage = fs.mkdtempSync(path.join(os.tmpdir(), "bc-gpu-"));

// 24 fps: hold ½ s open, 2½ s closing, hold ½ s, 2½ s opening, hold ½ s (6.6 s).
const ease = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const ramp = [...Array(61)].map((_, i) => Math.round(ease(i / 60) * 10000) / 10000);
const timeline = [...Array(12).fill(0), ...ramp, ...Array(12).fill(1), ...[...ramp].reverse(), ...Array(12).fill(0)];

const options = {};
for (const opt of twin.options) {
  const model = JSON.parse(fs.readFileSync(path.join(dir, opt.file), "utf8"));
  const tr = travel.options.find(o => o.key === opt.key);
  options[opt.key] = {
    title: opt.title, room: `room-${opt.key}.glb`,
    leaves: opt.movers.map((mv, i) => {
      const part = model.elements[mv.partId];
      if (mv.kind === "swing") return { mark: mv.mark, glb: `leaf-${opt.key}-${i}.glb`, kind: "swing", pivot: [part.position.x / 1000, part.position.y / 1000, 0], turnDeg: mv.travelMm * mv.axis[2] };
      const w = tr.movers.find(r => r.mark === mv.mark).world;
      return { mark: mv.mark, glb: `leaf-${opt.key}-${i}.glb`, kind: "slide", dir: [w.x, w.y, 0], travelM: mv.travelMm / 1000 };
    }),
  };
}
const motion = {
  note: "519 Chester living-room bookcases, design riff. Model metres, X east, Y north, Z up. s = 0 is each option's parked pose (slides: open; B: closed).",
  camera: { eye: [12.9, 10.15, 1.6], target: [8.29, 9.23, 1.15], fovDegVertical: 58 },
  light: [11.4, 9.6, 2.38], fps: 24, timeline, options,
};
fs.writeFileSync(path.join(stage, "motion.json"), JSON.stringify(motion, null, 1));
for (const f of fs.readdirSync(glbs).filter(f => f.endsWith(".glb"))) fs.copyFileSync(path.join(glbs, f), path.join(stage, f));
for (const f of ["bookcases_anim.py", "bookcases_denoise.py", "colab_bookcases.py"]) fs.copyFileSync(path.join(here, "render", f), path.join(stage, f));
fs.copyFileSync(path.join(here, "render", "BOOKCASES-GPU-BRIEF.md"), path.join(stage, "BRIEF.md"));
fs.mkdirSync(out, { recursive: true });
const zip = path.join(out, "chester-bookcases-gpu-pkg.zip");
fs.rmSync(zip, { force: true });
execFileSync("zip", ["-q", "-r", "-X", zip, "."], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`wrote ${zip} (${Math.round(fs.statSync(zip).size / 1e6)} MB; ${timeline.length} frames per option at 24 fps)`);
