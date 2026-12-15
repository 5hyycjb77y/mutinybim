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

type Pair = readonly [number,number];
const pad=(lo:number,hi:number):Pair=>{
  const delta=(a:number)=>2**-53*(1+2**-52)*Math.abs(a)+Number.MIN_VALUE;
  return [lo-delta(lo),hi+delta(hi)];
};
const n=(x:number):Pair=>[x,x];
const plus=([a,b]:Pair,[c,d]:Pair)=>pad(a+c,b+d);
const minus=([a,b]:Pair,[c,d]:Pair)=>pad(a-d,b-c);
const times=([a,b]:Pair,[c,d]:Pair)=>{
  const k=[a*c,a*d,b*c,b*d]; return pad(Math.min(...k),Math.max(...k));
};
const square=([a,b]:Pair)=>pad(a<=0&&b>=0?0:Math.min(a*a,b*b),Math.max(a*a,b*b));
const inverse=([a,b]:Pair)=>pad(1/b,1/a);
const same=(a:unknown,b:unknown)=>JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
export function checkFlexsplineRemainderWitness(value:unknown) {
  try {
    const w=value as {schema:string;kind:string;travel:{input:{meanRadiusMm:number;amplitudeMm:number;cos2:Pair;budgetMm:number}};obstacles:{boundMm:Pair|null};travelDigest:string;obstacleDigest:string;digest:string;storedDigest:string};
    if(w.schema!=="mutiny.spatial/2" || w.kind!=="flexspline-remainder") return {ok:false,reason:"schema"};
    const {meanRadiusMm:r,amplitudeMm:a,cos2:c,budgetMm:k}=w.travel.input;
    if(!Array.isArray(c)||c.length!==2||![r,a,...c,k].every(Number.isFinite)) return {ok:false,reason:"shape"};
    const u=times(n(a),inverse(n(r)));
    const valid=r>=1&&r<=1000&&a>=0&&u[1]<=.1&&c[0]>=-1&&c[0]<=c[1]&&c[1]<=1&&k>=0;
    let derived:Pair|null=null;
    if(valid) {
      if(!a || (c[0]===c[1]&&Math.abs(c[0])===1)) derived=[0,0];
      else {
        const [one,three,two]=[n(1),n(3),n(2)] as const;
        const d=square(u), z=times(u,c), q=times(two,z);
        const h=plus(minus(one,q),d), s=pad(Math.sqrt(h[0]),Math.sqrt(h[1]));
        const rhs=times(times(n(r),d),times(minus(one,square(c)),minus(plus(three,q),d)));
        const lhs=times(s,plus(times(plus(one,z),s),minus(one,d)));
        const v=times(rhs,inverse(lhs));
        derived=[Math.max(0,v[0]),v[1]];
      }
    }
    const stored=w.obstacles.boundMm;
    if((derived===null)!==(stored===null) || (derived&&(!Array.isArray(stored)||stored.length!==2||!stored.every(Number.isFinite)||stored[0]>derived[0]||stored[1]<derived[1]||stored[0]<0)))
      return {ok:false,reason:"enclosure"};
    const status=stored&&stored[1]<=k?"met":stored&&stored[0]>k?"short":"not proven";
    const claims={status,relation:"≤",limitMm:k,stop:valid?(status==="not proven"?"budget-straddled":null):"unsupported-domain",equilibrium:"not proven",toothContact:"not proven"};
    const travel={input:{meanRadiusMm:r,amplitudeMm:a,cos2:c,budgetMm:k},requested:c,verified:valid?c:null};
    const obstacles={...claims,boundMm:stored};
    if(!same(travel,w.travel)||!same(obstacles,w.obstacles)) return {ok:false,reason:"physics"};
    const head={schema:w.schema,kind:w.kind,travelDigest:sha(travel),obstacleDigest:sha(claims)};
    const body={...head,travel,obstacles};
    if(!same(w,{...body,digest:sha(head),storedDigest:sha(body)})) return {ok:false,reason:"digest"};
    return {ok:true,status};
  } catch {return {ok:false,reason:"shape"};}
}
