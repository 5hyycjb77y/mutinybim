// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {bracketXY,dims} from './model.mjs';
const rr=Math.PI/180;
export function makeScene(canvas,shell){
 let r;try{r=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});}catch{return null;}
 r.setPixelRatio(Math.min(devicePixelRatio,1.65));
 r.outputColorSpace=T.SRGBColorSpace;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.08;
 const s=new T.Scene(),c=new T.PerspectiveCamera(39,1,.05,110);c.up.set(0,0,1);
 const css=k=>getComputedStyle(shell).getPropertyValue('--mutiny-'+k).trim();
 const paint=(key,roughness=.45,metalness=.18)=>new T.MeshStandardMaterial({color:css(key),roughness,metalness});
 const fixed=paint('muted',.57,.45),shellMat=paint('border',.31,.65),floor=paint('surface',.86,.04),accent=paint('accent',.31,.5);
 const hazard=paint('danger',.21,.45), glow=new T.MeshBasicMaterial({color:css('warning')});
 const lamp=new T.MeshBasicMaterial({color:css('text')});
 const glass=new T.MeshPhysicalMaterial({color:css('accent'),transparent:true,opacity:.24,roughness:.26,metalness:.35,side:T.DoubleSide,depthWrite:false});
 const lines=new T.LineBasicMaterial({color:css('muted'),transparent:true,opacity:.40});
 const flash=new T.MeshBasicMaterial({color:css('danger'),transparent:true,opacity:.14,depthWrite:false,side:T.DoubleSide});
 const geometry=new Map();
 function bx(parent,m,x,y,z,a,b,h,edged=false){
  const id=[a,b,h].join(','), g=geometry.get(id)??new T.BoxGeometry(a,b,h);geometry.set(id,g);
  const v=new T.Mesh(g,m);v.position.set(x,y,z);parent.add(v);
  if(edged)v.add(new T.LineSegments(new T.EdgesGeometry(g,35),lines));return v;
 }
 function tube(parent,m,x,y,z,r0,h,sides=22){
  const o=new T.Mesh(new T.CylinderGeometry(r0,r0,h,sides),m);o.rotation.x=Math.PI/2;o.position.set(x,y,z);parent.add(o);return o;
 }
 function strip(points,r0,mat,parent=s){
  const curve=new T.CatmullRomCurve3(points.map(a=>new T.Vector3(...a)));
  const o=new T.Mesh(new T.TubeGeometry(curve,32,r0,7,false),mat);parent.add(o);
 }
 const env=new T.Group();s.add(env);
 // Synthetic building extents 40×25 m; camera sees a cut away section.
 for(const [x,y,w,h] of [[-13.15,0,13.7,25],[8.35,0,23.3,25],[-4.8,8.25,3,8.5]])bx(env,floor,x,y,-.18,w,h,.36);
 for(let x=-18;x<=18;x+=2)if(x<-6.3||x>-3.3)bx(env,shellMat,x,1,.003,.016,23,.006);
 for(let y=-11;y<=11;y+=2){bx(env,shellMat,-12.65,y,.004,12.7,.015,.006);bx(env,shellMat,7.85,y,.004,22.3,.015,.006);}
 bx(env,floor,-5,-7,-6.2,24,10,.38);
 for(let i=0;i<8;i++){const x=-15+i*4.1;bx(env,shellMat,x,6,2.65,.34,.34,5.3,true);bx(env,shellMat,x,6,4.5,2.05,.36,.3);}
 bx(env,shellMat,0,8.0,5,35,.3,.45);
 for(let k=-4;k<=4;k++){
   const x=k*3.7;bx(env,shellMat,x,1,4.85,.24,14,.16);
   bx(env,lamp,x,3.1,4.75,.12,5.9,.035);
 }
 for(let i=0;i<11;i++){const x=i*2-10;bx(env,shellMat,x,10.9,1.8,1.93,.15,3.6,true);bx(env,glass,x,10.8,1.9,1.85,.04,2.45);}
 const newPower=(color,intensity,pos,dist)=>{
  const p=new T.PointLight(color,intensity,dist,1.75);p.position.set(...pos);s.add(p);return p;};
 s.add(new T.HemisphereLight(css('text'),css('border'),1.8));
 const key=new T.DirectionalLight(css('text'),3.3);key.position.set(-6,-9,9);s.add(key);
 const rim=new T.DirectionalLight(css('accent'),1.9);rim.position.set(4,7,4);s.add(rim);
 newPower(css('warning'),37,[3,-1,4],12);
 const impactLight=newPower(css('danger'),0,[0,0,2.06],5);

 const gate=new T.Group();s.add(gate);
 bx(gate,shellMat,0,0,.035,2.28,2.25,.07,true);
 bx(gate,glass,0,0,2.33,2.16,2.16,.05,true);
 for(const y of [-1.06,1.06])bx(gate,shellMat,0,y,2.33,2.16,.05,.08,true);
 for(const x of [-1.06,1.06])bx(gate,shellMat,x,0,2.33,.05,2.16,.08,true);
 bx(gate,lamp,0,-.83,2.281,1.2,.04,.016);bx(gate,lamp,-.83,0,2.280,.04,1.2,.016);
 for(let j=0;j<4;j++){
  const a=(j*90+45)*rr;bx(gate,shellMat,1.05*Math.cos(a),1.05*Math.sin(a),1.16,.10,.10,2.3,true);
 }
 // Fade cage arcs and verticals around the rear to keep tested envelopes legible.
 for(let i=0;i<12;i++){
   const a=(i*12-20)*rr;const x=1.045*Math.cos(a),y=1.045*Math.sin(a);
   tube(gate,fixed,x,y,1.13,.018,2.21,10);
 }
 bx(gate,fixed,1.02,0,1.05,.04,.10,2.08);
 const rotor=new T.Group();gate.add(rotor);tube(rotor,fixed,0,0,1.10,.06,2.19);
 const wingMeshes=[];
 for(let j=0;j<3;j++){
   const g=new T.Group();g.rotation.z=j*Math.PI*2/3;rotor.add(g);
   const wing=bx(g,glass,.5,0,1.05,.8,.05,2.1,true);wingMeshes.push(wing);
   bx(g,accent,.50,0,2.085,.8,.05,.028);
   bx(g,accent,.50,0,.10,.8,.05,.028);
   bx(g,accent,.887,0,1.05,.026,.05,2.1);
   for(let k=1;k<=5;k++)bx(g,fixed,.52,0,k*.32,.73,.045,.022);
 }
 const br=bx(gate,glow,0,0,2.15,.10,.10,.30,true);br.rotation.z=60*rr;
 const halo=new T.Mesh(new T.SphereGeometry(.12,18,10),flash);gate.add(halo);
 const marker=new T.Group();gate.add(marker);
 strip(Array.from({length:24},(_,i)=>[.92*Math.cos(i*120/23*rr),.92*Math.sin(i*120/23*rr),.085]),.007,accent,marker);
 for(let k=0;k<=6;k++){const a=k*20*rr;const o=bx(marker,k===3?glow:fixed,.95*Math.cos(a),.95*Math.sin(a),.083,.085,.018,.012);o.rotation.z=a;}
 // Transfer bank beyond the foreground: rendered motion is a stylized
 // representative, no collision verdict for decorative trim.
 const steps=[];
 const line=(xx,yy,len,rise,w,n,label)=>{
   const g=new T.Group();g.position.set(xx,yy,0);g.rotation.z=-Math.PI/2;env.add(g);
   const z=-rise/2, slope=Math.atan2(-rise,len);
   const apron=bx(g,shellMat,len/2,0,z-.11,Math.hypot(len,rise),w+.42,.21,true);apron.rotation.y=-slope;
   for(const y of [-.57,.57]){
    strip([[0,y,.88],[1,y,.72],[len*.5,y,-rise*.5+.85],[len-1,y,-rise+.96],[len,y,-rise+.88]],.019,accent,g);
    const gl=bx(g,glass,len/2,y,z+.55,Math.hypot(len,rise),.023,.65);gl.rotation.y=-slope;
   }
   for(let i=0;i<n;i++){
    const v=bx(g,i%4===0?fixed:shellMat,0,0,0,len/n*.94,w,.055,true);
    steps.push({v,i,n,len,rise,label});
   }
 };
 line(-4.0,3.8,10.392,6,1,34,'treads');
 line(-5.45,3.8,28.227,6,1,51,'pallets');
 line(11.6,11.9,30,0,1,42,'belt');
 let others=[];
 for(let i=0;i<4;i++){
   const g=new T.Group();g.position.set(2.25+i*1.72,3.0,0);env.add(g);
   for(const x of [-.57,.57]){
    bx(g,shellMat,x,0,.46,.24,.80,.91,true);
    bx(g,lamp,x,0,.921,.06,.45,.03);
   }
   const m=new T.Group();g.add(m);
   if(i===0){tube(m,fixed,0,0,.49,.087,.98);for(let j=0;j<3;j++){const a=j*120*rr;const b=bx(m,accent,.24*Math.cos(a),.24*Math.sin(a),.94,.49,.035,.035);b.rotation.z=a;}}
   if(i===1){for(const x of [-.50,.50]){const leaf=new T.Group();leaf.position.x=x;m.add(leaf);bx(leaf,glass,-Math.sign(x)*.22,0,.77,.44,.025,.59,true);}}
   if(i===2){for(const x of [-.5,.5])bx(m,glass,x*.6,0,.67,.40,.035,.53,true);}
   if(i===3){bx(m,accent,.23,0,.82,.5,.05,.05);m.position.x=-.49;}
   others.push(m);
 }
 const bollard=new T.Group();bollard.position.set(6,-3,.04);env.add(bollard);tube(bollard,fixed,0,0,.45,.05,.90);
 bx(env,shellMat,6,-3,.025,.25,.24,.05,true);
 const beam=bx(env,shellMat,-4.7,.3,1,3.3,.34,.27,true);
 function draw({phase=0,pose=60,cam='rotor',f,hit=false,flare=0}){
   const bounds=canvas.getBoundingClientRect();const W=Math.max(1,Math.round(bounds.width)), H=Math.max(1,Math.round(bounds.height));
   r.setSize(W,H,false); c.aspect=W/H;c.updateProjectionMatrix();
   const dark=shell.closest('[data-mutiny-scheme]')?.dataset.mutinyScheme==='dark';
   const bg=new T.Color(css('viewer-background'));s.background=bg; s.fog=new T.Fog(bg,cam==='hall'?18:7,cam==='hall'?60:29);
   r.toneMappingExposure=dark?1.04:.90;
   const [x,y]=bracketXY(f);
   br.position.set(x,y,2.15); rotor.rotation.z=pose*rr;
   br.material=hit?hazard:glow;wingMeshes[0].material=hit?hazard:glass;
   if(hit) for(const o of wingMeshes[0].children)o.visible=false;
   else for(const o of wingMeshes[0].children)o.visible=true;
   halo.visible=hit;halo.position.set(x,y,2.06);halo.scale.setScalar(1+.7*flare);
   impactLight.position.set(x-.09,y-.12,2.25);impactLight.intensity=hit?1.5+10*flare:0;
   for(const {v,i,n,len,rise,label} of steps){const p=((i+(label==='treads'?phase*3:phase*2.2))%n)/n;v.position.set(len*p,0,-rise*p);}
   const cycle=.5-.5*Math.cos(phase*1.6);
   others[0].rotation.z=phase*.38;
   others[1].children.forEach((x,i)=>x.rotation.z=(i===0?-1:1)*cycle*Math.PI/2);
   others[2].children.forEach((x,i)=>x.position.x=(i===0?-1:1)*(.3+.15*cycle));
   others[3].rotation.y=-cycle*Math.PI/2;
   bollard.rotation.y=cycle*Math.PI/2;
   beam.position.z=f.beamMm/1000-(3.8-.3)*6/10.392+.135;
   if(cam==='hall'){c.position.set(12,-17,8.5);c.lookAt(-2,1,.1);}
   else if(cam==='plan'){c.position.set(0,-.01,5.7);c.lookAt(0,0,.65);}
   else{const k=c.aspect<1.15?1.22:1;c.position.set(-.48*k,4.62*k,2.72*k);c.lookAt(0,0,1.23);}
   r.render(s,c);
 }
 return {draw,dispose:()=>r.dispose()};
}
