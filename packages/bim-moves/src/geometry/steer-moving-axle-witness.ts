// SPDX-License-Identifier: Apache-2.0
/** Zero-import rederivation of the closed-cell axle motion certificate. */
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


type I=readonly [number,number];
type Rect=readonly [number,number,number,number];
type V3=readonly [I,I,I];
type Obj=Record<string,unknown>;
const object=(x:unknown):x is Obj=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const num=(x:unknown,n=1e5):x is number=>typeof x==="number"&&Math.abs(x)<=n;
const rect=(r:unknown):r is Rect=>Array.isArray(r)&&r.length===4&&r.every(q=>num(q))&&r[0]!<r[1]!&&r[2]!<r[3]!;
const eq=(a:unknown,b:unknown)=>JSON.stringify(sortKeys(a))===JSON.stringify(sortKeys(b));
const assumptions=["Ideal planar rolling; front starts at origin with yaw zero; rear yaw is front yaw minus hinge angle.",
  "Hinge angle is affine in normalized time; front rolling speed is constant. Both bodies use the shared hinge frame.",
  "Only the declared rectangular bodies and obstacles. No tire slip, load, control limits or turning-circle rating."];
const p=(x:number):I=>[x,x];
const step=(x:number,s:number)=>x+s*((2**-53)*(1+2**-52)*Math.abs(x)+Number.MIN_VALUE);
const e=(l:number,h:number):I=>[step(l,-1),step(h,1)];
const plus=(a:I,b:I)=>e(a[0]+b[0],a[1]+b[1]);
const neg=(a:I):I=>[-a[1],-a[0]];
const minus=(a:I,b:I)=>plus(a,neg(b));
const times=(a:I,b:I)=>{const v=a.flatMap(x=>b.map(y=>x*y));return e(Math.min(...v),Math.max(...v));};
const inv=(a:I)=>e(1/a[1],1/a[0]);
const union=(a:I,b:I):I=>[Math.min(a[0],b[0]),Math.max(a[1],b[1])];
const interior=(n:I,l:number,r:number)=>l<n[0]&&n[1]<r;
/** Taylor + factorial remainder. Range |t|≤1 is monotone for sin and for cos(|t|). */
function trigPoint(x:number,odd:number):I {
  const q=times(p(x),p(x));
  let term=p(odd?x:1), total=term;
  for(let k=1;k<=9;k++){
    const n=2*k+odd;
    term=times(times(term,neg(q)),inv(p(n*(n-1))));
    total=plus(total,term);
  }
  return plus(total,[-1e-18,1e-18]);
}
function sine(x:I):I{
  return x[0]>=-1&&x[1]<=1?[trigPoint(x[0],1)[0],trigPoint(x[1],1)[1]]:[-1,1];
}
function cosine(x:I):I{
  if(x[0]<-1||x[1]>1)return [-1,1];
  const lo=Math.max(0,x[0],-x[1]),hi=Math.max(Math.abs(x[0]),Math.abs(x[1]));
  return [trigPoint(hi,0)[0],lo?trigPoint(lo,0)[1]:1];
}
function replay(w:unknown){
  const bad={ok:false} as const;
  if(!object(w)||w.schema!=="mutiny.spatial/2"||w.kind!=="moving-axle-slew"||!eq(w.assumptions,assumptions)||!object(w.travel)||!object(w.travel.input)||!object(w.obstacles))return bad;
  const {spanFrontMm:a,spanRearMm:b,frontTravelMm:v,fromRad:g0,toRad:g1,hingeLimitRad:limit,steps:n,frontBody:front,rearBody:rear}=w.travel.input;
  const scene=w.obstacles.items;
  if(!num(a)||!num(b)||!num(v)||!num(g0)||!num(g1)||!num(limit)||!num(n)||!rect(front)||!rect(rear)||!Array.isArray(scene))return bad;
  const items: {id:string; rect:Rect}[]=[];
  for(const q of scene){
    if(!object(q)||typeof q.id!=="string"||!rect(q.rect))return bad;
    items.push({id:q.id,rect:q.rect});
  }
  const legal=a>=100&&a<=1e4&&b>=100&&b<=1e4&&a!==b&&num(v,5000)&&v!==0&&num(g0,.65)&&num(g1,.65)&&g0!==g1
    &&num(limit,.65)&&limit>=0&&[32,64,128,256,512].includes(n)&&items.length<=32&&items.every(o=>/^[\w.-]{1,64}$/u.test(o.id))
    &&new Set(items.map(o=>o.id)).size===items.length;
  const maximumRad=Math.max(Math.abs(g0),Math.abs(g1));
  const hinge={limitRad:limit,maximumRad:legal?maximumRad:null,status:!legal?"not proven":maximumRad<=limit?"met":"short"};
  if(!eq(w.travel.hinge,hinge)||!eq(w.travel.requestedRange,[0,1]))return bad;
  const stop=w.obstacles.stop, claimed=w.obstacles.contact, checked=w.travel.verifiedRange;
  const count=Array.isArray(checked)&&checked.length===2&&checked[0]===0?checked[1]*n:checked===null?0:-1;
  if(!Number.isInteger(count)||count<0||count>n||!eq(checked,count?[0,count/n]:null))return bad;
  const motionStop=!legal?"unsupported-input":hinge.status==="short"?"hinge-stop":null;
  if(motionStop){
    if(count!==0||claimed!==null||stop!==motionStop||w.obstacles.verdict!=="not proven")return bad;
  }else{
    if(stop!==null&&stop!=="contact"&&stop!=="overlap-unresolved")return bad;
    const claimTime=object(claimed)&&num(claimed.time,1)?claimed.time:null;
    if(stop==="contact"?(claimTime===null||claimTime<0||!Number.isInteger(claimTime*n)||claimTime<count/n):claimed!==null)return bad;
    if(w.obstacles.verdict!==(stop==="contact"?"blocked":stop===null?"clear":"not proven")||(stop===null)!==(count===n))return bad;
    const dh=1/n, slope=minus(p(g1),p(g0)), gamma=(t:number)=>plus(p(g0),times(p(t),slope));
    function shapes(q:V3,g:I){
      const c=cosine(q[2]),s=sine(q[2]), rearYaw=minus(q[2],g);
      const hX=minus(q[0],times(p(a as number),c)),hY=minus(q[1],times(p(a as number),s));
      return {hX,hY,bodies:[{id:"front",r:front as Rect,c,s},{id:"rear",r:rear as Rect,c:cosine(rearYaw),s:sine(rearYaw)}]};
    }
    let q:V3=[p(0),p(0),p(0)],hit=false;
    for(let k=0;k<=Math.max(count,claimTime===null?0:claimTime*n);k++){
      const t=k*dh;
      if(claimTime===t&&object(claimed)){
        const o=items.find(o=>o.id===claimed.obstacle), pose=shapes(q,gamma(t)), b=pose.bodies.find(b=>b.id===claimed.body);
        if(!o||!b)return bad;
        const [l,r,lo,hi]=o.rect,x=(l+r)/2,y=(lo+hi)/2;
        if(!eq(claimed,{time:t,obstacle:o.id,body:b.id,point:[x,y]})||!(l<x&&x<r&&lo<y&&y<hi))return bad;
        const dx=minus(p(x),pose.hX),dy=minus(p(y),pose.hY);
        hit=interior(plus(times(b.c,dx),times(b.s,dy)),b.r[0],b.r[1])
          &&interior(minus(times(b.c,dy),times(b.s,dx)),b.r[2],b.r[3]);
      }
      if(k===Math.max(count,claimTime===null?0:claimTime*n))break;
      const g=union(gamma(t),gamma(t+dh));
      const den=plus(p(b),times(p(a),cosine(g)));
      if(!(den[0]>0))return bad;
      const w=times(plus(times(p(v),sine(g)),times(p(b),slope)),inv(den));
      const delta:I=[0,dh],hd=plus(q[2],times(delta,w));
      const dx=times(p(v),cosine(hd)),dy=times(p(v),sine(hd));
      if(k<count){
        const c=shapes([plus(q[0],times(delta,dx)),plus(q[1],times(delta,dy)),hd],g);
        for(const b of c.bodies){
          const u:I=[b.r[0],b.r[1]],v:I=[b.r[2],b.r[3]];
          const x=plus(c.hX,minus(times(u,b.c),times(v,b.s))),y=plus(c.hY,plus(times(u,b.s),times(v,b.c)));
          if(items.some(o=>!(x[1]<o.rect[0]||x[0]>o.rect[1]||y[1]<o.rect[2]||y[0]>o.rect[3])))return bad;
        }
      }
      q=[plus(q[0],times(p(dh),dx)),plus(q[1],times(p(dh),dy)),plus(q[2],times(p(dh),w))];
    }
    if(stop==="contact"&&!hit)return bad;
  }
  const {digest,storedDigest,travel,obstacles,...head}=w;
  if(head.travelDigest!==sha(travel)||head.obstacleDigest!==sha(obstacles)||digest!==sha(head)||storedDigest!==sha({...head,travel,obstacles}))return bad;
  return {ok:true,verdict:w.obstacles.verdict} as const;
}
export function checkMovingAxleSlewWitness(w:unknown){try{return replay(w);}catch{return {ok:false} as const;}}
