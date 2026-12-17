// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphWitness } from "./joint-graph-witness";
import { catchQuestion, checkCatchMechanics, validCatch, type CatchInput, type CatchKnot, type CatchProof } from "./r25-m075-witness";

type Band=readonly [number,number];
export interface CatchReceipt {
  model:"r25-m075/v1";
  fixture:CatchInput;
  proof:CatchProof;
  native:GraphWitness;
}
export function catchFixture():CatchInput {
  return {windowRadS:[20,60],preloadN:[22,24],springNPerMm:[1,2],padNPerMm:[88,100],muMilli:[750,800],gapQuarters:4};
}
const pair=(fn:(i:0|1)=>number):Band=>[fn(0),fn(1)];
/** Two opposed 0.5 kg sliders in a rotating plane. Their captured pin centres
 * have sleeve-local coordinates (±(40+x),-x); the point pins stay on finite
 * diagonal slots for -1..9 mm. An ideal thrust bearing drives a transverse
 * slot (-1..3 mm) so the wedge runs (x/4,x) on a frictionless inclined guide.
 * Synthetic quasi-static shaft input, stationary rail. Sliding and static
 * coefficients equal per specimen. No gravity, impact or stopping claim.
 * Integer arithmetic is exact up to the declared caps; /3 rounds outward. */
export function proveCatch(input:CatchInput):CatchReceipt {
  if(!validCatch(input))throw Error("M075 requires bounded integer bands and a contact inside the stroke");
  const f:CatchInput=JSON.parse(JSON.stringify(input));
  const native=solveGraph(catchQuestion(f));
  const [lo,hi]=f.windowRadS;
  const spring=(x:number,i:0|1)=>f.preloadN[i]+f.springNPerMm[i]*x;
  const drive=(x:number,w:number)=>4*(40+x)*w*w;
  const knots:CatchKnot[]=[0,f.gapQuarters,8].map(x=>{
    const compressionQuarters=Math.max(0,x-f.gapQuarters);
    const normalN=pair(i=>f.padNPerMm[i]*compressionQuarters/4);
    // Virtual work: tangential travel dx; compression dx/4.
    const reflectedN4000=pair(i=>4*normalN[i]*(250+f.muMilli[i]));
    const driveReserveN4000=pair(i=>{
      const j=i===0?1:0;
      return drive(x,hi)-spring(x,j)*4000-reflectedN4000[j];
    });
    return {strokeMm:x,radiusMm:40+x,compressionQuarters,normalN,reflectedN4000,driveReserveN4000};
  });
  // Continuous reserve is affine on each contact mode. The speed squared
  // needed to bring reserve to zero is linear fractional with positive
  // denominator, hence its maximum also occurs at an endpoint.
  function threshold(nodes:CatchKnot[]):Band {
    return pair(i=>{
      let w=0;
      for(const k of nodes){
        const demand=4000*spring(k.strokeMm,i)+k.reflectedN4000[i];
        while(i===0?drive(k.strokeMm,w+1)<=demand:drive(k.strokeMm,w)<demand)w++;
      }
      return w;
    });
  }
  const cells=knots.slice(1).map((r,i)=>{
    const l=knots[i]!, a=l.driveReserveN4000,b=r.driveReserveN4000;
    return {strokeMm:[l.strokeMm,r.strokeMm] as Band,reserveN4000:[Math.min(a[0],b[0]),Math.max(a[1],b[1])] as Band};
  });
  const home=pair(i=>4000*spring(0,i)-drive(0,lo));
  const seat=knots[2]!.normalN;
  const lock=pair(i=>{
    const j=i===0?1:0, slope=f.muMilli[i]-250;
    return 4*slope*seat[slope<0?j:i]-4000*spring(8,j);
  });
  function outcome():CatchProof["outcome"] {
    const stop=(short:boolean,reason:string,atMm:number|null):CatchProof["outcome"]=>({
      verdict:short?"short":"not proven",reason,atMm,stoppingDistance:"not proven"});
    if(home[0]<=0)return stop(home[1]<=0,"home restraint",0);
    for(const k of knots)if(k.driveReserveN4000[0]<=0)
      return stop(k.driveReserveN4000[1]<=0,"forward effort",k.strokeMm);
    if(lock[0]<0)return stop(lock[1]<0,"retention",8);
    if(native.summary.verdict!=="clear")return stop(false,"graph bounds",null);
    return {verdict:"met",reason:null,atMm:null,stoppingDistance:"not proven"};
  }
  return {model:"r25-m075/v1",fixture:f,native,proof:{knots,cells,homeReserveN4000:home,
    onsetRadS:threshold(knots.slice(0,1)),fullStrokeRadS:threshold(knots),
    lockReserveN4000:lock,outcome:outcome()}};
}

export function readCatch(value:unknown,expected?:CatchInput):value is CatchReceipt {
  return checkCatchMechanics(value,expected)&&readGraph((value as CatchReceipt).native).status==="ok";
}
