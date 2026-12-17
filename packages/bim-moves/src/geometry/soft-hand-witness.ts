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
export const softHandSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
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

const interval = (v: unknown): v is Band => Array.isArray(v) && v.length===2 && v.every(Number.isFinite);
const obj = (v: unknown): v is Record<string,unknown> => !!v && typeof v==="object" && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v==="number" && Number.isFinite(v);
const chooseMin = (a: Q,b:Q) => order(a,b)<=0n?a:b;
const positive = (a:Q)=>a.n<0n?q(0n):a;
const pair = (a:Q,b:Q):Box=>[a,b];

function read(x:unknown) {
  if (!obj(x) || x.schema!=="mutiny.spatial/2" || x.kind!=="soft-hand" || !obj(x.travel) || !obj(x.obstacles)) return false;
  const t=x.travel,o=x.obstacles,i=t.input;
  if (!obj(i) || !obj(i.object)) return false;
  const {range,pressureMPa,areaMm2,tendonN,tendonGain,stiffnessNPerMm,fingerLengthMm,keepoutMm,requiredForceN,requiredClearanceMm}=i;
  const {centreMm,halfDepthMm,kind}=i.object;
  if(!interval(range)||!interval(pressureMPa)||!interval(areaMm2)||!interval(tendonN)||!interval(tendonGain)
    ||!interval(stiffnessNPerMm)||!interval(centreMm)||!interval(halfDepthMm)||!finite(fingerLengthMm)||!finite(keepoutMm)
    ||!finite(requiredForceN)||!finite(requiredClearanceMm)||!Array.isArray(o.rows)||o.rows.length!==3) return false;
  const invalid=kind!=="box"&&kind!=="cylinder"?"unsupported-object":
    [range,pressureMPa,areaMm2,tendonN,tendonGain,stiffnessNPerMm,centreMm,halfDepthMm].some(([a,b])=>a<0||a>b||b>1e6)
    ||range[1]>1||range[0]>=range[1]||halfDepthMm[0]<=0||centreMm[0]<=halfDepthMm[1]||stiffnessNPerMm[0]<.01
    ||fingerLengthMm<=0||fingerLengthMm>1e6||[keepoutMm,requiredForceN,requiredClearanceMm].some(n=>n<0||n>1e6)?"unsupported-input":null;
  const stopped=invalid??(o.stop==="linear-domain"?"linear-domain":null);
  if (invalid && o.stop!==invalid) return false;
  const ends=[range[0],range[0],range[1]];
  const ids=["contact","normal-force","tip-clearance"];
  const normalized=[];
  const grades=[];
  if(!stopped){
    const f=(side:0|1, u:number)=>times(numberQ(u),plus(times(numberQ(pressureMPa[side]),numberQ(areaMm2[side])),times(numberQ(tendonN[side]),numberQ(tendonGain[side]))));
    const gain=(j:0|1)=>numberQ(stiffnessNPerMm[j]);
    const gap:Box=pair(minus(numberQ(centreMm[0]),numberQ(halfDepthMm[1])),minus(numberQ(centreMm[1]),numberQ(halfDepthMm[0])));
    if(order(over(f(1,range[1]),gain(0)),over(numberQ(fingerLengthMm),q(10n)))>0n) return false;
    for(let j=0;j<3;j++){
      const r=o.rows[j], u=ends[j]!;
      if(!obj(r)||!interval(r.margin)||r.margin[0]>r.margin[1]) return false;
      const lo=f(0,u),hi=f(1,u);
      const loadLo=minus(lo,times(gain(1),gap[1])),loadHi=minus(hi,times(gain(0),gap[0]));
      const clearance=minus(numberQ(keepoutMm),numberQ(requiredClearanceMm));
      const exact=j===0?pair(loadLo,loadHi):j===1?
        pair(minus(positive(loadLo),numberQ(requiredForceN)),minus(positive(loadHi),numberQ(requiredForceN))):
        pair(minus(clearance,chooseMin(over(hi,gain(0)),gap[1])),minus(clearance,chooseMin(over(lo,gain(1)),gap[0])));
      if(order(numberQ(r.margin[0]),exact[0])>0n||order(numberQ(r.margin[1]),exact[1])<0n) return false;
      const status=r.margin[0]>=0?"met":r.margin[1]<0?"short":"not proven";
      const row={key:ids[j],relation:"≥",limit:0,units:j===2?"mm":"N",status,at:status==="short"?u:null};
      if(!same(r,{...row,margin:r.margin}))return false;
      normalized.push(row);grades.push(status);
    }
  }else{
    for(let j=0;j<3;j++){
      const row={key:ids[j],relation:"≥",limit:0,units:j===2?"mm":"N",status:"not proven",at:null};
      if(!same(o.rows[j],{...row,margin:null}))return false;
      normalized.push(row);grades.push(row.status);
    }
  }
  const verdict=grades.includes("short")?"short":grades.every(s=>s==="met")?"met":"not proven";
  const stop=stopped??(verdict==="short"?"witnessed-limit":verdict==="not proven"?"unresolved":null);
  if(!same(t,{input:i,requested:range,verifiedRange:verdict==="met"?range:null}) || !same(o,{verdict,stop,rows:o.rows})) return false;
  const travelDigest=softHandSha(t),obstacleDigest=softHandSha({verdict,stop,rows:normalized});
  const header={schema:"mutiny.spatial/2",kind:"soft-hand",travelDigest,obstacleDigest};
  const body={...header,travel:t,obstacles:o};
  return same(x,{...body,digest:softHandSha(header),storedDigest:softHandSha(body)});
}
export function checkSoftHandWitness(value:unknown): {ok:true}|{ok:false;reason:string} {
  try { if(read(value)) return {ok:true}; } catch { /* malformed */ }
  return {ok:false,reason:"soft-hand-proof-mismatch"};
}
