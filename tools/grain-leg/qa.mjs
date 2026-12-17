// SPDX-License-Identifier: Apache-2.0
// node --import tsx tools/grain-leg/qa.mjs > grain-qa.json
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {readFile} from "node:fs/promises";
import {PRESETS} from "./questions.mjs";
import {solveRun,readRun,receipts,hash} from "./model.mjs";
import {solveGraph} from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import {readGraph} from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";

const start=performance.now();
const evidence={node:process.version,scope:"synthetic held-speed fixture, pinned native graph and M276 receipts",presets:{},closedForms:{},tamper:[]};
const times=[],all={};
function trial(f) {
  const t=performance.now(), p=JSON.parse(JSON.stringify(solveRun(f)));
  const r=readRun(p,f);
  times.push(performance.now()-t);
  assert.equal(r.accepted,true,r.reason);
  assert.equal(r.verdict,p.answer.verdict);
  return p;
}
const expected={design:"Clear",carry:"Blocked",fallback:"Blocked",graze:"Not proven"};
for(const [name,f] of Object.entries(PRESETS)){
  const p=all[name]=trial(f),a=p.answer, R=receipts(p);
  assert.equal(a.verdict,expected[name]);
  for(const key of ["start","end","M245","M243","M242","M237","hatch","stage1","stage2"])assert.equal(a.statuses[key],"met");
  assert.deepEqual(p,solveRun(f),"repeatable wire");
  if(name!=="design"){
    assert.equal(a.ranges.middle,null);
    assert.ok(a.ranges.sweep[0][1]>0&&a.ranges.sweep[0][1]<.5);
  }
  const prefix=a.ranges.sweep[0][1];
  const atRoot=name==="design"?1:(1-Math.sqrt(1-(name==="fallback"?1.575-1.75:1.875-1.75)/(f.speed-1.75)))/2;
  assert.ok(prefix<=atRoot && prefix>=atRoot-1/2048-1e-12);
  evidence.presets[name]={verdict:a.verdict,clearPrefixU:a.ranges.sweep,reason:a.reasons.sweep,midpointPrefix:a.ranges.middle,
    xMm:[R.start[0],R.middle?.[0]??null,R.end[0]],hoodCrossingAboveMm:name==="carry"?R.middle[2].slice().reverse().map(x=>-x):null,digest:p.digest};
}
const design=receipts(all.design);
function check(id,interval,value,tol=1e-12){
  assert.ok(interval[0]-tol<=value && interval[1]+tol>=value,id);
  evidence.closedForms[id]={value,interval};
}
// SI, independent scalar checks. See README for formula sources.
// Horizontal throw at constant g: 0.7848 / 4.905 = 0.16 s².
check("nominal release mm",design.middle[0],175+400*1.8);
check("fast release mm",receipts(all.carry).middle[0],975);
check("fast drop deficit mm",receipts(all.carry).middle[2],1000*(4.905*(.75/2)**2-.7848));
check("slow release mm",receipts(all.fallback).middle[0],675);
assert.equal(receipts(all.graze).middle,null);
check("head gap m",design.M245[0],.79-Math.hypot(.715,.175));
check("boot gap m",design.M245[1],.69-Math.hypot(.615,.175));
check("cheek gap m",design.M245[2],.04);
check("bucket pitch m",design.M245[3],(2*Math.sqrt(900-.01)+Math.PI*.9+.2*Math.asin(.1/30))/157);
const pitch=(8.4+.48*Math.PI)/40;
check("apron pitch m",design.M242[0],pitch);
check("apron chord m",design.M242[1],.48*Math.sin(pitch/.48));
check("flight gap mm",design.M243[0],15);
check("one screw lead m",design.M243[1],.4);
check("gallery route m",design.M237[0],80+.56*Math.PI);
check("gallery rise m",design.M237[1],.24*Math.sin(35*Math.PI/180));
check("gallery width m",design.M237[2],.4+.48*Math.cos(35*Math.PI/180));
check("worst four coamings m",design.hatch[2],4.6-14*Math.sin(14*Math.PI/180));
for(const [i,b] of design.stock.entries())check("loader stage "+(i+1)+" m",b,15.2-(2-Math.PI/2)*.23);
const counted={"Clear":0,"Blocked":0,"Not proven":0};
for(let n=20;n<=80;n++) {
  const f={...PRESETS.design,speed:n/40},p=trial(f),mm=175+10*n;
  const v=mm===805||mm===925?"Not proven":mm<805||mm>925?"Blocked":"Clear";
  assert.equal(p.answer.verdict,v,"throw at "+n+"/40 m/s");
  assert.equal(p.answer.statuses.start,"met");assert.equal(p.answer.statuses.end,"met");
  counted[v]++;
}
evidence.speedSweep={settings:61,counts:counted};
const corners=[
  [{radial:9},"M243","short"],[{radial:12},"M243","not proven"],[{radial:13},"M243","met"],
  [{slew:26},"hatch","short"],[{slew:19},"hatch","met"],[{slew:0},"hatch","met"],
  [{speed:2,hood:980},"sweep","met"],[{speed:1.6,lip:815},"sweep","not proven"],
];
for(const [mod,id,status] of corners)assert.equal(trial({...PRESETS.design,...mod}).answer.statuses[id],status,id);
evidence.controls=corners;
// The host supplies the expected fixture. Re-seal edited content so failures
// below are not just stale digest errors. Some substituted witnesses are
// themselves freshly solved and accepted for their own wrong questions.
function reject(name,key,edit,seal=true){
  const p=structuredClone(all[key]);
  edit(p);
  if(seal) {
    const {schema,input,graphs,stages,answer}=p;
    p.digest=hash({schema,input,answer});p.storedDigest=hash({schema,input,graphs,stages,answer});
  }
  const r=readRun(p,PRESETS[key]);
  assert.equal(r.accepted,false,name);
  if(seal)assert.doesNotMatch(r.reason,/different (declared digest|stored bytes)/);
  evidence.tamper.push({name,resealed:seal,reason:r.reason});
}
reject("wrong product","design",p=>p.schema+=".old");
reject("unknown top-level claim","design",p=>p.certified=true);
reject("old receipt after edit","carry",p=>Object.assign(p,all.design));
reject("shallower mouth","design",p=>p.input.dimensions.drop=.68);
reject("substituted launch assumption","design",p=>p.input.law="drag");
reject("delete head casing","design",p=>delete p.graphs.M245);
reject("extra graph","design",p=>p.graphs.bonus=p.graphs.start);
reject("counterfeit clear","carry",p=>p.answer.verdict="Clear");
reject("misstate hood crossing height","carry",p=>p.answer.midpoint.aboveHoodAtCrossingMm=[.1,.2]);
reject("report a graze as measured","graze",p=>p.answer.midpoint=all.design.answer.midpoint);
reject("erase failure","carry",p=>p.answer.reasons.sweep=null);
reject("forge empty witness","fallback",p=>p.graphs.middle.proof=[]);
reject("truncate proof","carry",p=>delete p.graphs.sweep.proof[0].right);
reject("move subdivision","carry",p=>p.graphs.sweep.proof[0].cut=2);
reject("overstate verified prefix","graze",p=>p.answer.ranges.sweep=[[0,1]]);
reject("overstate native prefix","carry",p=>p.graphs.sweep.summary.verified=[[0,1]]);
reject("swap ends","carry",p=>p.graphs.end=p.graphs.start);
reject("delete second belt","design",p=>p.stages.pop());
reject("swap loader stock proofs","design",p=>p.stages.reverse());
reject("extra belt reach","design",p=>p.stages[0].answer.verifiedM=[0,6]);
reject("reduce take-up allowance","design",p=>p.stages[1].fixture.takeUpStopM=2.9);
reject("brand new stored digest","design",p=>p.storedDigest="fake",false);
reject("brand new declared digest","design",p=>p.digest="fake",false);
for(const [id,edit] of [
  ["sweep",g=>g.drivers[0].range=[0,.05]],["middle",g=>g.rows[1].relation=">="],
  ["M245",g=>g.rows[0].value.a=.85],["M242",g=>g.rows[1].limit=.18],
  ["M243",g=>g.joints[1].lead=.39],["M237",g=>g.rows[0].value.span=39],
  ["hatch",g=>g.drivers[1].range=[-4,4]],
]){
  reject("valid other question: "+id,"carry",p=>{
    const q=p.graphs[id].request;edit(q.graph);p.graphs[id]=solveGraph(q);
    assert.equal(readGraph(p.graphs[id],q).status,"ok");
  });
}
assert.equal(readRun(all.design,{...PRESETS.design,speed:NaN}).accepted,false);
assert.throws(()=>solveRun({...PRESETS.design,speed:2.1}));
assert.throws(()=>solveRun({...PRESETS.design,wind:5}));
const reader=await readFile(new URL("./grain-witness.mjs",import.meta.url),"utf8");
assert.doesNotMatch(reader,/^\s*import\b/m);
evidence.timing={scope:"single Node process; synthetic only; solve+JSON roundtrip+reader",runs:times.length,
  medianMs:+times.sort((a,b)=>a-b)[Math.floor(times.length/2)].toFixed(2),maxMs:+times.at(-1).toFixed(2),
  entireQaMs:+(performance.now()-start).toFixed(2)};
evidence.tamperRejected=evidence.tamper.length;
console.log(JSON.stringify(evidence,null,2));
