// SPDX-License-Identifier: Apache-2.0
// All geometry is built locally. Positive X runs from receipt pit to vessel;
// Y=0 is the head shaft and Z faces the cutaway camera. No survey coordinates.
import * as T from "three";
import {SETUP as A} from "./questions.mjs";
const TAU=Math.PI*2, Y=new T.Vector3(0,1,0), V=(...v)=>new T.Vector3(...v);
const X=new T.Vector3(1,0,0), Z=new T.Vector3(0,0,1);
const steel=0x416174, pale=0x93abba, teal=0x176277, dark=0x122738, black=0x08141e;
const amber=0xf2a537, gold=0xffcb60, oxide=0xb84d25, warm=0xffe6aa;
const headY=A.head+A.rise, sill=headY-A.drop, loaderX=41.35, galleryY=-1.64;
const {cos,sin,atan2,PI}=Math;
const mod=(n,m)=>(n%m+m)%m, clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
function rand(seed=178) { let a=seed; return () => ((a=Math.imul(a,1664525)+1013904223>>>0)/4294967296); }
function group(parent,x=0,y=0,z=0){const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;}
const boxGeo = new T.BoxGeometry();
const cylinderGeo = new T.CylinderGeometry(1,1,1,32);
const smallGeo = new T.CylinderGeometry(1,1,1,8);
const solid=new T.MeshLambertMaterial({side:T.DoubleSide}), luminous=new T.MeshBasicMaterial({side:T.DoubleSide});
const helper=new T.Object3D(), color=new T.Color();
// One matrix stream per primitive per assembly. All rivets, plates, towers,
// gratings and railings are instanced, including the moving buckets.
class Batch {
  constructor(parent) {this.parent=parent; this.parts=new Map();}
  add(geo,c,x,y,z,w,h,d,q,lit=false){
    const k=geo.uuid+(lit?"L":"S");
    if(!this.parts.has(k))this.parts.set(k,{geo,lit,poses:[]});
    helper.position.set(x,y,z);helper.scale.set(w,h,d);helper.quaternion.copy(q);helper.updateMatrix();
    this.parts.get(k).poses.push([helper.matrix.clone(),c]);
  }
  box(c,x,y,z,w,h,d,rz=0,ry=0,rx=0,lit=false){
    this.add(boxGeo,c,x,y,z,w,h,d,new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,"YXZ")),lit);
  }
  bar(c,a,b,w,d=w,lit=false) {
    const p=V(...a),q=V(...b),dir=q.clone().sub(p),m=q.add(p).multiplyScalar(0.5);
    this.add(boxGeo,c,m.x,m.y,m.z,w,dir.length(),d,new T.Quaternion().setFromUnitVectors(Y,dir.normalize()),lit);
  }
  tube(c,x,y,z,r,l,axis="z",lit=false,fine=true) {
    this.add(fine?cylinderGeo:smallGeo,c,x,y,z,r,l,r,new T.Quaternion().setFromUnitVectors(Y,{x:X,y:Y,z:Z}[axis]),lit);
  }
  finish() {
    for (const {geo,lit,poses} of this.parts.values()) {
      const m=new T.InstancedMesh(geo,lit?luminous:solid,poses.length);
      poses.forEach(([matrix,c],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color.set(c));});
      this.parent.add(m);
    }
    this.parts.clear();
  }
}
function repeated(parent,geometry,mat,n,paint) {
  const m=new T.InstancedMesh(geometry,mat,n);m.frustumCulled=false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<n;i++)m.setColorAt(i,color.set(paint(i)));
  parent.add(m);
  return (callback)=>{
    for(let i=0;i<n;i++){
      const [x,y,z,w,h,d,rz=0,ry=0,rx=0]=callback(i);
      helper.position.set(x,y,z);helper.scale.set(w,h,d);helper.rotation.set(rx,ry,rz,"YXZ");
      helper.updateMatrix();m.setMatrixAt(i,helper.matrix);
    }
    m.instanceMatrix.needsUpdate=true;
  };
}
function plate(parent,text,bg,fg,x,y,z,w,h,tilt=0) {
  const c=document.createElement("canvas"); c.width=768; c.height=Math.round(768*h/w);
  const p=c.getContext("2d");p.fillStyle=bg;p.fillRect(0,0,c.width,c.height);p.fillStyle=fg;
  p.font="900 "+(c.height*.8)+"px sans-serif";p.textAlign="center";p.textBaseline="middle";
  p.fillText(text,c.width/2,c.height*.56,c.width*.91);
  const map=new T.CanvasTexture(c); map.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
  mesh.position.set(x,y,z);mesh.rotation.y=tilt;parent.add(mesh);return mesh;
}
function bulbTexture() {
  const c=document.createElement("canvas");c.width=128;c.height=128;const g=c.getContext("2d");
  const grad=g.createRadialGradient(64,64,0,64,64,64);
  [[0,1],[.055,.85],[.12,.51],[.25,.22],[.5,.06],[1,0]].forEach(([s,a])=>grad.addColorStop(s,"rgba(255,255,255,"+a+")"));
  g.fillStyle=grad;g.fillRect(0,0,128,128); return new T.CanvasTexture(c);
}
const bloom=bulbTexture();
function glow(parent,x,y,z,r,tint=0xffaa40,opacity=.94) {
  const light=new T.Sprite(new T.SpriteMaterial({map:bloom,color:tint,opacity,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
  light.position.set(x,y,z);light.scale.setScalar(r);parent.add(light);
}
function lamp(parent,b,x,y,z,s=1) {
  b.box(dark,x,y+.045*s,z,.27*s,.085*s,.15*s);
  b.box(warm,x,y,z,.22*s,.055*s,.13*s,0,0,0,true);
  glow(parent,x,y-.03*s,z+.08*s,1.3*s);
}
// Outside tangent parameterisation for the 1.0 / 0.8 m pulleys. Zero travel
// puts the bucket radial axis at the top. Returns outward normal angle.
export function beltPath(large,small,length) {
  const a=Math.asin((large-small)/length), straight=Math.sqrt(length*length-(large-small)**2);
  const first=large*(PI/2+a), far=small*(PI-2*a), total=2*(straight+first)+far;
  return {total, at(s) {
    let q=mod(s,total);
    if(q<first){const n=PI/2-q/large;return [large*cos(n),large*sin(n),n];}
    q-=first;
    if(q<straight)return [large*cos(a)-q*sin(a),-large*sin(a)-q*cos(a),-a];
    q-=straight;
    if(q<far){const n=-a-q/small;return [small*cos(n),-length+small*sin(n),n];}
    q-=far;
    if(q<straight)return [-small*cos(a)-q*sin(a),-length-small*sin(a)+q*cos(a),PI+a];
    q-=straight;
    const n=PI+a-q/large;return [large*cos(n),large*sin(n),n];
  }};
}
function pulley(parent,rad,cy) {
  const wheel=group(parent,0,cy), b=new Batch(wheel);
  b.tube(black,0,0,0,rad,.32);b.tube(steel,0,0,.169,rad*.965,.022);
  b.tube(dark,0,0,.184,rad*.89,.02);b.tube(0x234452,0,0,.195,rad*.80,.01);
  for(let i=0;i<12;i++) {
    const n=TAU*i/12, x=cos(n),y=sin(n);
    b.box(i===2?amber:0x648697,x*rad*.52,y*rad*.52,.209,rad*.65,.029,.028,n);
    b.tube(pale,x*rad*.915,y*rad*.915,.202,.012,.017,"z",false,false);
    b.box(i%3===0?gold:0x86a7ae,x*rad*.975,y*rad*.975,.186,.016,.047,.013,n);
  }
  for (const [r,z,c] of [[.21,.222,steel],[.17,.241,dark],[.113,.255,amber],[.078,.27,black],[.052,.28,pale]]) {
    b.tube(c,0,0,z,r,.024);
  }
  for(let i=0;i<8;i++)b.tube(pale,.141*cos(i*PI/4),.141*sin(i*PI/4),.258,.014,.017,"z",false,false);
  b.box(0xf6cd76,.015,0,.297,.045,.012,.008);
  b.finish();return wheel;
}
function leg(scene,b) {
  const path=beltPath(A.head,A.boot,A.leg),pitch=path.total/A.pitchCount;
  const head=pulley(scene,A.head,0), boot=pulley(scene,A.boot,-A.leg);
  for(const side of [-1,1]){
    b.bar(black,[side*.5,0,0],[side*.4,-30,0],.024,.325);
    b.bar(steel,[side*.515,0,0],[side*.415,-30,0],.008,.31);
    b.box(steel,side*.858,-15,-.285,.11,30,.11);
    b.box(teal,side*.845,-15,-.13,.034,30,.27);
    b.box(0x274552,side*.834,-15,-.278,.36,30,.085);
    for(let i=0;i<30;i++) {
      b.box(0x557789,side*.828,-i-.44,-.096,.165,.044,.35);
      b.tube(pale,side*.86,-i-.44,.093,.018,.015,"z",false,false);
    }
  }
  b.box(0x153143,0,-15,-.22,1.7,30,.055);
  b.box(steel,0,-15,-.164,.086,30,.038);
  for(let i=0;i<30;i++){
    b.bar(0x314f62,[-.8,-i,-.179],[.8,-i-1,-.179],.074,.035);
    if(i%5===0)lamp(scene,b,-.91,-i-.32,.29,.65);
  }
  for(const [cy,r] of [[0,A.headCase],[-30,A.bootCase]]) {
    const start=cy===0?0:PI;
    b.tube(0x243e50,0,cy,-.25,r+.06,.08);
    for(let i=0;i<36;i++) {
      const n=start+PI*(i+.5)/36,x=cos(n),y=sin(n);
      b.box(i%4===0?0x929b92:0x3c6677,x*(r+.028),cy+y*(r+.028),-.105,.058,.081,.19,n);
      b.box(i%3===0?amber:oxide,x*(r+.060),cy+y*(r+.060),-.01,.015,.075,.015,n);
      if(i%4===0)b.tube(pale,x*(r+.033),cy+y*(r+.033),.002,.011,.023,"z",false,false);
    }
  }
  // A row of narrow, folded buckets. The rear and near cheeks stop at
  // ±150 mm. Front cover removed to show the loaded strand rising.
  const pieces=[
    [0.105,-.16,0,.2,.024,.294,0x748b94],
    [.099,-.031,.141,.18,.286,.016,0x668493],
    [.099,-.031,-.141,.18,.286,.016,0x526975],
    [.201,-.003,0,.024,.334,.294,0xb2763a],
    [.205,.163,0,.020,.024,.30,0xffc053],
    [.098,.14,0,.139,.009,.24,0xffc653],
    [.15,-.084,.15,.031,.056,.003,0x253f50],
  ].map(([a,t,z,w,h,l,c],part)=>({a,t,z,w,h,l,part,put:repeated(scene,boxGeo,solid,A.pitchCount,
    i=> i%7===0&&part===1?oxide:c)}));
  const positions=Array.from({length:A.pitchCount},()=>[]);
  return (time,v)=>{
    const travel=v*time;
    head.rotation.z=-travel/A.head;boot.rotation.z=-travel/A.boot;
    for(let i=0;i<A.pitchCount;i++)positions[i]=path.at(travel+i*pitch);
    for(const piece of pieces) {
      const {a,t,z,w,h,l,part,put}=piece;
      put(i=>{
        const [x,y,n]=positions[i],cs=cos(n),sn=sin(n);
        const grain=part===5 && (x>0||y< -29.9);
        return [x+cs*a+sn*t,y+sn*a-cs*t,z,grain?0:w,h,l,n];
      });
    }
    return pitch;
  };
}
function discharge(scene,b) {
  const lip=group(scene),hood=group(scene);
  for(const [g,dir] of [[lip,-1],[hood,1]]) {
    const q=new Batch(g);
    q.box(amber,.021*dir,sill-.022,0,.042,.044,.42);
    q.box(pale,.021*dir,sill-.003,0,.042,.006,.42);
    for(let k=0;k<5;k++)q.box(black,.021*dir,sill-.023,-.16+k*.08,.043,.021,.037);
    q.finish();
  }
  const chute=group(scene), walls=repeated(chute,boxGeo,solid,2,i=>i?0x577684:0x345369);
  b.box(0x6a8999,1.32,-.949,0,.56,.63,.41);
  b.box(0x214152,1.32,-.945,.206,.48,.53,.016);
  b.box(amber,1.32,-.712,.221,.55,.06,.026);
  b.box(steel,1.32,-.898,.259,.28,.11,.081);
  b.box(amber,1.32,-1.246,0,.56,.036,.46);
  b.box(steel,1.461,-.35,-.303,.045,1.7,.046);
  b.box(steel,1.18,.488,-.3,.6,.04,.04);
  lamp(scene,b,1.19,.415,-.3,1.05);
  const glowPoint=new T.PointLight(0xffa746,2.4,2.2,1.6);
  glowPoint.position.set(1.14,.358,-.065);scene.add(glowPoint);
  const rng=rand(), particle=Array.from({length:600},()=>[rng(),rng(),rng(),rng(),rng()]);
  const grains=repeated(scene,boxGeo,luminous,particle.length,i=>[0xffbc44,0xffe8a1,0xf28b25,0xffdc61,0xfff4c0][i%5]);
  const trace=repeated(scene,smallGeo,luminous,56,()=>0xffec99);
  const spark=group(scene);glow(spark,0,0,0,.28,0xff6b24);
  const marker=new T.Mesh(new T.TorusGeometry(.048,.004,5,36),new T.MeshBasicMaterial({color:0xff6221}));
  spark.add(marker);
  return (time,f,pitch)=>{
    const L=f.lip/1000,H=f.hood/1000,v=f.speed;
    lip.position.x=L;hood.position.x=H;
    walls(i=>{
      const a=i?H+.015:L-.015, end=i?1.546:1.084,dy=-.666-sill,dx=end-a;
      return [(a+end)/2,sill+dy/2,0,.03,Math.hypot(dx,dy),.365,atan2(-dx,dy)];
    });
    // Solid line = declared point trajectory. Dust, lateral scatter and
    // pulses are illustration only; no visual measurement enters the proof.
    const duration=Math.sqrt(2*A.drop/A.g), flight=v*duration+A.tangentialHalf;
    const blocked=flight>H+1e-8||flight<L-1e-8;
    const th=flight>H+1e-8?(H-A.tangentialHalf)/v:duration;
    spark.visible=blocked;
    spark.position.set(A.tangentialHalf+v*th,headY-.5*A.g*th*th,.143);
    trace(i=>{
      const t=(i+.5)*duration/56, length=duration/56*Math.hypot(v,A.g*t);
      return [A.tangentialHalf+v*t,headY-.5*A.g*t*t,.143,.0036,length*1.07,.0036,atan2(v,A.g*t)];
    });
    grains(i=>{
      const [r,j,z,q,a]=particle[i],u=i<230 ? mod(time+r*duration,duration) : mod((time*v/pitch+r*.47+i%4)/4,1)*4*pitch/v;
      const x=A.tangentialHalf+v*u, y=headY-.5*A.g*u*u;
      const h=.004+.01*a;
      if(u>duration*.997 || u<.003)return [0,0,0,0,0,0];
      return [x+(j-.5)*.046,y+(q-.5)*.045,(z-.5)*.24,h*.56,h*1.6,h*.58,atan2(v,A.g*u)+a*.53];
    });
  };
}

function pit(scene,b) {
  // Under the weighbridge: slat-chain top run → screw trough → boot.
  const y=-28.85,x=-6.25;
  for(const side of [-1,1]){
    b.box(steel,-8.35,y-.01,side*.49,4.95,side>0?.14:.53,.076);
    b.box(amber,-8.35,y+(side>0?.07:.27),side*.49,4.92,.06,.09);
    if(side<0)b.box(0x628296,-8.35,y+.73,side*.69,4.85,1.05,.07,0,0,side*.39);
    b.box(oxide,-8.35,y+1.28,side*.90,5.15,.1,.16);
  }
  for(const px of [x,x-A.apron]){
    b.tube(0x637c80,px,y,0,A.apronRadius,.97);
    b.tube(amber,px,y,.541,.17,.03); b.tube(dark,px,y,.56,.09,.04);
  }
  const chain=beltPath(A.apronRadius,A.apronRadius,A.apron);
  const slats=repeated(scene,boxGeo,solid,A.slats,i=>i%5===0?amber:pale);
  const rot=group(scene,-6.15,-29.49,0);
  const a=new Batch(rot);
  a.tube(0x859ca9,3,0,0,.061,6,"x");
  // A single continuous helical ribbon; the inner edge touches the shaft.
  const strip=[],idx=[];
  for(let i=0;i<=15*40;i++){
    const n=TAU*i/40;
    for(const r of [.061,.2])strip.push(i*.4/40,r*cos(n),r*sin(n));
    const j=i*2;if(i)idx.push(j-2,j-1,j,j,j-1,j+1);
  }
  const flight=new T.BufferGeometry();
  flight.setAttribute("position",new T.Float32BufferAttribute(strip,3));
  flight.setIndex(idx);flight.computeVertexNormals();
  rot.add(new T.Mesh(flight,new T.MeshLambertMaterial({color:0xe08645,side:T.DoubleSide})));
  a.finish();
  const channel=group(scene,-6.15,-29.49,0),q=new Batch(channel);
  for(let i=0;i<16;i++){
    const n=PI+PI*(i+.5)/16;
    q.box(steel,3,.224*sin(n),-.224*cos(n),6,.018,.049,0,0,n-PI/2);
  }
  q.finish();
  for(let i=0;i<7;i++){
    b.box(steel,-6.15+i,-29.92,0,.105,.47,.57);
    b.box(0x557887,-6.15+i,-29.71,0,.129,.1,.65);
  }
  b.box(0x2c4e5b,-8.1,-30.215,0,15,.3,3);
  for(const side of [-1,1]){
    for(const px of [-14.5,-11.38,-5.79,-4.16]){
      b.box(steel,px,-28.83,side*1.21,.173,2.62,.22);
      b.box(oxide,px,-29.92,side*1.21,.41,.26,.34);
      b.bar(0x648697,[px,-28.61,side*1.21],[px-.6,-27.61,side*1.21],.096);
    }
    b.box(0x536774,-13.73,-27.50,side*1.39,2.24,.21,.98);
    for(let j=0;j<23;j++)b.box(j%2?amber:black,-14.57+j*.46,-27.51,side*1.897,.46,.12,.022);
  }
  lamp(scene,b,-7.22,-27.66,1.05,1.9);lamp(scene,b,-4.62,-27.66,1.05,1.9);
  const sodium=new T.PointLight(0xffaa55,14,6,1.4);sodium.position.set(-6.41,-27.99,1.46);scene.add(sodium);
  b.box(steel,-8.35,-27.50,-1.39,8.55,.21,.98);
  b.box(0x526877,-8.35,-27.50,1.39,8.55,.21,.98);
  // Empty hopper door and unloading lorry. No real-world livery.
  const truck=group(scene,-8.35,-27.4,0),t=new Batch(truck);
  t.box(oxide,-.3,1.93,0,5.4,1.58,2.26);
  t.box(dark,-.3,2.721,0,5.1,.01,2.05);
  t.box(black,-.3,.972,0,5.8,.24,2.38);
  t.box(0x267d89,-4.4,1.22,0,2.42,1.35,2.37);
  t.box(0x507783,-4.45,2.04,0,2.12,.54,2.38);
  t.box(teal,-4.4,2.36,0,2.32,.12,2.4);
  for(const dir of [1,-1]){
    for(let j=0;j<10;j++)t.box(0xc07144,-2.95+.58*j,1.92,dir*1.14,.058,1.6,.08);
    for(const tx of [-4.67,-2.5,1.34,2.35]){
      t.tube(black,tx,.48,dir*1.14,.477,.36);
      t.tube(pale,tx,.48,dir*1.33,.259,.05);
      t.tube(dark,tx,.48,dir*1.37,.122,.05);
    }
    t.box(warm,-5.63,1.04,dir*.83,.025,.12,.4,0,0,0,true);
    t.box(0x1c3746,-4.65,2.03,dir*1.201,1.32,.481,.038);
    t.box(0x91bcc5,-4.42,1.313,dir*1.201,.28,.056,.038);
    t.box(0xe2a246,-4.42,1.739,dir*1.201,2.14,.048,.024);
    t.box(amber,-4.64,2.47,dir*.984,.274,.105,.08,0,0,0,true);
    t.box(oxide,2.51,1.198,dir*1.163,.19,.182,.053,0,0,0,true);
    t.box(steel,-3.32,.65,dir*1.021,.82,.726,.41);
  }
  t.finish();plate(truck,"GRAIN   /   07","#a8442b","#ffdc9a",-.3,1.93,1.19,2.64,.49);
  const spill=repeated(scene,boxGeo,luminous,84,i=>i%2?0xf5bc64:0xc78534);
  const rng=rand(9),drops=Array.from({length:84},()=>[rng(),rng(),rng()]);
  return (time,f)=>{
    rot.rotation.x=-TAU*time*.9;
    channel.scale.y=channel.scale.z=(A.screwRadius+f.radial/1000+.009)/.224;
    slats(i=>{
      const [p,q,n]=chain.at(time*.67+i*chain.total/A.slats);
      return [x+q,y-p,0,.23,.037,.89,n];
    });
    spill(i=>{const [dx,dy,dz]=drops[i];return [-8.4+dx*1.7,-26.54-mod(time*.9+dy,1)*1.94,(dz-.5)*.68,.042,.063,.044]});
  };
}
function gallery(scene,b) {
  const x=1.35,y=galleryY;
  // True 35° trough on the loaded run, two 240 mm wings and 400 mm centre.
  b.box(black,x+20,y,0,40,.043,.4);
  for(const s of [-1,1]){
    b.box(0x455264,x+20,y+.0688,s*.2983,40,.041,.24,0,0,-s*35*PI/180);
    b.box(steel,x+20,y-.491,s*1.141,40,.226,.165);
    b.box(0x53646d,x+20,y+.097,s*1.19,40,.092,.095);
    b.box(amber,x+20,y+.962,s*1.237,40,.055,.066);
    b.box(dark,x+20,y+.501,s*1.237,40,.041,.057);
    b.box(0x264157,x+20,y-1.697,s*.98,40,.182,.16);
    for(let n=0;n<=20;n++) {
      const xx=x+n*2;
      b.box(steel,xx,y+.477,s*1.237,.071,1.113,.069);
      if(n<20)b.bar(0x567485,[xx,y-.492,s*1.128],[xx+2,y-1.697,s*.98],.119);
      if(n%4===0)lamp(scene,b,xx,y+1.12,s*1.23,1.55);
      b.tube(steel,xx,y-.112,0,.078,.72,"z",false,false);
      if(n%2===0)b.box(steel,xx,y-1.087,s*1.037,.134,1.296,.114);
    }
  }
  b.box(black,x+20,y-.56,0,40,.041,.88);
  for(const cx of [x,x+40]) b.tube(teal,cx,y-.28,0,.28,.91);
  for(const pos of [x,x+16,x+32,x+39]) {
    for(const s of [-1,1]){
      b.box(0x396074,pos,-16.55,1.185*s,.447,26.68,.403);
      b.box(oxide,pos,-28.63,1.185*s,.67,2.45,.72);
      for(let j=0;j<6;j++)b.bar(steel,[pos,-3.3-4.4*j,s*1.19],[pos,-7.7-4.4*j,-s*1.19],.107);
    }
  }
  const scallops=repeated(scene,boxGeo,solid,130,i=>i%8===0?0xc38c37:0xe6b450);
  return time=>scallops(i=>[x+mod(i*.304+time*1.745,39.51)+.25,y+.058,0,.325,.1,.541]);
}
function stage(parent,x,y,z) {
  const root=group(parent,x,y,z), moving=group(root), sides=group(root), bottom=group(root);
  const fixed=new Batch(root), ext=new Batch(moving);
  for(const s of [1,-1]) {
    fixed.box(teal,2,-.34,s*.34,4,.5,.109);
    fixed.box(0x9ec4c6,2,-.14,s*.34,4,.074,.119);
    ext.box(oxide,2,-.295,s*.273,4,.34,.08);
    ext.box(amber,2,-.16,s*.273,4,.076,.08);
    for(let k=0;k<6;k++)fixed.box(0xa4bdbe,.37+k*.61,-.354,s*.407,.035,.32,.012);
  }
  fixed.box(dark,2,0,0,4,.038,.4);
  ext.box(black,2,-.003,0,4,.033,.4);
  fixed.tube(amber,.08,-.08,0,.08,.46);
  ext.tube(amber,3.95,-.05,0,.05,.432);
  fixed.finish();ext.finish();
  // Two edges of the same moving bottom carriage, not a stretched roller.
  const returnA=group(bottom),returnB=group(bottom);
  const ra=new Batch(returnA), rb=new Batch(returnB);
  ra.tube(amber,.06,.06,0,.06,.46);rb.tube(amber,-.04,.04,0,.04,.456);
  ra.finish();rb.finish();
  const spans=repeated(sides,boxGeo,solid,3,i=>i===2?0x3b5260:dark);
  return q=>{
    moving.position.x=q; bottom.position.y=q-3.6;
    returnB.position.x=4+q;
    spans(i=>i===2?[(4+q)/2,q-3.6,0,4+q-.1,.024,.4]:
      [i===0?0:4+q,(q-3.6)/2,0,.025,3.6-q-.14,.4]);
  };
}
function vessel(scene,b) {
  const x=loaderX+11, y=-17.95;
  b.box(0x173648,x,-25.5,0,19,12.5,54);
  b.box(0x823d26,x,-30.53,0,19.18,2.44,54.24);
  b.box(0x405764,x,y-1.85,0,18.92,1.9,53.85);
  for(const s of [-1,1]) {
    b.box(0x37667b,x+s*7.29,y-.27,0,4.32,.53,54);
    b.box(0x2b525d,x,y-.27,s*16.72,10.28,.53,23.12);
    b.box(amber,x+s*5.124,y+.39,0,.24,.782,10.48);
    b.box(oxide,x,y+.39,s*5.124,10,.782,.24);
    b.box(gold,x+s*5.124,y+.804,0,.26,.054,10.53);
    b.box(gold,x,y+.804,s*5.124,10,.054,.26);
    b.box(amber,x+s*9.217,y+.95,0,.084,.084,54);
    for(let i=0;i<20;i++)b.box(0x8ca6a9,x+s*9.217,y+.48,2.72*i-26,.061,1.024,.061);
    for(let i=0;i<8;i++){
      b.box(0x9b532b,x+s*5.169,y+.38,i*1.25-4.4,.363,.735,.201);
      b.box(steel,x+s*6.501,y+.395,i*1.25-4.4,.85,.77,.652);
    }
    for(let i=0;i<8;i++)lamp(scene,b,x+s*8.91,y+1.1,6.1*i-21,4);
    b.box(0x284e64,x,y+.32,s*13.63,11,.73,12.31);
    for(let i=0;i<8;i++)b.box(0x688994,x,y+.74,s*(8.774+i*1.389),10.94,.093,.102);
  }
  // Grain bed lies below the open coaming; deck is cut out inside the hatch.
  b.box(0xb58849,x,y-.805,0,9.99,.47,9.99);
  const rng=rand(211);
  for(let i=0;i<840;i++){
    const px=x+9.78*(rng()-.5),pz=9.78*(rng()-.5);
    b.box(i%3?0xad7a3e:0xe4b059,px,y-.581,pz,.082+rng()*.12,.043+rng()*.054,.09,0,rng()*PI);
  }
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      b.box(steel,x-4.5+i,y+.393,side*5.264,.13,.78,.155);
      b.box(0xf3c670,x-4.5+i,y+.645,side*5.349,.128,.099,.021);
    }
  }
  for(const s of [-1,1]) b.box(steel,x+s*5.081,y-.522,0,.159,1.1,10);
  b.box(0xd2c9b1,x,y+2.41,-22.5,12.2,5.1,4);
  b.box(0x79919c,x,y+5.75,-22.5,15.55,1.87,4.89);
  for(let j=0;j<13;j++)b.box(j%4?warm:teal,x+j*1.124-6.78,y+5.912,-20.041,.939,.543,.027,0,0,0,j%4!==0);
  b.tube(steel,x,y+9.2,-22,.207,5.3,"y");
  glow(scene,x,y+12,-22,1.51,0xff3300);
  plate(scene,"03","#143e54","#e8ce8e",x,y+.342,5.254,1.06,.58);
  b.tube(oxide,loaderX,-15.1,0,.82,25.2,"y");
  b.tube(steel,loaderX,-2.658,0,1.1,1.21,"y");
  const swivel=group(scene,loaderX,galleryY-.806,0);
  const arm=stage(swivel,0,0,-.32),outboard=group(swivel,4,-.84,.32);
  const arm2=stage(outboard,0,0,0);
  const nose=group(outboard,4,0,0), sp=new Batch(nose);
  sp.tube(oxide,0,-.56,-.32,.51,1.11,"y");
  sp.tube(0xb3a180,0,-7.638,-.32,.346,13.86,"y");
  for(let i=0;i<29;i++)sp.tube(i%6===0?amber:steel,0,-1.192-i*.475,-.32,.386,.072,"y");
  sp.tube(amber,0,-14.612,-.32,.4,.245,"y");
  sp.tube(steel,0,-14.845,-.32,.371,.252,"y");
  for(const s of [1,-1])lamp(nose,sp,.136,-.639,s*.533-.32,1.31);
  sp.finish();
  const hatchLight=new T.PointLight(0xffb747,38,7,1.3);
  hatchLight.position.set(0,-13.28,.49);nose.add(hatchLight);
  const shower=repeated(nose,boxGeo,luminous,80,i=>i%2?0xffbc51:0xf6a946);
  const drops=Array.from({length:80},()=>[rng(),rng(),rng()]);
  const transfer=group(swivel,4,-.394,0),t=new Batch(transfer);
  t.box(0xa8672c,0,0,0,.402,.978,.438,0,0,-.663);t.finish();
  return (q,slew,time)=>{
    shower(i=>{const [a,b,c]=drops[i];const t=mod(b+time*1.865,1);
      return [(a-.5)*.51,-14.94-t*.29,-.32+(c-.5)*.51,.031,.066,.031]});
    swivel.rotation.y=-slew*PI/180;
    arm(q);arm2(q);outboard.position.x=4+q;transfer.position.x=4+q;nose.position.x=4+q;
  };
}
function harbour(scene,b) {
  const rng=rand(513);
  // Rail yard, grain cells, cranes and distant work lights.
  b.box(0x1f3c4d,11,-31,0,61,1.7,28);
  b.box(0x122f40,-10,-32,-21,166,4,25);
  b.box(0x0e3448,10,-32.43,0,565,.15,394);
  for(let i=0;i<610;i++){
    const x=42+rng()*70,z=rng()*120-60;
    b.box(i%13===0?0x987540:0x225369,x,-32.32,z,rng()*2.8+.08,.013,.03+rng()*.12);
  }
  for(let n=0;n<10;n++) {
    const x=n*5.585-19,y=25.5+(n%4)*1.22,z=-14.1-(n%2)*2.46;
    b.tube(n%2?0x456478:0x425f6c,x,-30+y/2,z,2.688,y,"y");
    b.tube(0x172f3c,x,-30+y+.065,z,2.75,.497,"y");
    b.tube(0x6e8285,x,-30+y+.594,z,1.95,.86,"y");
    b.tube(0xdd9045,x,-30+y+.916,z,.74,.839,"y");
    for(let j=0;j<13;j++){
      b.tube(0x233846,x,-30+y-2*j,z,2.72,.104,"y");
      b.box(0x53737f,x-1.22,-30+y-2*j,z+2.482,.688,.057,.1);
    }
    b.box(pale,x-1.53,-30+y/2,z+2.341,.06,y,.11);
    b.box(pale,x-1.05,-30+y/2,z+2.552,.06,y,.11);
    if(n%2===1)lamp(scene,b,x,-29+y,z+.25,3);
    b.box(teal,x,-29+y+.543,z,.071,3.68,.071);
    glow(scene,x,-29+y+2.421,z,1.54,0xff471d,.72);
  }
  for(let n=0;n<4;n++){
    const x=[-24,9,42,69][n], z=-48+n%2*15;
    const h=10-n%2*4;
    b.box(0x436279,x,h-20,z,.851,37,.921);
    b.box(0x203d51,x,h,z,31,1.621,.721,.118);
    b.box(0x254454,x,h-1.76,z,1.6,4.133,1.521);
    b.box(0xeaa858,x,h-2.523,z+.802,1.333,.546,.133,0,0,0,true);
    for(let j=0;j<12;j++)b.bar(0x759294,[x-14+j*2.44,h+(j-6)*.29-.788,z+.54],[x-11.6+j*2.44,h+(j-6)*.29+1.079,z+.54],.174);
    b.bar(0x557984,[x-15,h-1.843,z],[x,h+5.532,z],.091);
    b.bar(0x557984,[x+15,h+1.843,z],[x,h+5.532,z],.091);
    b.box(steel,x,h+2.5,z,.288,5.96,.388);
    b.tube(0xff6a29,x+15,h+2.116,z,.24,.34,"y",true);
    glow(scene,x+15,h+2.4,z,4.1,0xff4a1c);
  }
  for(let n=0;n<68;n++){
    const x=rng()*211-83,y=rng()*25+4,z=-75-rng()*32;
    b.box(0x173549,x,-30+y/2,z,3.31,y,4.13);
    for(let j=0;j<4;j++)b.box(n%4?0xffaf52:0x629daa,x+j*.74-1.06,-31+y,z+2.102,.48,.34,.13,0,0,0,true);
  }
  for(let k=0;k<5;k++) {
    const px=1.28+k*9.72;
    lamp(scene,b,px,-3.457,1.262,3.1);
    const wash=new T.PointLight(k===0?0xff933d:0xffb556,69,14,1.4);
    wash.position.set(px-.65,-4.28,2.55);scene.add(wash);
  }
  // Caged ladder, exposed lattice and a cut-away service balcony.
  for(const s of [-1,1]){
    b.box(steel,-1.156+s*.16,-14.698,.142,.025,31.37,.037);
    b.box(teal,-1.592,-14.57,s*.478,.089,31.20,.089);
    for(let j=0;j<19;j++)b.bar(steel,[-1.59,.94-1.59*j,s*.478],[-.90,-.558-1.59*j,s*.39],.067);
  }
  for(let j=0;j<114;j++)b.box(0x929d8f,-1.156,.92-j*.27,.142,.33,.029,.031);
  b.box(0xe29c34,-1.319,.127,.16,.056,1.734,.044);
  b.box(teal,-1.34,-.562,.21,.382,1.392,.135);
  for(let i=0;i<7;i++)b.box(black,-1.34,-.565-i*.055,.289,.23,.024,.019);
  b.box(amber,-1.21,-.295,.28,.031,.371,.02);
  b.box(steel,-.946,.336,-.3,.071,1.314,.074);
  lamp(scene,b,-.911,.791,-.218,1.3);
  plate(scene,"GL 178","#122b39","#f7bd62",-1.337,-.014,.285,.34,.127);
  b.box(steel,-.211,-1.071,.233,2.853,.104,.227);
  b.box(oxide,-.211,-1.015,.343,2.84,.062,.051);
  for(let i=0;i<16;i++)b.box(0xffcf61,-1.393+i*.159,-1.052,.36,.06,.038,.011);
}
function lightScene(scene) {
  scene.fog=new T.FogExp2(0x173d54,.0166);
  scene.add(new T.HemisphereLight(0x9bc9f4,0xb3895d,1.19));
  const sky=new T.DirectionalLight(0xa8dafa,2.15);sky.position.set(-6,8,5);scene.add(sky);
  const rim=new T.DirectionalLight(0xffad56,2.21);rim.position.set(4,3,-4);scene.add(rim);
  const ca=new T.PointLight(0xffac61,2.3,2.79,1.6);ca.position.set(-.824,.669,.478);scene.add(ca);
  const wash=new T.PointLight(0xffad42,280,24,1.72);wash.position.set(48,-11,6);scene.add(wash);
  const c=document.createElement("canvas");c.width=2048;c.height=1024;const p=c.getContext("2d");
  const grad=p.createLinearGradient(0,0,0,c.height);
  for(const [o,col] of [[0,"#020612"],[.25,"#051326"],[.42,"#153851"],[.485,"#386279"],[.54,"#274b65"],[1,"#112a3e"]])grad.addColorStop(o,col);
  p.fillStyle=grad;p.fillRect(0,0,c.width,c.height);
  const rng=rand(14);
  for(let n=0;n<1100;n++){p.fillStyle="rgba(199,231,255,"+(rng()*.86)+")";p.fillRect(rng()*2048,rng()*492,.6+rng(),.6+rng());}
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const dome=new T.Mesh(new T.SphereGeometry(272,48,24),new T.MeshBasicMaterial({side:T.BackSide,fog:false,map}));
  scene.add(dome);
}
export function makeYard(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance",preserveDrawingBuffer:true});
  renderer.setClearColor(0x112834);
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(37,1,.025,355);
  lightScene(scene);
  const b=new Batch(scene);
  harbour(scene,b);
  const turn=leg(scene,b),throwGrain=discharge(scene,b),feed=pit(scene,b),carry=gallery(scene,b),load=vessel(scene,b);
  b.finish();
  let width=0,height=0;
  function resize(){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    if(width!==rect.width||height!==rect.height){
      width=rect.width;height=rect.height;
      renderer.setPixelRatio(Math.min(1.65,devicePixelRatio||1));
      renderer.setSize(width,height,false);
      cam.aspect=width/height;
    }
  }
  function draw({time,fixture,station,clip,progress,yaw,pitch,zoom}) {
    resize();
    const t=mod(time,14);
    if(clip)station=t<5.5?"head":t<8.15?"quay":"hatch";
    const cycle=progress ?? (clip ? clamp((t-8.15)/5.55) : .5-.5*cos(time*.593));
    const q=3*cycle,angle=(cycle*2-1)*fixture.slew;
    const period=turn(time*.44,fixture.speed);
    throwGrain(time*.44,fixture,period); feed(time,fixture);carry(time);load(q,angle,time);
    const local=t/5.5;
    const shots={
      head:[[.772+(clip?.55-.93*local:0),.557+(clip?.21-.38*local:0),2.84-(clip?.57*local:0)],[.177,.118,0],35],
      quay:[[clip?11+(t-5.5)*13:35,6.4,clip?71-(t-5.5)*3:68],[23.1,-12.8,0],38],
      hatch:[[clip?62+4.8*cycle:66.9,2,clip?23.5-5.4*cycle:22],[50,-10.75,0],clip?48.2:49.5],
      pit:[[-1.68,-24.92,14.67],[-6.46,-27.89,0],38],
    };
    scene.fog.density=station==="quay"?.0064:station==="hatch"?.011:.0166;
    const [eye,target,fov]=shots[station];
    const aim=V(...target),delta=V(...eye).sub(aim);
    if(!clip)delta.applyAxisAngle(X,pitch).applyAxisAngle(Y,yaw).multiplyScalar(zoom);
    const widthComp=Math.max(1, (station==="head"?1.28:1.55)/cam.aspect);
    cam.fov=2*Math.atan(Math.tan(fov*PI/360)*widthComp)*180/PI;
    cam.position.copy(aim).add(delta);cam.lookAt(aim);cam.updateProjectionMatrix();
    renderer.render(scene,cam);
    return {station,angle,reach:8+2*q,cycle};
  }
  return {draw};
}
