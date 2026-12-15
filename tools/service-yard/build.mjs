// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const local = path => fileURLToPath(new URL(path,import.meta.url));
const root = local("../../");
const out = resolve(process.argv[2] ?? "service-yard.html");
const template = await readFile(local("./service-yard.template.html"),"utf8");
const token = "/*__SERVICE_YARD_JS__*/";
assert.equal(template.split(token).length,2,"one inline bundle slot is required");
const bundle = await build({absWorkingDir: root,entryPoints:[local("./service-yard.ts")],write:false,bundle:true,
  platform:"browser",format:"iife",target:"es2022",minify:true,legalComments:"none",metafile:true});
assert.equal(bundle.outputFiles.length,1);
assert.equal(Object.values(bundle.metafile.outputs).flatMap(x => x.imports).length,0,"offline bundle must not contain any external import");
assert.ok(Object.keys(bundle.metafile.inputs).some(s=>s.endsWith("/vehicle-steer.ts")),"actual solver must be bundled");
assert.ok(Object.keys(bundle.metafile.inputs).some(s=>s.endsWith("/vehicle-steer-witness.ts")),"actual checker must be bundled");
const js = bundle.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
await writeFile(out,template.replace(token,()=>js),"utf8");
console.log("Built "+out+" ("+Buffer.byteLength(template)+ " template bytes, "+Buffer.byteLength(js)+" bundle bytes)");
