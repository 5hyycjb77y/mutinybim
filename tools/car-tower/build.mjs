// SPDX-License-Identifier: Apache-2.0
import { build } from "esbuild";
import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const local = p=>fileURLToPath(new URL(p,import.meta.url));
const out = resolve(process.argv[2] ?? "car-tower.html");
const template=await readFile(local("./tower.html"),"utf8");
const license=await readFile(local("../../node_modules/three/LICENSE"),"utf8");
const options={
  absWorkingDir:local("../../"),
  bundle:true,write:false,platform:"browser",target:"es2022",format:"iife",
  minify:true,legalComments:"inline",metafile:true,
  alias:{"@permitzip/bim-kernel":local("./kernel-imports.mjs")},
};
const worker=await build({...options,entryPoints:[local("./worker.mjs")]});
const bundle=await build({...options,entryPoints:[local("./main.mjs")],
  define:{CAR_TOWER_WORKER:JSON.stringify(worker.outputFiles[0].text)},
});
for (const pack of [worker,bundle]) {
  assert.equal(pack.outputFiles.length,1);
  assert.equal(Object.values(pack.metafile.outputs).flatMap(r=>r.imports).length,0);
  for(const name of ["joint-graph","pave-nd","scissor"]) for(const suffix of [".ts","-witness.ts"]) {
    assert.ok(Object.keys(pack.metafile.inputs).some(path=>path.endsWith("/"+name+suffix)),name+suffix);
  }
}
const token="/*__CAR_TOWER__*/";
assert.equal(template.split(token).length,2);
const js=bundle.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
const html=template.replace(token,()=>"/*\n"+license+"\n*/\n"+js);
await writeFile(out,html);
console.log("Car Tower built · "+Buffer.byteLength(html)+" bytes · "+out);
