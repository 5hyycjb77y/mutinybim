// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { issue, presets, position, fanReadings } from "./proof.ts";
import { checkWitness, travelDigestOf, witnessDigest } from "../../packages/bim-lint/src/geometry/moves-answer.ts";
const ok=[];
const record=(name,f)=>{f();ok.push(name)};
const variants=Object.fromEntries(Object.entries(presets).map(([k,i])=>{const t=performance.now();return [k,{...issue(i),ms:performance.now()-t}]}));
const a=variants.Clear,b=variants.Blocked,c=variants["Not proven"];
record("away clear, complete",()=>{assert.equal(a.result.state,"clear");assert.deepEqual(a.result.prefix,{travel:90,includesLimit:true,limits:[]});assert.equal(a.reader.status,"ok");assert.equal(a.reader.obstacles.clear,true)});
record("exact stock contact",()=>{assert.equal(b.result.state,"blocked");assert.equal(b.result.firstContact.obstacleId,"jackshaft-journal");assert.equal(b.result.firstContact.linkId,"coupler");assert.equal(b.reader.obstacles.contactCheck,"re-derived");});
record("same extents only, not proven",()=>{assert.equal(c.result.state,"not-proven");assert.equal(c.result.firstContact,null);assert.equal(c.result.prefix.includesLimit,false);assert.equal(c.result.prefix.limits[0].kind,"uncertainty");assert.equal(c.reader.obstacles,undefined)});
const truth=Math.asin((159-14)/150)*180/Math.PI-45;
record("closed-form first contact in exact bracket",()=>{assert(b.result.firstContact.at[0]-45<=truth&&truth<=b.result.firstContact.at[1]-45)});
record("both parked margins ≥ 10 mm",()=>{for(const t of [0,90])assert(159-14-position(t).y>=10)});
record("50 mm move, positive throughout",()=>{assert.equal(presets.Clear.shaftMm-presets.Blocked.shaftMm,50);assert.equal(209-150-14,45)});
record("75° switch leaves real geometric reserve",()=>{const width=255*Math.cos(75*Math.PI/180)+12*Math.sin(75*Math.PI/180);
 const open=1-(8*width+100)/2000;assert(open>.50);assert.equal(a.reader.certifiedTo,135)});
record("fan scalar controls",()=>{const baseline=fanReadings(presets.Clear);assert(baseline.beltWrap>=120&&baseline.beltLength>=baseline.min&&baseline.beltLength<=baseline.max);assert.equal(baseline.fanRpm,900);
 const x=fanReadings({...presets.Clear,stretch:true,worn:true});assert(x.beltLength>x.max&&x.pitchClearance<3);});
const w=JSON.parse(b.bytes);
const edits=[
 ["schema",x=>x.schema="invalid"],["kind",x=>x.kind="path"],["digest",x=>x.digest="0"],["travel-digest",x=>x.travelDigest="0"],
 ["requested from",x=>x.driver.from=46],["requested to",x=>x.driver.to=134],["driver unit",x=>x.driver.unit="len"],["certified to",x=>x.certifiedTo=100],
 ["removed chain segment",x=>x.segments.shift()],["duplicated chain segment",x=>x.segments.push(x.segments[0])],
 ["first segment gap",x=>x.segments[0].from+=1],["reversed segment order",x=>x.segments.reverse()],
 ["removed obstacle claim",x=>delete x.obstacles],["rewritten obstacle id",x=>x.obstacles.obstacles[0].id="other"],
 ["changed contact obstacle",x=>x.obstacles.contact.obstacle="other"],["declared box moved",x=>x.obstacles.obstacles[0].pieces[0].points[0][0]+=100],
 ["contact certificate removed",x=>delete x.obstacles.contact],["duplicated body",x=>x.obstacles.bodies.push(x.obstacles.bodies[0])]
];
for(const [label,edit] of edits)record("tamper: "+label,()=>{const x=structuredClone(w);edit(x);assert.notEqual(JSON.stringify(x),b.bytes);assert.notEqual(checkWitness(x).status,"ok");});
for(const k of ["segment hole","fake head angle","contact with a moved journal"])record("re-sealed tamper: "+k,()=>{
 const x=structuredClone(w);
 if(k==="segment hole")x.segments.splice(1,1);
 else if(k==="fake head angle")x.segments[0].u[2]=[200,201];
 else for(const p of x.obstacles.obstacles[0].pieces[0].points)p[1]+=200;
 const {digest:_d,travelDigest:_t,...body}=x;
 x.travelDigest=travelDigestOf(body);x.digest=witnessDigest(body);
 const result=checkWitness(x);
 assert.notEqual(result.status,"ok",k);assert.notEqual(result.reason,"digest");assert.notEqual(result.reason,"travel-digest");
});
const summary={base:"99672179e7ae3288f2f5247f7e17f70c55f5b9db",firstContactClosedFormDeg:truth,checks:ok,
 presets:Object.fromEntries(Object.entries(variants).map(([key,v])=>[key,{ms:v.ms,state:v.result.state,contact:v.result.firstContact,prefix:v.result.prefix,reader:v.reader,digest:v.result.proof.witness.digest,travelDigest:v.result.proof.witness.travelDigest,bytes:Buffer.byteLength(v.bytes)}]))};
if(process.argv[2]){await writeFile(process.argv[2]+"/proof-summary.json",JSON.stringify(summary,null,2));for(const [k,v] of Object.entries(variants))await writeFile(process.argv[2]+"/"+k.toLowerCase().replace(/ /g,"-")+".json",v.bytes);}
console.log(JSON.stringify(summary,null,2));
