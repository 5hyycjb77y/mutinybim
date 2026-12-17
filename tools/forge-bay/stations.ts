// SPDX-License-Identifier: Apache-2.0
/** Assembly motion is a drawing only. Its command values come from the exact
 * question the native readers checked; a camera sample is never a proof. */
import * as T from "three";
import { assembly, brass, black, chrome, enamel, ochre, paint, rad, seam, steel, yellow, warning, contactToe, type Shop, type Point } from "./foundry";
import { bracket, mast, rail, type Fixture, questions } from "./model";

export type Cut="press"|"run"|"plan"|"toe"|"mono"|"jib"|"wall"|"form"|"brake";
const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
const cycle=(u:number)=>(1-Math.cos(u*Math.PI*2))/2;

export function auxiliaries(scene:T.Scene,d:Shop){
  const {box,rod,drum,stencil,pinCircle,stripe}=d;
  const root=assembly(scene);
  function sling(host:T.Object3D,half:Point,color:number){
    const line=assembly(host),part=assembly(host);
    for(const x of [-.07,.07])rod(line,[x,0,0],[x,0,-1],.014,chrome,7);
    box(host,[0,0,-.07],[.39,.42,.33],yellow,.03);
    for(const x of [-.18,.18])rod(host,[x-.05,0,0],[x+.05,0,0],.18,black,12);
    box(part,[0,0,-.012],[2*half[0],2*half[1]-.008,2*half[2]-.024],color,.02);
    box(part,[0,0,half[2]-.026],[half[0]*1.62,half[1]*1.3,.052],seam,.009);
    for(const s of [-1,1]){
      const x=half[0]*.705*s;
      for(const y of [-1,1])rod(part,[x,y*(half[1]-.016),0],[x,y*half[1],0],.031,chrome,6);
      rod(line,[.07*s,0,-.686],[.07*s,0,-.85],.023,brass,8);
    }
    for(const y of [-1,1])box(part,[0,y*(half[1]-.005),-.066],[half[0]*1.74,.01,.046],yellow);
    return (fall:number,angle:number)=>{
      line.scale.z=fall;part.position.z=-fall;part.rotation.z=-angle;
    };
  }
  function iBeam(target:T.Object3D,length:number,width:number,height:number,color:number){
    box(target,[length/2,0,0],[length,width*.19,height],color);
    for(const z of [-1,1])box(target,[length/2,0,z*(height-.061)/2],[length,width,.061],color);
    for(let x=.21;x<length-.15;x+=.41)box(target,[x,0,0],[.032,width*.86,height*.8],brass);
  }
  // M098: one transfer stand at the drop, serviced after the ladle has been removed.
  const root98=assembly(root,mast),jib=assembly(root98),trolley=assembly(jib);
  drum(root98,[0,0,-1.95],.177,3.9,enamel);
  for(const z of [-3.75,-.47,0]){drum(root98,[0,0,z],.22,.26,steel);pinCircle(root98,[0,0,z+.13],.18,10,.031,chrome);}
  drum(root98,[0,0,.23],.19,.24,ochre);
  iBeam(jib,4.53,.32,.44,ochre);
  const nose=assembly(jib),hot=assembly(jib);
  // Full-size end block: the witness is inside the last 10 mm, so even
  // the highlight uses the very same faces (no expanded outline).
  for(const g of [nose,hot])box(g,[4.765,0,0],[.47,.32,.44],g===nose?warning:contactToe);
  const hang98=sling(trolley,[.23,.23,.18],steel);
  // M097: a circular underhung trolley. End frames stand outside its payload path.
  const mono=assembly(root,rail),curve=assembly(mono),car=assembly(curve,[4,0,0]);
  const hang97=sling(car,[.35,.26,.22],steel);
  const arc=(t:number,z:number,r=4):Point=>[r*Math.cos(t*rad),r*Math.sin(t*rad),z];
  for(let j=0;j<25;j++){
    const a=4*j+2;
    box(mono,arc(a,.06),[.13,.286,.23],steel,0,rad*a);
    for(const z of [-.08,.2])box(mono,arc(a,z),[.29,.287,.04],ochre,0,rad*a);
  }
  // Runway suspended below the travelling bridge, not through its tracks.
  for(const y of [10.55,17.76])box(mono,[1.5,y-10.6,3.68],[6.2,.15,.18],steel);
  for(const x of [6,12])box(mono,[x-7.5,14.17-10.6,3.68],[.14,7.34,.18],steel);
  for(const a of [0,25,50,75,100]){
    rod(mono,arc(a,.19),arc(a,3.68),.032,chrome);
    drum(mono,arc(a,3.69),.12,.14,seam);
    rod(mono,arc(a,3.68),[arc(a,0)[0],7.16,3.68],.055,steel);
  }
  // M099: 3 + 2.5 m hinged wall jib.
  const wall=assembly(root,bracket),inner=assembly(wall),outer=assembly(inner,[3,0,-.2]),tip=assembly(outer,[2.5,0,.2]);
  box(wall,[0,0,-2.2],[.36,.36,4.4],steel);
  iBeam(inner,3,.26,.33,yellow);iBeam(outer,2.5,.2,.24,ochre);
  drum(inner,[0,0,0],.24,.59,enamel);drum(outer,[0,0,.1],.19,.64,steel);
  const hang99=sling(tip,[.24,.24,.2],enamel);

  function press(x:number,y:number,span:number,height:number,name:string){
    const g=assembly(root,[x,y,0]);
    box(g,[0,0,.39],[span+.41,1.35,.78],enamel,.04);
    box(g,[0,0,.93],[span+.48,1.31,.24],steel,.025);
    for(const xx of [-span/2,span/2]){
      box(g,[xx,.36,height/2],[.29,.57,height],paint,.03);
      drum(g,[xx,-.44,height/2],.065,height,chrome);
      for(const z of [.92,height-.23])drum(g,[xx,-.44,z],.12,.24,brass);
    }
    box(g,[0,0,height-.38],[span+.46,1.4,.63],enamel,.03);
    stencil(g,[0,-.708,height-.395],1.46,.3,name);
    return g;
  }
  const hydraulic=press(17.85,1.6,1.76,3.8,"P    265");
  const piston=assembly(hydraulic);
  drum(hydraulic,[0,0,2.83],.49,.97,paint,20);
  drum(hydraulic,[0,0,2.36],.52,.14,brass,24);
  drum(piston,[0,0,2.19],.23,.96,chrome,20);
  box(piston,[0,0,1.65],[1.63,1.18,.26],ochre,.025);
  box(hydraulic,[0,0,1.075],[1.18,.57,.05],chrome);
  const brake=press(6.8,16.25,3,3.6,"B    266");
  const beam=assembly(brake);
  box(beam,[0,0,.19],[3.28,.56,.38],ochre,.023);
  box(beam,[0,0,.012],[3,.063,.024],chrome);
  box(brake,[0,0,1.14],[3,.27,.18],seam);
  const rams=[-1.5,1.5].map(x=>{
    drum(brake,[x,0,2.79],.21,.81,paint,20);drum(brake,[x,0,2.41],.23,.11,brass,24);
    const ram=assembly(brake,[x,0,0]);drum(ram,[0,0,2.25],.11,.93,chrome,20);
    stripe(brake,[x,-.62,2.09],[.045,.035,.83],0xffb342);
    return ram;
  });
  let last:Fixture|null=null,plan:ReturnType<typeof questions>;
  return (cut:Cut,time:number,f:Fixture,contact:boolean)=>{
    hot.visible=contact;nose.visible=!contact;
    if(f!==last){plan=questions(f);last=f;}
    const u=cycle(time/8),a=cut==="mono"?u:0,b=cut==="jib"?u:0,c=cut==="wall"?u:1;
    const at=(key:"jib"|"mono",driver:number,t:number)=>mix(...plan.tier[key].drivers[driver]!.range,t);
    curve.rotation.z=at("mono",0,a)*rad;hang97(at("mono",1,1-a)/2,curve.rotation.z);
    jib.rotation.z=at("jib",0,1-b)*.5*rad;trolley.position.x=.25*at("jib",1,b)*rad;
    hang98(at("jib",2,b)/2,jib.rotation.z);
    const m=plan.graph.wallJib.motion;
    if(m.kind!=="path")throw Error("Expected wall path");
    const k=c<.5?0:1,seg=m.segments[k]!,pos=(i:number)=>mix(seg[0]![i]!,seg[1]![i]!,2*c-k);
    inner.rotation.z=pos(0)*rad;outer.rotation.z=pos(1)*rad;hang99(pos(2),inner.rotation.z+outer.rotation.z);
    const stroke=cut==="form"?cycle(time/4):0,press=cut==="brake"?cycle(time/4):0;
    piston.position.z=-.42*stroke;
    const lag=f.lag/1000*press;
    rams[0]!.position.z=-.2*press;rams[1]!.position.z=-.2*press+lag;
    beam.position.z=1.46-.2*press+lag/2;beam.rotation.y=-Math.atan2(lag,3);
    return {stroke,lag,arc:a*100,slew:jib.rotation.z/rad,base:pos(0),elbow:pos(1)};
  };
}
