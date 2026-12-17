// SPDX-License-Identifier: Apache-2.0
// All geometry is built locally. Positive X runs from receipt pit to vessel;
// Y=0 is the head shaft and Z faces the cutaway camera. No survey coordinates.
import {paintSteel,zinc,concrete,water,rubber,chevron,softened,grainSatin} from "./finishes.mjs";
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
const solid=new T.MeshLambertMaterial(), luminous=new T.MeshBasicMaterial();
const helper=new T.Object3D(), color=new T.Color();
// One matrix stream per primitive per assembly. All rivets, plates, towers,
// gratings and railings are instanced, including the moving buckets.
class Batch {
  constructor(parent) {this.parent=parent; this.parts=new Map();}
  add(geo,c,x,y,z,w,h,d,q,lit=false){
    const mat=lit===true?luminous:lit||(
      c===black?rubber:c===pale?zinc:
      [steel,teal,oxide,amber].includes(c)?paintSteel:solid);
    const k=geo.uuid+mat.uuid;
    if(!this.parts.has(k))this.parts.set(k,{geo,mat,poses:[]});
    helper.position.set(x,y,z);helper.scale.set(w,h,d);helper.quaternion.copy(q);helper.updateMatrix();
    this.parts.get(k).poses.push([helper.matrix.clone(),c]);
  }
  box(c,x,y,z,w,h,d,rz=0,ry=0,rx=0,lit=false){
    this.add(boxGeo,c,x,y,z,w,h,d,new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,"YXZ")),lit);
  }
  rolled(c,x,y,z,w,h,d,mat=paintSteel,rz=0) {
    this.add(softened,c,x,y,z,w,h,d,new T.Quaternion().setFromAxisAngle(Z,rz),mat);
  }
  bar(c,a,b,w,d=w,lit=false) {
    const p=V(...a),q=V(...b),dir=q.clone().sub(p),m=q.add(p).multiplyScalar(0.5);
    this.add(boxGeo,c,m.x,m.y,m.z,w,dir.length(),d,new T.Quaternion().setFromUnitVectors(Y,dir.normalize()),lit);
  }
  tube(c,x,y,z,r,l,axis="z",lit=false,fine=true) {
    this.add(fine?cylinderGeo:smallGeo,c,x,y,z,r,l,r,new T.Quaternion().setFromUnitVectors(Y,{x:X,y:Y,z:Z}[axis]),lit);
  }
  finish() {
    for (const {geo,mat,poses} of this.parts.values()) {
      const m=new T.InstancedMesh(geo,mat,poses.length);
      m.receiveShadow=m.castShadow=mat!==luminous;
      poses.forEach(([matrix,c],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color.set(c));});
      this.parent.add(m);
    }
    this.parts.clear();
  }
}
function repeated(parent,geometry,mat,n,paint) {
  const m=new T.InstancedMesh(geometry,mat,n);m.frustumCulled=false;m.receiveShadow=m.castShadow=mat!==luminous;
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
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map,roughness:.62,metalness:.12}));
  mesh.receiveShadow=true;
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
  light.position.set(x,y,z);light.scale.setScalar(r);parent.add(light);return light;
}
const shade=new T.CylinderGeometry(.53,1,1,16);
function lamp(parent,b,x,y,z,s=1) {
  const r=.116*s;
  b.add(shade,0x415463,x,y+r*.64,z,r,r*.72,r,new T.Quaternion(),zinc);
  b.tube(dark,x,y+r*.24,z,r*1.03,r*.15,"y");
  b.tube(0xffd293,x,y-r*.04,z,r*.8,r*.42,"y",true);
  b.tube(0xfff3c8,x,y-r*.28,z,r*.7,r*.104,"y",true);
  b.tube(steel,x,y+r*1.27,z,r*.24,r*.72,"y");
  glow(parent,x,y-.25*r,z+.18*r,1.58*s,0xff851d,.78);
  glow(parent,x,y-.37*r,z+.28*r,.64*s,0xffbc53,.86);
}
function pool(parent,x,y,z,w,d,brightness=.8) {
  const m=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
    map:bloom,color:0xff8b30,opacity:brightness,blending:T.AdditiveBlending,transparent:true,depthWrite:false
  }));
  m.position.set(x,y,z);m.rotation.x=-PI/2;parent.add(m);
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
// Local +X is radial, −Y is forward. The folded cup is open to the
// leading edge. All cheeks, rivets and lip stay inside the old proof box:
// X = 0…215 mm, |Y| ≤ 175 mm, |Z| ≤ 150 mm. No swept volume enlarged.
function foldedCups(scene) {
  const n=A.pitchCount;
  function outline(shell) {
    const s=new T.Shape();
    s.moveTo(.014,-.169);s.lineTo(.014,.154);
    s.quadraticCurveTo(.108,.166,.155,.083);
    s.quadraticCurveTo(.19,.026,.215,-.175);
    if(shell){
      s.lineTo(.204,-.175);
      s.quadraticCurveTo(.181,.023,.146,.076);
      s.quadraticCurveTo(.106,.15,.025,.143);
      s.lineTo(.025,-.169);
    }else{
      s.lineTo(.193,-.164);s.quadraticCurveTo(.083,-.042,.014,-.169);
    }
    s.closePath();return s;
  }
  const sweep=(shell,depth)=>new T.ExtrudeGeometry(outline(shell),
    {depth,bevelEnabled:false,curveSegments:8}).translate(0,0,-depth/2);
  const side=sweep(false,.008), rivet=smallGeo.clone().rotateX(PI/2);
  const parts=[
    [sweep(true,.278),zinc,0,0,0,1,1,1,0xd9dde1],
    [side,paintSteel,0,0,.143,1,1,1,0x83a5ae],
    [side,paintSteel,0,0,-.143,1,1,1,0x718f9b],
    [softened,paintSteel,.203,-.166,0,.024,.018,.3,0xf3af42],
    [boxGeo,paintSteel,.008,0,0,.012,.289,.247,0x44575d],
    [boxGeo,luminous,.114,-.143,0,.15,.01,.265,0xffbe44],
    [rivet,zinc,.049,.095,.148,.011,.011,.004,0x273b44],
    [rivet,zinc,.049,-.056,.148,.011,.011,.004,0x273b44],
  ].map(([geo,mat,a,h,z,w,l,d,c],part)=>({a,h,z,w,l,d,part,
     put:repeated(scene,geo,mat,n,i=>i%6===0&&part===1?0xbb552b:c)}));
  return positions=>{
    for(const {a,h,z,w,l,d,part,put} of parts)put(i=>{
      const [x,y,n]=positions[i],cs=cos(n),sn=sin(n);
      const empty=part===5 && (x>0||y< -29.9);
      return [x+cs*a-sn*h,y+sn*a+cs*h,z,empty?0:w,l,d,n];
    });
  };
}
function leg(scene,b) {
  const path=beltPath(A.head,A.boot,A.leg),pitch=path.total/A.pitchCount;
  const head=pulley(scene,A.head,0), boot=pulley(scene,A.boot,-A.leg);
  for(const side of [-1,1]){
    b.bar(black,[side*.5,0,0],[side*.4,-30,0],.021,.325);
    b.bar(steel,[side*.515,0,0],[side*.415,-30,0],.008,.31);
    b.box(steel,side*.858,-15,-.285,.11,30,.11);
    b.box(teal,side*.845,-15.3,-.13,.034,29.4,.27);
    b.box(0x274552,side*.834,-15,-.278,.36,30,.085);
    for(let i=0;i<30;i++) {
      if(side===1&&i===0)continue;
      b.box(0x557789,side*.841,-i-.44,-.096,.137,.044,.35);
      b.tube(pale,side*.86,-i-.44,.093,.018,.015,"z",false,false);
    }
    // The head and boot are sectioned. Closed panels below the inspection
    // windows retain the ±190 mm inner cheeks through the long straight.
    for(let j=0;j<13;j++) {
      const h=-3-j*2;
      b.rolled(j%2?0x428192:0x377285,side*.414,h,.221,.82,1.99,.062);
      b.box(pale,side*.42,h-1,.237,.873,.072,.108);
      b.box(teal,side*.75,h,.263,.055,1.94,.055);
      b.box(teal,side*.07,h,.263,.055,1.94,.055);
      for(const edge of [.085,.753])b.tube(pale,side*edge,h-.872,.296,.035,.034,"z",false,false);
    }
  }
  b.box(0x153143,0,-15,-.222,1.7,30,.054);
  b.box(steel,0,-15,-.164,.086,30,.038);
  for(let i=0;i<30;i++){
    if(i%5===0&&i>0){
      b.box(steel,-.94,-i-.19,.13,.055,.06,.34);lamp(scene,b,-.94,-i-.32,.29,.65);
    }
  }
  // Rolled inspection hood, continuous above the loaded strand. The
  // near side terminates at twelve o'clock, before the thrown point.
  for(const [cy,r] of [[0,A.headCase],[-30,A.bootCase]]) {
    const start=cy===0?0:PI;
    b.tube(0x243e50,0,cy,-.25,r+.06,.08);
    for(let i=0;i<48;i++) {
      const n=start+PI*(i+.5)/48,x=cos(n),y=sin(n),open=cy===0&&i<24;
      const z=open?-.219:0;
      b.box(teal,x*(r+.028),cy+y*(r+.028),z,.056,.067,open?.053:.49,n);
      b.box(steel,x*(r+.052),cy+y*(r+.052),z,.021,.067,open?.048:.491,n);
      if(!open){
        b.box(0x4e8a97,x*(r+.039),cy+y*(r+.039),.24,.084,.065,.024,n);
        b.box(amber,x*(r+.002),cy+y*(r+.002),.254,.011,.057,.007,n);
        if(i%3===1)b.tube(pale,x*(r+.038),cy+y*(r+.038),.264,.015,.019,"z",false,false);
      }
    }
  }
  const cups=foldedCups(scene),positions=Array(A.pitchCount);
  return (time,v)=>{
    const travel=v*time;
    head.rotation.z=-travel/A.head;boot.rotation.z=-travel/A.boot;
    for(let i=0;i<A.pitchCount;i++)positions[i]=path.at(travel+i*pitch);
    cups(positions);
  };
}
// A constant-Z point law down the middle of an illustrative ribbon. The
// animation is a translation of texture coordinates, never a particle sim.
function ribbon(scene) {
  const n=80,geo=new T.PlaneGeometry(1,1,2,n),pos=geo.attributes.position;
  const mat=grainSatin(),sheet=new T.Mesh(geo,mat);
  sheet.frustumCulled=false;scene.add(sheet);
  const line=repeated(scene,smallGeo,luminous,n,()=>0xfff4b8);
  let last;
  return (time,v)=>{
    mat.map.offset.y=mod(time*2.5,1);
    if(v===last)return;
    last=v;
    const dt=Math.sqrt(2*A.drop/A.g)/n;
    for(let i=0;i<=n;i++) {
      const t=i*dt,x=A.tangentialHalf+v*t,y=headY-.5*A.g*t*t;
      const span=.123-.043*i/n;
      // A V fold exposes the bright central filament face-on.
      for(let j=-1;j<=1;j++){
        const fold=Math.abs(j)*.026*sin(PI*i/n);
        pos.setXYZ(i*3+1+j,x-fold,y+fold,span*j);
      }
    }
    pos.needsUpdate=true;
    line(i=>{
      const t=(i+.5)*dt;
      return [A.tangentialHalf+v*t,headY-.5*A.g*t*t,0,.0045,dt*Math.hypot(v,A.g*t)*1.08,.0045,atan2(v,A.g*t)];
    });
  };
}
function discharge(scene,b) {
  const lip=group(scene),hood=group(scene),caps=[];
  for(const [g,dir] of [[lip,-1],[hood,1]]) {
    const q=new Batch(g);
    const cap=new T.Mesh(softened,new T.MeshBasicMaterial());
    cap.position.set(.018*dir,sill-.022,0);cap.scale.set(.036,.044,.42);
    g.add(cap);caps.push(cap);
    q.box(pale,.021*dir,sill-.003,0,.042,.006,.42);
    for(let k=0;k<5;k++)q.box(black,.021*dir,sill-.023,-.16+k*.08,.042,.021,.037);
    q.finish();
  }
  const chute=group(scene), walls=repeated(chute,softened,zinc,2,i=>i?0x9ebaca:0x56748c);
  b.rolled(0x86a3a8,1.32,-.949,0,.56,.63,.41,zinc);
  b.rolled(0x275768,1.32,-.945,.206,.48,.53,.016);
  b.rolled(0xffffff,1.32,-.712,.221,.55,.06,.026,chevron);
  b.rolled(steel,1.32,-.898,.259,.28,.11,.081);
  for(const dx of [-.18,.18])for(const dy of [-.158,.158])b.tube(pale,1.32+dx,-.955+dy,.227,.023,.026,"z",false,false);
  b.box(amber,1.32,-1.246,0,.56,.036,.46);
  b.box(steel,1.601,-.53,-.432,.045,1.86,.046);
  b.box(steel,1.41,.388,-.432,.42,.04,.04);
  lamp(scene,b,1.255,.207,-.432,.95);
  const glowPoint=new T.PointLight(0xff9b30,1.38,2.45,1.65);
  glowPoint.position.set(1.255,.102,-.317);scene.add(glowPoint);
  const curtain=ribbon(scene);
  // There is no impact calculation here. Pin the reader's OVER-crest
  // crossing, or the SHORT sill point, and dimension the miss to the rim.
  // Both endpoints are at z=0, with depth-independent screen annotation.
  const spark=group(scene),red=0xff655f;
  const flash=glow(spark,0,0,0,.56,0xff1507,.92);
  flash.material.depthTest=false;flash.renderOrder=5;
  const ink=new T.MeshBasicMaterial({color:red,depthTest:false,depthWrite:false,transparent:true});
  const ring=new T.Mesh(new T.TorusGeometry(.074,.008,8,48),ink);
  const pin=new T.Mesh(new T.SphereGeometry(.018,12,8),ink);
  // Keyline stays legible even where the red point falls over the ribbon.
  const keyline=new T.Mesh(new T.TorusGeometry(.074,.014,8,48),new T.MeshBasicMaterial({
    color:0x532321,depthTest:false,depthWrite:false,transparent:true
  }));
  keyline.renderOrder=5.5;ring.add(keyline);
  const gap=new T.Mesh(boxGeo,ink);
  ring.renderOrder=pin.renderOrder=gap.renderOrder=6;
  spark.add(ring,pin);scene.add(gap);
  return (time,f,mid)=>{
    const L=f.lip/1000,H=f.hood/1000,v=f.speed;
    lip.position.x=L;hood.position.x=H;
    walls(i=>{
      const a=i?H+.015:L-.015, end=i?1.546:1.084,dy=-.666-sill,dx=end-a;
      return [(a+end)/2,sill+dy/2,0,.03,Math.hypot(dx,dy),.365,atan2(-dx,dy)];
    });
    curtain(time,v);
    const over=mid?.aboveHoodAtCrossingMm,short=mid && mid.xAtSillMm[1]<mid.lipXmm;
    spark.visible=gap.visible=!!(over||short);
    caps[0].material.color.set(short?red:amber);
    caps[1].material.color.set(over?red:amber);
    if(!spark.visible)return;
    const x=over?mid.hoodXmm/1000:(mid.xAtSillMm[0]+mid.xAtSillMm[1])/2000;
    const y=over?sill+(over[0]+over[1])/2000:sill;
    const ref=over?x:mid.lipXmm/1000;
    spark.position.set(x,y,0);
    gap.position.set((ref+x)/2,(sill+y)/2,0);
    gap.scale.set(Math.max(.009,ref-x),Math.max(.009,y-sill),.006);
    const pulse=(.5+.5*cos(TAU*(time-.63)/.78))**4;
    ring.scale.setScalar(1+.36*pulse);flash.scale.setScalar(.45+.52*pulse);
    flash.material.opacity=.58+.4*pulse;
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
  // Top light on the tipper; the mast stands clear of the weighbridge
  // and the service edge remains visible from the pit camera.
  b.tube(steel,-8.73,-26.13,-2.32,.096,8.02,"y");
  b.rolled(pale,-8.73,-22.186,-1.122,.103,.109,2.47,zinc);
  b.bar(steel,[-8.73,-23.493,-2.32],[-8.73,-22.186,-1.188],.089);
  lamp(scene,b,-8.73,-22.566,.024,2.1);
  const flood=new T.PointLight(0xffa749,71,9,1.54);
  flood.position.set(-8.73,-22.944,.088);scene.add(flood);
  pool(scene,-8.73,-24.671,0,4.95,1.99,.44);
  for(const tx of [-11.1,-10.45,-7.015,-6.125]){
    b.box(0xffa235,tx,-26.281,1.194,.127,.067,.058,0,0,0,true);
    glow(scene,tx,-26.281,1.21,.58,0xff8c2f,.6);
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
  b.box(0x566b71,-8.31,-30.215,0,14.58,.3,3,0,0,0,concrete);
  pool(scene,-6.61,-30.058,1.042,6,3);
  for(const side of [-1,1]){
    for(const px of [-14.5,-11.38,-5.79,-4.16]){
      b.box(steel,px,-28.83,side*1.21,.173,2.62,.22);
      b.box(oxide,px,-29.92,side*1.21,.41,.26,.34);
      b.bar(0x648697,[px,-28.61,side*1.21],[px-.6,-27.61,side*1.21],.096);
    }
    b.box(0x536774,-13.73,-27.50,side*1.39,2.24,.21,.98);
    b.box(0xffffff,-9.414,-27.51,side*1.897,10.68,.119,.022,0,0,0,chevron);
  }
  lamp(scene,b,-7.22,-27.66,1.05,1.9);lamp(scene,b,-4.62,-27.66,1.05,1.9);
  const sodium=new T.PointLight(0xffaa55,14,6,1.4);sodium.position.set(-6.41,-27.99,1.46);scene.add(sodium);
  b.box(steel,-8.35,-27.50,-1.39,8.55,.21,.98);
  b.box(0x526877,-8.35,-27.50,1.39,8.55,.21,.98);
  // Empty hopper door and unloading lorry. No real-world livery.
  const truck=group(scene,-8.35,-27.4,0),t=new Batch(truck);
  t.rolled(oxide,-.3,1.93,0,5.4,1.58,2.26);
  t.box(dark,-.3,2.721,0,5.1,.01,2.05);
  t.box(black,-.3,.972,0,5.8,.24,2.38);
  t.rolled(0x267d89,-4.4,1.22,0,2.42,1.35,2.37);
  t.rolled(0x507783,-4.45,2.04,0,2.12,.54,2.38);
  t.box(teal,-4.4,2.36,0,2.32,.12,2.4);
  for(const dir of [1,-1]){
    for(let j=0;j<10;j++)t.box(0xc07144,-2.95+.58*j,1.92,dir*1.14,.058,1.6,.08);
    for(const tx of [-4.67,-2.5,1.34,2.35]){
      t.tube(black,tx,.48,dir*1.14,.477,.36);
      t.tube(pale,tx,.48,dir*1.33,.259,.05);
      t.tube(dark,tx,.48,dir*1.37,.122,.05);
    }
    for(const tx of [-4.67,-2.5,1.34,2.35]){
      for(let i=0;i<8;i++){
        t.tube(pale,tx+.189*cos(TAU*i/8),.48+.189*sin(TAU*i/8),dir*1.369,.028,.048,"z",false,false);
      }
    }
    t.box(amber,-2.442,1.114,dir*1.159,1.194,.044,.018);
    t.rolled(pale,-3.063,.672,dir*1.272,.475,.108,.197,zinc);
    t.rolled(steel,-3.56,1.629,dir*1.229,.063,1.344,.039);
    t.rolled(steel,-5.252,1.629,dir*1.229,.046,1.344,.039);
    t.box(warm,-5.63,1.04,dir*.83,.025,.12,.4,0,0,0,true);
    t.box(0x1c3746,-4.65,2.03,dir*1.201,1.32,.481,.038);
    t.box(0x91bcc5,-4.42,1.313,dir*1.201,.28,.056,.038);
    t.box(0xe2a246,-4.42,1.739,dir*1.201,2.14,.048,.024);
    t.box(amber,-4.64,2.47,dir*.984,.274,.105,.08,0,0,0,true);
    t.box(oxide,2.51,1.198,dir*1.163,.19,.182,.053,0,0,0,true);
    t.box(steel,-3.32,.65,dir*1.021,.82,.726,.41);
  }
  t.rolled(0xa64228,-.3,1.93,1.19,2.74,.581,.036);
  t.finish();plate(truck,"GRAIN   /   07","#a8442b","#ffdc9a",-.3,1.93,1.211,2.64,.49);
  const apronGrain=grainSatin();
  b.box(0xffffff,-7.55,-27.605,0,.96,1.56,.478,0,0,0,apronGrain);
  b.rolled(0x5e3d32,-7.55,-26.882,0,1.22,.22,.744);
  b.rolled(pale,-7.55,-26.984,0,1.37,.093,.795,zinc);

  return (time,f)=>{
    rot.rotation.x=-TAU*time*.9;
    channel.scale.y=channel.scale.z=(A.screwRadius+f.radial/1000+.009)/.224;
    slats(i=>{
      const [p,q,n]=chain.at(time*.67+i*chain.total/A.slats);
      return [x+q,y-p,0,.23,.037,.89,n];
    });
    apronGrain.map.offset.y=mod(time*1.86,1);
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
    b.box(steel,x+20,y-.101,s*.786,40,.076,.632);
    b.box(teal,x+20,y-.018,s*1.137,40,.109,.076);
    // First stanchion anchored to the deck; never in the throw path.
    b.tube(pale,x+.14,y+.462,s*1.237,.034,1.11,"y");
    for(let n=0;n<=20;n++) {
      const xx=x+n*2;
      b.box(steel,xx,y+.477,s*1.237,.071,1.113,.069);
      if(n<20)b.bar(0x567485,[xx,y-.492,s*1.128],[xx+2,y-1.697,s*.98],.119);
      if(n>0&&n%4===0){
        b.tube(steel,xx,y+1.242,s*1.23,.037,.489,"y");
        lamp(scene,b,xx,y+1.207,s*1.23,1.42);
      }
      b.tube(steel,xx,y-.112,0,.078,.72,"z",false,false);
      if(n%2===0)b.box(steel,xx,y-1.087,s*1.037,.134,1.296,.114);
    }
  }
  b.box(black,x+20,y-.56,0,40,.041,.88);
  for(const cx of [x,x+40]) b.tube(teal,cx,y-.28,0,.28,.91);
  for(const pos of [x,x+16,x+32,x+39]) {
    for(const s of [-1,1]){
      b.rolled(0x396074,pos,-16.55,1.185*s,.447,26.68,.403);
      b.box(oxide,pos,-28.63,1.185*s,.67,2.45,.72);
      for(let j=0;j<6;j++)b.bar(steel,[pos,-3.3-4.4*j,s*1.19],[pos,-7.7-4.4*j,-s*1.19],.107);
    }
  }
  const scallops=repeated(scene,softened,concrete,130,i=>i%8===0?0xd99b43:0xeab357);
  return time=>scallops(i=>[x+mod(i*.304+time*1.745,39.51)+.25,y+.052,0,.325,.096,.541]);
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
    // Seat every trim piece on the outer side of the declared 10 m
    // square. The 260 mm crown and 363 mm knees must not overhang it.
    const inner=A.hatch[3];
    b.box(amber,x+s*(inner+.24/2),y+.39,0,.24,.782,10.48);
    b.box(oxide,x,y+.39,s*(inner+.24/2),10,.782,.24);
    b.box(gold,x+s*(inner+.26/2),y+.804,0,.26,.054,10.53);
    b.box(gold,x,y+.804,s*(inner+.26/2),10,.054,.26);
    b.box(amber,x+s*9.217,y+.95,0,.084,.084,54);
    for(let i=0;i<20;i++)b.box(0x8ca6a9,x+s*9.217,y+.48,2.72*i-26,.061,1.024,.061);
    for(let i=0;i<8;i++){
      b.box(0x9b532b,x+s*(inner+.363/2),y+.38,i*1.25-4.4,.363,.735,.201);
      b.box(steel,x+s*6.501,y+.395,i*1.25-4.4,.85,.77,.652);
    }
    for(let i=0;i<8;i++){
      const z=6.1*i-21;
      b.tube(pale,x+s*8.91,y+.862,z,.047,1.78,"y",false,false);
      lamp(scene,b,x+s*8.91,y+1.43,z,1.92);
      pool(scene,x+s*8.703,y+.008,z,5.4,6.6,.8);
    }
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
  b.rolled(0xd2c9b1,x,y+2.41,-22.5,12.2,5.1,4);
  b.rolled(0x79919c,x,y+5.75,-22.5,15.55,1.87,4.89);
  for(let j=0;j<13;j++)b.box(j%4?warm:teal,x+j*1.124-6.78,y+5.912,-20.041,.939,.543,.027,0,0,0,j%4!==0);
  b.tube(steel,x,y+9.2,-22,.207,5.3,"y");
  b.tube(0xff3a23,x,y+11.94,-22,.144,.243,"y",true);
  for(let i=0;i<4;i++){
    b.rolled(steel,x-4.45+3*i,y+2.851,-20.46,2.45,1.07,.213);
    for(let j=0;j<3;j++)b.box((i+j)%4===0?0xf9ae53:0x203d54,x-5.193+3*i+j*.731,y+2.878,-20.333,.575,.693,.061,0,0,0,(i+j)%4===0);
  }
  for(const h of [y+4.71,y+6.762])b.rolled(0x315669,x,h,-22.422,15.93,.211,5.346);
  for(let j=0;j<14;j++){
    b.tube(steel,x-7.23+j*1.086,y+7.27,-19.867,.055,.941,"y",false,false);
  }
  b.tube(amber,x-.182,y+7.768,-19.867,.057,14.27,"x");
  for(const s of [-1,1]){
    b.tube(steel,x+s*4.3,y+7.826,-22,.097,2.19,"y");
    b.tube(0xd2d8d2,x+s*4.3,y+8.898,-22,.387,.5,"y");
  }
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
  const pour=grainSatin();
  const column=new T.Mesh(new T.CylinderGeometry(.265,.31,.305,20),pour);
  column.position.set(0,-15.111,-.32);nose.add(column);
  const transfer=group(swivel,4,-.394,0),t=new Batch(transfer);
  t.box(0xa8672c,0,0,0,.402,.978,.438,0,0,-.663);t.finish();
  return (q,slew,time)=>{
    pour.map.offset.y=mod(time*1.865,1);
    swivel.rotation.y=-slew*PI/180;
    arm(q);arm2(q);outboard.position.x=4+q;transfer.position.x=4+q;nose.position.x=4+q;
  };
}
function harbour(scene,b) {
  const rng=rand(513);
  // Rail yard, grain cells, cranes and distant work lights.
  // Recess the quay around the boot instead of burying its lower half.
  for(const sign of [-1,1])b.box(0x434d59,11,-31,sign*7.5,61,1.7,13,0,0,0,concrete);
  b.box(0x434d59,-10.25,-31,0,18.5,1.7,2,0,0,0,concrete);
  b.box(0x434d59,21.25,-31,0,40.5,1.7,2,0,0,0,concrete);
  b.box(0x212f39,0,-31.3,0,2,.67,2,0,0,0,concrete);
  for(let j=0;j<18;j++){
    b.box(0xb2a789,-17.7+3.31*j,-30.144,8.012,1.86,.006,.078);
    b.box(0x1f3442,-18.7+3.31*j,-30.144,4.441,.026,.006,19.1);
  }
  for(let j=0;j<4;j++)b.box(0x213844,10,-30.144,-5.251+j*5.557,60,.006,.027);
  b.box(0x6b6650,10,-30.144,12.288,60,.008,.172);
  b.box(0x122f40,-10,-32,-21,166,4,25);
  b.box(0x266984,10,-32.43,0,565,.15,394,0,0,0,water);
  for(let i=0;i<610;i++){
    const x=42+rng()*70,z=rng()*120-60;
    b.box(i%13===0?0x987540:0x225369,x,-32.32,z,rng()*2.8+.08,.013,.03+rng()*.12);
  }
  for(let n=0;n<10;n++) {
    const x=n*5.585-19,y=25.5+(n%4)*1.22,z=-14.1-(n%2)*2.46;
    b.tube(n%2?0x36505f:0x284a59,x,-30+y/2,z,2.688,y,"y",zinc);
    b.tube(0x172f3c,x,-30+y+.065,z,2.75,.497,"y");
    b.tube(0x6e8285,x,-30+y+.594,z,1.95,.86,"y");
    b.tube(0xdd9045,x,-30+y+.916,z,.74,.839,"y");
    for(let k=0;k<18;k++){
      const t=TAU*k/18;
      b.tube(0x3a5461,x+2.695*cos(t),-30+y/2,z+2.695*sin(t),.057,y,"y",false,false);
    }
    for(let j=0;j<13;j++){
      b.tube(0x233846,x,-30+y-2*j,z,2.72,.104,"y");
      b.box(0x53737f,x-1.22,-30+y-2*j,z+2.482,.688,.057,.1);
    }
    b.box(pale,x-1.53,-30+y/2,z+2.341,.06,y,.11);
    b.box(pale,x-1.05,-30+y/2,z+2.552,.06,y,.11);
    if(n%2===1)lamp(scene,b,x,-29+y,z+.25,3);
    b.box(teal,x,-29+y+.543,z,.071,3.68,.071);
    b.tube(0xd64a20,x,-29+y+2.413,z,.105,.172,"y",true);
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
    const hoist=x+8.713;
    for(const s of [-1,1])b.tube(steel,hoist+.22*s,h-3.148,z,.038,7.17,"y",false,false);
    b.rolled(0xffffff,hoist,h-6.89,z,.726,.443,.581,chevron);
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
    b.tube(steel,px,-3.112,1.262,.049,.478,"y");
    if(k!==0)continue;
    const wash=new T.PointLight(0xff933d,18,9,1.5);
    wash.position.set(px,-3.81,1.47);scene.add(wash);
  }
  // Head house in section. The cab, fascia and rear wall are outboard of
  // the throw plane and the open near cheek. No shell through the action.
  b.rolled(0x174257,-.49,-.31,-.814,4.66,3.13,.105);
  for(let i=0;i<33;i++)b.box(0x2c5361,-2.75+i*.14,-.33,-.741,.024,3.03,.047);
  for(const y of [1.11,-1.4])b.rolled(0x526e7e,-.488,y,-.654,4.67,.174,.132);
  b.rolled(teal,-.48,1.28,-.33,4.84,.14,1.31);
  b.rolled(0x6b9295,-.48,1.31,.321,4.92,.091,.094,zinc);
  for(let i=0;i<24;i++) b.tube(pale,-2.812+i*.203,1.298,.374,.012,.022,"z",false,false);
  // Riveted drive enclosure, access door, junction box & threaded conduit.
  b.rolled(0x2e6270,-1.927,-.13,-.317,1.695,2.72,1.025);
  b.rolled(dark,-2.092,-.337,.207,1.031,2.23,.055);
  b.rolled(0x457882,-2.092,-.337,.243,.923,2.11,.05);
  b.rolled(black,-2.092,.302,.273,.747,.58,.033);
  for(let i=0;i<3;i++)b.box(i===2?0xffb143:0xffd992,-2.333+.241*i,.304,.292,.215,.541,.015,0,0,0,true);
  b.rolled(pale,-1.772,-.466,.315,.179,.048,.071,zinc);
  b.rolled(0x1e3a4a,-1.346,-.562,.255,.382,1.37,.105);
  for(let i=0;i<12;i++)b.box(black,-1.346,-.31-i*.047,.315,.256,.025,.023);
  b.rolled(amber,-1.345,-.172,.319,.26,.069,.028);
  for(let k=0;k<2;k++){
    const x=-1.094+k*.08;
    b.tube(pale,x,-.365,.254,.022,2.95,"y");
    for(let j=0;j<6;j++)b.tube(steel,x,-1.6+j*.495,.254,.032,.053,"y");
  }
  b.rolled(0x123041,-1.393,.628,.252,.833,.348,.084);
  plate(scene,"GL 178","#173545","#ede5ce",-1.393,.63,.295,.756,.265);
  for(const x of [-1.77,-1.016])for(const y of [.485,.77])b.tube(pale,x,y,.308,.014,.033,"z",false,false);
  b.rolled(steel,-1.983,1.146,.334,.112,.087,.53);
  lamp(scene,b,-1.983,.938,.553,1.1);
  // Supporting portal and ladder well. Landings have a steel toe board
  // and two rails; the cutaway side stops at the inspection opening.
  for(const side of [-1,1]){
    const z=.762*side;
    for(const x of [-2.63,-1.16]){
      b.rolled(steel,x,-15.82,z,.174,29.18,.183);
      for(const d of [-1,1])b.box(0x598090,x,-15.81,z+d*.084,.229,29.17,.028);
      b.rolled(0x859198,x,-29.761,z,.461,.72,.523,concrete);
    }
    b.box(pale,-2.884+side*.21,-14.5,.596,.043,31.12,.049);
    for(let j=0;j<12;j++){
      const h=-1.566-2.44*j,dir=j%2?1:-1;
      b.bar(0x4e7581,[-1.894+.71*dir,h,z],[-1.894-.71*dir,h-2.44,z],.091);
      b.box(steel,-1.892,h,z,1.568,.111,.122);
    }
  }
  for(let j=0;j<111;j++)b.box(0x97a9a6,-2.884,.966-j*.279,.598,.467,.034,.047);
  for(const h of [-1.5,-11.224,-20.98]){
    b.rolled(0x34576a,-1.882,h,0,2.393,.182,1.974);
    b.box(amber,-1.882,h+.115,.968,2.39,.126,.058);
    for(let i=0;i<3;i++)b.tube(pale,-2.942+i*1.075,h+.627,.957,.027,1.057,"y",false,false);
    for(const y of [.63,1.153])b.tube(amber,-1.882,h+y,.957,.027,2.232,"x");
    b.rolled(0xffffff,-1.874,h-.048,.998,2.291,.121,.033,chevron);
    pool(scene,-1.466,h+.094,.51,2.2,1.25,.42);
    if(h< -2){
      b.tube(steel,-1.371,h+1.286,.957,.042,.328,"y",false,false);
      lamp(scene,b,-1.371,h+1.262,.957,.83);
      glow(scene,-1.371,h+1.144,1.053,2.44,0xff8e22,.76);
    }
  }
  // Lower inspection sill clears all bucket faces (z≥.206).
  b.rolled(steel,.029,-1.247,.279,1.875,.131,.145);
  b.rolled(0xffffff,.029,-1.239,.354,1.817,.075,.012,chevron);
  for(let j=0;j<7;j++)b.tube(pale,-.828+j*.284,-1.29,.371,.013,.027,"z",false,false);
  // Horizon of plant lights: sodium at grade, grey moon key above.
  for(const xx of [-16,6,14,29,39]){
    b.rolled(0x93a1a3,xx,-29.78,6,.58,.78,.58,concrete);
    b.tube(steel,xx,-26.04,6,.093,7.28,"y");
    b.bar(pale,[xx,-23.15,6],[xx+.683,-22.42,6],.054);
    b.rolled(pale,xx+.56,-22.424,6,1.19,.092,.093,zinc);
    lamp(scene,b,xx+1,-22.913,6,2.62);
    pool(scene,xx+1,-30.138,6,17,15,.93);
    for(const s of [-1,1]){
      b.tube(black,xx+s*.661,-29.67,6,.116,.95,"y");
      for(const y of [-29.29,-29.61])b.tube(amber,xx+s*.661,y,6,.122,.112,"y");
    }
  }
  for(let i=0;i<15;i++){
    const x=-3.77+i*.27,y=-27.48-i*.178;
    b.rolled(pale,x,y,-2.028,.269,.053,.944,zinc);
    if(i%7===0)b.tube(steel,x,y+.433,-2.47,.036,1.143,"y");
  }
  for(const z of [-1.58,-2.47]){
    b.bar(steel,[-3.83,-27.56,z],[.13,-30.174,z],.145);
    b.bar(amber,[-3.83,-26.412,z],[.13,-29.026,z],.057);
  }
}
function lightScene(scene) {
  scene.fog=new T.FogExp2(0x102537,.0166);
  scene.add(new T.HemisphereLight(0xb8d7fa,0x856c57,1.21));
  const sky=new T.DirectionalLight(0xa1d0ff,2.26);
  sky.position.set(6,9,4);scene.add(sky,sky.target);
  sky.castShadow=true;
  sky.shadow.mapSize.set(1024,1024);
  Object.assign(sky.shadow.camera,{left:-4,right:4,bottom:-4,top:4,near:1,far:72});
  sky.shadow.camera.updateProjectionMatrix();
  sky.shadow.normalBias=.003;sky.shadow.bias=-.00015;sky.shadow.radius=2;
  const rim=new T.DirectionalLight(0x72b8fd,2.46);rim.position.set(-6,4,-5);scene.add(rim);
  const ca=new T.PointLight(0xffa756,4.25,3.44,1.68);ca.position.set(-1.983,.799,.621);scene.add(ca);
  const c=document.createElement("canvas");c.width=2048;c.height=1024;const p=c.getContext("2d");
  const grad=p.createLinearGradient(0,0,0,c.height);
  for(const [o,col] of [[0,"#020612"],[.25,"#051326"],[.42,"#153851"],[.485,"#244962"],[.54,"#1d354d"],[1,"#112a3e"]])grad.addColorStop(o,col);
  p.fillStyle=grad;p.fillRect(0,0,c.width,c.height);
  const rng=rand(14);
  for(let n=0;n<1100;n++){p.fillStyle="rgba(199,231,255,"+(rng()*.86)+")";p.fillRect(rng()*2048,rng()*492,.6+rng(),.6+rng());}
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const dome=new T.Mesh(new T.SphereGeometry(272,48,24),new T.MeshBasicMaterial({side:T.BackSide,fog:false,map}));
  scene.add(dome);
  // Recenter the key's orthographic frustum on the selected workstation.
  // The sun direction and penumbra never depend on the previous frame.
  return (center,span)=>{
    sky.position.set(center.x+18,center.y+27,center.z+12);
    sky.target.position.copy(center);
    const c=sky.shadow.camera;
    c.left=c.bottom=-span;c.right=c.top=span;c.updateProjectionMatrix();
    sky.shadow.normalBias=span*.00132;
  };
}
export function makeYard(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance",preserveDrawingBuffer:true});
  renderer.setClearColor(0x112834);
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(37,1,.025,355);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  const aimKey=lightScene(scene);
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
  function draw({time,fixture,midpoint,station,clip,progress,yaw,pitch,zoom}) {
    resize();
    const t=mod(time,14);
    if(clip)station=t<5.5?"head":t<8.15?"quay":"hatch";
    const cycle=progress ?? (clip ? clamp((t-8.15)/5.55) : .5-.5*cos(time*.593));
    const q=3*cycle,angle=(cycle*2-1)*fixture.slew;
    turn(time*.44,fixture.speed);
    throwGrain(time*.44,fixture,midpoint); feed(time,fixture);carry(time);load(q,angle,time);
    const local=t/5.5;
    const far=clip?(1-clamp((local-.05)/.74))**2:0;
    const lock=clamp(t/1.43),lift=clip?(1-lock*lock*(3-2*lock)):0;
    const shots={
      head:[[1.35+far*3.9+lift*1.2,1.422+far*4.96+lift*3.4,4.31+far*3.38+lift*2.8],[.379-far*.37-lift*2.7,.014-far*.984-lift*5.88,0],37+lift*20],
      quay:[[clip?11+(t-5.5)*13:35,6.4,clip?71-(t-5.5)*3:68],[23.1,-12.8,0],38],
      hatch:[[clip?62+4.8*cycle:66.9,2,clip?23.5-5.4*cycle:22],[50,-10.75,0],clip?48.2:49.5],
      pit:[[-1.68,-24.92,14.67],[-6.46,-27.89,0],38],
    };
    scene.fog.density=station==="quay"?.0079:station==="hatch"?.0154:station==="pit"?.021:.032-.021*lift;
    const [eye,target,fov]=shots[station];
    const aim=V(...target),delta=V(...eye).sub(aim);
    if(!clip)delta.applyAxisAngle(X,pitch).applyAxisAngle(Y,yaw).multiplyScalar(zoom);
    const widthComp=Math.max(1, 1.55/cam.aspect);
    cam.fov=2*Math.atan(Math.tan(fov*PI/360)*widthComp)*180/PI;
    cam.position.copy(aim).add(delta);cam.lookAt(aim);cam.updateProjectionMatrix();
    aimKey(aim,{head:4,quay:39,hatch:24,pit:10}[station]);
    renderer.render(scene,cam);
    return {station,angle,reach:8+2*q,cycle};
  }
  return {draw};
}
