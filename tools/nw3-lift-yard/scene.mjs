// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {D,mainX,mainZ} from './model.mjs';
const group=(p,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g};
export function createScene(canvas,host){
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,alpha:false});}catch{return null;}
 const css=getComputedStyle(host);
 const token=(k)=>new T.Color(css.getPropertyValue('--mutiny-'+k).trim());
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.08,150);camera.up.set(0,0,1);
 renderer.setPixelRatio(Math.min(1.35,devicePixelRatio));renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.35;
 scene.background=new T.Color(0x080f19);scene.fog=new T.FogExp2(0x0c1524,.015);
 scene.add(new T.HemisphereLight(0xa9c9ee,0x4b3025,1.85));
 const fill=new T.DirectionalLight(0x9dd4fb,2);fill.position.set(-6,-14,16);scene.add(fill);
 const rim=new T.DirectionalLight(0xffca83,2.3);rim.position.set(10,20,12);scene.add(rim);
 const mat=(color,other={})=>new T.MeshStandardMaterial({color,roughness:.67,metalness:.27,...other});
 const steel=mat(token('muted')), machine=mat(token('accent')),
  rubber=mat(0x141923),yellow=mat(0xb78448),glass=mat(0x253d52,{roughness:.25,metalness:.60}),
  light=mat(0xd7e9fd,{emissive:0x9ed4ff,emissiveIntensity:2.0}),floor=mat(0x253241),
  line=mat(0x53607a), cable=mat(0x27344e), guard=mat(0x98aabc), fixed=mat(0x71869f),
  hit=mat(token('danger'),{emissive:token('danger'),emissiveIntensity:1.35});
 const unit=new T.BoxGeometry(1,1,1);
 function box(g,m,x,y,z,a,b,c){
   const mesh=new T.Mesh(unit,m);mesh.position.set(x,y,z);mesh.scale.set(a,b,c);g.add(mesh);return mesh;
 }
 function member(g,m,a,b,w=.10,dep=w){
   a=new T.Vector3(...a);b=new T.Vector3(...b);const x=box(g,m,0,0,0,w,dep,a.distanceTo(b));
   x.position.copy(a).lerp(b,.5);x.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),b.sub(a).normalize());return x;
 }
 const zt=new T.CylinderGeometry(1,1,1,22);
 function drum(g,m,x,y,z,r,w){
  const q=new T.Mesh(zt,m);q.position.set(x,y,z);q.scale.set(r,w,r);g.add(q);return q;
 }
 function platform(g,m,l,w,z,h=1){
  box(g,m,0,0,z,l,w,.14);
  for(const x of [-l/2,l/2])for(const y of [-w/2,w/2]){
    box(g,guard,x,y,z+h/2,.04,.04,h);
  }
  for(const hh of [h,.55*h]){
   for(const x of [-l/2,l/2])box(g,guard,x,0,z+hh,.04,w,.045);
   for(const y of [-w/2,w/2])box(g,guard,0,y,z+hh,l,.045,.045);
  }
 }
 function chassis(g,l,w){
   box(g,steel,0,0,.53,l,w,.64);
   box(g,yellow,0,0,.86,l*.74,w*.98,.10);
   for(const x of [-l*.33,l*.33])for(const y of [-w/2,w/2]){
      drum(g,rubber,x,y,.40,.43,.38);drum(g,fixed,x,y+(y>0?.20:-.20),.40,.19,.055);
   }
 }
 // Open-sided 30 x 20 m architectural cut, roof structure at 12 m.
 box(scene,floor,0,0,-.17,30,20,.34);
 for(let x=-15;x<=15;x+=1.5)box(scene,line,x,0,.005,.025,20,.015);
 for(let y=-10;y<=10;y+=1.5)box(scene,line,0,y,.005,30,.025,.015);
 for(let x=-14;x<15;x+=1.1){
  box(scene,yellow,x,-6.8,.025,.58,.085,.022);
  box(scene,light,x,9.6,10.8,.58,.11,.12);
 }
 for(const x of [-14.7,-8,0,8,14.7]){
   box(scene,steel,x,9.75,6,.45,.56,12);
   box(scene,glass,x,9.9,6,6.2,.12,11.3);
   box(scene,steel,x,2.6,11.94,.36,14.3,.38);
   box(scene,fixed,x,1.8,11.50,.26,15.9,.10);
   box(scene,light,x,2.4,11.23,.23,1.85,.10);
 }
 for(const h of [1.15,4.25,7.25,10.25,11.9])box(scene,steel,0,9.72,h,29,.17,.12);
 for(const x of [-14,14]){
   box(scene,steel,x,5,11.6,.38,9,.40);
   box(scene,steel,x,0,5.8,.44,.45,11.65);
   box(scene,line,x,8.10,2.1,.055,3.2,4.2);
 }
 const hero=group(scene,-2,-2), lower=group(hero), boom=group(hero,0,0,4);
 chassis(group(hero,-2.3,0),7,2.5);
 member(lower,machine,[-4.65,0,1],[-.02,0,4],.64,.75);
 member(lower,fixed,[-3.2,0,.94],[-.6,0,3.6],.29,.30);
 const upper=box(boom,machine,3,0,0,6,.40,.40);
 box(boom,fixed,2.7,0,.21,4.30,.12,.025);box(boom,yellow,5.65,0,.216,.42,.14,.028);
 drum(hero,steel,0,0,4,.29,.74);drum(hero,fixed,0,-.41,4,.14,.08);
 const basket=group(boom,6.55,0,0);platform(basket,machine,1.8,.8,-.36);
 const main=box(hero,fixed,mainX,0,mainZ,.15,10,.15);
 const tend=[];
 for(const y of [-3.8,.83,4.1]){
  const hanger=box(hero,cable,mainX,y,9,.033,.034,6);tend.push(hanger);
  box(hero,steel,mainX,y,mainZ-.12,.15,.035,.18);
 }
 const pulse=new T.PointLight(token('danger'),0,6);hero.add(pulse);
 const impactSphere=new T.Mesh(new T.SphereGeometry(.13,14,10),hit);hero.add(impactSphere);
 const sc=group(scene,-9.8,2.8);chassis(sc,2.4,1.15);
 box(scene,fixed,-9.8,3,9.5,3.25,11,.3);
 for(const y of [-.9,4.5,7.4])box(scene,cable,-9.8,y,10.62,.05,.05,1.94);
 const m=group(scene,8.1,3.4);chassis(m,1.27,1.24);
 box(scene,light,8.1,3.4,10.33,.95,.64,.18);box(scene,cable,8.1,3.4,11.05,.04,.04,1.35);
 const h=group(scene,10.7,6);chassis(h,3.55,1.84);
 const hArm=group(h,0,0,.93);hArm.rotation.y=-50*D;
 const load=group(scene,-10.5,-5.8);box(load,steel,0,0,.19,2.4,1.45,.38);
 const pallet=mat(0x976c48);
 const dynamic=[];
 function redraw(f,s){
  for(const x of dynamic) x.removeFromParent(); dynamic.length=0;
  const dyn=(par,x=0,y=0,z=0)=>{const d=group(par,x,y,z);dynamic.push(d);return d};
  const stack=dyn(sc), deck=.85+(f.deck-.85)*s;
  for(let i=0;i<4;i++){
    const dz=(deck-.85)/4,z=.85+dz*i,x=.5*Math.sqrt(2.28**2-dz**2);
    for(const y of [-.47,.47]){
      member(stack,machine,[-x,y,z],[x,y,z+dz],.10);
      member(stack,steel,[x,y,z],[-x,y,z+dz],.10);
      drum(stack,guard,0,y,z+(deck-.85)/8,.095,.11);
    }
  }
  platform(stack,machine,2.3,1.2,deck);
  const mast=dyn(m),mastZ=3.1+(f.mast-3.1)*s;
  for(let i=0;i<4;i++)box(mast,i%2?guard:steel,-.45,0,1.85+(mastZ-3.1)*i/3,.23-i*.035,.21-i*.02,2.5);
  platform(mast,machine,.7,.7,mastZ);
  const reach=8+f.telescope*s, long=dyn(hArm);
  box(long,steel,3.8,0,0,7.6,.50,.50);
  box(long,guard,3.95+f.telescope*s/2,0,0,7.9,.38,.38);
  box(long,machine,4.04+f.telescope*s,0,0,7.92,.27,.27);
  const tip=group(long,reach,0,0);tip.rotation.y=50*D;
  platform(tip,machine,1.46,.78,-.22);
  const table=dyn(load),theta=(f.start+(72-f.start)*s)*D,
   z=.40+2.02*Math.sin(theta),
   x=1.01*Math.cos(theta);
  for(const y of [-.47,.47]){
   member(table,machine,[-x,y,.40],[x,y,z],.09);
   member(table,steel,[x,y,.40],[-x,y,z],.09);
  }
  member(table,guard,[-.96,0,.45],[x,0,.45],.11);
  box(table,machine,0,0,z,2,1.2,.12);
  for(const [x,y] of [[-.40,0],[.35,0]])box(table,pallet,x,y,z+.28,.65,.9,.44);
 }
 let last='';
 return {renderer,draw({f,pose=35,view='boom',progress=1,impact=false}){
   const cur=JSON.stringify([f,Math.round(progress*60)]);if(cur!==last){last=cur;redraw(f,progress);}
   boom.rotation.y=-pose*D; basket.rotation.y=pose*D;
   main.position.z=mainZ+f.mainLift;
   for(const b of tend){b.position.z=(11.55+main.position.z)/2;b.scale.z=11.55-main.position.z;b.visible=f.geometry;}
   main.visible=f.geometry; upper.material=impact?hit:machine;main.material=impact?hit:fixed;
   impactSphere.visible=impact;pulse.intensity=impact?25:0;
   pulse.position.set(mainX,-.31,main.position.z);impactSphere.position.copy(pulse.position);
   const views={ boom:[[9.2,-16.8,9.3],[.25,-1.4,5.30]],wide:[[22,-27,20],[0,1,4]],detail:[[4.8,-14.1,8.25],[.9,-1.45,5.70]]};
   const v=views[view]??views.boom;
   camera.position.set(...v[0]);camera.lookAt(...v[1]);
   const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
   renderer.setSize(rect.width,rect.height,false);camera.aspect=rect.width/rect.height;camera.updateProjectionMatrix();renderer.render(scene,camera);
 }};
}
