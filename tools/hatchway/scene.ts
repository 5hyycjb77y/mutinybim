// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import type {Fixture} from "./model";
export type Frame={angle:number;time:number;hit:boolean;fixture:Fixture;view:"roof"|"section"|"vault"};
export function stage(host:HTMLElement){
 const sc=new T.Scene(), cam=new T.PerspectiveCamera(33,1,.02,40);
 const rnd=new T.WebGLRenderer({antialias:true,powerPreference:"low-power"});
 rnd.setPixelRatio(Math.min(1.5,devicePixelRatio));rnd.toneMapping=T.ACESFilmicToneMapping;
 rnd.toneMappingExposure=1.6; rnd.shadowMap.enabled=true; rnd.shadowMap.type=T.PCFSoftShadowMap;
 host.append(rnd.domElement);rnd.domElement.setAttribute("aria-label","3D cutaway of a synthetic utility roof and sidewalk vault");
 const css=(n:string)=>getComputedStyle(host).getPropertyValue("--mutiny-"+n).trim();
 const mat=(token:string,scale=1,metal=.05)=>new T.MeshStandardMaterial({color:new T.Color(css(token)).multiplyScalar(scale),roughness:.65,metalness:metal});
 const bg=new T.Color(), deck=mat("muted",.42), deckTop=mat("muted",.70), fascia=mat("viewer-edges",.9), frame=mat("viewer-grid",.49,.2),
  leaf=mat("accent",.71,.24), ribs=mat("accent",.43,.25), trim=mat("viewer-grid",.88,.55),
  tray=mat("muted",1,.4), ground=mat("muted",.29), service=mat("selection",.8,.12), lampMat=mat("warning",1.8);
 const contact=new T.MeshStandardMaterial({color:css("danger"),emissive:css("danger"),emissiveIntensity:.78,roughness:.38});
 const lineMat=new T.LineBasicMaterial({color:css("danger"),transparent:true,opacity:.92});
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material,into:T.Object3D=sc,round=0)=>{
  const o=new T.Mesh(round?new RoundedBoxGeometry(w,h,d,2,round):new T.BoxGeometry(w,h,d),m);
  o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;into.add(o);return o;
 };
 const cylinder=(x:number,y:number,z:number,r:number,l:number,m:T.Material,axis:"x"|"y"|"z"="y",into:T.Object3D=sc)=>{
  const o=new T.Mesh(new T.CylinderGeometry(r,r,l,14),m);o.position.set(x,y,z);
  if(axis==="x")o.rotation.z=Math.PI/2;
  if(axis==="z")o.rotation.x=Math.PI/2;
  o.castShadow=true;into.add(o);return o;
 };
 const group=(x:number,y:number,z:number,into:T.Object3D=sc)=>{const g=new T.Group();g.position.set(x,y,z);into.add(g);return g;};
 sc.add(new T.HemisphereLight(css("text"),css("viewer-background"),1.28));
 const sun=new T.DirectionalLight(css("surface"),2.2);sun.position.set(-3,6,5);sun.castShadow=true;
 sun.shadow.mapSize.set(1536,1536);Object.assign(sun.shadow.camera,{left:-4,right:4,top:4,bottom:-4});sun.shadow.bias=-.00035;sc.add(sun);
 const rim=new T.DirectionalLight(css("viewer-provisional"),.95);rim.position.set(3,3,-4);sc.add(rim);
 box(0,-.93,0,12,.08,12,ground);
 const utility=group(0,0,0),roof=.82,h=1.12, back=-.74;
 box(-.93,.25,back,2.56,h,.17,deck,utility,.018);
 box(-2.12,.25,.05,.17,h,1.70,deck,utility,.015);
 box(-1.0,-.43,.07,2.55,.16,1.72,deck,utility,.018);
 box(-.92,.35,.9,2.38,.12,.095,fascia,utility);
 for(let i=0;i<3;i++){
  box(-1.98,.25,-.58+i*.58,.19,1.08,.12,frame,utility,.01);
  box(-1.86,.68,-.62+i*.48,.24,.065,.18,trim,utility);
 }
 box(-1.74,roof,-.02,.8,.12,1.80,deckTop,utility,.015);
 box(.52,roof,-.02,.70,.12,1.8,deckTop,utility,.015);
 box(-.64,roof,-.84,1.5,.12,.12,deckTop,utility,.015);
 box(-.64,roof,.80,1.5,.12,.12,deckTop,utility,.015);
 // Split panels leave the well visibly open.
 const hingeX=-1.39, hingeY=1.14, depth=-.015;
 for(const x of [hingeX-.033,hingeX+1.533])box(x,hingeY-.13,depth,.07,.26,1.61,frame,utility,.013);
 for(const z of [-.79,.76])box(hingeX+.75,hingeY-.13,z,1.5,.26,.07,frame,utility,.013);
 const leafL=group(hingeX,hingeY,depth,utility),leafR=group(hingeX+1.5,hingeY,depth,utility);
 const plateL=box(.375,0,0,.75,.032,1.5,leaf,leafL),plateR=box(-.375,0,0,.75,.032,1.5,leaf,leafR);
 for(const [g,sign] of [[leafL,1],[leafR,-1]] as const){
  for(const z of [-.60,-.3,0,.3,.60])box(sign*.37,.026,z,.67,.026,.018,ribs,g,.004);
  box(sign*.715,.027,0,.035,.036,1.48,trim,g,.006);
  for(const z of [-.55,.55]){cylinder(0,0,z,.026,.17,trim,"z",g);box(sign*.31,-.039,z,.28,.037,.042,frame,g,.004);}
 }
 const latchL=box(.728,.042,.61,.052,.025,.06,lampMat,leafL,.004);
 const latchR=box(-.728,.042,.61,.052,.025,.06,lampMat,leafR,.004);
 const trayG=group(hingeX+.35,hingeY+.6,depth,utility);
 const trayM=box(0,0,0,.066,.048,1.64,tray,trayG);
 for(let i=0;i<14;i++)box(0,.025,-.75+i*.115,.06,.009,.025,trim,trayG);
 for(const z of [-.86,.86]){
  box(hingeX+.35,1.36,z,.05,1.03,.06,frame,utility,.007);
  box(hingeX+.35,1.90,z,.19,.065,.10,frame,utility);
 }
 const shaft=group(hingeX+.75,0,depth,utility);
 box(-.70,.27,.0,.055,1.06,1.46,frame,shaft);box(.70,.27,.0,.055,1.06,1.46,frame,shaft);
 box(0,.27,-.71,1.36,1.06,.055,fascia,shaft);
 for(let i=0;i<5;i++){const g=group(0,.18+i*.096,.56,shaft);g.rotation.x=.32+i*.09;box(0,0,0,1.33,.039,.35,tray,g,.003);}
 const lamp=box(-1.78,.68,.71,.32,.026,.073,lampMat,utility);lampMat.emissive.set(css("warning"));lampMat.emissiveIntensity=1.4;
 const point=new T.PointLight(css("warning"),1.6,1.7);point.position.copy(lamp.position).add(new T.Vector3(0,-.04,.055));utility.add(point);
 const sampleHinge=group(.56,.94,-.37,utility);
 const hatch=group(0,0,0,sampleHinge);box(.45,.02,0,.9,.04,.9,service,hatch);box(.78,.046,0,.105,.025,.065,trim,hatch,.004);
 box(.36,-.043,0,.18,.067,1.14,frame,sampleHinge);
 cylinder(.45,.6,0,.025,1.2,trim,"z",sampleHinge);
 for(const y of [-.36,-.21,-.06,.09,.24,.39,.54,.69])cylinder(.78,y,.26,.013,.24,trim,"x",utility);
 const vault=group(.92,-.58,.46);
 box(.9,-.04,0,1.93,.1,1.93,frame,vault,.006);
 const a=group(0,0,0,vault),b=group(1.8,0,0,vault);
 box(.45,0,0,.9,.036,1.8,service,a);box(-.45,0,0,.9,.036,1.8,service,b);
 for(const g of [a,b])for(let i=0;i<7;i++)box(g===a?.45:-.45,.024,i*.24-.72,.83,.006,.009,trim,g);
 const bollard=cylinder(2.1,.425,.55,.1,.95,trim,"y",vault);
 const bottom=cylinder(2.1,.01,.55,.14,.02,frame,"y",vault);
 const band=cylinder(2.1,.81,.55,.101,.055,lampMat,"y",vault);
 const mark=new T.Group();sc.add(mark);
 const rays=new T.LineSegments(new T.BufferGeometry().setFromPoints(Array.from({length:16},(_,i)=>{
   const j=Math.floor(i/2),t=j*Math.PI/4;return new T.Vector3(Math.cos(t)*(i%2?.28:.11),Math.sin(t)*(i%2?.28:.11),0);
 })),lineMat);mark.add(rays);
 const beacon=new T.PointLight(css("danger"),2.6,.8);mark.add(beacon);
 const smokeMat=new T.MeshBasicMaterial({color:css("muted"),transparent:true,opacity:.14,depthWrite:false});
 const vapors=Array.from({length:10},(_,i)=>{const m=new T.Mesh(new T.SphereGeometry(.11,9,6),smokeMat);m.renderOrder=i;sc.add(m);return m;});
 let context:Frame|null=null;
 function render(f:Frame){
  context=f; const w=Math.round(host.clientWidth),h2=Math.round(host.clientHeight);
  if(w===0||h2===0)return;
  rnd.setSize(w,h2,false);cam.aspect=w/h2;cam.fov=w<540?44:34;cam.updateProjectionMatrix();
  const close=f.view==="section",va=f.view==="vault";
  if(va){cam.position.set(4.15,2.65,4.2);cam.lookAt(1.67,-.29,.55);}
  else if(close){cam.position.set(.02,2.32,4.3);cam.lookAt(-.57,1.1,0);}
  else {cam.position.set(3.55,3.05,6.9);cam.lookAt(-.05,.61,0);}
  const cssbg=css("canvas");bg.set(cssbg).multiplyScalar(.56);sc.background=bg;
  leaf.color.set(css("accent")).multiplyScalar(.71);deckTop.color.set(css("muted")).multiplyScalar(.70);
  deck.color.set(css("muted")).multiplyScalar(.42);contact.color.set(css("danger"));contact.emissive.set(css("danger"));
  const r=f.angle*Math.PI/180;leafL.rotation.z=r;leafR.rotation.z=-r;plateL.material=f.hit?contact:leaf;plateR.material=leaf;
  trayG.position.y=hingeY+f.fixture.trayMm/1000;trayM.material=f.hit?contact:tray;
  latchL.rotation.y=f.time*Math.PI/2;latchR.rotation.y=-f.time*Math.PI/2;
  mark.visible=f.hit&&!va; mark.position.set(hingeX+.35,trayG.position.y,depth+.65);mark.quaternion.copy(cam.quaternion);
  hatch.rotation.z=Math.min(Math.PI/2, r*.58);
  a.rotation.z=Math.min(Math.PI/2,f.time*Math.PI);
  b.rotation.z=-Math.min(Math.PI/2,Math.max(0,f.time-.5)*Math.PI);
  bollard.position.x=bottom.position.x=band.position.x=f.fixture.bollardMm/1000;
  vapors.forEach((m,i)=>{
    const q=(f.time*1.7+i*.137)%1;m.position.set(hingeX+.78+q*.32+Math.sin(i*2.17)*.24,hingeY+.08+q*.72,depth-.14+Math.sin(i*4.1)*.25);
    m.visible=!va&&f.angle>10;m.scale.setScalar(.76+q*.75);
  });
  rnd.render(sc,cam);
 }
 const observer=new ResizeObserver(()=>{if(context)render(context)});observer.observe(host);
 return {render,dispose(){observer.disconnect();rnd.dispose();}};
}
