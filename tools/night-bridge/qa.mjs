// SPDX-License-Identifier: Apache-2.0
// node --import tsx tools/night-bridge/qa.mjs [optional-evidence-directory]
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {issue,verify,hash} from './passage.mjs';
import {seal} from './reader.mjs';
import {sites,runs,valid,leadMm,END} from './yard.mjs';
import {evaluateGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
import {reel} from './director.mjs';
const at=performance.now(),folder=process.argv[2];
if(folder)mkdirSync(folder,{recursive:true});
const docs={},cases={},rejected=[];
for(const [name,input] of Object.entries({...runs,
  over:{...runs.met,skew:41}, deadline:{...runs.met,depart:36},
  equal:{depart:14,speed:2000,skew:35},last:{depart:60,speed:1000,skew:0},
})){
  const t=performance.now(), raw=issue(input),t1=performance.now();
  const checked=verify(raw,input),t2=performance.now();
  assert(checked.ok,checked.reason);
  const a=checked.answer;
  assert.equal(checked.graphs,28);assert.equal(checked.cells,6);
  assert.deepEqual(a.requested,[0,END]);assert.equal(a.parked,'clear');
  assert.equal(a.fullSizeFlanks,'not proven');
  assert.deepEqual(a.calibration,{radiusM:1,deg:30,status:'met'});
  assert(a.rows.every(r=>r.closed==='clear'&&r.open==='clear'));
  for(const [i,row] of a.rows.entries())assert.equal(row.bowLeadMm,leadMm(sites[i],input));
  docs[name]=JSON.parse(raw);
  cases[name]={input,status:a.status,passage:a.passage,passagePrefix:a.passagePrefix,stop:a.stop,
    digest:docs[name].digest,bytes:Buffer.byteLength(raw),solveMs:+(t1-t).toFixed(2),readerMs:+(t2-t1).toFixed(2)};
  if(folder&&Object.hasOwn(runs,name))writeFileSync(resolve(folder,name+'.json'),raw);
}
const {met,early,boundary,over,deadline,equal,last}=docs;
assert.equal(met.answer.verdict,'clear');assert.equal(last.answer.verdict,'clear');
assert.equal(early.answer.passage,'blocked');
assert.equal(early.answer.rows[0].timing,'short');
assert.equal(early.answer.rows[0].bowLeadMm,-54750);
assert.equal(met.answer.rows[0].bowLeadMm,5250);
assert.deepEqual(early.answer.contactPin,{time:60,angle:30,pair:'tip-girder / mast'});
assert.deepEqual(early.answer.passagePrefix,[0,57.578125]);
assert.equal(early.graphs['M174.pin'].summary.verified,null);
assert.equal(boundary.answer.verdict,'not_proven');assert.equal(boundary.answer.passage,'clear');
assert.equal(boundary.answer.rows[1].driveTo,34.86328125);
assert.equal(over.answer.passage,'clear');assert.equal(over.answer.rows[1].mechanism,'short');
assert.equal(deadline.answer.passage,'clear');assert.equal(deadline.answer.rows[0].timing,'short');
assert.equal(equal.answer.rows[1].bowLeadMm,0);assert.notEqual(equal.answer.rows[1].timing,'met');
assert.equal(JSON.parse(issue(runs.early)).storedDigest,early.storedDigest);
for(const input of [null,{...runs.met,bypass:true},{...runs.met,speed:1550},{...runs.met,depart:-1},{...runs.met,skew:81}]){
  assert(!valid(input));assert.throws(()=>issue(input));
}
for(const path of ['./reader.mjs','../../packages/bim-lint/src/geometry/joint-graph-witness.ts',
  '../../packages/bim-lint/src/geometry/r25-m174-witness.ts']){
  assert(!/^\s*import\b/m.test(readFileSync(new URL(path,import.meta.url),'utf8')),path);
}
assert.equal(reel(runs.early,13).t,60);
for(const f of [runs.met,runs.early]){
  let t=0;
  for(let i=0;i<=780;i++){
    const shot=reel(f,i/60);assert(shot.t>=t);assert.deepEqual(shot,reel({...f},i/60));t=shot.t;
  }
}

// Independent scalar benchmarks. Source equations:
//   joint-graph-witness.ts, evaluateGraph (roll, local frame rotation),
//   beltLength (equal radii); r25-m174-witness.ts, spanGraph (Rθ).
// The point here is to compare the actual native enclosures to direct
// closed forms, not to sample a pass. Render trig never enters a receipt.
const point=(frame,point,axis)=>({op:'point',frame,point,axis});
const analytic={};
let probes=0;
function contains(pair,expected,title){
  assert(pair[0]<=expected&&pair[1]>=expected,title+': '+pair+' excludes '+expected);
  assert(pair[1]-pair[0]<1e-8,'insufficient precision for '+title);
  probes++;return expected;
}
const pin=early.graphs['M174.pin'];
const p=pin.proof[0].contact;
assert.deepEqual(p,{pair:0,point:[29.5,0,.5]});
const hit=evaluateGraph(pin.request.graph,[[60,60],[30,30],[60,60]],[]);
const root=Math.sqrt(3);
const xyz=[-20-Math.PI+29.5*root/2-.25,90,10+29.5/2+.25*root];
analytic.pinXYZm=xyz.map((v,i)=>contains(hit.expr(point(2,p.point,i)).v,v,'contact axis '+i));
assert(Math.abs(xyz[0]-2.25)<.36&&xyz[2]>3&&xyz[2]<32);
analytic.pinInteriorMarginXmm=(.36-Math.abs(xyz[0]-2.25))*1000;
const path=met.graphs['M174.passage'].request.graph;
for(let a=0;a<=80;a++){
  const state=evaluateGraph(path,[[0,0],[a,a],[0,0]],[]);
  contains(state.expr(point(1,[0,0,0],0)).v,-20-a*Math.PI/30,'pitch at '+a);
}
analytic.rackAt80m=6*Math.PI*80/180;assert(analytic.rackAt80m<9);
const lift=met.graphs['M178.mechanism'].request.graph;
const state=evaluateGraph(lift,[[35,35]],[[0,0]]);
analytic.timingBeltM=contains(state.expr(lift.rows[1].value).v,100+3*Math.PI,'taut open belt');
contains(state.expr(point(1,[0,0,0],2)).v,45.02,'eastern crosshead');
contains(state.expr(point(3,[0,0,0],2)).v,7.98,'eastern counterweight');
// All dolphins lie at least 24 m away along Y. Pythagoras encloses the
// full deck at any swing angle, about either pivot.
analytic.fenderLowerBoundM=24-Math.hypot(22.5,3);
assert(analytic.fenderLowerBoundM>1.3);
for(const id of ['M176','M177']){
  const graph=met.graphs[id+'.mechanism'].request.graph;
  assert.deepEqual(graph.bodies[0].shape.half,[22.5,3,1.5]);
  const pivot=graph.joints[0].at[1];
  assert(graph.bodies.slice(1).every(b=>Math.abs(b.shape.center[1]-pivot)-b.shape.half[1]===24));
  assert.equal(graph.pairs.length,4);
}
const span=met.graphs['M179.width'].request.graph;
analytic.edgeM=contains(evaluateGraph(span,[[30,30]],[]).expr(span.rows[0].value).v,-20,'thrust stop');
analytic.intervalProbes=probes;

// Change a question, a proof, or an answer and recompute ALL public seals
// before offering it to the read path. Hash mismatches alone are not a test.
function reject(title,origin,edit,reseal=true){
  const w=structuredClone(origin);edit(w);
  const {schema,input,graphs,coupon,answer}=w;
  const packet=reseal?seal({schema,input,graphs,coupon,answer},hash):w;
  assert.notDeepEqual(packet,origin,'no edit in '+title);
  const r=verify(JSON.stringify(packet),origin.input);
  assert.equal(r.ok,false,'accepted '+title);
  rejected.push({title,reseal,reason:r.reason});
}
reject('changed departure card',met,w=>w.input.depart--);
reject('unlisted passage',met,w=>delete w.graphs['M177.passage']);
reject('duplicate crossing',met,w=>w.graphs.extra=w.graphs['M174.passage']);
reject('swapped bearing type',met,w=>w.graphs['M177.mechanism']=w.graphs['M176.mechanism']);
reject('lengthen opening clock',met,w=>w.graphs['M174.passage'].request.graph.drivers[0].range[1]++);
reject('suppress stern pair',met,w=>w.graphs['M174.passage'].request.graph.pairs.pop());
reject('turn envelope into solid',early,w=>w.graphs['M174.passage'].request.graph.bodies[4].envelopeOnly=false);
reject('changed clearance plane',met,w=>w.graphs['M174.passage'].proof[0].planes[0]=[0,0,0]);
reject('drop middle leg',early,w=>w.graphs['M174.passage'].proof.splice(1,1));
reject('change waypoint',early,w=>w.graphs['M174.passage'].route[0][1][1]=34);
reject('extend clear prefix',early,w=>w.graphs['M174.passage'].summary.verified[0][1]=3);
reject('substitute parked result',early,w=>w.graphs['M174.pin']=w.graphs['M174.parked']);
reject('wrong contact coordinate',early,w=>w.graphs['M174.pin'].proof[0].contact.point[0]=10);
reject('wrong contact body',early,w=>w.graphs['M174.pin'].proof[0].contact.pair=2);
reject('delete contact',early,w=>delete w.graphs['M174.pin'].proof[0].contact);
reject('forged rolling radius',met,w=>w.graphs['M174.mechanism'].request.graph.constraints[0].factor=7);
reject('shorten rack',met,w=>w.graphs['M174.mechanism'].request.graph.hooks.require[2].limit=6);
reject('replace strict deadline',met,w=>w.graphs['M178.gate'].request.graph.rows[0].relation='>=');
reject('change skew limit',boundary,w=>w.graphs['M178.mechanism'].request.graph.rows[0].limit=41);
reject('accept stopped lift',boundary,w=>w.graphs['M178.mechanism'].summary.verdict='clear');
reject('zero gear inverse',met,w=>w.graphs['M178.mechanism'].proof[0].inclusion.inverse[0][0]=0);
reject('strip fender',met,w=>w.graphs['M176.mechanism'].request.graph.bodies.pop());
reject('swing outside range',met,w=>w.graphs['M177.mechanism'].proof[0].cut=180);
reject('reverse width',met,w=>w.graphs['M179.width'].request.graph.rows[0].limit=8);
reject('remove coupon strip',met,w=>w.coupon.cells.pop());
reject('wrong flank',met,w=>w.coupon.cells[1].tooth=3);
reject('change face height',met,w=>w.coupon.cells[2].seats[1].heightUm[1]++);
reject('claim full-size tooth qualification',met,w=>w.answer.fullSizeFlanks='met');
reject('invent first impact',early,w=>w.answer.contactPin.first=true);
reject('change witness time',early,w=>w.answer.contactPin.time=59);
reject('claim full route',early,w=>w.answer.passagePrefix[1]=680);
reject('unearned pass',boundary,w=>w.answer.verdict='clear');
reject('proof bytes mismatch',met,w=>w.storedDigest='wrong',false);
reject('declaration mismatch',met,w=>w.digest='wrong',false);
assert(!verify(JSON.stringify(early),runs.met).ok);assert(!verify('not json',runs.met).ok);
console.log(JSON.stringify({node:process.version,cases,analytic,tampers:rejected.length,
  fullyResealed:rejected.filter(e=>e.reseal).length,rejected,elapsedMs:Math.round(performance.now()-at)},null,2));
