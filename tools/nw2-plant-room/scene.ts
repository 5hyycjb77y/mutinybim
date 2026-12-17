// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { position, type Inputs } from "./proof";
import { nightCity, glazing } from "./night";
export function makeScene(mount:HTMLElement) {
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(42,1,.05,700);
 const gl=new T.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});
 gl.setPixelRatio(Math.min(devicePixelRatio,1.7)); gl.toneMapping=T.ACESFilmicToneMapping;
 gl.toneMappingExposure=1.09;
 mount.prepend(gl.domElement);
 // Soft studio reflections so the metal blades and ducts read as metal at night; low, so the palette stays Mutiny's.
 const pmrem=new T.PMREMGenerator(gl);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.32;pmrem.dispose();
 const physical=new T.Group();scene.add(physical);
 const root=mount.closest("[data-mutiny-root]")!;
 const css=(token:string)=>getComputedStyle(root).getPropertyValue(token).trim();
 const color=(token:string,fallback:string)=>{const v=css(token);return new T.Color(v||css(fallback));};
 const m=(token:string,metalness=.46,roughness=.44)=>new T.MeshStandardMaterial({color:color(token,"--mutiny-text"),metalness,roughness});
 const slab=m("--mutiny-border",.1,.76), steel=m("--mutiny-muted"), dark=m("--mutiny-panel",.25,.65), zinc=m("--mutiny-text");
 const louver=m("--mutiny-accent",.6,.34), brass=m("--mutiny-warning",.48,.37), red=m("--mutiny-danger",.32,.31);
 const accent=color("--mutiny-accent","--mutiny-text"); const danger=color("--mutiny-danger","--mutiny-warning");
 const glow=new T.MeshStandardMaterial({color:accent,emissive:accent,emissiveIntensity:2.4});
 const hit=m("--mutiny-danger"); hit.emissive=danger; hit.emissiveIntensity=1.22;
 const box=(x:number,y:number,z:number,a:number,b:number,c:number,mat=steel,parent:T.Object3D=physical)=>{
  const o=new T.Mesh(new T.BoxGeometry(a,b,c),mat);o.position.set(x,y,z);parent.add(o);return o;
 };
 const cyl=(x:number,y:number,z:number,r:number,h:number,mat=steel,parent:T.Object3D=physical)=>{
  const o=new T.Mesh(new T.CylinderGeometry(r,r,h,36),mat);o.position.set(x,y,z);parent.add(o);return o;
 };
 const rod=(a:T.Vector3,b:T.Vector3,r:number,mat:T.Material,parent:T.Object3D=physical)=>{
  const o=cyl(0,0,0,r,a.distanceTo(b),mat as T.MeshStandardMaterial,parent);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());return o;
 };
 const light=(x:number,y:number,z:number,power:number,token:string)=>{
  box(x,y,z,.65,.045,.15,glow); const lamp=new T.PointLight(color(token,"--mutiny-text"),power,10,1.65);lamp.position.set(x,y-.15,z+.08);scene.add(lamp);
 };
 scene.add(new T.HemisphereLight(color("--mutiny-text","--mutiny-accent"),color("--mutiny-accent","--mutiny-text"),1.5));
 const spot=new T.DirectionalLight(accent,1.5);spot.position.set(3,7,2);scene.add(spot);
 const side=new T.DirectionalLight(color("--mutiny-warning","--mutiny-accent"),.80);side.position.set(-3,4,-3);scene.add(side);
 const cityFill=new T.DirectionalLight(color("--mutiny-viewer-hover","--mutiny-accent"),.55);cityFill.position.set(-6,2.5,5);scene.add(cityFill);
 box(0,-.24,0,12,.45,9,slab);box(0,-.48,0,14,.08,10,dark);
 const grid=new T.GridHelper(12,24,color("--mutiny-border","--mutiny-text"),color("--mutiny-border","--mutiny-text"));
 grid.position.y=-.006;grid.scale.z=.75; grid.material.transparent=true;grid.material.opacity=.3;scene.add(grid);
 // Night dressing, all illustrative and none of it in the proof. Kept out of the louver/link/jackshaft volume
 // (x -2.3..1.4, y 0..2.45, z .85..1.45) and off the contact camera's sight line.
 // The building under the roof, its parapets and a raised rear deck that carries the rooftop units below.
 box(0,-.25,-7,14,.5,4,slab);
 for(const x of [-6.9,6.9]){box(x,.25,-2,.2,1.4,14,dark);box(x,1.0,-2,.28,.06,14.08,zinc);}
 for(const z of [-8.9,4.9]){box(0,.25,z,14,1.4,.2,dark);box(0,1.0,z,14.08,.06,.28,zinc);}
 // Plant: supply/return/axial ducts to a rear header, flanged; insulated pipes with valves; tray; panels; door.
 const lamp=new T.MeshStandardMaterial({color:color("--mutiny-warning","--mutiny-accent"),emissive:color("--mutiny-warning","--mutiny-accent"),emissiveIntensity:1.6});
 box(.6,2.05,-3.45,9.6,.62,.5,steel);for(let x=-4;x<=5.2;x+=1.2)box(x,2.05,-3.45,.05,.7,.58,zinc);
 for(const x of [-3.2,.05,2.28]){box(x,1.75,-1.15,.7,.75,.45,steel);box(x,1.95,-2.3,.7,.5,1.8,steel);box(x,1.42,-1.15,.78,.06,.53,zinc);}
 const pipe=(a:T.Vector3,b:T.Vector3,r:number,mat:T.Material)=>rod(a,b,r,mat);
 pipe(new T.Vector3(-4.1,.35,-3.55),new T.Vector3(5.9,.35,-3.55),.09,zinc);pipe(new T.Vector3(-4.1,.62,-3.55),new T.Vector3(5.9,.62,-3.55),.07,zinc);
 pipe(new T.Vector3(-4.1,.84,-3.6),new T.Vector3(5.9,.84,-3.6),.035,brass);
 for(let x=-3.6;x<=5.6;x+=1.5)box(x,.25,-3.55,.08,.5,.22,dark);
 const wheel=new T.TorusGeometry(.12,.02,8,24);
 for(const x of [-1.1,3.9]){const v=new T.Mesh(wheel,red);v.position.set(x,.35,-3.35);physical.add(v);box(x,.35,-3.45,.06,.06,.2,zinc);}
 box(.6,2.3,-2.55,9.4,.05,.3,dark);for(const [i,k] of [zinc,brass,louver,zinc].entries())pipe(new T.Vector3(-4,2.34,-2.65+i*.065),new T.Vector3(5.2,2.34,-2.65+i*.065),.016,k);
 for(const [z,h] of [[-2.8,.9],[-1.95,.6]] as const){box(-4.1,1.15,z,.12,1.5,h,dark);box(-4.03,1.6,z-h/2+.12,.02,.05,.05,glow);box(-4.03,1.6,z-h/2+.22,.02,.05,.05,lamp);}
 box(-4.16,1.05,.15,.06,2.1,.95,dark);box(-4.12,2.2,.15,.04,.14,.4,glow);
 cyl(-4.05,.3,.78,.07,.5,red);
 // Rooftop units outside the room: condensers, a vent stack, an access hatch and walkway pads.
 for(const z of [1.7,3.1]){box(-5.2,.45,z,1.2,.9,1.1,steel);const f=cyl(-5.2,.91,z,.38,.04,dark);f.rotation.set(0,0,0);cyl(-5.2,.93,z,.06,.03,zinc);}
 cyl(5.6,.9,-4,.16,1.8,steel);cyl(5.6,1.86,-4,.26,.1,zinc);
 box(4.7,.12,3.6,1.1,.24,1.1,steel);box(4.7,.25,3.6,1.16,.04,1.16,zinc);
 const pad=new T.MeshStandardMaterial({color:color("--mutiny-muted","--mutiny-text").multiplyScalar(.42),roughness:.9,metalness:0});
 for(let z=1.95;z<=4.3;z+=.55)box(2.2,.02,z,.9,.03,.42,pad);
 // Roof membrane: seams, a drain sump and weathering on a thin overlay above the proof plinth.
 const sheet=document.createElement("canvas");sheet.width=1200;sheet.height=900;const sg=sheet.getContext("2d")!;
 sg.fillStyle="rgb(214,214,214)";sg.fillRect(0,0,1200,900);
 for(let i=0;i<60;i++){sg.fillStyle=`rgba(0,0,0,${.03+.05*((i*37)%11)/11})`;sg.beginPath();sg.ellipse((i*397)%1200,(i*251)%900,40+(i*13)%90,25+(i*7)%60,i,0,6.3);sg.fill();}
 sg.fillStyle="rgba(0,0,0,.35)";for(let x=0;x<1200;x+=100)sg.fillRect(x,0,3,900);for(let y=0;y<900;y+=150)sg.fillRect(0,y,1200,2);
 sg.fillStyle="rgba(255,255,255,.5)";for(let x=50;x<1200;x+=100)sg.fillRect(x,0,1,900);
 const membrane=new T.CanvasTexture(sheet);membrane.colorSpace=T.SRGBColorSpace;membrane.anisotropy=8;
 const roofSheet=new T.MeshStandardMaterial({map:membrane,color:color("--mutiny-border","--mutiny-text"),roughness:.85,metalness:.05});
 const overlay=new T.Mesh(new T.PlaneGeometry(12,9),roofSheet);overlay.rotation.x=-Math.PI/2;overlay.position.y=-.012;physical.add(overlay);
 cyl(3.2,-.008,3.4,.16,.01,dark);cyl(-2.6,-.008,3.3,.16,.01,dark);
 for(const [x,z] of [[1.55,4.3],[2.85,4.3],[1.55,2.0],[2.85,2.0]] as const){cyl(x,.25,z,.04,.5,dark);box(x,.52,z,.1,.05,.1,lamp);}
 // Roof and wall are cut away at the front; the full hinge/end bay remains visible.
 box(-4.25,1.2,-1.65,.14,2.4,4.5,dark);box(1.5,1.27,-3.8,9,2.54,.18,dark);
 for(const x of [-4.15,-1.8,1.53,5.15]){ box(x,1.25,-2.9,.14,2.5,.16,zinc);box(x,2.48,-1.8,.12,.13,4.25,steel);}
 box(.5,2.62,-2.9,9.5,.19,1.8,slab);box(1.1,2.66,-2.05,8.2,.09,.17,zinc);
 light(-2.4,2.34,-1.68,9,"--mutiny-accent");light(2.55,2.31,-1,10,"--mutiny-warning");light(.6,2.34,.9,6,"--mutiny-accent");
 for(let i=0;i<13;i++){
  let hg=.2+((i*13)%9)*.16;box(-7.2+i*1.05,hg*.5,-6.5, .72,hg,.85,dark);
 }
 // M226: actual eight blades, linked geometry with pitch 240 mm and crank radius 150 mm.
 const X=-.55,Z=1.18,Y=.22;
 for(const x of [X-1.59,X+1.59])box(x,Y+1,.12+Z,.145,2.12,.20,zinc);
 for(const y of [Y,Y+2])box(X,y,Z+.12,3.31,.14,.22,zinc);
 const motors:T.Group[]=[];
 for(let i=0;i<8;i++){
   const moving=new T.Group();moving.position.set(X,Y+.16+.24*i,Z);physical.add(moving);motors.push(moving);
   box(0,0,0,3,.255,.012,louver,moving);box(0,-.116,0,3,.034,.018,steel,moving);
   box(0,.116,0,3,.021,.018,zinc,moving);
   cyl(X+1.53,moving.position.y,Z,.024,.07,zinc).rotation.z=Math.PI/2;
 }
 const bx=X+1.69,L0=Y+.16;
 const pins=[0,1,2,3,4,5,6,7].map(i=>rod(new T.Vector3(bx,L0+i*.24,Z),new T.Vector3(bx,L0+i*.24,Z-.15),.009,brass));
 const link=box(bx,L0+.84,Z,.024,1.68,.008,brass);
 const shaft=cyl(bx,L0+.84,Z-.159,.01,1.87,zinc);
 const journal=box(bx,L0+.84,Z-.159,.024,.02,.02,zinc);
 const ext=box(bx,L0+.84,Z-.159,.028,.04,.035,new T.MeshStandardMaterial({color:accent,transparent:true,opacity:.4,wireframe:true}));
 const fx=new T.Group();physical.add(fx); const wires:T.Mesh[]=[];
 for(let k=0;k<14;k++){const a=k*2.399963;wires.push(rod(new T.Vector3(),new T.Vector3(.06*Math.cos(a),.09*Math.sin(a),.04*Math.sin(k)),.002,hit,fx));}
 // Exposed drives are section illustrations; the motion receipt covers the selected pair only.
 const rotor=(x:number,y:number,z:number,r:number,n:number,kind:string)=>{
  const g=new T.Group();g.position.set(x,y,z);physical.add(g);
  const unit=cyl(0,0,0,r*.18,.14,zinc,g);unit.rotation.x=Math.PI/2;
  const housing=new T.Mesh(new T.TorusGeometry(r*1.08,r*.085,10,68),steel);
  housing.position.set(x,y,z-.04);physical.add(housing);
  for(let i=0;i<n;i++){
   const arm=new T.Group();arm.rotation.z=i*Math.PI*2/n;g.add(arm);const fin=box(0,r*.6,0,r*.23,r*.68,.025,kind==="pitch"?louver:steel,arm);fin.rotation.y=.21;
  }return g;
 };
 for(const x of [-3.2,.05,2.28]){box(x,.7,-.91,1.27,1.37,1.05,dark);for(const s of [-1,1])box(x+.6*s,.7,-.39,.043,1.42,.13,zinc);}
 const supply=rotor(-3.2,.73,-.34,.455,13,"supply"), ret=rotor(.05,.73,-.32,.455,9,"return"), axial=rotor(2.28,.73,-.34,.455,9,"pitch");
 const motor=rotor(.86,.4,-.31,.18,6,"motor");
 for(const y of [.22,.52])rod(new T.Vector3(.34,.73+(y-.4),-.314),new T.Vector3(.86,y,-.314),.016,brass);
 const roof=rotor(2.8,2.93,-2.9,.29,12,"wind");roof.rotation.x=-Math.PI/2;
 cyl(2.8,2.72,-2.9,.16,.23,zinc);
 for(const x of [-2.75,3.4]){box(x,.9,-2.1,1.18,1.18,2.1,steel);for(let j=0;j<5;j++)box(x,.48+j*.21,-.99,1.1,.12,.07,dark);}
 box(3.83,.75,-.8,.98,1.40,.85,slab);for(let i=0;i<5;i++)box(3.83,.25+.22*i,-.345,.87,.11,.036,zinc);
 for(let i=0;i<12;i++){box(3.3+i*.13,.023,1.7,.07,.009,.19,brass);}
 // Theme-dependent context: sky, city and the building's lit facade, rebuilt when the colour scheme changes.
 let context:ReturnType<typeof nightCity>|null=null,dressedFor="";
 const tone=(n:string)=>color("--mutiny-"+n,"--mutiny-text");
 function dress(){
  const c=nightCity(tone,{ground:-42,pitch:64,street:14,blocks:6,centre:[0,-2],clear:46,sky:620,fog:[14,400],seed:184,
   height:(far,r)=>far<75?6+r()**2*18:far>150&&r()<.1?55+r()*50:8+r()**2*(far<150?35:60)});
  const own=glazing(c.lit,c.glassTone,c.frameTone,.24,1840);
  for(const t of [own.map,own.glow])t.repeat.set(14/36,41.5/160);
  const body=new T.Mesh(new T.BoxGeometry(14,41.5,14),c.glass(own,1));body.position.set(0,-21.25,-2);c.group.add(body);
  return c;
 }
 const np=new T.Vector3(), target=new T.Vector3();
 const resize=()=>{const w=Math.max(1,mount.clientWidth),h=Math.max(1,mount.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();gl.setSize(w,h,false)};
 const ro=new ResizeObserver(resize);ro.observe(mount);resize();
 function draw(t:number,angle:number,input:Inputs,strike:boolean,mode:"bay"|"contact"="bay",running=false){
  const bg=color("--mutiny-surface","--mutiny-panel");scene.background=bg;
  const surf=css("--mutiny-surface");
  if(surf!==dressedFor){
   dressedFor=surf;
   if(context){scene.remove(context.group);context.group.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){o.geometry.dispose();(o.material as T.Material).dispose();}});}
   context=dress();scene.add(context.group);
  }
  scene.fog=context!.fog;
  louver.color.copy(color("--mutiny-accent","--mutiny-text"));roofSheet.color.copy(color("--mutiny-border","--mutiny-text"));steel.color.copy(color("--mutiny-muted","--mutiny-text"));slab.color.copy(color("--mutiny-border","--mutiny-text")); dark.color.copy(color("--mutiny-panel","--mutiny-panel"));
  const p=position(angle);
  for(let i=0;i<8;i++){
   motors[i].rotation.x=angle*Math.PI/180;
   const y=L0+i*.24, b=new T.Vector3(bx,y+p.x/1000,Z-p.y/1000),a=new T.Vector3(bx,y,Z);
   pins[i].position.copy(a).add(b).multiplyScalar(.5);pins[i].quaternion.setFromUnitVectors(np.set(0,1,0),b.clone().sub(a).normalize());
  }
  link.position.set(bx,L0+.84+p.x/1000,Z-p.y/1000);link.material=strike?hit:brass;
  shaft.position.z=journal.position.z=ext.position.z=Z-input.shaftMm/1000;shaft.material=journal.material=strike?hit:zinc;
  shaft.visible=journal.visible=!input.outer;ext.visible=input.outer;
  fx.position.set(bx,L0+.84,(link.position.z+journal.position.z)*.5);fx.visible=strike;
  fx.scale.setScalar(.9+.42*Math.sin(22*t)**2);
  supply.rotation.z=running?4*t:0;ret.rotation.z=running?-3.1*t:0;axial.rotation.z=running?6.1*t:0;motor.rotation.z=running?-6.2*t:0;roof.rotation.z=1.38*t;
  if(mode==="contact"){
    camera.position.set(bx+1.07,L0+1.33,Z-.65);
    target.set(bx-.16,L0+.85,Z-.12);
  }else{
    camera.position.set(6.15,4.1,7.1);
    target.set(.15,1.05,-.65);
  }
  camera.lookAt(target); gl.render(scene,camera);
 }
 return {draw,dispose(){ro.disconnect();gl.dispose();mount.removeChild(gl.domElement);}};
}
