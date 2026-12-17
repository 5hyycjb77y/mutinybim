// SPDX-License-Identifier: Apache-2.0
/** Independent M343 checker. Adopt the native SHA and exact dyadic primitives from opposed-cam-witness. */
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
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const num=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const band=(x:unknown):x is [number,number]=>Array.isArray(x)&&x.length===2&&num(x[0])&&num(x[1]);
const same=(a:unknown,b:unknown)=>JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
const z=q(0),A=q(50),B=q(65),C=divide(q(255),q(257)),S=divide(q(32),q(257));
type Map343=Record<string,unknown>;
type Band=[number,number];
function must(valid:unknown):asserts valid { if(!valid)throw new Error("invalid M343 proof"); }
function shape(value:unknown,keys:string):asserts value is Map343 {
  must(obj(value)&&same(Object.keys(value).sort(),keys.split(" ").sort()));
}
// An independent rational value must be enclosed. Bound billboard-wide
// intervals too, so arbitrary force bars cannot pass as a tight replay.
function encloses(value:unknown,r:R):asserts value is Band {
  must(band(value)&&le(q(value[0]),r)&&le(r,q(value[1]))&&
    value[1]-value[0]<=1e-10*Math.max(1,Math.abs(value[0]),Math.abs(value[1])));
}
function validShape(g:unknown,r:number){
  shape(g,"kind innerCentreMm innerRadiusMm outerCentreMm outerRadiusMm innerContactMm outerContactMm outerUnitRadial designTangenciesMm backingMarginMm innerDiscOuterReserveMm closingArmMm");
  must(g.kind==="convex-hull-of-disks"&&same(g.innerCentreMm,[53,0])&&g.innerRadiusMm===3&&
    g.outerRadiusMm===r&&same(g.innerContactMm,[50,0])&&same(g.designTangenciesMm,[0,0])&&g.innerDiscOuterReserveMm===9);
  const pair=(v:unknown,d:R)=>{
    must(Array.isArray(v)&&v.length===2);
    encloses(v[0],times(C,d));encloses(v[1],times(S,d));
  };
  pair(g.outerContactMm,B);pair(g.outerUnitRadial,q(1));pair(g.outerCentreMm,minus(B,q(r)));
  encloses(g.closingArmMm,minus(times(B,C),A));
  // Exact separating plane: 255(65-r) - 257(r+50) = 3725 - 512r.
  encloses(g.backingMarginMm,divide(minus(q(3725),times(q(512),q(r))),q(257)));
  return g.backingMarginMm[0]>0;
}
function verifyForces(w:unknown,K:number,a:number,k:number,b:number,preload:number,D:number,mask:number){
  shape(w,"mask material cageClockwiseNmm drive transition slip wedgeInner wedgeOuter driveReserve");
  must(w.mask===mask&&same(w.material,[K,a,k,b]));
  const P=times(q(K),q(preload));encloses(w.cageClockwiseNmm,P);
  // Moment equation about the axle, not the outer contact:
  // 50 F + 65 T - P = 0. Solve for T, then project along global x,y.
  function checkMode(row:unknown,mu:number|null){
    shape(row,"Ni F No T outerReserve outerOtherReserve"+(mu===null?"":" dragNmm"));
    // At inner cone equality, (s+mu*c)F = -mu*T.
    const F=mu===null?divide(q(D),A):divide(times(minus(z,q(mu)),P),
      minus(times(B,plus(S,times(C,q(mu)))),times(A,q(mu))));
    const T=divide(minus(P,times(A,F)),B);
    const Ni=divide(plus(times(F,C),T),S),No=divide(plus(F,times(C,T)),S);
    encloses(row.F,F);encloses(row.T,T);encloses(row.Ni,Ni);encloses(row.No,No);
    const side=mu===null?minus(z,T):T,cone=times(q(b),No);
    encloses(row.outerReserve,minus(cone,side));encloses(row.outerOtherReserve,plus(cone,side));
    if(mu!==null)encloses(row.dragNmm,minus(z,times(A,F)));
    return {F:row.F,Ni,ok:[row.Ni,row.No,row.outerReserve,row.outerOtherReserve].every(t=>t[0]>0)};
  }
  const drive=checkMode(w.drive,null),rest=checkMode(w.transition,a),run=checkMode(w.slip,k);
  // Homogeneous limits from the R22 control, denominator 257.
  encloses(w.wedgeInner,divide(minus(times(q(a),q(3725)),q(2080)),q(257)));
  encloses(w.wedgeOuter,divide(minus(times(q(b),q(3955)),q(1600)),q(257)));
  encloses(w.driveReserve,minus(times(q(a),drive.Ni),divide(q(D),A)));
  must(obj(w.transition)&&band(w.transition.dragNmm));
  return {drag:w.transition.dragNmm,ok:drive.ok&&rest.ok&&run.ok&&
    [w.wedgeInner,w.wedgeOuter,w.driveReserve].every(t=>t[0]>0)&&rest.F[1]<run.F[0]&&run.F[1]<0};
}
function inspect(raw:unknown){
  shape(raw,"schema kind input requested verified verdict stop failedVertex closure wedgeAndOverrun motion scope geometry vertices digest storedDigest");
  const {digest,storedDigest,geometry,vertices,...claims}=raw;
  // Refuse false values before checking either hash.
  const i=raw.input;
  shape(i,"outerLobeMm preloadRad springNmmRad innerStatic innerKinetic outerStatic driveNmm dragCapNmm cageTravelDeg");
  const {outerLobeMm:r,preloadRad:p,springNmmRad:K,innerStatic:a,innerKinetic:k,outerStatic:b,driveNmm:D,dragCapNmm:cap,cageTravelDeg:t}=i;
  must(num(r)&&num(p)&&num(D)&&num(cap)&&num(t)&&band(K)&&band(a)&&band(k)&&band(b));
  must([r,p,D,cap,t,...K,...a,...k,...b].every(n=>Math.abs(n)<=1e5));
  must(raw.schema==="mutiny.spatial/3"&&raw.kind==="M343-sprag"&&same(raw.requested,[0,t])&&
    raw.scope==="one rigid sprag; quasi-static; imposed speeds; no dynamics or ratings"&&
    same(raw.motion,{drive:"co-rotation",reverse:"inner counter-rotates; outer and cage co-rotate",
      innerMigrationDeg:[0,2*t],outerSlip:0,reverseSlipPerCageRadMm:-100,spring:"clockwise pure couple; fixed relative preload"}));
  const supported=p>=.001&&p<=1&&D>0&&cap>=0&&t>0&&t<=90&&r>0&&r<15&&
    [K,a,k,b].every(([l,h],j)=>l>=.001&&l<=h&&h<=(j===0?1e4:2))&&k[1]<a[0];
  if(!supported)must(geometry===null);
  const closed=supported&&validShape(geometry,r);
  must(Array.isArray(vertices)&&vertices.length===(closed?16:0));
  let complete=closed,pass=true,fail:number|null=null;
  for(let m=0;m<vertices.length;m++){
    const v=verifyForces(vertices[m],K[m%2]!,a[(m>>1)%2]!,k[(m>>2)%2]!,b[m>>3]!,p,D,m);
    complete=complete&&v.ok;
    if(v.drag[1]>cap)pass=false;
    if(v.drag[0]>cap&&fail===null)fail=m;
  }
  const verdict=!complete?"not proven":fail!==null?"short":pass?"met":"not proven";
  const stop=!supported?"unsupported-domain":!closed?"flank-support":!complete?"contact-mode":
    fail!==null?"breakaway-drag":pass?null:"drag-unresolved";
  must(raw.verdict===verdict&&raw.stop===stop&&raw.failedVertex===(complete?fail:null)&&
    raw.closure===(closed?"met":"not proven")&&raw.wedgeAndOverrun===(complete?"met":"not proven")&&
    same(raw.verified,verdict==="met"?[0,t]:null));
  must(digest===sha(claims)&&storedDigest===sha({...claims,geometry,vertices}));
  return {ok:true as const,verdict};
}
export function readSprag(value:unknown){
  try{return inspect(value);}catch{return {ok:false as const};}
}
