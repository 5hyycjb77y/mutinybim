// SPDX-License-Identifier: Apache-2.0
/** Joined, retained roller receipt reader. SHA-256 from captured-track-loaded-witness. */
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
type Chart = {rxMm:number;ryMm:number;entryMm:number;exitMm:number;insideMm:number;outsideMm:number;
  rollerRadiusMm:number;registrationMm:number;throatMm:number};
const point = (x:number):Pair => [x,x];
function enclose(l:number,h:number):Pair {
  const eps = 2**-53 * (1+2**-52);
  return [l-(eps*Math.abs(l)+Number.MIN_VALUE),h+(eps*Math.abs(h)+Number.MIN_VALUE)];
}
const minus = ([l,h]:Pair,[a,b]:Pair) => enclose(l-b,h-a);
const same = (a:unknown,b:unknown) => JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
/** Rebuild the two welded positions and oriented frames, curvature reach
 * and the six finite-section inequalities directly from the dimensions.
 * A re-hashed substituted chart is still compared to the caller's chart. */
export function checkRollerChart(receipt:unknown, expected?:Chart):boolean {
  try {
    const {chart:c}=receipt as {chart:Chart};
    if(expected && !same(expected,c))return false;
    const {rxMm:a,ryMm:b,entryMm:l,exitMm:u,insideMm:i,outsideMm:o,rollerRadiusMm:r,registrationMm:e,throatMm:t}=c;
    const ok=Object.keys(c).length===9 && [a,b,l,u,i,o,r,t].every(v=>Number.isFinite(v)&&v>=.0001&&v<=1e6)
      && Number.isFinite(e) && e>=0 && e<=1e6 && t*.5<i && t*.5<o;
    const margins:Pair[]=[];
    if(ok){
      const small=Math.min(a,b), big=Math.max(a,b);
      const [s0,s1]=enclose(small*small,small*small), [b0,b1]=enclose(1/big,1/big);
      // Match the widened error interval of the straight bearing section,
      // including rounding outward even at the declared zero load.
      const offset=enclose(e-Number.MIN_VALUE,e+Number.MIN_VALUE);
      const absOffset:Pair=[Math.max(0,offset[0]),offset[1]];
      const gap=(width:number)=>minus(minus(point(width),point(r)),point(e));
      margins.push(minus(enclose(s0*b0,s1*b1),point(i)),gap(i),gap(o),
        minus(minus(point(t*.5),point(r/3)),offset),minus(minus(point(r),point(t*.5)),absOffset),gap(r+r));
    }
    const regular=ok && margins[0]![0]>0;
    const rows=["regular-offset","inside","outside","axle","lip-overlap","end-caps"].map((id,k)=>{
      const marginMm=k && !regular ? null : margins[k]??null;
      const status=marginMm && marginMm[0]>0 ? "met" : k && marginMm && marginMm[1]<=0 ? "short" : "not proven";
      return {id,marginMm,status,relation:">",limit:0};
    });
    const fail=rows.find(v=>v.status==="short")?.id, unknown=rows.find(v=>v.status==="not proven")?.id;
    const status=fail?"short":unknown?"not proven":"met";
    const stop=!ok?"unsupported-section":!regular?"offset-reach":fail??(unknown?"boundary:"+unknown:null);
    const answer={schema:"mutiny.spatial/3",kind:"quarter-ellipse-roller",chart:c,status,stop,rows,
      failure:fail?{row:fail,q:fail==="end-caps"?-1:0,errorMm:e}:null,
      requestedRange:[-1,2],verifiedRange:status==="met"?[-1,2]:null};
    const joins=ok?[{q:0,point:[0,0],tangent:[0,1],normal:[1,0]},
      {q:1,point:[a,b],tangent:[1,0],normal:[0,-1]}]:[];
    const midX=enclose((a+a)/5,(a+a)/5),midY=enclose(4*b/5,4*b/5);
    function disk(lo:number,hi:number) {
      const [left,right]=enclose(lo-r,hi+r);
      return enclose(left-e,right+e);
    }
    const spans=ok?[{q:[-1,.5],xMm:disk(0,midX[1]),yMm:disk(-l,midY[1])},
      {q:[.5,2],xMm:disk(midX[0],enclose(a+u,a+u)[1]),yMm:disk(midY[0],b)}]:[];
    const body={...answer,digest:sha(answer),joins,spans,axleRadiusMm:ok?r/3:null,capReserveMm:ok?2*r:null};
    return same(receipt,{...body,storedDigest:sha(body)});
  } catch {return false;}
}
