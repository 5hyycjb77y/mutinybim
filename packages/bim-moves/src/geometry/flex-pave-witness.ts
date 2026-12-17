// SPDX-License-Identifier: Apache-2.0
/** Zero-import verifier: walks partition geometry and checks each claimed leaf. */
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
const inverse=(a:I)=>enc(1/a[1],1/a[0]);
const assumed=["Guides remain engaged; no unmodeled knots, skew, stretch or slack.",
  "Blind gathers folds sequentially; the unfinished fold takes its full allowance before completion.",
  "Shade has declared maximum excursion about the rail plane; no inferred contact or force.",
  "Obstacles are projected over the complete assembly width. Outer overlap does not prove contact."];
function replay(w:unknown){
  const bad={ok:false} as const;
  if(!obj(w)||w.schema!=="mutiny.spatial/2"||w.kind!=="flex-pave"||!eq(w.assumptions,assumed)||!obj(w.travel)||!obj(w.obstacles)||!obj(w.travel.input))return bad;
  const {kind,driver,obstacles,folds,layer,foldReach,deployed,halfDepth,allowance,heightLimit,maxDepth}=w.travel.input;
  if(!(kind==="blind"||kind==="shade")||!b(driver)||!Array.isArray(obstacles)||!obstacles.every(b)||
    !n(folds)||!n(layer)||!n(foldReach)||!n(deployed)||!n(halfDepth)||!n(allowance)||!n(heightLimit)||!n(maxDepth))return bad;
  const legal=Number.isInteger(folds)&&folds>=1&&folds<=128
    && [layer,foldReach,deployed,halfDepth,allowance,heightLimit].every(v=>v>=0)
    && Number.isInteger(maxDepth)&&maxDepth>=0&&maxDepth<=10&&obstacles.length<=128
    && (kind==="shade"?folds===1&&!layer&&!foldReach&&!deployed:
          driver[0][0]>=0&&driver[0][1]<=folds&&driver[1][0]>=0&&driver[1][1]<=1);
  function bounds(box:B) {
    const [u,v]=box;
    const depth=plus(p(halfDepth as number),p(allowance as number))[1];
    const across:I=[-depth,depth];
    if(kind==="shade")return {height:minus(v,u),region:[across,[Math.min(u[0],v[0]),Math.max(u[1],v[1])]] as B};
    const end=folds as number,h=layer as number;
    const reaches:I[]=[];
    // Enumerate available piecewise-constant branch values including the isolated final fold.
    for(let k=0;k<end;k++)if(u[0]<k+1&&u[1]>=k)reaches.push(plus(times(p(k),p(h)),p(Math.max(foldReach as number,h))));
    if(u[1]===end)reaches.push(times(p(end),p(h)));
    const height:I=[Math.min(...reaches.map(r=>r[0])),Math.max(...reaches.map(r=>r[1]))];
    const theta=v[1], halfRise=times(p(halfDepth as number),times(p(2*theta),inverse(plus(p(1),enc(theta*theta,theta*theta)))))[1];
    const z=minus(p(deployed as number),times(u,times(p(deployed as number),inverse(p(end)))))[1];
    return {height,region:[across,plus([-halfRise,plus(p(Math.max(height[1],z)),p(halfRise))[1]],[-(allowance as number),allowance as number])] as B};
  }
  const clear=(region:B)=>obstacles.every(o=>region[0][1]<o[0][0]||region[0][0]>o[0][1]||region[1][1]<o[1][0]||region[1][0]>o[1][1]);
  function point(a:number,q:number) {
    const h=bounds([[a,a],[q,q]]).height;
    return h[0]>(heightLimit as number)?"height":kind==="shade"&&h[1]<0?"rail-order":null;
  }
  let matched=false,short=false,unknown=false,overlap=false;
  const claim=w.obstacles.failure;
  function walk(box:B,depth:number,node:unknown):boolean {
    if(Array.isArray(node)){
      if(node.length!==3||depth>=(maxDepth as number)||!(node[0]===0||node[0]===1))return false;
      const axis:0|1=node[0], range=box[axis], m=range[0]+(range[1]-range[0])/2;
      if(m<=range[0]||m>=range[1])return false;
      const lower=[...box] as [I,I],upper=[...box] as [I,I];
      lower[axis]=[range[0],m];upper[axis]=[m,range[1]];
      return walk(lower,depth+1,node[1])&&walk(upper,depth+1,node[2]);
    }
    if(node==="short"){
      short=true;
      let has=false;
      for(const a of box[0])for(const q of box[1]){
        const row=point(a,q);
        if(row){has=true;matched ||= eq(claim,{driver:[a,q],row});}
      }
      return has;
    }
    const x=bounds(box), separated=clear(x.region);
    if(node==="unknown"){unknown=true;overlap ||= !separated;return true;}
    return node==="met"&&separated&&x.height[1]<=(heightLimit as number)&&(kind==="blind"||x.height[0]>=0);
  }
  if(legal?!walk(driver,0,w.tree):w.tree!=="unknown")return bad;
  if(short ? !matched : claim!==null)return bad;
  const met=legal&&!short&&!unknown;
  const verdict=met?"met":short?"short":"not_proven";
  const row=obj(claim)?claim.row:null;
  const stop=met?"certified":!legal?"invalid-input":short?(row==="height"?"height-violation":"rail-order"):overlap?"outer-overlap":"interval-limit";
  const rows=["clearance","height",...(kind==="shade"?["rail-order"]:[])].map(id=>({id,relation:id==="height"?"≤":id==="rail-order"?"≥":">",limit:id==="height"?heightLimit:0,status:met?"met":row===id?"short":"not_proven"}));
  if(!eq(w.travel.verified,met?driver:null)||!eq(w.obstacles,{verdict,stop,rows,failure:claim}))return bad;
  const {digest,storedDigest,tree,travel,obstacles:obs,...head}=w;
  if(head.travelDigest!==sha(travel)||head.obstacleDigest!==sha(obs)||digest!==sha(head)||storedDigest!==sha({...head,travel,obstacles:obs,tree}))return bad;
  return {ok:true,verdict} as const;
}
export function checkFlexPaveWitness(w:unknown){try{return replay(w);}catch{return {ok:false} as const;}}
