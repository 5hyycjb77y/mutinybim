// SPDX-License-Identifier: Apache-2.0
// node tools/mechanisms/tideglass/build.mjs [output.html]
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || "dist/Linkage-Workshop.html");
const source = await readFile(resolve(here, "workshop.html"), "utf8");
const { outputFiles } = await build({ entryPoints: [resolve(here, "engine.ts")],
  platform: "browser", target: "es2022", bundle: true, format: "iife", globalName: "Workshop",
  legalComments: "inline", minify: true, write: false });
if (!source.includes("<!-- ENGINE -->")) throw Error("Workshop template is missing the engine slot");
await mkdir(dirname(file), { recursive: true });
await writeFile(file, source.replace("<!-- ENGINE -->", () => "<script>" + outputFiles[0].text + "</script>"));
console.log(file);
