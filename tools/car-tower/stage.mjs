// SPDX-License-Identifier: Apache-2.0
// Synthetic 3-D cutaway. +X right, +Y up, −Z into the building here.
// The graph uses [x, −z, y]. Camera and livery never enter a proof.
import * as T from "three";
import { beams, cars, deckPitch, pathPose, scissor, trim } from "./model.mjs";

const V = (x,y,z) => new T.Vector3(x,y,z);
const TAU = Math.PI*2;
const PI = Math.PI;
const clamp = x => Math.max(0,Math.min(x,1));
const smooth = x => { const a=clamp(x); return a*a*(3-2*a); };
const lerp = (a,b,t) => a+(b-a)*t;
const steel=0x476073, dark=0x233745, black=0x0b1622, brushed=0x97acba, pale=0xc6d5dc;
const yellow=0xea8b1b, amber=0xffaa38, warm=0xffdb86, ice=0xb3efff, coral=0xff4a27;
const up=V(0,1,0);
const cube=new T.BoxGeometry(), drum=new T.CylinderGeometry(.5,.5,1,16);
const unit=new T.CylinderGeometry(.5,.5,1,72);
const paint = new T.MeshPhongMaterial({specular:0x485866,shininess:42,side:T.DoubleSide});
const emissive = new T.MeshBasicMaterial();
const custom = new T.MeshPhongMaterial({specular:0x557087,shininess:58,vertexColors:true,side:T.DoubleSide});
const texture = (w,h,draw) => {
  const c=document.createElement("canvas"); c.width=w; c.height=h; draw(c.getContext("2d"));
  const t=new T.CanvasTexture(c); t.colorSpace=T.SRGBColorSpace; return t;
};
let bloom;
function flare(group,x,y,z,size,color,opacity=.32,ratio=1) {
  bloom??=texture(96,96,c=>{
    const g=c.createRadialGradient(48,48,0,48,48,48);
    for (const [d,a] of [[0,1],[.08,.74],[.26,.27],[.56,.07],[1,0]]) g.addColorStop(d,"rgba(255,255,255,"+a+")");
    c.fillStyle=g; c.fillRect(0,0,96,96);
  });
  const light=new T.Sprite(new T.SpriteMaterial({map:bloom,color,opacity,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
  light.position.set(x,y,z); light.scale.set(size,size*ratio,1); group.add(light); return light;
}
function plaque(group,txt,x,y,z,w,h,ink="#d5e4ea",background="#132331") {
  const map=texture(640,128,c=>{
    c.fillStyle=background; c.fillRect(0,0,640,128);
    c.fillStyle=ink; c.font="bold 88px monospace"; c.textAlign="center"; c.textBaseline="middle";
    c.fillText(txt,320,67,600);
  });
  map.anisotropy=4;
  const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
  plane.position.set(x,y,z); group.add(plane);
}
// One instance buffer per material/primitive in a rigid assembly, not per bolt.
function assembly(parent,x=0,y=0,z=0) {
  const group=new T.Group(); group.position.set(x,y,z); parent.add(group);
  const bins=new Map(), pos=[], colors=[];
  function part(geo,m,col,x,y,z,w,h,d,rot) {
    const key=geo.uuid+m.uuid;
    if (!bins.has(key)) bins.set(key,{geo,m,items:[]});
    const r = rot instanceof T.Quaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...(rot||[0,0,0])));
    bins.get(key).items.push({mat:new T.Matrix4().compose(V(x,y,z),r,V(w,h,d)),col:new T.Color(col)});
  }
  function rod(color,a,b,thick,wide=0,light=false) {
    const v=V(...b).sub(V(...a)), len=v.length();
    const q=new T.Quaternion().setFromUnitVectors(up,v.normalize());
    part(wide?cube:drum,light?emissive:paint,color,...a.map((n,i)=>(n+b[i])/2),thick,len,wide||thick,q);
  }
  function loft(col,sections) {
    const c=new T.Color(col);
    const rings=sections.map(([y,w,back,front,k])=>[
      [-w+k,y,back],[w-k,y,back],[w,y,back+k],[w,y,front-k],[w-k,y,front],[-w+k,y,front],[-w,y,front-k],[-w,y,back+k],
    ]);
    function tri(a,b,d) { pos.push(...a,...b,...d); for(let i=0;i<3;i++) colors.push(c.r,c.g,c.b); }
    for (let i=1;i<rings.length;i++) for (let j=0;j<8;j++) {
      const r=rings[i-1],s=rings[i],k=(j+1)%8;
      tri(r[j],s[j],s[k]); tri(r[j],s[k],r[k]);
    }
    const t=rings.at(-1);
    for(let j=2;j<8;j++) tri(t[0],t[j],t[j-1]);
  }
  function done() {
    for (const {geo,m,items} of bins.values()) {
      const b = new T.InstancedMesh(geo,m,items.length);
      items.forEach(({mat,col},i)=>{ b.setMatrixAt(i,mat); b.setColorAt(i,col); });
      b.computeBoundingBox(); b.computeBoundingSphere(); group.add(b);
    }
    if (pos.length) {
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
      g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
      g.computeVertexNormals(); group.add(new T.Mesh(g,custom));
    }
    bins.clear(); return group;
  }
  return {group,done,loft,rod,
    box:(...a)=>part(cube,paint,...a),lit:(...a)=>part(cube,emissive,...a),
    cylinder:(...a)=>part(drum,paint,...a),round:(...a)=>part(unit,paint,...a),
    flare:(...a)=>flare(group,...a),label:(...a)=>plaque(group,...a),
  };
}

let shade;
function vehicle(parent,x,y,z,color,lights=false,angle=0) {
  const b=assembly(parent,x,y,z);
  b.group.rotation.y=angle;
  const glass=0x0b2031;
  // Contact shadow attached to the payload, not painted onto the yard.
  shade??=texture(128,256,ctx=>{
    ctx.fillStyle="#000";
    for(let inset=2;inset<18;inset++){
      ctx.globalAlpha=.083;
      ctx.fillRect(inset,inset,128-2*inset,256-2*inset);
    }
  });
  const footprint=new T.Mesh(new T.PlaneGeometry(1.9,4.78),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}));
  footprint.position.y=.004;footprint.rotation.x=-PI/2;b.group.add(footprint);
  b.box(0x070c10,0,.025,0,1.77,.035,4.20);
  b.box(black,0,.091,0,1.62,.094,4.08);
  b.loft(black,[[.16,.75,-2.23,2.25,.2],[.31,.9,-2.37,2.38,.18],[.45,.92,-2.36,2.39,.15]]);
  b.loft(color,[[.34,.88,-2.34,2.38,.17],[.7,.93,-2.32,2.36,.15],[.83,.9,-2.23,2.18,.15],[.92,.855,-2.10,1.05,.10]]);
  b.loft(glass,[[.907,.85,-2.08,1.035,.105],[1.36,.70,-1.57,.39,.12],[1.394,.68,-1.47,.33,.12]]);
  // Raked glass: thin reflected strips follow its actual slope.
  for (const [t,k] of [[.08,.021],[.62,.017],[.70,.045],[.79,.009]]) {
    b.box(t>.70 ? 0x577993 : 0x29455d,0,lerp(.907,1.36,t),lerp(1.04,.393,t),lerp(1.46,1.14,t),k,.009,[-.96,0,0]);
  }
  b.loft(color,[[1.36,.715,-1.57,.40,.135],[1.45,.66,-1.45,.31,.125]]);
  b.box(0x1f3442,0,1.446,-.57,1.09,.007,1.34);
  b.box(black,0,.48,2.38,1.17,.23,.025);
  b.box(black,0,.64,2.391,1.55,.034,.018);
  b.box(steel,0,.30,2.37,1.42,.045,.05);
  b.lit(lights?warm:0xa3b7c2,0,.40,2.395,.43,.091,.009);
  b.box(black,0,.58,-2.34,1.26,.08,.04);
  for(let i=0;i<4;i++) b.box(steel,0,.48+i*.039,2.395,1.06,.011,.008);
  for(const s of [-1,1]) {
    b.rod(color,[s*.82,.91,1],[s*.665,1.39,.365],.053);
    b.rod(color,[s*.82,.91,-2.04],[s*.668,1.38,-1.55],.07);
    for (const k of [-.62,-1.42]) b.rod(black,[s*.85,.91,k],[s*.70,1.37,k],.046,.07);
    b.box(brushed,s*.862,.919,-.58,.019,.027,2.71);
    b.box(black,s*.917,.83,.56,.065,.09,.2);
    b.box(black,s*.922,.48,0,.028,.036,2.35);
    b.rod(black,[s*.924,.37,-.54],[s*.897,.82,-.54],.022);
    b.rod(black,[s*.924,.37,.85],[s*.897,.82,.97],.022);
    for(const zz of [-1.27,-.26]) b.box(0x13263a,s*.917,.797,zz,.038,.048,.185);
    for(const zz of [-1.83,1.83]) b.box(amber,s*.927,.677,zz,.032,.056,.129);
    b.lit(lights?0xfff5cd:0x8cc3d4,s*.604,.689,2.37,.40,.074,.032);
    b.lit(0xf14324,s*.607,.692,-2.33,.408,.068,.03);
    b.lit(lights?warm:0x4d6470,s*.74,.55,2.387,.035,.126,.025);
    if(lights) b.flare(s*.61,.695,2.432,1.23,0xffcc6e,.57,.53);
    for(const p of [-1.52,1.52]) {
      b.cylinder(0x0b1018,s*.84,.330,p,.66,.203,.66,[0,0,PI/2]);
      b.cylinder(brushed,s*.938,.329,p,.44,.014,.44,[0,0,PI/2]);
      b.cylinder(steel,s*.939,.329,p,.34,.018,.34,[0,0,PI/2]);
      b.cylinder(black,s*.94,.329,p,.12,.019,.12,[0,0,PI/2]);
      for (let j=0;j<5;j++) b.box(brushed,s*.947,.329+.093*Math.sin(j*TAU/5),p+.093*Math.cos(j*TAU/5),.005,.034,.13,[-j*TAU/5,0,0]);
    }
  }
  return b.done();
}
function rackLoad(parent) {
  const b=assembly(parent,0,1.45,0);
  for(const s of [-1,1]) {
    b.box(steel,s*.56,.5,-.56,.053,1,1.34);
    b.box(black,s*.64,.48,-.56,.062,.92,1.40);
  }
  b.loft(0x162939,[[.08,.69,-1.31,.13,.08],[.30,.81,-1.41,.26,.11],[.80,.78,-1.38,.21,.10],[1,.66,-1.28,.14,.08]]);
  for(const z of [-1.07,0]) {
    b.box(0xefa632,0,.956,z,1.87,.088,.074);
    b.box(0xa97834,0,.134,z,1.81,.08,.07);
    for(const s of [-1,1]) b.box(yellow,.772*s,.54,z,.058,.84,.063);
  }
  return b.done();
}
function pallet(b,x,z,accent) {
  b.box(steel,x,-.073,z,2.16,.094,5);
  b.box(0x0c1923,x,-.009,z,1.92,.018,4.94);
  for(const s of [-1,1]) {
    b.box(brushed,x+s*.895,-.008,z,.20,.016,4.95);
    b.box(accent,x+s*1.045,-.06,z,.052,.12,4.98);
    b.lit(accent,x+s*.89,-.064,z+2.493,.215,.067,.013);
  }
  b.box(accent,x,-.065,z+2.493,1.21,.073,.012);
}
function portal(b,x,y,z,h,front=true) {
  b.box(dark,x,y+h/2,z,.145,h,.20);
  for(const dz of [-.102,.102]) b.box(steel,x,y+h/2,z+dz,.25,h,.043);
  b.box(brushed,x+.075,y+h/2,z+.125,.013,h,.018);
  b.box(black,x,y+.096,z,.39,.192,.39);
  if(front) for(let i=0;i<3;i++) b.box(yellow,x,y+.24+i*.14,z+.134,.24,.055,.023,[0,0,.22]);
}
function lamp(b,x,y,z,w,color=warm) {
  b.box(black,x,y,z,w+.15,.105,.10);
  b.lit(color,x,y-.013,z+.052,w,.048,.025);
  b.flare(x,y,z+.07,w*1.8,color,.41,.32);
}
function rail(b,x,y,z,len,dir=1) {
  for(const v of [.43,.82]) b.box(yellow,x,y+v,z,len,.044,.044);
  for(let i=0,n=Math.ceil(len/1.35);i<=n;i++) b.box(yellow,x-len/2+len*i/n,y+.4,z,.043,.84,.043);
  b.box(steel,x,y-.063,z-dir*.32,len,.12,.73);
}
function gridRig(scene) {
  const b=assembly(scene);
  // Exposed cassette rack: no continuous floor cutting through the swept loads.
  b.box(0x101c27,0,3.55,-2.85,10.9,8,.18);
  for(let i=0;i<=40;i++) b.box(0x2f4857,-5.2+.26*i,3.6,-2.742,.036,7.84,.035);
  for(const x of [-5.33,0,5.33]) portal(b,x,-.29,-2.68,7.84,false);
  for(const x of [-5.34,5.34]) {
    portal(b,x,-.32,2.68,7.95);
    for(let i=0;i<3;i++) {
      const h=i*deckPitch;
      for(const s of [-1,1]) b.rod(steel,[x,h,-2.6*s],[x,h+2.36,2.6*s],.065,.09);
      b.box(yellow,x,h+.30,2.84,.14,.58,.033);
      b.lit(warm,x,h+.71,2.84,.13,.075,.017);
    }
  }
  for (const {x,z,id} of beams) {
    const hero=id==="B2";
    b.box(hero?yellow:steel,x,z+.008,0,5.2,.016,.28);
    b.box(hero?yellow:steel,x,z+.096,0,5.2,.16,.05);
    b.box(hero?yellow:brushed,x,z+.184,0,5.2,.016,.28);
    if(hero) {
      b.label("B2   /   2100",x+1.68,z+.092,.147,1.35,.18,"#191613","#fec153");
      for (let i=0;i<9;i++) b.box(black,.18+i*.21,z+.097,.033,.085,.173,.017,[0,0,-.48]);
    }
  }
  for(let i=0;i<3;i++) {
    const h=i*deckPitch;
    for (const z of [-2.57,2.57]) {
      b.box(dark,0,h-.261,z,10.7,.245,.20);
      b.box(brushed,0,h-.165,z+.10,10.50,.023,.042);
      b.box(black,0,h-.356,z,10.67,.038,.29);
      for(let k=0;k<23;k++) b.box(steel,-5.06+k*.46,h-.25,z+.115,.058,.143,.03);
    }
    for(let j=0;j<4;j++) {
      const x=-3.9+2.6*j;
      b.box(steel,x,h-.206,0,2.54,.099,4.96);
      for(const z of [-1.86,1.86]) b.box(brushed,x,h-.134,z,2.6,.027,.065);
      b.label("  "+"ABC"[i]+(j+1)+"  ",x,h-.265,2.702,.61,.211,i===2?"#ffc362":"#9bb0bd");
      lamp(b,x,h+1.81,-2.572,1.36,i===2?warm:ice);
      b.box(black,x,h+.16,-2.60,1.8,.31,.18);
    }
    b.lit(i===2?amber:0x456274,-.02,h-.37,2.715,10.58,.016,.022);
  }
  b.done();
  let aim,rack;
  const colors=[0x67808e,0x8da5ae,0x303f4c,0x29536e,0xb45531,0x617a85,0x55768d,0xe5ecdf,0xffa11a];
  const moving=[];
  for(const [i,c] of cars.entries()) {
    const a=assembly(scene,c.x,c.z,0);
    pallet(a,0,0,c.target?amber:c.moving?ice:steel);
    const t=a.done();
    const car=vehicle(t,0,0,0,colors[i],c.moving);
    if(c.target){ aim=t; rack=rackLoad(car); }
    if(c.moving) moving.push({group:t,x:c.x,z:c.z});
  }
  // Exact vehicle boxes can be inspected separately from their illustrative skins.
  const wire=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1.9,1,4.8)),new T.LineBasicMaterial({
    color:0xffdf78,transparent:true,opacity:.85,depthTest:false,
  })); aim.add(wire);
  const contact = new T.Group(); contact.position.set(2.6,7.208,0); scene.add(contact);
  const mark = new T.Mesh(new T.TorusGeometry(.235,.025,8,36),new T.MeshBasicMaterial({color:0xff531f,depthTest:false,transparent:true}));
  contact.add(mark); flare(contact,0,0,.18,1.58,0xff4215,.76);
  const pin = new T.Mesh(new T.SphereGeometry(.046,10,6),new T.MeshBasicMaterial({color:0xfff2b3,depthTest:false,transparent:true}));
  contact.add(pin);
  return (f,t,show,hit,camera)=>{
    const {dx,dz}=pathPose(f,t);
    for(const {group,x,z} of moving) group.position.set(x+dx,z+dz,0);
    rack.visible=f.height>1450; rack.scale.y=(f.height-1450)/1000;
    wire.visible=show; wire.scale.y=f.height/1000; wire.position.y=f.height/2000;
    contact.visible=!!hit;
    if (hit) contact.position.set(hit.point[0],hit.point[2],-hit.point[1]);
    mark.quaternion.copy(camera.quaternion);
    return aim.position;
  };
}

function towerRig(scene){
  const X=7.55,Z=-6.5,Y=deckPitch*2;
  const b=assembly(scene,X,Y,Z);
  b.box(0x152a38,2,1.76,-3.44,11,14.3,.14);
  for(let i=0;i<=20;i++) b.box(0x3e5a6c,-3+.50*i,1.76,-3.334,.035,14,.04);
  b.box(0x18303c,2,4.43,-3.35,12,9,.10);
  for (let j=0;j<60;j++) b.box(0x243d49,-3.08+j*.173,4.43,-3.28,.049,8.72,.035);
  b.label("04",5.47,5.33,-3.237,1.62,1.77,"#838d86","#142434"); // rack rear face at local y=3.3 m
  for(const x of [-3.05,7.05]){
    for(const z of [-3.13,3.17]) {
      portal(b,x,-5.37,z,14.3);
      for(let i=0;i<14;i++) {
        b.box(steel,x-.035,i-5.18,z+.12,.39,.13,.068);
        b.cylinder(brushed,x+.08,i-5.18,z+.175,.046,.052,.046,[PI/2,0,0]);
      }
      b.lit(amber,x,8.97,z,.09,.15,.085);
      b.flare(x,8.99,z,.76,0xff541c,.62);
    }
    for(let i=0;i<5;i++) {
      const y=-5.14+i*2.69;
      b.rod(brushed,[x,y,-3],[x,y+2.6,3],.10,.11);
      b.rod(dark,[x,y,3],[x,y+2.6,-3],.09,.10);
      b.box(steel,x,y,0,.18,.18,6.46);
    }
  }
  for (let i=0;i<6;i++){
    const y=i*2.51-4.92;
    b.box(dark,2,y,-3.20,10.35,.184,.14);
    b.box(brushed,2,y-.09,-3.14,10.45,.034,.19);
    lamp(b,2,y+.10,-3.08,2.8,i%2?ice:warm);
    if(i<5){
      for (let j=0;j<4;j++) {
        const x=-3.0+2.5*j;
        b.rod(steel,[x,y,-3.135],[x+2.5,y+2.5,-3.135],.076,.09);
        b.rod(dark,[x+2.5,y,-3.135],[x,y+2.5,-3.135],.056,.09);
      }
    }
  }
  b.box(black,2,-.41,0,10.41,.56,6.54);
  b.box(steel,2,-.13,0,10.28,.18,6.46);
  for(const z of [-2.50,2.50]) b.box(yellow,2,-.036,z,10,.014,.064);
  for(let j=0;j<27;j++) b.box(dark,-2.92+j*.38,-.036,0,.045,.014,5.80);
  for(let j=0;j<20;j++) b.box(black,-2.80+j*.50,-.16,3.24,.21,.13,.025,[0,0,-.45]);
  b.box(steel,2,8.7,-.15,10,.2,6.30);
  for(const z of [-3,3]) {
    b.box(brushed,2,8.83,z,10.4,.05,.27);
    b.box(dark,2,8.46,z,10.45,.21,.26);
    b.box(yellow,2,8.34,z,10.36,.066,.31);
    b.box(black,2,-.52,z,10.33,.18,.38);
  }
  b.label("TG    /    LIFT   04",2,8.54,3.19,4.7,.40,"#ffbd54");
  for(const x of [-1.9,5.9]) lamp(b,x,8.44,3.20,1.56);
  for(const x of [-2.79,6.79]){
    b.box(steel,x,4.12,-2.95,.22,8.35,.17);
    b.lit(0x61a8bc,x,4.12,-2.84,.027,8.1,.025);
    for(let i=0;i<12;i++) b.box(dark,x,i*.69,-2.84,.30,.068,.12);
    b.cylinder(black,x,8.16,-2.90,.60,.30,.60,[PI/2,0,0]);
  }
  // The loft below is a backdrop. No unverified overhead beam in the lift well.
  for(let i=0;i<2;i++) {
    const y=-4.94+i*2.41;
    for(let j=0;j<2;j++) {
      const x=-.53+j*5.05;
      b.box(steel,x,y,1.27,5.02,.21,2.64);
      vehicle(b.group,x,y+.11,1.28,[0x8aabb7,0x374f62,0x873c2b,0x496c89][2*i+j],false,PI/2);
      lamp(b,x,y+2.02,-.30,2.5,warm);
    }
  }
  b.label("04 / UP",5.83,-.40,3.33,1.46,.29,"#12191c","#f4a733");
  b.done();
  const cage=assembly(scene);
  cage.box(yellow,0,.075,0,4.8,.15,2.2);
  cage.box(steel,0,.044,1.114,4.78,.045,.035);
  for(let i=0;i<16;i++) cage.box(black,-2.29+i*.302,.086,1.107,.135,.136,.023,[0,0,-.40]);
  for(const x of [-2.29,2.29]) lamp(cage,x,.079,1.153,.30);
  const platen=assembly(cage.group); platen.box(steel,0,.20,0,4.6,.10,2);
  for(const z of [-.86,.86]) platen.box(brushed,0,.245,z,4.58,.019,.12);
  const tray=assembly(platen.group); tray.box(yellow,0,.275,0,4.8,.05,1.9);
  const car=vehicle(tray.group,0,.30,0,0xc9d9df,true,PI/2);
  const rack=rackLoad(car);
  tray.done(); platen.done(); cage.done();
  // The lines stay outside the full yawing tray. Rear limit from the
  // projected support is 3.1231 m; the near side never exceeds 1.714 m.
  for(const x of [-2.26,2.26]){
    const skid=assembly(cage.group,x,0,0);
    skid.box(steel,0,.075,-.55,.12,.148,5.24);
    for(const z of [-3.14,2.04]) skid.box(yellow,0,.128,z,.15,.21,.11);
    skid.done();
  }
  const hang=assembly(scene);
  for(const x of [-2.26,2.26]) for (const z of [-3.14,2.04]) {
    hang.box(brushed,x,.5,z,.023,1,.021);
    hang.box(dark,x+.047,.5,z,.021,1,.026);
  }
  hang.done();
  const gantry=assembly(scene);
  for(const x of [-2.27,2.27]){
    gantry.box(yellow,x,0,-.18,.264,.15,6.20);
    for(const z of [-3.14,2.04]) gantry.cylinder(black,x,-.010,z,.168,.118,.168,[PI/2,0,0]);
  }
  gantry.box(yellow,0,0,0,4.56,.15,.28);
  gantry.done();
  return (f,t)=>{
    const x=X+4*t, y=Y+6*t;
    cage.group.position.set(x,y,Z);
    platen.group.rotation.y=20*PI/180*Math.sin(TAU*t);
    tray.group.position.z=-1.5*smooth((t-.62)/.38);
    rack.visible=f.height>1450; rack.scale.y=(f.height-1450)/1000;
    hang.group.position.set(x,y+.15,Z); hang.group.scale.y=8.47-6*t-.15;
    gantry.group.position.set(x,Y+8.485,Z);
  };
}
function turnRig(scene){
  const b=assembly(scene,-15,3,-.7);
  b.box(black,0,-1.91,0,7.32,3.28,7.32);
  b.box(steel,0,-.18,0,7.14,.27,7.14);
  for(let k=0;k<8;k++) b.box(dark,0,-.04,-3.15+k*.90,7,.016,.02);
  for(const s of [-1,1]) for(const t of [-1,1]) for(let j=0;j<5;j++) b.box(yellow,s*(2.46+j*.197),-.033,t*2.99,.094,.02,.57,[0,s*t*.58,0]);
  b.round(black,0,-.072,0,5.73,.048,5.73);
  for(const s of [-1,1]){
    b.box(dark,s*3.55,.52,0,.10,1.2,7.16);
    b.box(brushed,s*3.55,1.12,0,.135,.035,7.20);
    b.box(steel,0,.05,s*3.55,7,.12,.10);
    for(let i=0;i<6;i++) b.box(black,s*3.55,1.37,i*1.36-3.4,.095,1.27,.082);
    b.lit(ice,s*3.55,2.18,0,.08,.05,7.1);
    b.lit(ice,0,2.18,s*3.55,7.1,.05,.08);
  }
  for(let k=0;k<48;k++){
    const theta=k/48*TAU;
    b.lit(k%4?0x7193a2:warm,2.784*Math.sin(theta),-.031,2.784*Math.cos(theta),k%4?.059:.155,.014,.055,[0,theta,0]);
  }
  b.label("01   /   INTAKE",0,0,3.625,2.85,.29,"#192528","#ffb748");
  b.done();
  const d=assembly(b.group);
  d.round(0x59727c,0,-.082,0,5.5,.164,5.5);
  for(const s of [-1,1]) {
    d.box(black,0,.004,.762*s,4.91,.008,.31);
    d.box(yellow,0,.009,1.08*s,4.90,.015,.05);
  }
  d.box(yellow,0,.008,0,5.49,.013,.035);
  const rack=rackLoad(vehicle(d.group,0,0,0,0xf2a22e,true,PI/2)); d.done();
  return (f,t)=>{
    d.group.rotation.y=TAU*t; rack.visible=f.height>1450; rack.scale.y=(f.height-1450)/1000;
  };
}
function pitRig(scene){
  const root=assembly(scene,-7.78,-1.25,.12);
  root.box(steel,0,-.084,0,3.42,.17,5.36);
  root.box(black,0,2.01,-2.75,3.15,6.82,.28);
  root.box(black,0,.14,2.7,3.15,.28,.20);
  for(const s of [-1,1]) {
    root.box(dark,s*1.51,1.88,-2.63,.122,5.95,.15);
    root.lit(amber,s*1.51,2.54,-2.49,.05,3.2,.035);
    root.box(steel,s*1.57,.27,0,.13,.36,5.21);
    for(const y of [1.25,4.25]) root.box(yellow,s*1.54,y,-2.58,.21,.08,.32);
  }
  root.done();
  const deck=assembly(root.group);
  deck.box(steel,0,-.075,0,2.72,.15,5);
  deck.box(yellow,0,-.078,2.502,2.71,.135,.016);
  for(let i=0;i<12;i++) deck.box(black,-1.265+.23*i,-.078,2.514,.087,.137,.011,[0,0,.5]);
  const rack=rackLoad(vehicle(deck.group,0,0,0,0xb8d3e1,true));
  deck.done();
  const arms=[];
  for(const x of [-.93,.93]) for(let level=0;level<2;level++) for(const rising of [false,true]) {
    const a=assembly(root.group);
    a.box(rising?yellow:brushed,0,0,0,.108,.09,2.5);
    for(const t of [-1,0,1]) {
      a.cylinder(black,0,0,t*1.25,.156,.135,.156,[0,0,PI/2]);
      a.cylinder(brushed,0,0,t*1.25,.077,.16,.077,[0,0,PI/2]);
    }
    arms.push({g:a.done(),level,rising,x});
  }
  const fx=scissor({height:1450});
  // Show the ram eye at 1,100 mm on the first rising arm. In the pit
  // profile, the ram origin is the left fixed pin, 100 mm above datum.
  const rams=[-.77,.77].map(x=>{
    const unit=assembly(root.group,x,.1+fx.drive.base[1]/1000,-1.25+fx.drive.base[0]/1000);
    unit.cylinder(brushed,0,0,0,.16,.29,.16,[0,0,PI/2]);
    unit.cylinder(yellow,0,0,.26,.113,.52,.113,[PI/2,0,0]);
    unit.cylinder(black,0,0,.50,.137,.067,.137,[PI/2,0,0]);
    const rod=assembly(unit.group);
    rod.cylinder(brushed,0,0,.5,.068,1,.068,[PI/2,0,0]);
    const eye=assembly(unit.group);
    eye.cylinder(brushed,0,0,0,.115,.42,.115,[0,0,PI/2]);
    return {unit:unit.done(),eye:eye.done(),rod:rod.done()};
  });
  return (f,t)=>{
    const ang=lerp(fx.raised,fx.stop,t)*PI/180,rise=2.5*Math.sin(ang),span=2.5*Math.cos(ang);
    for(const {g,level,rising,x} of arms) {
      g.position.set(x+(rising?.055:-.055),.1+(level+.5)*rise,-1.25+span/2);
      g.rotation.x=rising?-ang:ang;
    }
    for(const {unit,eye,rod} of rams) {
      const dx=1.1*Math.cos(ang)-1.8, dz=1.1*Math.sin(ang)+.04;
      unit.rotation.x=-Math.atan2(dz,dx);
      eye.position.z=rod.scale.z=Math.hypot(dx,dz);
    }
    deck.group.position.y=.25+2*rise;
    rack.visible=f.height>1450; rack.scale.y=(f.height-1450)/1000;
  };
}
function valetRig(scene){
  const b=assembly(scene,-21.25,0,9.3);
  b.box(0x192637,0,-.83,0,9.69,.92,6.06);
  b.box(steel,0,2,-2.95,9.65,4.55,.22);
  for(const x of [-4.47,.03,4.47]) portal(b,x,-.23,-2.72,4.54);
  b.box(steel,0,-.26,0,9.56,.27,5.97);
  for(const x of [-2.30,2.30]){
    const two=x<0;
    for(const dx of [-1.42,1.42]) for(const z of two?[0]:[-2.22,2.22]) {
      portal(b,x+dx,-.15,z,4.31);
      b.cylinder(brushed,x+dx*.89,1.96,z,.075,4.12,.075);
      b.box(0x91adc1,x+dx*.93,1.99,z+.165,.034,4.10,.044);
      for(let j=0;j<10;j++) b.box(steel,x+dx, .24+j*.321,z+.13,.107,.05,.018);
      b.cylinder(yellow,x+dx,3.97,z,.22,.21,.22,[PI/2,0,0]);
    }
    for(const z of [-2.22,2.22]) if(!two) {
      b.box(steel,x,4.13,z,3,.13,.14);
      b.cylinder(brushed,x,4.03,z+.104,.026,2.86,.026,[0,0,PI/2]);
      b.cylinder(yellow,x,4.10,z+.096,.042,2.83,.042,[0,0,PI/2]);
    }
    b.box(dark,x,2.04,-2.82,4.56,4.47,.145);
    b.label(two?"05  /  STACK":"06  /  SYNC",x,3.93,-2.73,3,.42);
    lamp(b,x,3.53,-2.72,2.6);
  }
  b.done();
  const lifts=[-2.30,2.30].map(x=>{
    const d=assembly(b.group,x);
    pallet(d,0,0,yellow); vehicle(d.group,0,0,0,x<0?0xcedeec:0xc67143,true);
    for(const dx of [-1,1]) {
      d.box(yellow,dx*1.14,-.09,0,.12,.22,4.94);
      for(const z of x<0?[0]:[-2.22,2.22]) d.box(dark,dx*1.335,.12,z,.414,.48,.34);
    }
    return d.done();
  });
  return (f,t)=>{
    lifts[0].position.y=1.9*t;
    lifts[1].position.y=(1.9+.0015)*t;
    lifts[1].rotation.z=Math.atan((trim[1]-trim[0])*t/2.84);
    lifts[1].rotation.x=-Math.atan((trim[3]-trim[0])*t/4.44);
  };
}

function yard(scene) {
  // Seeded background: camera, weather and lights are repeatable in a replay.
  let seed=181;
  const next=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const sky=texture(1600,800,c=>{
    const g=c.createLinearGradient(0,0,0,800);
    for(const [k,v] of [[0,"#061120"],[.26,"#183856"],[.60,"#957059"],[.72,"#2e454d"],[1,"#192b33"]]) g.addColorStop(k,v);
    c.fillStyle=g; c.fillRect(0,0,1600,800);
    for(let i=0;i<420;i++){
      c.fillStyle="rgba(189,222,241,"+next()*.72+")";
      c.fillRect(next()*1600,next()*360,next()*1.8,next()*1.8);
    }
    for(let i=0;i<120;i++){
      c.fillStyle="rgba(176,204,233,"+next()*.05+")";
      c.fillRect(next()*1600-180,180+next()*214,42+next()*600,.3+next()*4.5);
    }
  });
  scene.background=sky;
  scene.fog=new T.FogExp2(0x192d41,.017);
  const skyline=assembly(scene);
  for(let tier=0;tier<2;tier++) for(let i=0;i<28;i++){
    const x=-77+i*5.87+next()*1.33, h=(tier===0?4.1:7.1)+next()*(tier===0?8:21),
      z=(tier===0?-22:-39)-next()*6, w=3.45+next()*3.25;
    skyline.box(tier?0x0b1423:0x142839,x,h/2-1.7,z,w,h,6);
    skyline.box(0x1a2a35,x,h-1.30,z-.4,w*.67,.88,3.2);
    for(let j=0;j<h-2;j+=1.28) for(let k=-w/2+.46;k<w/2-.1;k+=.92) {
      const a=next();
      if(a<.38) continue;
      skyline.lit(a>.91?0xffad4c:a>.8?0x8eb9ce:0x334966,x+k,j+.36,z+3.03,.54,.34,.045);
    }
    if(next()<.38) {
      skyline.cylinder(black,x,h-.26,z,.08,3,.08);
      skyline.lit(0xff5a3e,x,h+1.23,z,.11,.13,.1);
    }
  }
  for(let k=0;k<3;k++) {
    const z=-13-k*.24;
    skyline.cylinder(dark,0,1.29+k*.42,z,.28,55,.28,[0,0,PI/2]);
    for(let i=-24;i<=24;i+=4) skyline.cylinder(steel,i,1.29+k*.42,z,.365,.08,.365,[0,0,PI/2]);
  }
  for(let x=-24;x<=24;x+=4) {
    skyline.box(steel,x,.60,-13,.23,2,.86);
    if(x%8===0){
      skyline.cylinder(black,x,4.18,-12,.115,11.2,.115);
      skyline.box(black,x,9.71,-11.34,.108,.19,1.48);
      lamp(skyline,x,9.6,-10.58,.89);
      skyline.flare(x,9.54,-10.42,5,0xffb557,.33);
    }
  }
  skyline.box(0x121f2a,0,-1.01,0,11.5,1.24,6.1);
  skyline.box(0x263944,9.32,-1,-6.50,10.9,1.24,7.04);
  for(let i=0;i<40;i++) skyline.box(i%2?steel:dark,-5.05+i*.26,-.704,3.05,.17,.48,.12);
  skyline.box(0x0b1f2c,0,-.45,2.94,11.6,.21,.34);
  skyline.lit(0x7399ab,0,-.50,3.129,10.85,.024,.014);
  for(const x of [-5.8,5.8]) for(let k=0;k<16;k++)
    skyline.box(yellow,x,-1.228,k*1.25,.10,.015,.65);
  for(let k=0;k<62;k++) skyline.box(0x3b4a54,k*1.07-33,-1.236,0,.018,.01,44);
  for(let k=0;k<26;k++) skyline.box(0x283a47,0,-1.236,k*2.14-20,65,.01,.022);
  skyline.done();
  const ground=texture(1024,1024,c=>{
    c.fillStyle="#182937"; c.fillRect(0,0,1024,1024);
    for(let i=0;i<21000;i++){
      c.fillStyle=next()>.25?"rgba(106,160,184,.062)":"rgba(3,12,17,.29)";
      c.fillRect(next()*1024,next()*1024,next()*21,next()*2.4);
    }
  }); ground.wrapS=ground.wrapT=T.RepeatWrapping;
  ground.repeat.set(4,4);
  const floor=new T.Mesh(new T.PlaneGeometry(90,90),new T.MeshPhongMaterial({map:ground,specular:0x60728a,shininess:28}));
  floor.rotation.x=-PI/2; floor.position.y=-1.246; scene.add(floor);
  const pool=texture(256,256,c=>{
    const g=c.createRadialGradient(128,128,0,128,128,128);
    g.addColorStop(0,"rgba(255,255,255,.72)");g.addColorStop(.32,"rgba(255,255,255,.30)");g.addColorStop(1,"rgba(255,255,255,0)");
    c.fillStyle=g;c.fillRect(0,0,256,256);
    c.globalCompositeOperation="destination-out";
    for(let k=0;k<260;k++){
      c.fillStyle="rgba(0,0,0,"+next()*.64+")";
      c.fillRect(next()*256,next()*256,next()*124,next()*1.15);
    }
  });
  for(const [x,z,col,w,h] of [[3.87,4.86,amber,3.5,5],[-3.42,4.1,ice,3,6],[10.4,-.93,amber,5,8],[-8,3.68,0x96bed7,4,5]]) {
    const light=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:col,map:pool,transparent:true,opacity:.33,blending:T.AdditiveBlending,depthWrite:false}));
    light.position.set(x,-1.222,z); light.rotation.x=-PI/2; scene.add(light);
  }
}
function lighting(scene) {
  const sun=new T.DirectionalLight(0xc8ecff,1.84);
  sun.position.set(-9,13,6);
  const rim=new T.DirectionalLight(0xffaf61,2.28); rim.position.set(6,5,-9);
  const ambient=new T.HemisphereLight(0x8ec2ee,0x506479,1.12);
  const hot=new T.PointLight(0xffaa41,24,8,1.68); hot.position.set(2.90,6.48,3.87);
  const warmRig=new T.PointLight(0xffad46,62,11,1.54); warmRig.position.set(10.47,11,-4.65);
  const cool=new T.PointLight(0x79c8ef,11,7,1.6); cool.position.set(-2.84,3.83,3.19);
  const street=new T.PointLight(0xffaa4e,24,7.5,1.67); street.position.set(-6.24,4.84,3.25);
  const valet=new T.PointLight(0xffb451,31,8,1.53); valet.position.set(-19.85,3.56,13.19);
  scene.add(sun,rim,ambient,hot,warmRig,cool,street,valet);
}
const cameras={
  grid: {at:[3.68,6.2,-1.65],eye:[11.76,11.6,25.78],fov:36},
  pickup:{at:[1.98,6.12,.15],eye:[5.91,7.85,9.55],fov:36},
  entry:{at:[-15,3.62,-.7],eye:[-11.45,12.72,8.46],fov:38},
  pit:{at:[-7.7,1.91,.25],eye:[-16.96,4.25,7.79],fov:36},
  valet:{at:[-21.25,1.98,9.28],eye:[-17.15,5.82,21.38],fov:34},
  robot:{at:[9.51,9.41,-6.50],eye:[15.1,12.20,8.19],fov:41},
};
export function makeStage(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance",preserveDrawingBuffer:true});
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(34,1,.075,175);
  renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio||1));
  yard(scene); lighting(scene);
  const grid=gridRig(scene), tower=towerRig(scene), entryFixture=new T.Group();
  scene.add(entryFixture);
  const table=turnRig(entryFixture), pit=pitRig(scene), valet=valetRig(scene);
  const temp=V(0,0,0);
  function project(x,y,z){
    const p=temp.set(x,y,z).project(camera);
    return {x:50+50*p.x,y:50-50*p.y};
  }
  function draw(f,t,opts={}){
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(w < 2 || h < 2) return;
    if(w!==canvas._w || h!==canvas._h) {
      renderer.setSize(w,h,false); canvas._w=w; canvas._h=h;
    }
    const key=opts.view||"grid";
    const view=cameras[key], zoom=opts.zoom??1, ease=opts.push||0;
    const at=V(...view.at).lerp(V(...cameras.pickup.at),ease);
    const eye=V(...view.eye).lerp(V(...cameras.pickup.eye),ease);
    camera.aspect=w/h;
    const offset=eye.sub(at);
    const sph=new T.Spherical().setFromVector3(offset);
    sph.theta+=opts.yaw||0;
    sph.phi=Math.min(PI*.49,Math.max(PI*.12,sph.phi+(opts.pitch||0)));
    const widthFit=key==="grid"?1.47:key==="valet"?1.48:1.29;
    sph.radius*=Math.max(1,widthFit/camera.aspect)/zoom;
    camera.position.copy(at).add(offset.setFromSpherical(sph));
    camera.lookAt(at); camera.fov=lerp(view.fov,cameras.pickup.fov,ease);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const a=grid(f,t,opts.envelope,opts.hit,camera);
    entryFixture.visible=key!=="pit"; // Section camera removes the near-side intake.
    tower(f,opts.towerT??t); table(f,t); pit(f,t); valet(f,t);
    renderer.render(scene,camera);
    return {aim:project(a.x,a.y+f.height/1000,0), beam:project(2.6,7.208,0), calls:renderer.info.render.calls};
  }
  return {draw};
}
