// SPDX-License-Identifier: Apache-2.0
import * as THREE from 'three';
import {geom} from './model.mjs';
const m=(c,roughness=.72,metalness=.17)=>new THREE.MeshStandardMaterial({color:c,roughness,metalness});
const V=(x,y,z)=>new THREE.Vector3(x,z,y);
export function createScene(canvas,root){
 let r;try{r=new THREE.WebGLRenderer({canvas,antialias:true});}catch{return null;}
 r.setPixelRatio(Math.min(devicePixelRatio,1.65));r.outputColorSpace=THREE.SRGBColorSpace;r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.38;
 const s=new THREE.Scene(), c=new THREE.PerspectiveCamera(36,1,.12,160), layer=new THREE.Group();s.add(layer);
 const steel=m(0x263243),slate=m(0x354356),rail=m(0x8499a5,.32,.55),concrete=m(0x4a5364),
 amber=m(0xf2ac5c,.22,.20), dark=m(0x101b26), green=m(0x668970),ghost=m(0x7381bb),
 moving=m(0x88aacc,.33,.58), tubeMat=m(0xff8666,.31,.55), wire=m(0x687583,.24,.69);
 const lamp=m(0xffd497);lamp.emissive.setHex(0xffa651);lamp.emissiveIntensity=1.6;
 const marker=m(0xbddde8);marker.emissive.setHex(0x6cb7d4);marker.emissiveIntensity=.42;
 const sizes=new Map();
 function box(host,a,b,h,x,y,z,mat){
  const key=[a,b,h].join(',');let g=sizes.get(key);
  if(!g){g=new THREE.BoxGeometry(a,h,b);sizes.set(key,g);}
  const q=new THREE.Mesh(g,mat);q.position.copy(V(x,y,z));host.add(q);return q;
 }
 function beam(host,a,b,r,mat){const q=new THREE.Mesh(new THREE.CylinderGeometry(r,r,a.distanceTo(b),6),mat);q.position.copy(a).lerp(b,.5);q.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize());host.add(q);return q;}
 const ambient=new THREE.HemisphereLight(0xb9d8ff,0x2c2d32,2.2);s.add(ambient);
 const sun=new THREE.DirectionalLight(0xa2ccff,2.0);sun.position.set(15,27,11);s.add(sun);
 const bounce=new THREE.DirectionalLight(0xffbb8a,1.2);bounce.position.set(-10,17,-9);s.add(bounce);
 box(layer,42,40,.2,1,0,-.1,steel);box(layer,15,19,.035,-5,0,.016,concrete);
 for(let k=-12;k<=12;k+=2)box(layer,18,.018,.006,-4,k,.024,slate);
 for(let k=0;k<8;k++){
  const z=k*3.5;
  box(layer,4.75,8.1,.22,-3.55,0,z,concrete);
  box(layer,.18,8.2,.28,-1.15,0,z+.18,slate);
  for(const y of [-3.9,3.9]){box(layer,.25,.25,3.5,-1.2,y,z+1.75,rail);box(layer,.25,.25,3.5,-5.85,y,z+1.75,steel);}
  box(layer,.22,7.9,.12,-1.41,0,z+2.9,steel);
  box(layer,.13,.54,.05,-1.3,-2.5,z+2.84,lamp);box(layer,.13,.54,.05,-1.3,2.5,z+2.84,lamp);
  for(const y of [-2.5,-.5,1.55]){
   box(layer,.16,.12,2.42,-2.48,y-.48,z+1.22,rail);box(layer,.16,.12,2.42,-2.48,y+.48,z+1.22,rail);
   box(layer,.18,1,.13,-2.48,y,z+2.46,rail);
  }
  for(let j=0;j<9;j++)box(layer,.07,.12,.024,-1.04,-3.66+j*.84,z+.22,amber);
 }
 for(const y of [-.47,.47]){
  box(layer,.17,.13,32,-.68,y,16,rail);box(layer,.15,.13,32,-.22,y,16,rail);
 }
 for(let k=0;k<48;k++){
  const z=k*.67;
  for(const y of [-.47,.47])beam(layer,V(-.63,y,z),V(-.3,y,z+.67),.022,rail);
  box(layer,.68,1.08,.065,-.47,0,z,rail);
 }
 for(let k=0;k<4;k++){
  const z=k*7;
  for(const y of [-.61,.61])box(layer,1.05,.07,.08,-.72,y,z+.13,rail);
 }
 for(let k=0;k<16;k++){const z=12.5+k*.18;box(layer,.06,.06,.08,-.117,-.07,z,amber);}
 const cage=new THREE.Group(), tube=new THREE.Group();layer.add(cage,tube);
 // Exact outer box, drawn as framed perforated panels/edges; bounding volume is the proof object.
 const cageFloor=box(cage,1.5,3,.13,.75,0,.065,moving), cageRoof=box(cage,1.5,3,.10,.75,0,2.25,moving);
 for(const x of [.035,1.465]) for(const y of [-1.465,1.465])box(cage,.07,.07,2.3,x,y,1.15,moving);
 for(const x of [.035,1.465]){
  box(cage,.07,3,.065,x,0,.9,moving);
  for(let i=-10;i<=10;i++)box(cage,.022,.022,1.22,x,i*.14,.74,wire);
 }
 for(const y of [-1.465,1.465])for(let j=0;j<8;j++)box(cage,.022,.038,1.22,.065+j*.195,y,.73,wire);
 for(const y of [-.95,.95])box(cage,1.1,.30,.055,.75,y,2.17,lamp);
 for(let i=0;i<7;i++)box(cage,.10,.125,.015,1.2,-1.30+i*.40,.14,amber);
 const tubeSolid=box(tube,1,.08,.05,0,0,14.025,tubeMat), flash=new THREE.PointLight(0xff7b4a,0,12,2);s.add(flash);
 const impact=new THREE.Mesh(new THREE.SphereGeometry(.102,16,8),new THREE.MeshBasicMaterial({color:0xff8251}));layer.add(impact);
 const car1=new THREE.Group(),car2=new THREE.Group(),vac=new THREE.Group(),dumb=new THREE.Group();layer.add(car1,car2,vac,dumb);
 for(const [car,y,h,mat] of [[car1,-2.5,2,green],[car2,-.5,2,ghost],[vac,1.55,1.72,rail],[dumb,3.1,.8,amber]]){
  box(car,.76,.87,.09,-2.85,y,.09,mat);box(car,.76,.87,.09,-2.85,y,h,mat);box(car,.09,.78,h,-3.22,y,h/2,mat);
  for(const shift of [-.40,.4])box(car,.72,.04,h,-2.87,y+shift,h/2,mat);
 }
 const freight=[box(layer,.13,2.55,1.2,-1.48,2.42,.6,marker),box(layer,.13,2.55,1.2,-1.48,2.42,1.8,rail)];
 const doors=[box(layer,.11,.55,1.95,-2.42,-2.78,1.04,slate),box(layer,.11,.55,1.95,-2.42,-2.22,1.04,slate),
  box(layer,.11,.46,1.95,-2.42,-.73,1.04,slate),box(layer,.11,.46,1.95,-2.50,-.27,1.04,rail)];
 const buildings=new THREE.Group();s.add(buildings);
 for(let k=0;k<16;k++){let x=-14-k%4*5,y=-18+Math.floor(k/4)*12,z=3+(k*11)%17;
  box(buildings,3.8,6,z,x,y,z/2,steel);
  for(let j=1;j<z;j+=2.4)for(let i=-2;i<=2;i++)if((i+j+k)%3<1.5)box(buildings,.015,.46,.2,x+1.905,y+i*.85,j,marker);
 }
 const token=name=>getComputedStyle(root).getPropertyValue('--mutiny-'+name).trim();
 return {
 draw({pose=0,overhang=200,hit=false,lens='detail',u=0}){
  const accent=token('accent'), danger=token('danger'), bg=token('viewer-background'), muted=token('muted');
  if(bg){s.background=new THREE.Color(bg).multiplyScalar(.39);s.fog=new THREE.FogExp2(s.background,.014);}
  if(accent)moving.color.set(hit&&danger?danger:accent);
  if(muted)slate.color.set(muted).multiplyScalar(.43);
  if(danger){tubeMat.color.set(hit?danger:0xff986c);impact.material.color.set(danger);flash.color.set(danger);}
  moving.emissive.copy(moving.color);moving.emissiveIntensity=hit?.62:.08;
  tubeMat.emissive.copy(tubeMat.color);tubeMat.emissiveIntensity=hit?1.20:.17;
  cage.position.y=pose;
  const tip=overhang/1000-.05,len=tip-geom.tubeStart;
  tubeSolid.scale.x=len;tubeSolid.position.x=(tip+geom.tubeStart)/2;
  impact.visible=hit;impact.position.copy(V(Math.max(.015,tip/2),0,14.025));flash.position.copy(impact.position);flash.intensity=hit?25:0;
  car1.position.y=3.8*u;car2.position.y=7.6*u;vac.position.y=22+3*u;dumb.position.y=5-4*u;
  const a=Math.sin(u*Math.PI/2);
  freight[0].position.y=.6-.42*a;freight[1].position.y=1.8+.42*a;
  doors[0].position.z=-2.78-.30*a;doors[1].position.z=-2.22+.30*a;doors[2].position.z=-.73-.23*a;doors[3].position.z=-.27-.46*a;
  if(lens==='wide'){c.position.copy(V(30,32,31));c.lookAt(V(-2,0,15));}
  else if(lens==='core'){c.position.copy(V(10,12,15));c.lookAt(V(-3,0,10));}
  else{const z=Math.min(27,Math.max(8,pose+1.45));c.position.copy(V(9,-13,z+4));c.lookAt(V(-.23,0,z));}
  const w=canvas.clientWidth||900,h=canvas.clientHeight||500;
  r.setSize(w,h,false);c.aspect=w/h;c.updateProjectionMatrix();r.render(s,c);
 },
 dispose(){r.dispose();for(const g of sizes.values())g.dispose();}
 };
}
