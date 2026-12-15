// SPDX-License-Identifier: Apache-2.0
// node PLAY/build-moves.mjs [path/to/Moves.html] from the repository root.
import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Select just the two actual kernel functions imported by the planar chain.
// Avoid pulling the entire BIM runtime into a single offline document.
const result = await build({
  loader: { ".css": "text" }, entryPoints: ["PLAY/moves.jsx"], bundle: true, platform: "browser", target: "es2022",
  jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, minify: true, write: false,
  plugins: [{ name: "kernel-digests", setup(b) {
    b.onResolve({ filter: /^@permitzip\/bim-kernel$/ }, () => ({ path: "digests", namespace: "moves" }));
    b.onLoad({ filter: /^digests$/, namespace: "moves" }, () => ({
      resolveDir: resolve("packages/bim-kernel/src"),
      contents: 'export { canonicalJson } from "./canonical"; export { sha256HexOf } from "./authorship/canonical";',
    }));
  } }],
});
const js = result.outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script");
await writeFile(process.argv[2] ?? "Moves.html", `<!doctype html><html lang="en" data-mutiny-scheme="system"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>Moves · Spatial machines · MutinyBIM</title></head><body><main id="root"></main><script>${js}
</script></body></html>`);
