// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-import physical binding for the native zero-import joint-graph reader.
 * Synthetic free rigid plate. Metres, N, N·m, degrees. No prescribed pose.
 * The only motion input is a common pressure/tendon gain q. The two material
 * sites per finger stick to the plate unless a proof obligation fails.
 */
type B = readonly [number, number];
export interface M253Finger {
  gapM: number;
  areaPerPadM2: number;
  stiffnessNPerM: B;
  pressurePa: B;
  tendonPerPadN: B;
  muUpper: B;
  muLower: B;
}
export interface M253Fixture {
  command: B;
  left: M253Finger;
  right: M253Finger;
  halfWidthM: number;
  halfHeightM: number;
  padOffsetM: number;
  loadXN: B;
  loadYN: B;
  coupleNm: B;
  yawLimitDeg: number;
  strokeM: number;
  shelfTopM: number;
  maxDepth: number;
}
type E = number | { d: number } | { x: number } | { lash: number }
  | { op:"+"|"-"|"*"|"/"; a:E; b:E } | {op:"cos"|"sin"|"square"; a:E}
  | {op:"point"; frame:2; point:readonly [number,number,number]; axis:0|1};
const add=(a:E,b:E):E=>({op:"+",a,b}), sub=(a:E,b:E):E=>({op:"-",a,b});
const mul=(a:E,b:E):E=>({op:"*",a,b}), div=(a:E,b:E):E=>({op:"/",a,b});
const sq=(a:E):E=>({op:"square",a});
const inRange=(v:number,a:number,b:number)=>Number.isFinite(v)&&a<=v&&v<=b;
const band=(v:B,l:number,h:number)=>Array.isArray(v)&&v.length===2&&Object.keys(v).length===2&&
  inRange(v[0],l,h)&&inRange(v[1],v[0],h);
const keys=(v:object,names:string)=>!!v&&Object.keys(v).sort().join(" ")===names.split(" ").sort().join(" ");
function validFinger(v:M253Finger){
  return keys(v,"gapM areaPerPadM2 stiffnessNPerM pressurePa tendonPerPadN muUpper muLower")&&
    inRange(v.gapM,0,.1)&&inRange(v.areaPerPadM2,1e-8,.05)&&band(v.stiffnessNPerM,1,1e7)&&
    band(v.pressurePa,0,1e7)&&band(v.tendonPerPadN,0,1e5)&&band(v.muLower,0,4)&&band(v.muUpper,0,4);
}
function valid(f:M253Fixture){
  return keys(f,"command left right halfWidthM halfHeightM padOffsetM loadXN loadYN coupleNm yawLimitDeg strokeM shelfTopM maxDepth")&&
    validFinger(f.left)&&validFinger(f.right)&&band(f.command,0,1)&&inRange(f.halfWidthM,.001,.5)&&
    inRange(f.halfHeightM,.001,.5)&&inRange(f.padOffsetM,.0001,f.halfHeightM)&&
    band(f.loadXN,-1e4,1e4)&&band(f.loadYN,-1e4,1e4)&&band(f.coupleNm,-1e3,1e3)&&
    inRange(f.yawLimitDeg,0,30)&&inRange(f.strokeM,0,.5)&&inRange(f.shelfTopM,-1,0)&&
    Number.isInteger(f.maxDepth)&&inRange(f.maxDepth,0,6);
}
type Row={id:string; value:E; relation:">="|">"|"<="; limit:number};

/**
 * For side σ=±1, level τ=±1, r=(σa,τb), h=(σ(a+gap),τb):
 * pad force on plate = k(h−t−R r) − σ q (P A + tendon) eX.
 * Σ force=0 eliminates t exactly. The stiffness centroid is m eX in
 * plate coordinates; take moments there. Defining H as the ground span
 * between effective unloaded tips, and K=kL+kR, this gives
 *   T = (4a kL kR H/K + 2b² K − m Fx) sin θ + m Fy cos θ.
 * The G5 implicit root is the only source of yaw. The derivative is the
 * reduced torsional stiffness; translation stiffness is 2K in both axes.
 * Bounds enclosing zero on a sampled residual are NOT a root certificate.
 */
export function m253Question(f:M253Fixture){
  if(!valid(f))throw Error("invalid free-grasp fixture");
  const {halfWidthM:a,halfHeightM:h,padOffsetM:b,left:l,right:r}=f;
  const lash:B[]=[];
  const declare=(v:B):E=>({lash:lash.push(v)-1});
  const q:E={d:0}, yaw:E={x:0}, c:E={op:"cos",a:yaw},s:E={op:"sin",a:yaw};
  const kL=declare(l.stiffnessNPerM),kR=declare(r.stiffnessNPerM),K=add(kL,kR);
  const push=(p:M253Finger)=>add(mul(declare(p.pressurePa),p.areaPerPadM2),declare(p.tendonPerPadN));
  const fullL=push(l),fullR=push(r);
  const L=mul(q,fullL),R=mul(q,fullR),fx=declare(f.loadXN),fy=declare(f.loadYN),torque=declare(f.coupleNm);
  const m=div(mul(a,sub(kR,kL)),K);
  const span=sub(add(add(a,l.gapM),add(a,r.gapM)),add(div(L,kL),div(R,kR)));
  const C=add(div(mul(mul(4,a),mul(mul(kL,kR),span)),K),mul(2,mul(sq(b),K)));
  const A=sub(C,mul(m,fx)),B=mul(m,fy);
  const residual=sub(add(mul(A,s),mul(B,c)),torque);
  const restoring=sub(mul(A,c),mul(B,s));
  const asymmetry=add(sub(mul(kR,r.gapM),mul(kL,l.gapM)),mul(q,sub(fullL,fullR)));
  const x=add(div(add(asymmetry,div(fx,2)),K),mul(m,sub(1,c)));
  const y=sub(div(fy,mul(2,K)),mul(m,s));
  const row=(id:string,value:E,relation:Row["relation"],limit=0):Row=>({id,value,relation,limit});
  const guards=[row("stable angular branch Nm/rad",restoring,">"),
    row("chart lower deg",yaw,">=",-30),row("chart upper deg",yaw,"<=",30)];
  const required=[row("negative yaw stop deg",yaw,">=",-f.yawLimitDeg),row("positive yaw stop deg",yaw,"<=",f.yawLimitDeg)];
  const pads=([-1,1] as const).flatMap(side=>([1,-1] as const).map(level=>{
    const finger=side===1?r:l, k=side===1?kR:kL, drive=side===1?R:L;
    const id=(side===1?"right":"left")+(level===1?" upper":" lower");
    const mu=declare(level===1?finger.muUpper:finger.muLower);
    const point=(axis:0|1):E=>({op:"point",frame:2,axis,point:[side*a,level*b,0]});
    const px=point(0),py=point(1);
    const dx=sub(mul(side,add(a,finger.gapM)),px),dy=sub(level*b,py);
    const forceX=sub(mul(k,dx),mul(side,drive)),forceY=mul(k,dy);
    const normal=mul(-side,add(mul(c,forceX),mul(s,forceY)));
    const shear=sub(mul(c,forceY),mul(s,forceX));
    const cone=mul(mu,normal), stroke2=add(sq(dx),sq(dy));
    required.push(row(id+" normal N",normal,">"),row(id+" stroke reserve m²",sub(sq(f.strokeM),stroke2),">="),
      row(id+" slip + N",sub(cone,shear),">"),row(id+" slip − N",add(cone,shear),">"));
    return {id,px,py,forceX,forceY,normal,shear,stroke2,cone};
  }));
  const request={
    graph:{
      drivers:[{id:"common pressure and tendon command",range:f.command}],
      joints:[
        {id:"free translation X",kind:"P",axis:0,at:[0,0,0],parent:-1,q:[x]},
        {id:"free translation Y",kind:"P",axis:1,at:[0,0,0],parent:0,q:[y]},
        {id:"free yaw",kind:"R",axis:2,at:[0,0,0],parent:1,q:[yaw]},
        {id:"shelf top",kind:"fixed",axis:2,at:[0,f.shelfTopM,0],parent:-1,q:[]},
      ],
      seed:[[-30,30]],constraints:[{kind:"zero",value:residual}],lash,
      rows:[],guards,hooks:{require:required,inflate:[]},
      bodies:[
        {id:"plate",frame:2,shape:{kind:"box",center:[0,0,0],half:[a,h,.005]}},
        {id:"shelf",frame:3,shape:{kind:"box",center:[0,-.005,0],half:[.6,.005,.05]}},
      ],
      pairs:[[0,1]],excludeAdjacent:false,maxDepth:f.maxDepth,maxLeaves:64,
    },motion:{kind:"box"},
  } as const;
  return {request,metrics:{x,y,yaw,restoring,L,R,fx,fy,torque},pads};
}

/** Strict wire equality, including dense tuple lengths and finite claims. */
export function equalM253(a:unknown,b:unknown):boolean{
  if(typeof a==="number")return Number.isFinite(a)&&a===b;
  if(a===null||typeof a==="boolean"||typeof a==="string")return a===b;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  if(Array.isArray(a)&&(a.length!==Object.keys(a).length||a.length!==(b as unknown[]).length))return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&
    equalM253((a as Record<string,unknown>)[k],(b as Record<string,unknown>)[k]));
}

/**
 * Independent necessary check of the unreduced static equations. Sum every
 * actual pad force and its moment about the *plate centre*, not the stiffness
 * centre used in the reduced yaw equation. A contradiction rejects the cell;
 * a pass never replaces the mandatory G5 root and inequalities.
 */
export function checkM253Balance(cell:{
  values:{x:B;y:B;fx:B;fy:B;torque:B};
  contacts:{xM:B;yM:B;xN:B;yN:B}[];
}):boolean{
  const widen=(v:number)=>Math.abs(v)*Number.EPSILON+Number.MIN_VALUE;
  const out=(a:number,b:number):B=>[a-widen(a),b+widen(b)];
  const plus=(a:B,b:B)=>out(a[0]+b[0],a[1]+b[1]);
  const minus=(a:B,b:B)=>out(a[0]-b[1],a[1]-b[0]);
  const times=(a:B,b:B)=>{
    const corners=a.flatMap(x=>b.map(y=>x*y));
    return out(Math.min(...corners),Math.max(...corners));
  };
  const {x,y}=cell.values;
  let {fx,fy,torque}=cell.values;
  for(const p of cell.contacts){
    fx=plus(fx,p.xN);fy=plus(fy,p.yN);
    torque=plus(torque,minus(times(minus(p.xM,x),p.yN),times(minus(p.yM,y),p.xN)));
  }
  return cell.contacts.length===4&&[fx,fy,torque].every(([lo,hi])=>Number.isFinite(lo)&&Number.isFinite(hi)&&lo<=0&&hi>=0);
}
