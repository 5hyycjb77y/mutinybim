// SPDX-License-Identifier: Apache-2.0
// Night context for the Sky Ring: sky dome, distance fog and a synthetic city around the tower.
// Illustrative only. None of it is in the proof; the city is built y-up and turned z-up by the scene,
// and every building stands below the roof ring and outside the tower's own block.
import * as T from "three";
export type Tone=(token:string)=>T.Color;
const seeded=(n:number)=>()=>(n=(n*1664525+1013904223)>>>0)/4294967296;
const hex=(k:T.Color)=>"#"+k.getHexString(T.SRGBColorSpace);

/** Window grid as two maps: daylight colour (lit panes dimmed) and the glow of lit panes only. 24 x 40 panes, 1.5 m x 4 m. */
export function glazing(lit:T.Color[],glass:T.Color,frame:T.Color,share:number,seed:number){
 const cols=24,rows=40,w=10,h=20,r=seeded(seed);
 const pane=()=>{const c=document.createElement("canvas");c.width=cols*w;c.height=rows*h;return [c,c.getContext("2d")!] as const;};
 const [cm,gm]=pane(),[ce,ge]=pane();
 gm.fillStyle=hex(frame);gm.fillRect(0,0,cm.width,cm.height);ge.fillStyle="black";ge.fillRect(0,0,ce.width,ce.height);
 for(let y=0;y<rows;y++){
  const busy=r()<.12?.7:r()<.5?share*.3:share;
  for(let x=0;x<cols;x++){
   const on=r()<busy,k=lit[Math.floor(r()*lit.length)]!.clone().multiplyScalar(.55+.45*r());
   gm.fillStyle=hex(on?k.clone().multiplyScalar(.45):glass);gm.fillRect(x*w+1,y*h+2,w-2,h-7);
   if(on){ge.fillStyle=hex(k);ge.fillRect(x*w+1,y*h+2,w-2,h-7);}
  }
 }
 const tex=(c:HTMLCanvasElement)=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;};
 return {map:tex(cm),glow:tex(ce)};
}

export type CityOptions={ground:number;pitch:number;street:number;blocks:number;centre:[number,number];clear:number;
 height:(far:number,r:()=>number)=>number;sky:number;fog:[number,number];seed:number;
 /** Size of street lamps and traffic streaks (1 = as seen from far away; a close camera wants less). */
 fine?:number};
/** Sky, stars, fog colour and a street-grid city. Everything is built from --mutiny-* tokens. */
export function nightCity(tone:Tone,o:CityOptions){
 const group=new T.Group();
 const surface=tone("surface"),ink=tone("viewer-background"),warm=tone("warning"),cool=tone("viewer-hover"),cream=tone("text"),muted=tone("muted"),red=tone("danger");
 const dark=surface.getHSL({h:0,s:0,l:0}).l<.5,white=new T.Color(1,1,1);
 const glassTone=ink.clone().lerp(cool,.07),frameTone=ink.clone().lerp(muted,.12),lit=[warm,warm,cream,cool.clone().lerp(cream,.55)];
 const city=glazing(lit,glassTone,frameTone,.17,o.seed);
 const glass=(t:ReturnType<typeof glazing>,glow:number)=>new T.MeshStandardMaterial({map:t.map,emissive:white,emissiveMap:t.glow,emissiveIntensity:dark?glow:0,metalness:.4,roughness:.38});
 const horizon=surface.clone().lerp(warm,dark?.12:.05).lerp(cool,dark?.05:.08),zenith=ink.clone().lerp(cool,dark?.07:.3).multiplyScalar(dark?.75:1);
 const dome=new T.SphereGeometry(o.sky,36,18),tint:number[]=[],pos=dome.attributes.position!;
 for(let i=0;i<pos.count;i++){const y=pos.getY(i)/o.sky,k=y<0?horizon.clone().lerp(ink,Math.min(1,-y*5)):horizon.clone().lerp(zenith,Math.min(1,y**.5));tint.push(k.r,k.g,k.b);}
 dome.setAttribute("color",new T.Float32BufferAttribute(tint,3));
 const sky=new T.Mesh(dome,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide,fog:false,depthWrite:false}));sky.renderOrder=-1;group.add(sky);
 if(dark){
  const r=seeded(7),pts:number[]=[],R=o.sky*.94;
  for(let i=0;i<650;i++){const u=r()*Math.PI*2,v=.05+r()*.95,q=Math.sqrt(1-v*v);pts.push(R*q*Math.cos(u),R*v,R*q*Math.sin(u));}
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  group.add(new T.Points(g,new T.PointsMaterial({color:cream,size:1.5,sizeAttenuation:false,fog:false,transparent:true,opacity:.5})));
 }
 // Ground with the street grid painted on.
 const G=o.ground,P=o.pitch,N=o.blocks,[cx,cz]=o.centre,E=(2*N+1)*P,half=E/2,S=o.street;
 const map=document.createElement("canvas");map.width=map.height=1024;const g=map.getContext("2d")!,px=1024/E;
 g.fillStyle=hex(ink.clone().lerp(muted,dark?.05:.25));g.fillRect(0,0,1024,1024);
 for(let i=-N;i<=N;i++)for(let j=-N;j<=N;j++){
  const x=(i*P+half-(P-S)/2)*px,y=(j*P+half-(P-S)/2)*px,w=(P-S)*px;
  g.fillStyle=hex(ink.clone().lerp(muted,dark?.11:.35));g.fillRect(x-2*px,y-2*px,w+4*px,w+4*px);
  g.fillStyle=hex(ink.clone().lerp(muted,dark?.02:.2));g.fillRect(x,y,w,w);
 }
 g.fillStyle=hex(warm.clone().multiplyScalar(.35));
 for(let k=-N-1;k<=N;k++){const c=(k*P+P/2+half)*px;for(let t=0;t<1024;t+=6){g.fillRect(c-.5,t,1,3);g.fillRect(t,c-.5,3,1);}}
 const ground=new T.CanvasTexture(map);ground.colorSpace=T.SRGBColorSpace;ground.anisotropy=8;
 const plane=new T.Mesh(new T.PlaneGeometry(E,E),new T.MeshStandardMaterial({map:ground,roughness:.95,metalness:0}));
 plane.rotation.x=-Math.PI/2;plane.position.set(cx,G-.02,cz);group.add(plane);
 // Buildings: wall UVs at true size so every window is 1.5 m x 4 m; roofs separate.
 const wall:number[]=[],wallUv:number[]=[],wallN:number[]=[],roof:number[]=[],roofN:number[]=[],beacons:T.Vector3[]=[];
 const face=(p0:T.Vector3,p1:T.Vector3,p3:T.Vector3,n:number[],uv:number[]|null)=>{
  const p2=p1.clone().add(p3).sub(p0),v=uv?wall:roof,nn=uv?wallN:roofN;
  for(const p of [p0,p1,p2,p0,p2,p3]){v.push(p.x,p.y,p.z);nn.push(...n);}
  if(uv){const [u0,v0,u1,v1]=uv as [number,number,number,number];wallUv.push(u0,v0,u1,v0,u1,v1,u0,v0,u1,v1,u0,v1);}
 };
 const r=seeded(o.seed+1);
 const block=(x:number,z:number,w:number,d:number,y0:number,h:number)=>{
  const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,y1=y0+h,V=(a:number,b:number,c:number)=>new T.Vector3(a,b,c);
  const ou=Math.floor(r()*24)/24,ov=Math.floor(r()*40)/40,uv=(l:number)=>[ou,ov,ou+l/36,ov+h/160];
  face(V(x1,y0,z1),V(x1,y0,z0),V(x1,y1,z1),[1,0,0],uv(d));face(V(x0,y0,z0),V(x0,y0,z1),V(x0,y1,z0),[-1,0,0],uv(d));
  face(V(x0,y0,z1),V(x1,y0,z1),V(x0,y1,z1),[0,0,1],uv(w));face(V(x1,y0,z0),V(x0,y0,z0),V(x1,y1,z0),[0,0,-1],uv(w));
  face(V(x0,y1,z1),V(x1,y1,z1),V(x0,y1,z0),[0,1,0],null);
 };
 const lot=(P-S)/4;
 for(let i=-N;i<=N;i++)for(let j=-N;j<=N;j++)for(const a of [-1,1])for(const b of [-1,1]){
  const x=cx+i*P+a*lot,z=cz+j*P+b*lot,far=Math.max(Math.abs(x-cx),Math.abs(z-cz));
  if(far<o.clear||r()<.16)continue;
  const w=lot*(1.1+r()*.75),d=lot*(1.1+r()*.75),h=o.height(far,r);
  block(x,z,w,d,G,h);
  if(h>P*.7&&r()<.55){const k=.55+r()*.25,h2=6+r()*20;block(x,z,w*k,d*k,G+h,h2);beacons.push(new T.Vector3(x,G+h+h2+.5,z));}
  else{if(h>P*.9)beacons.push(new T.Vector3(x,G+h+.5,z));if(r()<.6)block(x+(r()-.5)*w*.4,z+(r()-.5)*d*.4,2+r()*3,2+r()*3,G+h,1.5+r()*2);}
 }
 const geo=(p:number[],n:number[],uv?:number[])=>{const b=new T.BufferGeometry();b.setAttribute("position",new T.Float32BufferAttribute(p,3));b.setAttribute("normal",new T.Float32BufferAttribute(n,3));if(uv)b.setAttribute("uv",new T.Float32BufferAttribute(uv,2));return b;};
 group.add(new T.Mesh(geo(wall,wallN,wallUv),glass(city,.85)));
 group.add(new T.Mesh(geo(roof,roofN),new T.MeshStandardMaterial({color:ink.clone().lerp(muted,dark?.06:.3),roughness:.95,metalness:.05})));
 // Street lamps, traffic streaks and aviation lights: instanced and unlit, fogged with distance.
 const step=Math.max(10,P/3),spots:T.Vector3[]=[],m=new T.Matrix4(),f=o.fine??1;
 for(let k=-N-1;k<=N;k++)for(const side of [-S/2-.5,S/2+.5])for(let t=-half;t<half;t+=step){
  const c=k*P+P/2+side;spots.push(new T.Vector3(cx+c,G+6,cz+t),new T.Vector3(cx+t+step/2,G+6,cz+c));
 }
 const lamps=new T.InstancedMesh(new T.BoxGeometry(.7*f,.3*f,.7*f),new T.MeshBasicMaterial({color:warm.clone().lerp(cream,.35)}),spots.length);
 spots.forEach((p,i)=>{m.makeTranslation(p.x,p.y,p.z);lamps.setMatrixAt(i,m);});group.add(lamps);
 const streak=(mat:T.Material,count:number,lane:number,seed:number)=>{
  const q=seeded(seed),im=new T.InstancedMesh(new T.BoxGeometry(1,.3*f,.45*f),mat,count),ob=new T.Object3D();
  for(let i=0;i<count;i++){
   const k=Math.floor(q()*(2*N+2))-N-1,c=k*P+P/2+lane,t=(q()-.5)*E*.96,l=(4+q()*12)*f,alongX=q()<.5;
   ob.position.set(alongX?cx+t:cx+c,G+.6,alongX?cz+c:cz+t);ob.scale.set(alongX?l:1,1,alongX?1:l);ob.updateMatrix();im.setMatrixAt(i,ob.matrix);
  }
  group.add(im);
 };
 streak(new T.MeshBasicMaterial({color:cream}),Math.round(4*(2*N+2)**2/1.2),-S/5,31);streak(new T.MeshBasicMaterial({color:red}),Math.round(4*(2*N+2)**2/1.2),S/5,32);
 const air=new T.InstancedMesh(new T.IcosahedronGeometry(.8,0),new T.MeshBasicMaterial({color:red}),Math.max(1,beacons.length));
 beacons.forEach((p,i)=>{m.makeTranslation(p.x,p.y,p.z);air.setMatrixAt(i,m);});air.count=beacons.length;group.add(air);
 return {group,fog:new T.Fog(horizon,o.fog[0],o.fog[1]),dark,glass,lit,glassTone,frameTone};
}
