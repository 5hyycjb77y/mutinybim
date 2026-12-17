// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
export const deg=Math.PI/180, range=[-8,100], pivot=[.3,0,.9], moving={length:2.8,width:2.4,height:.35};
export const chutePivot=[.5,0,1.95];
// One rigid packed envelope from the collector bearing to the keeper. No visual rescaling.
export const dock=Object.freeze({length:1.8,width:.6,height:.3,stroke:.75,aftX:.5,foreX:-.25,z:1.95});
export const travelLatch={min:-1.19,max:-1.11};
export const drum={length:5.2,tilt:13,knots:[[0,.38],[.9,1.15],[2.12,1.15],[5.2,.546]],starts:2,turns:1.5,depth:.40,plate:.024};
export const hopper={id:'hopper',center:[-.69,0,3.35],half:[.24,.51,.42]};
export const rearLip={id:'rear lip',center:[-.834,0,3.852],half:[.16,.56,.56]};
export const fenders={id:'fenders',center:[-1.12,.96,1.30],half:[1.60,.30,.29]};
export const step={id:'service step',center:[-.49,1.01,1.54],half:[.38,.27,.25]};
export const ladder={id:'ladder',center:[-.65,-1.09,2.14],half:[.105,.25,.98]};
export const presets={
 catch:{mode:'out',trim:0,ratio:55,turns:80,fill:0},
 clear:{mode:'stowed',trim:0,ratio:55,turns:80,fill:0},
 unknown:{mode:'unknown',trim:0,ratio:55,turns:80,fill:0},
 short:{mode:'stowed',trim:0,ratio:85,turns:60,fill:11},
};
const drv={d:0}, negative={op:'*',a:-1,b:drv};
const box=(id,frame,center,half)=>({id,frame,shape:{kind:'box',center,half}});
const fixed=o=>box(o.id,-1,o.center,o.half);
export function dockPose({yaw=0,slide=0,trim=0,docked=false}={}){
 const dx=dock.length/2, pivotX=dock.aftX-slide+trim;
 return {pivotX,yaw,slide,docked,center:[pivotX+dx*Math.cos(yaw*deg),dx*Math.sin(yaw*deg),dock.z],half:[dx,dock.width/2,dock.height/2]};
}
export function chuteBox(f,padded=0) {
 const parked=f.mode==='stowed', p=dockPose({yaw:parked?180:0,slide:parked?dock.stroke:0,trim:f.trim,docked:parked});
 const center=[p.center[0],0,dock.z];
 return {id:parked?'travel-stowed chute':'deployed chute',center,half:[p.half[0]+padded,p.half[1],p.half[2]]};
}
const req=(id,bounds,joints,bodies,pairs,guards=[])=>({motion:{kind:'box'},graph:{
 drivers:[{id,range:bounds}],joints,seed:[],constraints:[],rows:[],bodies,pairs,guards,excludeAdjacent:false,maxDepth:16,maxLeaves:160
}});
function booster(id,bounds,obs,missing=false){
 const guard={id:'chute collision body loaded',value:0,relation:'>',limit:0};
 return req(id,bounds,[{id:'booster pivot',parent:-1,kind:'R',axis:1,at:pivot,q:[negative]}],
  [box('booster arm and axle',0,[1.4,0,0],[1.4,1.2,.175]),...obs.map(fixed)],
  obs.map((_,i)=>[0,i+1]),missing?[guard]:[]);
}
// Rounded AABB of the same booster arm box at its lower parked pose only.
const parkedLower={id:'lower booster box enclosure',center:[1.69,0,.70],half:[1.42,1.20,.38]};
export const dockObstacles=[fenders,step,ladder,hopper,rearLip,parkedLower];
export function dockRequests(obstacles=dockObstacles) {
 const packed='constant packed main chute', half=[dock.length/2,dock.width/2,dock.height/2];
 const pairs=obstacles.map((_,i)=>[0,i+1]);
 return {
  'dock-yaw':req('collector carrier yaw (degrees)',[0,180],[{id:'yaw fixed aft',parent:-1,kind:'R',axis:2,at:chutePivot,q:[drv]}],
   [box(packed,0,[dock.length/2,0,0],half),...obstacles.map(fixed)],pairs),
  'dock-slide':req('drawbar stroke (metres)',[0,dock.stroke],[{id:'slide yaw fixed 180°',parent:-1,kind:'P',axis:0,at:[dock.aftX-dock.length/2,0,dock.z],q:[negative]}],
   [box(packed,0,[0,0,0],half),...obstacles.map(fixed)],pairs),
 };
}
export function requests(f) {
 return {
  flip:booster('angle above horizontal (degrees)',range,f.mode==='unknown'?[]:[chuteBox(f)],f.mode==='unknown'),
  'park-deployed':booster('angle above horizontal (degrees)',[-8,-8],f.mode==='unknown'?[]:[chuteBox(f)],f.mode==='unknown'),
  'park-stowed':booster('angle above horizontal (degrees)',[100,100],f.mode==='unknown'?[]:[chuteBox(f)],f.mode==='unknown'),
  'hopper-lip':booster('last 20 degrees above horizontal',[80,100],[hopper,rearLip]),
  'keeper-window':booster('angle above horizontal (degrees)',range,[chuteBox(presets.clear,.04)]),
  ...dockRequests(),
  'extension-first':req('first fold, about the horizontal pin',[0,180],
    [{id:'fold',parent:-1,kind:'R',axis:1,at:[2.3,0,1.95],q:[drv]}],
    [box('first extension',0,[-.625,0,0],[.625,.25,.10]),fixed(ladder)],[[0,1]]),
  'extension-second':req('second fold, first leaf extended',[0,180],
    [{id:'fold',parent:-1,kind:'R',axis:1,at:[3.55,0,1.95],q:[drv]}],
    [box('second extension',0,[-.5,0,0],[.5,.22,.08]),fixed(ladder)],[[0,1]])
 };
}
export function proof(f){return Object.entries(requests(f)).map(([key,q])=>{
 const witness=solveGraph(q),out=readGraph(JSON.parse(JSON.stringify(witness)),q);
 if(out.status!=='ok') throw Error(out.reason); return {key,witness,summary:out.summary};});}
export function packet(f,checks=proof(f)){
 return JSON.stringify({schema:'moves.toy/192-dock-v2',fixture:f,checks:checks.map(({key,witness})=>({key,witness}))},null,2);
}
export function readPacket(raw,f) {
 try{
 const p=JSON.parse(raw), qs=Object.entries(requests(f));
 return p.schema==='moves.toy/192-dock-v2'&&Object.keys(p.fixture).length===Object.keys(f).length&&Object.keys(f).every(k=>p.fixture[k]===f[k])&&
  p.checks.length===qs.length&&qs.every(([id,q],i)=>p.checks[i].key===id&&readGraph(p.checks[i].witness,q).status==='ok');
 }catch{return false;}
}
export function contact(w){
 const walk=t=>'split' in t?(walk(t.left)??walk(t.right)):t.contact??null;
 return w.proof.map(walk).find(Boolean)??null;
}
export function radius(x) {
 const k=drum.knots; if(x<=0)return k[0][1]; if(x>=drum.length)return k.at(-1)[1];
 for(let i=1;i<k.length;i++)if(x<k[i][0]) {const [a,r]=k[i-1], [b,s]=k[i]; return r+(x-a)/(b-a)*(s-r);}
}
export const yd3=.764554857984, fullLoad=11*yd3*2350, designParams={
 motorMax:900,agitationMotor:150,pressureMPa:21,displacementCC:105,motorEff:.87,gearEff:.86,gearRatingNm:14800,
 eccentricityM:.065,emptyMass:12500,emptyCg:-4.3,loadCg:-2.65,axles:[-7.1,-2.95,3.07275],boostShare:.13,limits:[9700,19800,7300]
};
export function axleLoads(load,down){
 const p=designParams, [a,b,c]=p.axles, total=p.emptyMass+load, moment=p.emptyMass*p.emptyCg+load*p.loadCg,
  tail=down?total*p.boostShare:0, mid=(moment-a*total-(c-a)*tail)/(b-a);
 return [total-mid-tail,mid,tail];
}
export function measures(f){
 const p=designParams;
 const liftAt=Math.min(...p.limits.slice(0,2).map((limit,i)=>(axleLoads(1,false)[i]>axleLoads(0,false)[i])?(limit-axleLoads(0,false)[i])/(axleLoads(1,false)[i]-axleLoads(0,false)[i]):Infinity));
 const drumTorque=fullLoad*9.80665*p.eccentricityM, rated=Math.min(p.gearRatingNm,p.pressureMPa*p.displacementCC/(2*Math.PI)*p.motorEff*p.gearEff*f.ratio);
 const at={};
 for(const [i,loaded] of [0,fullLoad].entries())for(const down of [true,false])at[(i?'full':'empty')+' '+(down?'down':'up')]=axleLoads(loaded,down);
 return {mixRPM:p.motorMax/f.ratio,agitateRPM:p.agitationMotor/f.ratio,drumTorque,rated,liftAt,liftYd:liftAt/(yd3*2350),axles:at,loadedNow:f.fill*yd3*2350};
}
export function simulatedGate({f,answers,stale,brake,keeper,moving,request}){
 if(request==='chute')return moving?'Refused · booster moving':'Allowed in simulation';
 if(request!=='boost')return 'Not proven · unknown request';
 if(moving)return 'Refused · booster already moving';
 if(!brake)return 'Refused · park brake not set';
 if(stale||!answers?.length)return 'Not proven · recheck edited fixture';
 const reqs=requests(f), selected=(keys)=>keys.every(k=>{
  const x=readGraph(answers.find(a=>a.key===k)?.witness,reqs[k]);
  return x.status==='ok'&&x.summary.verdict==='clear';
 });
 if(f.mode!=='stowed'||!selected(['flip','keeper-window'])||
  chuteBox(f).center[0]<travelLatch.min-1e-12||chuteBox(f).center[0]>travelLatch.max+1e-12) return 'Refused · chute not in proven travel keeper';
 if(keeper!==true)return 'Refused · simulated keeper pin not seated';
 if(!selected(['dock-yaw','dock-slide']))return 'Not proven · docking path witnesses unavailable';
 const p=designParams, m=measures(f), loads=axleLoads(m.loadedNow,false);
 if(m.loadedNow>m.liftAt||loads.some((v,i)=>v<0||v>p.limits[i]))return 'Refused · remaining axles over declared limits';
 return 'Allowed in simulation';
}
export {readGraph};
