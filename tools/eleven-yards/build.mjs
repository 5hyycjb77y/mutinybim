// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
const at=p=>fileURLToPath(new URL(p,import.meta.url));
const result=await build({absWorkingDir:at('../../'),entryPoints:[at('./app.jsx')],write:false,bundle:true,
 format:'iife',platform:'browser',target:'es2022',minify:true,legalComments:'inline',metafile:true,
 define:{'process.env.NODE_ENV':'"production"'}});
assert.ok(Object.keys(result.metafile.inputs).some(p=>p.endsWith('/joint-graph-witness.ts')));
assert.ok(Object.keys(result.metafile.inputs).some(p=>p.endsWith('/theme-provider.tsx')));
assert.deepEqual(Object.values(result.metafile.outputs).flatMap(x=>x.imports),[]);
const require=createRequire(import.meta.url);
const licenses=(await Promise.all(['three','react','react-dom'].map(async pkg=>{
 const mod=require.resolve(pkg);
 const dir=pkg==='three'?resolve(dirname(mod),'..'):dirname(mod);
 return (await readFile(resolve(dir,'LICENSE'),'utf8')).replaceAll('--','–');
}))).join('\n');
const css=await readFile(at('./style.css'),'utf8');
const js=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Eleven Yards · Moves №192</title><!-- '+licenses+' --><style>'+css+'</style><div id="root"></div><script>'+js+'</script></html>';
await writeFile(resolve(process.argv[2]??'Eleven-Yards-192.html'),html);
console.log('One offline page: '+Buffer.byteLength(html)+' bytes');
