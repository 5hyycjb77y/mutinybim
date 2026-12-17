// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {build} from "esbuild";
const here=p=>fileURLToPath(new URL(p,import.meta.url));
const result=await build({absWorkingDir:here("../../"),entryPoints:[here("show.tsx")],platform:"browser",bundle:true,format:"iife",write:false,minify:true,jsx:"automatic",metafile:true,target:"es2022",legalComments:"none"});
assert.equal(result.outputFiles.length,1);
assert.equal(Object.values(result.metafile.outputs).flatMap(r=>r.imports).length,0);
for(const x of ["joint-graph.ts","joint-graph-witness.ts","theme-provider.tsx","brand.tsx"])assert.ok(Object.keys(result.metafile.inputs).some(f=>f.endsWith("/"+x)),x);
const license=await readFile(here("../../node_modules/three/LICENSE"),"utf8");
const html=await readFile(here("index.html"),"utf8");
const target=resolve(process.argv[2]??"The-Hatchway-186.html");
assert.equal(html.split("/*__HATCH_BUNDLE__*/").length,2);
await writeFile(target,html.replace("/*__HATCH_BUNDLE__*/",()=> "/*! "+license+" */\n"+result.outputFiles[0].text.replace(/<\/script/gi,"<\\/script")));
console.log(target);
