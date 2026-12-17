// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {presets} from './geometry.mjs';
import {inspectTube,CONTROL_FEED} from './inspection.mjs';

const rad=Math.PI/180;
const plus=(a,b)=>a.map((t,j)=>t+b[j]),minus=(a,b)=>a.map((t,j)=>t-b[j]), times=(a,s)=>a.map(x=>x*s);
const prod=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>Math.sqrt(prod(a,a)),unit=a=>times(a,1/len(a));
const close=(a,b,t=1e-8)=>assert.ok(len(minus(a,b))<t,[a,b]);
function cad(v,r){
 return v.slice(1,-1).flatMap((p,i)=>{
  const u=unit(minus(p,v[i])),w=unit(minus(v[i+2],p)),co=prod(u,w);
  const trim=r[i]*Math.sqrt((1-co)/(1+co));
  return [minus(p,times(u,trim)),plus(p,times(w,trim))];
 });
}
// Test-only matrix reconstruction from the raw topology and rows. No production
// trim, transform, CAD/receipt functions or comparison are used to compute expectations.
function rebuild(input){
 const reverse=input.route==='reverse',v=reverse?input.vertices.toReversed():input.vertices;
 let u=unit(minus(v[1],v[0])), n=unit(cross(u,minus(v[2],v[1]))),p=v[0];
 const ends=[];
 for(const row of input.rows){
  const b=row.B*rad,t=(row.C-row.springback)*rad;
  n=plus(times(n,Math.cos(b)),times(cross(n,u),Math.sin(b)));
  const w=cross(n,u);
  const s=plus(p,times(u,row.Y));
  p=plus(s,plus(times(u,row.r*Math.sin(t)),times(w,2*row.r*Math.sin(t/2)**2)));
  ends.push(s,p);
  u=plus(times(u,Math.cos(t)),times(w,Math.sin(t)));
 }
 return reverse?ends.toReversed():ends;
}
const checks=[], cases=[];
for(const route of ['forward','reverse','long'])for(const perturbed of [false,true]){
 const v=inspectTube(presets.catch,route,perturbed), a=cad(v.vertices,v.radii),b=rebuild(v);
 const independentResiduals=a.map((p,i)=>len(minus(p,b[i])));
 assert.deepEqual(v.marks.map(t=>t.id),['T1','T2','T3','T4','T5','T6']);
 for(let i=0;i<6;i++){
  close(v.marks[i].drawing,a[i]);close(v.marks[i].measured,b[i]);
  assert.ok(Math.abs(v.marks[i].residual-independentResiduals[i])<1e-8);
 }
 assert.equal(v.pass,!perturbed);
 const expected=perturbed?(route==='reverse'?[.25,.25,.25,.25,0,0]:[0,0,.25,.25,.25,.25]):[0,0,0,0,0,0];
 assert.ok(independentResiduals.every((v,i)=>Math.abs(v-expected[i])<1e-8));
 for(let i=0;i<3;i++)for(let j=0;j<3;j++)assert.ok(Math.abs(prod(v.release.axes[i],v.release.axes[j])-(i===j?1:0))<1e-8);
 const det=prod(cross(v.release.axes[0],v.release.axes[1]),v.release.axes[2]);assert.ok(Math.abs(det-1)<1e-8);
 const sameEndpoints= v.endpoints.drawing.map((p,i)=> len(minus(p,v.endpoints.measured[i])));
 if(!perturbed)assert.ok(sameEndpoints.every(x=>x<1e-8));
 checks.push(route+(perturbed?' deliberate +0.25 mm feed offset caught':' all six points and end datums agree'));
 cases.push({route,feedControl:perturbed,tolerance:v.tolerance,passes:v.pass,maximum:v.maximum,
  marks:v.marks,independentResiduals,endResiduals:sameEndpoints,vertices:v.vertices,radii:v.radii,rows:v.rows,
  programMarks:v.programMarks,release:v.release});
}
const normal=cases.find(x=>!x.feedControl&&x.route==='forward');
for(const c of cases.filter(x=>!x.feedControl)) c.marks.forEach((p,i)=>close(p.measured,normal.marks[i].measured));
checks.push('Same drawing coordinates across forward, reverse, and long roll before display transforms');
assert.equal(CONTROL_FEED,.25);
const evidence={schema:'moves.bend-shop.inspection.v2',units:'mm',toleranceMm:.10,feedControlMm:.25,
 method:'Raw CAD corner bisectors + separately implemented local-frame walk from YBC. The part is clocked in the original drawing frame; no best fit, outline matching, or receipt verdict is involved.',
 checks,cases};
const out=process.argv[2]??'evidence';await mkdir(out,{recursive:true});await writeFile(join(out,'inspection-audit.json'),JSON.stringify(evidence,null,2)+'\n');
console.log('Independent inspection: '+checks.length+' cases/checks, 36 registered point comparisons plus six nominal endpoint controls.');
