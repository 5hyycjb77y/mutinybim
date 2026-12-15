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
const scalarFields=["camBaseMm","camRiseMm","preloadN","springNPerMm","strokeLimitMm","railHeightMm","shoeRadiusMm","slotInnerMm","slotOuterMm","slotHalfWidthMm","hingeResistanceNmm"] as const;
const keys=["cam","stroke","inner","outer","flank","return"] as const;
type Key=typeof keys[number];
function read(w:unknown) {
  const bad=(why:string)=>({ok:false,why} as const);
  if(!obj(w)||w.schema!=="mutiny.spatial/2"||w.kind!=="held-closer"||!obj(w.travel)||!obj(w.obstacles))return bad("shape");
  const {travel,obstacles}=w, x=travel.input;
  if(!obj(x)||!band(x.range)||!band(x.openingLoadN)||Object.keys(x).length!==13||!scalarFields.every(k=>num(x[k])))return bad("fixture");
  const f=Object.fromEntries(scalarFields.map(k=>[k,x[k]])) as Record<typeof scalarFields[number],number>;
  const {range,openingLoadN:load}=x;
  const supported=range[0]>=0&&range[0]<range[1]&&range[1]<=.5&&load[0]>=0&&load[0]<=load[1]&&load[1]<=1e6
    &&Object.values(f).every(n=>n>=0&&n<=1e6)&&f.camBaseMm>0&&f.railHeightMm>0&&f.shoeRadiusMm>0&&f.slotOuterMm>f.slotInnerMm;
  const exact=(k:Key,t:number,L:number):R=>{
    const u=q(t),a=times(u,u),c=divide(minus(one,a),plus(one,a));
    const r=divide(q(f.railHeightMm),c),s=times(q(f.camRiseMm),u);
    const axial=minus(plus(q(f.preloadN),times(q(f.springNPerMm),s)),q(L));
    if(k==="cam")return axial;
    if(k==="return")return minus(times(axial,times(times(q(.5),q(f.camRiseMm)),plus(one,a))),q(f.hingeResistanceNmm));
    if(k==="stroke")return minus(q(f.strokeLimitMm),s);
    if(k==="inner")return minus(r,plus(q(f.slotInnerMm),q(f.shoeRadiusMm)));
    if(k==="outer")return minus(q(f.slotOuterMm),plus(r,q(f.shoeRadiusMm)));
    return minus(q(f.slotHalfWidthMm),q(f.shoeRadiusMm));
  };
  if(!Array.isArray(obstacles.rows)||obstacles.rows.length!==keys.length||
     (supported?(!obj(travel.stored)||Object.keys(travel.stored).length!==keys.length):travel.stored!==null))return bad("proof");
  if(!supported&&travel.poses!==null)return bad("unsupported poses");
  if(supported){
    if(!Array.isArray(travel.poses)||travel.poses.length!==2)return bad("poses");
    for(const [i,p] of travel.poses.entries()){
      const t=range[i]!; const u=q(t),uu=times(u,u);
      const den=minus(one,uu),h=q(f.railHeightMm);
      const values={camStrokeMm:times(q(f.camRiseMm),u),
        shoeXMm:divide(times(times(q(2),h),u),den),
        shoeRadialMm:divide(times(h,plus(one,uu)),den)};
      if(!obj(p)||p.t!==t||Object.keys(p).length!==4)return bad("shared pose");
      for(const [k,v] of Object.entries(values)){
        const bound=p[k];
        if(!band(bound)||!le(q(bound[0]),v)||!le(v,q(bound[1])))return bad("false shared pose");
      }
    }
  }
  const rows=[];
  for(const [i,key] of keys.entries()){
    const x=obstacles.rows[i], descending=key==="outer"||key==="stroke";
    const t=range[descending?1:0];
    const canTransmit=key!=="return"||Boolean(obj(obstacles.rows[0])&&obstacles.rows[0].status==="met");
    const low=supported&&canTransmit?exact(key,t,load[1]):null, high=supported&&canTransmit?exact(key,range[descending?0:1],load[0]):null;
    const b=obj(travel.stored)?travel.stored[key]:null;
    if(low&&high&&(!band(b)||!le(q(b[0]),low)||!le(high,q(b[1]))))return bad("bounds");
    if(!obj(x))return bad("row");
    const status=x.status;
    if(!canTransmit&&status!=="not proven")return bad("cam must remain seated for return");
    if(status!=="met"&&status!=="short"&&status!=="not proven")return bad("status");
    if(status==="met"&&(!low||!band(b)||b[0]<0||low[0]<0n))return bad("false met");
    if(status==="short"&&(!low||low[0]>=0n))return bad("false short");
    const canonical={key,relation:"≥",limit:0,units:key==="cam"?"N":key==="return"?"N·mm":"mm",status,failure:status==="short"?{t,loadN:load[1]}:null};
    if(!same(x,canonical))return bad("witness");
    rows.push(canonical);
  }
  const verdict=rows.some(x=>x.status==="short")?"short":rows.every(x=>x.status==="met")?"met":"not proven";
  const stop=!supported?"unsupported-domain":verdict==="short"?"witnessed-limit":verdict==="met"?null:"margin-unresolved";
  const verifiedRange=verdict==="met"?range:null;
  if(!same(obstacles,{verdict,stop,rows})||!same(travel.verifiedRange,verifiedRange))return bad("verdict");
  const header={schema:"mutiny.spatial/2",kind:"held-closer",travelDigest:sha({input:x,verifiedRange}),obstacleDigest:sha(obstacles)};
  if(!same(w,{...header,travel,obstacles,digest:sha(header),storedDigest:sha({...header,travel,obstacles})}))return bad("seal");
  return {ok:true,verdict,checkedRange:verifiedRange} as const;
}
export function checkHeldCloserWitness(value:unknown) {
  try{return read(value);}catch{return {ok:false,why:"invalid receipt"} as const;}
}
