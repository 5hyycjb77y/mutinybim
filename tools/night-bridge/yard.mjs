// SPDX-License-Identifier: Apache-2.0
// Scene declarations, not a new clearance engine. X across, Y up-channel, Z up.
// Positions in metres, the clock in seconds after 02:00:00, angles in degrees.
import {idealBasculeGraph} from '../../packages/bim-lint/src/geometry/loaded-handover-bascule.ts';

export const END = 680;
export const ship = {x: 2.25, bow: 14, stern: 18, mast: 32, beam: 8};
export const sites = [
  {id:'M174', name:'Rolling lift', place:'Breakwater', y:90,  start:45, end:85,  stroke:80, unit:'°', gate:3.25, device:'Pitch on rack'},
  {id:'M178', name:'Tower lift',   place:'Freight line', y:210, start:70, end:110, stroke:35, unit:' m', gate:4, device:'Tower skew'},
  {id:'M176', name:'Centre swing', place:'Old road', y:330, start:130, end:170, stroke:90, unit:'°', gate:23, device:'Fender clearance', cx:-8, sense:1},
  {id:'M177', name:'Rim swing',    place:'Canal mouth', y:450, start:215, end:255, stroke:90, unit:'°', gate:23, device:'Fender clearance', cx:12, sense:-1},
  {id:'M179', name:'Retractor',    place:'Basin walk', y:570, start:290, end:325, stroke:30, unit:' m', gate:2, device:'Fairway edge'},
];
export const runs = {
  met:      {depart:40,speed:1500,skew:20},
  early:    {depart:0, speed:1500,skew:20},
  boundary: {depart:40,speed:1500,skew:40},
};
export function valid(f){
  const n=(k,lo,hi,step)=>Number.isInteger(f[k])&&f[k]>=lo&&f[k]<=hi&&f[k]%step===0;
  return f&&Object.keys(f).sort().join(',')==='depart,skew,speed'&&n('depart',0,60,1)&&n('speed',1000,2000,125)&&n('skew',0,80,1);
}
export const toothCoupon = {endDeg:30, weightN:[950,1000], eccentricMm:100, faceMm:36, missing:-1, budget:6};
export const rack = {endDeg:80,radiusM:6,rackM:9,toothSectorDeg:85,weightN:[95000,100000],upliftN:[10000,12000]};
export const progress = (site,t)=>Math.max(0,Math.min(1,(t-site.start)/(site.end-site.start)));
export const mastY = (f,t)=>Math.max(0,t-f.depart)*(f.speed/1000);
export const eventTime = (site,f)=>f.depart + site.y/(f.speed/1000);
export const fenders = [-18.5,18.5].flatMap(x=>[-25,25].map(y=>[x,y]));

const driver={d:0}, rise={d:1}, elapsed={d:2};
const plus=(a,b)=>({op:'+',a,b}), mul=(a,b)=>({op:'*',a,b}), sub=(a,b)=>({op:'-',a,b});
const deg=a=>({op:'rad',a}), quotient=(a,b)=>({op:'/',a,b});
const turn=(id,parent,at,axis,q)=>({id,parent,kind:'R',at,axis,q:[q]});
const slide=(id,parent,at,axis,q)=>({id,parent,kind:'P',at,axis,q:[q]});
const box=(id,frame,center,half,envelopeOnly=false)=>({id,frame,shape:{kind:'box',center,half},envelopeOnly});
const limit=(id,value,relation,limit)=>({id,value,relation,limit});
const origin=[0,0,0];
const baseGraph=(drivers,extra={})=>({
  drivers, joints:[], seed:[], constraints:[], rows:[], bodies:[], pairs:[],
  excludeAdjacent:false,maxDepth:10,maxLeaves:128,...extra,
});
const sweep=(name,end,extra,lo=0)=>({
  graph:baseGraph([{id:name,range:[lo,end]}],extra),motion:{kind:'box'},
});

// Driver 0 is the wall clock, driver 1 the bridge opening and driver 2 the
// elapsed sailing time. The path is piecewise linear with all break points
// present. Declared departure is a dwell, not negative ship travel.
function passage(s,f,at){
  const fixed = at !== undefined, knots = fixed ? [at] : [...new Set([0,f.depart,s.start,s.end,END])].sort((a,b)=>a-b);
  const p=knots.map(t=>[t, t<=s.start ? 0 : t>=s.end ? s.stroke : (t-s.start)*s.stroke/(s.end-s.start),Math.max(0,t-f.depart)]);
  const drivers=['clock-s','opening','underway-s'].map((id,i)=>({id,range:[p[0][i],p.at(-1)[i]]}));
  const motion=fixed?{kind:'box'}:{kind:'path',tube:[0,0,0],segments:p.slice(1).map((q,i)=>[p[i],q])};
  const joints=[slide('vessel',-1,[ship.x,0,0],1,mul(elapsed,f.speed/1000))];
  const bodies=[
    box('mast',0,[0,0,17.5],[.36,.36,14.5]),
    box('hull',0,[0,-2,1.1],[4,16,2.1],true),
    box('wheelhouse',0,[0,-9,5],[3.6,5,2],true),
  ];
  const b=[0,s.y,10];
  if(s.id==='M174'){
    // The left-hand rack mirrors the ideal bascule's positive-X coordinate.
    joints.push(slide('rolling-axle',-1,[-20,s.y,10],0,mul(-rack.radiusM,deg(rise))),
      turn('leaf',1,origin,1,mul(-1,rise)));
    // The tip girder is a real box in the scene. Open trusses and the ship
    // superstructure only bound their contents; their overlap cannot prove contact.
    bodies.push(box('tip-girder',2,[29.5,0,.5],[.5,3.25,1.5]),
      box('truss-bound',2,[14.5,0,.5],[14.5,3.25,1.5],true));
  }else if(s.id==='M178'){
    // One tower can rise up to 80 mm more than the other. This conservative
    // moving envelope contains the deck and railing throughout that spread.
    joints.push(slide('rail-lift',-1,b,2,rise));
    bodies.push(box('rail-bound',1,[0,0,1.1],[25.1,4,2.2],true));
  }else if(s.id==='M176'||s.id==='M177'){
    joints.push(turn('swing',-1,[s.cx,s.y,10],2,mul(s.sense,rise)));
    bodies.push(box('swing-bound',1,[0,0,.5],[22.5,3,1.5],true));
  }else{
    joints.push(slide('thrust',-1,b,0,mul(-1,rise)));
    bodies.push(box('walk-bound',1,[-2.5,0,.5],[12.5,2,1.5],true));
  }
  const pairs=bodies.slice(3).flatMap((_,i)=>[[3+i,0],[3+i,1],[3+i,2]]);
  return {motion,graph:baseGraph(drivers,{joints,bodies,pairs})};
}

// Positive lead distance is equivalent to reaching the stop strictly before
// the bow crosses our declared lane gate; this is NOT a contact criterion.
export const leadMm = (s,f)=>(s.y-s.gate-ship.bow)*1000 - (s.end-f.depart)*f.speed;
function arrival(s,f){
  // Integer millimetres are exact here; no rounding an equality into a pass.
  return sweep('open-stop-s',s.end,{rows:[
    limit('bow-lead-mm',sub((s.y-s.gate-ship.bow)*1000,mul(sub(driver,f.depart),f.speed)),'>',0),
  ]},s.end);
}

function mechanism(s,f){
  if(s.id==='M174') return idealBasculeGraph(rack);
  if(s.id==='M178'){
    // A declared perfectly taut, equal-radius return. No rope stretch,
    // load rating or dynamic balance. Skew controls an adverse extra rise.
    const skewMm=mul(quotient(driver,35),f.skew), right=plus(driver,quotient(skewMm,1000));
    const drive=quotient(driver,mul(1.5,deg(1)));
    return sweep('left-lift-m',35,{
      joints:[
        slide('west-head',-1,[-25,s.y,10],2,driver), slide('east-head',-1,[25,s.y,10],2,right),
        slide('west-weight',-1,[-28,s.y,43],2,mul(-1,driver)),slide('east-weight',-1,[28,s.y,43],2,mul(-1,right)),
        turn('shaft-west',-1,[-25,s.y,51],1,drive),turn('shaft-east',-1,[25,s.y,51],1,drive),
        turn('return',-1,[26.5,s.y,50],1,{x:0}),
      ],
      seed:[[-1,1]],constraints:[{kind:'gear',input:drive,output:{x:0},factor:-1}],
      rows:[
        limit('crosshead-skew-mm',skewMm,'<=',40),
        limit('timing-loop-m',{op:'sheaves',span:50,radius:1.5,tension:[100,130]},'<=',110),
      ],
      maxDepth:8,
    });
  }
  if(s.id==='M176'||s.id==='M177'){
    const r=s.id==='M176'?1.5:3.5;
    return sweep('swing-deg',90,{
      joints:[
        turn('deck',-1,[s.cx,s.y,10],2,mul(s.sense,driver)),
        turn('pinion',-1,[s.cx+r,s.y,7],2,{x:0}),slide('pitch-arc',-1,origin,0,{x:1}),
      ],
      seed:[[-1,1],[-.01,.01]],constraints:[
        {kind:'gear',input:mul(s.sense,driver),output:{x:0},factor:-6},
        {kind:'roll',input:mul(s.sense,driver),output:{x:1},factor:r},
      ],
      bodies:[box('deck-bound',0,[0,0,.5],[22.5,3,1.5],true),
        ...fenders.map(([x,dy],i)=>box('dolphin-'+i,-1,[x,s.y+dy,5.5],[1,1,6]))],
      pairs:fenders.map((_,i)=>[0,i+1]),
    });
  }
  return sweep('draw-m',30,{
    joints:[
      slide('walking-deck',-1,[0,s.y,10],0,mul(-1,driver)),
      turn('pinion',-1,[-17,s.y,9],1,{x:0}),turn('motor',-1,[-17,s.y,8],1,{x:1}),
    ],
    seed:[[-1,1],[-1,1]],constraints:[
      {kind:'roll',input:{x:0},output:driver,factor:.5},{kind:'gear',input:{x:0},output:{x:1},factor:-3},
    ],
    // The right edge at the open stop is X = 10 - 30 m. Check the actual
    // endpoint in a separate graph, not at every point of the draw.
  });
}

export function declarations(f){
  if(!valid(f)) throw Error('outside the synthetic sailing card');
  const checks={};
  for (const s of sites){
    const id=s.id;
    checks[id+'.passage']=passage(s,f);
    checks[id+'.gate']=arrival(s,f);
    checks[id+'.mechanism']=mechanism(s,f);
    checks[id+'.closed']=passage(s,f,0);
    checks[id+'.open']=passage(s,f,END);
  }
  // A separately pinned instant is useful even if the continuous graph
  // exhausts refinement near the edge before finding an interior point.
  checks['M174.pin']=passage(sites[0],f,60);
  // Counterfactual: same mast on the crossing line but with the leaf parked.
  // Keep this out of the timed schedule: this is an independent static test.
  const parked=passage(sites[0],f,END);
  parked.graph.joints[0].q=[sites[0].y];
  parked.graph.joints[0].id='parked-mast-control';
  checks['M174.parked']=parked;
  checks['M179.width']=sweep('draw-at-stop-m',30,{
    joints:[slide('walking-deck',-1,[0,570,10],0,mul(-1,driver))],
    rows:[limit('right-edge-m',{op:'point',frame:0,point:[10,0,0],axis:0},'<=',-8)],
  },30);
  return checks;
}
