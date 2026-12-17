// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { build } from "esbuild";
const here=p=>fileURLToPath(new URL(p,import.meta.url));
const target=resolve(process.argv[2]??"forge-bay.html");
const res=await build({absWorkingDir:here("../../"),entryPoints:[here("show.ts")],platform:"browser",bundle:true,
  format:"iife",write:false,minify:true,legalComments:"none",metafile:true,target:"es2022"});
assert.equal(res.outputFiles.length,1);
assert.equal(Object.values(res.metafile.outputs).flatMap(o=>o.imports).length,0);
for(const path of ["joint-graph.ts","joint-graph-witness.ts","tier-pave.ts","tier-pave-witness.ts","three.module.js"])
  assert.ok(Object.keys(res.metafile.inputs).some(f=>f.endsWith("/"+path)),path);
const source=await readFile(here("index.html"),"utf8");
const three=await readFile(here("../../node_modules/three/LICENSE"),"utf8");
const token="/*__FORGE_BUNDLE__*/";
assert.equal(source.split(token).length,2);
const js=res.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
const data=source.replace(token,()=>"/*!\n"+three+"*/\n"+js);
await writeFile(target,data);
console.log("The Forge Bay · "+Buffer.byteLength(data)+" bytes · no external imports");
