// SPDX-License-Identifier: Apache-2.0
// Acceptance grid, not a new solver. These floating controls may REFUTE
// a Clear; no sample, however dense, may ever issue one.
import assert from 'node:assert/strict';
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
import {declarations,sites} from './yard.mjs';
const start=performance.now();
let count=0,receipts=0,sampled=0,interior=0,equalities=0;
const counts=sites.map(s=>({id:s.id,clear:0,blocked:0,not_proven:0}));
function replay(request){
  const w=solveGraph(request),read=readGraph(w,request);
  assert.equal(read.status,'ok');receipts++;return read.summary.verdict;
}
for(let speed=1000;speed<=2000;speed+=125)for(let depart=0;depart<=60;depart++){
  const f={speed,depart,skew:20};
  const q=declarations(f);count++;
  for(const [i,s] of sites.entries()){
    const v=replay(q[s.id+'.passage']);
    counts[i][v]++;
    const gate=replay(q[s.id+'.gate']);
    const remaining=[72750,192000,293000,413000,554000][i]-([85,110,170,255,325][i]-depart)*speed;
    if(remaining===0){assert.notEqual(gate,'clear');equalities++}
    else assert.equal(gate,remaining>0?'clear':'blocked');
    if(i===0){
      // Transform the centre of the solid tip into the square mast's frame.
      // 1 cm guard against relying on numerical equality in this negative test.
      const pin=replay(q['M174.pin']);
      let hits=false;
      for(let j=0;j<=320;j++){
        const t=45+j/8,a=Math.PI*j/720;
        const x=-20-6*a+29.5*Math.cos(a)-.5*Math.sin(a),z=10+29.5*Math.sin(a)+.5*Math.cos(a);
        const y=Math.max(0,t-depart)*speed/1000;
        sampled++;
        if(Math.abs(x-2.25)<.35&&Math.abs(y-90)<.35&&z>3.01&&z<31.99){
          hits=true;assert.notEqual(v,'clear');
          if(t===60)assert.equal(pin,'blocked');
        }
      }
      if(hits)interior++;
    }
  }
}
const skew={clear:0,blocked:0,not_proven:0};
for(let s=0;s<=80;s++){
  const v=replay(declarations({depart:40,speed:1500,skew:s})['M178.mechanism']);
  assert.equal(v,s<40?'clear':s===40?'not_proven':'blocked');
  skew[v]++;
}
console.log(JSON.stringify({node:process.version,orders:count,passage:counts,skew,receipts,equalities,sampledTipCentres:sampled,
  strictInteriorOrders:interior,falseClearAtSampledInterior:0,elapsedMs:Math.round(performance.now()-start)},null,2));
