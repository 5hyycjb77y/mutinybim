// SPDX-License-Identifier: Apache-2.0
function sortKeys(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x !== null && typeof x === "object") {
    return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([k, v]) => [k, sortKeys(v)]));
  }
  return x;
}
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256Hex(s: string): string {
  const msg = new TextEncoder().encode(s), n = ((msg.length + 9 + 63) >> 6) << 6, b = new Uint8Array(n);
  b.set(msg); b[msg.length] = 0x80;
  const dv = new DataView(b.buffer), bits = msg.length * 8;
  dv.setUint32(n - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(n - 4, bits >>> 0);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Uint32Array(64);
  const rot = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + 4 * i);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      w[i] = (w[i - 16]! + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K256[i]! + w[i]!) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + bb) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
/** "sha256:" + hex of the canonical JSON (keys sorted). */
const sha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

/**
 * Independent Lock Bench reader. SHA implementation above from
 * captured-track-loaded-witness. Rebuild the rational geometry from a
 * 3-4-5 triangle and use integer force ticks (1024 per N or Nmm), not
 * the solver's contact evaluator. No function name or fitted dog needed.
 */
type Pair=readonly [number,number];
type Grade="met"|"short"|"not proven";
const fields=["pinMu","bearingDragNmm","guideDragN","endLoadN","toothCapacityN",
  "hubPreloadNmm","hubRateNmmPerT","latchPreloadN","latchRateNPerMm",
  "yokePreloadN","yokeRateNPerMm","plungerPreloadN","plungerRateNPerMm",
  "liftPreloadN","liftRateNPerMm"] as const;
type Fixture=Record<typeof fields[number],Pair>&{
  bevel:"L"|"R"; handing:"L"|"R"; guard:boolean; insideSpring:boolean; outsideSpring:boolean;
  fitOffsetMm:number; leverBudgetNmm:number; closingBudgetN:number; yokeBudgetN:number;
};
function data(x:unknown,depth=0):boolean{
  if(depth>10)return false;
  if(!x||typeof x!=="object")return x===null||typeof x==="boolean"||typeof x==="string"||Number.isFinite(x);
  if(Array.isArray(x))return x.length<=32&&Object.keys(x).length===x.length&&x.every(v=>data(v,depth+1));
  return Object.keys(x).length<=32&&Object.values(x).every(v=>data(v,depth+1));
}
const equal=(x:unknown,y:unknown)=>JSON.stringify(sortKeys(x))===JSON.stringify(sortKeys(y));
const q=1024;
function verify(i:Fixture){
  // Below, all forces and moments use integer ticks. Max/min over each
  // affine spring load is attained at a stroke end and a band vertex.
  const band=(v:Pair):Pair=>[v[0]*q,v[1]*q];
  const d=band(i.guideDragN)[1],bearing=band(i.bearingDragNmm)[1];
  const [y0,y1]=band(i.yokePreloadN),[b0,b1]=band(i.latchPreloadN);
  const [g0,g1]=band(i.liftPreloadN),[p0,p1]=band(i.plungerPreloadN);
  const [h0,h1]=band(i.hubPreloadNmm),[lo,hi]=band(i.endLoadN);
  // For t in [0,1/2] the projection derivative has numerator
  // 30(1-t²)>0. Tangency at (sin,cos)=(4/5,3/5) is therefore
  // extremal. Both cam flats have the same travel on their own axes.
  const e=15,r=2,last=e*4/5,arm=e*3/5,travel=last-2;
  const yoke=y1+d+last*band(i.yokeRateNPerMm)[1];
  const latch=b1+d+travel*band(i.latchRateNPerMm)[1];
  const lifter=i.guard?g1+d+2*band(i.liftRateNPerMm)[1]:0;
  const plunger=i.guard?p1+d+4*band(i.plungerRateNPerMm)[1]+lifter/2:0;
  const thrust=yoke+latch+lifter;
  const open=i.guard?[g0-d,p0-d-lifter/2]:[];
  const positive=Math.min(y0-d,b0-d,...open)>0;
  const loss=(last+r)*band(i.pinMu)[1];
  const forceForStrike=Math.max(latch*10/8,plunger);
  function judge(won:boolean,lost=false):Grade{
    if(lost)return "short";
    return won?"met":"not proven";
  }
  function drive(spring:boolean){
    // A pin which touches is assisted by N*(arm - μ*(last+r)).
    // A separated pin must instead return on its own spring alone.
    const margin=spring?h0-bearing:-bearing;
    const maximum=bearing+(e*q+loss)*thrust/q+(spring?h1+band(i.hubRateNmmPerT)[1]/2:0);
    const first=e*y0+(spring?h0:0);
    if(!Number.isSafeInteger(maximum))throw new Error("Outside force grid");
    const testNumerator=2*e*4; // X(1/4) = 2e*4/(4²+1)
    return {returnMarginNmm:margin/q,torqueMaxNmm:maximum/q,startMinNmm:first/q,
      retracts:judge(positive&&i.leverBudgetNmm*q>=maximum,positive&&i.leverBudgetNmm*q<first),
      returns:judge(margin>0&&arm*q>loss,!spring),
      failure:spring?null:{heldOtherT:.5,testT:.25,gapRatioMm:[17*last-testNumerator,17],returnCoupleNmm:0}};
  }
  const a=drive(i.insideSpring),b=drive(i.outsideSpring);
  const guardHolds=judge(positive&&i.guard&&band(i.toothCapacityN)[0]>=hi,positive&&!i.guard&&lo>latch);
  const capabilities={insideRetracts:a.retracts,outsideRetracts:b.retracts,insideReturns:a.returns,
    outsideReturns:b.returns,guardHolds,latchReturns:judge(positive),
    strikeCloses:judge(positive&&i.closingBudgetN*q>=forceForStrike,i.handing!==i.bevel),
    yokeRetracts:judge(positive&&i.yokeBudgetN*q>=thrust,positive&&i.yokeBudgetN*q<y0)};
  const yStart=60-e,yEnd=60-arm,face=60+r;
  const geometry={hubs:["insideHub","outsideHub"],centreMm:[60,60],pinRadiusMm:r,
    pinCentreStartMm:[60,yStart],pinCentreEndMm:[60+last,yEnd],pinArmMm:[arm,e],
    pinSlipMagnitudeMmPerRad:[r,last+r],
    pinZmm:[[3/4,11/2],[-11/2,-3/4]],axialFaceOverlapMm:2-3/4,unilateralGapMm:[0,last],
    yokeFaceXmm:[face,face+last],yokeFaceYmm:[40,56],
    contactYmm:[yStart,yEnd],stages:[{s:[0,2],latch:[0,0],closedLift:i.guard?[0,2]:null},
      {s:[2,last],latch:[0,travel],closedLift:i.guard?[2,2]:null}],
    closedOverlapMm:i.guard?4/2-1:0,releaseReserveMm:i.guard?2-1:null,
    bevelRiseMm:travel,bevelZmm:i.bevel==="R"?[4,-4]:[-4,4],strikeTraverseMm:i.handing==="R"?-8:8};
  const forces={normalMaxN:thrust/q,plungerN:plunger/q,restoreN:{yoke:(y0-d)/q,latch:(b0-d)/q,
    blade:i.guard?open[0]!/q:null,plunger:i.guard?open[1]!/q:null},
    returnArmMinMm:(arm*q-loss)/q,insideHub:a,outsideHub:b,strikeMaxN:forceForStrike/q,
    stopReactionN:i.guard?[Math.max(0,lo-b1-d)/q,hi/q]:null,noGuardNetMinN:i.guard?null:(lo-latch)/q};
  return {geometry,forces,capabilities};
}
/** Optional expected binds the receipt to the caller's independent assembly. */
export function checkLockLatch(receipt:unknown,expected?:Fixture):boolean{
  try{
    if(!data(receipt))return false;
    const {input}=receipt as {input:Fixture};
    if(expected!==undefined&&(!data(expected)||!equal(expected,input)))return false;
    const budgets=[input.leverBudgetNmm,input.yokeBudgetN,input.closingBudgetN];
    if(Object.keys(input).length!==24||![input.bevel,input.handing].every(v=>v==="L"||v==="R")
       ||![input.guard,input.insideSpring,input.outsideSpring].every(x=>typeof x==="boolean")
       ||!Number.isFinite(input.fitOffsetMm)||!budgets.every(Number.isFinite)
       ||!fields.every(k=>Array.isArray(input[k])&&input[k].length===2&&input[k].every(Number.isFinite)))return false;
    const valid=input.fitOffsetMm===0&&[...budgets,...fields.flatMap(k=>input[k])]
      .every(x=>Number.isSafeInteger(x*16)&&x>=0&&x<=1000)
      &&fields.every(k=>input[k][0]<=input[k][1])&&input.pinMu[0]<input.pinMu[1]
      &&input.pinMu[1]<=.5&&input.yokeRateNPerMm[0]>0;
    const model=valid?verify(input):null;
    const capabilities=model?.capabilities??{insideRetracts:"not proven",outsideRetracts:"not proven",
      insideReturns:"not proven",outsideReturns:"not proven",guardHolds:"not proven",latchReturns:"not proven",
      strikeCloses:"not proven",yokeRetracts:"not proven"};
    let status:Grade="met",stop:string|null=null;
    if(!valid){
      status="not proven";stop=input.fitOffsetMm?"offset-outside-contact-chart":"unsupported-band";
    }else{
      for(const [id,grade] of Object.entries(capabilities)){
        if(grade==="short"){status="short";stop=id;break;}
        if(grade==="not proven"&&!stop){status="not proven";stop=id;}
      }
    }
    const requestedRange={insideT:[0,1/2],outsideT:[0,1/2],yokeMm:[0,12],strikeMm:[0,4]};
    const claims={schema:"mutiny.spatial/3",kind:"M029-split-latch",input,status,stop,capabilities,
      requestedRange,verifiedRange:status==="met"?requestedRange:null,
      scope:"Free hubs; staged handed strike; unloaded withdrawal; separate closed static end load. No ratings."};
    const body={...claims,geometry:model?.geometry??null,forces:model?.forces??null};
    return equal(receipt,{...body,digest:sha(claims),storedDigest:sha(body)});
  }catch{return false;}
}
