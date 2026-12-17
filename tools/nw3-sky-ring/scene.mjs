// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {geom} from './model.mjs';
import {nightCity,glazing} from './night.ts';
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
 const C=new T.PerspectiveCamera(37,1,.1,700); C.up.set(0,0,1);
 S.add(new T.HemisphereLight(light.clone().lerp(a,.3),m.clone().multiplyScalar(.2),1.15));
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
 // Night context: sky dome, stars, fog and a seeded street-grid city 22 m below the roof (built y-up, turned z-up).
 // Every neighbour within 60 m stays under the roof; the tower's own block is left empty.
 const tone=(n)=>read(n),city=nightCity(tone,{ground:-22,pitch:40,street:12,blocks:5,centre:[0,0],clear:30,sky:450,fog:[70,430],seed:190,fine:.32,
  height:(far,r)=>far<60?5+r()**2*14:far>110&&r()<.12?45+r()*45:8+r()**2*(far<110?26:46)});
 city.group.traverse(o=>{if(o.isMesh&&o.material.emissiveMap)o.material.emissiveIntensity*=.7;});
 const holder=new T.Group();holder.rotation.x=Math.PI/2;holder.add(city.group);S.add(holder);S.fog=city.fog;S.background=city.fog.color;
 const fixed=group(S); cylinder(fixed,shadow,14.85,-.72,1.3,112);
 // The tower: 1.5 m x 4 m glazing wrapped at true size, with slim fins and gold bands at the column lines.
 const own=glazing(city.lit,city.glassTone,city.frameTone,.26,1901);
 for(const t of [own.map,own.glow])t.repeat.set(2*Math.PI*13.5/36,27.2/160);
 const shaft=cylinder(fixed,city.glass(own,.6),13.5,-14.8,27.2,96);shaft.material.side=T.FrontSide;
 for(let i=0;i<24;i++){const g=group(fixed);g.rotation.z=i*Math.PI/12;box(g,i%2===0?shadow:steel,13.58,0,-11.75,.16,i%2===0?.22:.12,20.9);}
 // The core is a lit roof café: a glazed band, roof plant and a mast with an aviation light.
 const band=document.createElement('canvas');band.width=2048;band.height=96;{const g=band.getContext('2d'),hx=(k)=>'#'+k.getHexString(T.SRGBColorSpace),bays=32,warm=read('warning'),cream=light;
  g.fillStyle=hx(read('viewer-background'));g.fillRect(0,0,2048,96);
  for(let i=0;i<bays;i++){const x=i*2048/bays,lit=(i*7)%5!==0,k=(i%5?warm:cream).clone().multiplyScalar(lit?.62+.2*((i*13)%7)/7:.14);
   const gr=g.createLinearGradient(0,8,0,90);gr.addColorStop(0,hx(k));gr.addColorStop(1,hx(k.clone().multiplyScalar(.35)));g.fillStyle=gr;g.fillRect(x+4,10,2048/bays-8,74);
   if(lit){g.fillStyle=hx(k.clone().multiplyScalar(.3));for(let j=0;j<3;j++)g.fillRect(x+10+j*18,52+((i+j)%3)*6,10,32-((i+j)%3)*6);}}
  g.fillStyle=hx(read('viewer-background'));g.fillRect(0,0,2048,10);g.fillRect(0,84,2048,12);}
 const bandTex=new T.CanvasTexture(band);bandTex.colorSpace=T.SRGBColorSpace;
 cylinder(fixed,stone,8,-.09,.19);
 const cafe=cylinder(fixed,new T.MeshStandardMaterial({color:read('viewer-background'),emissive:new T.Color(1,1,1),emissiveMap:bandTex,emissiveIntensity:.8,roughness:.25,metalness:.2}),6.15,1.03,2.20,56);
 cafe.material.side=T.FrontSide;
 for(const [x,y] of [[2.9,-1.6],[-2.6,2.2],[3.2,2.4],[-3.4,-1.8]]){box(fixed,steel,x,y,2.62,1.3,.9,.55);box(fixed,shadow,x,y,2.91,1.0,.6,.04);}
 box(fixed,steel,0,0,5.6,.09,.09,5.5);box(fixed,steel,0,0,4.2,.6,.05,.05);
 const aviation=new T.Mesh(new T.SphereGeometry(.13,12,8),new T.MeshBasicMaterial({color:danger}));aviation.position.set(0,0,8.4);fixed.add(aviation);
 // Festoon lights from the café roof to the column heads, drooping to 1.9 m over the ring at most, so well above the
 // planter (top 0.95 m) and tables. Column 01, the witness column, is left without a span.
 const festoon=[],bulbs=[];
 for(let i=1;i<12;i+=2){const t=i*Math.PI/6,c=Math.cos(t),s=Math.sin(t);let prev=null;
  for(let k=0;k<=16;k++){const u=k/16,r=6.35+(13.85-6.35)*u,z=2.36+.1*u-.48*Math.sin(Math.PI*u),p=new T.Vector3(r*c,r*s,z);
   if(prev)festoon.push(prev,p);prev=p;if(k>0&&k<16)bulbs.push(p.clone().add(new T.Vector3(0,0,-.07)));}}
 fixed.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(festoon),new T.LineBasicMaterial({color:m.clone().multiplyScalar(.5)})));
 const bulbMesh=new T.InstancedMesh(new T.SphereGeometry(.065,8,6),new T.MeshBasicMaterial({color:read('warning').lerp(light,.45)}),bulbs.length);
 bulbs.forEach((p,i)=>bulbMesh.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y,p.z)));fixed.add(bulbMesh);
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
