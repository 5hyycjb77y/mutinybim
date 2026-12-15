// SPDX-License-Identifier: Apache-2.0
/** Independent zero-import affine belt reader. */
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


type I = readonly [number,number];
type B = readonly [I,I];
type O=Record<string,unknown>;
const obj=(x:unknown): x is O=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const n=(x:unknown):x is number=>typeof x==="number"&&Math.abs(x)<=1e6;
const i=(x:unknown):x is I=>Array.isArray(x)&&x.length===2&&n(x[0])&&n(x[1])&&x[0]<=x[1];
const b=(x:unknown):x is B=>Array.isArray(x)&&x.length===2&&i(x[0])&&i(x[1]);
const eq=(a:unknown,b:unknown)=>JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
const f=(x:number,s:number)=>x+s*((2**-53)*(1+2**-52)*Math.abs(x)+Number.MIN_VALUE);
const enc=(a:number,b:number):I=>[f(a,-1),f(b,1)];
const plus=(a:I,b:I)=>enc(a[0]+b[0],a[1]+b[1]);
const minus=(a:I,b:I)=>enc(a[0]-b[1],a[1]-b[0]);
const times=(a:I,b:I)=>{const c=a.flatMap(x=>b.map(y=>x*y));return enc(Math.min(...c),Math.max(...c));};
const p=(x:number):I=>[x,x];
const assumed=["Two aligned spans add twice extension; two take-up spans subtract twice take-up.",
  "Fixed loop is the zero-driver length; both shortening spans start at least baseLength long.",
  "Outer section allowances cover all rollers, spans and sag; obstacles are projected across full width.",
  "No traction, force, load, wear, tracking or control dynamics are inferred."];
function check(w:unknown){
  const bad={ok:false} as const;
  if(!obj(w)||w.schema!=="mutiny.spatial/2"||w.kind!=="flex-belt"||!eq(w.assumptions,assumed)
    ||!obj(w.travel)||!obj(w.travel.input)||!obj(w.obstacles))return bad;
  const {extension,takeup,fixedLoop,installedLength,permittedElongation,obstacles,baseLength,overhang,halfHeight}=w.travel.input;
  if(!i(extension)||!i(takeup)||!i(fixedLoop)||!i(installedLength)||!i(permittedElongation)
    ||!n(baseLength)||!n(overhang)||!n(halfHeight)||!Array.isArray(obstacles)||obstacles.length>128||!obstacles.every(b))return bad;
  const legal=[extension,takeup,fixedLoop,installedLength,permittedElongation].every(r=>r[0]>=0)
    &&installedLength[0]>0&&baseLength>0&&overhang>=0&&halfHeight>0&&takeup[1]<baseLength&&fixedLoop[0]>plus(p(baseLength),p(baseLength))[1];
  const end=plus(plus(p(baseLength),p(extension[1])),p(overhang))[1];
  const clear=obstacles.every(r=>r[0][0]>end||r[0][1]<-overhang||r[1][0]>halfHeight||r[1][1]<-halfHeight);
  const corners=extension.flatMap(x=>takeup.flatMap(t=>fixedLoop.flatMap(fixed=>installedLength.map(len=>{
    const at=[x,t,fixed,len];
    return {at,signed:minus(plus(p(fixed),times(p(2),minus(p(x),p(t)))),p(len))};
  }))));
  const proven=legal&&clear&&corners.every(c=>c.signed[0]>=permittedElongation[0]&&c.signed[1]<=permittedElongation[1]);
  const stop=w.obstacles.stop,verdict=w.obstacles.verdict,claim=w.obstacles.failure;
  let short=false,row:unknown=null;
  if(claim!==null){
    if(!legal||!obj(claim))return bad;
    const c=corners.find(corner=>eq(corner.at,claim.at));row=claim.row;
    short=!!c&&(row==="minimum-elongation"?c.signed[1]<permittedElongation[0]:
               row==="maximum-elongation"&&c.signed[0]>permittedElongation[1]);
    if(!short)return bad;
  }
  const expectedVerdict=proven?"met":short?"short":"not_proven";
  const expectedStop=proven?"certified":short?"violated-length":!legal?"unsupported-domain":clear?"unresolved-limit":"outer-overlap";
  const rows=["minimum-elongation","maximum-elongation","clearance"].map(id=>({id,
    relation:id==="minimum-elongation"?"≥":id==="maximum-elongation"?"≤":">",
    limit:id==="minimum-elongation"?permittedElongation[0]:id==="maximum-elongation"?permittedElongation[1]:0,
    status:proven?"met":row===id?"short":"not_proven"}));
  if(verdict!==expectedVerdict||stop!==expectedStop||!eq(w.obstacles.rows,rows)||!eq(w.travel.verified,proven?[extension,takeup]:null))return bad;
  const {travel,obstacles:obs,digest,storedDigest,...head}=w;
  if(head.travelDigest!==sha(travel)||head.obstacleDigest!==sha(obs)||digest!==sha(head)||storedDigest!==sha({...head,travel,obstacles:obs}))return bad;
  return {ok:true,verdict} as const;
}
export function checkFlexBeltWitness(w:unknown){try{return check(w);}catch{return {ok:false} as const;}}
