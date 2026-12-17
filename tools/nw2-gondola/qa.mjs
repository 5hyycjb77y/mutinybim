// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import * as g from "./proof.ts";
import {sealTier} from "../../packages/bim-lint/src/geometry/tier-pave-witness.ts";
import {displayCue} from "./controls/simulation.mjs";
const dst=resolve(process.argv[2]??"out/evidence");await mkdir(dst,{recursive:true});
const hashes = s=>createHash("sha256").update(s).digest("hex");
const expected={low:"blocked",high:"clear",unresolved:"not_proven"};
const evidence={node:process.version,presets:{},controls:[],endpoints:[],tamper:[],auxiliary:{},closedForm:{poses:0,maxDifferenceM:0}};
const write=(name,data)=>writeFile(resolve(dst,name),JSON.stringify(data,null,2)+"\n");
const ms=t=>Number((performance.now()-t).toFixed(3));
let blocked;
for(const [key,v] of Object.entries(g.presets)){
 let t=performance.now();const f=g.crown(v),a=g.paveTier(f),solverMs=ms(t);
 t=performance.now();const reader=g.checkTierWitness(a.witness,f),readerMs=ms(t);
 assert.equal(a.verdict,expected[key]);assert.equal(reader.status,"ok");
 assert.deepEqual(reader.summary,a.witness.obstacles.summary);
 const wire=JSON.stringify(a.witness);
 assert.equal(await readFile(resolve(dst,"browser-"+key+".json"),"utf8"),wire,"offline/native receipt exact bytes "+key);
 evidence.presets[key]={fixture:v,solverMs,readerMs,verdict:a.verdict,stop:a.stop,contact:a.contact,prefixLeaves:a.prefix,totalLeaves:a.leaves,unresolvedLeaves:a.unresolved,wireBytes:Buffer.byteLength(wire),sha256:hashes(wire)};
 if(key==="unresolved"){assert.equal(a.prefix,0);assert.equal(a.stop,"depth-limit")}
 if(key==="low")blocked=a;
}
for(const angle of [0,90]){
 const f=g.crown(g.presets.low,[angle,angle]),a=g.paveTier(f),r=g.checkTierWitness(a.witness,f);
 assert.equal(a.verdict,"clear");assert.equal(r.status,"ok");
 const p=a.witness.obstacles.proof;assert.ok("swept" in p);
 let bound=Infinity;
 for(const box of p.swept) for(const o of f.obstacles){
  const gap=Math.max(...box.flatMap(([lo,hi],i)=>[o.min[i]-hi,lo-o.max[i]]));
  bound=Math.min(bound,gap);
 }
 assert(bound>=.3);evidence.endpoints.push({angle,conservativeMinSeparationM:bound});
}
const hit=blocked.contact.at[0].reduce((a,b)=>(a+b)/2),v=g.presets.low;
const probe=g.tierPoseAt(g.crown(v),[hit,v.luff,v.payout]).centres[1];
assert(probe.every((x,i)=>x>g.FIN.min[i]&&x<g.FIN.max[i]));evidence.witnessPointM=probe;
let t0=performance.now();
for(let i=0;i<=360;i++){
 const phi=i/4, luff=v.luff*Math.PI/180,t=phi*Math.PI/180;
 const r=12*Math.cos(luff), e=[r*Math.cos(t),r*Math.sin(t),3+12*Math.sin(luff)-v.payout];
 const q=g.tierPoseAt(g.crown(v),[phi,v.luff,v.payout]).centres[0];
 for(let j=0;j<3;j++)evidence.closedForm.maxDifferenceM=Math.max(evidence.closedForm.maxDifferenceM,Math.abs(e[j]-q[j]));
 evidence.closedForm.poses++;
}
assert(evidence.closedForm.maxDifferenceM<1e-10);evidence.closedForm.comparisonMs=ms(t0);
evidence.closedForm.scope="Cradle origin by rotation-matrix composition: 12 cos(luff) [cos(slew), sin(slew)], z=3+12 sin(luff)−payout; not an independent certificate";
for(const build of [g.davit,g.monorail,g.pantograph]){
 const f=build(),a=g.paveTier(f),r=g.checkTierWitness(a.witness,f);assert.equal(r.status,"ok");
 assert.equal(a.verdict,build===g.davit?"blocked":"clear");
 evidence.auxiliary[build.name]={verdict:a.verdict,rows:a.rows,contact:a.contact,reader:r.status,verifiedLeaves:a.prefix,requestedLeaves:a.leaves,firstContact:"Not isolated by tier witness"};
 await write(build.name+"-witness.json",a.witness);
}
const fa=g.crown(g.presets.high);fa.drivers[1].range=[38,60];const left=g.crown(v,[0,34]),right=g.crown(v,[67,90]);
for(const [k,f] of [["clearLuffBand",fa],["leftFlank",left],["rightFlank",right]]){
 const a=g.paveTier(f);assert.equal(a.verdict,"clear");assert.equal(g.checkTierWitness(a.witness,f).status,"ok");
 await write(k+".json",a.witness);evidence.auxiliary[k]={verdict:a.verdict,digest:a.witness.digest,requested:a.requested};
}
assert(g.tilt(.04)<1 && g.tilt(.14)>1);
assert.equal(g.socketGap([0,12,24,36]),12);assert.equal(g.socketGap([0,12,36]),24);
assert.equal(g.socketGap([0,12,12,36]),null);
const p=g.crown(v),leaf=x=>"split"in x?leaf(x.left):x;
const mutations=[
 ["false verdict",w=>w.obstacles.summary.verdict="clear"],["false prefix",w=>w.obstacles.summary.prefix=100],
 ["bad leaves",w=>w.obstacles.summary.leaves=1],["wrong stop",w=>w.obstacles.summary.stop=null],
 ["erased contact",w=>w.obstacles.summary.contact=null],["wrong pair",w=>w.obstacles.summary.contact.body="Boom"],
 ["wrong contact angle",w=>w.obstacles.summary.contact.at[0][1]=20],["altered body",w=>w.obstacles.bodies[0].half[0]=2],
 ["removed body",w=>w.obstacles.bodies.pop()],["altered obstacle",w=>w.obstacles.obstacles[0].max[2]=2],
 ["removed fin",w=>w.obstacles.obstacles.shift()],["swapped obstacles",w=>w.obstacles.obstacles.reverse()],
 ["forged bounds",w=>leaf(w.obstacles.proof).swept[0][0]=[-1,1]],["forged separation",w=>leaf(w.obstacles.proof).axes[0]*=-1],
 ["wrong split",w=>w.obstacles.proof.split=1],["swapped subtrees",w=>{const q=w.obstacles.proof;[q.left,q.right]=[q.right,q.left]}],
 ["altered payout",w=>w.travel.drivers[2].range=[1,1]],["altered luff",w=>w.travel.drivers[1].range=[38,38]],
 ["unknown fixture class",w=>w.travel.joints[3].kind="P"],["incompatible budget",w=>w.travel.maxDepth=0],
 ["fake requirement",w=>w.obstacles.requirements.push({id:"fake",measure:{kind:"joint",frame:0},relation:">=",limit:-100})],
 ["stale declared digest",w=>w.digest="x"],["stale stored digest",w=>w.storedDigest="x"]
];
for(const [i,[tag,mut]] of mutations.entries()){
 const raw=structuredClone(blocked.witness);mut(raw);
 const direct=g.checkTierWitness(raw,p);assert.equal(direct.status,"rejected",tag);
 const sealed=i>=mutations.length-2?raw:sealTier(raw.travel,raw.obstacles);
 const rehashed=g.checkTierWitness(sealed,p);assert.equal(rehashed.status,"rejected",tag+" rehash");
 evidence.tamper.push({tag,direct:direct.reason,rehashed:rehashed.reason});
}
const candidate={sector:[0,90],which:"high",current:true,station:"NE",payoutMm:1200,luff:40,stopReady:true,overloadReady:true,ropeReady:true,travelReady:true,slewRequested:true,hoistRequested:true};
for(const [name,change,expect] of [
 ["clear high",{},[true,true]],["above verified band",{luff:61},[false,false]],["below demo threshold",{luff:39},[false,false]],
 ["low left flank",{which:"low",luff:15,sector:[0,33]},[true,true]],["low right flank",{which:"low",luff:15,sector:[68,90]},[true,true]],
 ["low approaching excluded sector",{which:"low",luff:15,sector:[33,68]},[false,false]],["low touching boundary",{which:"low",luff:15,sector:[33,34]},[false,false]],
 ["stop input open",{stopReady:false},[false,false]],["overload input open",{overloadReady:false},[false,false]],
 ["rope input open",{ropeReady:false},[false,false]],["travel input open",{travelReady:false},[false,false]],
 ["wrong station",{station:"NW"},[false,false]],["stale",{current:false},[false,false]],["wrong payout",{payoutMm:1230},[false,false]],
 ["no slew request",{slewRequested:false},[false,true]],["falsy unknown",{travelReady:undefined},[false,false]],
 ["NaN sector",{sector:[0,NaN]},[false,false]],
]){
 const r=displayCue({...candidate,...change});assert.deepEqual(Object.values(r),expect,name);evidence.controls.push({name,out:r});
}
const card=JSON.parse(await readFile(new URL("./controls/bmu-slew-zone.DESIGN.json",import.meta.url),"utf8"));
const nets=new Map();
for(const {ref,pins} of card.components)for(const [pin,n] of Object.entries(pins)){let values=nets.get(n);if(!values)nets.set(n,values=[]);values.push(ref+"."+pin)}
const manifest=[...nets].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+": "+v.sort().join(" ")).join("\n")+"\n";
assert.equal(manifest,await readFile(new URL("./controls/expect-bmu-slew-zone.txt",import.meta.url),"utf8"));
evidence.controlsScope="Manifest and software cue truth table only; no KiCad export or electrical/physical validation.";
await write("qa-summary.json",evidence);
console.log("PASS",mutations.length,"native tamper + rehash;",evidence.controls.length,"cue controls; 361 formula comparisons; 3 exact browser/native receipts.");
