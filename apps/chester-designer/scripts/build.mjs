// Build the designer's app into apps/chester-designer/dist/: a static site, no server, no npm.
//   ~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/build.mjs [--model <model.json>] [--assets <dir>] [--ask <worker url>] [--feedback <worker url>]
// It bakes the most finished Chester model (the floors twin, on the exterior twin, on the measured kitchen twin; else
// the next one down the chain; else lane 1's chester-dressed; else chester-base) with the town,
// coordinates and any links or photos stripped, copies the furniture GLBs, bundles the app with the repo's own esbuild,
// and fails if the privacy check finds anything left. Run from anywhere.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { privacyCheck } from "./privacy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, ".."), repo = path.resolve(app, "../.."), dist = path.join(app, "dist");
const require = createRequire(path.join(repo, "package.json"));
const esbuild = require("esbuild");
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const shared = path.resolve(repo, "..", "CHESTER-REAL");

// ---- 1. the model: the first that exists, most finished first (each twin is built on the one after it) ----
const candidates = arg("model") ? [arg("model")] : ["floors/chester-floors.model.json", "exterior/chester-exterior.model.json", "kitchen/chester-kitchen.model.json", "chester-dressed.model.json", "chester-base.model.json"].map(f => path.join(shared, "model", f));
const source = candidates.find(f => fs.existsSync(f));
if (!source) throw new Error(`No Chester model found (looked for ${candidates.join(", ")}).`);
const model = JSON.parse(fs.readFileSync(source, "utf8"));
const assetsDir = arg("assets") ?? path.join(shared, "assets");

// What must never ship, read from the source itself so the words never sit in this repo: the site's place name and
// its parts, and the coordinates.
const site = Object.values(model.elements).find(e => e?.kind === "site");
const loc = site?.location ?? {};
const secrets = [];
if (typeof loc.label === "string") { secrets.push(loc.label); for (const part of loc.label.split(/[,/]/).map(s => s.trim())) if (part.length > 3) secrets.push(part); }
for (const k of ["latitudeDeg", "longitudeDeg"]) if (typeof loc[k] === "number") { secrets.push(loc[k].toFixed(2)); secrets.push(Math.abs(loc[k]).toFixed(2)); secrets.push(String(loc[k])); }

// The sun needs only how far from the equator, and only roughly: a 5° band, never the place.
const sun = { latBandDeg: typeof loc.latitudeDeg === "number" ? Math.round(loc.latitudeDeg / 5) * 5 : 50, trueNorthDeg: site?.trueNorthDeg ?? 0 };

// ---- 2. furniture: lane 2's GLB on every part type that has one and doesn't carry it yet ----
// Same effect as lane 2's attach-furniture.ts (rendering.attachVisualAsset): only definition.visualAsset changes, so the
// kernel's boxes, fits and clash checks are untouched. A model that already carries the URIs is left as it is.
const FURNITURE = "/chester/furniture/";
let attached = 0;
for (const el of Object.values(model.elements)) {
  if (el?.kind !== "part_type" || el.definition?.visualAsset) continue;
  if (fs.existsSync(path.join(assetsDir, `${el.id}.glb`))) { el.definition.visualAsset = { uri: `${FURNITURE}${el.id}.glb`, format: "glb" }; attached++; }
}

// ---- 3. strip ----
const glbs = new Map(); const stripped = [];
if (site) { if (site.location) stripped.push("site.location"); delete site.location; if (site.authoredRev) delete site.authoredRev.location; }
(function walk(o, at) {
  if (!o || typeof o !== "object") return;
  for (const [k, v] of Object.entries(o)) {
    const here = `${at}.${k}`;
    if (typeof v === "string") {
      if (k === "uri" && /\.(glb|gltf)(\?.*)?$/i.test(v) && !v.startsWith("data:")) {
        // A furniture mesh: served at /chester/furniture/<part-type>.glb (agreed with lane 2 in CHESTER-REAL/README.md).
        const base = path.basename(v.split("?")[0]); glbs.set(base, path.join(assetsDir, base)); o[k] = `${FURNITURE}${base}`; continue;
      }
      if (/^data:image\//i.test(v) || /https?:\/\//i.test(v) || /\b(owner|listing url|realtor|mls)\b/i.test(v) && v.length > 40) { delete o[k]; stripped.push(here); continue; }
      if (secrets.some(s => v.includes(s))) { delete o[k]; stripped.push(here); }
    } else walk(v, here);
  }
})(model, "model");

// ---- 4. write dist ----
fs.rmSync(dist, { recursive: true, force: true });
const furnDir = path.join(dist, FURNITURE);
fs.mkdirSync(furnDir, { recursive: true });
// The baked house's stamp: a returning visitor's saved copy carries the stamp it was made from, and the app offers the
// new house when the two differ (src/fresh.ts). A hash of what ships, so rebuilding the same model keeps the stamp.
const baked = createHash("sha256").update(JSON.stringify(model)).digest("hex").slice(0, 16);
fs.writeFileSync(path.join(dist, "house.json"), JSON.stringify({ model, sun, baked }));
let copied = 0;
for (const [base, from] of glbs) { if (fs.existsSync(from)) { fs.copyFileSync(from, path.join(furnDir, base)); copied++; } else console.warn(`  missing GLB: ${base} (the box shows instead)`); }
for (const f of fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : []) if (/LICENSES?\.md$/i.test(f)) fs.copyFileSync(path.join(assetsDir, f), path.join(furnDir, f));
// The GLBs are Draco-compressed: ship three's decoder so the site never fetches code from a third party.
const draco = path.join(path.join(repo, "node_modules/three"), "examples/jsm/libs/draco");
fs.mkdirSync(path.join(dist, "draco"));
for (const f of ["draco_decoder.js", "draco_decoder.wasm", "draco_wasm_wrapper.js"]) fs.copyFileSync(path.join(draco, f), path.join(dist, "draco", f));

fs.copyFileSync(path.join(app, "index.html"), path.join(dist, "index.html"));
for (const f of fs.readdirSync(path.join(app, "public"))) fs.copyFileSync(path.join(app, "public", f), path.join(dist, f));
fs.copyFileSync(require.resolve("manifold-3d/manifold.wasm"), path.join(dist, "manifold.wasm"));
fs.copyFileSync(path.join(path.dirname(require.resolve("@thatopen/fragments")), "Worker", "worker.mjs"), path.join(dist, "fragments-worker.mjs"));

const t0 = Date.now();
await esbuild.build({
  absWorkingDir: repo,
  entryPoints: [path.join(app, "src/start.ts")],
  bundle: true, splitting: true, format: "esm", platform: "browser", target: "es2022",
  outdir: dist, entryNames: "app", chunkNames: "chunk-[hash]", minify: true, sourcemap: false, legalComments: "external",
  external: ["node:*"], logLevel: "warning",
  define: { "process.env.NODE_ENV": '"production"', __ASK_URL__: JSON.stringify(arg("ask") ?? ""), __FEEDBACK_URL__: JSON.stringify(arg("feedback") ?? ""), __BUILT__: JSON.stringify(new Date().toISOString().slice(0, 16).replace("T", " ")) },
  loader: { ".wasm": "file" },
});

// ---- 5. privacy check: fail the build if anything is left ----
const found = privacyCheck(dist, secrets);
const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log(`model   ${path.relative(repo + "/..", source)} (${Object.keys(model.elements).length} elements; stamp ${baked}; stripped ${stripped.length}: ${stripped.slice(0, 6).join(", ")}${stripped.length > 6 ? ", …" : ""})`);
console.log(`assets  ${copied} GLB${copied === 1 ? "" : "s"} from ${path.relative(repo + "/..", assetsDir)} (${attached} attached at bake time) → ${FURNITURE}`);
console.log(`bundle  ${((Date.now() - t0) / 1000).toFixed(1)} s; dist ${(size(dist) / 1e6).toFixed(1)} MB`);
if (found.length) { console.error(`privacy check FAILED: ${found.length} finding(s)`); for (const f of found.slice(0, 20)) console.error(`  ${f}`); process.exit(1); }
console.log("privacy check passed: no town, coordinates, links or photos in dist/");
