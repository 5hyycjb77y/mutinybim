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
const zero=q(0), neg=(x:R):R=>[-x[0],x[1]];
const low=(a:R,b:R)=>le(a,b)?a:b, high=(a:R,b:R)=>le(a,b)?b:a, abs=(x:R)=>high(x,neg(x));
type E=readonly [R,R];
const pin=(r:R):E=>[r,r], negE=(x:E):E=>[neg(x[1]),neg(x[0])];
const addE=(a:E,b:E):E=>[plus(a[0],b[0]),plus(a[1],b[1])];
const subE=(a:E,b:E)=>addE(a,negE(b));
const positive=(a:E):E=>[high(a[0],zero),high(a[1],zero)];
const product=(a:E,b:E):E=>{
  const z=a.flatMap(x=>b.map(y=>times(x,y)));
  return [z.reduce(low),z.reduce(high)];
};
const interval=(b:[number,number]):E=>[q(b[0]),q(b[1])];
const maxAbs=(e:E)=>high(abs(e[0]),abs(e[1]));
const bounded=(x:unknown,e:E):x is [number,number]=>band(x)&&x[0]<=x[1]&&le(q(x[0]),e[0])&&le(e[1],q(x[1]));
const knownBand=(x:unknown):x is [number,number]=>band(x)&&x.every(v=>Math.abs(v)<=1e6);
const scalars=["radiusMm","eccentricityMm","halfFaceMm","upperStopMm","lowerStopMm","holdMarginNmm","releaseTorqueNmm"] as const;
const tanSin=(t:number)=>{const u=q(t);return divide(times(q(2),u),plus(one,times(u,u)));};
// cos(theta) = 2/(1+t*t) - 1, an algebraically distinct evaluation.
const tanCos=(t:number)=>{const u=q(t);return minus(divide(q(2),plus(one,times(u,u))),one);};
const width=1/4096;
function check(w:unknown){
  const bad=(why:string)=>({ok:false,why} as const);
  if(!obj(w)||Object.keys(w).length!==17||w.schema!=="mutiny.spatial/3"||w.kind!=="opposed-cam"||!obj(w.input)
    ||!same(w.advanceSlip,["left","right"])||!same(w.reverseSlip,["right","left"])||w.holdFrictionDirection!=="unknown")return bad("header");
  const f=w.input,{travel,upperK,lowerK,mu}=f;
  if(Object.keys(f).length!==11||!knownBand(travel)||!knownBand(upperK)||!knownBand(lowerK)||!knownBand(mu)||!same(w.requested,travel)
    ||!scalars.every(k=>num(f[k])&&Math.abs(f[k])<=1e6))return bad("fixture");
  const {radiusMm:r,eccentricityMm:e,halfFaceMm:half,upperStopMm:top,lowerStopMm:bottom,holdMarginNmm:margin,releaseTorqueNmm:capacity}=
    Object.fromEntries(scalars.map(k=>[k,f[k]])) as Record<typeof scalars[number],number>;
  const [a,b]=travel;
  const supported=a>=0&&a<1&&b>1&&b<=2&&e>0&&r>e&&half>0&&top>0&&bottom>0
    &&upperK[0]>0&&upperK[1]>upperK[0]&&lowerK[0]>0&&lowerK[1]>lowerK[0]&&mu[0]>=0&&mu[1]>mu[0]&&margin>=0&&capacity>=0;
  const exact=(l:number,h:number)=>{
    const s0=tanSin(l),s1=tanSin(h), sn:E=[low(s0,s1),l<=1&&h>=1?one:high(s0,s1)],cs:E=[tanCos(h),tanCos(l)];
    const x=product(pin(q(e)),cs),y=product(pin(q(e)),sn);
    const make=(sign:number,stop:number,k:[number,number])=>{
      const dy=addE(product(pin(q(sign)),y),pin(q(r)));
      const lift=subE(dy,pin(q(stop))), normal=product(interval(k),positive(lift)), drag=product(interval(mu),normal);
      const face:E=[high(q(stop),dy[0]),high(q(stop),dy[1])];
      return {dy,lift,normal,drag,face:sign===1?face:negE(face),arc:sign===1?[sn,cs]:[negE(sn),negE(cs)],
        gap:positive(negE(lift)),disk:sign===1?dy:negE(dy),slip:sign===1?negE(dy):dy};
    };
    const upper=make(1,top,upperK),lower=make(-1,bottom,lowerK);
    const dragTorque=addE(product(upper.drag,upper.dy),product(lower.drag,lower.dy));
    const bearingY=subE(upper.normal,lower.normal),normalTorque=product(negE(bearingY),x);
    return {x,y,upper,lower,dragTorque,bearingY,normalTorque,holdTorque:subE(normalTorque,[zero,dragTorque[1]]),
      releaseNeed:positive(addE(normalTorque,dragTorque)),faceReserve:pin(minus(q(half),maxAbs(x)))};
  };
  const verifyCell=(value:unknown,left:number,right:number)=>{
    if(!obj(value)||Object.keys(value).length!==12||!same(value.driver,[left,right]))return false;
    const re=exact(left,right), points=["diskY","lift","gap","faceY","normal","drag","advanceSlip"] as const;
    const validate=(v:unknown,c:typeof re.upper,up:boolean)=>{
      if(!obj(v)||Object.keys(v).length!==9||!same(v.worldNormal,[0,up?1:-1])||!Array.isArray(v.diskLocalNormal)||v.diskLocalNormal.length!==2
        ||!c.arc.every((n,k)=>bounded(v.diskLocalNormal instanceof Array?v.diskLocalNormal[k]:null,n)))return false;
      const bounds=points.map(p=>v[p]), exacts=[c.disk,c.lift,c.gap,c.face,c.normal,c.drag,c.slip];
      return bounds.every((claim,idx)=>bounded(claim,exacts[idx]!))&&[v.normal,v.gap,v.drag].every(n=>band(n)&&n[0]>=0)
        &&band(v.advanceSlip)&&(up?v.advanceSlip[1]<0:v.advanceSlip[0]>0);
    };
    return validate(value.upper,re.upper,true)&&validate(value.lower,re.lower,false)
      &&(["x","y","bearingY","faceReserve","normalTorque","dragTorque","holdTorque","releaseNeed"] as const).every(k=>bounded(value[k],re[k]))
      &&num(value.bearingXAmp)&&le(high(re.upper.drag[1],re.lower.drag[1]),q(value.bearingXAmp));
  };
  const {digest,storedDigest,cells,endpoint,releaseAt,...claims}=w;
  if(!Array.isArray(cells)||cells.length>256||!Array.isArray(w.rows)||w.rows.length!==3||digest!==sha(claims)
    ||storedDigest!==sha({...claims,cells,endpoint,releaseAt}))return bad("digest");
  const specs=[["closing-stop-margin",">",margin],["reverse-actuator","<=",capacity],["release-target-gap",">",0]] as const;
  const rs=w.rows as unknown[];
  if(!specs.every(([id,relation,limit],idx)=>{
    const row=rs[idx];
    return obj(row)&&Object.keys(row).length===5&&row.id===id&&row.relation===relation&&row.limit===limit;
  }))return bad("rows");
  const [hrow,rrow,grow]=rs as Record<string,unknown>[];
  if(!hrow||!rrow||!grow)return bad("rows-missing");
  if(endpoint===null){
    if(cells.length||releaseAt!==null||w.transition!==null||w.verified!==null||w.verdict!=="not proven"
      ||!rs.every(row=>obj(row)&&row.status==="not proven"&&row.at===null)
      ||(supported?!["face-end","contact-mode","crossing-unresolved"].includes(String(w.stop)):w.stop!=="unsupported-domain"))return bad("empty");
    return {ok:true,verdict:"not proven"} as const;
  }
  const t=w.transition;
  if(!supported||!knownBand(t)||!(a<t[0]&&t[0]<t[1]&&t[1]<1&&t[1]-t[0]<=width)
    ||!verifyCell(endpoint,b,b)||!obj(endpoint)||!band(endpoint.holdTorque))return bad("profile");
  const all=exact(a,b);
  if(le(all.faceReserve[0],zero)||le(all.lower.lift[0],zero)||le(zero,exact(t[0],t[0]).upper.lift[1])
    ||le(exact(t[1],t[1]).upper.lift[0],zero)||le(exact(b,b).upper.lift[0],zero)||le(exact(1,1).bearingY[0],zero))return bad("physical-mode");
  let last=a,crossed=false,deadCenter=false;
  let releaseUpper=0, lastHold=-Infinity;
  for(const c of cells){
    if(!obj(c)||!knownBand(c.driver)||!band(c.releaseNeed)||!band(c.holdTorque))return bad("cell");
    const [left,right]=c.driver;
    if(left!==last||right<=left||right>b||left<1&&right>1||!verifyCell(c,left,right))return bad("partition");
    if(left===t[0]&&right===t[1])crossed=true;
    if(right===1)deadCenter=true;
    releaseUpper=Math.max(releaseUpper,c.releaseNeed[1]);lastHold=c.holdTorque[0];last=right;
  }
  if(last!==b||!crossed||!deadCenter)return bad("coverage");
  const end=exact(b,b);
  if(hrow.status==="met"){
    if(lastHold<=margin||hrow.at!==null)return bad("hold-met");
  }else if(hrow.status==="short"){
    // A zero static friction specimen is admissible; its active spring moment
    // alone can witness a failure to reach strictly more than the margin.
    if(hrow.at!==b||!le(end.normalTorque[1],q(margin)))return bad("hold-short");
  }else if(hrow.status!=="not proven"||hrow.at!==null)return bad("hold-unresolved");
  if(rrow.status==="met"){
    if(releaseUpper>capacity||rrow.at!==null||releaseAt!==null)return bad("release-met");
  }else if(rrow.status==="short"){
    const at=rrow.at;
    if(!num(at)||!(at>a&&at<b)||!verifyCell(releaseAt,at,at)||le(exact(at,at).releaseNeed[0],q(capacity)))return bad("release-short");
  }else if(rrow.status!=="not proven"||rrow.at!==null||releaseAt!==null)return bad("release-unresolved");
  if(grow.status!=="met"||grow.at!==null||le(exact(a,a).upper.gap[0],zero))return bad("release-gap");
  const status=[hrow.status,rrow.status];
  const verdict=status.includes("short")?"short":status.every(s=>s==="met")?"met":"not proven";
  if(w.verdict!==verdict||!same(w.verified,verdict==="met"?travel:null)
    ||w.stop!==(verdict==="met"?null:verdict==="short"?"witnessed-limit":"torque-unresolved"))return bad("verdict");
  return {ok:true,verdict} as const;
}
export function readOpposedCam(w:unknown) {
  try{return check(w);}catch{return {ok:false,why:"malformed"} as const;}
}
