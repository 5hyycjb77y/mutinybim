// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {size,type Settings} from "./model";
export function makeScene(canvas:HTMLCanvasElement){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(38,1,.05,60),r=new T.WebGLRenderer({canvas,antialias:true});
 r.setPixelRatio(Math.min(devicePixelRatio,1.5));r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
 r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=.8;
 const keys=["wall","wood","trim","rail","accent","shelf","paper","floor","glass","lamp","danger","dark"];
 const m=Object.fromEntries(keys.map(k=>[k,new T.MeshStandardMaterial({roughness:k==="rail"?.31:.75,metalness:k==="rail"?.63:0})]));
 const group=(p:T.Object3D,x:number,y:number,z:number)=>{const g=new T.Group();p.add(g);g.position.set(x,y,z);return g;};
 const b=(p:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,k:string,bev=.014)=>{
  const geo=bev?new RoundedBoxGeometry(w,h,d,2,Math.min(bev,w/4,h/4,d/4)):new T.BoxGeometry(w,h,d);
  const o=new T.Mesh(geo,m[k]);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;p.add(o);return o;
 };
 const room=group(scene,0,0,0);
 for(let i=0;i<16;i++)b(room,0,-.045,.21+i*.43,10,.075,.423,i%4===1?"wood":"floor",0);
 b(room,0,1.35,-.07,10,2.7,.14,"wall",0);
 b(room,-4.95,1.35,3.5,.1,2.7,7,"wall",0);
 b(room,0,.055,.021,10,.11,.042,"trim");b(room,-4.89,.055,3.4,.04,.11,6.8,"trim");
 for(let i=0;i<19;i++)b(room,-4.7+i*.51,2.38,.015,.018,.53,.028,"trim");
 // Glazed interior panels and ink strokes on pinned plan sheets.
 for(const x of [-3.5,3.55]){
  b(room,x,1.75,.02,1.55,1.08,.045,"trim");
  for(let i=0;i<3;i++)b(room,x-.49+i*.49,1.75,.049,.467,1.015,.024,"glass");
 }
 const draft=group(room,0,1.54,.06);
 for(const [x,y,w] of [[-.68,.1,.5],[.06,.08,.7],[.65,.12,.4],[-.31,-.39,.62]]){
  b(draft,x,y,0,w,.44,.008,"paper");
  for(let j=0;j<5;j++)b(draft,x-.035*j,y+.124-j*.05,.006,w*(.73-j*.08),.006,.005,"trim",0);
  b(draft,x,y+.232,.009,.032,.022,.013,"accent");
 }
 const shelf=b(room,0,.985,.125,size.shelfWidth,size.shelfThickness,size.shelfDepth,"shelf",.005);
 for(const x of [-.78,.78])b(room,x,.91,.07,.031,.13,.143,"rail");
 const table=group(room,0,0,0),topG=group(table,0,size.hinge,0);
 const board=b(topG,0,size.lift,0,size.width,size.thickness,size.depth,"accent",.002);
 for(const x of [-.66,.66]){
  b(table,x,.345,0,.052,.64,.064,"rail");b(table,x,.083,0,.072,.045,.66,"trim");
  for(const z of [-.27,.27])b(table,x,.05,z,.061,.076,.04,"rail");
 }
 b(table,0,.63,0,1.36,.052,.05,"rail");b(table,0,.713,0,1.4,.027,.029,"trim");
 const tables:[T.Group,T.Group][]=[];
 for(const [x,z] of [[-2.25,1.48],[2.23,1.5],[.15,3.18]]){
  const t=group(room,x,0,z),g=group(t,0,.72,0);tables.push([t,g]);
  b(g,0,.018,0,1.6,.025,.8,"wood");
  for(const sx of [-.65,.65]){b(t,sx,.36,0,.055,.68,.056,"rail");b(t,sx,.087,0,.06,.041,.65,"trim");}
 }
 const file=group(room,2.43,0,.47);
 b(file,0,.61,0,1.05,1.22,.82,"trim");
 const drawers=[];
 for(let j=0;j<4;j++){
  const f=group(file,0,.20+j*.295,.42);drawers.push(f);
  b(f,0,0,-.25,.985,.245,.53,"rail");b(f,0,0,.025,.985,.262,.046,"shelf");
  b(f,0,.019,.06,.18,.022,.036,"dark");
  for(let i=0;i<5;i++)b(f,-.37+i*.17,.10,-.13,.015,.16,.39,"paper");
 }
 for(const [x,z] of [[-3.58,2.18],[3.94,2.16]]){
  b(room,x,.75,z,1.22,.058,.62,"wood");
  for(const f of [-.53,.53])b(room,x+f,.355,z,.072,.71,.52,"trim");
  for(let j=0;j<3;j++)b(room,x,.21+j*.16,z+.28,1.13,.145,.044,"shelf");
 }
 // Separate, illustrative furniture phases; the M295 board/shelf pair owns the motion proof.
 const tea=group(room,-3.32,0,3.13), teaH=group(tea,0,.75,.285),teaLeg=group(tea,.40,.08,.22);
 b(tea,0,.735,0,1.03,.04,.57,"wood");
 for(const x of [-.41,.41])b(tea,x,.36,0,.055,.72,.045,"rail");
 b(teaH,0,0,.25,1.02,.026,.5,"shelf");
 b(teaLeg,-.20,.16,0,.43,.030,.044,"rail");b(teaLeg,-.42,.31,0,.055,.59,.055,"rail");
 const meeting=group(room,-2.70,0,.84), slides=[group(meeting,-.43,.77,0),group(meeting,.43,.77,0)];
 for(const [j,x] of [-.44,.44].entries()){
   b(slides[j],0,0,0,.86,.055,.78,"wood");b(meeting,x,.34,0,.065,.65,.60,"rail");
 }
 const fold=[group(meeting,0,.728,0),group(meeting,0,.728,0)];
 b(fold[0],-.125,0,0,.25,.025,.73,"shelf");b(fold[1],.125,0,0,.25,.025,.73,"shelf");
 const plan=group(room,3.71,0,.54), carriage=group(plan,0,0,0);
 b(plan,0,.73,0,1.26,.05,.67,"wood");b(plan,0,.37,0,.84,.70,.44,"trim");
 b(carriage,0,.72,.58,1.2,.035,.52,"shelf");
 for(const x of [-.38,.38])b(carriage,x,.68,.01,.035,.025,1.50,"rail");
 const desk=group(room,-3.64,.78,2.15), upper=group(desk,0,.09,0), gas=[];
 b(upper,0,.026,0,.77,.045,.51,"shelf");
 for(const x of [-.28,.28])for(const q of [-1,1])gas.push({q,o:b(desk,x,.05,0,.023,1,.025,"rail")});
 const tray=group(desk,0,-.10,.12);b(tray,0,0,.07,.62,.033,.32,"dark");
 // Looped path is a section overlay, not a light or a proof volume.
 const guide=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:91},(_,i)=>{
  const t=i*Math.PI/180;return new T.Vector3(-.81,.72+.4*Math.sin(t)+.03*Math.cos(t),-.4*Math.cos(t)+.03*Math.sin(t));})),new T.LineDashedMaterial({color:0xffffff,transparent:true,opacity:.52,dashSize:.026,gapSize:.025}));
 guide.computeLineDistances();table.add(guide);
 const flash=new T.Mesh(new T.SphereGeometry(.047,12,8),m.danger);scene.add(flash);
 const lights=[];
 for(const x of [-3.35,0,3.35]){
  b(room,x,2.51,1.12,.02,.34,.02,"rail");b(room,x,2.29,1.12,.79,.09,.24,"rail");
  b(room,x,2.241,1.12,.72,.017,.17,"lamp");const light=new T.PointLight(0xffffff,x===0?18:10,7,2);light.position.set(x,2.18,1.12);scene.add(light);lights.push(light);
 }
 const amb=new T.HemisphereLight(0xffffff,0xffffff,.43);scene.add(amb);
 const sun=new T.DirectionalLight(0xffffff,.40);sun.position.set(4,6,5.9);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-5});scene.add(sun);
 function scheme(root:HTMLElement){
  const css=getComputedStyle(root), c=(k:string)=>new T.Color(css.getPropertyValue("--mutiny-"+k).trim()),mix=(a:string,v:string,t:number)=>c(a).lerp(c(v),t);
  const col={wall:mix("canvas","muted",.38),wood:mix("muted","warning",.46),trim:mix("panel","text",.20),rail:mix("muted","text",.25),accent:c("accent"),shelf:mix("muted","warning",.32),paper:mix("text","warning",.18),floor:mix("canvas","warning",.16),glass:mix("canvas","selection",.24),lamp:mix("text","warning",.52),danger:c("danger"),dark:c("canvas")};
  for(const [k,v] of Object.entries(col))m[k].color.copy(v);
  m.lamp.emissive.copy(col.lamp);m.lamp.emissiveIntensity=1.55;m.danger.emissive.copy(col.danger);m.danger.emissiveIntensity=.55;
  lights.forEach(l=>l.color.copy(mix("text","warning",.6)));(guide.material as T.LineDashedMaterial).color.copy(c("selection"));
  r.toneMappingExposure=root.closest("[data-mutiny-scheme=light]")?1.08:.80;scene.background=c("canvas");scene.fog=new T.Fog(c("canvas"),12,28);
 }
 function draw(s:Settings,angle:number,hit:number|null,second:boolean,pull:number=0,nest:number=0){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  if(canvas.width!==Math.floor(w*r.getPixelRatio())||canvas.height!==Math.floor(h*r.getPixelRatio()))r.setSize(w,h,false);
  cam.aspect=w/h;cam.fov=w<h?48:38;cam.updateProjectionMatrix();
  const narrow=w<h*1.1;cam.position.set(narrow?3.10:4.1,narrow?2.62:2.89,narrow?4.75:5.3);cam.lookAt(.15,.96,.62);
  const a=angle*Math.PI/180;table.position.z=s.gap+.4+pull;topG.rotation.x=a;
  const strike=hit!==null&&Math.abs(angle-hit)<.16&&pull===0;
  board.material=strike?m.danger:m.accent;shelf.material=strike?m.danger:m.shelf;
  flash.visible=strike;if(strike)flash.position.set(0,.72+.393*Math.sin(a)+.022*Math.cos(a),table.position.z-.393*Math.cos(a)+.022*Math.sin(a));
  tables.forEach(([t,g],i)=>{g.rotation.x=Math.max(0,nest-i*.12)*Math.PI/2;t.position.x=[-2.25,2.23,.15][i];});
  const p=Math.min(1,nest*1.8), q=Math.max(0,(nest-.55)/.45);
  teaH.rotation.x=-(1-p)*Math.PI/2;teaLeg.rotation.y=q*Math.PI/2;
  slides[0].position.x=-.43-.28*p;slides[1].position.x=.43+.28*p;
  fold[0].rotation.z=(1-q)*Math.PI/2;fold[1].rotation.z=-(1-q)*Math.PI/2;
  carriage.position.z=1.0*p;
  upper.position.y=.09+q*.4;
  for(const z of gas){const height=upper.position.y,span=Math.sqrt(Math.max(0,.55*.55-height*height));
    z.o.position.y=height/2;z.o.rotation.x=z.q*Math.atan2(span,height);z.o.scale.y=.55;}
  tray.position.z=.12+.40*p;tray.rotation.x=q*.19;
  drawers.forEach((d,i)=>d.position.z=.42+(i===1||second&&s.broken&&i===2?.55:0));
  file.rotation.x=second&&s.broken?.09:0;
  r.render(scene,cam);
 }
 return {scheme,draw,dispose:()=>r.dispose()};
}
