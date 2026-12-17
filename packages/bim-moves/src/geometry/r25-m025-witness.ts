// SPDX-License-Identifier: Apache-2.0
/**
 * The Quiet Arc. Zero-import physical question and witness reader. The native
 * zero-import G5 reader is supplied by the composition wrapper, never by a
 * packet. SI units; the graph driver is in degrees, slopes per radian.
 *
 * H=(0,0), A=L(c,s) on the leaf. Fixed-length arm AB=L, B constrained
 * to y=0: Bx(Bx-2Lc)=0. Choose the outboard root 2Lc, disjoint from 0.
 * The arm rotates by -2q in the leaf. A keyed disk with centre C at
 * phase 60°-2q bears on a finite piston roller centred at (0,-x) in
 * spindle coordinates. Tangency gives h=sqrt((R+r)^2-Cx^2), x=h-Cy.
 * The loaded solution has h>0, normal (-Cx,-h)/(R+r), x'=2 Cx x/h.
 *
 * Closing slides B right. The upper rail lip reacts down and friction
 * acts left. About A: T=L(c+mu*s)N, where T=F x'/2 is the spindle
 * torque. Net closing torque is 2T-2Ls mu N-resistance, equivalently
 * 2LcN-resistance by taking moments about H. No opening friction claim.
 */
type Band = readonly [number, number];
export interface M025Fixture {
  openDeg: number;
  armM: number;
  railM: Band;
  shoeRadiusM: number;
  channelM: number;
  camRadiusM: number;
  eccentricM: number;
  rollerRadiusM: number;
  guideM: Band;
  freeAtM: number;
  springNPerM: Band;
  dashpotNsPerM: Band;
  shoeMu: Band;
  closingRadPerS: Band;
  chartMaxRadPerS: number;
  hingeResistanceNm: number;
}
type S = number | {d:number} | {lash:number}
  | {op:"+"|"-"|"*"|"/";a:S;b:S}
  | {op:"sin"|"cos"|"square"|"sqrt"|"rad";a:S}
  | {op:"axis";frame:0;local:0;axis:0|1};
const fn = (op:"+"|"-"|"*"|"/") => (a:S,b:S):S => ({op,a,b});
const add=fn("+"), sub=fn("-"), mul=fn("*"), div=fn("/");
const sq=(a:S):S=>({op:"square",a});
const row=(id:string,value:S,relation:">"|">="|"<=",limit:number)=>({id,value,relation,limit});
const inRange=(n:number,a:number,b:number)=>Number.isFinite(n)&&n>=a&&n<=b;
const interval=(v:Band,a:number,b:number)=>Array.isArray(v)&&v.length===2&&inRange(v[0],a,b)&&inRange(v[1],v[0],b);
function validate(f:M025Fixture) {
  if(!f || Object.keys(f).length!==16 || !inRange(f.openDeg,1,70) || !inRange(f.armM,.05,2)
    || !interval(f.railM,0,5) || f.railM[0]>=f.railM[1] || !interval(f.guideM,0,1) || f.guideM[0]>=f.guideM[1]
    || ![f.shoeRadiusM,f.channelM,f.camRadiusM,f.rollerRadiusM,f.eccentricM].every(n=>inRange(n,.0001,.15))
    || f.eccentricM>=f.camRadiusM || !inRange(f.freeAtM,0,1) || !interval(f.springNPerM,1,1e6)
    || !interval(f.dashpotNsPerM,0,1e5) || !interval(f.shoeMu,0,1) || !interval(f.closingRadPerS,0,10)
    || !inRange(f.chartMaxRadPerS,0,10) || !inRange(f.hingeResistanceNm,0,1e4)) throw Error("invalid M025 fixture");
}
export function m025Question(f:M025Fixture) {
  validate(f);
  const q:S={d:0}, relative=mul(-2,q), phase=add(60,relative);
  const c:S={op:"axis",frame:0,local:0,axis:0}, s:S={op:"axis",frame:0,local:0,axis:1};
  const L=f.armM, shoeM=mul(mul(2,L),c), D=add(f.camRadiusM,f.rollerRadiusM);
  const cx=mul(f.eccentricM,{op:"cos",a:phase}), cy=mul(f.eccentricM,{op:"sin",a:phase});
  const h:S={op:"sqrt",a:sub(sq(D),sq(cx))}, pistonM=sub(h,cy);
  const slope=mul(2,mul(cx,div(pistonM,h)));
  const springN=mul({lash:0},sub(pistonM,f.freeAtM)), dampingN=mul({lash:1},mul(slope,{lash:3}));
  const netN=sub(springN,dampingN), rollerN=mul(netN,div(D,h)), spindleNm=mul(.5,mul(netN,slope));
  const railN=div(spindleNm,mul(L,add(c,mul({lash:2},s))));
  const returnNm=sub(mul(shoeM,railN),f.hingeResistanceNm);
  const metrics={shoeM,cx,cy,h,pistonM,slope,springN,dampingN,rollerN,spindleNm,railN,returnNm};
  const requireRows=[
    row("Inner rail edge m",sub(shoeM,f.shoeRadiusM),">=",f.railM[0]),
    row("Outer rail edge m",add(shoeM,f.shoeRadiusM),"<=",f.railM[1]),
    row("Shoe diameter m",mul(2,f.shoeRadiusM),"<=",f.channelM),
    row("Piston inner edge m",sub(pistonM,f.rollerRadiusM),">=",f.guideM[0]),
    row("Piston outer edge m",add(pistonM,f.rollerRadiusM),"<=",f.guideM[1]),
    row("Roller compression N",rollerN,">",0),
    row("Loaded upper rail N",railN,">",0),
    row("Closing reserve Nm",returnNm,">",0),
  ];
  const request={motion:{kind:"box"},graph:{
    drivers:[{id:"Opening deg",range:[0,f.openDeg]}],
    lash:[f.springNPerM,f.dashpotNsPerM,f.shoeMu,f.closingRadPerS],
    joints:[
      {id:"Leaf",parent:-1,at:[0,0,0],axis:2,kind:"R",q:[q]},
      {id:"Return arm",parent:0,at:[L,0,0],axis:2,kind:"R",q:[relative]},
      {id:"Keyed disk",parent:1,at:[0,0,0],axis:2,kind:"R",q:[60]},
      {id:"Roller slide",parent:0,at:[L,0,0],axis:1,kind:"P",q:[sub(0,pistonM)]},
      {id:"Frame shoe",parent:-1,at:[0,0,0],axis:0,kind:"P",q:[shoeM]},
    ],
    bodies:[
      {id:"Cam",frame:2,shape:{kind:"cylinder",center:[f.eccentricM,0],radius:f.camRadiusM}},
      {id:"Roller",frame:3,shape:{kind:"cylinder",center:[0,0],radius:f.rollerRadiusM}},
      {id:"Shoe",frame:4,shape:{kind:"cylinder",center:[0,0],radius:f.shoeRadiusM}},
    ],
    seed:[],constraints:[],rows:[],pairs:[],excludeAdjacent:false,maxDepth:f.closingRadPerS[1]>f.chartMaxRadPerS?0:7,maxLeaves:128,
    guards:[row("Uncharted closing speed rad/s",{lash:3},"<=",f.chartMaxRadPerS)],
    hooks:{inflate:[],require:requireRows},
  }} as const;
  return {request,metrics};
}
export function sameM025(a:unknown,b:unknown):boolean {
  if(typeof a==="number")return Number.isFinite(a)&&a===b;
  if(a===null||typeof a==="string"||typeof a==="boolean")return a===b;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  if(Array.isArray(a)&&(keys.length!==a.length||a.length!==(b as unknown[]).length))return false;
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)
    &&sameM025((a as Record<string,unknown>)[k],(b as Record<string,unknown>)[k]));
}
type Tree={split:number;cut:number;left:Tree;right:Tree}|{inclusion:unknown};
type Summary={prefix:number;failure:string|null;verdict:string;verified:readonly Band[]|null;stop:string|null};
type Request=ReturnType<typeof m025Question>["request"];
interface Native {
  replay:(proof:unknown,question:Request)=>{status:"ok";summary:Summary}|{status:"rejected";reason:string};
  evaluate:(graph:Request["graph"],domain:Band[],unknowns:[])=>{expr:(expr:S)=>{v:Band}};
}
/** Re-derive only the certified prefix and the violating cell. No physical
 * force values are exported beyond a loss of capture or contact. The work
 * sum integrates interval lower and upper bounds, not sampled torque. */
export function checkM025Physics(f:M025Fixture,w:{proof:readonly Tree[];request:unknown},native:Native) {
  const {request,metrics}=m025Question(f);
  if(!sameM025(request,w.request))throw Error("different M025 assembly");
  const r=native.replay(w,request);
  if(r.status!=="ok")throw Error(r.reason);
  const {summary}=r, ranges:Band[]=[];
  function walk(t:Tree,a:number,b:number):void {
    if("split" in t){walk(t.left,a,t.cut);walk(t.right,t.cut,b);}
    else ranges.push([a,b]);
  }
  walk(w.proof[0]!,0,f.openDeg);
  let lo=0,hi=0;
  // Refine each checked leaf for work. Individual representable cuts are
  // shared exactly by both adjacent closed cells; never bridge a proof gap.
  const energyCells:Band[]=[];
  for(const [a,b] of ranges.slice(0,summary.prefix)){
    const n=Math.ceil((b-a)/4);
    let start=a;
    for(let i=1;i<=n;i++){
      const end=i===n?b:a+(b-a)*i/n;
      energyCells.push([start,end]);start=end;
    }
  }
  const cells=energyCells.map(deg=>{
    const {expr}=native.evaluate(request.graph,[deg],[]);
    const state=Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,expr(v).v])) as Record<keyof typeof metrics,Band>;
    const dW=mul(metrics.returnNm,{op:"rad",a:sub(deg[1],deg[0])});
    lo=expr(add(lo,dW)).v[0];hi=expr(add(hi,dW)).v[1];
    return {deg,state,workJ:expr(dW).v};
  });
  let failure:{id:string;deg:Band;value:Band}|null=null;
  if(summary.failure) {
    const row=request.graph.hooks.require.find(x=>x.id===summary.failure)!;
    for(const deg of ranges.slice(summary.prefix)){
      const v=native.evaluate(request.graph,[deg],[]).expr(row.value).v;
      if(row.relation===">"?v[1]<=row.limit:row.relation===">="?v[1]<row.limit:v[0]>row.limit) {
        failure={id:row.id,deg,value:v};break;
      }
    }
    if(!failure)throw Error("no M025 short witness");
  }
  const verdict:"met"|"short"|"not proven"=summary.verdict==="clear"?"met":failure?"short":"not proven";
  return {requested:[0,f.openDeg],verified:summary.verified?.[0]??null,verdict,
    stop:failure?.id??summary.stop,cells,failure,returnWorkJ:verdict==="met"?[lo,hi]:null};
}
