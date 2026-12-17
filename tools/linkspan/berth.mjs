// SPDX-License-Identifier: Apache-2.0
// Tideglass | The Linkspan. Right-handed drawing coordinates, in metres:
// +X off the quay, +Y starboard on screen-facing side, +Z up. The graphics
// do not solve anything; the witness reader is independent of THREE.
import * as T from "three";
import {bays} from "./linkspan-witness.mjs";
const palette={
  black:0x0a1721,dark:0x142a38,navy:0x204559,blue:0x34667c,steel:0x6190a0,edge:0x8eafad,
  pale:0xdcd8be,ivory:0xffefc7,brass:0xe09438,orange:0xbd4e19,rust:0x843126,
  char:0x303d43,glass:0x153743,amber:0xffce6a,cyan:0x85e8de,hot:0xff5638
};
const {black,dark,navy,blue,steel,edge,pale,ivory,brass,orange,rust,char,glass,amber,cyan,hot}=palette;
const pi=Math.PI,R=pi/180,V=(...a)=>new T.Vector3(...a);
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const smooth=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t));
export function createBerth(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance",preserveDrawingBuffer:true});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.035,285);
  scene.background=new T.Color(0x15344b);
  scene.fog=new T.FogExp2(0x17364d,.011);
  camera.up.set(0,0,1);
  const hemi=new T.HemisphereLight(0xcce8ff,0x536477,1.32);hemi.position.set(0,0,25);scene.add(hemi);
  function sun(c,i,x,y,z){const s=new T.DirectionalLight(c,i);s.position.set(x,y,z);scene.add(s)}
  sun(0xbcdeff,1.5,-8,10,17);sun(0xffab55,2.1,8,-12,7);
  const group=(p=scene,x=0,y=0,z=0)=>{const g=new T.Group();p.add(g);g.position.set(x,y,z);return g};
  const fixed=group(),ferry=group(),ramp=group(),lip=group(),lift=group(),tunnel=group(),nose=group(tunnel),pivot=group(ferry),freight=group(fixed,-15,-10,.60);
  // Bake static primitives in their own moving frame. One draw call per
  // material family per frame, rather than thousands of draw calls per bolt.
  const mat=new T.MeshPhongMaterial({vertexColors:true,specular:0x355368,shininess:22,side:T.DoubleSide});
  const lit=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const unitBox=new T.BoxGeometry(),unitRound=new T.CylinderGeometry(1,1,1,14).rotateX(pi/2);
  const store=new Map();
  function part(p,geo,c,x,y,z,a,b,d,q,light=false){
    if(!store.has(p))store.set(p,new Map());
    const m=light?lit:mat,bucket=store.get(p);
    if(!bucket.has(m))bucket.set(m,{pos:[],norm:[],color:[],idx:[]});
    const {pos,norm,color,idx}=bucket.get(m),t=new T.Matrix4().compose(V(x,y,z),q||new T.Quaternion(),V(a,b,d)),nm=new T.Matrix3().getNormalMatrix(t);
    const {position,normal}=geo.attributes,shade=new T.Color(c),offset=pos.length/3,v=V(0,0,0);
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(t);pos.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i).applyMatrix3(nm).normalize();norm.push(v.x,v.y,v.z);
      color.push(shade.r,shade.g,shade.b);
    }
    if(geo.index)for(const index of geo.index.array)idx.push(offset+index);
    else for(let i=0;i<position.count;i++)idx.push(offset+i);
  }
  function bake(){
    for(const [parent,mm] of store)for(const [material,{pos,norm,color,idx}] of mm){
      const b=new T.BufferGeometry();
      for(const [key,a] of [["position",pos],["normal",norm],["color",color]])b.setAttribute(key,new T.Float32BufferAttribute(a,3));
      b.setIndex(idx);parent.add(new T.Mesh(b,material));
    }
    store.clear();
  }
  const rotate=(x,y,z)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z));
  const cube=(p,c,x,y,z,a,b,d,bright=false,q=null)=>part(p,unitBox,c,x,y,z,a,b,d,q,bright);
  const cyl=(p,c,x,y,z,r,l,axis=2,bright=false)=>part(p,unitRound,c,x,y,z,r,r,l,axis===0?rotate(0,pi/2,0):axis===1?rotate(pi/2,0,0):null,bright);
  function strut(p,c,from,to,r=.05,round=false){
    const a=V(...from),b=V(...to),diff=b.clone().sub(a),l=diff.length(),mid=a.lerp(b,.5);
    const q=new T.Quaternion().setFromUnitVectors(V(0,0,1),diff.normalize());
    part(p,round?unitRound:unitBox,c,mid.x,mid.y,mid.z,r,r,l,q);
  }
  function texture(w,h,fn){
    const t=document.createElement("canvas");t.width=w;t.height=h;fn(t.getContext("2d"),w,h);
    const tex=new T.CanvasTexture(t);tex.colorSpace=T.SRGBColorSpace;return tex;
  }
  const flare=texture(128,128,ctx=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64);
    for(const [v,a] of [[0,1],[.08,.77],[.18,.32],[.45,.089],[1,0]])g.addColorStop(v,"rgba(255,255,255,"+a+")");
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  });
  const sprites=new Map();
  function glow(p,c,x,y,z,scale=1){
    if(!sprites.has(c))sprites.set(c,new T.SpriteMaterial({color:c,map:flare,depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
    const lamp=new T.Sprite(sprites.get(c));lamp.position.set(x,y,z);lamp.scale.set(scale,scale,1);p.add(lamp);return lamp;
  }
  function paint(p,text,x,y,z,w,h,color="#fbdf9d",side="y"){
    const tex=texture(1024,192,(ctx,W,H)=>{
      ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="900 149px Arial,sans-serif";
      ctx.fillText(text,W*.5,H*.51,W*.965);
    });
    const l=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
    l.position.set(x,y,z);l.rotation.set(pi/2,side==="y"?pi:pi/2,0,"XYZ");p.add(l);
  }
  function rail(p,c,x0,x1,y,z,n,h=.68){
    for(let i=0;i<=n;i++)cyl(p,c,lerp(x0,x1,i/n),y,z+h/2,.024,h);
    for(let dz of [h,.51*h])cube(p,c,(x0+x1)/2,y,z+dz,x1-x0,.035,.035);
  }
  function lamp(p,x,y,z,h=5){
    cyl(p,black,x,y,z+h/2,.065,h);
    cyl(p,steel,x,y,z+h*.75,.07,h*.4);
    cube(p,navy,x,y,z+h,.25,.46,.12);cube(p,amber,x,y,z+h-.068,.20,.36,.05,true);
    glow(p,0xffab36,x,y,z+h-.14,2.55);
  }
  function bolt(p,x,y,z,r=.11){
    cyl(p,black,x,y,z,r*1.23,.11,1);cyl(p,edge,x,y+.06,z,r,.06,1);cyl(p,brass,x,y+.097,z,r*.55,.04,1);
  }
  // Night horizon and rippling harbour. Every shader clock is supplied from
  // the same animation frame; no network textures, timers or random seed.
  const sky=new T.Mesh(new T.SphereGeometry(211,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:"varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:`varying vec3 v;
      void main(){
        vec3 d=normalize(v);float k=smoothstep(-.05,.23,d.z);
        vec3 col=mix(vec3(.19,.36,.435),vec3(.026,.067,.15),k);
        float moon=length(d-normalize(vec3(.32,-1.,.14)));
        col+=vec3(.28,.47,.54)*exp(-moon*12.)+vec3(.9,.9,.7)*(1.-smoothstep(.021,.022,moon));
        gl_FragColor=vec4(col,1.);
      }`
  }));scene.add(sky);
  const sea=new T.Mesh(new T.PlaneGeometry(310,310),new T.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:"varying vec3 v;void main(){v=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}",
    fragmentShader:`varying vec3 v;
      uniform float time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*4375.56);}
      float noise(vec2 p){vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(a),hash(a+vec2(1.,0.)),u.x),mix(hash(a+vec2(0.,1.)),hash(a+vec2(1.)),u.x),u.y);}
      float glint(vec2 st,float source,float strength){return strength*exp(-abs(st.x-source)*1.62)*smoothstep(0.,14.,st.y+8.);}
      void main(){
        vec2 uv=v.xy;float t=time;
        float wave=noise(uv*vec2(.75,5.)+t*vec2(.19,.50))*.62+noise(uv*vec2(2.1,14.)+t*vec2(.2,-.7))*.38;
        vec2 st=uv+vec2((wave-.5)*3.6,0.);
        float blue=glint(st,32.,.9)+glint(st,4.,.66)+glint(st,10.,.39);
        float gold=glint(st,21.7,1.)+glint(st,19.,.6)+glint(st,-.4,1.)+glint(st,13.5,.8)+glint(st,28.,.8);
        vec3 col=vec3(.017,.069,.112)+vec3(.033,.124,.159)*wave;
        float light=smoothstep(.39,.82,wave);
        col+=(blue*vec3(.28,.56,.67)+gold*vec3(1.,.63,.23))*light;
        float hull=smoothstep(0.,1.6,max(20.8-uv.x,abs(uv.y)-5.3));
        col*=mix(.34,1.,hull);
        float ripple=smoothstep(.71,.84,wave);
        col+=vec3(.17,.35,.34)*ripple;
        float fog=smoothstep(30.,110.,length(cameraPosition-v));
        gl_FragColor=vec4(mix(col,vec3(.146,.30,.38),fog),1.);
      }`
  }));scene.add(sea);
  let seed=179;
  const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  for(let i=0;i<76;i++){
    const x=i*2.1-65,h=1+rand()*5;
    cube(fixed,0x1d3446,x,-55-rand()*4,h/2-2,2.75,6,h+3.5);
    if(i%3===0)cube(fixed,amber,x,-50,h-.8,.11,.07,.11,true);
  }
  for(const x of [-21,5,33,56]){
    const y=-45;
    for(const side of [-1,1])strut(fixed,navy,[x+side*2,y,-2],[x,y,11],.35);
    cube(fixed,dark,x,y,7,1.4,1.4,14);cube(fixed,blue,x,y,12,15,.45,.56);
    strut(fixed,dark,[x-7,y,12],[x,y,16],.2);strut(fixed,dark,[x+7,y,12],[x,y,16],.2);
    cube(fixed,hot,x,y,16,.18,.18,.18,true);glow(fixed,hot,x,y,16,1.4);
  }
  // Quay piles, shore road and rail-mounted access rotunda.
  cube(fixed,char,-16,-4,-.01,32,26,1.22);
  cube(fixed,navy,3.95,-11.5,-.06,8.3,4.5,1.32);
  for(const x of [-1,2.4,5.3,7.7])for(const y of [-13,-10])cyl(fixed,dark,x,y,-2.8,.34,6.8);
  for(let y=-16;y<10;y+=2.2){
    cyl(fixed,navy,-.28,y,-2.8,.31,6.8);
    cube(fixed,black,.055,y,-1.35,.18,.7,3.3);
    cube(fixed,brass,.16,y,-.12,.04,.7,.19);
  }
  for(let x=-13;x<=-1;x+=2)cube(fixed,ivory,x,0,.61,1,.085,.012);
  for(let y of [-1.95,1.95])cube(fixed,pale,-7,y,.61,14,.07,.014);
  for(let y of [4,8,-6,-14])lamp(fixed,-.75,y,.6,5.5);
  for(let y of [-12.7,-10.3])cube(fixed,edge,4.1,y,.71,8,.13,.21);
  for(let i=0;i<7;i++)cube(fixed,navy,i*1.12+.4,-11.5,.625,.13,3.2,.09);
  for(const y of [-1,1])for(const x of [-1,1])cyl(lift,black,x*.6,y*1.18,-.3,.25,.13,1);
  cyl(lift,navy,0,0,-.15,1.56,.55);cyl(lift,brass,0,0,.14,1.39,.11);
  cyl(lift,blue,0,0,1.10,1.25,1.9);cyl(lift,glass,0,0,1.48,1.3,.68);
  cyl(lift,edge,0,0,2.07,1.38,.18);cyl(lift,black,0,0,2.25,.9,.18);
  const shaft=group();cyl(shaft,steel,0,0,.5,.68,1);
  for(let side of [-1,1])cyl(shaft,orange,0,side*.75,.5,.095,1);
  function cabin(p,l,w,outer){
    cube(p,outer?blue:steel,l/2,0,-.13,l,w,.26);
    cube(p,outer?pale:edge,l/2,0,2.13,l,w,.19);
    for(const side of [-1,1]){
      const y=side*(w/2-.055);
      cube(p,outer?navy:blue,l/2,y,.51,l,.085,1.04);
      cube(p,outer?glass:dark,l/2,y,1.5,l,.07,1);
      cube(p,outer?cyan:amber,l/2,y+side*.048,1.72,l,.025,.045,true);
      cube(p,brass,l/2,y+side*.058,.71,l,.03,.085);
      for(let i=0;i<=8;i++)cube(p,pale,l*i/8,y,1.51,.064,.135,1.1);
    }
    for(let x of [0,l]){
      for(let y of [-w/2,w/2])cube(p,outer?brass:pale,x,y,1.0,.17,.13,2.5);
      cube(p,navy,x,0,2.26,.17,w+.13,.08);
    }
  }
  cabin(tunnel,10.2,1.99,true);cabin(nose,9.5,1.68,false);
  cube(nose,brass,9.4,0,1.08,.18,1.92,2.47);glow(nose,amber,9.3,.92,2.23,1.4);
  // 20 m articulated shore span. Bottom of the landing lip is the bearing plane.
  cube(ramp,navy,10,0,-.29,20,4.55,.54);
  cube(ramp,char,10,0,-.044,20,4.21,.088);
  for(let i=0;i<10;i++){
    cube(ramp,pale,1+2*i,0,.006,.9,.064,.012);
    cube(ramp,dark,2*i+.025,0,.006,.025,4.15,.012);
  }
  for(let y of [-1.87,1.87])cube(ramp,brass,10,y,.007,19.95,.078,.013);
  for(let side of [-1,1]){
    const y=2.27*side;
    cube(ramp,brass,10,y,.077,20,.19,.21);
    cube(ramp,steel,10,y,-.57,20,.19,.135);
    cube(ramp,brass,10,y,1.18,20,.15,.14);
    for(let i=0;i<=10;i++){
      cube(ramp,orange,2*i,y,.407,.14,.16,1.7);
      if(i<10)strut(ramp,steel,[2*i,y,i%2?.1:1.16],[2*i+2,y,i%2?1.16:.1],.115);
      if(i%2===0){
        cube(ramp,navy,2*i,y,1.33,.2,.2,.15);
        cube(ramp,amber,2*i,y,1.435,.17,.17,.084,true);
        glow(ramp,0xffa83b,2*i,y,1.47,.92);
      }
      if(side===1)bolt(ramp,2*i,y+.08,-.175,.086);
    }
    for(let x of [0,19.9])bolt(ramp,x,y+.07*side,.03,.23);
  }
  cube(lip,brass,.75,0,.06,1.5,4.2,.12);
  for(let i=0;i<13;i++){
    cube(lip,dark,1.30,-1.88+i*.31,.121,.32,.135,.002,false,rotate(0,0,pi/5));
    cube(lip,black,.53,-1.88+i*.31,.123,.74,.019,.006);
  }
  for(let y of [-1.82,-.9,0,.9,1.82])cyl(lip,steel,0,y,0,.091,.42,1);
  // Ferry at the berth. The stub deck begins exactly at x=21.0.
  cube(ferry,black,33,0,-2.2,24,11,4.15);
  cube(ferry,rust,33,0,-1.36,24.02,11.03,.47);
  cube(ferry,blue,33,0,-.48,24.04,11.06,.62);
  cube(ferry,edge,33,0,-.09,24,11,.18);
  cube(ferry,char,33,0,.004,23.98,4.28,.008);
  for(let x=22.4;x<44;x+=2)cube(ferry,pale,x,0,.012,.87,.076,.01);
  for(let side of [-1,1]){
    const y=4.12*side;
    cube(ferry,navy,32.9,y,1.92,23.8,2.76,3.84);
    cube(ferry,brass,33,side*5.51,3.54,23.95,.04,.18);
    cube(ferry,pale,33,side*5.51,3.24,23.95,.035,.05);
    for(let i=0;i<14;i++){
      const x=22+i*1.65;
      cube(ferry,black,x,side*5.519,2.51,1.15,.04,.61);
      cube(ferry,i%4===1?glass:i%3===0?amber:cyan,x,side*5.55,2.52,.95,.03,.39,i%4!==1);
      cube(ferry,dark,x,side*5.57,2.52,.046,.02,.41);
      cube(ferry,dark,x,side*5.55,.38,.09,.14,.74);
    }
    cube(ferry,blue,21.03,y,1.88,.13,2.74,3.76);
    for(let i=-1;i<=1;i++){
      cube(ferry,black,20.947,y+i*.68,2.6,.06,.56,.65);
      cube(ferry,i===1?cyan:amber,20.91,y+i*.68,2.6,.022,.41,.47,true);
    }
    const z=3.7;
    cube(ferry,pale,21.08,side*2.74,1.87,.23,.13,z);
    cube(ferry,amber,21.02,side*2.74,1.87,.135,.15,2.87,true);
    for(let j=0;j<4;j++)cube(ferry,orange,20.932,side*2.74,1+j*.54,.052,.155,.18);
    rail(ferry,pale,23.3,44.5,side*5.36,4.1,15);
    for(let x of [21.7,28,35,42]){
      cube(ferry,amber,x,side*5.575,3.61,.24,.055,.085,true);glow(ferry,0xffac4e,x,side*5.65,3.6,1.75);
    }
  }
  cube(ferry,blue,33,0,3.973,24,11,.254);
  cube(ferry,pale,27.2,0,5.25,11.4,8,2.3);
  cube(ferry,navy,27.2,0,5.55,11.5,8.05,1.06);
  for(const side of [-1,1])for(let i=0;i<9;i++)cube(ferry,i%3?amber:cyan,22.32+i*1.22,side*4.04,5.53,.92,.065,.58,true);
  cube(ferry,pale,27.2,0,6.48,11.95,8.69,.20);
  cube(ferry,blue,21.92,-4.6,5.19,1.69,1.82,2.18);
  cube(ferry,amber,21.67,-5.525,5.16,1.24,.025,2.12,true);
  cube(ferry,dark,30.9,0,7.19,4.42,6.95,1.32);
  for(let i=0;i<7;i++)cube(ferry,i%2?amber:cyan,28.66,-2.77+i*.92,7.32,.05,.71,.59,true);
  for(const side of [-1,1])for(let i=0;i<4;i++)cube(ferry,i===1?cyan:amber,29.3+i*1.04,side*3.50,7.32,.8,.05,.59,true);
  cube(ferry,pale,30.9,0,7.98,4.9,7.66,.22);
  for(let x of [33.8,35.8]){
    cyl(ferry,rust,x,0,6.1,.68,3.85);cyl(ferry,brass,x,0,7.33,.7,.4);cyl(ferry,dark,x,0,7.95,.72,.76);
  }
  cyl(ferry,edge,30,0,9.6,.08,3.15);
  cube(ferry,pale,30,0,10.17,.13,2.4,.11);glow(ferry,hot,30,0,11.21,1.3);
  cube(ferry,hot,30,0,11.21,.12,.12,.13,true);
  paint(ferry,"T I D E G L A S S",27.45,5.60,1.34,8.5,.79);
  paint(ferry,"179",20.941,4.12,1.08,1.5,.7,"#ffc476","x");
  for(let i=0;i<3;i++){
    cube(ferry,navy,37.2+2.3*i,0,4.56,1.89,8,.94);
    cube(ferry,i===1?rust:orange,37.2+2.3*i,0,5.11,2,8,.2);
  }
  // Knuckle backing begins beyond the tested y extent; only the scarlet
  // 80 × 240 × 80 mm boss and 1,500 mm lip are the declared collision pair.
  cube(pivot,hot,0,1.95,.64,.08,.24,.08,true);
  cube(pivot,navy,0,2.22,.345,.20,.18,.69);
  cube(pivot,brass,0,2.23,.65,.24,.22,.14);
  cyl(pivot,steel,0,2.09,.64,.032,.071,1);
  bolt(pivot,0,2.34,.64,.064);
  const marker=glow(ferry,hot,21.32,1.95,.64,.89);
  // A screen-facing reticle marks the *actual* witness centre through steel.
  marker.material=marker.material.clone();marker.material.depthTest=false;marker.renderOrder=4;
  const ring=new T.Sprite(new T.SpriteMaterial({depthTest:false,depthWrite:false,transparent:true,
    map:texture(160,160,g=>{
      g.lineWidth=4;g.strokeStyle="#fef2d4";g.beginPath();g.arc(80,80,43,0,pi*2);g.stroke();
      g.lineWidth=6;g.strokeStyle="#f34522";g.translate(80,80);
      for(let i=0;i<4;i++){g.beginPath();g.moveTo(50,0);g.lineTo(75,0);g.stroke();g.rotate(pi/2)}
    })}));
  ring.scale.set(.382,.382,1);ring.renderOrder=5;ferry.add(ring);
  // Freight hall, cut back at the trailer axles to expose the restraint faces.
  cube(freight,navy,-3,5,2.95,5.94,15.6,8.2);
  cube(freight,steel,-2.64,5,7.11,6.82,16,.22);
  cube(freight,blue,-2.60,5,6.93,6.90,16,.20);
  paint(freight,"F R E I G H T    /    0 3",.003,5,6.39,6.7,.55,"#f1d49f","x");
  const docks=[];
  for(const [i,b] of bays.entries()){
    const p=group(freight,0,i*5,0),plate=group(p),tongue=group(p),bed=group(p),wheel=group(p),restraint=group(p),arm=group(restraint),support=group(p);
    docks.push({plate,tongue,bed,wheel,restraint,arm,support});
    cube(p,black,.04,0,3.36,.18,3.78,4.38);
    for(let k=0;k<14;k++)cube(p,k%2?navy:blue,.142,0,3.44+.15*k,.025,3.66,.13);
    cube(p,amber,.17,0,5.75,.09,2.6,.08,true);glow(p,0xffae4a,.3,0,5.72,2.18);
    for(let side of [-1,1]){
      cube(p,brass,.27,side*1.87,2.99,.17,.16,4.77);
      cube(p,dark,.6,side*1.15,.53,1.25,.29,1.06);
      cube(p,steel,.57,side*1.15,1.1,1.2,.26,.14);
      for(let n=0;n<6;n++)cube(p,pale,.373,side*1.875,1.40+.33*n,.049,.174,.143);
    }
    paint(p,"0"+(i+1),.20,0,4.47,1.51,.80,"#ffcb7d","x");
    cube(plate,blue,b.L/2,0,-.084,b.L,1.8,.168);
    cube(plate,steel,b.L/2,0,.004,b.L,1.76,.007);
    for(let y of [-.89,.89])cube(plate,brass,b.L/2,y,.013,b.L,.11,.028);
    for(let n=0;n<8;n++)cube(plate,navy,b.L*(n+.5)/8,0,.01,.018,1.55,.011);
    cube(tongue,brass,.5,0,.027,1,1.8,.054);
    for(let y of [-.8,-.4,0,.4,.8])cube(tongue,black,.60,y,.056,.60,.12,.003);
    if(i===0){
      for(let j=0;j<19;j++)cyl(plate,orange,.18,-.69+j*.076,-.205,.125,.056,1);
    }else if(i===1){
      cube(p,dark,1.6,0,.72,.78,1.4,.10);
      for(let j=0;j<5;j++)cube(support,j%2?navy:black,0,0,.10+j*.2,j%2?.59:.66,1.2,.20);
    }else{
      cyl(support,edge,0,0,.5,.064,1);cyl(support,rust,0,0,.26,.099,.52);
    }
    const edgeX=b.edge,tail=edgeX+4.95;
    cube(bed,dark,edgeX+2.5,0,-.126,5,2.3,.245);
    cube(bed,edge,edgeX+2.5,0,-.033,5,2.43,.066);
    cube(bed,navy,tail,0,1.07,.15,2.41,2.14);
    for(let side of [-1,1]){
      for(let k=0;k<8;k++)cube(bed,k%2?hot:ivory,edgeX+.4+k*.59,side*1.18,-.145,.45,.046,.086,true);
      for(let j=0;j<3;j++)cube(bed,edge,tail-1.05*j,side*1.15,1.07,.074,.074,2.14);
    }
    cube(bed,pale,tail-1,0,2.18,2.17,2.42,.12);
    for(let j=0;j<2;j++)for(let side of [-1,1]){
      const x=j*1.02-1.02;
      cyl(wheel,black,x,.938*side,.4,.4,.39,1);
      cyl(wheel,steel,x,1.143*side,.4,.222,.039,1);
      cyl(wheel,navy,x,1.168*side,.4,.092,.04,1);
    }
    if(i===0){
      cube(bed,orange,1.42,0,-.57,.084,1.95,.081);
      for(let side of [-1,1])cube(bed,orange,1.48,side*.78,-.381,.075,.064,.408);
      cube(p,black,1.1,0,.51,.094,.16,.91);
      cube(arm,brass,.16,0,-.091,.386,.14,.086);
      cube(arm,brass,.385,0,-.007,.073,.125,.215);
      cyl(arm,edge,0,0,0,.074,.18,1);
    }else if(i===1){
      cube(p,black,4.01,1,.016,.72,.42,.032);
      cube(arm,brass,.16,0,-.046,.32,.36,.08);
      cube(arm,orange,.32,0,-.055,.074,.41,.11);
    }
  }
  bake();
  const amberBay=new T.PointLight(0xffb35d,2.8,2.9,1.3);amberBay.position.set(-12.9,-9.32,1.23);scene.add(amberBay);
  const wheelBay=new T.PointLight(0xb3e8ff,2.8,3.1,1.3);wheelBay.position.set(-10.4,-3.19,1.59);scene.add(wheelBay);
  const light=new T.PointLight(0xffac59,13,6,1.56);scene.add(light);
  const edgeLight=new T.PointLight(0xffad53,10,6,1.56);edgeLight.position.set(-13,-5,4.5);scene.add(edgeLight);
  let width=0,height=0;
  function resize(){
    let w=canvas.clientWidth||1,h=canvas.clientHeight||1;
    if(w===width&&h===height)return;
    width=w;height=h;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5,2300/Math.max(width,height)));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
  }
  function render({h,bedM,offset,angle,shot="berth",seconds=0,deploy=1,orbit=0,tilt=0,zoom=1,contact=null,clip=null}){
    resize();
    const rise=h-.6,hinge=Math.sqrt(400-rise*rise);
    ramp.position.z=.6;ramp.rotation.y=-Math.asin(rise/20);
    lip.position.set(hinge,0,h);lip.rotation.y=-angle*R;
    ferry.position.z=h;pivot.position.x=21+offset;
    marker.visible=ring.visible=!!contact;
    if(contact){marker.position.set(...contact);ring.position.copy(marker.position)}
    sea.position.z=h-2.94;sea.material.uniforms.time.value=seconds;
    light.position.set(20.41,2.13,h+1.53);
    const x=6+.65*rise,z=4.7+.60*rise,dx=21.6-x,dz=.4*rise;
    lift.position.set(x,-11.5,z);
    shaft.position.set(x,-11.5,.7);shaft.scale.z=z-.7;
    tunnel.position.copy(lift.position);
    tunnel.rotation.set(0,-Math.atan2(dz,Math.hypot(dx,6)),Math.atan2(6,dx),"ZYX");
    nose.position.x=Math.hypot(dx,6,dz)-9.5;
    docks.forEach(({plate,tongue,bed,wheel,restraint,arm,support},i)=>{
      const b=bays[i],delta=bedM-1.2;
      // M132/M134 show the requested landing geometry. The independent
      // loading controls in the ledger are scoped to their own bench poses.
      const q=i===2?lerp(pi/2,Math.asin(delta/b.L),deploy):Math.asin(delta/b.L);
      plate.position.z=1.2;plate.rotation.y=-q;
      tongue.position.set(b.L*Math.cos(q),0,1.2+b.L*Math.sin(q));tongue.scale.x=b.lip*(i===2?deploy:1);
      tongue.visible=tongue.scale.x>0;
      bed.position.z=bedM;wheel.position.x=i===1?3.60+.3*delta:b.edge+2.8;
      if(i===0){
        restraint.position.set(1.12,0,.36+deploy*(bedM-.93));
        arm.rotation.y=pi/2*(1-deploy);
      }else if(i===1){
        restraint.position.set(3.8+deploy*(.2+.3*delta),1,.08);
        arm.rotation.y=-pi/2*deploy;
        support.position.set(1.60,0,.76);support.scale.z=1.2+1.6*Math.tan(q)-.76-.16;
      }else{
        const tx=1.25*Math.cos(q),tz=1.2+1.25*Math.sin(q);
        support.position.set(.45,0,.14);support.rotation.y=Math.atan2(tx-.45,tz-.14);
        support.scale.z=Math.hypot(tx-.45,tz-.14);
      }
    });
    const cams={
      berth:[[1,32,13.9],[15.3,-1.75,1.64+h*.46],35],
      hinge:[[20.2,4.45,1.49+h],[20.90,1.82,.47+h],38],
      freight:[[-.5,2.5,11],[-11.7,-4.7,3.12],39],
      hook:[[-12.65,-7.96,1.02],[-13.61,-10,.66+bedM-.57],31],
      wheel:[[-10.14,-2.16,1.27],[-11.19,-4,1.01],32],
      upright:[[-10.55,3.56,3.52],[-13.85,0,2.27],42],
      tunnel:[[4.2,1.85,11+h*.37],[13,-8.65,4.52+h*.6],35]
    };
    let [eye,aim,fov]=cams[shot];
    if(clip){
      const {u,v,k}=clip,a=cams[u],b=cams[v];
      eye=mix(a[0],b[0],smooth(k));aim=mix(a[1],b[1],smooth(k));fov=lerp(a[2],b[2],smooth(k));
    }
    const focus=V(...aim),diff=V(...eye).sub(focus),dist=diff.length();
    const az=Math.atan2(diff.y,diff.x)+orbit,el=Math.max(.04,Math.min(1.47,Math.asin(diff.z/dist)+tilt));
    const L=dist*zoom*Math.max(1,1.50/camera.aspect);
    camera.position.copy(focus).add(V(Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)).multiplyScalar(L));
    camera.fov=fov;camera.lookAt(focus);camera.updateProjectionMatrix();
    sky.position.copy(camera.position);renderer.render(scene,camera);
  }
  return {render};
}
