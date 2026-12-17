// SPDX-License-Identifier: Apache-2.0
/** M174. Zero-import, finite-flank and load binder. A complete read ALSO
 * requires native zero-import /3 replay for every submitted graph cell.
 * SI; roll about +Y. Four rack flanks indexed 0..3 at pitch pi/18 m. */
type Pair = readonly [number, number];
export interface SpanInput {
  endDeg: number; weightN: Pair; eccentricMm: number; faceMm: number;
  missing: number; budget: number;
}
export interface MeshSeat {
  index: number; sectorPresent: boolean; phaseDeg: Pair;
  actionUm: Pair; heightUm: Pair;
}
export interface SpanAnswer {
  status: "met" | "short" | "not proven"; verifiedDeg: number;
  reason: "rack gap" | "rail unloaded" | "cell budget" | "unresolved" | null;
  failureDeg: number | null;
}
const int = (n: number, a: number, b: number) => Number.isInteger(n) && n >= a && n <= b;
export function validSpan(f: SpanInput): boolean {
  return !!f && Object.keys(f).length === 6 && [10,20,30].includes(f.endDeg) &&
    int(f.budget,0,6) && int(f.missing,-1,3) && int(f.faceMm,22,40) &&
    int(f.eccentricMm,0,240) && Array.isArray(f.weightN) && f.weightN.length === 2 &&
    int(f.weightN[0],1,5000) && int(f.weightN[1],f.weightN[0],5000);
}
type S = number | { d: number } | { x: number } | { lash: number } |
  { op: "+" | "-" | "*" | "/"; a: S; b: S } | { op: "rad"; a: S } |
  { op: "axis"; frame: number; local: 0 | 2; axis: 0 };
const plus = (a:S,b:S):S => ({op:"+",a,b});
const sub = (a:S,b:S):S => ({op:"-",a,b});
const mul = (a:S,b:S):S => ({op:"*",a,b});
const div = (a:S,b:S):S => ({op:"/",a,b});

/** Exact G4 roll X=rad(q), pitch radius 1 m. G5 resolves the SAME
 * moving tooth line at P=(X,0) along n=(-12,5)/13 in the X,Z plane.
 * The tooth load is carried through P whatever the contact height.
 * The centre drive supplies +H horizontally. Signed moments at the hub:
 * H*1 = W*arm, S = 5H/12, N+ - N- = W*eccentricity/500.
 * Offset e is towards the +Y rail. Both rolling rims are unloaded in X. */
export function spanGraph(f: SpanInput, deg: Pair, k: number) {
  const sin:S = {op:"axis",frame:1,local:2,axis:0};
  const cos:S = {op:"axis",frame:1,local:0,axis:0};
  const phase = sub({x:0},{op:"rad",a:10*k});
  const t = div(mul(12,phase),13), z = div(mul(5,t),13);
  const arm = div(plus(mul(6,cos),mul(4,sin)),5);
  const w:S = {lash:0}, h = mul(w,arm);
  const supported = sub(1,div(mul(5,arm),12)), bias = div(f.eccentricMm,500);
  const far = div(mul(w,sub(supported,bias)),2);
  const near = div(mul(w,plus(supported,bias)),2);
  const row = (id:string,value:S,relation:">"|">="|"<=",limit:number) => ({id,value,relation,limit});
  return { motion: {kind:"box"}, graph:{
    drivers:[{id:"roll-deg",range:deg}],
    joints:[
      {id:"track-centre",parent:-1,kind:"P",axis:0,at:[0,0,1],q:[{x:0}]},
      {id:"sector",parent:0,kind:"R",axis:1,at:[0,0,0],q:[{d:0}]},
    ],
    seed:[[-0.01,0.6]], constraints:[{kind:"roll",input:{d:0},output:{x:0},factor:1}],
    lash:[[f.weightN[0],f.weightN[1]]],rows:[],bodies:[],pairs:[],excludeAdjacent:false,
    hooks:{inflate:[],require:[
      row("sector-"+k,k===f.missing ? 0 : 1,">",0),
      row("rack-low-mm",mul(1000,z),">=",-f.faceMm),row("rack-high-mm",mul(1000,z),"<=",f.faceMm),
      row("flank-start-mm",mul(1000,t),">=",-110),row("flank-end-mm",mul(1000,t),"<=",110),
      row("hub-drive-N",h,">",0),row("tooth-normal-N",div(mul(13,h),12),">",0),
      row("separation-N",div(mul(5,h),12),">",0),
      row("far-rail-N",far,">",0),row("near-rail-N",near,">",0),
    ]},maxDepth:5,maxLeaves:32,
  }} as const;
}

/** Straight rack reference plane through (k*pi/18,0); its envelope in
 * the sector frame is the flank C(u)=RotY(-u)[(-c t,-1+s t)] with
 * t=c(u-k*pi/18), (c,s)=(12,5)/13. Derivative after forward rotation:
 * (s,c)(s-t), so the normal agrees and s-t>0 over |t|<=.110.
 * At another pose q derivative of signed plane gap wrt u equals
 * -(s-t)sin(q-u). |q-u|<.65, so the unique minimum is the tangency.
 * Nonmatching seats cannot intersect: detuning d=q-u satisfies |d|<.65;
 * |x-k*p| <= |t|*(s²/c+c*d²/2+s*|d|) + |d|³/6 < .114 m.
 * A rack face extends at most (5/12)*.040 m along X, pitch >.174 m.
 * These are unilateral relieved active profiles, not full solid teeth. */
function seatOK(f:SpanInput,deg:Pair,k:number,z:MeshSeat):boolean {
  // All products below exact integers < 2^53. Enclose pi with consecutive
  // 1e-6 rationals; multiply in micrometres before rounding out.
  if (z.index!==k || z.sectorPresent!==(k!==f.missing) || Object.keys(z).length!==5) return false;
  for(const b of [z.phaseDeg,z.actionUm,z.heightUm]) if(!Array.isArray(b)||b.length!==2)return false;
  for(const side of [0,1] as const) {
    const a=deg[side]-k*10;
    if(z.phaseDeg[side]!==a) return false;
    const num=12*a*((a<0)===(side===0)?3141593:3141592);
    const sign=side===0 ? 1 : -1;
    // Verify tight outward bounds via exact integer inequalities, not by
    // repeating the producer's floating floor/ceil.
    for(const [bound,n,d] of [[z.actionUm[side],num,180*13],[z.heightUm[side],5*num,180*169]] as const){
      if(!int(bound,-1000000,1000000)) return false;
      const slack=sign*(n-bound*d);
      if(slack<0 || slack>=d) return false;
    }
  }
  return true;
}

interface GraphView {request:unknown; summary:{verdict:string;failure:string|null}}
interface View {model:string;fixture:SpanInput;cells:{
  deg:Pair;tooth:number;seats:MeshSeat[];graph:GraphView;end:GraphView|null;
}[];answer:SpanAnswer}
function same(a:unknown,b:unknown):boolean {
  if(a===b) return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  if(Array.isArray(a)&&a.length!==(b as unknown[]).length)return false;
  return Object.keys(a).length===Object.keys(b).length && Object.entries(a).every(([k,x])=>
    Object.prototype.hasOwnProperty.call(b,k)&&same(x,(b as Record<string,unknown>)[k]));
}
export function readSpanBinding(value:unknown,expected?:SpanInput):boolean {
  try{
    const w=value as View,f=w.fixture;
    if(w.model!=="r25-m174/v1"||Object.keys(w).length!==4||!validSpan(f)||
      (expected&&!same(expected,f))||!Array.isArray(w.cells)||w.cells.length>f.budget)return false;
    let start=0;
    for(let i=0;i<w.cells.length;i++){
      const z=w.cells[i]!,hi=start+5,k=Math.floor((start+5)/10);
      if(hi>f.endDeg||Object.keys(z).length!==5||!same(z.deg,[start,hi])||z.tooth!==k||
        !same(z.graph.request,spanGraph(f,[start,hi],k))||!Array.isArray(z.seats)||z.seats.length!==4)return false;
      for(let j=0;j<4;j++) if(!seatOK(f,z.deg,j,z.seats[j]!))return false;
      const seat=z.seats[k]!,reach=f.faceMm*1000;
      if(z.graph.summary.verdict==="clear"){
        if(z.end!==null||!seat.sectorPresent||seat.heightUm[0]<-reach||seat.heightUm[1]>reach||
          seat.actionUm[0]<-110000||seat.actionUm[1]>110000)return false;
        start=hi;continue;
      }
      // A single missing candidate is NOT a gap. Exclude every pair at
      // the identical endpoint, with a new outward point enclosure.
      if(i!==w.cells.length-1 || !z.end || !same(z.end.request,spanGraph(f,[hi,hi],k)))return false;
      const gap=(start===0&&f.missing===0)||z.seats.every(a=>!a.sectorPresent || Math.abs(a.phaseDeg[1])*60*3141592>reach*180*169);
      const unloaded=z.end.summary.verdict==="blocked" && z.end.summary.failure==="far-rail-N";
      return same(w.answer,{status:gap||unloaded?"short":"not proven",verifiedDeg:start,
        reason:gap?"rack gap":unloaded?"rail unloaded":"unresolved",failureDeg:gap&&f.missing===0?0:gap||unloaded?hi:null});
    }
    if(start===f.endDeg)return same(w.answer,{status:"met",verifiedDeg:start,reason:null,failureDeg:null});
    return w.cells.length===f.budget&&same(w.answer,{status:"not proven",verifiedDeg:start,reason:"cell budget",failureDeg:null});
  }catch{return false;}
}
