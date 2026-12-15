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

/** Import-free M062 reader. No chord search: prove straddles directly. For
 * independent rail and G5 certificates, use the composed checkSectionalDoor.
 * Numbers are synthetic. Mechanics: gravity from two chord midpoint weights,
 * tension from constant-radius 50 mm wrapped cable, no slip or guide friction.
 */
type I = readonly [number, number];
type XY = readonly [I, I];
type Input = {
  rangeMm: I; rollerRadiusMm: number; minHingeCos: number; panelWeightN: I; torqueAtStartNm: I;
  stiffnessNmPerRad: I; tensionWindowN: I; maxResidualN: number; maxDepth: number;
};
type Cell = { q: I; left: XY; right: XY };
type Hit = { q: number; pins: XY; row: string; margin: I };
type Receipt = {
  schema: string; kind: string; input: Input; guide: { chart: unknown; status: string };
  cells: Cell[]; unresolved: Cell | null; failure: Hit | null; digest: string; storedDigest: string;
  drum: unknown; verdict: string; stop: string | null; verifiedRange: I | null; rows: unknown;
};
const eq = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function requireThat(pass: unknown) { if (!pass) throw new Error("Not a sectional-door certificate"); }
const finite = Number.isFinite;
const band = (a: I) => Array.isArray(a) && a.length === 2 && finite(a[0]) && finite(a[1]) && a[0] <= a[1];
const p = (s: number): I => [s, s];
const step = (n: number) => Math.abs(n)*Number.EPSILON + Number.MIN_VALUE;
const enc = (l: number, h: number): I => [l-step(l), h+step(h)];
const add = (x: I, y: I) => enc(x[0]+y[0], x[1]+y[1]);
const minus = (x: I, y: I) => enc(x[0]-y[1], x[1]-y[0]);
function times(x: I, y: I) {
  const all = x.flatMap(v => y.map(u => u*v));
  return enc(Math.min(...all), Math.max(...all));
}
function ratio(a: I, b: I) {
  requireThat(b[0]>0);
  return times(a, enc(1/b[1], 1/b[0]));
}
const mul = (k: number, a: I) => times(p(k), a);
// Arc-length at bottom. Independent un-reduced Taylor on [0, 1.571].
// Remainder of both degree-28 polynomials <= 1.571^29/29! < 1e-24.
function foot(s: number): XY {
  if (s <= 0) return [p(0), p(s)];
  const bend: I = [314.15926535897927, 314.1592653589794];
  if (s >= bend[1]) return [add(p(200), minus(p(s), bend)), p(200)];
  if (s >= bend[0]) return [enc(200-1e-10, 200+1e-10), enc(200-1e-10, 200)];
  const angle = ratio(p(s), p(200));
  let term = p(1), cosine = p(1), sine = p(0);
  for (let n = 1; n <= 28; n++) {
    term = ratio(times(term, angle), p(n));
    const signed = mul((n%4 >= 2 ? -1 : 1), term);
    if (n%2) sine = add(sine, signed); else cosine = add(cosine, signed);
  }
  const tail: I = [-1e-24, 1e-24];
  return [mul(200, minus(p(1), add(cosine, tail))), mul(200, add(sine, tail))];
}
function onTrack(t: number): XY {
  if (t<=0) return [p(0),p(t)];
  if (t>=400) return [minus(p(t),p(200)),p(200)];
  const a = minus(p(t),p(200)), d2 = minus(p(80000), times(a,a));
  // sqrt merely proposes; outward products must prove the bracket.
  const lo = Math.sqrt(d2[0]) - 1e-10, hi = Math.sqrt(d2[1]) + 1e-10;
  requireThat(lo > 0 && times(p(lo),p(lo))[1] < d2[0] && times(p(hi),p(hi))[0] > d2[1]);
  return [mul(.5, minus(add(p(t),p(200)), [lo,hi])), mul(.5, add(a,[lo,hi]))];
}
function join(a: XY, b: XY): XY { return [[a[0][0],b[0][1]],[a[1][0],b[1][1]]]; }
const vector = (from: XY, to: XY): XY => [minus(to[0],from[0]),minus(to[1],from[1])];
const inner = (a: XY,b: XY) => add(times(a[0],b[0]),times(a[1],b[1]));
/**
 * Along the rail x and y are monotone. Squared distance from the rear pin
 * increases strictly as the forward pin advances and decreases as the rear
 * pin follows it. Thus sign change proves one root and the end brackets
 * enclose EVERY interior pose. Two successive 200 mm chords imply roller
 * separation ≥200 mm (nonnegative components). At the shared hinge the
 * panel half-thickness 6 < trimming 12: the bisector through the shared hinge between both trimmed
 * faces separates the two slabs, since their relative angle is at most 90°.
 */
function boundary(s: number, pair: XY) {
  const centres: XY[] = [foot(s)];
  requireThat(Array.isArray(pair) && pair.length === 2);
  for (const t of pair) {
    const rear = centres.at(-1)!;
    requireThat(band(t) && t[0]>add(rear[0],rear[1])[1] && t[1]<1000 && t[1]-t[0]<.00001);
    const a = onTrack(t[0]), b = onTrack(t[1]);
    const u = vector(rear, a), v = vector(rear, b);
    requireThat(inner(u,u)[1] < 40000 && inner(v,v)[0] > 40000);
    centres.push(join(a,b));
  }
  return centres;
}
const names = ["hinge cosine","tension floor","tension ceiling","opening assist","closing restraint"];
function evaluate(f: Input, cell: Cell): I[] | null {
  const l = boundary(cell.q[0],cell.left), r = boundary(cell.q[1],cell.right);
  const xy = l.map((a,j)=>join(a,r[j]!));
  // 200 times unit tangent, same scale cancels from distance derivatives.
  const t: XY[] = xy.map(([x,y])=>[
    [Math.max(0,y[0]),Math.max(0,y[1])],
    minus(p(200),[Math.min(200,x[0]),Math.min(200,x[1])]),
  ]);
  const u = vector(xy[0]!,xy[1]!), v = vector(xy[1]!,xy[2]!);
  const a = inner(t[0]!,u), b = inner(t[1]!,u), c = inner(t[1]!,v), d = inner(t[2]!,v);
  if (Math.min(a[0],b[0],c[0],d[0])<=0) return null;
  const riseH = ratio(times(a,t[1]![1]),b);
  const riseT = ratio(times(times(a,c),t[2]![1]),times(b,d));
  const load = ratio(times(f.panelWeightN,add(add(t[0]![1],riseH),add(riseH,riseT))),p(400));
  const tension = minus(mul(20,f.torqueAtStartNm),
    ratio(times(f.stiffnessNmPerRad,minus(cell.q,p(f.rangeMm[0]))),p(2.5)));
  return [minus(ratio(inner(u,v),p(40000)),p(f.minHingeCos)),minus(tension,p(f.tensionWindowN[0])),
    minus(p(f.tensionWindowN[1]),tension),minus(add(p(f.maxResidualN),tension),load),
    minus(add(p(f.maxResidualN),load),tension)];
}
/** Leaf arithmetic only. The composed reader still checks partition, pinning and both subproofs. */
export function sectionalLeafConfirmed(f: Input, cell: Cell): boolean {
  return evaluate(f,cell)?.every(m=>m[0]>=0) === true;
}
function valid(f: Input) {
  const positive = (b: I) => band(b) && b[0]>0 && b[1]<=1e4;
  return Object.keys(f).length === 9 && band(f.rangeMm) && f.rangeMm[0]>=-400 && f.rangeMm[1]<=340
    && f.rangeMm[0]<f.rangeMm[1] && [f.rollerRadiusMm,f.minHingeCos,f.maxResidualN].every(finite)
    && f.rollerRadiusMm>=5 && f.rollerRadiusMm<=15 && f.minHingeCos>=0 && f.minHingeCos<=1
    && [f.panelWeightN,f.torqueAtStartNm,f.stiffnessNmPerRad,f.tensionWindowN].every(positive)
    && f.maxResidualN>0 && f.maxResidualN<10000 && Number.isInteger(f.maxDepth) && f.maxDepth>=0 && f.maxDepth<=10;
}
/** Geometry and virtual work only; combine with the M005 and G5 readers. */
export function replaySectionalCells(value: unknown): boolean {
  try {
    const r = value as Receipt, f = r.input, { guide, cells, failure, unresolved } = r;
    requireThat(valid(f) && Array.isArray(cells) && cells.length<=2**f.maxDepth);
    requireThat(eq(guide.chart,{ rxMm:200, ryMm:200, entryMm:500, exitMm:600, insideMm:12, outsideMm:12,
      rollerRadiusMm:f.rollerRadiusMm, registrationMm:0, throatMm:16 }));
    requireThat(["met","short","not proven"].includes(guide.status));
    const [start,end] = f.rangeMm;
    let cursor = start;
    // Every proof leaf must be an actual dyadic subinterval of this input.
    function depth(q:I) {
      requireThat(band(q) && q[0]===cursor && q[0]<q[1] && q[1]<=end);
      let a=start,b=end;
      for(let d=0;d<=f.maxDepth;d++){
        if(q[0]===a && q[1]===b) return d;
        const m=(a+b)/2;
        if(q[1]<=m) b=m; else a=m;
      }
      throw new Error("invalid split");
    }
    for (const cell of cells) {
      depth(cell.q);
      requireThat(Object.keys(cell).length===3 && sectionalLeafConfirmed(f,cell));
      cursor=cell.q[1];
    }
    let verdict = "met", stop: string|null = null;
    if (guide.status!=="met") {
      requireThat(!cells.length && !failure && !unresolved);
      verdict=guide.status; stop="roller chart: "+verdict;
    } else if (failure) {
      requireThat(Object.keys(failure).length===4 && !unresolved && cursor<end && finite(failure.q)
        && cursor<=failure.q && failure.q<=end);
      const m=evaluate(f,{q:p(failure.q),left:failure.pins,right:failure.pins})?.[names.indexOf(failure.row)];
      const reported=failure.margin;
      requireThat(m && m[1]<0 && band(reported) && reported[1]<0 && reported[0]<=m[0] && reported[1]>=m[1]
        && m[0]-reported[0]<2e-7 && reported[1]-m[1]<2e-7);
      verdict="short";stop="witnessed limit";
    } else if(unresolved) {
      const n=depth(unresolved.q),[a,b]=unresolved.q, mid=(a+b)/2;
      requireThat(n===f.maxDepth || a===mid || b===mid);
      requireThat(!sectionalLeafConfirmed(f,unresolved));
      verdict="not proven";stop="subdivision budget";
    } else requireThat(cursor===end);
    const rows=["roller capture",...names].map((key,i)=>({key,status:i===0?guide.status:
      verdict==="met"?"met":failure?.row===key?"short":"not proven"}));
    const head={schema:"mutiny.spatial/2",kind:"M062-sectional",input:f,verdict,stop,
      verifiedRange:cells.length?[start,cursor]:null,failure,rows};
    const body={...head,digest:sha(head),cells,unresolved,guide,drum:r.drum};
    return eq(r,{...body,storedDigest:sha(body)});
  } catch { return false; }
}
