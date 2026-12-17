// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
const path=name=>fileURLToPath(new URL(name,import.meta.url));
const app=await build({entryPoints:[path("main.mjs")],target:"es2022",platform:"browser",format:"iife",bundle:true,
  write:false,minify:true,metafile:true,legalComments:"inline"});
const files=Object.keys(app.metafile.inputs);
for(const stem of ["joint-graph.ts","joint-graph-witness.ts","r25-m276.ts","r25-m276-witness.ts","grain-witness.mjs"])
  assert.ok(files.some(n=>n.endsWith("/"+stem)),stem);
assert.equal(Object.values(app.metafile.outputs).flatMap(x=>x.imports).length,0);
const template=await readFile(path("index.template.html"),"utf8");
const license=await readFile(path("../../node_modules/three/LICENSE"),"utf8");
const js=app.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
const html=template.replace("/*__GRAIN__*/",()=>"/*\n"+license+"\n*/\n"+js);
const dest=resolve(process.argv[2]??"Grain-Leg-178.html");
await writeFile(dest,html);
console.log(dest, Buffer.byteLength(html),"bytes · no external imports");
