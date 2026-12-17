// SPDX-License-Identifier: Apache-2.0
/** Forge Bay 177. Authored questions only, no new geometric predicates.
 * Distances in m, angles in degrees. Time marks index the Bernstein segments.
 * The coloured surface details are context; these are the check solids. */
import type { Body3, GraphRequest, Joint3, Reading3, Scalar, Triple } from "../../packages/bim-lint/src/geometry/joint-graph-witness";
import type { TierFixture, TierObstacle } from "../../packages/bim-lint/src/geometry/tier-pave-witness";

export type Fixture = { swing: number; lag: number; drop: number };
export const presets: Record<string, Fixture> = {
  clear: { swing: 2, lag: .2, drop: 6800 },
  catch: { swing: 6, lag: .2, drop: 6800 },
  graze: { swing: 4.63, lag: .2, drop: 6800 },
  lag: { swing: 2, lag: 1.2, drop: 6800 }
};
export function valid(f: Fixture) {
  return f && Object.keys(f).sort().join() === "drop,lag,swing" &&
    [f.swing, f.lag, f.drop].every(Number.isFinite) &&
    f.swing >= 0 && f.swing <= 8 && f.lag >= 0 && f.lag <= 1.5 && f.drop >= 6300 && f.drop <= 6800;
}
export const stamps = [0,2,14,16] as const;
export const pick: Triple = [3,3,5.6], raised: Triple = [3,3,6.8], carried: Triple = [23,13,6.8];
export const release = (f:Fixture): Triple => [23,13,f.drop/1000];
export const intercept: Triple = [18,10.5,6.8]; // 3/4 of segment two; t = 11 s
export const mast: Triple = [23.43,9.48,3.9], rail: Triple = [7.5,10.6,4.8], bracket: Triple = [11.45,0,4.4];
export const head = 6.1;
const at = (id:string,min:Triple,max:Triple):TierObstacle => ({id,min,max});
export const columns = [0,6,12,18,24,30].flatMap(x=>[0,18].map(y=>at("column "+x+"/"+y,[x-.2,y-.2,0],[x+.2,y+.2,9])));
export const screw = at("M267 press + wheel",[24.62,12.22,0],[27.58,14.78,head]);
export const brake = at("M266 brake",[5,15.5,0],[8.6,17,3.6]);
export const forming = at("M265 forming press",[16.7,.4,0],[19,2.8,3.8]);
export const machines = [screw,brake,forming];
export const pillar = at("M098 mast",[23.21,9.26,0],[23.65,9.70,4.25]);
export const boom = [
  at("M098 boom",[18.9,9.32,3.68],[23.43,9.64,4.12]),
  at("M098 boom nose",[18.43,9.32,3.68],[18.9,9.64,4.12]),
];
// A 10 mm square inspection mark wholly inside the nose; not a protruding obstacle.
// A positive contact with this strict subsolid is a positive contact with the boom.
export const toe = at("M098 boom toe",[18.431,9.629,3.88],[18.441,9.639,3.92]);
const slab = at("slab",[-1,-1,-.2],[31,19,0]);
export const stands = [
  at("hearth",[1.4,1.4,0],[4.6,4.6,1.16]),
  at("transfer stand",[22.03,12.03,0],[23.97,13.97,.95]),
  at("die rack",[10.44,10.09,0],[12.48,11.11,1.6])
];
const neighbours = [...columns,...machines,...stands,slab];
const zero:Triple = [0,0,0];
const d = (d:number):Scalar => ({d});
const mul = (a:Scalar,b:Scalar):Scalar=>({op:"*",a,b});
const sub = (a:Scalar,b:Scalar):Scalar=>({op:"-",a,b});
const z = (frame:number):Scalar=>({op:"point",frame,point:zero,axis:2});
const joint = (id:string, parent:number, kind:Joint3["kind"], axis:Joint3["axis"], q:Scalar, pos:Triple=zero):Joint3 =>
  ({ id, parent, kind, axis, at:pos, q:[q] });
const row = (id:string,value:Scalar,relation:Reading3["relation"],limit:number):Reading3=>({id,value,relation,limit});
const wall = ({id,min:a,max:b}:TierObstacle):Body3=>({id,frame:-1,shape:{
  kind:"box",center:[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],
  half:[(b[0]-a[0])/2,(b[1]-a[1])/2,(b[2]-a[2])/2]
}});
const drive = (id:string,lo:number,hi:number)=>({id,range:[lo,hi] as const});
function request(drivers:ReturnType<typeof drive>[],joints:Joint3[],rows:Reading3[],nodes:readonly (readonly number[])[],bodies:Body3[]=[],inflation?:Scalar,depth=10):GraphRequest {
  return {
    graph:{drivers,joints,rows,seed:[],constraints:[],bodies,excludeAdjacent:false,
      pairs:bodies.slice(1).map((_,i)=>[0,i+1]),maxDepth:depth,maxLeaves:120,
      ...(inflation!==undefined?{hooks:{inflate:[{body:0,radius:inflation}],require:[]}}:{})},
    motion:{kind:"path",segments:nodes.slice(1).map((b,i)=>[nodes[i]!,b]),tube:drivers.map(()=>0)}
  };
}

function run(f:Fixture,kind:"travel"|"pick"|"drop"|"toe"|"head"):GraphRequest {
  const drivers=[drive("bridge",2,28),drive("trolley",2,16),drive("hook",.5,8)];
  const chain=[joint("bridge",-1,"P",0,d(0)),joint("trolley",0,"P",1,d(1)),joint("hook",1,"P",2,d(2))];
  const destination=release(f);
  if(kind==="head") return request(drivers,chain,[row("hook over head",sub(z(2),head),">=",.5)],[destination,destination],[],undefined,0);
  const pin=kind==="toe";
  // The 2 m bail can displace the upright load by at most 2L sin(theta/2)
  // in any direction. Inflation proves separation ONLY. For contact, ask the
  // exact kinematic question at a permitted angle and the normal (1,-2)/sqrt(5).
  if(pin){
    const x:Scalar={op:"/",a:mul(2,{op:"sin",a:f.swing}),b:{op:"sqrt",a:5}};
    chain.push(joint("swing X",2,"P",0,x),joint("swing Y",3,"P",1,mul(-2,x)),
      joint("bail rise",4,"P",2,mul(2,sub(1,{op:"cos",a:f.swing}))));
  }
  const ladle:Body3={id:"M096 ladle",frame:pin?5:2,shape:{kind:"cylinder",center:[0,0],radius:.8,height:[-3.8,-2]}};
  if(pin) return request(drivers,chain,[],[intercept,intercept],[ladle,wall(toe)],undefined,0);
  const nodes = kind==="travel" ? [pick,raised,carried,destination] : kind==="pick"?[pick,pick]:[destination,destination];
  const radius:Scalar=f.swing===0?0:mul(4,{op:"sin",a:f.swing/2});
  const pad:Scalar=kind==="travel"?radius:{op:"+",a:radius,b:.3};
  return request(drivers,chain,[],nodes,[ladle,...[...neighbours,pillar,...boom].map(wall)],pad,kind==="travel"?10:0);
}

export function questions(f:Fixture) {
  if(!valid(f)) throw Error("Outside the declared fixture");
  const mono:TierFixture={
    drivers:[{...drive("arc",0,100),unit:"deg"},{...drive("payout",2,5),unit:"m"}],
    joints:[
      {id:"curve",parent:-1,at:rail,kind:"R",axis:2,offset:0,terms:[{kind:"gear",teethIn:30,teethOut:30,sign:1,driver:0}]},
      {id:"fall",parent:0,at:[4,0,0],kind:"plumb",axis:2,offset:0,terms:[{kind:"rope",parts:2,driver:1}]}
    ],
    bodies:[{id:"die",frame:1,center:zero,half:[.35,.26,.22]}],
    obstacles:[...neighbours,pillar,...boom],
    requirements:[{id:"underside",measure:{kind:"position",frame:1,axis:2,point:[0,0,-.22]},relation:">",limit:2}],
    maxDepth:10,maxLeaves:128
  };
  const jib:TierFixture={
    drivers:[{...drive("ring",192,360),unit:"deg"},{...drive("roller",300,810),unit:"deg"},{...drive("payout",1.6,3.6),unit:"m"}],
    joints:[
      {id:"yaw",parent:-1,at:mast,kind:"R",axis:2,offset:0,terms:[{kind:"gear",teethIn:20,teethOut:40,sign:1,driver:0}]},
      {id:"trolley",parent:0,at:zero,kind:"P",axis:0,offset:0,terms:[{kind:"roll",driver:1,radius:.25}]},
      {id:"fall",parent:1,at:zero,kind:"plumb",axis:2,offset:0,terms:[{kind:"rope",parts:2,driver:2}]}
    ],
    bodies:[{id:"die",frame:2,center:zero,half:[.23,.23,.18]}],
    obstacles:[...neighbours,pillar],
    requirements:[{id:"slew low",measure:{kind:"joint",frame:0},relation:">=",limit:0},
      {id:"slew high",measure:{kind:"joint",frame:0},relation:"<=",limit:270},
      {id:"boom travel",measure:{kind:"joint",frame:1},relation:"<=",limit:5}],
    maxDepth:14,maxLeaves:250
  };
  const wallJib=request([drive("base",10,170),drive("elbow",-150,150),drive("fall",0,3)],
    [joint("inner",-1,"R",2,d(0),bracket),joint("outer",0,"R",2,d(1),[3,0,0]),
     joint("hoist",1,"plumb",2,d(2),[2.5,0,0])],
    [row("underside",sub(z(2),.2),">",1.5)],[[115,42,2.5],[75,0,1.5],[38,-24,2.3]],
    [{id:"blank",frame:2,shape:{kind:"box",center:zero,half:[.24,.24,.2]}},...[...neighbours,pillar,...boom].map(wall)]);
  const hydraulic=request([drive("lower",0,.45)],[joint("forming ram",-1,"P",2,mul(-1,d(0)),[17.85,1.6,1.52])],
    [row("above bed",z(0),">",1.05),row("stroke",d(0),"<=",.45)],[[0],[.42],[0]]);
  // Common stroke and differential are independent, both in m. In this
  // declared programme the right ram only lags. Delta is nonnegative.
  const brakeRun=request([drive("left",0,.2),drive("lag",0,.0015)],
    [joint("left",-1,"P",2,mul(-1,d(0)),[5.3,16.25,1.46]),
     joint("right",-1,"P",2,sub(d(1),d(0)),[8.3,16.25,1.46])],
    [row("tilt across 3 m",d(1),"<=",.0005)],[[0,0],[.2,f.lag/1000],[0,0]]);
  // Helical spindle rotates 3000 degrees for each metre of axial travel;
  // the nonrotating follower reads the spindle's z via the same chain.
  const spindle:Joint3={...joint("spindle",-1,"H",2,mul(3000,d(0)),[26.1,13.5,1.76]),lead:-.12};
  const screwRun=request([drive("stroke",0,.6)],[spindle,joint("guided ram",-1,"P",2,z(0),[26.1,13.5,0])],
    [row("nut reserve",sub(z(1),1.16),">",0)],[[0],[.56],[0]]);
  // Do not call numerical coincidence a contact proof. The die setting is
  // exact in stroke space. Check the resulting axial position to ±1 µm.
  const die=request([drive("stroke",0,.6)],[spindle,joint("guided ram",-1,"P",2,z(0),[26.1,13.5,0])],
    [row("die command",d(0),">=",.56),row("at die low",z(1),">=",1.199999),row("at die high",z(1),"<=",1.200001)],
    [[.56],[.56]],[],undefined,0);
  return { graph: {travel:run(f,"travel"),pick:run(f,"pick"),drop:run(f,"drop"),toe:run(f,"toe"),head:run(f,"head"),
          wallJib,hydraulic,brakeRun,screwRun,die}, tier:{mono,jib} };
}
