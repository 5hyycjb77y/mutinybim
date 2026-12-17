// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const local=path=>fileURLToPath(new URL(path,import.meta.url));
const root=local('../../');
const out=resolve(process.argv[2]??'night-bridge.html');
const template=await readFile(local('./night-bridge.template.html'),'utf8');
const token='/*__NIGHT_WATCH__*/';
assert.equal(template.split(token).length,2);
const compiled=await build({absWorkingDir:root,entryPoints:[local('./watch.mjs')],write:false,bundle:true,
  platform:'browser',format:'iife',target:'es2022',minify:true,legalComments:'inline',metafile:true});
assert.equal(compiled.outputFiles.length,1);
assert.deepEqual(Object.values(compiled.metafile.outputs).flatMap(x=>x.imports),[]);
for(const file of ['joint-graph.ts','joint-graph-witness.ts','r25-m174.ts','r25-m174-witness.ts','reader.mjs']){
  assert(Object.keys(compiled.metafile.inputs).some(p=>p.endsWith('/'+file)),file);
}
const require=createRequire(import.meta.url);
const license=await readFile(resolve(dirname(require.resolve('three')),'../LICENSE'),'utf8');
assert(!license.includes('-->'));
const js=compiled.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=template.replace(token,()=>js).replace('<!--__LICENSE__-->',()=>'<!-- Three.js\n'+license+'\n-->');
await writeFile(out,html,'utf8');
console.log('Built '+out+' ('+Buffer.byteLength(html)+' bytes). One self-contained document; no external imports.');
