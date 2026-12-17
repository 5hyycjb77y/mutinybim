// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {geom} from './model.mjs';
const rad=Math.PI/180;
export function createScene(canvas,host){
 const st=getComputedStyle(host), read=(n)=>new T.Color(st.getPropertyValue('--mutiny-'+n).trim());
 const a=read('accent'), m=read('muted'), danger=read('danger'), light=read('text');
 const night=a.clone().lerp(m,.70).multiplyScalar(.045);
 const mat=(color,metalness=.25,roughness=.48,emissive=null)=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...emissive&&{emissive,emissiveIntensity:1.6}});
 const grey=mat(m.clone().multiplyScalar(.70)), steel=mat(m,.65), accent=mat(a,.43), trace=mat(a,.35,.4,a),
 stone=mat(m.clone().lerp(light,.30).multiplyScalar(.67),.05,.88), ink=mat(night,.23),
 gold=mat(light.clone().lerp(a,.12),.55,.33,light.clone().lerp(a,.12).multiplyScalar(.60)),
 shadow=mat(m.clone().multiplyScalar(.20)), glass=new T.MeshStandardMaterial({color:a,opacity:.17,transparent:true,metalness:.60,roughness:.20,depthWrite:false}),
 leaf=mat(a.clone().lerp(m,.24).multiplyScalar(.53),.16,.77), heat=mat(danger,.23,.39,danger), seed=mat(a.clone().multiplyScalar(.42));
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});}catch{return null;}
 renderer.setPixelRatio(Math.min(1.5,devicePixelRatio||1)); renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.77;
 const S=new T.Scene();S.background=night;S.fog=new T.FogExp2(night,.011);
 const C=new T.PerspectiveCamera(37,1,.1,260); C.up.set(0,0,1);
 S.add(new T.HemisphereLight(a.clone().lerp(light,.62),m.clone().multiplyScalar(.24),1.6));
 const key=new T.DirectionalLight(light.clone().lerp(a,.33),1.9);key.position.set(24,-32,45);S.add(key);
 const rim=new T.DirectionalLight(a,1.6);rim.position.set(-35,17,12);S.add(rim);
 const group=(p,x=0,y=0,z=0)=>{const o=new T.Group();o.position.set(x,y,z);p.add(o);return o;};
 const unit=new T.BoxGeometry(1,1,1);
 function box(g,mt,x,y,z,l,w,h){
  const o=new T.Mesh(unit,mt);o.position.set(x,y,z);o.scale.set(l,w,h);g.add(o);return o;
 }
 function beam(g,mt,v,w,b=.06,d=b){
  const start=new T.Vector3(...v), end=new T.Vector3(...w), pos=start.clone().lerp(end,.5);
  const o=box(g,mt,pos.x,pos.y,pos.z,b,d,start.distanceTo(end));
  o.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),end.sub(start).normalize());return o;
 }
 function cylinder(g,mt,r,z,h,n=96,x=0,y=0){
  const o=new T.Mesh(new T.CylinderGeometry(r,r,h,n),mt);o.rotation.x=Math.PI/2;o.position.set(x,y,z);g.add(o);return o;
 }
 function annulus(g,mt,r1,r2,z){
  const o=new T.Mesh(new T.RingGeometry(r1,r2,112),mt);o.position.z=z;g.add(o);return o;
 }
 const terrain=group(S,0,0,-22);
 box(terrain,ink,0,0,-.3,380,380,.3);
 // Seeded fictitious skyline: inset windows, checker bays, exposed roofs.
 let seedN=190;
 const rnd=()=>{seedN=(seedN*1664525+1013904223)>>>0;return seedN/4294967296;};
 for(let i=0;i<92;i++){
  const x=(rnd()-.5)*180,y=(rnd()-.5)*150;if(Math.hypot(x,y)<23)continue;
  const w=3+rnd()*7,d=3+rnd()*6,h=2+rnd()*18;
  box(terrain,i%3===0?grey:shadow,x,y,h/2,w,d,h);
  box(terrain,steel,x,y,h+.08,w+.2,d+.2,.16);
  box(terrain,shadow,x+w*.16,y+d*.15,h+.38,w*.27,d*.34,.55);
  for(let k=1;k<h-1;k+=1.3)for(const dx of [-.22,.21])
   if(rnd()>.45){box(terrain,gold,x+dx*w,y-d/2-.03,k,w*.13,.045,.27);box(terrain,trace,x+w/2+.026,y+dx*d,k,.055,d*.11,.22);}
 }
 const fixed=group(S); cylinder(fixed,shadow,14.85,-.72,1.3,112); cylinder(fixed,grey,13.5,-14.8,27.2,48);
 for(let i=0;i<48;i++){
  const t=i*Math.PI/24,g=group(fixed);g.rotation.z=t;
  for(let z=-25;z<-2;z+=1.4)box(g,i%4===0?gold:glass,13.51,0,z,.035,1.04,.58);
 }
 cylinder(fixed,stone,8,-.09,.19);cylinder(fixed,shadow,6.15,1.03,2.20,56);
 cylinder(fixed,steel,6.28,2.24,.23,56);cylinder(fixed,shadow,2.1,2.60,.51,36);
 // Roof mullions, non-obscuring partial skin, panel seams and canopy lights.
 const columns=[];
 for(let i=0;i<12;i++){
  const th=i*Math.PI/6,g=group(fixed);g.rotation.z=th;
  const pillar=box(g,steel,14.1,0,.25,.6,.6,4.5);columns.push(pillar);
  box(g,shadow,14.1,0,-.21,.70,.70,.14);
  box(g,gold,13.78,0,2.30,.06,.28,.085);
  if(i<6&&i!==0){box(g,glass,14.44,1.65,1.05,.06,3.26,2.34);box(g,steel,14.44,1.65,2.25,.13,3.5,.14);}
 }
 const ring=group(S);annulus(ring,stone,8.5,13.5,0);annulus(ring,steel,8.5,13.5,-.11);
 annulus(ring,gold,8.55,8.61,.012);annulus(ring,trace,13.36,13.41,.014);
 for(let i=0;i<72;i++){
  const bay=group(ring);bay.rotation.z=i*Math.PI/36;
  box(bay, shadow,11,0,.006,4.88,.021,.012);
  box(bay, i%6===0?gold:steel,13.25,.06,.02,.27,.026,.035);
  if(i%6===3){
   const t=group(bay,10.6);
   cylinder(t,steel,.63,.68,.10,12);cylinder(t,grey,.095,.32,.62,10);
   for(const sign of [-1,1]){box(t,shadow,sign*.94,0,.27,.45,.55,.11);box(t,steel,sign*1.15,0,.51,.07,.55,.60);}
   cylinder(t,gold,.055,.76,.07,12);
  }
  if(i%9===1){const c=group(fixed);c.rotation.z=i*Math.PI/36;box(c,ink,8.22,0,-.18,.41,.42,.34);const roller=cylinder(c,trace,.22,-.09,.16,16,8.22,0);roller.rotation.x=Math.PI/2;}
 }
 const planter=group(ring);
 const planterSolid=box(planter,accent,0,0,.25,.6,1.2,.5);
 box(planter,steel,0,0,.503,.61,1.21,.013);box(planter,seed,0,0,.518,.49,1.08,.020);
 for(let i=0;i<7;i++){const o=new T.Mesh(new T.IcosahedronGeometry(.17,0),leaf);o.scale.set(.78,.92,1.4);o.position.set((i%2-.5)*.15,(i-3)*.14,.65+(i%3)*.039);planter.add(o);}
 // Fixed fin and sliding screen are separate coupons from the surveyed ring.
 const facade=group(S);box(facade,glass,15,0,1.5,.075,6,3);box(facade,trace,16,0,3.05,.16,6,.09);
 const fin=box(facade,steel,15.65,0,1.5,.3,.24,3);
 const slider=group(facade,16,0,1.5);
 box(slider,steel,0,0,0,.08,3,3);
 for(let i=0;i<14;i++)box(slider,i%3===0?accent:grey,.031,(i-6.5)*.212,0,.106,.079,2.86);
 // An ideal Miura vertex, explicitly illustrative with respect to clash.
 const fold=group(S,14.92,6,1.7);
 const foldMeshes=[];
 for(let i=0;i<4;i++){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(new Float32Array(18),3));
  const o=new T.Mesh(geo,i%2?steel:accent);o.frustumCulled=false;fold.add(o);foldMeshes.push(o);
 }
 for(const [x,y] of [[7,7],[-7,7],[-7,-7],[7,-7]]){const local=new T.PointLight(light,19,4);local.position.set(x,y,1.8);S.add(local);}
 const impact=new T.PointLight(danger,0,5);S.add(impact);
 const highlight=new T.Mesh(new T.SphereGeometry(.13,14,9),heat);S.add(highlight);highlight.visible=false;highlight.position.set(13.85,0,.25);impact.position.set(13.8,-.25,.58);
 const cameras={overview:{p:[32,-41,31],look:[2,0,-2],zoom:1},planter:{p:[25,-15,11],look:[10,0,-.3],zoom:1.18},facade:{p:[30,-16,8],look:[13,2,.6],zoom:1.24}};
 const pa=new T.Vector3(), pb=new T.Vector3(),la=new T.Vector3(),lb=new T.Vector3();
 function draw({f,pose=0,cam='overview',towards=cam,blend=0,hit=false,pulse=0,finProgress=pose/30}){
  const w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);
  if(w<=0||h<=0)return;
  if(renderer.domElement.width!==Math.floor(w*renderer.getPixelRatio())||renderer.domElement.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);
  ring.rotation.z=(geom.parkDeg+pose)*rad;planter.position.x=f.radiusMm/1000;
  columns[0].material=hit?heat:steel; planterSolid.material=hit?heat:accent;highlight.visible=hit;
  impact.intensity=hit?8+54*pulse:0;
  fin.position.x=15.5+f.finMm/2000;fin.scale.x=f.finMm/1000;
  slider.position.y=-1.5+3*finProgress;
  const th=(1+Math.max(0,f.foldDeg-1)*finProgress)*rad, H=1.5*Math.sin(Math.PI/3)*Math.sin(th), L=Math.sqrt(2.25-H*H), W=1.5*Math.sin(Math.PI/3)*Math.cos(th)/(L/1.5),V=.75/(L/1.5);
  const u=(s)=>[0,s*W,V],v=(s)=>[s*H,0,s*L],add=(x,y)=>x.map((z,i)=>z+y[i]),origin=[0,0,0];
  [[-1,-1],[-1,1],[1,-1],[1,1]].forEach(([s,t],i)=>{
   const U=u(s),Vv=v(t),Q=add(U,Vv),mesh=foldMeshes[i];
   mesh.geometry.attributes.position.array.set([...origin,...U,...Q,...origin,...Q,...Vv]);mesh.geometry.attributes.position.needsUpdate=true;mesh.geometry.computeVertexNormals();
  });
  const P=cameras[cam],Q=cameras[towards];pa.set(...P.p);pb.set(...Q.p);la.set(...P.look);lb.set(...Q.look);
  C.position.copy(pa.lerp(pb,blend));C.lookAt(la.lerp(lb,blend));C.aspect=w/h;C.zoom=(P.zoom+(Q.zoom-P.zoom)*blend)*(w/h<1.4?.82:1);C.updateProjectionMatrix();
  renderer.render(S,C);
 }
 return {draw,renderer};
}
