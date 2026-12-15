// SPDX-License-Identifier: Apache-2.0
/** M075 zero-import mechanics reader. The public reader additionally invokes
 * the native zero-import /3 checker on exactly this finite cam question.
 * Synthetic rotating-frame statics, not a lift rating or stopping model. */
type Band = readonly [number, number];
export interface CatchInput {
  /** Shaft speed window. Below the low edge the sleeve must stay home;
   * at the upper edge every section must permit positive forward effort. */
  windowRadS: Band;
  preloadN: Band;
  springNPerMm: Band;
  padNPerMm: Band;
  muMilli: Band;
  gapQuarters: number;
}
export interface CatchKnot {
  strokeMm: number;
  radiusMm: number;
  compressionQuarters: number;
  normalN: Band;
  /** Forward Coulomb drag plus ramp reaction, referred to the sleeve. */
  reflectedN4000: Band;
  driveReserveN4000: Band;
}
export type CatchGrade = "met" | "short" | "not proven";
export interface CatchProof {
  knots: CatchKnot[];
  cells: {strokeMm: Band; reserveN4000: Band}[];
  homeReserveN4000: Band;
  /** Threshold enclosures in whole rad/s, not a guaranteed trip time. */
  onsetRadS: Band;
  fullStrokeRadS: Band;
  lockReserveN4000: Band;
  outcome: {
    verdict: CatchGrade;
    reason: string | null;
    atMm: number | null;
    /** No kinetic energy, elapsed time or braking distance inference. */
    stoppingDistance: "not proven";
  };
}
const integer = (v:number, l:number, h:number) => Number.isSafeInteger(v) && v>=l && v<=h;
const band = (b: Band, l:number,h:number) => Array.isArray(b) && b.length===2 &&
  integer(b[0],l,h) && integer(b[1],b[0],h);
export function validCatch(f: CatchInput) {
  return !!f && Object.keys(f).length===6 && band(f.windowRadS,1,120) && f.windowRadS[0]<f.windowRadS[1]
    && band(f.preloadN,1,100) && band(f.springNPerMm,1,20) && band(f.padNPerMm,1,300)
    && band(f.muMilli,0,1000) && integer(f.gapQuarters,1,7);
}

type Expr = number | {lash:number} | {d:number} | {op:"+"|"-"|"*"|"/";a:Expr;b:Expr}
  | {op:"cam";driver:0;knots:readonly (readonly [number,number,number])[]; at?:number};
const op = (op:"+"|"-"|"*"|"/",a:Expr,b:Expr):Expr => ({op,a,b});
const mul = (a:Expr,b:Expr) => op("*",a,b);
const add = (a:Expr,b:Expr) => op("+",a,b);
const sub = (a:Expr,b:Expr) => op("-",a,b);
const metres = (x:Expr) => op("/",x,1000);

/** The pin follows a 1:1 affine slot (Hermite slopes both 1); the captive
 * wedge rises with the sleeve and runs laterally 1:4. Split at first touch.
 * Hook tests at both ends suffice on EACH affine force segment, not just
 * at the two ends of travel. Independent mechanics replay checks the cells. */
export function catchQuestion(f:CatchInput) {
  const g=f.gapQuarters, [lo,hi]=f.windowRadS;
  const q={op:"cam",driver:0,knots:[[0,0,1],[g,g,1],[8,8,1]]} as const;
  const spring=(x:Expr)=>add({lash:0},mul({lash:1},x));
  const mu=op("/",{lash:3},1000);
  const normal=(x:Expr)=>mul({lash:2},mul(.25,sub(x,g)));
  const at8={...q,at:8};
  const positive=(id:string,value:Expr)=>({id,value,relation:">",limit:0} as const);
  return {motion:{kind:"box"},graph:{
    drivers:[{id:"pin stroke mm",range:[0,8]},{id:"rotor azimuth",range:[0,360]}],
    joints:[
      {id:"shaft",parent:-1,kind:"R",axis:1,at:[0,0,0],q:[{d:1}]},
      {id:"positive slider",parent:0,kind:"P",axis:0,at:[0,0,0],q:[metres(add(40,{d:0}))]},
      {id:"opposed slider",parent:0,kind:"P",axis:0,at:[0,0,0],q:[metres(sub(-40,{d:0}))]},
      {id:"collector",parent:0,kind:"P",axis:1,at:[0,0,0],q:[metres(q)]},
      {id:"thrust collar",parent:-1,kind:"P",axis:1,at:[0,0,0],q:[metres(q)]},
      {id:"guided wedge",parent:4,kind:"P",axis:0,at:[0,0,0],q:[metres(mul(.25,q))]},
      {id:"rail face",parent:-1,kind:"P",axis:0,at:[0,0,0],q:[metres(.25*g)]},
    ],
    seed:[],constraints:[],bodies:[],pairs:[],excludeAdjacent:false,
    lash:[f.preloadN,f.springNPerMm,f.padNPerMm,f.muMilli],
    rows:[
      {id:"captured pin start mm",value:q,relation:">",limit:-1},
      {id:"captured pin end mm",value:q,relation:"<=",limit:9},
      {id:"transverse shoe slot mm",value:mul(.25,q),relation:"<=",limit:3},
    ],
    hooks:{inflate:[],require:[
      positive("home restraint N",sub(spring(0),op("/",40*lo*lo,1000))),
      ...[0,g,8].map(at=>{
        const x={...q,at}, centrifugal=op("/",mul(hi*hi,add(40,x)),1000);
        const back=at===0?0:mul(normal(x),add(.25,mu));
        return positive("forward reserve N at "+at,sub(centrifugal,add(spring(x),back)));
      }),
      {id:"retain unloaded shaft N",value:sub(mul(normal(at8),sub(mu,.25)),spring(at8)),relation:">=",limit:0},
    ]},
    maxDepth:1,maxLeaves:2,
  }} as const;
}
function same(x:unknown,y:unknown):boolean {
  if(x===y)return true;
  if(!x||!y||typeof x!=="object"||typeof y!=="object"||Array.isArray(x)!==Array.isArray(y))return false;
  const a=x as Record<string,unknown>, b=y as Record<string,unknown>;
  return (!Array.isArray(x)||x.length===(y as unknown[]).length) &&
    Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
const hull=(v:number[]):Band=>[Math.min(...v),Math.max(...v)];

/** Reconstruct by summing the two flyweight contributions and resolving the
 * rail reaction along the (1,4) guide tangent. Enumerate all 16 multiaffine
 * corners. Integer force units are 1/4000 N. All products are below 2^32. */
function inspect(f:CatchInput,p:CatchProof,native:string):boolean {
  const g=f.gapQuarters, [low,high]=f.windowRadS;
  const states: {normal4:number; back:number; reserve:number; home:number; lock:number;
    sufficient:(w:number)=>boolean; necessary:(w:number)=>boolean}[][]=[];
  for(const preload of f.preloadN)for(const k of f.springNPerMm)
    for(const pad of f.padNPerMm)for(const mu of f.muMilli) {
      states.push([0,g,8].map(x=>{
        const normal4=pad*Math.max(0,x-g);
        const spring=4000*(preload+k*x);
        const normalPart=250*normal4, tangentPart=mu*normal4;
        const demand=spring+normalPart+tangentPart;
        const drive=(w:number)=>2*(40+x)*w*w*2;
        return {normal4, back:normalPart+tangentPart, reserve:drive(high)-demand,
          home:demand-drive(low), lock:tangentPart-spring-normalPart,
          sufficient:(w:number)=>drive(w)>=demand, necessary:(w:number)=>drive(w)<=demand};
      }));
    }
  const knots=[0,g,8].map((x,j)=>{
    const a=states.map(s=>s[j]!);
    return {strokeMm:x,radiusMm:40+x,compressionQuarters:j===2?8-g:0,
      normalN:hull(a.map(t=>t.normal4/4)),reflectedN4000:hull(a.map(t=>t.back)),
      driveReserveN4000:hull(a.map(t=>t.reserve))};
  });
  const cells=knots.slice(1).map((r,i)=>({strokeMm:[knots[i]!.strokeMm,r.strokeMm],
    reserveN4000:hull([...knots[i]!.driveReserveN4000,...r.driveReserveN4000])}));
  const home=hull(states.map(s=>s[0]!.home)), lock=hull(states.map(s=>s[2]!.lock));
  // Verify an outward WHOLE-rad/s enclosure by testing the supplied integers
  // and their neighbours. The threshold is the maximum over all knots.
  function threshold(b:Band,n:number) {
    if(!band(b,0,512))return false;
    const below=(w:number)=>states.every(s=>s.slice(0,n).some(v=>v.necessary(w)));
    const above=(w:number)=>states.every(s=>s.slice(0,n).every(v=>v.sufficient(w)));
    return below(b[0])&&!below(b[0]+1)&&above(b[1])&&!above(b[1]-1);
  }
  if(!threshold(p.onsetRadS,1)||!threshold(p.fullStrokeRadS,3))return false;
  let verdict:CatchGrade="met", reason:string|null=null, atMm:number|null=null;
  for(const gate of [{a:home,x:0,name:"home restraint",strict:true},
    ...knots.map(k=>({a:k.driveReserveN4000,x:k.strokeMm,name:"forward effort",strict:true})),
    {a:lock,x:8,name:"retention",strict:false}]) {
    if(gate.strict?gate.a[0]>0:gate.a[0]>=0)continue;
    verdict=(gate.strict?gate.a[1]<=0:gate.a[1]<0)?"short":"not proven";
    reason=gate.name; atMm=gate.x; break;
  }
  if(verdict==="met"&&native!=="clear"){verdict="not proven";reason="graph bounds";}
  return same(p,{knots,cells,homeReserveN4000:home,lockReserveN4000:lock,
    onsetRadS:p.onsetRadS,fullStrokeRadS:p.fullStrokeRadS,
    outcome:{verdict,reason,atMm,stoppingDistance:"not proven"}});
}

export function checkCatchMechanics(value:unknown,expected?:CatchInput):boolean {
  try{
    const w=value as {model:string;fixture:CatchInput;proof:CatchProof;native:{request:unknown;summary:{verdict:string}}};
    return w.model==="r25-m075/v1"&&Object.keys(w).length===4&&validCatch(w.fixture)&&
      (!expected||same(w.fixture,expected))&&same(catchQuestion(w.fixture),w.native.request)&&
      inspect(w.fixture,w.proof,w.native.summary.verdict);
  }catch{return false;}
}
