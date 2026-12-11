// Slim the bookcase GLBs for a GPU package that has to travel without a person at the Mac (proof v2b: ~30 MB budget).
//   node apps/chester-designer/scripts/bookcases-slim-glb.mjs <in dir> <out dir> [--tex 512] [--quality 82]
// For every *.glb in <in dir>: dedup (the viewer's exporter writes one PNG per material, mostly identical), prune,
// weld, flatten + join (hundreds of small meshes become one per material), then every texture becomes a JPEG
// (KHR_texture_basisu/Draco are out: the editor breaks on Draco, and Blender's importer reads plain JPEG) no bigger
// than --tex. No geometry decimation: the parts are boxes already, so a simplifier would only bend edges.
// Uses @gltf-transform/{core,extensions,functions} and sharp from the workspace's node_modules (present there but not
// declared by this app: this script fails loudly if they go missing).
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join, prune, textureCompress, weld } from "@gltf-transform/functions";
import sharp from "sharp";

const [inDir, outDir] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const TEX = opt("tex", 512), Q = opt("quality", 82);
if (!inDir || !outDir) throw new Error("usage: bookcases-slim-glb.mjs <in dir> <out dir> [--tex 512] [--quality 82]");
fs.mkdirSync(outDir, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let total = 0;
for (const f of fs.readdirSync(inDir).filter(f => f.endsWith(".glb")).sort()) {
  const before = fs.statSync(path.join(inDir, f)).size;
  const doc = await io.read(path.join(inDir, f));
  doc.getRoot().listExtensionsUsed().filter(e => e.extensionName === "KHR_lights_punctual").forEach(e => e.dispose()); // the viewer's lights: the render sets its own
  await doc.transform(
    dedup(), prune(), weld(), flatten(), join({ keepNamed: false }), dedup(), prune(),
    textureCompress({ encoder: sharp, targetFormat: "jpeg", resize: [TEX, TEX], quality: Q }),
  );
  const out = path.join(outDir, f);
  await io.write(out, doc);
  const after = fs.statSync(out).size; total += after;
  console.log(`${f}: ${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(2)} MB (${doc.getRoot().listMeshes().length} meshes, ${doc.getRoot().listTextures().length} textures)`);
}
console.log(`total ${(total / 1e6).toFixed(2)} MB → ${outDir}`);
