// SPDX-License-Identifier: Apache-2.0
// Zero-import reader. Verify exact dyadic corner extrema, not solver floats.
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(e.map(([k, x]) => [k, sortKeys(x)]));
  }
  return v;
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
/** "sha256:" + hex of the canonical JSON (keys sorted, as bim-kernel's canonicalJson). */
export const transverseHandSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

type Q = Readonly<{ n: bigint; d: bigint }>;
type Box = readonly [Q, Q];
type Band = readonly [number, number];
const abs = (n: bigint) => n < 0n ? -n : n;
function q(n: bigint, d = 1n): Q {
  if (d === 0n) throw new RangeError("zero denominator");
  if (n === 0n) return { n: 0n, d: 1n };
  if (d < 0n) { n = -n; d = -d; }
  let a = abs(n), b = d;
  while (b !== 0n) { const t = a % b; a = b; b = t; }
  return { n: n / a, d: d / a };
}
function numberQ(x: number): Q {
  const buffer = new DataView(new ArrayBuffer(8));
  buffer.setFloat64(0, x);
  const bits = buffer.getBigUint64(0), rawE = Number((bits >> 52n) & 2047n);
  const sig = (bits & ((1n << 52n) - 1n)) | (rawE === 0 ? 0n : 1n << 52n);
  const e = (rawE || 1) - 1075, n = bits >> 63n ? -sig : sig;
  return e >= 0 ? q(n << BigInt(e)) : q(n, 1n << BigInt(-e));
}
const plus = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
const minus = (a: Q, b: Q) => plus(a, { n: -b.n, d: b.d });
const times = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const over = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const order = (a: Q, b: Q) => a.n * b.d - b.n * a.d;

const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const band=(v:unknown):v is Band=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const ordered=([a,b]:Band)=>a<=b&&Math.abs(a)<=1e6&&Math.abs(b)<=1e6;
const absQ=(x:Q)=>x.n<0n?q(-x.n,x.d):x;
const lo=(a:Q,b:Q)=>order(a,b)<0n?a:b;
const hi=(a:Q,b:Q)=>order(a,b)>0n?a:b;
const enclose=(b:Band,[a,c]:Box)=>order(numberQ(b[0]),a)<=0n&&order(numberQ(b[1]),c)>=0n;
const ids=["left-normal","right-normal","left-travel","right-travel","shift"];
function finger(x:unknown){
  if(!obj(x))return null;
  const {gapMm,stiffnessNPerMm,pressureThrustN,tendonThrustN,travelLimitMm}=x;
  return band(gapMm)&&band(stiffnessNPerMm)&&band(pressureThrustN)&&band(tendonThrustN)&&finite(travelLimitMm)
    ? {gapMm,stiffnessNPerMm,pressureThrustN,tendonThrustN,travelLimitMm}:null;
}
function read(w:unknown){
  if(!obj(w)||w.schema!=="mutiny.spatial/2"||w.kind!=="opposing-hand"||!obj(w.travel)||!obj(w.obstacles))return false;
  const t=w.travel,o=w.obstacles,f=t.fixture;
  if(!obj(f)||!band(t.requested)||!Array.isArray(o.rows)||o.rows.length!==5)return false;
  const l=finger(f.left),r=finger(f.right),p=f.axialLoadN,min=f.minimumNormalN,max=f.maximumShiftMm,u=t.requested;
  if(!l||!r||!band(p)||!finite(min)||!finite(max))return false;
  const normal=(s:typeof l)=>[s.gapMm,s.stiffnessNPerMm,s.pressureThrustN,s.tendonThrustN].every(b=>ordered(b)&&b[0]>=0)
    &&s.gapMm[0]>0&&s.stiffnessNPerMm[0]>=.01&&s.travelLimitMm>0&&s.travelLimitMm<=1e6;
  const invalid=f.object!=="fixed-orientation-axial"?"unsupported-object":
    !normal(l)||!normal(r)||!ordered(p)||!ordered(u)||u[0]<0||u[1]>1||min<0||min>1e6||max<0||max>1e6?"unsupported-input":null;
  const sealedRows=[];
  const exact:Box[]=[];
  if(!invalid){
    // Six response coordinates are affine in each input separately, except
    // positive kL+kR in the denominator. For either stiffness, each is
    // linear-fractional, hence extrema still occur at Cartesian corners.
    const ends=(s:typeof l):Box=>[plus(numberQ(s.pressureThrustN[0]),numberQ(s.tendonThrustN[0])),
      plus(numberQ(s.pressureThrustN[1]),numberQ(s.tendonThrustN[1]))];
    const axes=[u.map(numberQ),l.gapMm.map(numberQ),r.gapMm.map(numberQ),l.stiffnessNPerMm.map(numberQ),r.stiffnessNPerMm.map(numberQ),ends(l),ends(r),p.map(numberQ)];
    for(let mask=0;mask<256;mask++){
      const v=axes.map((axis,i)=>axis[(mask>>i)&1]!);
      const cmd=v[0]!,gl=v[1]!,gr=v[2]!,k=v[3]!,h=v[4]!,fl=v[5]!,fr=v[6]!,load=v[7]!;
      const al=minus(times(cmd,fl),times(k,gl)),ar=minus(times(cmd,fr),times(h,gr));
      const x=over(plus(minus(al,ar),load),plus(k,h));
      const left=plus(gl,x),right=minus(gr,x);
      const nl=minus(times(cmd,fl),times(k,left)),nr=minus(times(cmd,fr),times(h,right));
      if(order(plus(minus(nl,nr),load),q(0n))!==0n)return false;
      [nl,nr,left,right,x].forEach((val,j)=>{
        const b=exact[j];exact[j]=b?[lo(b[0],val),hi(b[1],val)]:[val,val];
      });
    }
  }
  const stopped=invalid??(o.stop==="infeasible-two-contact"||o.stop==="ambiguous-two-contact"?o.stop:null);
  if(stopped!==null&&o.stop!==stopped)return false;
  const row=(j:number,status:string)=>({key:ids[j],status,relation:"≥",limit:0,units:j<2?"N":"mm"});
  const statusList=[];
  if(!stopped){
    if(exact.slice(0,4).some(([a])=>a.n<0n)||!band(o.translationMm)||!enclose(o.translationMm,exact[4]!))return false;
  } else if(o.translationMm!==null)return false;
  for(let j=0;j<5;j++){
    const v=o.rows[j];
    if(!obj(v))return false;
    let status="not proven";
    if(!stopped){
      if(!band(v.margin)||!orderedMargin(v.margin))return false;
      const e=exact[j]!;
      const limit=numberQ(j===4?max:j===2?l.travelLimitMm:j===3?r.travelLimitMm:min);
      let expected:Box;
      if(j<2)expected=[minus(e[0],limit),minus(e[1],limit)];
      else if(j<4)expected=[minus(limit,e[1]),minus(limit,e[0])];
      else {
        const amin=e[0].n<=0n&&e[1].n>=0n?q(0n):lo(absQ(e[0]),absQ(e[1]));
        expected=[minus(limit,hi(absQ(e[0]),absQ(e[1]))),minus(limit,amin)];
      }
      if(!enclose(v.margin,expected))return false;
      status=v.margin[0]>=0?"met":v.margin[1]<0?"short":"not proven";
    } else if(stopped==="infeasible-two-contact"&&j<2&&v.margin!==null){
      if(!band(v.margin)||!orderedMargin(v.margin)||v.margin[1]>=0||!enclose(v.margin,exact[j]!))return false;
      status="short";
    } else if(v.margin!==null)return false;
    const declared=row(j,status);
    if(!same(v,{...declared,margin:v.margin}))return false;
    sealedRows.push(declared);statusList.push(status);
  }
  if(stopped==="infeasible-two-contact"&&!statusList.includes("short"))return false;
  const verdict=statusList.includes("short")?"short":statusList.every(s=>s==="met")?"met":"not proven";
  const stop=stopped??(verdict==="met"?null:verdict==="short"?"witnessed-limit":"unresolved");
  if(!same(o,{verdict,stop,rows:o.rows,translationMm:o.translationMm})||
     !same(t,{fixture:f,requested:u,verifiedRange:verdict==="met"?u:null}))return false;
  const travelDigest=transverseHandSha(t),obstacleDigest=transverseHandSha({verdict,stop,rows:sealedRows});
  const header={schema:"mutiny.spatial/2",kind:"opposing-hand",travelDigest,obstacleDigest};
  const body={...header,travel:t,obstacles:o};
  return same(w,{...body,digest:transverseHandSha(header),storedDigest:transverseHandSha(body)});
}
const orderedMargin=([a,b]:Band)=>a<=b;
function checkAxialWitness(value:unknown):{ok:true}|{ok:false;reason:string}{
  try{if(read(value))return {ok:true};}catch{/* Invalid input fails closed. */}
  return {ok:false,reason:"opposing-hand-proof-mismatch"};
}

const rowsIds=["left-pad-1","left-pad-2","right-pad-1","right-pad-2","transverse-clearance"];
const bq=(v:Band):Box=>[numberQ(v[0]),numberQ(v[1])];
const absBox=([a,b]:Box):Box=>[a.n<=0n&&b.n>=0n?q(0n):lo(absQ(a),absQ(b)),hi(absQ(a),absQ(b))];
const plusBox=(a:Box,b:Box):Box=>[plus(a[0],b[0]),plus(a[1],b[1])];
const minusBox=(a:Box,b:Box):Box=>[minus(a[0],b[1]),minus(a[1],b[0])];
const point=(n:number):Box=>[numberQ(n),numberQ(n)];
function product(a:Box,b:Box):Box{
  const c=a.flatMap(x=>b.map(y=>times(x,y)));
  return [c.reduce(lo),c.reduce(hi)];
}
const valid=(b:Band,a:number,c:number)=>b[0]>=a&&b[0]<=b[1]&&b[1]<=c;
function transverse(value:unknown){
  if(!obj(value)||value.schema!=="mutiny.spatial/2"||value.kind!=="transverse-hand"||!obj(value.travel)||!obj(value.obstacles))return false;
  const t=value.travel,o=value.obstacles,f=t.fixture,ax=t.axial;
  if(!obj(f)||!obj(ax)||!obj(ax.travel)||!obj(ax.obstacles)||!obj(f.axial)||!band(t.requested)||!Array.isArray(o.rows)||o.rows.length!==5||
    !same(ax.travel.fixture,f.axial)||!same(ax.travel.requested,t.requested)||!checkAxialWitness(ax).ok)return false;
  const {transverseLoadN:v,travelLimitMm:limit,leftFirstNormalFraction:l,rightFirstNormalFraction:r}=f;
  if(!band(v)||!finite(limit)||!band(l)||!band(r)||!Array.isArray(f.pads)||f.pads.length!==4)return false;
  const ks:Band[]=[];const ms:Band[]=[];
  for(const pad of f.pads as unknown[]){
    if(!obj(pad)||!band(pad.stiffnessNPerMm)||!band(pad.mu))return false;
    ks.push(pad.stiffnessNPerMm);ms.push(pad.mu);
  }
  const refusal=!valid(v,-1e6,1e6)||!valid(l,0,1)||!valid(r,0,1)||limit<0||limit>1e6||
    ks.some(k=>!valid(k,.01,1e6))||ms.some(m=>!valid(m,0,4))?"unsupported-transverse-input":
    ax.obstacles.verdict!=="met"?"axial-hold-not-proven":null;
  const exact:Box[]=[];
  let y:Box|undefined;
  if(!refusal){
    const ar=ax.obstacles.rows;
    if(!Array.isArray(ar)||!obj(ar[0])||!obj(ar[1])||!band(ar[0].margin)||!band(ar[1].margin)||!finite(f.axial.minimumNormalN))return false;
    const ns=[plusBox(bq(ar[0].margin),point(f.axial.minimumNormalN)),plusBox(bq(ar[1].margin),point(f.axial.minimumNormalN))];
    const fractions=[bq(l),minusBox(point(1),bq(l)),bq(r),minusBox(point(1),bq(r))];
    const all=ks.map(bq);
    const total=all.reduce(plusBox);
    // The potential stick equilibrium is y=V/Σk. At any specimen the sum of
    // the four shear forces Σ(k_i*y) is exactly V, including negative loads.
    y=product(bq(v),[over(q(1n),total[1]),over(q(1n),total[0])]);
    for(let j=0;j<4;j++){
      const k=all[j]!,remaining=all.filter((_,i)=>i!==j).reduce(plusBox);
      const share:Box=[over(k[0],plus(k[0],remaining[1])),over(k[1],plus(k[1],remaining[0]))];
      exact.push(minusBox(product(product(bq(ms[j]!),fractions[j]!),ns[j<2?0:1]!),product(absBox(bq(v)),share)));
    }
    exact.push(minusBox(point(limit),absBox(y)));
  }
  const declared=[];
  for(let j=0;j<5;j++){
    const row=o.rows[j];
    if(!obj(row))return false;
    let status="not proven";
    if(refusal){if(row.margin!==null)return false;}
    else{
      if(!band(row.margin)||row.margin[0]>row.margin[1]||!enclose(row.margin,exact[j]!))return false;
      status=(j<4?row.margin[0]>0:row.margin[0]>=0)?"met":(j<4?row.margin[1]<=0:row.margin[1]<0)?"short":"not proven";
    }
    const fields={key:rowsIds[j],relation:j<4?"strictly >":"≥",limit:0,units:j<4?"N":"mm",status};
    if(!same(row,{...fields,margin:row.margin}))return false;
    declared.push(fields);
  }
  const verdict=declared.some(x=>x.status==="short")?"short":declared.every(x=>x.status==="met")?"met":"not proven";
  const stop=refusal??(verdict==="met"?null:verdict==="short"?"stick-limit-failed":"stick-margin-unresolved");
  if(verdict==="met"){
    if(!y||!band(o.displacementMm)||!enclose(o.displacementMm,y))return false;
  }else if(o.displacementMm!==null)return false;
  const verifiedRange=verdict==="met"?t.requested:null;
  if(!same(t,{fixture:f,requested:t.requested,verifiedRange,axial:ax})||!same(o,{verdict,stop,rows:o.rows,displacementMm:o.displacementMm}))return false;
  const travelDigest=transverseHandSha({fixture:f,requested:t.requested,verifiedRange,axialDigest:ax.digest});
  const obstacleDigest=transverseHandSha({verdict,stop,rows:declared});
  const header={schema:"mutiny.spatial/2",kind:"transverse-hand",travelDigest,obstacleDigest}, body={...header,travel:t,obstacles:o};
  return same(value,{...body,digest:transverseHandSha(header),storedDigest:transverseHandSha(body)});
}
export function checkTransverseHandWitness(value:unknown):{ok:true}|{ok:false;reason:string}{
  try{if(transverse(value))return {ok:true};}catch{/* Fail closed on malformed witnesses. */}
  return {ok:false,reason:"transverse-hand-proof-mismatch"};
}
