// SPDX-License-Identifier: Apache-2.0
/** Zero-import reader; exact dyadic rational extrema rederived from the authored fixture. */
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


type R=readonly [bigint,bigint];
function q(x:number):R {
  const view=new DataView(new ArrayBuffer(8));
  view.setFloat64(0,x);
  const bits=view.getBigUint64(0),e=Number((bits>>52n)&2047n);
  const sign=bits>>63n?-1n:1n;
  const m=sign*((bits&((1n<<52n)-1n))+(e?1n<<52n:0n));
  const exp=(e||1)-1075;
  return exp>=0?[m<<BigInt(exp),1n]:[m,1n<<BigInt(-exp)];
}
const plus=(a:R,b:R):R=>[a[0]*b[1]+b[0]*a[1],a[1]*b[1]];
const minus=(a:R,b:R):R=>plus(a,[-b[0],b[1]]);
const times=(a:R,b:R):R=>[a[0]*b[0],a[1]*b[1]];
const divide=(a:R,b:R):R=>[a[0]*b[1],a[1]*b[0]];
const le=(a:R,b:R)=>a[0]*b[1]<=b[0]*a[1];
const one=q(1);
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const num=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const band=(x:unknown):x is [number,number]=>Array.isArray(x)&&x.length===2&&num(x[0])&&num(x[1]);
const same=(a:unknown,b:unknown)=>JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
const zero=q(0), two=q(2);
const max=(a:R,b:R)=>le(a,b)?b:a;
const fields=["radiusMm","eccentricityMm","followerStopMm","maxCompressionMm","maxDragN"] as const;
const rules=[["gap","≥","mm"],["normal","≥","N"],["compression","≤","mm"],["drag","≤","N"]] as const;
const assumptions=[
  "Ideal keyed eccentric circle and frictionless follower guide; zero preload. Spring tangent stiffness is declared.",
  "Prescribed driver t rises from start to end, reverses once, then retraces the interval; nonzero driver speed is assumed only in the interiors of the two legs.",
  "The Coulomb band bounds sliding drag and force magnitude at reversal; no turn force direction, driver capacity, inertia, damping, impact or hardware rating is claimed.",
  "Only the specified circle and plane mate; no generic convex search, sprag geometry, or obstacle coverage.",
];
type Bounds=readonly [R,R];
const scale=(v:Bounds,n:R):Bounds=>[times(v[0],n),times(v[1],n)];
const riseAt=(t:number)=>{const a=q(t);return divide(times(two,a),plus(one,times(a,a)));};
const runAt=(t:number)=>{const a=q(t),sq=times(a,a);return divide(minus(one,sq),plus(one,sq));};
function encloses(claim:unknown,exact:Bounds):claim is [number,number] {
  return band(claim)&&claim[0]<=claim[1]&&le(q(claim[0]),exact[0])&&le(exact[1],q(claim[1]));
}

function read(w:unknown) {
  const bad=(why:string)=>({ok:false,why} as const);
  if(!obj(w)||Object.keys(w).length!==9||w.schema!=="mutiny.spatial/2"||w.kind!=="moving-contact"
    ||!obj(w.travel)||!obj(w.obstacles)||!same(w.assumptions,assumptions))return bad("header");
  const {travel,obstacles}=w,x=travel.input;
  if(!obj(x)||!band(x.travel)||!band(x.mu)||!band(x.stiffnessNPerMm)||!fields.every(k=>num(x[k]))
    ||Object.keys(x).length!==8||Object.keys(travel).length!==3||Object.keys(obstacles).length!==7
    ||!same(travel.requested,x.travel))return bad("fixture");
  const {travel:range,mu,stiffnessNPerMm:k}=x;
  const {radiusMm:r,eccentricityMm:e,followerStopMm:h,maxCompressionMm,maxDragN}=
    Object.fromEntries(fields.map(f=>[f,x[f]])) as Record<typeof fields[number],number>;
  if([...range,...mu,...k,r,e,h,maxCompressionMm,maxDragN].some(n=>Math.abs(n)>1e6))return bad("fixture-domain");
  const [start,end]=range;
  const supported=start>=0&&start<end&&end<=1&&r>0&&e>0&&h>0&&k[0]>0&&k[1]>=k[0]
    &&mu[0]>=0&&mu[1]>mu[0]&&maxCompressionMm>=0&&maxDragN>=0;
  const exactLift=(t:number)=>minus(plus(q(r),times(q(e),riseAt(t))),q(h));
  const {transitions,phaseBounds,whole,...rest}=obstacles;
  const {verdict,stop,rows,turnSlipDirection}=rest;
  if(turnSlipDirection!=="not proven"||!Array.isArray(rows)||rows.length!==4||!Array.isArray(phaseBounds))return bad("answer-shape");
  if(!same(travel.verified,verdict==="met"?range:null))return bad("verified");
  const {digest,storedDigest,travel:_,obstacles:__,...head}=w;
  const {phaseBounds:___,whole:____,...claims}=obstacles;
  if(head.travelDigest!==sha(travel)||head.obstacleDigest!==sha(claims)||digest!==sha(head)
    ||storedDigest!==sha({...head,travel,obstacles}))return bad("digest");
  const checkCell=(cell:unknown,d:[number,number])=>{
    if(!obj(cell)||Object.keys(cell).length!==11||!same(cell.diskParameter,d)||!same(cell.outwardNormal,[0,1]))return false;
    const sin:Bounds=[riseAt(d[0]),riseAt(d[1])],cos:Bounds=[runAt(d[1]),runAt(d[0])];
    const lift:Bounds=[exactLift(d[0]),exactLift(d[1])];
    const height:Bounds=[plus(lift[0],q(h)),plus(lift[1],q(h))];
    const xx=scale(cos,q(e));
    const normal:Bounds=[times(q(k[0]),max(zero,lift[0])),times(q(k[1]),max(zero,lift[1]))];
    const pair=(b:unknown,a:Bounds,c:Bounds)=>Array.isArray(b)&&b.length===2&&encloses(b[0],a)&&encloses(b[1],c);
    return pair(cell.diskLocalUnitRadius,sin,cos)&&pair(cell.diskSupportMm,xx,height)
      &&pair(cell.faceSupportMm,xx,[max(q(h),height[0]),max(q(h),height[1])])
      &&encloses(cell.signedLiftMm,lift)&&encloses(cell.gapMm,[max(zero,minus(zero,lift[1])),max(zero,minus(zero,lift[0]))])
      &&cell.gapMm[0]>=0&&encloses(cell.compressionMm,[max(zero,lift[0]),max(zero,lift[1])])&&cell.compressionMm[0]>=0
      &&encloses(cell.normalN,normal)&&cell.normalN[0]>=0
      &&encloses(cell.dragN,[times(normal[0],q(mu[0])),times(normal[1],q(mu[1]))])&&cell.dragN[0]>=0
      &&encloses(cell.slipDxPerRadMm,[minus(zero,height[1]),minus(zero,height[0])])&&cell.slipDxPerRadMm[1]<0;
  };
  let hasProof=false;
  if(transitions===null){
    if(phaseBounds.length!==0||whole!==null||verdict!=="not proven"
      ||(supported?stop!=="crossing-not-bracketed"&&stop!=="crossing-resolution":stop!=="unsupported-domain"))return bad("empty-proof");
  }else{
    if(!supported||!Array.isArray(transitions)||transitions.length!==2||!obj(transitions[0])||!band(transitions[0].driver)
      ||!obj(whole))return bad("transition-shape");
    const [lo,hi]=transitions[0].driver;
    // Strict rise of 2t/(1+t²) on [0,1] proves a unique root on each leg.
    if(!(start<lo&&lo<hi&&hi<end&&hi-lo<=1/4096)||le(zero,exactLift(lo))||le(exactLift(hi),zero))return bad("crossing");
    const interval=[lo,hi] as [number,number];
    if(!same(transitions,[
      {leg:"advance",from:"separated",to:"sliding-left",driver:interval},
      {leg:"return",from:"sliding-right",to:"separated",driver:interval},
    ]))return bad("transitions");
    const phases=[
      ["advance","separated",[start,lo]],["advance","unilateral-crossing",interval],
      ["advance","sliding-left",[hi,end]],["return","sliding-right",[hi,end]],
      ["return","unilateral-crossing",interval],["return","separated",[start,lo]],
    ] as const;
    if(phaseBounds.length!==6||!phases.every(([leg,mode,d],idx)=>{
      const p:unknown=phaseBounds[idx];
      return obj(p)&&Object.keys(p).length===4&&p.leg===leg&&p.mode===mode&&same(p.driver,d)&&checkCell(p.bounds,[...d]);
    })||!checkCell(whole,range))return bad("cell-enclosure");
    hasProof=true;
  }
  const statuses=[];
  for(const [idx,[id,relation,units]] of rules.entries()){
    const rr:unknown=rows[idx],limit=id==="compression"?maxCompressionMm:id==="drag"?maxDragN:0;
    if(!obj(rr)||Object.keys(rr).length!==6||rr.id!==id||rr.relation!==relation||rr.units!==units||rr.limit!==limit)return bad("row-shape");
    const {status,at}=rr;
    if(at!==(status==="short"?end:null))return bad("row-witness");
    if(!hasProof){
      if(status!=="not proven")return bad("row-empty-proof");
    }else if(relation==="≥"){
      if(status!=="met")return bad("row-complementarity");
    }else{
      if(!obj(whole))return bad("missing-whole");
      const b=id==="compression"?whole.compressionMm:whole.dragN;
      if(!band(b))return bad("row-bounds");
      const c=exactLift(end), value=id==="compression"?c:times(times(c,q(k[1])),q(mu[1]));
      if(status==="met"?b[1]>limit:status==="short"?le(value,q(limit)):status!=="not proven"||b[1]<=limit)return bad("row-proof");
    }
    statuses.push(status);
  }
  const grade=statuses.includes("short")?"short":statuses.every(s=>s==="met")?"met":"not proven";
  if(verdict!==grade||(hasProof&&stop!==(grade==="met"?null:grade==="short"?"witnessed-limit":"threshold-unresolved")))return bad("verdict");
  return {ok:true,verdict} as const;
}
/** Verification does not import or call the solver, and requires plain JSON. */
export function checkMovingContactWitness(x:unknown) {
  try{return read(x);}catch{return {ok:false,why:"malformed"} as const;}
}
