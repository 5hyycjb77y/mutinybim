// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {presets,prove,contact,packet,verify,ringRequest,readGraph,graphRead} from './model.mjs';
const now=performance.now(), clone=structuredClone, cases={};
for(const [k,f] of Object.entries(presets)){
 const start=performance.now(), p=prove(f), raw=packet(f,p);
 assert.ok(verify(raw,f),k);
 const root=p.results[0];assert.equal(root.rd.summary.verdict,{catch:'blocked',clear:'clear',unknown:'not_proven'}[k]);
 cases[k]={ms:performance.now()-start,bytes:Buffer.byteLength(raw),sha256:createHash('sha256').update(raw).digest('hex'),
  rows:p.results.map(a=>({key:a.key,...a.rd.summary,requirements:a.detail.rows})),fold:p.fold.row};
 if(k==='catch')await writeFile(process.argv[3]??'graph-catch.json',raw);
}
const f=presets.catch, p=prove(f), pkt=JSON.parse(packet(f,p)), w=p.results[0].w;
assert.deepEqual(contact(w).pin,[15]);
assert.equal(cases.unknown.rows[0].stop,'guard: column-bounds-present');
assert.equal(cases.unknown.rows[0].verified,null);
assert.deepEqual(cases.clear.rows[0].verified,[[0,30]]);
const endpoint=[0,30].map(angle=>graphRead('reserve',ringRequest(f,[angle,angle],2.5)).rd.summary.verdict);
assert.deepEqual(endpoint,['clear','clear']);
const fin=prove({...f,finMm:440});assert.equal(fin.results[2].detail.rows[0].status,'short');assert.equal(fin.results[2].detail.rows[1].status,'unknown');
assert.equal(prove({...f,foldDeg:19}).fold.row.status,'short');
assert.equal(p.fold.row.status,'met');
const mutate=[
 ['wrong-schema',z=>z.schema='mutiny.spatial/2'],['kind',z=>z.kind='x'],
 ['short-travel',z=>z.request.graph.drivers[0].range[1]=29],['swapped-driver',z=>z.request.graph.drivers[0].id='x'],
 ['radius',z=>z.request.graph.bodies[0].shape.center[0]-=.1],['size',z=>z.request.graph.bodies[1].shape.half[1]=.6],
 ['column-missing',z=>z.request.graph.bodies.pop()],['skip-pair',z=>z.request.graph.pairs=[]],
 ['angle-park',z=>z.request.graph.joints[0].q[0]=15],['axis',z=>z.request.graph.joints[1].axis=0],
 ['verdict',z=>z.summary.verdict='clear'],['stop',z=>z.summary.stop=null],
 ['prefix',z=>z.summary.prefix=1],['verified',z=>z.summary.verified=[[0,30]]],
 ['wrong-hit',z=>z.summary.failure='other hit'],['empty-proof',z=>z.proof=[]],
 ['contact-pair',z=>z.proof[0].contact.pair=12],['contact-pin',z=>z.proof[0].contact.pin=[30]],
 ['contact-point',z=>z.proof[0].contact.point[1]=36],['contact-missing',z=>delete z.proof[0].contact],
 ['forged-plane',z=>z.proof[0].planes[0]=[1,0,0]],['derived-depth',z=>z.request.graph.maxDepth=1],
];
for(const [k,change] of mutate){const z=clone(w);change(z);assert.equal(readGraph(z,ringRequest(f)).status,'rejected',k);}
const outerMut=[
 ['old-fixture',z=>z.fixture.finMm=310],['wrong-order',z=>z.checks.reverse()],['missing-fold',z=>z.checks.pop()],
 ['fold-depth-altered',z=>z.checks.at(-1).proof.obstacles.row.limits[1]=.4],['fold-digest',z=>z.checks.at(-1).proof.digest='sha256:bad'],
 ['moat-limit',z=>z.checks[3].proof.request.graph.rows[0].limit=.8],
];
for(const [k,change] of outerMut){const z=clone(pkt);change(z);assert.equal(verify(JSON.stringify(z),f),false,k);}
// Independent closed form near first contact: near-west column corner
// (13.8, -.3) meets planter's upper tangential side. With t=travel-15°,
// projecting that corner onto (-sin(t),cos(t)) gives +.6 at contact:
// 13.8*sin(t)+.3*cos(t)=-.6. Check the other (radial) coordinate is inside.
const R=Math.hypot(13.8,.3), t=Math.asin(-.6/R)-Math.atan2(.3,13.8), analytic=15+t*180/Math.PI;
const contactX=13.8*Math.cos(t)-.3*Math.sin(t);assert.ok(contactX>=13.3&&contactX<=13.9);
const native=JSON.parse(await readFile(process.argv[2]??'native.json','utf8')).report.firstContactDeg;
assert.ok(native.loDeg<=analytic&&analytic<=native.hiDeg,JSON.stringify({analytic,native}));
// Numerical oracle independent of the implementation, rectangle SAT at four axes.
function separation(delta,radius){
 const t=(delta-15)*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
 const d=[14.1-radius*c,-radius*s];
 return Math.max(
   Math.abs(d[0])-(.3+.3*Math.abs(c)+.6*Math.abs(s)),
   Math.abs(d[1])-(.3+.3*Math.abs(s)+.6*Math.abs(c)),
   Math.abs(d[0]*c+d[1]*s)-(.3+.3*(Math.abs(c)+Math.abs(s))),
   Math.abs(-d[0]*s+d[1]*c)-(.6+.3*(Math.abs(c)+Math.abs(s))));
}
assert.ok(separation(analytic-.0001,13.6)>0);assert.ok(separation(analytic+.0001,13.6)<0);
let blocked=0, clear=0;
for(let i=0;i<=1200;i++){const x=i/40;
 if(separation(x,13.6)<0)blocked++;
 if(separation(x,13.3)>0)clear++;
}
assert.equal(clear,1201);assert.ok(blocked>250&&blocked<350);
const foldClosed=1.5*Math.sin(Math.PI/3)*Math.sin(13*Math.PI/180);
const film=graphRead('first-contact prefix',ringRequest(f,[0,11.262]));
assert.equal(film.rd.summary.verdict,'clear');
console.log(JSON.stringify({base:'99672179e7ae3288f2f5247f7e17f70c55f5b9db',node:process.version,elapsedMs:performance.now()-now,
 cases,contact:contact(w),endpointReserveM:2.5,endpoint,independentOracle:{
  analyticFirstContact:analytic,symmetricExit:30-analytic,contactX,verifiedPrefixTo:11.262,native,
  parkedYGap:[separation(0,13.6),separation(30,13.6)],poseComparisons:2402,blocked,adjustedClear:clear,
  idealRollerSurfaceSpeedMps:2*Math.PI*8.5/3600,idealFoldDepthM:foldClosed,
 },tamperRejected:[...mutate,...outerMut].map(x=>x[0])},null,2));
