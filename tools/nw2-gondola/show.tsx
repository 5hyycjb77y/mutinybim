// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {MutinyThemeProvider,useMutinyColorScheme} from "@permitzip/bim-ui";
import {MutinyWordmark} from "@permitzip/bim-ui";
import * as T from "three";
import { OBSTACLES,FIN,crown,presets,solve,davit,monorail,pantograph,tierPoseAt,paveTier,checkTierWitness,tilt,socketGap,type Settings } from "./proof";

const deg=(x:number)=>x*Math.PI/180;
const show=(n:number)=>Number(n.toFixed(4)).toString();
const names={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"};
const clip = new URL(location.href).searchParams.has("clip");
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const hitAt=(r:ReturnType<typeof solve>)=>r.answer.contact?.at[0]?.reduce((a,b)=>(a+b)/2);
const vec=(v:readonly number[])=>new T.Vector3(v[0],v[2],-v[1]);
const demos=[davit(),monorail(),pantograph()].map(f=>{const a=paveTier(f);return {a,r:checkTierWitness(a.witness,f)};});
function prefixEnd(r:ReturnType<typeof solve>){
 let n=0,best:number|null=null;
 const visit=(p:typeof r.receipt.obstacles.proof,l:number,h:number)=>{
  if(n>=r.answer.prefix)return;
  if("split" in p){if(p.split!==0)throw new Error("expected a single varying coordinate");const m=(l+h)/2;visit(p.left,l,m);visit(p.right,m,h);}
  else{n++;best=h;}
 };
 visit(r.receipt.obstacles.proof,0,90);return best;
}

// Night dressing: lit glazing, a synthetic city 160 m below and a sky. Context only. Nothing here is in the proof,
// and all of it is far outside the rig's swept quadrant (the nearest city lot is 70 m from the tower centre).
const seeded=(n:number)=>()=>(n=(n*1664525+1013904223)>>>0)/4294967296;
function glazing(lit:T.Color[],glass:T.Color,frame:T.Color,share:number,seed:number){
 // Two maps: daylight colour (lit panes dimmed) and the glow of lit panes only.
 const cols=24,rows=40,w=10,h=20,r=seeded(seed),css=(k:T.Color)=>"#"+k.getHexString(T.SRGBColorSpace);
 const pane=()=>{const c=document.createElement("canvas");c.width=cols*w;c.height=rows*h;return [c,c.getContext("2d")!] as const;};
 const [cm,gm]=pane(),[ce,ge]=pane();
 gm.fillStyle=css(frame);gm.fillRect(0,0,cm.width,cm.height);ge.fillStyle="black";ge.fillRect(0,0,ce.width,ce.height);
 for(let y=0;y<rows;y++){
  const busy=r()<.12?.7:r()<.5?share*.3:share;
  for(let x=0;x<cols;x++){
   const on=r()<busy,k=lit[Math.floor(r()*lit.length)]!.clone().multiplyScalar(.55+.45*r());
   gm.fillStyle=css(on?k.clone().multiplyScalar(.45):glass);gm.fillRect(x*w+1,y*h+2,w-2,h-7);
   if(on){ge.fillStyle=css(k);ge.fillRect(x*w+1,y*h+2,w-2,h-7);}
  }
 }
 const tex=(c:HTMLCanvasElement)=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;};
 return {map:tex(cm),glow:tex(ce)};
}
function dressing(s:T.Scene,color:(n:string)=>T.Color){
 const surface=color("surface"),ink=color("viewer-background"),warm=color("warning"),cool=color("viewer-hover"),cream=color("text"),muted=color("muted");
 const dark=surface.getHSL({h:0,s:0,l:0}).l<.5, white=new T.Color(1,1,1);
 const glassTone=ink.clone().lerp(cool,.07),frameTone=ink.clone().lerp(muted,.12),lit=[warm,warm,cream,cool.clone().lerp(cream,.55)];
 const own=glazing(lit,glassTone,frameTone,.26,182),city=glazing(lit,glassTone,frameTone,.17,1821);
 const glass=(t:ReturnType<typeof glazing>,glow:number)=>new T.MeshStandardMaterial({map:t.map,emissive:white,emissiveMap:t.glow,emissiveIntensity:dark?glow:0,metalness:.4,roughness:.38});
 const facade=glass(own,1);
 // Sky dome and fog: a warm city glow at the horizon, cool overhead.
 const horizon=surface.clone().lerp(warm,dark?.12:.05).lerp(cool,dark?.05:.08), zenith=ink.clone().lerp(cool,dark?.07:.3).multiplyScalar(dark?.75:1);
 const dome=new T.SphereGeometry(1550,36,18),tint:number[]=[],pos=dome.attributes.position!;
 for(let i=0;i<pos.count;i++){const y=pos.getY(i)/1550,k=y<0?horizon.clone().lerp(ink,Math.min(1,-y*5)):horizon.clone().lerp(zenith,Math.min(1,y**.5));tint.push(k.r,k.g,k.b);}
 dome.setAttribute("color",new T.Float32BufferAttribute(tint,3));
 const sky=new T.Mesh(dome,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide,fog:false,depthWrite:false}));sky.renderOrder=-1;s.add(sky);
 s.fog=new T.Fog(horizon,150,980);
 if(dark){
  const r=seeded(7),pts:number[]=[];
  for(let i=0;i<650;i++){const u=r()*Math.PI*2,v=.05+r()*.95,q=Math.sqrt(1-v*v);pts.push(1450*q*Math.cos(u),1450*v,1450*q*Math.sin(u));}
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  s.add(new T.Points(g,new T.PointsMaterial({color:cream,size:1.5,sizeAttenuation:false,fog:false,transparent:true,opacity:.5})));
 }
 // Street grid around the tower block: 80 m pitch, 16 m streets, tower centre at three (-15, 15).
 const G=-160,P=80,N=7,cx=-15,cz=15,E=(2*N+1)*P,half=E/2;
 const map=document.createElement("canvas");map.width=map.height=1024;const g=map.getContext("2d")!,px=1024/E;
 const css=(k:T.Color)=>"#"+k.getHexString(T.SRGBColorSpace);
 g.fillStyle=css(ink.clone().lerp(muted,dark?.05:.25));g.fillRect(0,0,1024,1024);
 for(let i=-N;i<=N;i++)for(let j=-N;j<=N;j++){
  const x=(i*P+half-(P-16)/2)*px,y=(j*P+half-(P-16)/2)*px,w=(P-16)*px;
  g.fillStyle=css(ink.clone().lerp(muted,dark?.11:.35));g.fillRect(x-2*px,y-2*px,w+4*px,w+4*px);
  g.fillStyle=css(ink.clone().lerp(muted,dark?.02:.2));g.fillRect(x,y,w,w);
 }
 g.fillStyle=css(warm.clone().multiplyScalar(.35));
 for(let k=-N-1;k<=N;k++){const c=(k*P+P/2+half)*px;for(let t=0;t<1024;t+=6){g.fillRect(c-.5,t,1,3);g.fillRect(t,c-.5,3,1);}}
 const ground=new T.CanvasTexture(map);ground.colorSpace=T.SRGBColorSpace;ground.anisotropy=8;
 const plane=new T.Mesh(new T.PlaneGeometry(E,E),new T.MeshStandardMaterial({map:ground,roughness:.95,metalness:0}));
 plane.rotation.x=-Math.PI/2;plane.position.set(cx,G-.02,cz);s.add(plane);
 // Buildings: wall UVs scaled to true size so every window is 1.5 m x 4 m; roofs and plant separate.
 const wall:number[]=[],wallUv:number[]=[],wallN:number[]=[],roof:number[]=[],roofN:number[]=[],red:T.Vector3[]=[];
 const face=(p0:T.Vector3,p1:T.Vector3,p3:T.Vector3,n:number[],uv:number[]|null)=>{
  const p2=p1.clone().add(p3).sub(p0),v=uv?wall:roof,nn=uv?wallN:roofN;
  for(const p of [p0,p1,p2,p0,p2,p3]){v.push(p.x,p.y,p.z);nn.push(...n);}
  if(uv){const [u0,v0,u1,v1]=uv as [number,number,number,number];wallUv.push(u0,v0,u1,v0,u1,v1,u0,v0,u1,v1,u0,v1);}
 };
 const r=seeded(1820);
 const block=(x:number,z:number,w:number,d:number,y0:number,h:number)=>{
  const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,y1=y0+h,V=(a:number,b:number,c:number)=>new T.Vector3(a,b,c);
  const ou=Math.floor(r()*24)/24,ov=Math.floor(r()*40)/40,vh=h/160,uv=(l:number)=>[ou,ov,ou+l/36,ov+vh];
  face(V(x1,y0,z1),V(x1,y0,z0),V(x1,y1,z1),[1,0,0],uv(d));face(V(x0,y0,z0),V(x0,y0,z1),V(x0,y1,z0),[-1,0,0],uv(d));
  face(V(x0,y0,z1),V(x1,y0,z1),V(x0,y1,z1),[0,0,1],uv(w));face(V(x1,y0,z0),V(x0,y0,z0),V(x1,y1,z0),[0,0,-1],uv(w));
  face(V(x0,y1,z1),V(x1,y1,z1),V(x0,y1,z0),[0,1,0],null);
 };
 for(let i=-N;i<=N;i++)for(let j=-N;j<=N;j++)for(const a of [-1,1])for(const b of [-1,1]){
  const x=cx+i*P+a*16,z=cz+j*P+b*16,far=Math.max(Math.abs(x-cx),Math.abs(z-cz));
  if(far<70||r()<.16)continue;
  const w=11+r()*15,d=11+r()*15,tall=far>300&&r()<.07;
  const h=tall?95+r()*60:7+r()**2*(far>260?80:far>150?42:24);
  block(x,z,w,d,G,h);
  if(h>55&&r()<.55){const k=.55+r()*.25,h2=8+r()*26;block(x,z,w*k,d*k,G+h,h2);if(h+h2>95)red.push(new T.Vector3(x,G+h+h2+.6,z));}
  else{if(h>95)red.push(new T.Vector3(x,G+h+.6,z));if(r()<.6)block(x+(r()-.5)*w*.4,z+(r()-.5)*d*.4,3+r()*4,3+r()*4,G+h,2+r()*2.5);}
 }
 const walls=new T.BufferGeometry();walls.setAttribute("position",new T.Float32BufferAttribute(wall,3));walls.setAttribute("normal",new T.Float32BufferAttribute(wallN,3));walls.setAttribute("uv",new T.Float32BufferAttribute(wallUv,2));
 s.add(new T.Mesh(walls,glass(city,.85)));
 const roofs=new T.BufferGeometry();roofs.setAttribute("position",new T.Float32BufferAttribute(roof,3));roofs.setAttribute("normal",new T.Float32BufferAttribute(roofN,3));
 s.add(new T.Mesh(roofs,new T.MeshStandardMaterial({color:ink.clone().lerp(muted,dark?.06:.3),roughness:.95,metalness:.05})));
 // Street lamps, traffic streaks and aviation lights: instanced, unlit, fogged with distance.
 const lampGeo=new T.BoxGeometry(.9,.4,.9),lamps=new T.InstancedMesh(lampGeo,new T.MeshBasicMaterial({color:warm.clone().lerp(cream,.35)}),2*(2*N+2)*2*Math.ceil(E/26));
 const m=new T.Matrix4();let n=0;
 for(let k=-N-1;k<=N;k++)for(const side of [-8.5,8.5])for(let t=-half;t<half;t+=26){
  const c=k*P+P/2+side;m.makeTranslation(cx+c,G+7,cz+t);lamps.setMatrixAt(n++,m);m.makeTranslation(cx+t+13,G+7,cz+c);lamps.setMatrixAt(n++,m);
 }
 lamps.count=n;s.add(lamps);
 const streak=(mat:T.Material,count:number,lane:number,seed:number)=>{
  const q=seeded(seed),im=new T.InstancedMesh(new T.BoxGeometry(1,.35,.55),mat,count),o=new T.Object3D();
  for(let i=0;i<count;i++){
   const k=Math.floor(q()*(2*N+2))-N-1,c=k*P+P/2+lane,t=(q()-.5)*E*.96,l=5+q()*16,alongX=q()<.5;
   o.position.set(alongX?cx+t:cx+c,G+.7,alongX?cz+c:cz+t);o.scale.set(alongX?l:1,1,alongX?1:l);o.updateMatrix();im.setMatrixAt(i,o.matrix);
  }
  s.add(im);
 };
 streak(new T.MeshBasicMaterial({color:cream}),260,-3,31);streak(new T.MeshBasicMaterial({color:color("danger")}),260,3,32);
 const air=new T.InstancedMesh(new T.IcosahedronGeometry(1.1,0),new T.MeshBasicMaterial({color:color("danger")}),Math.max(1,red.length));
 red.forEach((p,i)=>{m.makeTranslation(p.x,p.y,p.z);air.setMatrixAt(i,m);});air.count=red.length;s.add(air);
 return {facade};
}
function scene(host:HTMLDivElement){
 const col=(n:string)=>getComputedStyle(host).getPropertyValue("--mutiny-"+n).trim();
 const color=(n:string)=>new T.Color(col(n));
 const r=new T.WebGLRenderer({antialias:true,powerPreference:"low-power"});
 r.setPixelRatio(Math.min(devicePixelRatio,1.5));r.outputColorSpace=T.SRGBColorSpace;
 r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.09;
 host.replaceChildren(r.domElement);
 const s=new T.Scene();s.background=color("surface");
 const a=new T.AmbientLight(color("text"),.56);s.add(a);
 const key=new T.DirectionalLight(color("text"),1.45);key.position.set(4,15,10);s.add(key);
 const rim=new T.DirectionalLight(color("accent"),1.7);rim.position.set(-9,4,-12);s.add(rim);
 const fill=new T.DirectionalLight(color("viewer-hover"),2.1);fill.position.set(11,-1,-3);s.add(fill);
 const camera=new T.PerspectiveCamera(34,1,.25,1700);
 const matte=new T.MeshStandardMaterial({color:color("surface").lerp(color("muted"),.72),metalness:.55,roughness:.52});
 const dark=new T.MeshStandardMaterial({color:color("surface").lerp(color("muted"),.48),metalness:.3,roughness:.87});
 const pavement=new T.MeshStandardMaterial({color:color("viewer-background"),metalness:.05,roughness:1});
 const yellow=new T.MeshStandardMaterial({color:color("accent"),metalness:.32,roughness:.36});
 const cage=new T.MeshStandardMaterial({color:color("accent"),metalness:.46,roughness:.31,emissive:color("accent"),emissiveIntensity:.16});
 const warm=new T.MeshBasicMaterial({color:color("warning")});
 const spark=new T.MeshBasicMaterial({color:color("danger")});
 const cyan=new T.MeshBasicMaterial({color:color("viewer-hover")});
 const rail=new T.MeshStandardMaterial({color:color("muted").lerp(color("text"),.3),metalness:.82,roughness:.26});
 const shape=new T.BoxGeometry(1,1,1), cylinder=new T.CylinderGeometry(1,1,1,8);
 function box(p:number[],d:number[],mat:T.Material,parent:T.Object3D=s){
  const m=new T.Mesh(shape,mat);m.position.copy(vec(p));m.scale.set(d[0]!,d[2]! ,d[1]!);parent.add(m);return m;
 }
 function rod(parent:T.Object3D,mat:T.Material){const m=new T.Mesh(cylinder,mat);parent.add(m);return m;}
 function aim(mesh:T.Mesh,from:T.Vector3,to:T.Vector3,radius:number){
  const d=new T.Vector3().subVectors(to,from);mesh.position.copy(from).addScaledVector(d,.5);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize());
  mesh.scale.set(radius,d.length(),radius);
 }
 const night=dressing(s,color);
 const tower=new T.Mesh(shape,[night.facade,night.facade,dark,dark,night.facade,night.facade]);
 tower.position.copy(vec([-11.85,-11.85,-80]));tower.scale.set(42.3,160,42.3);s.add(tower);
 box([-11.85,-11.85,-.155],[42.55,42.55,.33],matte);
 // Forty floors at declared pitch below the proving datum. Slab-edge bands and lit glazing are scene context.
 for(let i=1;i<40;i++){
  const z=-i*4;
  box([9.315,-11.85,z],[.12,42.1,.42],i%10===0?warm:dark);
  box([-11.85,9.315,z],[42.1,.12,.42],i%10===0?cyan:dark);
 }
 for(let j=0;j<14;j++){
  const p=-30+j*3;
  box([9.42,p,-80],[.17,.08,159.8],matte);
  box([p,9.42,-80],[.08,.17,159.8],matte);
  // Decorative crown fins (not in the proof) stop at p <= -6 m: south and west of the slew sector, so never in the swing.
  if(p < -3){
   box([9,p,2.35],[.6,.3,2.3],dark);
   box([p,9,2.35],[.3,.6,2.3],dark);
  }
 }
 box([-15,-15,-159.5],[112,112,1],pavement);
 for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
  if(Math.abs(i)<4&&Math.abs(j)<4)continue;
  box([i*7,j*7,-158.99],[2.1,.11,.04],(i+j)%3===0?cyan:warm);
 }
 for(const y of [-.68,.68]){
  box([-12,y,.05],[25,.105,.1],rail);
  box([y,-12,.05],[.105,25,.1],rail);
 }
 for(let i=0;i<22;i++)box([-i*.95,0,.018],[.13,1.93,.036],dark);
 const staticMeshes=OBSTACLES.map(o=>box(o.min.map((n,i)=>(n+o.max[i]!)/2),o.min.map((n,i)=>o.max[i]!-n),o===FIN?matte:dark));
 // C-17 is a full-height north-facade fin carried 4 m above the parapet. The proof checks it from the parapet top
 // to its crown (staticMeshes[0]); the shaft below that is the same fin drawn down the facade.
 box([7.7,9.6,-79.4],[.3,.6,161.2],matte);
 // Roof plant, core and aviation lights. Illustrative only, never in the proof. Everything is either under 2.2 m
 // or west/south of x,y = -4 m, so it stays out of the boom and cradle sweep (first quadrant from the roof car) and off the car's track lanes.
 const plant=new T.MeshStandardMaterial({color:color("muted").lerp(color("surface"),.5),metalness:.45,roughness:.55});
 const beacon=new T.MeshBasicMaterial({color:color("danger")});
 const crownLine=new T.MeshBasicMaterial({color:color("accent").lerp(color("surface"),.25)});
 const fan=new T.CylinderGeometry(1,1,1,24);
 const disc=(p:number[],r:number,h:number,mat:T.Material)=>{const m=new T.Mesh(fan,mat);m.position.copy(vec(p));m.scale.set(r,h,r);s.add(m);return m;};
 box([-21,-19,2.3],[8,9,4.6],dark);box([-21,-19,4.68],[8.5,9.5,.16],matte);
 box([-16.96,-20.5,1.15],[.08,1.3,2.3],warm);box([-16.9,-19,3.7],[.1,7.4,.5],cyan);
 for(let i=0;i<6;i++)box([-25.06,-22.5+i*1.3,2.6],[.12,.8,3.2],rail);
 box([-22.5,-21,10.7],[.24,.24,12],rail);box([-22.5,-21,16.7],[1.6,.08,.08],rail);box([-22.5,-21,13.7],[1.1,.08,.08],rail);
 for(const t of [5.2,8.2,11.2,14.2])aim(rod(s,rail),vec([-22.5,-21,t]),vec([-21.4,-20,t-1.6]),.035);
 const top=new T.Mesh(new T.IcosahedronGeometry(.22,1),beacon);top.position.copy(vec([-22.5,-21,16.85]));s.add(top);
 for(const y of [-11.6,-7.2]){
  box([-14,y,1],[6.2,2.6,2],plant);box([-14,y,2.03],[6.3,2.7,.06],dark);
  for(const x of [-15.6,-12.4]){disc([x,y,2.12],.95,.12,rail);disc([x,y,2.2],.78,.05,dark);}
  for(let i=0;i<9;i++)box([-17.12,y-1.05+i*.26,1],[.06,.12,1.8],dark);
 }
 for(const z of [.45,.85])aim(rod(s,rail),vec([-17.6,-6,z]),vec([-17.6,-15,z]),.09);
 box([-28,-7,1.5],[4.2,4.2,3],plant);disc([-28,-7,3.08],1.6,.16,rail);disc([-28,-7,3.2],1.3,.06,dark);
 for(let i=0;i<7;i++)box([-25.85,-8.8+i*.6,1.4],[.06,.4,2.6],dark);
 for(const x of [-30,-24,-18,-12,-6])box([x,-29.5,.06],[3.6,.9,.12],matte);
 box([9.32,-11.85,1.24],[.07,41.9,.05],crownLine);box([-11.85,9.32,1.24],[41.9,.07,.05],crownLine);
 for(const [x,y] of [[9.3,9.3],[9.3,-33],[-33,9.3],[-33,-33]]){const b=new T.Mesh(new T.IcosahedronGeometry(.16,1),beacon);b.position.copy(vec([x,y,1.45]));s.add(b);}
 box([0,0,.36],[3.2,2.02,.62],dark);
 for(const x of [-1,1])for(const y of [-.76,.76])box([x,y,.14],[.41,.28,.28],rail);
 box([0,0,.71],[2.34,1.5,.12],yellow);
 box([0,0,1.75],[1.2,1,2.15],matte);
 const swivel=rod(s,yellow);aim(swivel,vec([0,0,2.78]),vec([0,0,3.15]),.42);
 const boom=rod(s,yellow),boomChord=rod(s,rail);
 const braces=Array.from({length:13},()=>rod(s,rail));
 const cradle=new T.Group();s.add(cradle);
 box([0,0,-.52],[6,.9,.16],cage,cradle);
 box([0,0,-.42],[5.8,.69,.055],dark,cradle);
 const nearEnd=box([2.91,0,.12],[.15,.9,.92],cage,cradle);
 for(const y of [-.4,.4]){
  for(const z of [-.34,.57])box([0,y,z],[6,.065,.07],cage,cradle);
  for(let i=0;i<=12;i++)box([i*.485-2.91,y,.105],[.047,.05,.89],cage,cradle);
  box([0,y,-.39],[5.9,.03,.08],warm,cradle);
 }
 for(const x of [-2.9,2.9])box([x,0,.57],[.065,.88,.065],cage,cradle);
 const cable=[rod(s,rail),rod(s,rail)],head=rod(s,yellow),rotator=rod(s,rail),light=new T.PointLight(color("warning"),28,9,2);cradle.add(light);
 light.position.set(2,0,.5);
 const contactMark=new T.Mesh(new T.IcosahedronGeometry(.16,1),spark);s.add(contactMark);
 const trace=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:color("accent"),transparent:true,opacity:.56,dashSize:.19,gapSize:.22}));s.add(trace);
 let traceKey="";
 const rings=Array.from({length:3},(_,i)=>{
  const m=new T.Mesh(new T.TorusGeometry(.23+i*.18,.015,6,36),spark);s.add(m);return m;
 });
 const res=()=>{
  const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
  r.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 };
 const observer=new ResizeObserver(res);observer.observe(host);res();
 return {
  draw(f:ReturnType<typeof crown>,param:Settings,slew:number,impact:boolean,first:number|undefined,orbit:number,reel=false){
   const p=tierPoseAt(f,[slew,param.luff,param.payout]);if(!p)return;
   const from=vec(p.origins[2]!),tip=vec(p.origins[3]!);tip.y+=param.payout;
   // The cradle hangs square to the boom and turns with the slew (tier frame 4); its mesh is built long along x.
   const body=vec(p.centres[0]!);cradle.position.copy(body);cradle.rotation.y=deg(slew)+Math.PI/2;
   aim(boom,from,tip,.102);aim(boomChord,from.clone().add(new T.Vector3(0,.2,0)),tip.clone().add(new T.Vector3(0,.2,0)),.058);
   for(const [i,m] of braces.entries())aim(m,from.clone().lerp(tip,i/14),from.clone().lerp(tip,(i+1)/14).add(new T.Vector3(0,.2,0)),.044);
   const along=new T.Vector3(-Math.sin(deg(slew)),0,-Math.cos(deg(slew)));
   aim(rotator,tip.clone().add(new T.Vector3(0,-.05,0)),tip.clone().add(new T.Vector3(0,-.32,0)),.14);
   aim(head,tip.clone().addScaledVector(along,-.55).add(new T.Vector3(0,-.32,0)),tip.clone().addScaledVector(along,.55).add(new T.Vector3(0,-.32,0)),.06);
   for(const [i,x] of [-2.67,2.67].entries())aim(cable[i]!,tip.clone().addScaledVector(along,Math.sign(x)*.5).add(new T.Vector3(0,-.34,0)),body.clone().addScaledVector(along,x).add(new T.Vector3(0,.59,0)),.021);
   nearEnd.material=impact?spark:cage;
   staticMeshes[0]!.material=impact?spark:matte;
   const point=vec(p.centres[1]!);contactMark.visible=impact;contactMark.position.copy(point);
   const profile=param.luff+"|"+param.payout;
   if(traceKey!==profile){traceKey=profile;trace.geometry.dispose();trace.geometry=new T.BufferGeometry().setFromPoints(Array.from({length:61},(_,i)=>vec(tierPoseAt(f,[i*1.5,param.luff,param.payout])!.centres[1]!)));trace.computeLineDistances();}
   // Working framing: from outside the north-east corner, so the cradle crosses the corner in front of the C-17 crown fin.
   const target=new T.Vector3(7.4,3.4,-7.4);
   camera.position.set(21.5+orbit*2.5,10.5-orbit*2,-18.5-orbit*1.5);
   // ?clip opens wide on the roof, tower and city, then settles on the working framing before the witness.
   if(reel){const k=Math.min(1,orbit/.42),e=k*k*(3-2*k);camera.position.lerp(new T.Vector3(64,52,-50),1-e);target.lerp(new T.Vector3(-8,-6,8),1-e);}
   if(host.clientWidth < 520){camera.position.multiplyScalar(1.2);target.x=5.6;}
   camera.lookAt(target);
   for(const ring of rings){ring.visible=impact;ring.position.copy(point);ring.quaternion.copy(camera.quaternion);}
   r.render(s,camera);
  },
  dispose(){observer.disconnect();s.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();if(o.material instanceof T.Material)o.material.dispose();}});r.dispose();r.domElement.remove();},
 };
}
function diagram(kind:"davit"|"rail"|"panto"|"shaft",active=false){
 const secondary="var(--mutiny-muted)", key="var(--mutiny-accent)", bad="var(--mutiny-danger)";
 const tray=(x:number,y:number,w:number,transform?:string)=><g transform={transform} stroke={key}><path d={`M${x} ${y} h${w} v12 h-${w} z`}/><path d={`M${x} ${y+6} h${w}`}/></g>;
 return <svg aria-hidden="true" viewBox="0 0 184 82" width="100%" height="72" fill="none" strokeWidth="1.8" style={{margin:"5px 0",background:"var(--mutiny-canvas)",borderRadius:6}}>
 {kind==="davit"?<><path stroke={secondary} d="M16 30H168M30 27v-14h30v49m94-35v-14h-30v49"/>{tray(52,60,79,active?"rotate(7 52 60)":undefined)}<path d="M61 61h65" stroke={active?bad:key} strokeDasharray="2 3"/></>:
 kind==="rail"?<><path stroke={secondary} d="M18 25h80q30 0 42 18t23 17h13M18 19h80q30 0 42 18t23 17h13"/><path d="M107 29v24m18-18v18" stroke={key}/>{tray(99,52,37)}<path d="M18 46h70" stroke={secondary} strokeDasharray="3 4"/></>:
 kind==="panto"?<><path stroke={secondary} d="M22 63h129v-17h16v28H22z"/><path stroke={key} d="m37 47 38-31 44 30m-82 8 38-31 44 30m0-7v18"/>{tray(105,63,33)}</>:
 <><path stroke={secondary} d="M66 8v67m-10-63h20m-20 18h20m-20 18h20m-20 18h20"/><path stroke={active?bad:key} strokeDasharray="5 3" d="M90 11v56"/>{[12,30,48,66].map((y,i)=><circle key={y} cx="66" cy={y} r="3" stroke={active&&i===2?bad:key}/>)}{tray(86,54,48)}</>}
 </svg>;
}
type Renderer=ReturnType<typeof scene>;
function App(){
 const [settings,setSettings]=useState<Settings>(presets.low),[checked,setChecked]=useState(()=>solve(presets.low));
 const [seek,setSeek]=useState(clip&&reduced?44:0),[playing,setPlaying]=useState(clip&&!reduced);
 const [lag,setLag]=useState(false),[miss,setMiss]=useState(false),[copied,setCopied]=useState(""),[visual,setVisual]=useState(true);
 const scheme=useMutinyColorScheme(),host=useRef<HTMLDivElement>(null),render=useRef<Renderer|null>(null),ta=useRef<HTMLTextAreaElement>(null);
 const stale=JSON.stringify(settings)!==JSON.stringify({luff:checked.fixture.drivers[1]!.range[0],payout:checked.fixture.drivers[2]!.range[0],depth:checked.fixture.maxDepth});
 const witnessAt=stale?undefined:hitAt(checked);
 const impact=witnessAt!==undefined&&Math.abs(seek-witnessAt)<.09;
 const current=crown(settings),wire=JSON.stringify(checked.receipt),prefix=prefixEnd(checked);
 const setPreset=(f:Settings)=>{setSettings(f);const r=solve(f);setChecked(r);setSeek(hitAt(r)??0);setPlaying(false);setCopied("");};
 const check=()=>{const r=solve(settings);setChecked(r);setCopied("");};
 useEffect(()=>{
  if(!host.current)return;
  try{const r=scene(host.current);render.current=r;setVisual(true);return ()=>{r.dispose();render.current=null;};}catch{setVisual(false);}
 },[scheme.resolved]);
 useEffect(()=>{render.current?.draw(current,settings,seek,impact,witnessAt,clip?seek/90:0,clip);},[settings,seek,impact,witnessAt,scheme.resolved]);
 useEffect(()=>{
  if(!playing)return;
  let start=0,id=0;
  const frame=(now:number)=>{
   if(!start)start=now;
   const dt=now-start, length=6500, t=Math.min(dt,length);
   const hitTime=witnessAt===undefined?Infinity:5100*witnessAt/90;
   const angle = t>=hitTime&&t<=hitTime+1400 ? witnessAt! : Math.min(90,90*(t-(t>=hitTime+1400?1400:0))/(witnessAt===undefined?6500:5100));
   setSeek(angle);
   if(dt<length)id=requestAnimationFrame(frame);else setPlaying(false);
  };id=requestAnimationFrame(frame);return ()=>cancelAnimationFrame(id);
 },[playing,witnessAt]);
 async function copy(){
  try{await navigator.clipboard.writeText(wire);setCopied("Copied exact checked JSON.");}
  catch{ta.current?.focus();ta.current?.select();setCopied("Exact checked JSON selected for manual copy.");}
 }
 const update=(which:"luff"|"payout",n:number)=>{setPlaying(false);setCopied("");setSettings({...settings,[which]:n});};
 const value=(label:string,value:string,cls="")=><div className="stat"><small>{label}</small><b className={cls}>{value}</b></div>;
 const contact=checked.answer.contact;
 return <>
 <header><div className="brand"><MutinyWordmark/><span className="id">Moves / Night Works II / №182</span></div><button onClick={()=>scheme.setPreference?.(scheme.resolved==="dark"?"light":"dark")} aria-label="Toggle color scheme">{scheme.resolved==="dark"?"Light scheme":"Dark scheme"}</button></header>
 <main>
 <div className="eyebrow">01 / Crown Transfer</div><h1>The Gondola</h1>
 <p>Parked clear. Dropped clear. Not clear on the turn.</p>
 <div className="layout">
 <div className="stage" aria-label="3D crown rig"><div ref={host} style={{position:"absolute",inset:0}}/>
 <div className="slate"><div className="eyebrow">Synthetic tower · Roof +160 m</div><b>{visual?"Roof car / NE corner":"WebGL unavailable. Proof and controls still work."}</b></div>
 <div className={"stage-label "+(impact?"collide":"")}><span>{impact?"CONTACT · CRADLE END × C-17":stale?"EDITED · RECHECK BEFORE READING":"SLEW / Luff "+show(settings.luff)+"°"}</span><span>{show(seek)}°</span></div></div>
 <section className="card"><h2>Slew proof</h2>
 <div className="row"><button className={JSON.stringify(settings)===JSON.stringify(presets.low)?"active":""} onClick={()=>setPreset(presets.low)}>Low luff</button><button className={JSON.stringify(settings)===JSON.stringify(presets.high)?"active":""} onClick={()=>setPreset(presets.high)}>High luff</button><button className={settings.depth===0?"active":""} onClick={()=>setPreset(presets.unresolved)}>Limited proof</button></div>
 <label>Luff <output>{settings.luff}°</output><input aria-label="Luff angle" type="range" min="10" max="60" step="1" value={settings.luff} onChange={e=>update("luff",+e.target.value)}/></label>
 <label>Ideal hanger drop <output>{settings.payout} m</output><input aria-label="Hanger drop" type="range" min=".8" max="2.2" step=".1" value={settings.payout} onChange={e=>update("payout",+e.target.value)}/></label>
 <label>Inspect slew pose <output>{show(seek)}°</output><input aria-label="Slew pose" type="range" min="0" max="90" step=".05" value={seek} onChange={e=>{setPlaying(false);setSeek(+e.target.value)}}/></label>
 <div className="row"><button className="primary" onClick={check}>Run proof</button><button onClick={()=>{if(reduced){setSeek(witnessAt??90);return;}setPlaying(!playing)}}>{reduced?"Show key pose":playing?"Pause":"Play sweep"}</button><button disabled={witnessAt===undefined} onClick={()=>{setPlaying(false);setSeek(witnessAt??0)}}>Witness pose</button></div>
 {stale&&<p role="status" className="accent"><strong>Stale.</strong> Results below describe the last checked fixture.</p>}
 <div className="stats">
 {value("Requested range","0–90°")}
 {value("Verified range",prefix===null?"EMPTY prefix":"0–"+show(prefix)+"°"+(prefix===90?"":" prefix only"))}
 {value("Solver verdict",names[checked.answer.verdict],"status-"+checked.answer.verdict)}
 {value("Stop reason",checked.answer.stop??"None")}
 {value("Reader result",checked.reader.status==="ok"?"Accepted exact receipt":"Rejected")}
 {value("First contact",checked.answer.verdict==="clear"?"None in scope":"Unknown")}
 </div>
 <p className="muted">{contact?"Rigid witness point inside "+contact.obstacle+" at "+show(contact.at[0]![0])+"–"+show(contact.at[0]![1])+"°. Not first contact.":checked.answer.verdict==="clear"?"All listed crown obstacles separated over the requested range.":"An empty prefix is not clearance."}</p>
 <div className="row rule"><button disabled={stale} onClick={copy}>Copy checked JSON</button><span className="muted" aria-live="polite">{copied}</span></div>
 <details><summary>Exact receipt / text fallback</summary><textarea ref={ta} aria-label="Exact checked receipt" readOnly value={wire}/></details>
 </section></div>
 <section className="table" aria-label="Mechanism family proof">
 <div className="card"><small className="eyebrow">M105 / Twin davit</small>{diagram("davit",lag)}<b>Platform tilt ≤ 1°</b><p>{show(tilt(lag?.14:.04))}° · {tilt(lag?.14:.04)<=1?"met":"short"}</p><button onClick={()=>setLag(!lag)}>{lag?"Nominal hoist":"Lag a hoist"}</button><p className="muted">6 m projected attachment spacing. Davit arm / finial: {names[demos[0]!.a.verdict]} (tier reader {demos[0]!.r.status}).</p></div>
 <div className="card"><small className="eyebrow">M106 / Monorail</small>{diagram("rail")}<b>Soffit clearance ≥ 150 mm</b><p>250 mm · {demos[1]!.a.rows[0]!.status}</p><p className="muted">Rigid world-level cradle under fixed soffit, R8 m bend; roll and drive forces unmodeled.</p></div>
 <div className="card"><small className="eyebrow">M107 / Pantograph</small>{diagram("panto")}<b>Reach ≥ 3 m</b><p>{demos[2]!.a.rows[0]!.status} · roof edge {names[demos[2]!.a.verdict]}</p><p className="muted">25–40° symmetric link slice, gondola only. No links, forces, or moving-body collision claimed.</p></div>
 <div className="card"><small className="eyebrow">M108 / Restraint</small>{diagram("shaft",miss)}<b>Socket interval ≤ 12 m</b><p>{socketGap(miss?[0,12,36]:[0,12,24,36])} m · {miss?"short":"met"}</p><button onClick={()=>setMiss(!miss)}>{miss?"Restore socket":"Miss one socket"}</button><p className="muted">Declared capture events only; engagement dynamics unmodeled.</p></div>
 </section>
 </main><footer className="muted">Synthetic geometry only. Fixed roof-car pose; no rope sway, structural capacity, field controls, or people. Dark scene support geometry is illustrative; the proof includes the listed boxes only.</footer>
 </>;
}
createRoot(document.getElementById("root")!).render(<MutinyThemeProvider initialColorScheme="dark" presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
