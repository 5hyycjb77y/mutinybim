// SPDX-License-Identifier: Apache-2.0
/** Independent wire reader. R20 adjacent-float arithmetic and separate trig
 * recurrence; re-integrate the program from the command, never from claimed
 * poses or AABBs. SHA helpers retained from the R24 standalone reader. */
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
type Iv = readonly [number, number];
type Pt = readonly [number, number];
type V2 = readonly [Iv, Iv];

const { isInteger } = Number;
const { min, max, abs, floor, ceil, round } = Math;
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const widen = (l: number, h: number): Iv => [nextDown(l), nextUp(h)];
const pt = (x: number): Iv => [x, x];
const ZERO: Iv = [0, 0], ONE: Iv = [1, 1], UNIT: Iv = [-1, 1];
const zero = (a: Iv) => a[0] === 0 && a[1] === 0;
const add = (a: Iv, b: Iv): Iv => zero(a) ? b : zero(b) ? a : widen(a[0] + b[0], a[1] + b[1]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
const sub = (a: Iv, b: Iv): Iv => add(a, neg(b));
function mul(a: Iv, b: Iv): Iv {
  if (zero(a) || zero(b)) return ZERO;
  if (a[0] === 1 && a[1] === 1) return b;
  if (b[0] === 1 && b[1] === 1) return a;
  const p = a[0] * b[0], q = a[0] * b[1], r = a[1] * b[0], s = a[1] * b[1];
  return widen(min(p, q, r, s), max(p, q, r, s));
}
function div(a: Iv, b: Iv): Iv {
  return b[0] > 0 || b[1] < 0 ? mul(a, widen(1 / b[1], 1 / b[0])) : [-Infinity, Infinity];
}
function sq(a: Iv): Iv {
  const l = a[0] * a[0], h = a[1] * a[1];
  return [a[0] <= 0 && a[1] >= 0 ? 0 : max(0, nextDown(min(l, h))), nextUp(max(l, h))];
}
const apart = (a: Iv, b: Iv) => a[1] < b[0] || b[1] < a[0];

// The binary64 lower endpoint is the double below pi; its successor is above.
const PI: Iv = [3.141592653589793, 3.1415926535897936];
const QUARTER_TURN: Iv = [PI[0] / 2, PI[1] / 2];
const TRIG_LIMIT = 2 ** 20;
const TAYLOR_TAIL: Iv = [-(2 ** -60), 2 ** -60];

function trigReduced(x: Iv): V2 {
  // Through degree 19 (sin) and 20 (cos), evaluated with interval
  // coefficients in Horner form. At |x| <= 1 the alternating remainder
  // is <= 1/21! or 1/22!, respectively, both < 2^-60.
  const x2 = sq(x);
  let s = ONE, c = ONE;
  for (let i = 9; i >= 1; i--) s = sub(ONE, div(mul(x2, s), pt(2 * i * (2 * i + 1))));
  for (let i = 10; i >= 1; i--) c = sub(ONE, div(mul(x2, c), pt((2 * i - 1) * (2 * i))));
  return [add(mul(x, s), TAYLOR_TAIL), add(c, TAYLOR_TAIL)];
}
function trigPoint(x: number): V2 {
  if (x === 0) return [ZERO, ONE];
  if (!(abs(x) <= TRIG_LIMIT)) return [UNIT, UNIT];
  const q = round(x / QUARTER_TURN[0]), r = sub(pt(x), mul(pt(q), QUARTER_TURN));
  if (!(r[0] >= -1 && r[1] <= 1)) return [UNIT, UNIT];
  const [s, c] = trigReduced(r);
  switch (((q % 4) + 4) % 4) {
    case 0: return [s, c];
    case 1: return [c, neg(s)];
    case 2: return [neg(s), neg(c)];
    default: return [neg(c), s];
  }
}
function trig(t: Iv): V2 {
  if (!(abs(t[0]) <= TRIG_LIMIT && abs(t[1]) <= TRIG_LIMIT && t[1] - t[0] <= 7)) return [UNIT, UNIT];
  const [sl, cl] = trigPoint(t[0]), [sh, ch] = trigPoint(t[1]);
  const s = [max(-1, min(sl[0], sh[0])), min(1, max(sl[1], sh[1]))] as [number, number];
  const c = [max(-1, min(cl[0], ch[0])), min(1, max(cl[1], ch[1]))] as [number, number];
  // Divide by an enclosure of pi/2. Any critical quarter-turn k lies
  // at an integer in this quotient, including peaks at a closed endpoint.
  const q = div(t, QUARTER_TURN);
  for (let k = ceil(q[0]); k <= floor(q[1]); k++) {
    switch (((k % 4) + 4) % 4) {
      case 0: c[1] = 1; break;
      case 1: s[1] = 1; break;
      case 2: c[0] = -1; break;
      case 3: s[0] = -1; break;
    }
  }
  return [s, c];
}
type Rect = readonly [number, number, number, number];
type Dict = Record<string,unknown>;
const same=(a:unknown,b:unknown)=>JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
const record=(o:unknown,keys:string):o is Dict=>!!o&&typeof o==="object"&&!Array.isArray(o)&&
  Object.keys(o).sort().join(" ")===keys.split(" ").sort().join(" ");
const int=(x:unknown,cap:number,low=-cap):x is number=>typeof x==="number"&&isInteger(x)&&x>=low&&x<=cap;
const box=(r:unknown):r is Rect=>Array.isArray(r)&&r.length===4&&r.every(v=>int(v,1e7))&&r[0]!<r[1]!&&r[2]!<r[3]!;
const triple=(r:unknown,n:number):r is readonly [number,number,number]=>Array.isArray(r)&&r.length===3&&r.every(v=>int(v,n));
const band=(i:Iv):Iv=>[floor(i[0]-1e-6),ceil(i[1]+1e-6)];
const milli=(x:Iv)=>div(x,pt(1000));
const assumptions=[
  "Front axle starts at (0,0) facing +X. Left is +Y. Ideal planar rolling at both axle centres.",
  "Piecewise quadratic steering and signed front speed. Continuous hinge, no slew-rate or load check.",
  "Only declared rigid rectangles versus static posts. No self, link, tyre, slip or site claims.",
  "Minimum steady wall-to-wall diameter over permitted locks, not a circle fitted to the transient route.",
];
type Command={ms:number;angle:readonly [number,number,number];speed:readonly [number,number,number]};
// Stationary point in power basis. At u=-B/(2A), q=C+B*u/2.
function checkLock(legs:Command[],limit:number){
  let peak={leg:0,uNum:0,uDen:1,mradNum:0,mradDen:1};
  for(let j=0;j<legs.length;j++){
    const [x,y,z]=legs[j]!.angle;
    if(j&&legs[j-1]!.angle[2]!==x)return {status:"not proven",jumpAt:j,peak:null};
    const A=x+z-2*y,B=y-x,d=abs(A),t=-B*Math.sign(A);
    const values=[[0,1,x],[1,1,z]];
    if(0<t&&t<d)values.push([t,d,x*d+B*t]);
    for(const v of values){
      if(abs(v[2]!)*peak.mradDen>abs(peak.mradNum)*v[1]!)
        peak={leg:j,uNum:v[0]!,uDen:v[1]!,mradNum:v[2]!,mradDen:v[1]!};
    }
  }
  return {status:abs(peak.mradNum)<=limit*peak.mradDen?"met":"short",jumpAt:null,peak};
}
function checkDiameter(a:number,b:number,front:Rect,rear:Rect,lock:number,limit:number){
  const [s,c]=trig(milli(pt(lock))),f=div(add(pt(b),mul(pt(a),c)),s),r=div(add(pt(a),mul(pt(b),c)),s);
  // Maximise each independent coordinate separately in axle coordinates.
  function outer(body:Rect,axle:number,radius:Iv,left:boolean){
    const x=max(abs(body[0]-axle),abs(body[1]-axle));
    const y=add(radius,pt(left?-body[2]:body[3]));
    const d2=add(pt(x*x),sq(y));
    return widen(2*Math.sqrt(d2[0]),2*Math.sqrt(d2[1]));
  }
  function side(left:boolean):Iv{
    const F=outer(front,a,f,left),R=outer(rear,-b,r,left);
    return [max(F[0],R[0]),max(F[1],R[1])];
  }
  const l=side(true),h=side(false),D:Iv=[min(l[0],h[0]),min(l[1],h[1])];
  const offset=div(mul(pt(b-a),s),add(ONE,c));
  return {status:D[1]<=limit?"met":D[0]>limit?"short":"not proven",leftMm:band(l),rightMm:band(h),
    minimumMm:band(D),rearInwardMm:a===b?[0,0]:band(offset)};
}
type Axles={position:V2;yaw:Iv};
function geometry(p:Axles,hinge:Iv,a:number){
  const [s,c]=trig(p.yaw),[sr,cr]=trig(sub(p.yaw,hinge));
  const x=sub(p.position[0],mul(pt(a),c)),y=sub(p.position[1],mul(pt(a),s));
  return {x,y,front:{c,s},rear:{c:cr,s:sr}};
}
function components(r:Rect):V2{return [[r[0],r[1]],[r[2],r[3]]];}
function project(o:V2,h:ReturnType<typeof geometry>,id:"front"|"rear"):V2{
  const x=sub(o[0],h.x),y=sub(o[1],h.y),{s,c}=h[id];
  return [add(mul(c,x),mul(s,y)),sub(mul(c,y),mul(s,x))];
}
function check(w:unknown){
  if(!record(w,"schema kind assumptions travelDigest obstacleDigest digest storedDigest travel obstacles")||
    w.schema!=="mutiny.spatial/2"||w.kind!=="articulated-yard"||!same(w.assumptions,assumptions)||
    !record(w.travel,"input requestedMs integratedMs hinge turning knots")||
    !record(w.obstacles,"items clearMs stop hit verdict"))return false;
  const {travel,obstacles,digest,storedDigest,...head}=w,{input}=travel;
  if(!record(input,"frontMm rearMm front rear limitMrad maxDiameterMm legs budget"))return false;
  const {frontMm:a,rearMm:b,front,rear,limitMrad:m,maxDiameterMm:limit,legs,budget}=input;
  if(!int(a,10000,100)||!int(b,10000,100)||!int(m,1200,1)||!int(limit,1e8,1)||!int(budget,1024,0)||
    !box(front)||!box(rear)||front[0]>a||front[1]<a||rear[0]>-b||rear[1]<-b||
    [front,rear].some(v=>v[2]>0||v[3]<0)||!Array.isArray(legs)||!legs.length||legs.length>16||
    !Array.isArray(obstacles.items)||obstacles.items.length>32)return false;
  const commands:Command[]=[],posts:{id:string;rect:Rect}[]=[];
  for(const l of legs){
    if(!record(l,"ms mrad mmPerSec")||!int(l.ms,10000,1)||!triple(l.mrad,1800)||!triple(l.mmPerSec,5000))return false;
    commands.push({ms:l.ms,angle:l.mrad,speed:l.mmPerSec});
  }
  for(const o of obstacles.items){
    if(!record(o,"id rect")||typeof o.id!=="string"||!/^[-.\w]{1,64}$/u.test(o.id)||!box(o.rect)||posts.some(x=>x.id===o.id))return false;
    posts.push({id:o.id,rect:o.rect});
  }
  const hinge=checkLock(commands,m),turning=checkDiameter(a,b,front,rear,m,limit);
  const requestedMs=[0,commands.reduce((t,l)=>t+l.ms,0)];
  if(!same(travel.hinge,hinge)||!same(travel.turning,turning)||!same(travel.requestedMs,requestedMs))return false;
  const shapes={front:components(front),rear:components(rear)},bodies=["front","rear"] as const;
  let p:Axles={position:[ZERO,ZERO],yaw:ZERO};
  const knots:unknown[]=[];
  let stop:string|null=hinge.jumpAt!==null?"hinge-jump":hinge.status==="short"?"hinge-stop":null;
  let hit:{ms:number;body:string;post:string;pointMm:Pt}|null=null;
  let clear=0,elapsed=0;
  const contact=(g:Iv)=>{
    const h=geometry(p,g,a);
    for(const o of posts){
      const [l,r,d,u]=o.rect,x=(l+r)/2,y=(u+d)/2;
      for(const body of bodies){
        const xy=project([pt(x),pt(y)],h,body),q=shapes[body];
        if(xy.every(([lo,hi],j)=>lo>q[j]![0]&&hi<q[j]![1]))return {ms:elapsed,body,post:o.id,pointMm:[x,y] as Pt};
      }
    }
    return null;
  };
  const count=64;
  if(stop===null)for(let i=0;i<commands.length*count;i++){
    if(i===budget){stop??="budget";break;}
    const l=commands[floor(i/count)]!,u=(i%count)/count,v=u+1/count;
    // Independent power form: blossom(u,v)=P(u)+(v−u)P'(u)/2.
    const poly=([x,y,z]:Command["angle"])=>{
      const A=x-2*y+z,B=2*(y-x),at=(t:number)=>x+t*(B+t*A),slope=(t:number)=>B+2*t*A;
      const vals=[at(u),at(v),at(u)+(v-u)*slope(u)/2];
      return {start:pt(at(u)),range:[min(...vals),max(...vals)] as Iv,rate:[min(slope(u),slope(v)),max(slope(u),slope(v))] as Iv};
    };
    const q=poly(l.angle),g=milli(q.range),[sg,cg]=trig(g);
    const den=add(pt(b),mul(pt(a),cg));
    if(!(den[0]>0))return false;
    const run=mul(poly(l.speed).range,milli(pt(l.ms))),w=div(add(mul(run,sg),mul(pt(b),milli(q.rate))),den);
    const angle=add(p.yaw,mul([0,1/count],w)),[s,c]=trig(angle);
    const position=(dt:Iv):V2=>[add(p.position[0],mul(dt,mul(c,run))),add(p.position[1],mul(dt,mul(s,run)))];
    if(!stop){
      const h=geometry({position:position([0,1/count]),yaw:angle},g,a);
      for(const body of bodies){
        const [x,y]=shapes[body],axis=h[body];
        const wx=add(h.x,sub(mul(x,axis.c),mul(y,axis.s))),wy=add(h.y,add(mul(y,axis.c),mul(x,axis.s)));
        for(const o of posts){
          const world=components(o.rect);
          if(apart(world[0],wx)||apart(world[1],wy))continue;
          const [dx,dy]=project(world,h,body);
          if(!apart(dx,x)&&!apart(dy,y))stop="unresolved-overlap";
        }
      }
    }
    if(stop){hit=contact(milli(q.start));if(hit){stop="contact";break;}}
    p={position:position(pt(1/count)),yaw:add(p.yaw,mul(pt(1/count),w))};
    elapsed+=l.ms/count;
    if(!stop)clear=elapsed;
    if(v===1){
      const end=milli(pt(l.angle[2])),h=geometry(p,end,a);
      knots.push({frontMm:p.position.map(band),rearMm:[band(sub(h.x,mul(pt(b),h.rear.c))),band(sub(h.y,mul(pt(b),h.rear.s)))],
        yawMrad:band(mul(p.yaw,pt(1000)))});
      if(stop){hit=contact(end);if(hit){stop="contact";break;}}
    }
  }
  const clearMs=clear?[0,clear]:null,verdict=hit?"Blocked":stop?"Not proven":"Clear";
  if(!same(knots,travel.knots)||travel.integratedMs!==elapsed||
    !same(obstacles,{items:posts,clearMs,stop,hit,verdict}))return false;
  return head.travelDigest===sha({input,requestedMs,integratedMs:elapsed,hinge,turning:turning.status})&&
    head.obstacleDigest===sha({items:posts,clearMs,stop,verdict,hit:hit?[hit.body,hit.post]:null})&&
    digest===sha(head)&&storedDigest===sha({...head,travel,obstacles});
}
export function readYard143(w:unknown):boolean{
  try{return check(w);}catch{return false;}
}
