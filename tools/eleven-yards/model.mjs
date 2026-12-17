// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
export const deg=Math.PI/180, range=[-8,100], pivot=[.3,0,.9], moving={length:2.8,width:2.4,height:.35};
export const chutePivot=[.5,0,1.95], travelLatch={min:-1.165,max:-1.085};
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
export function chuteBox(f,padded=0) {
 return f.mode==='stowed'?{id:'travel-stowed chute',center:[-1.125+f.trim,0,1.95],half:[.875+padded,.30,.15]}:
   {id:'deployed chute',center:[1.4+f.trim,0,1.95],half:[.9+padded,.30,.15]};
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
const chuteOb=[fenders,step];
export function requests(f) {
 return {
  flip:booster('angle above horizontal (degrees)',range,f.mode==='unknown'?[]:[chuteBox(f)],f.mode==='unknown'),
  'park-deployed':booster('angle above horizontal (degrees)',[-8,-8],f.mode==='unknown'?[]:[chuteBox(f)],f.mode==='unknown'),
  'park-stowed':booster('angle above horizontal (degrees)',[100,100],f.mode==='unknown'?[]:[chuteBox(f)],f.mode==='unknown'),
  'hopper-lip':booster('last 20 degrees above horizontal',[80,100],[hopper,rearLip]),
  'keeper-window':booster('angle above horizontal (degrees)',range,[chuteBox(presets.clear,.04)]),
  'chute-swing':req('main chute yaw',[0,180],[{id:'yaw',parent:-1,kind:'R',axis:2,at:chutePivot,q:[drv]}],
     [box('rigid folded main chute',0,[.90,0,0],[.90,.30,.15]),...chuteOb.map(fixed)],[[0,1],[0,2]]),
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
 return JSON.stringify({schema:'moves.toy/192',fixture:f,checks:checks.map(({key,witness})=>({key,witness}))},null,2);
}
export function readPacket(raw,f) {
 try{
 const p=JSON.parse(raw), qs=Object.entries(requests(f));
 return p.schema==='moves.toy/192'&&Object.keys(p.fixture).length===Object.keys(f).length&&Object.keys(f).every(k=>p.fixture[k]===f[k])&&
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
export function simulatedGate({f,answers,stale,brake,moving,request}){
 if(request==='chute')return moving?'Refused · booster moving':'Allowed in simulation';
 if(request!=='boost')return 'Not proven · unknown request';
 if(moving)return 'Refused · booster already moving';
 if(!brake)return 'Refused · park brake not set';
 if(stale||!answers?.length)return 'Not proven · recheck edited fixture';
 const reqs=requests(f), picked=['flip','keeper-window'].map(k=>readGraph(answers.find(a=>a.key===k)?.witness,reqs[k]));
 if(f.mode!=='stowed'||!picked.every(x=>x.status==='ok'&&x.summary.verdict==='clear')||
  chuteBox(f).center[0]<travelLatch.min-1e-12||chuteBox(f).center[0]>travelLatch.max+1e-12) return 'Refused · chute not in proven travel keeper';
 const p=designParams, m=measures(f), loads=axleLoads(m.loadedNow,false);
 if(m.loadedNow>m.liftAt||loads.some((v,i)=>v<0||v>p.limits[i]))return 'Refused · remaining axles over declared limits';
 return 'Allowed in simulation';
}
export {readGraph};
