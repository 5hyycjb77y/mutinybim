// SPDX-License-Identifier: Apache-2.0
/**
 * Lock Bench №174. Synthetic, quasistatic positive-drive model; no product
 * internals. Split pins in different Z lanes touch one translating flat.
 * Strokes are from rest, the dog (if any) tested separately.
 *
 * t = tan(theta/2) increases 0..1/2; pin is 15 mm below its hub at rest.
 * X=30t/(1+t²), Y=-15(1-t²)/(1+t²). X increases, -Y = dX/dθ
 * stays in [9,15]; the contact cannot toggle. Rotating the local basis of
 * movingContactCell maps its support (x,y) to case (60+y,60-x).
 * Positive return springs minimize travel subject to unilateral faces:
 *   s = max(Xi,Xo,external yoke drive)
 *   b = max(s-2,0)             (latch throw inward)
 *   g = max(2-p/2,min(2,s))    (lift off a 1 mm square shoulder)
 * p is the strike plunger, 0 open, 4 closed. b>0 implies g=2.
 * The heel, not the bevel, bears only axial force in the closed test.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { sub, pt, type I } from "./interval";
import { movingContactCell } from "./moving-contact";
import type { LockKit } from "./r25-m029-case";

type Local = Pick<LockKit,"handing"|"guard"|"insideSpring"|"outsideSpring"|"fitOffsetMm">;
export interface LatchInput extends Local {
  bevel: "L"|"R";
  pinMu:I;
  hubPreloadNmm:I;
  hubRateNmmPerT:I;
  bearingDragNmm:I;
  yokePreloadN:I;
  yokeRateNPerMm:I;
  latchPreloadN:I;
  latchRateNPerMm:I;
  liftPreloadN:I;
  liftRateNPerMm:I;
  plungerPreloadN:I;
  plungerRateNPerMm:I;
  guideDragN:I;
  endLoadN:I;
  toothCapacityN:I;
  leverBudgetNmm:number;
  yokeBudgetN:number;
  closingBudgetN:number;
}
export function latchInput({handing,guard,insideSpring,outsideSpring,fitOffsetMm}:Local):LatchInput {
  return {handing,guard,insideSpring,outsideSpring,fitOffsetMm,bevel:handing,
    pinMu:[0,.0625],hubPreloadNmm:[20,24],hubRateNmmPerT:[12,16],bearingDragNmm:[2,4],
    yokePreloadN:[1,1.25],yokeRateNPerMm:[.125,.25],latchPreloadN:[3,4],latchRateNPerMm:[.5,1],
    liftPreloadN:[1.5,2],liftRateNPerMm:[.25,.5],plungerPreloadN:[3,4],plungerRateNPerMm:[.5,.75],
    guideDragN:[0,.5],endLoadN:[35,40],toothCapacityN:[60,65],
    leverBudgetNmm:500,yokeBudgetN:24,closingBudgetN:24};
}

/** Animation only. Receipts never sample this function as a proof. */
export function latchPose(kit:Pick<Local,"guard">,insideT:number,outsideT:number,keyYokeMm:number,strikeMm:number){
  if(![insideT,outsideT,keyYokeMm,strikeMm].every(Number.isFinite)||
      insideT<0||insideT>.5||outsideT<0||outsideT>.5||keyYokeMm<0||keyYokeMm>12||strikeMm<0||strikeMm>4)
    throw new RangeError("Lock Bench latch pose outside chart");
  const pin=(t:number):I=>[60+30*t/(1+t*t),60-15*(1-t*t)/(1+t*t)];
  const insidePinMm=pin(insideT),outsidePinMm=pin(outsideT);
  const x=insidePinMm[0]-60,y=outsidePinMm[0]-60;
  const s=Math.max(x,y,keyYokeMm),g=kit.guard?Math.max(2-strikeMm/2,Math.min(2,s)):2;
  return {insidePinMm,outsidePinMm,yokeMm:s,latchMm:Math.max(s-2,0),guardLiftMm:g,
    guardOverlapMm:Math.max(0,1-g),insideGapMm:s-x,outsideGapMm:s-y};
}
const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
const bands=["pinMu","hubPreloadNmm","hubRateNmmPerT","bearingDragNmm","yokePreloadN",
  "yokeRateNPerMm","latchPreloadN","latchRateNPerMm","liftPreloadN","liftRateNPerMm",
  "plungerPreloadN","plungerRateNPerMm","guideDragN","endLoadN","toothCapacityN"] as const;
const scalar=["leverBudgetNmm","yokeBudgetN","closingBudgetN"] as const;
function snapshot(i:LatchInput):LatchInput{
  const finite=(x:unknown)=>typeof x==="number"&&Number.isFinite(x);
  if(!i||Object.keys(i).length!==24||![i.handing,i.bevel].every(v=>v==="L"||v==="R")
    ||![i.guard,i.insideSpring,i.outsideSpring].every(v=>typeof v==="boolean")||!finite(i.fitOffsetMm)
    ||!scalar.every(k=>finite(i[k]))||!bands.every(k=>Array.isArray(i[k])&&i[k].length===2&&finite(i[k][0])&&finite(i[k][1])))
    throw new TypeError("Expected Lock Bench latch cartridge, budgets and finite force bands");
  return {...i,...Object.fromEntries(bands.map(k=>[k,[...i[k]]]))};
}
function supported(i:LatchInput){
  const quantized=(v:number)=>v>=0&&v<=1000&&Number.isInteger(16*v);
  return i.fitOffsetMm===0&&scalar.every(k=>quantized(i[k]))&&bands.every(k=>{
    const [a,b]=i[k]; return quantized(a)&&quantized(b)&&a<=b;
  })&&i.pinMu[1]>i.pinMu[0]&&i.pinMu[1]<=.5&&i.yokeRateNPerMm[0]>0;
}
type Grade="met"|"short"|"not proven";
function conclude(met:boolean,disproved=false):Grade{
  return met?"met":disproved?"short":"not proven";
}
function proof(i:LatchInput){
  // Use the eccentric-contact proof for pin migration and axial compression
  // only. Total load below adds preload and the two intermittent followers.
  const contact=movingContactCell({travel:[0,.5],radiusMm:2,eccentricityMm:15,
    followerStopMm:2,stiffnessNPerMm:i.yokeRateNPerMm,mu:i.pinMu,
    maxCompressionMm:12,maxDragN:1000},[0,.5]);
  const y=sub(pt(60),contact.diskSupportMm[0]);
  if(y[0]<44||y[1]>52||contact.slipDxPerRadMm[0]<-15)return null;

  // The drive endpoint is exact: 30*(1/2)/(5/4)=12. All load hull
  // endpoints below are exact dyadics, denominator <= 512, well under
  // 2^53 ticks. They need no rounded-nearest shortcut or tolerance.
  const drag=i.guideDragN[1];
  const peak=(P:I,K:I,stroke:number)=>P[1]+K[1]*stroke+drag;
  const yokeN=peak(i.yokePreloadN,i.yokeRateNPerMm,12);
  const boltN=peak(i.latchPreloadN,i.latchRateNPerMm,10);
  const liftN=i.guard?peak(i.liftPreloadN,i.liftRateNPerMm,2):0;
  // Even include both followers at the corner. Unilateral ramps have
  // slopes 0/1 in yoke travel; the plunger ramp has absolute slope 1/2.
  const normalMaxN=yokeN+boltN+liftN;
  const plungerN=i.guard?peak(i.plungerPreloadN,i.plungerRateNPerMm,4)+liftN/2:0;
  const restoreN={yoke:i.yokePreloadN[0]-drag,latch:i.latchPreloadN[0]-drag,
    blade:i.guard?i.liftPreloadN[0]-drag:null,
    plunger:i.guard?i.plungerPreloadN[0]-drag-liftN/2:null};
  const follows=Object.values(restoreN).every(v=>v===null||v>0);
  // Friction at a pin costs <= μN*(2+X) per radian; even if both pins
  // meet, each N is nonnegative and no larger than the total load.
  const returnArmMinMm=9-14*i.pinMu[1];
  function hub(spring:boolean){
    const returnMarginNmm=(spring?i.hubPreloadNmm[0]:0)-i.bearingDragNmm[1];
    const torqueMaxNmm=(15+14*i.pinMu[1])*normalMaxN+i.bearingDragNmm[1]
      +(spring?i.hubPreloadNmm[1]+i.hubRateNmmPerT[1]/2:0);
    const startMinNmm=15*i.yokePreloadN[0]+(spring?i.hubPreloadNmm[0]:0);
    return {returnMarginNmm,torqueMaxNmm,startMinNmm,
      retracts:conclude(follows&&torqueMaxNmm<=i.leverBudgetNmm,follows&&startMinNmm>i.leverBudgetNmm),
      returns:conclude(returnArmMinMm>0&&returnMarginNmm>0,!spring),
      // The opposite lever holds s=12; t=1/4 leaves this pin unloaded.
      // Separation = 12-120/17 = 84/17. No spring => zero return couple.
      failure:spring?null:{heldOtherT:.5,testT:.25,gapRatioMm:[84,17],returnCoupleNmm:0}};
  }
  const insideHub=hub(i.insideSpring),outsideHub=hub(i.outsideSpring);
  // Square shoulder normal is axial, zero lift work. End load is a
  // separate static test at rest. No material failure modeled above cap.
  const guardHolds=conclude(i.guard&&follows&&i.endLoadN[1]<=i.toothCapacityN[0],
    !i.guard&&follows&&i.endLoadN[0]>boltN);
  const strikeMaxN=Math.max(1.25*boltN,plungerN);
  const capabilities={insideRetracts:insideHub.retracts,outsideRetracts:outsideHub.retracts,
    insideReturns:insideHub.returns,outsideReturns:outsideHub.returns,guardHolds,
    latchReturns:conclude(follows),
    strikeCloses:conclude(follows&&i.handing===i.bevel&&strikeMaxN<=i.closingBudgetN,i.handing!==i.bevel),
    yokeRetracts:conclude(follows&&normalMaxN<=i.yokeBudgetN,follows&&i.yokePreloadN[0]>i.yokeBudgetN)};
  return {capabilities,
    geometry:{hubs:["insideHub","outsideHub"],centreMm:[60,60],pinRadiusMm:2,
      pinCentreStartMm:[60,45],pinCentreEndMm:[72,51],pinArmMm:[9,15],pinSlipMagnitudeMmPerRad:[2,14],
      pinZmm:[[.75,5.5],[-5.5,-.75]],axialFaceOverlapMm:1.25,unilateralGapMm:[0,12],
      yokeFaceXmm:[62,74],yokeFaceYmm:[40,56],contactYmm:[45,51],
      stages:[{s:[0,2],latch:[0,0],closedLift:i.guard?[0,2]:null},
        {s:[2,12],latch:[0,10],closedLift:i.guard?[2,2]:null}],
      closedOverlapMm:i.guard?1:0,releaseReserveMm:i.guard?1:null,
      bevelRiseMm:10,bevelZmm:i.bevel==="L"?[-4,4]:[4,-4],strikeTraverseMm:i.handing==="L"?8:-8},
    forces:{normalMaxN,plungerN,restoreN,returnArmMinMm,insideHub,outsideHub,
      strikeMaxN,stopReactionN:i.guard?[Math.max(0,i.endLoadN[0]-i.latchPreloadN[1]-drag),i.endLoadN[1]]:null,
      noGuardNetMinN:i.guard?null:i.endLoadN[0]-boltN}};
}
export function proveLockLatch(raw:LatchInput){
  const input=snapshot(raw);
  const valid=supported(input);
  const details=valid?proof(input):null;
  const unknown:Grade="not proven";
  const capabilities=details?.capabilities??{insideRetracts:unknown,outsideRetracts:unknown,
    insideReturns:unknown,outsideReturns:unknown,guardHolds:unknown,latchReturns:unknown,
    strikeCloses:unknown,yokeRetracts:unknown};
  const rows=Object.entries(capabilities);
  const fail=rows.find(([,v])=>v==="short"),uncertain=rows.find(([,v])=>v==="not proven");
  const status:Grade=fail?"short":uncertain?"not proven":"met";
  const stop=!valid?(input.fitOffsetMm!==0?"offset-outside-contact-chart":"unsupported-band"):
    !details?"pin-contact-domain":fail?.[0]??uncertain?.[0]??null;
  const requestedRange={insideT:[0,.5],outsideT:[0,.5],yokeMm:[0,12],strikeMm:[0,4]};
  const claims={schema:"mutiny.spatial/3",kind:"M029-split-latch",input,status,stop,capabilities,
    requestedRange,verifiedRange:status==="met"?requestedRange:null,
    scope:"Free hubs; staged handed strike; unloaded withdrawal; separate closed static end load. No ratings."};
  const body={...claims,geometry:details?.geometry??null,forces:details?.forces??null};
  return {...body,digest:sha(claims),storedDigest:sha(body)};
}
export type LockLatchReceipt=ReturnType<typeof proveLockLatch>;
