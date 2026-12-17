// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import type {Fixture} from "./model";
import {nightCity,glazing} from "./night";
export type Frame={angle:number;time:number;hit:boolean;fixture:Fixture;view:"roof"|"section"|"vault"};
export function stage(host:HTMLElement){
 const sc=new T.Scene(), cam=new T.PerspectiveCamera(33,1,.02,420);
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
 // Vapour is visual only: soft sprites (a radial gradient) instead of faceted spheres.
 const puff=document.createElement("canvas");puff.width=puff.height=64;{const g=puff.getContext("2d")!,r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,"rgba(255,255,255,.9)");r.addColorStop(.45,"rgba(255,255,255,.35)");r.addColorStop(1,"rgba(255,255,255,0)");g.fillStyle=r;g.fillRect(0,0,64,64);}
 const smokeMat=new T.SpriteMaterial({map:new T.CanvasTexture(puff),color:css("muted"),transparent:true,opacity:.28,depthWrite:false});
 const vapors=Array.from({length:14},(_,i)=>{const g=new T.Group(),m=new T.Sprite(smokeMat);m.scale.setScalar(.34);g.add(m);g.renderOrder=i;sc.add(g);return g;});
 // Street context, all illustrative and none of it in the proof. It stays out of the moving volume
 // (vent leaves, tray, sample lid and sidewalk vault: x -2.3..3.5, y above -.58, z -1.1..1.6) apart from the
 // sidewalk surface, which is cut around the vault frame, and keeps clear of all three camera sight lines.
 const street=new T.Group();sc.add(street);
 const walk=mat("muted",.36),kerb=mat("muted",.55),asphalt=mat("muted",.13),paint=mat("text",.8),pit=mat("muted",.08);
 const hole={x0:.855,x1:2.785,z0:-.505,z1:1.425};
 for(const [x0,x1,z0,z1] of [[-7,hole.x0,-2.3,3.6],[hole.x1,7,-2.3,3.6],[hole.x0,hole.x1,-2.3,hole.z0],[hole.x0,hole.x1,hole.z1,3.6]])
  box((x0+x1)/2,-.735,(z0+z1)/2,x1-x0,.31,z1-z0,walk,street);
 box((hole.x0+hole.x1)/2,-.875,(hole.z0+hole.z1)/2,hole.x1-hole.x0,.03,hole.z1-hole.z0,pit,street);
 for(let x=-6.5;x<7;x+=1.2){
  if(x<hole.x0-.05||x>hole.x1+.05)box(x,-.578,.65,.012,.004,5.9,pit,street);
  else{box(x,-.578,(-2.3+hole.z0)/2,.012,.004,hole.z0+2.3,pit,street);box(x,-.578,(hole.z1+3.6)/2,.012,.004,3.6-hole.z1,pit,street);}
 }
 box(0,-.735,3.68,14,.31,.16,kerb,street);box(0,-.82,7.4,28,.16,7.3,asphalt,street);
 for(let x=-13;x<14;x+=3)box(x,-.738,7.4,1.6,.01,.12,paint,street);
 for(let z=4.1;z<10.8;z+=.7)box(-5.2,-.738,z,2.2,.01,.36,paint,street);
 // Lamps, a hydrant, a bin, two street trees and a parked car.
 const lampHead=new T.MeshStandardMaterial({color:css("warning"),emissive:css("warning"),emissiveIntensity:1.3});
 for(const x of [-3.4,4.8]){
  cylinder(x,1.25,3.35,.05,3.7,frame,"y",street);box(x,3.08,3.75,.08,.08,.9,frame,street);box(x,3.02,4.15,.34,.07,.2,lampHead,street);
  const l=new T.PointLight(css("warning"),9,10,1.4);l.position.set(x,2.9,4.15);street.add(l);
 }
 const hydrant=mat("danger",.62,.3);cylinder(3.7,-.34,3.0,.09,.48,hydrant,"y",street);cylinder(3.7,-.12,3.0,.11,.06,hydrant,"y",street);
 cylinder(-4.3,-.15,3.0,.2,.86,frame,"y",street);
 const leafy=mat("viewer-axis-y",.32,0);
 for(const x of [-6.2,6.4]){box(x,-.5,2.9,.9,.16,.9,kerb,street);cylinder(x,.4,2.9,.07,1.8,frame,"y",street);
  const crown=new T.Mesh(new T.IcosahedronGeometry(.9,1),leafy);crown.position.set(x,1.75,2.9);crown.scale.set(1,1.15,1);crown.castShadow=true;street.add(crown);}
 const car=group(-3.6,-.74,5.0,street),paintwork=mat("viewer-hover",.42,.5),glassy=mat("viewer-background",1.4,.6);
 box(0,.42,0,4.2,.52,1.8,paintwork,car,.06);box(-.2,.9,0,2.3,.46,1.62,glassy,car,.08);box(-.2,1.14,0,2.1,.04,1.5,paintwork,car,.02);
 for(const [x,z] of [[-1.35,-.82],[-1.35,.82],[1.35,-.82],[1.35,.82]] as const)cylinder(x,.3,z,.3,.22,pit,"z",car);
 const head=new T.MeshBasicMaterial({color:css("text")}),tail=new T.MeshBasicMaterial({color:css("danger")});
 for(const z of [-.6,.6]){box(2.11,.5,z,.03,.12,.3,head,car);box(-2.11,.52,z,.03,.1,.32,tail,car);}
 // Buildings behind the kiosk: lit glazing on 1.5 m x 4 m panes, shop fronts at street level.
 let dressedFor="",night:ReturnType<typeof nightCity>|null=null;
 const behind:[number,number,number][]=[[-9,-4.6,9.5],[-4.6,.4,6.4],[.4,4.8,12.5],[4.8,9.4,7.6]];
 // Shop fronts are drawn: mullions, a transom, shelves and a dim interior, one shop shuttered for the night.
 const shops:[string,string,boolean][]=[["DELI","warning",true],["24H","viewer-hover",true],["","muted",false],["LAUNDRY","viewer-provisional",true]];
 const shopFront=(w:number,glow:string,open:boolean,seed:number)=>{
  const c=document.createElement("canvas"),px=96;c.width=Math.round(w*px);c.height=Math.round(1.6*px);const g=c.getContext("2d")!,W=c.width,H=c.height;
  let k=seed;const r=()=>((k=(k*1103515245+12345)%2147483648)/2147483648);
  g.fillStyle=css("viewer-background");g.fillRect(0,0,W,H);
  if(open){
   const grad=g.createLinearGradient(0,0,0,H);grad.addColorStop(0,css(glow));grad.addColorStop(1,css("viewer-background"));
   g.globalAlpha=.62;g.fillStyle=grad;g.fillRect(0,0,W,H);g.globalAlpha=1;
   for(let y=.32;y<.9;y+=.2){g.fillStyle=css("viewer-grid");g.fillRect(0,y*H,W,3);
    for(let x=4;x<W-8;x+=6+r()*10){g.globalAlpha=.35+r()*.4;g.fillStyle=css(["accent","danger","selection","text","viewer-axis-y"][Math.floor(r()*5)]);
     const bh=6+r()*12;g.fillRect(x,y*H-bh,4+r()*6,bh);}g.globalAlpha=1;}
  } else {
   g.fillStyle=css("muted");g.globalAlpha=.32;g.fillRect(0,0,W,H);g.globalAlpha=1;g.fillStyle=css("viewer-background");
   for(let y=4;y<H;y+=7)g.fillRect(0,y,W,2);
  }
  g.fillStyle=css("viewer-background");const bay=Math.max(1,Math.round(w/1.4));
  for(let i=0;i<=bay;i++)g.fillRect(i*W/bay-3,0,6,H);g.fillRect(0,0,W,5);g.fillRect(0,.22*H,W,4);g.fillRect(0,H-12,W,12);
  if(open){g.fillStyle=css("text");g.globalAlpha=.4;g.fillRect(W/bay*.5-28,.5*H,56,.5*H-12);g.globalAlpha=1;}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
 };
 const sign=(w:number,text:string,glow:string)=>{
  const c=document.createElement("canvas");c.width=Math.round(w*96);c.height=24;const g=c.getContext("2d")!;
  g.fillStyle=css("viewer-background");g.fillRect(0,0,c.width,24);
  if(text){g.fillStyle=css(glow);g.font="bold 17px sans-serif";g.textBaseline="middle";g.fillText(text,14,13);}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
 };
 for(const [i,[x0,x1]] of behind.entries()){
  const [text,glow,open]=shops[i],w=x1-x0-.5,front=shopFront(w,glow,open,90+i),face=sign(w+.3,text,glow);
  box((x0+x1)/2,.35,-2.36,w,1.6,.05,new T.MeshStandardMaterial({color:css("viewer-background"),emissive:css("text"),emissiveMap:front,emissiveIntensity:open?.5:.16,roughness:.2}),street);
  box((x0+x1)/2,1.3,-2.3,w+.3,.12,.3,new T.MeshStandardMaterial({color:css("viewer-background"),emissive:css("text"),emissiveMap:face,emissiveIntensity:.9}),street);
  if(open){const spill=new T.PointLight(css(glow),.8,3.2,1.6);spill.position.set((x0+x1)/2,.4,-1.9);street.add(spill);}
 }
 // Sidewalk furniture in front of the shops, all at z < -1.6, so behind the moving volume and every sight line.
 const fy=-.58,y=(v:number)=>fy+v;
 const board=group(-6.1,y(0),-1.8,street);for(const s of [-1,1]){const p=box(0,.42,s*.09,.55,.82,.025,mat("viewer-background",1.6),board);p.rotation.x=s*.2;}
 const bench=group(-3.1,y(0),-1.9,street);box(0,.44,0,1.5,.05,.42,mat("viewer-hover",.35,.1),bench);box(0,.72,-.19,1.5,.32,.04,mat("viewer-hover",.35,.1),bench);
 for(const x of [-.65,.65]){box(x,.22,0,.06,.44,.38,frame,bench);box(x,.62,-.19,.06,.4,.05,frame,bench);}
 for(const [x,z] of [[-1.0,-1.85],[5.6,-1.85]] as const){box(x,y(.24),z,.62,.48,.62,kerb,street);
  const bush=new T.Mesh(new T.IcosahedronGeometry(.36,1),leafy);bush.position.set(x,y(.68),z);bush.scale.set(1,.8,1);bush.castShadow=true;street.add(bush);}
 const bike=group(2.7,y(0),-1.75,street),spoke=mat("viewer-grid",.9,.6);
 for(const x of [-.5,.5]){const w=new T.Mesh(new T.TorusGeometry(.32,.025,8,28),pit);w.position.set(x,.33,0);bike.add(w);}
 for(const [x0,y0,x1,y1] of [[-.5,.33,0,.36],[0,.36,.5,.33],[-.5,.33,-.18,.72],[0,.36,-.18,.72],[-.18,.72,.36,.72],[.36,.72,.5,.33],[.36,.72,.42,.86]] as const){
  const L=Math.hypot(x1-x0,y1-y0),m=new T.Mesh(new T.CylinderGeometry(.016,.016,L,6),spoke);m.position.set((x0+x1)/2,(y0+y1)/2,0);m.rotation.z=Math.atan2(x0-x1,y1-y0);bike.add(m);}
 box(-.18,.75,0,.22,.04,.08,pit,bike);box(.42,.88,0,.06,.02,.42,spoke,bike);
 for(const x of [2.1,3.3]){cylinder(x,y(.4),-2.05,.022,.8,spoke,"y",street);}box(2.7,y(.8),-2.05,1.24,.04,.04,spoke,street);
 cylinder(7.3,y(.5),-1.9,.22,1.0,mat("selection",.45,.3),"y",street);box(7.3,y(1.02),-1.9,.46,.05,.46,frame,street);
 function dress(){
  const tone=(n:string)=>new T.Color(css(n)),c=nightCity(tone,{ground:-.89,pitch:48,street:12,blocks:5,centre:[0,-16.7],clear:12,sky:380,fog:[10,260],seed:186,
   height:(far,r)=>far<60?6+r()**2*20:far>100&&r()<.1?40+r()*40:8+r()**2*40});
  for(const [i,[x0,x1,h]] of behind.entries()){
   const own=glazing(c.lit,c.glassTone,c.frameTone,.42,1860+i),w=x1-x0;
   for(const t of [own.map,own.glow]){t.repeat.set(w/36,h/160);t.offset.set(0,(40-Math.ceil(h/4))/40);}
   const b=new T.Mesh(new T.BoxGeometry(w,h,5.6),c.glass(own,1));b.position.set((x0+x1)/2,-.89+h/2,-2.4-2.8);c.group.add(b);
  }
  return c;
 }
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
  if(css("surface")!==dressedFor){
   dressedFor=css("surface");
   if(night){sc.remove(night.group);night.group.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){o.geometry.dispose();(o.material as T.Material).dispose();}});}
   night=dress();sc.add(night.group);sc.fog=night.fog;
  }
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
