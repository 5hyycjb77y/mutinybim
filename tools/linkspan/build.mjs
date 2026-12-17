// SPDX-License-Identifier: Apache-2.0
// From the repo root: node tools/linkspan/build.mjs [output.html]
import {build} from "esbuild";
import {readFile,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";

const here=dirname(fileURLToPath(import.meta.url)),require=createRequire(import.meta.url);
const template=await readFile(resolve(here,"terminal.html"),"utf8");
const license=await readFile(resolve(dirname(require.resolve("three")),"..","LICENSE"),"utf8");
const bundle=await build({entryPoints:[resolve(here,"main.mjs")],bundle:true,format:"iife",target:"es2022",
  platform:"browser",write:false,minify:true,charset:"utf8",metafile:true,legalComments:"inline"});
const javascript=bundle.outputFiles[0].text;
for(const native of ["joint-graph.ts","joint-graph-witness.ts","r25-m132.ts","r25-m134.ts","pave-nd-witness.ts"]){
  if(!Object.keys(bundle.metafile.inputs).some(k=>k.endsWith("/"+native)))throw Error("Missing "+native);
}
if(/<\/script/i.test(javascript))throw Error("Unescaped script");
const html=template.replace("@@SCRIPT@@",()=>javascript).replace("@@LICENSE@@",()=>license.replaceAll("&","&amp;").replaceAll("<","&lt;"));
const output=process.argv[2]||"Linkspan-179.html";
await writeFile(output,html);
console.log(output,Buffer.byteLength(html),"bytes · SHA256",createHash("sha256").update(html).digest("hex"));
