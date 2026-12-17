// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import { drawing, type Point, v, rad } from "./foundry";
import { overhead, spindlePress, shed } from "./plant";
import { auxiliaries,type Cut } from "./stations";
import { raised, carried, pick, release, toe, type Fixture } from "./model";

const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
function blend(a:Point,b:Point,t:number):Point{
  return [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
}
export function pose(s:number,f:Fixture):Point{
  return s<=2?blend(pick,raised,s/2):s<=14?blend(raised,carried,(s-2)/12):blend(carried,release(f),(s-14)/2);
}
export function makeScene(canvas:HTMLCanvasElement){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:"high-performance"});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const scene=new T.Scene();
  scene.background=new T.Color(0x101b26);scene.fog=new T.FogExp2(0x142534,.037);
  const ambient=new T.HemisphereLight(0xc1e6ff,0x745744,.91);ambient.position.set(0,0,1);scene.add(ambient);
  const sun=(p:Point,color:number,power:number)=>{
    const light=new T.DirectionalLight(color,power);light.position.set(...p);scene.add(light);
  };
  sun([3,-4,9],0xffd389,1.29);sun([-3,7,5],0x9ae5ff,2.21);sun([-6,-3,4],0xff9553,.42);
  const d=drawing(),building=shed(scene,d),press=spindlePress(scene,d),crane=overhead(scene,d),side=auxiliaries(scene,d);
  d.flush();
  const camera=new T.PerspectiveCamera(42,1,.08,140);camera.up.set(0,0,1);
  let w=0,h=0,scale=1,yaw=0,pitch=0;
  function reset(){scale=1;yaw=pitch=0;}
  let start: {id:number;x:number;y:number;a:number;b:number}|null=null;
  canvas.addEventListener("pointerdown",e=>{
    if(e.button!==0||start)return;
    start={id:e.pointerId,x:e.clientX,y:e.clientY,a:yaw,b:pitch};canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove",e=>{
    if(start?.id!==e.pointerId)return;
    yaw=start.a+(start.x-e.clientX)*.007;pitch=start.b+(e.clientY-start.y)*.006;
  });
  canvas.addEventListener("lostpointercapture",()=>{start=null;});
  canvas.addEventListener("dblclick",reset);
  canvas.addEventListener("wheel",e=>{e.preventDefault();scale=T.MathUtils.clamp(scale*Math.exp(.001*e.deltaY),.52,2.2);},{passive:false});
  function frame(cut:Cut,f:Fixture,s:number,clip=false){
    const nx=canvas.clientWidth,ny=canvas.clientHeight;
    if(nx<2||ny<2)return "";
    if(w!==nx||h!==ny){
      w=nx;h=ny;renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));renderer.setSize(w,h,false);
    }
    const primary=cut==="run"||cut==="plan"||cut==="toe",at=primary?s:cut==="press"?16:0;
    const hook=pose(at,f);
    // Show one admissible bearing. This rendering never stands for all azimuths.
    const theta=(primary?f.swing:0)*rad;
    crane(hook,theta,s);
    const u=cut==="press"?(s%6)/6:0;
    const stroke=press(u),b=side(cut,s,f);
    let eye:Point,aim:Point,fov=38,report="";
    const margin=Math.max(0,1.46-w/h);
    building.route.visible=cut==="plan";
    (scene.fog as T.FogExp2).density=cut==="plan"?.015:.037;
    building.front.visible=cut!=="form"&&cut!=="wall";
    building.ceiling.visible=cut!=="plan"&&cut!=="run"&&cut!=="wall"&&cut!=="mono"&&cut!=="jib";
    switch(cut){
      case "press":{
        const swing=(clip?.78:.35)*Math.cos(Math.PI*2*u);
        eye=[29.45+swing,5.9-.38*swing,6.38+.45*swing];aim=[24.9,13.2,3.72];fov=51;
        report=Math.round(stroke*1000)+" mm  ·  "+(stroke/.12).toFixed(2)+" turns";break;
      }
      case "run":{
        eye=[hook[0]+6,hook[1]-7,hook[2]+2.22];aim=[hook[0]+.48,hook[1],hook[2]-1.77];fov=43;
        building.front.visible=eye[1]>1;
        report="Hook   "+hook.map(x=>x.toFixed(2)).join(" / ")+" m";break;
      }
      case "toe":eye=[15.4,8.2,5.3];aim=[18.42,9.86,3.98];fov=39;
        report="Boom nose  ·  "+f.swing.toFixed(2)+"°";break;
      case "plan":eye=[16,-4.5,31.1];aim=[15,8,4.15];fov=51;report="30 × 18 m  ·  rails +9 m";break;
      case "mono":eye=[13.9,3.96,7.08];aim=[9.37,12.89,3.55];fov=38;report="R 4.00 m  ·  "+b.arc.toFixed(1)+"°";break;
      case "jib":eye=[15.01,5.72,6.9];aim=[21.34,10.3,3.44];fov=48;report="Slew   "+b.slew.toFixed(1)+"°";break;
      case "wall":eye=[13.1,-6.3,7.2];aim=[12.1,2.2,2.98];fov=48;report="Arms   "+b.base.toFixed(1)+"° / "+b.elbow.toFixed(1)+"°";break;
      case "form":eye=[15.45,-3.12,2.98];aim=[17.85,1.55,1.86];fov=46;report="Ram   "+Math.round(b.stroke*420)+" mm";break;
      case "brake":eye=[8.41,9.54,2.97];aim=[6.8,16.19,1.76];fov=36;report="Ram offset   "+(b.lag*1000).toFixed(3)+" mm";break;
    }
    const origin=v(aim),r=v(eye).sub(origin),az=Math.atan2(r.y,r.x)+yaw;
    const elevation=T.MathUtils.clamp(Math.atan2(r.z,Math.hypot(r.x,r.y))+pitch,-.1,1.545);
    const dist=r.length()*scale*(1+margin*(cut==="plan"?.74:.45));
    camera.position.set(dist*Math.cos(elevation)*Math.cos(az),dist*Math.cos(elevation)*Math.sin(az),dist*Math.sin(elevation)).add(origin);
    camera.aspect=w/h;camera.fov=fov;camera.lookAt(origin);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    return report;
  }
  function project(){
    const point=v(toe.min).lerp(v(toe.max),.5).project(camera);
    return [(.5+.5*point.x)*w,(.5-.5*point.y)*h];
  }
  return {frame,reset,project};
}
