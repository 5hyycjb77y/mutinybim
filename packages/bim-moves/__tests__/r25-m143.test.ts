// SPDX-License-Identifier: Apache-2.0
import {canonicalJson,sha256HexOf} from "@permitzip/bim-kernel";
import {proveYard143 as solve,yard143 as f,type Yard143,type YardReceipt143} from "../src/geometry/r25-m143";
import {readYard143 as read} from "../src/geometry/r25-m143-witness";

function post(x:number,y:number):Yard143{
  return {...f,posts:[{id:"bollard",rect:[x-20,x+20,y-20,y+20]}]};
}
function trial(data:Yard143){
  const result=JSON.parse(JSON.stringify(solve(data))) as YardReceipt143;
  expect(read(result)).toBe(true);
  return result;
}
const free=trial(f),clip=trial(post(-680,-200)),kiss=trial(post(-825,175));
const tight=trial({...f,maxDiameterMm:5322});
const arch=(q:number):Yard143=>({...f,legs:[{ms:1000,mrad:[0,q,0],mmPerSec:[120,-500,0]}]});
const high=trial(arch(1202));
const partial=trial({...f,budget:65});
test("four changing-speed legs and signed reversal carry both axles through every knot",()=>{
  expect(free.obstacles).toMatchObject({clearMs:[0,6000],verdict:"Clear",hit:null});
  expect(free.travel.knots).toHaveLength(4);
  expect(free.travel.turning).toMatchObject({status:"met",minimumMm:[5322,5323],rearInwardMm:[92,93]});
  expect(free.travel.knots[3]!.rearMm[1]![0]).toBeGreaterThan(400);
});
test("both ends clear; a rear corner sweeps the bollard before the front reaches it",()=>{
  expect(clip.obstacles).toMatchObject({verdict:"Blocked",hit:{ms:234.375,body:"rear",pointMm:[-680,-200]},clearMs:[0,140.625]});
  expect(trial(post(500,200)).obstacles.hit?.body).toBe("front");
});
test("a grazing post proves neither strict penetration nor separation",()=>{
  expect(kiss.obstacles).toMatchObject({verdict:"Not proven",stop:"unresolved-overlap",clearMs:null});
});
test("circle matters independently of route clearance, both signs include unequal side widths",()=>{
  expect(tight.travel.turning.status).toBe("short");
  expect(tight.obstacles.verdict).toBe("Clear");
  const c=trial({...f,maxDiameterMm:5323,front:[140,950,-550,150]}).travel.turning;
  expect(c.leftMm[0]).toBeGreaterThan(c.rightMm[1]);expect(c.status).toBe("met");
});
test("interior hinge peak, not Bernstein control hull; exact equality admitted",()=>{
  expect(high.travel.hinge.status).toBe("short");
  expect(high.obstacles.stop).toBe("hinge-stop");
  expect(trial(arch(1200)).travel.hinge.status).toBe("met");
  expect(trial(arch(-1202)).travel.hinge.status).toBe("short");
});
test("discontinuous angle is not stop-to-steer",()=>{
  expect(trial({...f,legs:[f.legs[0]!,f.legs[3]!]}).obstacles).toMatchObject({stop:"hinge-jump",clearMs:null});
});
test("limited integration cannot earn a full clear",()=>{
  expect(partial.obstacles).toMatchObject({stop:"budget",clearMs:[0,1531.25],verdict:"Not proven"});
  expect(trial({...f,budget:0}).obstacles.clearMs).toBeNull();
});
test("steady steering benchmark: independent rigid circular orbit and wall-to-wall corner norm",()=>{
  for(const dir of [-1,1]){
    const t=trial({...f,posts:[],legs:[{ms:3000,mrad:[600*dir,600*dir,600*dir],mmPerSec:[800,800,800]}]});
    const rf=(900+600*Math.cos(.6))/Math.sin(.6),rr=(600+900*Math.cos(.6))/Math.sin(.6);
    const yaw=dir*2400/rf,psi=yaw-dir*.6;
    const pick=(r:readonly number[],v:number)=>{expect(r[0]).toBeLessThanOrEqual(v);expect(r[1]).toBeGreaterThanOrEqual(v);};
    const pose=t.travel.knots[0]!;
    pick(pose.frontMm[0]!,dir*rf*Math.sin(yaw));pick(pose.frontMm[1]!,dir*rf*(1-Math.cos(yaw)));
    pick(pose.rearMm[0]!,dir*rr*Math.sin(psi));pick(pose.rearMm[1]!,dir*(rf-rr*Math.cos(psi)));
    pick(t.travel.turning.minimumMm,2*Math.max(Math.hypot(460,rf+150),Math.hypot(740,rr+155)));
    pick(t.travel.turning.rearInwardMm,rf-rr);
  }
});
test("stationary front, equal spans: θ = tan(γ/2) and rear-inward offset exactly zero",()=>{
  const t=trial({...f,posts:[],rearMm:600,legs:[{ms:1200,mrad:[0,110,600],mmPerSec:[0,0,0]}]});
  const z=t.travel.knots[0]!.yawMrad;
  expect(z[0]).toBeLessThanOrEqual(1000*Math.tan(.3));expect(z[1]).toBeGreaterThanOrEqual(1000*Math.tan(.3));
  expect(t.travel.turning.rearInwardMm).toEqual([0,0]);
});
test("refuse malformed, outside domain, oversized and duplicate inputs",()=>{
  expect(()=>solve({...f,limitMrad:1201})).toThrow();
  expect(()=>solve({...f,legs:Array(17).fill(f.legs[0])})).toThrow();
  expect(()=>solve({...f,posts:[...f.posts,...f.posts]})).toThrow();
  for(const v of [null,{},false,[],{...free,other:true}])expect(read(v)).toBe(false);
});

// Recompute all four seals independently. Digest mismatches cannot explain these failures.
const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
function reseal(w:YardReceipt143){
  const {schema,kind,assumptions,travel,obstacles}=w;
  const {knots:_knots,turning,...rest}=travel,{hit,...ob}=obstacles;
  const head={schema,kind,assumptions,travelDigest:sha({...rest,turning:turning.status}),
    obstacleDigest:sha({...ob,hit:hit?[hit.body,hit.post]:null})};
  return {...head,travel,obstacles,digest:sha(head),storedDigest:sha({...head,travel,obstacles})};
}
type Edit=[string,YardReceipt143,(w:YardReceipt143)=>void];
const edits:Edit[]=[
  ["yaw carried through reversal",free,w=>{w.travel.knots[3]!.yawMrad=[0,1];}],
  ["rear on front trace",free,w=>{w.travel.knots[2]!.rearMm=w.travel.knots[2]!.frontMm;}],
  ["wrong span",free,w=>{Object.assign(w.travel.input,{rearMm:640});}],
  ["omit reverse",free,w=>{Object.assign(w.travel.input.legs[3]!,{mmPerSec:[0,600,450]});}],
  ["change steering",free,w=>{Object.assign(w.travel.input.legs[0]!,{mrad:[0,0,600]});}],
  ["jump hidden",free,w=>{Object.assign(w.travel.input.legs[1]!,{mrad:[0,600,600]});}],
  ["duration",free,w=>{Object.assign(w.travel.input.legs[2]!,{ms:1600});}],
  ["hinge stop ignored",high,w=>{w.travel.hinge.status="met";}],
  ["peak at endpoint",high,w=>{w.travel.hinge.peak!.uNum=0;}],
  ["wider body",free,w=>{Object.assign(w.travel.input,{rear:[-1160,-160,-900,155]});}],
  ["false circle pass",tight,w=>{w.travel.turning.status="met";}],
  ["omit corners",free,w=>{w.travel.turning.minimumMm=[4900,4901];}],
  ["offtrack sign",free,w=>{w.travel.turning.rearInwardMm=[-93,-92];}],
  ["assume a looser requirement",free,w=>{Object.assign(w.travel.input,{maxDiameterMm:5000});}],
  ["rear becomes front",clip,w=>{Object.assign(w.obstacles.hit!,{body:"front"});}],
  ["wrong time",clip,w=>{Object.assign(w.obstacles.hit!,{ms:0});}],
  ["wrong post",clip,w=>{Object.assign(w.obstacles.hit!,{post:"post-2"});}],
  ["outside point",clip,w=>{Object.assign(w.obstacles.hit!,{pointMm:[10,20]});}],
  ["hidden post",free,w=>{w.obstacles.items=clip.obstacles.items;}],
  ["gap promoted",kiss,w=>{w.obstacles=free.obstacles;w.obstacles={...w.obstacles,items:kiss.obstacles.items};}],
  ["prefix too long",clip,w=>{w.obstacles.clearMs=[0,200];}],
  ["budget skipped",partial,w=>{w.obstacles=free.obstacles;}],
];
test.each(edits)("reject re-sealed: %s",(_,receipt,edit)=>{
  const w=structuredClone(receipt);expect(reseal(w)).toEqual(w);
  edit(w);expect(read(reseal(w))).toBe(false);
});
