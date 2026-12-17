// SPDX-License-Identifier: Apache-2.0
import {build} from "esbuild";
import {readFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const here = name => fileURLToPath(new URL(name,import.meta.url));
const out = await build({entryPoints:[here("app.tsx")],bundle:true,write:false,platform:"browser",format:"iife",target:"es2022",minify:true,charset:"utf8",metafile:true,jsx:"automatic",legalComments:"inline"});
const script=out.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
for(const n of ["tier-pave.ts","tier-pave-witness.ts","theme-provider.tsx","brand.tsx"])
  if(!Object.keys(out.metafile.inputs).some(k=>k.endsWith("/"+n)))throw Error("Missing native module: "+n);
await writeFile(process.argv[2]??"Back-Office-191.html",(await readFile(here("template.html"),"utf8")).replace("@@SCRIPT@@",()=>script));
