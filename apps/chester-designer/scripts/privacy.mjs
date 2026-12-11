// The privacy check for the hosted build: nothing in dist/ may carry the town, the coordinates, an owner's name, a
// listing link or a photo. "519 Chester" is fine. `secrets` are the exact words and numbers read from the source
// model at build time (so they never sit in this repo); the generic checks below need no secrets at all.
//   node apps/chester-designer/scripts/privacy.mjs [dist]   (generic checks only, for a dist/ built elsewhere)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEXT = /\.(json|js|mjs|html|css|md|txt|gltf)$/i;
const PHOTO = /\.(jpe?g|png|webp|heic|heif|gif|avif|tiff?)$/i;
const GENERIC = [
  [/"(latitudeDeg|longitudeDeg|latitude|longitude)"\s*:/, "a coordinate field"],
  [/\b(realtor|zillow|mls[-# ]?\d|listing\.)/i, "a listing reference"],
];
// Links are fine in the app code (none are expected) but never in the house itself.
const MODEL_ONLY = [[/data:image\//i, "an embedded image"], [/https?:\/\/[^"\s]+/i, "a link"], [/"owner(Name)?"\s*:/i, "an owner field"]];

function* files(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) yield* files(p); else yield p; } }

/** Every finding, as "file: what". Empty means it passed. */
export function privacyCheck(dist, secrets = []) {
  const out = [];
  for (const file of files(dist)) {
    const rel = path.relative(dist, file);
    if (PHOTO.test(file)) { out.push(`${rel}: an image file (photos never ship)`); continue; }
    let text;
    if (TEXT.test(file)) text = fs.readFileSync(file, "utf8");
    else if (/\.glb$/i.test(file)) {
      // The GLB's JSON chunk names its parts and textures; embedded textures are checked for being photos by mime.
      const b = fs.readFileSync(file), len = b.readUInt32LE(12); text = b.subarray(20, 20 + len).toString("utf8");
      if (/"mimeType"\s*:\s*"image\/jpeg"/.test(text) && /exif|camera|photo/i.test(text)) out.push(`${rel}: a photo-like embedded JPEG`);
    } else continue;
    for (const s of secrets) if (s && text.includes(s)) out.push(`${rel}: contains a stripped site value (${s.length} chars)`);
    const rules = /house\.json$|\.gltf$|\.glb$/i.test(file) ? [...GENERIC, ...MODEL_ONLY] : GENERIC;
    for (const [re, what] of rules) { const m = text.match(re); if (m) out.push(`${rel}: ${what} (“${m[0].slice(0, 40)}”)`); }
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dist = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist"));
  const found = privacyCheck(dist);
  if (found.length) { console.error(`privacy check FAILED:\n  ${found.join("\n  ")}`); process.exit(1); }
  console.log(`privacy check passed (${dist})`);
}
