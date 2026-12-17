// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {iris,coupon} from './model.mjs';
const RAD=Math.PI/180, pi=Math.PI;
const group=(parent,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g};
export function createScene(canvas,host){
 const st=getComputedStyle(host);
 const color=(varName)=>new T.Color(st.getPropertyValue(varName).trim());
 const c={accent:color('--mutiny-accent'),muted:color('--mutiny-muted'),edge:color('--mutiny-border'),
  dark:color('--mutiny-canvas').multiplyScalar(.40),text:color('--mutiny-text')};
 const occupied=new T.Color(.07,.16,.13); // field / landscape only
 const steel=new T.Color(.21,.28,.35), u=0xe3ecff, amber=0xffb65c, red=0xff4024;
 const material=(color,a={})=>new T.MeshStandardMaterial({color,roughness:.72,metalness:.22,...a});
 const road=material(0x192131), concrete=material(0x465261), structure=material(steel),
  roof=material(c.accent.clone().lerp(new T.Color(0x344758),.48),{roughness:.43,metalness:.47}),
  white=material(0xaabed4), turf=material(occupied), glass=material(0x42607b,{roughness:.19,metalness:.68}),
  ink=material(0x07101b), led=material(0x8dc8ff,{emissive:0x408ddd,emissiveIntensity:1.5}),
  amberMat=material(amber,{emissive:amber,emissiveIntensity:1.0}), tipMat=material(0x85bfd2);
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,alpha:false});}catch{return null;}
 renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.48;
 const scene=new T.Scene();scene.background=new T.Color(0x0b1220);scene.fog=new T.FogExp2(0x101b2c,.0008);
 const camera=new T.PerspectiveCamera(34,1,.1,1300); camera.up.set(0,0,1);
 scene.add(new T.HemisphereLight(0xc6dfff,0x342a40,1.9));
 const sun=new T.DirectionalLight(0xb7dafa,3.4);sun.position.set(-30,70,85);scene.add(sun);
 const rim=new T.DirectionalLight(0xfcac64,1.9);rim.position.set(140,-100,35);scene.add(rim);
 const unit=new T.BoxGeometry(1,1,1);
 function box(g,m,x,y,z,w,d,h){
  const b=new T.Mesh(unit,m);b.position.set(x,y,z);b.scale.set(w,d,h);g.add(b);return b;
 }
 function beam(g,m,a,b,w=.12,d=w){
  const from=new T.Vector3(...a),to=new T.Vector3(...b);
  const x=box(g,m,0,0,0,w,d,from.distanceTo(to));x.position.copy(from).lerp(to,.5);
  x.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),to.sub(from).normalize());return x;
 }
 function ring(g,m,outer,inner,z,n=64){
  const x=new T.Mesh(new T.RingGeometry(inner,outer,n),m);x.position.z=z;g.add(x);return x;
 }
 function tube(g,m,r,x,y,z,h,segments=24){
  const mesh=new T.Mesh(new T.CylinderGeometry(r,r,h,segments),m);mesh.rotation.x=pi/2;mesh.position.set(x,y,z);g.add(mesh);return mesh;
 }
 const ground=group(scene);
 box(ground,road,0,0,-1,654,430,1);
 for(let i=-310;i<=310;i+=10)box(ground,structure,i,0,-.47,.09,400,.015);
 for(let i=-200;i<=200;i+=10)box(ground,structure,0,i,-.47,640,.09,.015);
 for(let i=-285;i<295;i+=9)box(ground,white,i,-72,.002,2.6,.14,.025);
 for(let i=-260;i<290;i+=18)for(const j of [-87,62])box(ground,led,i,j,.1,.12,1,.19);
 const stadium=group(scene,-65,0,0);
 for(let i=-1;i<=1;i++)box(stadium,concrete,0,i*24,1,147,50,2);
 box(stadium,turf,0,0,2.15,105,65,.17);
 for(let i=-49;i<=49;i+=7)box(stadium,material(i%2?0x253b31:0x354b3b),i,0,2.24,6.9,65,.025);
 for(const x of [-52.5,52.5,0])box(stadium,white,x,0,2.27,.18,65,.018);
 for(const y of [-32.5,32.5])box(stadium,white,0,y,2.27,105,.18,.018);
 ring(stadium,white,9.15,9.0,2.285);
 for(const sign of [-1,1]){
   for(let i=0;i<11;i++)box(stadium,i%3===0?glass:structure,0,sign*(35+i*1.25),3+i*1.7,130+2*i,1.4,1.5);
   for(let i=0;i<11;i++)box(stadium,i%3===0?glass:structure,sign*(54+i*1.4),0,3+i*1.7,1.6,65,1.4);
   for(const x of [-121,-69,69,121]){
    box(stadium,concrete,x,sign*49,22,2.8,2.8,44);
    beam(stadium,white,[x,sign*49,24],[x,sign*49,46],.38);
    box(stadium,led,x,sign*47,45,5.0,.35,1.9);
   }
 }
 for (const y of [-39,-34,34,39]){box(stadium,structure,0,y,44.55,248,.6,.38);box(stadium,white,0,y,44.77,248,.18,.013);}
 const leaf=[];
 for(const s of [-1,1]){
  const z=s<0?45:45.9; const g=group(stadium,s*30,0,z);leaf.push(g);
  box(g,roof,0,0,0,62,82,.6);
  for(let x=-30;x<=30;x+=5){
   beam(g,white,[x,-41,.4],[x,41,.4],.24);
   for(const y of [-39,-34,34,39])if(Math.abs(x)===30)tube(g,structure,.46,x,y,-.45,.2,10);
  }
  for(const y of [-41,41])box(g,led,0,y,.22,62,.18,.16);
  box(g,white,-s*31,0,.22,.23,82,.18);
 }
 const court=group(scene,90,-13,0);
 box(court,concrete,0,0,.65,46,45,1.30);
 box(court,material(0x8c5b3e),0,0,1.33,29,17,.05);
 for(const x of [-14.5,0,14.5])box(court,white,x,0,1.37,.07,17,.018);
 for(const y of [-8.5,8.5])box(court,white,0,y,1.37,29,.075,.018);
 ring(court,white,1.86,1.80,1.375,42);
 for(const sign of [-1,1]){
  for(let i=0;i<5;i++)box(court,glass,0,sign*(10+i*1.42),1.8+i*.6,36,1.17,.8);
 }
 for(let i=0;i<16;i++){
  const a=i*pi/8,x=Math.cos(a)*15,y=Math.sin(a)*15;
  box(court,structure,x,y,5.7,.42,.42,11.4);
  box(court,led,x,y,10.3,.65,.65,.11);
  beam(court,white,[x,y,11.6],[Math.cos(a)*6,Math.sin(a)*6,12],.18);
 }
 ring(court,structure,15.15,14.78,11.60);ring(court,white,15.25,15.13,11.64);
 ring(court,structure,6.32,5.94,12.02);
 const petalGroups=[],tipMaterials=[];
 for(let i=0;i<8;i++){
  const ax=group(court);ax.rotation.z=i*pi/4;
  const mount=group(ax,...iris.pivot);mount.rotation.y=iris.tilt*RAD;
  const wing=group(mount);petalGroups.push(wing);
  tipMaterials[i]=tipMat.clone();
  box(wing,tipMaterials[i],...iris.tip,...iris.tipHalf.map(v=>2*v));
  // Cosmetic support members: distinct palette; their contacts are not certified.
  for(const x of [iris.tip[0]-.55,iris.tip[0]+.55])
    beam(wing,structure,[0,0,0],[x,iris.tip[1]+.22,iris.tip[2]+.19],.19);
  for(const t of [.15,.32,.48,.64,.80]){
    box(wing,roof,iris.tip[0]*t,iris.tip[1]*t,iris.tip[2]*t,2.0,.88,.13).rotation.x=-.45;
  }
 }
 const board=group(court,iris.scoreAt[0],iris.scoreAt[1],4.65);
 const boardMat=material(0x1f344d);
 box(board,boardMat,0,0,0,4,4,3);
 for(const sign of [-1,1]){
  box(board,ink,0,sign*2.04,.10,3.55,.08,1.95);
  for(const x of [-.92,.92])for(const z of [.39,-.02,-.43])box(board,led,x,sign*2.105,z,.61,.075,.095);
  box(board,amberMat,0,sign*2.125,1.08,3.78,.065,.085);
 }
 const hang=beam(court,white,[.35,0,6.15],[.35,0,12],.083);
 const flare=new T.PointLight(red,0,28,2);court.add(flare);
 const orb=new T.Mesh(new T.SphereGeometry(.24,18,14),new T.MeshBasicMaterial({color:red}));orb.visible=false;court.add(orb);
 const vel=group(scene,118,91,0);
 ring(vel,structure,42,26,.21);ring(vel,white,40.01,39.8,.23);
 tube(vel,concrete,1.2,0,0,1.5,3.0);
 const radial=[];
 for(let i=0;i<6;i++){
  const g=group(vel);radial.push(g);
  box(g,i===0?roof:structure,...coupon.armCenter,40,3,.7).position.z+=i*.9;
  for(let x=4;x<=40;x+=4)box(g,white,x,0,1.9+i*.9,.10,2.9,.08);
 }
 box(vel,amberMat,...coupon.mastCenter,1.2,1.2,4);
 const annex=group(scene,-20,98,0);
 box(annex,glass,0,0,2,62,28,4);
 const cushions=[],folds=[],arches=[];
 for(let i=0;i<3;i++){const x=new T.Mesh(new T.SphereGeometry(1,18,12),glass);x.position.set(-20+i*9,-20,4.5);x.scale.set(4,.95,.5);annex.add(x);cushions.push(x);}
 for(let i=0;i<4;i++){const x=box(annex,roof,-24+i*12,13,5,11,10,.26);folds.push(x);}
 for(let i=-4;i<=4;i++){
  const g=group(annex,i*5,0,5);
  for(const s of [-1,1])beam(g,white,[0,0,0],[0,s*9,0],.19);
  arches.push(g);
 }
 const camps={opening:{focus:[-65,0,23],cam:[92,-176,123]},iris:{focus:[90,-13,7.6],cam:[119,-52,24]},coupon:{focus:[117,102,1],cam:[178,22,69]},campus:{focus:[5,16,16],cam:[244,-291,214]}};
 function resize(){let {clientWidth:w,clientHeight:h}=canvas;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
 function placeCamera(a,b,t=0){
  const c0=camps[a]??camps.iris,c1=camps[b]??c0;
  const blend=(v,w)=>new T.Vector3(...v).lerp(new T.Vector3(...w),t);
  camera.position.copy(blend(c0.cam,c1.cam));camera.lookAt(blend(c0.focus,c1.focus));
 }
 function draw({pose=35,travel=42,couponPose=55,where='iris',towards=where,blend=0,f,impact=false,which=0,pinLocal=iris.tip}){
  resize();
  leaf.forEach((g,i)=>g.position.x=(i?1:-1)*(30+travel));
  petalGroups.forEach((g,i)=>{g.rotation.x=pose*RAD;tipMaterials[i].emissive.setHex(impact&&i===which?red:0);tipMaterials[i].emissiveIntensity=impact?1.4:0;});
  board.position.z=f.scoreTop-1.5;board.visible=f.roofGeometry;
  hang.visible=f.roofGeometry;hang.position.z=(f.scoreTop+12)/2;hang.scale.z=12-f.scoreTop;
  boardMat.emissive.setHex(impact?red:0);boardMat.emissiveIntensity=impact?.58:0;
  court.updateMatrixWorld(true);
  const pin=petalGroups[which].localToWorld(new T.Vector3(...pinLocal)); court.worldToLocal(pin);
  orb.position.copy(pin);flare.position.copy(pin);orb.visible=impact;flare.intensity=impact?72:0;
  radial.forEach((g,i)=>g.rotation.z=(couponPose+i*25)*RAD);
  cushions.forEach((m,i)=>m.scale.z=Math.max(.1,1.2-f.deflation*.009)+(2-i)*.025);
  folds.forEach((m,i)=>{m.rotation.x=(i%2?-1:1)*f.foldMm*.002;m.position.x=-24+i*(12-(170-f.foldMm)*.02);});
  arches.forEach((m,i)=>m.rotation.x=Math.sin((i+1)/10*pi)*f.travelPct*.005);
  placeCamera(where,towards,blend);
  renderer.render(scene,camera);
 }
 return {draw,renderer};
}
