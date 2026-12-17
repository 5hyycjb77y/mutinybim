import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { build } from "esbuild";
const here=p=>fileURLToPath(new URL(p,import.meta.url));
const result=await build({absWorkingDir:here("../../"),entryPoints:[here("show.tsx")],write:false,bundle:true,format:"iife",target:"es2022",jsx:"automatic",platform:"browser",
 minify:true,legalComments:"inline",metafile:true,define:{"process.env.NODE_ENV":'"production"'}});
assert.equal(result.outputFiles.length,1);
assert.equal(Object.values(result.metafile.outputs)[0].imports.length,0);
for(const file of ["tier-pave.ts","tier-pave-witness.ts","theme-provider.tsx","brand.tsx","three.module.js"])assert(Object.keys(result.metafile.inputs).some(k=>k.endsWith("/"+file)),file);
const template=await readFile(here("gondola.template.html"),"utf8");
const token="/*__GONDOLA__*/";assert.equal(template.split(token).length,2);
const html=template.replace(token,()=>result.outputFiles[0].text.replace(/<\/script/gi,"<\\/script"));
const out=resolve(process.argv[2]??"gondola-182.html");await writeFile(out,html);console.log(out,Buffer.byteLength(html),"bytes, offline");
