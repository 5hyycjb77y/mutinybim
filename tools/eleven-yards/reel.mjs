// SPDX-License-Identifier: Apache-2.0
import {dock,presets} from './model.mjs';
export const beats=[
 {id:'charge',time:0,end:3.8,title:'Charge',note:'Under the lights of Batch 02.'},
 {id:'mix',time:3.8,end:8,title:'Mix',note:'Two flights lift and fold. Editorial clock, not real time.'},
 {id:'travel',time:8,end:11.7,title:'Travel',note:'Drum in slow agitation; booster wheels down.'},
 {id:'deploy',time:11.7,end:15,title:'Set the chute',note:'The truck parks. Swing, then unfold each extension.'},
 {id:'pour',time:15,end:21,title:'Reverse & pour',note:'Reverse rotation carries the illustrated load to the lip.'},
 {id:'wash',time:21,end:24,title:'Washout',note:'Illustrated wash stream. The drum is now empty.'},
 {id:'catch',time:24,end:28,title:'The wrong flip',note:'Interlock denies it. The ghost rehearsal shows why.'},
 {id:'return',time:28,end:28.7,title:'Reset the rehearsal',note:'The ghost moves away. Begin docking with the booster down.'},
 {id:'yaw',time:28.7,end:30.3,title:'Swing to dock',note:'The folded chute turns 180° about the aft bearing. The declared obstacle boxes clear.'},
 {id:'slide',time:30.3,end:31.4,title:'Slide into cradle',note:'Yaw holds at 180°. The whole 1.80 m box moves 750 mm forward on the rails.'},
 {id:'latch',time:31.4,end:32.45,title:'Seat the keeper',note:'The pin drops only after the chute stops. The pin, guide contacts and actuation are illustrative.'},
 {id:'repair',time:32.45,end:36,title:'Lift clear',note:'The fixed, full-length stowed chute box clears the booster turn.'},
];
export const duration=beats.at(-1).end;
export const dockStrokeMm=dock.stroke*1000;
const clamp=(v)=>Math.min(1,Math.max(0,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v)};
const lerp=(a,b,t)=>a+(b-a)*t;
export function frame(time,candidatePin=46) {
 const t=Math.max(0,Math.min(duration,time));
 const beat=beats.find(({end})=>t<end)??beats.at(-1), q=(t-beat.time)/(beat.end-beat.time), s=smooth(q);
 const naturalSpin=t<3.8?t*.30:t<8?1.14+(t-3.8)*2.33:t<11.7?10.926+(t-8)*.91:
    t<15?14.293+(t-11.7)*.4:t<21?15.613-(t-15)*1.98:3.733;
 const d={view:'yard',f:presets.catch,boost:-8,chute:0,stowed:false,cradle:0,keeper:0,spin:naturalSpin,cut:false,fill:.76,t,
   working:true,drive:t<8?0:t<11.7?7*s:7,wheels:t<8?0:t<11.7?14*s:14,speed:0,revolutions:0,beat};
 if(beat.id==='charge')Object.assign(d,{view:'charge',nextView:'drum',cameraMix:s*.55,cut:true,charge:true,fill:.10+.70*s,chute:180,stowed:true,cradle:1,keeper:1});
 if(beat.id==='mix')Object.assign(d,{view:'drum',nextView:'side',cameraMix:s*.31,cut:true,fill:.8,speed:16.36,revolutions:Math.floor(q*80),chute:180,stowed:true,cradle:1,keeper:1});
 if(beat.id==='travel')Object.assign(d,{view:'side',nextView:'yard',cameraMix:s,fill:.8,speed:2.73,revolutions:80,chute:180,stowed:true,cradle:1,keeper:1});
 if(beat.id==='deploy')Object.assign(d,{view:'yard',nextView:'discharge',cameraMix:s,fill:.8,keeper:1-smooth(q/.11),cradle:1-smooth((q-.11)/.23),chute:180*(1-smooth((q-.34)/.34)),unfold:smooth((q-.68)/.32),drop:9*smooth((q-.68)/.32),speed:0,revolutions:80});
 if(beat.id==='pour')Object.assign(d,{view:'discharge',nextView:'drum',cameraMix:.31*s,cut:true,fill:.8*(1-s),flow:q*.85,pour:1,unfold:1,drop:9,speed:-7,revolutions:80});
 if(beat.id==='wash')Object.assign(d,{view:'wash',nextView:'catch',cameraMix:s*.60,wash:true,fill:0,unfold:1,drop:9,revolutions:80});
 if(beat.id==='catch'){
  const h=smooth((q-.12)/.41);
  Object.assign(d,{view:'catch',boost:lerp(-8,candidatePin,h),fill:0,unfold:1-smooth(q/.14),drop:0,revolutions:80,
   hit:h>=1,flash:h>=1?Math.max(0,1-(q-.52)*3):0});
 }
 if(beat.id==='return')Object.assign(d,{view:'catch',nextView:'service',cameraMix:s,boost:lerp(candidatePin,-8,s),fill:0,revolutions:80});
 if(beat.id==='yaw')Object.assign(d,{view:'service',chute:180*s,fill:0,revolutions:80,dockStep:'yaw'});
 if(beat.id==='slide')Object.assign(d,{view:'service',nextView:'cradle',cameraMix:.69*s,chute:180,cradle:s,fill:0,revolutions:80,dockStep:'slide'});
 if(beat.id==='latch')Object.assign(d,{view:'cradle',chute:180,cradle:1,keeper:smooth((q-.12)/.6),stowed:true,fill:0,revolutions:80,dockStep:'latch'});
 if(beat.id==='repair')Object.assign(d,{view:'tail',nextView:'yard',cameraMix:s*.27,f:presets.clear,boost:lerp(-8,100,smooth(q/.76)),chute:180,stowed:true,cradle:1,keeper:1,fill:0,revolutions:80});
 return d;
}
