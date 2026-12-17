// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {deg,drum,radius,pivot,dock,dockPose,chuteBox,hopper,rearLip,fenders,step,ladder} from './model.mjs';
const V=(x,y,z)=>new T.Vector3(x,y,z);
const tau=2*Math.PI, accentToken='--mutiny-accent', fixedToken='--mutiny-muted', strikeToken='--mutiny-danger';
const clamp=(a,lo=0,hi=1)=>Math.max(lo,Math.min(hi,a));
function rnd(seed){let n=seed;return()=>{n=(Math.imul(1664525,n)+1013904223)|0;return (n>>>0)/4294967296;};}

export function createScene(canvas,host){
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true});}
 catch{return null;}
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.05,220);
 scene.background=new T.Color(0x07121e);scene.fog=new T.FogExp2(0x07121e,.026);
 const light=(c,i,x,y,z,d=0)=>{const l=new T.PointLight(c,i,d,2);l.position.set(x,y,z);scene.add(l);return l;};
 const mat=(c,roughness=.44,metalness=.31)=>new T.MeshStandardMaterial({color:c,roughness,metalness});
 const emiss=(c,i=.8)=>new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:i,roughness:.4});
 const pale=mat(0xa6adb7,.33,.73),brite=mat(0xe4ebf1,.35,.68), frame=mat(0x2f4752,.76,.24),ink=mat(0x17242b,.56,.35),
  black=mat(0x15191a,.92,.02),rubber=mat(0x25292a,.95,.04),tread=mat(0x343738,.92,.06),flap=mat(0x253234,.93,.04),
  cab=mat(0xbedaeb,.34,.42),amber=emiss(0xffb252,2.8),red=emiss(0xdb3529,2.0),white=emiss(0xf2fbff,2.1),glass=mat(0x2b6381,.25,.55),
  shell=mat(0x549f9a,.41,.55),flight=mat(0xd5ad7b,.48,.55),weld=mat(0xdac5a8,.64,.52),load=mat(0x847e70,.88,.16),
  grout=mat(0x384958,.9,.08),paint=mat(0x849a9f,.86,.01),safety=mat(0x9b753e,.61,.45),water=emiss(0x9cddff,.65);
 const tipMat=emiss(0xeb5b3b,2.5);
 const impact=new T.MeshBasicMaterial({color:0xff674c,transparent:true,opacity:.29,depthWrite:false});
 const hidden=new T.MeshBasicMaterial({color:0xa9beca,transparent:true,opacity:.12,depthWrite:false});
 const shell2=shell.clone();shell2.side=T.DoubleSide;flight.side=T.DoubleSide;
 const asphalt=mat(0x243541,.95,.02);
 let savedScheme='', colors={};
 function theme(){
   const st=getComputedStyle(host),key=[accentToken,fixedToken,strikeToken].map(k=>st.getPropertyValue(k).trim()).join('|');
   if(key===savedScheme)return;
   savedScheme=key;
   [accentToken,fixedToken,strikeToken].forEach(k=>{const s=st.getPropertyValue(k).trim();if(s&&/^(#|rgb)/.test(s))colors[k]=new T.Color(s);});
   if(colors[accentToken]){shell.color.copy(colors[accentToken]).lerp(new T.Color(0x6ca3ae),.53);shell2.color.copy(shell.color);cab.color.copy(colors[accentToken]).lerp(new T.Color(0xdcf1f2),.83);}
   if(colors[fixedToken])frame.color.copy(colors[fixedToken]).lerp(new T.Color(0x27333a),.63);
   if(colors[strikeToken]){impact.color.copy(colors[strikeToken]);tipMat.color.copy(colors[strikeToken]);tipMat.emissive.copy(colors[strikeToken]);}
 }
 const hemi=new T.HemisphereLight(0xdce9ff,0x1a2838,1.54);scene.add(hemi);
 const key=new T.DirectionalLight(0xc2ddff,1.72);key.position.set(2,8,7);scene.add(key);
 const rim=new T.DirectionalLight(0xffc08b,1.58);rim.position.set(-6,11,-5);scene.add(rim);
 light(0xffbd78,86,-4,5,-2,13);
 const geom=new Map();
 const mesh=(g,m,p=scene,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o;};
 const group=(p=scene,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g;};
 function box(p,x,y,z,a,b,c,m){
  const k=[a,b,c].join(',');if(!geom.has(k))geom.set(k,new T.BoxGeometry(a,b,c));return mesh(geom.get(k),m,p,x,y,z);
 }
 function bevel(p,x,y,z,a,b,c,r,m) {
  r=Math.min(r,a*.24,b*.24,c*.24);
  const sh=new T.Shape();sh.moveTo(-a/2+r,-b/2);sh.lineTo(a/2-r,-b/2);sh.lineTo(a/2,-b/2+r);sh.lineTo(a/2,b/2-r);
  sh.lineTo(a/2-r,b/2);sh.lineTo(-a/2+r,b/2);sh.lineTo(-a/2,b/2-r);sh.lineTo(-a/2,-b/2+r);sh.closePath();
  const g=new T.ExtrudeGeometry(sh,{depth:c-2*r,bevelEnabled:true,bevelThickness:r,bevelSize:r*.5,bevelSegments:1,steps:1,curveSegments:2});
  g.translate(0,0,-c/2+r);return mesh(g,m,p,x,y,z);
 }
 function cyl(p,x,y,z,r,r2,length,m,axis='y',n=32){
  const k=[r,r2,length,n].join(',');if(!geom.has(k))geom.set(k,new T.CylinderGeometry(r,r2,length,n,1,false));
  const o=mesh(geom.get(k),m,p,x,y,z);
  if(axis==='x')o.rotation.z=-Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;
  return o;
 }
 function bar(p,a,b,r,m,n=12){
  const d=b.clone().sub(a),o=cyl(p,...a.clone().add(b).multiplyScalar(.5).toArray(),r,r,d.length(),m,'y',n);
  o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;
 }
 function rail(p,points,r,m,n=24){
  const curve=new T.CatmullRomCurve3(points.map(v=>V(...v)));
  return mesh(new T.TubeGeometry(curve,n,r,7,false),m,p);
 }
 function polygon(p,vertices,idx,m){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices.flat(),3));g.setIndex(idx);g.computeVertexNormals();return mesh(g,m,p);
 }
 function surface(p,nu,nv,f,m){
  const positions=[],idx=[];for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++)positions.push(f(i/nu,j/nv));
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i*(nv+1)+j,b=a+nv+1;idx.push(a,a+1,b,a+1,b+1,b);}
  return polygon(p,positions,idx,m);
 }
 function plate(p,s,w,h,x,y,z,angle=0,color='#e5eeec',bg=null){
  const cn=document.createElement('canvas');cn.width=512;cn.height=Math.round(512*h/w);const g=cn.getContext('2d');
  if(bg){g.fillStyle=bg;g.fillRect(0,0,cn.width,cn.height);}
  g.textAlign='center';g.textBaseline='middle';g.font='800 '+Math.floor(cn.height*.68)+'px monospace';g.fillStyle=color;g.fillText(s,cn.width/2,cn.height*.51);
  const tex=new T.CanvasTexture(cn);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  const o=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:!bg,depthWrite:!!bg,side:T.DoubleSide}),p,x,y,z);
  o.rotation.y=angle;return o;
 }
 // Entire full-length truck moves as one chassis. Render frame: X rearwards, Y up.
 const truck=group(), environment=group(), plant=group(environment,-3.35,0,-2.9), pour=group(environment,0,0,7);
 const wheelRotation=[];
 function wheel(p,x,y,z,r=.57,w=.27,track=false){
  const g=group(p,x,y,z);let w1=w*.91;
  const points=[[-w/2,.43*r],[-w/2,.77*r],[-w1/2,.89*r],[-w*.34,.98*r],[-w*.25,r],[w*.25,r],[w*.34,.98*r],[w1/2,.89*r],[w/2,.77*r],[w/2,.43*r]];
  const tire=mesh(new T.LatheGeometry(points.map(([z,rad])=>new T.Vector2(rad,z)),48),rubber,g);tire.rotation.x=Math.PI/2;
  const n=24;
  const patch=new T.InstancedMesh(new T.BoxGeometry(.075,.012,w*.24),tread,n*2),dummy=new T.Object3D();
  let ix=0;
  for(let i=0;i<n;i++){
   const a=i/n*tau;
   for(const lane of [-1,1]){
    dummy.position.set(-Math.sin(a)*(r+.001),Math.cos(a)*(r+.001),lane*w*.13);
    dummy.rotation.set(0,lane*.19,a,'ZXY');dummy.updateMatrix();patch.setMatrixAt(ix++,dummy.matrix);
   }
  }
  g.add(patch);
  const sign=z>0?1:-1;
  cyl(g,0,0,sign*w*.455,r*.62,r*.62,.045,brite,'z');
  cyl(g,0,0,sign*(w*.455+.026),r*.53,r*.53,.012,ink,'z',36);
  cyl(g,0,0,sign*(w*.455+.046),r*.26,r*.26,.070,frame,'z',16);
  for(let i=0;i<8;i++){
   const a=i/8*tau; cyl(g,Math.cos(a)*r*.35,Math.sin(a)*r*.35,sign*(w*.455+.045),.031,.026,.031,pale,'z',6);
  }
  if(track)wheelRotation.push(g);return g;
 }
 const tandem=[-3.54,-2.36];
 for(const x of [-7.10,...tandem]){
  cyl(truck,x,.57,0,.09,.09,2.15,frame,'z');box(truck,x,.69,0,.57,.27,.45,ink);
  for(const z of [-1.02,1.02]){
   wheel(truck,x,.57,z,.57,.29,true);if(x>-5)wheel(truck,x,.57,z-Math.sign(z)*.28,.56,.25,true);
  }
 }
 for(const dz of [-.49,.49]){
  bevel(truck,-3.97,.86,dz,8.20,.33,.145,.031,frame);
  for(let x=-7.7;x<.2;x+=.9)box(truck,x,.87,0,.13,.17,1.15,ink);
  for(let x=-4.08;x<-.91;x+=.4)box(truck,x,1.04,dz,.23,.055,.16,pale);
 }
 box(truck,-.13,1.08,0,.48,.17,2.32,pale);
 for(const z of [-1.03,1.03]){
  bevel(truck,-.03,1.08,z,.19,.11,.21,.014,red);
  bevel(truck,-.02,.97,z,.15,.08,.18,.012,white);
  // Moulded mudflap: curved, thick-looking apron with ribs and three steel fasteners.
  const fl=group(truck,-1.68,.97,z);
  const rubberSide=flap.clone();rubberSide.side=T.DoubleSide;
  surface(fl,18,14,(v,u)=>[.12*v*v+.023*Math.cos(u*tau)*v,-.75*v,.445*(u-.5)*(1+.09*v)],rubberSide);
  for(let j=1;j<7;j++){
   const v=j/7;rail(fl,Array.from({length:12},(_,i)=>{const u=i/11;return [.12*v*v+.023*Math.cos(u*tau)*v+.011,-.75*v,.445*(u-.5)*(1+.09*v)];}),.0077,tread,12);
  }
  rail(fl,Array.from({length:13},(_,i)=>{const u=i/12;return [.12+.023*Math.cos(u*tau),-.75,.485*(u-.5)];}),.016,rubber,18);
  box(fl,0,0,0,.065,.07,.51,pale);
  for(const q of [-.16,0,.16])cyl(fl,.038,0,q,.021,.020,.027,brite,'x',6);
  // Wheel arches and rear work lamps.
  for(const x of tandem){
   for(let i=0;i<13;i++){
    const a=.25+i*(Math.PI-.5)/12;const o=box(truck,x+.67*Math.cos(a),.57+.67*Math.sin(a),z,.208,.047,.41,frame);o.rotation.z=a-Math.PI/2;
   }
  }
  bevel(truck,-4.75,1.10,z,.92,.28,.32,.045,pale);
  for(let k=0;k<5;k++)box(truck,-5.12+k*.17,1.255,z,.037,.015,.32,black);
  bevel(truck,-5.22,1.64,z,.73,.27,.28,.026,ink);
 }
 // Hood, grille, cab cage and era-neutral detailed fittings; deliberately unbranded.
 bevel(truck,-7.65,1.30,0,1.39,.38,2.03,.07,pale);
 bevel(truck,-7.37,1.70,0,1.51,.64,1.82,.10,cab);
 const hood=bevel(truck,-7.33,1.96,0,1.41,.47,1.58,.10,cab);hood.rotation.z=.085;
 bevel(truck,-8.05,1.70,0,.055,.52,1.22,.014,ink);
 for(let i=0;i<9;i++)box(truck,-8.092,1.504+i*.048,0,.026,.012,1.13,pale);
 for(const z of [-.735,.735]){
  bevel(truck,-8.044,1.67,z,.091,.215,.24,.02,frame);
  bevel(truck,-8.099,1.67,z,.037,.146,.19,.019,white);
  bevel(truck,-8.101,1.54,z,.039,.064,.18,.01,amber);
 }
 bevel(truck,-6.08,1.81,0,1.62,1.35,2.09,.10,cab);
 bevel(truck,-6.02,2.70,0,1.57,.68,1.97,.092,cab);
 bevel(truck,-6.02,3.03,0,1.61,.13,2.05,.044,cab);
 const ratio=-.20;
 for(const z of [-.46,.46]){const p=bevel(truck,-6.825,2.646,z,.039,.512,.865,.02,glass);p.rotation.z=ratio;}
 for(const z of [-1.052,1.052]){
  bevel(truck,-6.148,2.65,z,1.04,.465,.031,.018,glass);
  bevel(truck,-6.10,1.975,z,1.00,.71,.026,.022,cab);
  box(truck,-6.27,2.29,z+Math.sign(z)*.034,.21,.034,.046,pale);
  rail(truck,[[-6.76,2.29,z],[-6.81,2.4,z*1.22],[-6.74,2.6,z*1.25]],.032,frame);
  bevel(truck,-6.76,2.62,z*1.25,.15,.28,.15,.026,ink);
  bevel(truck,-6.684,2.62,z*1.25,.022,.225,.114,.009,glass);
  bevel(truck,-6.18,1.20,z,1.08,.13,.34,.029,pale);
  bevel(truck,-6.37,1.04,z,.76,.076,.33,.022,pale);
  plate(truck,'192',.36,.18,-6.00,2.09,z+Math.sign(z)*.018,z>0?0:Math.PI,'#375064');
  const b=bar(truck,V(-6.86,2.45,z*.49),V(-6.86,2.76,z*.72),.018,black,8);b.rotation.x+=.14;
 }
 for(let j=-2;j<=2;j++)bevel(truck,-6.45,3.075,.29*j,.154,.053,.11,.013,amber);
 // Front pedestal, engine power path and two visible hose loops.
 for(const z of [-.64,.64]){
  bar(truck,V(-5.55,1.03,z),V(-5.70,2.50,z*.7),.11,frame);bar(truck,V(-4.98,1.04,z),V(-5.70,2.50,z*.7),.086,frame);
 }
 cyl(truck,-5.98,2.68,0,.32,.37,.37,frame,'x');cyl(truck,-5.82,2.68,0,.48,.48,.19,pale,'x');
 cyl(truck,-6.16,2.66,0,.21,.23,.32,pale,'x');box(truck,-5.69,1.29,.41,.46,.26,.36,frame);cyl(truck,-6.69,.87,0,.12,.12,1.01,frame,'x');
 rail(truck,[[-6.24,2.59,.17],[-6.18,2.68,.53],[-5.92,2.34,.68],[-5.59,1.61,.53],[-5.70,1.43,.41]],.036,black);
 rail(truck,[[-6.23,2.50,.11],[-6.17,2.51,.48],[-5.94,2.29,.59],[-5.65,1.65,.59],[-5.77,1.42,.42]],.034,black);
 for(let i=0;i<10;i++)cyl(truck,-5.885,2.67+.39*Math.sin(i*tau/10),.39*Math.cos(i*tau/10),.029,.027,.07,pale,'x',6);
 // Chamber profile and rotor are authored in the same X sections used by volume.mjs.
 const shaft=group(truck,-5.90,2.68,0);shaft.rotation.z=drum.tilt*deg;
 const roll=group(shaft), stationary=group(shaft),shellClosed=group(roll), shellCut=group(stationary);
 function skin(parent,from,to,m){
  surface(parent,90,66,(u,v)=>{const r=radius(drum.length*u),a=from+(to-from)*v;return [drum.length*u,r*Math.sin(a),r*Math.cos(a)];},m);
 }
 skin(shellClosed,0,tau,shell2);
 skin(shellCut,2.93,5.33,shell2); // far/lower skin retained in the axial section.
 skin(shellCut,5.35,5.41,brite);skin(shellCut,2.88,2.93,brite);
 for(const [x,r] of drum.knots.slice(1,-1)){
  mesh(new T.TorusGeometry(r+.012,.033,8,72),pale,roll,x,0,0).rotation.y=Math.PI/2;
 }
 // Trace thin helical construction beads around the rotor; they turn with it.
 for(const phase of [0,Math.PI]) {
  const start=.03,end=drum.length-.025, path=[];
  for(let i=0;i<=140;i++){const x=start+(end-start)*i/140,a=phase+tau*drum.turns*x/drum.length,r=radius(x)-drum.depth;path.push([x,r*Math.sin(a),r*Math.cos(a)]);}
  surface(roll,144,3,(u,v)=>{const x=start+(end-start)*u,a=phase+tau*drum.turns*x/drum.length,r=radius(x)-drum.depth*(1-v);return [x,r*Math.sin(a),r*Math.cos(a)];},flight);
  rail(roll,path,.019,weld,144);
 }
 mesh(new T.TorusGeometry(.546,.079,10,64),brite,roll,5.2,0,0).rotation.y=Math.PI/2;
 // Wheel contact ring and cradle rollers: both revolving at the proper direction.
 const trX=3.605, trR=radius(trX)+.059;
 mesh(new T.TorusGeometry(trR,.074,12,72),frame,roll,trX,0,0).rotation.y=Math.PI/2;
 const rollers=[];
 for(const z of [-.54,.54]){
  const ry=-Math.sqrt((trR+.074+.17)**2-z*z);
  const g=group(stationary,trX,ry,z);rollers.push(g);
  cyl(g,0,0,0,.17,.17,.38,pale,'x');box(g,0,.174,0,.102,.017,.046,pale);box(g,0,-.174,0,.102,.017,.047,black);

  const x=shaft.position.x+Math.cos(shaft.rotation.z)*trX-Math.sin(shaft.rotation.z)*ry;
  const y=shaft.position.y+Math.sin(shaft.rotation.z)*trX+Math.cos(shaft.rotation.z)*ry;
  bevel(truck,x,y-.20,z,.65,.23,.47,.04,frame);bar(truck,V(x-.07,y-.18,z),V(x+.43,1.08,z*.95),.11,frame);
 }
 const cutLamp=new T.PointLight(0xffbd73,20,4,2);cutLamp.position.set(-3.2,3.62,.45);truck.add(cutLamp);
 // Open feed hopper, collector and offset chute bearing.
 function trough(p,length,width,depth,m){
  const coords=[[0,depth,width/2],[0,0,width*.29],[0,0,-width*.29],[0,depth,-width/2]];
  polygon(p,coords.concat(coords.map(([_,a,b])=>[length,a,b])),[0,4,1,4,5,1,1,5,2,5,6,2,2,6,3,6,7,3],m);
  for(const z of [-width/2+.026,width/2-.026])bar(p,V(0,depth,z),V(length,depth,z),.026,brite);
 }
 const hw=.93, ht=.49, hx=-.78;
 polygon(truck,[[hx-.18,3.72,-.49],[hx+.30,3.72,-.49],[hx+.31,3.72,.49],[hx-.18,3.72,.49],
  [hx-.05,3.24,-.19],[hx+.15,3.24,-.19],[hx+.15,3.24,.19],[hx-.05,3.24,.19]],[0,4,1,1,4,5,1,5,2,2,5,6,2,6,3,3,6,7,3,7,0,0,7,4],shell2);
 for(const z of [-.49,.49])bar(truck,V(hx-.18,3.73,z),V(hx+.31,3.73,z),.037,pale);
 const collector=group(truck,-.57,3.18,0);collector.rotation.z=-.77;trough(collector,1.52,.51,.20,shell2);
 // The fixed rails and travel keeper are intentional mating interfaces, not obstacle boxes.
 const trackCenter=(dock.aftX+dock.foreX)/2;
 for(const z of [-.245,.245]){
  bevel(truck,trackCenter,1.659,z,1.23,.096,.090,.014,frame);
  box(truck,trackCenter,1.711,z,1.19,.012,.038,brite);
  for(const x of [-.42,.13,.68])cyl(truck,x,1.731,z,.019,.019,.023,pale,'y',6);
 }
 for(const x of [-.415,.679]){
  bevel(truck,x,1.604,0,.15,.09,.62,.019,ink);
  for(const k of [-1,1]){
   bar(truck,V(x,1.57,k*.257),V(-.12,1.183,k*.520),.029,frame,12);
   bevel(truck,-.12,1.204,k*.520,.15,.06,.13,.011,frame);
   cyl(truck,-.12,1.248,k*.520,.020,.020,.026,brite,'y',6);
  }
 }

 const carrier=group(truck,dock.aftX,1.715,0);
 bevel(carrier,0,.019,0,.32,.081,.61,.019,frame);
 for(const z of [-.245,.245])bevel(carrier,0,.045,z,.274,.059,.108,.014,pale);
 cyl(carrier,0,.088,0,.148,.164,.063,brite,'y');
 cyl(carrier,0,.120,0,.087,.09,.047,frame,'y');
 const keeperLock=group(truck,dock.foreX,1.744,.355);
 bevel(keeperLock,0,.033,0,.172,.136,.10,.01,safety);
 box(keeperLock,0,.108,-.069,.146,.036,.189,brite);
 const lockPin=group(keeperLock,0,.14,-.081);
 cyl(lockPin,0,0,0,.038,.038,.146,brite,'y',16);
 cyl(lockPin,0,.061,0,.06,.06,.037,amber,'y',14);
 bar(lockPin,V(-.095,.056,0),V(.095,.056,0),.013,brite);
 const latchLamp=cyl(keeperLock,.084,.076,.052,.029,.029,.02,amber,'z',12);
 const dockFlood=new T.PointLight(0xffbf7c,13,3,2);dockFlood.position.set(-.03,2.18,.85);truck.add(dockFlood);

 for(const z of [-.94,-1.23]){
  bar(truck,V(-.65,1.15,z),V(-.65,3.16,z),.037,pale);
  rail(truck,[[-.65,3.15,z],[-.62,3.42,z],[-.78,3.47,z]],.036,pale);
 }
 for(let k=0;k<6;k++)bar(truck,V(-.65,1.35+k*.30,-.94),V(-.65,1.35+k*.30,-1.23),.027,pale);
 const main=group(truck),hinged=group(main),ext1=group(hinged,1.80,.12,0),ext2=group(ext1,1.25,-.045,0);
 const firstTrough=group(ext1,0,-.12,0), secondTrough=group(ext2,0,-.075,0);
 trough(hinged,dock.length,dock.width,.25,shell2);
 trough(firstTrough,1.25,.50,.20,shell2);trough(secondTrough,1.00,.44,.16,shell2);
 for(const [p,l,w] of [[hinged,1.80,.6],[firstTrough,1.25,.5],[secondTrough,1.00,.44]]){
  cyl(p,l-.044,.05,0,.041,.041,w-.023,pale,'z',12);
  for(const z of [-w*.5+.018,w*.5-.018])box(p,l-.1,.12,z,.16,.13,.036,pale);
 }
 const chuteStrut=rail(truck,[[.34,1.04,-.24],[.27,1.28,-.31],[.46,1.49,-.27],[.59,1.80,-.21]],.033,pale);
 const booster=group(truck,...[pivot[0],pivot[2],pivot[1]]),boostDeck=group(booster);
 for(const z of [-.89,.89]){
  bevel(booster,1.19,0,z,2.39,.29,.135,.039,frame);
  box(booster,.97,.155,z,.97,.026,.094,pale);
  cyl(booster,0,0,z,.153,.153,.235,brite,'z',16);
 }
 for(const x of [.47,1.26,2.22])bevel(booster,x,0,0,.115,.155,1.85,.023,frame);
 cyl(booster,2.80,0,0,.108,.108,2.28,frame,'z');bevel(booster,2.79,0,0,.29,.24,.37,.031,ink);
 for(const z of [-.995,.995])wheel(booster,2.8,0,z,pivot[2]+2.8*Math.sin(-8*deg),.28,true);
 const boostOutline=box(booster,1.40,0,0,2.80,.350,2.40,impact),chuteOutline=box(truck,1.4,1.95,0,1.80,.30,.60,impact);
 const wf=new T.EdgesGeometry(new T.BoxGeometry(2.8,.35,2.4));const wf2=new T.EdgesGeometry(new T.BoxGeometry(1.8,.30,.60));
 const lineM=new T.LineBasicMaterial({color:0xff7c62,transparent:true,opacity:.9});
 const bw=new T.LineSegments(wf,lineM);boostOutline.add(bw);
 const cw=new T.LineSegments(wf2,lineM);chuteOutline.add(cw);
 const mark=mesh(new T.SphereGeometry(.07,14,10),tipMat,booster,1.40,0,0);
 // Pour particles are an Eulerian vignette along the lip/chute, not solved grain trajectories.
 const rock=new T.IcosahedronGeometry(.12,0),waterGeo=new T.SphereGeometry(.026,6,5), dice=rnd(1902);
 const stones=[],wash=[],stationFeed=[];
 for(let i=0;i<150;i++){const scale=.3+.65*dice();const o=mesh(rock,load,truck);o.scale.setScalar(scale);stones.push({o,seed:dice(),jitter:dice()-.5,lift:dice()});}
 for(let i=0;i<54;i++){const o=mesh(waterGeo,water,truck);wash.push({o,seed:dice(),jitter:dice()-.5});}
 for(let i=0;i<40;i++){const o=mesh(rock,load,truck);o.scale.setScalar(.46+dice()*.38);stationFeed.push({o,seed:dice(),jitter:dice()-.5});}
 const bead=new T.SphereGeometry(.023,8,6),warm=emiss(0xffc686,1.2);
 for(let i=0;i<4;i++)mesh(bead,warm,truck,-.46+i*.08,3.24,.54);
 // Batch plant, anchored work lights, wash-pad drains and form rail.
 function col(x,z){
  bevel(plant,x,3.86,z,.27,7.7,.29,.031,frame);
  box(plant,x,.12,z,.60,.24,.58,grout);
  for(let y=1;y<7;y+=1.65)box(plant,x,y,z,.30,.048,.32,pale);
 }
 for(const x of [-3.04,2.80])for(const z of [-1.3,1.3])col(x,z);
 for(const y of [5.26,7.64]){
  for(const z of [-1.3,1.3])bevel(plant,-.12,y,z,6.1,.26,.20,.025,frame);
  for(const x of [-3.04,2.8])bevel(plant,x,y,0,.22,.23,2.78,.027,frame);
 }
 for(const sign of [-1,1])bar(plant,V(-3,5.34,-1.29),V(2.8,7.61,sign*1.28),.054,frame);
 for(const x of [-1.92,1.92]){
  cyl(plant,x,7.86,0,1.02,1.02,2.8,frame,'y');cyl(plant,x,5.98,0,1.02,.15,.98,pale,'y');
  for(let j=0;j<4;j++)mesh(new T.TorusGeometry(1.03,.035,6,32),pale,plant,x,7.05+j*.44,0).rotation.x=Math.PI/2;
  bevel(plant,x,9.32,0,2.2,.08,2.1,.023,ink);
 }
 bar(plant,V(1.92,5.53,0),V(2.66,5.40,2.8),.23,pale);bar(plant,V(2.66,5.40,2.8),V(2.50,4.46,2.85),.18,black);
 const flood=group(plant,-.7,6.11,1.44);bevel(flood,0,0,0,.47,.14,.18,.03,frame);box(flood,0,-.02,.101,.40,.077,.025,white);light(0xffe1af,110,-4.05,5.99,-1.40,18);
 plate(plant,'BATCH / 02',2.7,.43,-.74,5.36,1.42,0,'#b5c9cc','#263640');
 for(let i=-2;i<=2;i++)box(plant,2.75+i*.13,1.6,1.48,.066,.86,.034,i%2?safety:black).rotation.z=-.34;
 box(environment,0,-.12,0,230,.18,230,asphalt);
 for(let i=-6;i<7;i++)for(let j=-4;j<4;j++){
  if(i>=-2&&i<=2&&j>=-1&&j<=1){box(environment,i*2.52,-.021,j*3.18,2.50,.022,3.15,grout); }
  if((i+j)%3===0)box(environment,i*3.2,-.012,j*3.72,.73,.008,.038,paint);
 }
 for(let i=0;i<13;i++){const x=i*.24-1.46;box(environment,x,.001,2.04,.062,.005,.47,safety).rotation.y=-.60;}
 for(let i=0;i<15;i++){const x=i*.16-.99;box(pour,x,.0005,1.43,.053,.010,.40,black);}
 // A small pour form lives downstream of the extension, not across the axle sweep.
 for(const z of [-.53,.53]){
  bevel(pour,5.13,.18,z,1.62,.34,.09,.021,frame);
  for(const x of [4.45,4.80,5.15,5.50,5.84])box(pour,x,.15,z*1.17,.061,.30,.07,pale);
 }
 for(const x of [4.36,5.90])bevel(pour,x,.18,0,.09,.34,1.02,.021,frame);
 box(pour,5.12,.04,0,1.44,.08,.97,grout);
 for(const x of [4.55,4.85,5.16,5.46,5.76])bar(pour,V(x,.12,-.44),V(x,.12,.44),.011,safety);
 for(const z of [-.31,-.10,.10,.31])bar(pour,V(4.50,.11,z),V(5.78,.11,z),.012,safety);
 const pourBed=bevel(pour,5.12,.12,0,1.40,.12,.92,.023,load);
 for(const z of [-6,12,19])for(const x of [-12,-3,7,16]){
  bar(environment,V(x,0,z),V(x,5.2,z),.055,frame);
  box(environment,x,5.11,z+.12,.25,.10,.40,frame);box(environment,x,5.05,z+.12,.22,.027,.32,white);
  if(z===12)light(0xfadabb,92,x,5.01,z+.12,15);
 }
 const hazeRand=rnd(92);
 for(let i=0;i<32;i++){
  const x=hazeRand()*66-33,z=-14-hazeRand()*35,h=.4+hazeRand()*2.4;
  box(environment,x,h/2,z,1.1+hazeRand()*3,h,1.2+hazeRand()*3,ink);
 }
 function glimmer(color,stops,x,y,z,l,w,parent=environment) {
  const g=document.createElement('canvas');g.width=g.height=128;const cx=g.getContext('2d');
  const gr=cx.createRadialGradient(64,64,3,64,64,63);
  stops.forEach(([at,alpha])=>gr.addColorStop(at,'rgba('+color+','+alpha+')'));
  cx.fillStyle=gr;cx.fillRect(0,0,128,128);
  const tex=new T.CanvasTexture(g);tex.colorSpace=T.SRGBColorSpace;
  const o=mesh(new T.PlaneGeometry(l,w),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),parent,x,y,z);
  o.rotation.x=-Math.PI/2;return o;
 }
 glimmer('0,5,10',[[0,.85],[.53,.70],[1,0]],-2.60,.023,0,13.9,3.55,truck);
 for(const [x,z,w] of [[-6,-.2,9],[-3,4.8,13],[7,11.98,12],[-12,11.98,12],[16,11.98,12]])glimmer('255,173,95',[[0,.23],[.5,.10],[1,0]],x,.019,z,w,w*.66);
 glimmer('136,196,254',[[0,.18],[.44,.08],[1,0]],-.6,.020,8.8,12,7);
 const overlays=[hopper,rearLip,fenders,step,ladder].map(({id,center:[x,side,y],half:[dx,ds,dy]})=>{
  const b=box(truck,x,y,side,2*dx,2*dy,2*ds,hidden);b.name=id;
  const outline=new T.LineSegments(new T.EdgesGeometry(b.geometry),new T.LineBasicMaterial({color:0xc5e6fc,opacity:.42,transparent:true}));
  b.add(outline);return b;
 });
 const shots={
  yard:{eye:[9.2,6.35,10.70],focus:[-2.80,2.3,0],zoom:1},
  side:{eye:[-2.15,4.25,12.5],focus:[-2.5,1.98,0],zoom:1.15},
  charge:{eye:[8.15,7.90,11.0],focus:[-2.80,3.58,0],zoom:1.00},
  drum:{eye:[3.0,5.42,8.2],focus:[-2.62,2.79,0],zoom:1.24},
  discharge:{eye:[9.0,6.10,8.35],focus:[.75,2.15,0],zoom:1.11},
  wash:{eye:[8.12,4.10,7.65],focus:[.27,2.03,0],zoom:1.25},
  catch:{eye:[2.0,3.22,8.7],focus:[-.2,1.86,0],zoom:1.56},
  service:{eye:[4.3,3.55,7.85],focus:[-.40,1.83,.22],zoom:1.46},
  cradle:{eye:[1.76,2.52,3.47],focus:[-.28,1.80,.24],zoom:1.40},
  tail:{eye:[9.0,4.9,8.30],focus:[-.88,1.85,0],zoom:1.36},
  mud:{eye:[2.50,1.19,4.48],focus:[-1.68,.56,1.0],zoom:1.75},
 };
 let lastW=-1,lastH=-1;
 function draw(d){
  theme();
  const fit=canvas.getBoundingClientRect(),w=Math.max(2,Math.floor(fit.width)),h=Math.max(2,Math.floor(fit.height));
  if(lastW!==w||lastH!==h){lastW=w;lastH=h;renderer.setPixelRatio(Math.min(devicePixelRatio,1.55));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const a=shots[d.view]||shots.yard,b=shots[d.nextView]||a,k=d.cameraMix||0;
  const xy=d.drive??0;truck.position.z=xy;
  truck.position.x=d.driveX??0;truck.rotation.y=d.driveYaw??0;
  const eye=V(...a.eye).lerp(V(...b.eye),k),focus=V(...a.focus).lerp(V(...b.focus),k);
  const wide=w<h*1.45;
  camera.position.copy(eye).add(V(truck.position.x,0,truck.position.z));
  camera.zoom=T.MathUtils.lerp(a.zoom,b.zoom,k)*(wide?.82:1);
  camera.lookAt(focus.add(V(truck.position.x,0,truck.position.z)));camera.updateProjectionMatrix();
  const q=d.spin??0;
  roll.rotation.x=q+.31;rollers.forEach((r,i)=>r.rotation.x=-q*trR/.17+.2*i);
  shellCut.visible=!!d.cut;shellClosed.visible=!d.cut;cutLamp.intensity=d.cut?25:0;
  const state=d.f, position=d.chute??0;
  const mounted=d.working?0:state.trim;
  const cradle=d.working?(d.cradle??0):state.mode==='stowed'?1:0;
  const keeper=d.working?(d.keeper??0):state.mode==='stowed'?1:0;
  const carrierPose=dockPose({yaw:position,slide:dock.stroke*cradle,trim:mounted,docked:keeper>=1});
  const ob=d.working&&d.dockStep?{center:carrierPose.center}:chuteBox(state);
  main.position.set(carrierPose.pivotX,1.824,0);
  main.rotation.y=-position*deg;
  carrier.position.x=carrierPose.pivotX;
  carrier.rotation.y=0;
  lockPin.position.y=.15+.15*(1-keeper);
  latchLamp.material=keeper>=.999?white:amber;
  dockFlood.intensity=d.dockStep?7.2:0;
  hinged.rotation.z=-(d.drop??0)*deg;
  const fold=d.unfold??0;ext1.rotation.z=(1-clamp(fold*2))*Math.PI;ext2.rotation.z=(1-clamp((fold-.5)*2))*Math.PI;
  boxVisibility(chuteStrut,cradle<.001&&position<8);
  booster.rotation.z=(d.boost??-8)*deg;
  wheelRotation.forEach(g=>g.rotation.z=-(d.wheels??0));
  boostOutline.visible=!!d.hit||!!d.overlays;boostOutline.material=d.hit?impact:hidden;
  overlays.forEach(o=>o.visible=!!d.overlays);
  chuteOutline.visible=!!d.hit||!!d.overlays||(state.mode==='unknown'&&!d.working)||d.dockStep==='slide';
  lineM.color.set(d.hit?0xff7c62:0x85bbd7);
  chuteOutline.rotation.y=d.dockStep?-position*deg:0;
  chuteOutline.position.set(ob.center[0],ob.center[2],ob.center[1]);chuteOutline.material=state.mode==='unknown'||!d.hit?hidden:impact;
  mark.visible=!!d.hit;mark.position.set(...(d.mark?[d.mark[0],d.mark[2],d.mark[1]]:[1.4,0,0]));
  mark.scale.setScalar(1.0+(d.flash??0)*.8);
  const vp=d.t??0,fill=d.fill??.55;
  const pourOn=d.pour??0;pourBed.visible=(d.t??0)>=15&&!!d.working||d.view==='discharge';
  pourBed.scale.set(1,Math.max(.05,clamp(((d.t??0)-15)/5.5))*1.9,1);
  for(let i=0;i<stones.length;i++){
   const {o,seed,jitter,lift}=stones[i],u=(seed+vp*.61)%1, t=i/stones.length;
   o.visible=t<fill*.8||(pourOn>.01&&t<.24);
   if(t<.78){
    const x=.24+((seed+(d.flow??0))%1)*4.70,r=radius(x);
    const a=(seed*41+q*.58), localY=-r*.66+lift*r*fill*.64+.13*Math.sin(a);
    const localZ=jitter*r*1.14;
    o.position.set(shaft.position.x+x*Math.cos(shaft.rotation.z)-localY*Math.sin(shaft.rotation.z),
      shaft.position.y+x*Math.sin(shaft.rotation.z)+localY*Math.cos(shaft.rotation.z),localZ);
    o.visible=o.visible&&!!d.cut;
   }else{
    o.visible=pourOn>.01;
    const x=-.47+u*5.58;
    const h=x<=.5?3.13-(x+.47)*1.23:x<4.49?1.93-(x-.5)*.154:1.316-(x-4.49)**2*2.27;
    o.position.set(x,Math.max(.21,h)+.048*Math.sin(i+vp*14),jitter*.37);
   }
  }
  for(const {o,seed,jitter} of wash){
   o.visible=!!d.wash;
   const u=(seed+vp*.9)%1;
   o.position.set(.57+u*3.8,1.98-.65*u+.09*Math.sin(u*4),jitter*.31);
  }
  for(const {o,seed,jitter} of stationFeed){o.visible=!!d.charge;const u=(seed+vp*.91)%1;o.position.set(-.90+jitter*.31,4.53-.87*u,jitter*.43);}
  renderer.render(scene,camera);
 }
 function boxVisibility(o,v){o.visible=v;}
 return {draw,chute:()=>({bearingX:main.position.x,yawDeg:-main.rotation.y/deg,scaleX:main.scale.x,pinHeight:lockPin.position.y}),dispose:()=>renderer.dispose(),renderer};
}
