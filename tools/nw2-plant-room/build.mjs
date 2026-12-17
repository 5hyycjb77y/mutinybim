// SPDX-License-Identifier: Apache-2.0
import { build } from "esbuild";
import { readFile,writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const b=await build({entryPoints:[fileURLToPath(new URL("app.tsx",import.meta.url))],write:false,bundle:true,minify:true,platform:"browser",format:"iife",target:"es2022",metafile:true,define:{"process.env.NODE_ENV":'"production"'},legalComments:"inline"});
assert.equal(b.outputFiles.length,1);
assert.deepEqual(Object.values(b.metafile.outputs).flatMap(o=>o.imports),[]);
assert(Object.keys(b.metafile.inputs).some(f=>f.endsWith("/chain-witness.ts")));
const t=await readFile(new URL("template.html",import.meta.url),"utf8");
await writeFile(process.argv[2]??"The-Plant-Room-184.html",t.replace("/* SCRIPT */",()=>b.outputFiles[0].text.replace(/<\/script/gi,"<\\/script")));
