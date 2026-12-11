// Stage the GPU render package for the x-ray film (for Colab; NOT run on the Mac).
//   node apps/chester-designer/scripts/xray-gpu-pkg.mjs <posted dir from xray-driver.js: glb/ and cards/> [work dir] [out dir]
// Writes <out>/chester-xray-gpu-pkg.zip holding the four layer GLBs, xray-scene.json, cards/*.png, xray_anim.py,
// xray_denoise.py, xray_cards.py, colab_xray.py and BRIEF.md. Defaults: work = CHESTER-REAL/renders/xray/work,
// out = CHESTER-REAL/renders/xray/gpu-pkg. Before zipping it runs the app's privacy check over the staged files with
// the site's own place name and coordinates (read from the source model, as build.mjs does, so they never sit in
// this repo), over every byte of every file, GLB binaries included. It refuses to zip on any hit.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { privacyCheck } from "./privacy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL");
const [posted, workArg, outArg] = process.argv.slice(2);
if (!posted) { console.error("usage: xray-gpu-pkg.mjs <posted dir> [work dir] [out dir]"); process.exit(2); }
const work = path.resolve(workArg ?? path.join(shared, "renders", "xray", "work"));
const out = path.resolve(outArg ?? path.join(shared, "renders", "xray", "gpu-pkg"));
const scene = JSON.parse(fs.readFileSync(path.join(work, "xray-scene.json"), "utf8"));
const stage = fs.mkdtempSync(path.join(os.tmpdir(), "xray-gpu-"));

for (const l of ["shell", "interior", "site", "equip"]) fs.copyFileSync(path.join(posted, "glb", `xray-${l}.glb`), path.join(stage, `xray-${l}.glb`));
fs.copyFileSync(path.join(work, "xray-scene.json"), path.join(stage, "xray-scene.json"));
fs.mkdirSync(path.join(stage, "cards"));
for (const c of scene.cards) fs.copyFileSync(path.join(posted, "cards", `${c.id}.png`), path.join(stage, "cards", `${c.id}.png`));
for (const f of ["xray_anim.py", "xray_denoise.py", "xray_cards.py", "colab_xray.py"]) fs.copyFileSync(path.join(here, "render", f), path.join(stage, f));
fs.copyFileSync(path.join(here, "render", "XRAY-GPU-BRIEF.md"), path.join(stage, "BRIEF.md"));

// ---- privacy: the place's own words and numbers, from the source model ----
const src = JSON.parse(fs.readFileSync(path.join(shared, scene.source.model), "utf8"));
const site = Object.values(src.elements).find(e => e?.kind === "site"), loc = site?.location ?? {};
const secrets = [];
if (typeof loc.label === "string") { secrets.push(loc.label); for (const part of loc.label.split(/[,/]/).map(s => s.trim())) if (part.length > 3) secrets.push(part); }
for (const k of ["latitudeDeg", "longitudeDeg"]) if (typeof loc[k] === "number") { secrets.push(loc[k].toFixed(2)); secrets.push(Math.abs(loc[k]).toFixed(2)); secrets.push(String(loc[k])); }
// The text cards are images the driver drew from the scene's own words (checked as text in xray-scene.json).
const findings = privacyCheck(stage, secrets).filter(f => !/^cards\/[a-z]+\.png: an image file/.test(f));
const bytes = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else bytes.push(p); } })(stage);
for (const f of bytes) { const b = fs.readFileSync(f); for (const s of secrets) if (s && b.includes(Buffer.from(s, "utf8"))) findings.push(`${path.relative(stage, f)}: a stripped site value in its bytes`); }
if (!secrets.length) findings.push("the source model has no site location to check against: check by hand");
if (findings.length) { console.error(`privacy check failed:\n  ${findings.join("\n  ")}`); process.exit(1); }

fs.mkdirSync(out, { recursive: true });
const zip = path.join(out, "chester-xray-gpu-pkg.zip");
fs.rmSync(zip, { force: true });
execFileSync("zip", ["-q", "-r", "-X", zip, "."], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`privacy check passed (${secrets.length} site values, ${bytes.length} files)`);
console.log(`wrote ${zip} (${Math.round(fs.statSync(zip).size / 1e6)} MB; ${scene.timeline.length} frames at ${scene.fps} fps)`);
