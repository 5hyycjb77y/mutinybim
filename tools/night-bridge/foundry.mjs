// SPDX-License-Identifier: Apache-2.0
// Render-only metres. Model (x, y up-channel, z up) -> Three (x, z, -y).
// Every girder, pin, truss, lamp and cable is generated here. Small details
// are instanced by moving parent, never inserted as extra collision evidence.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {paintBench} from './finishes.mjs';
import {Reflector} from 'three/addons/objects/Reflector.js';

export const V=(x=0,y=0,z=0)=>new T.Vector3(x,z,-y);
export const PI=Math.PI;
export const ink='#14222c',steel='#526979',iron='#344b58',slate='#223a49',fog='#a5b7ba';
export const oxide='#aa4e29',fire='#f48b38',ochre='#c68332',ivory='#ffe9b8',cyan='#89e5f3',red='#ff4939';

export function foundry(scene){
  const unit=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,16), pin=new T.CylinderGeometry(1,1,1,8);
  const finish=paintBench(), chamfer=new RoundedBoxGeometry(1,1,1,1,.026);
  const metal=c=>c===fog||c===steel?finish.zinc:finish.paint;
  const lamp=new T.MeshBasicMaterial({toneMapped:false});
  // A single lightweight finish for repeated port structures in the haze.
  // Preserve PBR and the moving moon shadows in the working reach.
  const distant=new T.MeshPhongMaterial({map:finish.paint.map,shininess:19,specular:0x1b2633});
  const batches=new Map(), scratch=new T.Object3D(), up=V(0,0,1);
  let state=180;
  const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  function group(parent,x=0,y=0,z=0){
    const g=new T.Group(); g.position.copy(V(x,y,z)); parent.add(g); return g;
  }
  function place(parent,geo,m,col,p,scale,q){
    if(parent.userData.backdrop&&m!==lamp)m=distant;
    if(!batches.has(parent)) batches.set(parent,new Map());
    const bin=batches.get(parent), key=geo.id+':'+m.id;
    if(!bin.has(key)) bin.set(key,{geo,m,matrices:[],colors:[]});
    const slot=bin.get(key);
    scratch.position.copy(p);scratch.scale.copy(scale);scratch.quaternion.copy(q);scratch.updateMatrix();
    slot.matrices.push(scratch.matrix.clone());
    const c=new T.Color(col);
    if(m!==lamp)c.multiplyScalar(.89+rnd()*.21);
    slot.colors.push(c);
  }
  const id=new T.Quaternion();
  const box=(g,c,x,y,z,w,l,h,lit=false)=>place(g,unit,lit?lamp:metal(c),c,V(x,y,z),new T.Vector3(w,h,l),id);
  const plate=(g,m,c,x,y,z,w,l,h)=>place(g,chamfer,m,c,V(x,y,z),new T.Vector3(w,h,l),id);
  const solid=(g,c,...dims)=>plate(g,metal(c),c,...dims);
  function beam(g,c,a,b,r=.16,rod=false,lit=false){
    const from=V(...a), to=V(...b), vec=to.clone().sub(from), d=vec.length();
    if(d<.00001) return;
    const t=rod?r/2:r;
    place(g,rod?(r<.5?pin:round):unit,lit?lamp:metal(c),c,from.lerp(to,.5),
      new T.Vector3(t,d,t),new T.Quaternion().setFromUnitVectors(up,vec.normalize()));
  }
  const rod=(g,c,a,b,d=.18,lit=false)=>beam(g,c,a,b,d,true,lit);
  function mesh(g,geometry,m,x,y,z){
    const a=new T.Mesh(geometry,m); a.castShadow=a.receiveShadow=!!m.isMeshStandardMaterial; a.position.copy(V(x,y,z));g.add(a);return a;
  }
  function bake(){
    for(const [parent,bins] of batches){
      for(const {geo,m,matrices,colors} of bins.values()){
        const a=new T.InstancedMesh(geo,m,matrices.length);
        matrices.forEach((matrix,i)=>{a.setMatrixAt(i,matrix);a.setColorAt(i,colors[i]);});
        a.castShadow=a.receiveShadow=!!m.isMeshStandardMaterial; a.computeBoundingSphere();parent.add(a);
      }
    }
    batches.clear();
  }
  // Hand-rolled oil-halo texture. The same bulbs appear in the water.
  const pad=document.createElement('canvas');pad.width=pad.height=128;
  const ctx=pad.getContext('2d'),gr=ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [r,a] of [[0,1],[.045,.95],[.1,.55],[.19,.26],[.36,.12],[.72,.026],[1,0]]) gr.addColorStop(r,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=gr;ctx.fillRect(0,0,128,128);
  const halo=new T.CanvasTexture(pad),bulbs=new Map();
  function glow(g,c,x,y,z,r,streak=false){
    if(!bulbs.has(c))bulbs.set(c,new T.SpriteMaterial({map:halo,color:c,blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:.92}));
    const flare=new T.Sprite(bulbs.get(c));flare.position.copy(V(x,y,z));flare.scale.set(r,r,r);g.add(flare);
    if(streak){
      const f=flare.clone();f.scale.set(r*3.8,r*.09,r);g.add(f);
    }
  }
  function mark(g,text,x,y,z,w,h,rot=0,col='#e5e1bc'){
    const p=document.createElement('canvas');p.width=512;p.height=128;
    const c=p.getContext('2d');c.font='bold 96px sans-serif';c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';
    c.translate(256,69);
    if(text.length<=3)c.scale(396/c.measureText(text).width,1);
    c.fillText(text,0,0,500);
    const tex=new T.CanvasTexture(p);tex.colorSpace=T.SRGBColorSpace;
    const a=mesh(g,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3}),x,y,z);
    a.rotation.y=rot;return a;
  }
  function ring(g,c,x,y,z,r,t,axis='y',start=0,angle=2*PI){
    const a=mesh(g,new T.TorusGeometry(r,t,6,Math.ceil(angle*11),angle),c===ink?finish.rubber.clone():finish.panel(c),x,y,z);
    a.material.color.set(c);
    if(axis==='z')a.rotation.x=-PI/2;
    if(axis==='x')a.rotation.y=PI/2;
    a.rotateZ(start);return a;
  }
  // Quay light footprints: low-cost translucent falloff for the repeated
  // distant lamps. The working reach also has local photometric lights.
  const spill=new T.MeshBasicMaterial({map:halo,color:0xff832b,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,opacity:.48});
  const pool=(g,x,y,z,d=10)=>{
    const plane=mesh(g,new T.PlaneGeometry(d,d*.8),spill,x,y,z);
    plane.rotation.x=-PI/2;
  };
  return {box,beam,rod,group,mesh,bake,glow,mark,ring,rnd,pool,plate,solid,finish};
}

// One seed for the entire shift: cloud, sky and water are functions of the
// declared playhead only. No external textures or render-clock integrations.
function noiseMap(){
  let seed=2127;
  const pixels=new Uint8Array(256*256*4);
  for(let i=0;i<pixels.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels[i]=seed>>>24}
  const t=new T.DataTexture(pixels,256,256);
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}
export function atmosphere(scene){
  const noise=noiseMap();
  const sky=new T.Mesh(new T.SphereGeometry(1600,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{grain:{value:noise},clock:{value:0}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 d=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=d.xyww;
      }`,
    fragmentShader:`
      varying vec3 ray; uniform sampler2D grain; uniform float clock;
      float n(vec2 uv){return texture2D(grain,uv/256.).r;}
      void main(){
        vec3 d=normalize(ray);
        float u=max(.0,d.y);
        vec3 low=vec3(.38,.475,.53);
        vec3 mid=vec3(.094,.191,.276);
        vec3 sky=mix(low,mid,smoothstep(-.03,.29,u));
        sky=mix(sky,vec3(.015,.038,.09),smoothstep(.14,.86,u));
        vec2 uv=d.xz / max(.105,u+.10);
        uv.y*=2.2;uv.x+=clock*.004;
        float clouds=.48*n(uv*1.2)+.28*n(uv*3.1)+.14*n(uv*7.)+.1*n(uv*17.);
        vec3 moon=normalize(vec3(-.16,.47,-1.));
        float dist=length(moon-d);
        vec3 light=vec3(.62,.805,.95);
        sky+=light*(.34*exp(-dist*6.)+.20*exp(-dist*27.));
        sky+=.73*light*(1.-smoothstep(.028,.030,dist));
        sky+=vec3(.12,.116,.113)*(clouds-.42);
        sky-=vec3(.061,.078,.086)*smoothstep(.48,.69,clouds);
        vec2 star=uv*vec2(160.,80.);
        sky+=vec3(.64,.8,1.)*step(.997,n(floor(star)+.5))*(1.-smoothstep(.02,.22,length(fract(star)-.5)))*smoothstep(.12,.3,u);
        sky+=vec3(.19,.07,.006)*exp(-u*13.)*(.5+.5*d.x);
        gl_FragColor=vec4(pow(max(sky,vec3(0.)),vec3(2.2)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky);
  const water=new Reflector(new T.PlaneGeometry(1100,2100),{textureWidth:768,textureHeight:448,multisample:0,
    shader:{
      name:'NightChannel',uniforms:{tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null},
        clock:{value:0},vessel:{value:new T.Vector2()},grain:{value:noise}},
      vertexShader:`uniform mat4 textureMatrix; varying vec4 refl; varying vec3 world;
        void main(){
          refl=textureMatrix*vec4(position,1.);
          world=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader:`
        uniform sampler2D tDiffuse;
        uniform sampler2D grain;
        varying vec4 refl; varying vec3 world;
        uniform float clock; uniform vec2 vessel;
        void main(){
          vec2 p=world.xz;
          vec3 eye=normalize(cameraPosition-world);
          float d=distance(cameraPosition,world);
          vec2 a=texture2D(grain,p*vec2(.003,.014)+vec2(.0001,.0027)*clock).rg;
          vec2 b=texture2D(grain,p*vec2(.009,.046)-vec2(.0002,.0035)*clock).gb;
          vec2 c=texture2D(grain,p*vec2(.026,.125)+vec2(.0007,.009)*clock).rb;
          vec2 ripple=a*.52+b*.33+c*.15-.5;
          float sr=.013+.07*clamp(45./max(d,1.),.12,1.);
          vec2 q=refl.xy/refl.w+ripple*vec2(.38,1.)*sr;
          vec3 mirror=texture2D(tDiffuse,clamp(q,.002,.998)).rgb;
          vec3 base=vec3(.003,.015,.026)+.008*ripple.x;
          vec3 col=mix(base,mirror*(.77+ripple.y*.53),.20+.50*pow(1.-max(0.,eye.y),2.));
          vec2 delta=p-vessel; float side=abs(delta.x),aft=delta.y+14.;
          float v=side-(1.3+.34*aft);
          float foam=(1.-smoothstep(.2,1.35,abs(v+2.*ripple.y)))*
            smoothstep(0.,5.,aft)*(1.-smoothstep(10.,48.,aft));
          foam+=smoothstep(29.,36.,aft)*(1.-smoothstep(34.,76.,aft))*(1.-smoothstep(1.,6.,side));
          col+=vec3(.105,.183,.19)*foam*smoothstep(.24,.75,b.x);
          col+=vec3(.035,.061,.085)*smoothstep(.23,.38,ripple.x)*pow(1.-eye.y,2.);
          gl_FragColor=vec4(max(col,vec3(.001)),1.);
          #include <colorspace_fragment>
        }`,
    }});
  water.position.set(0,0,-280);water.rotation.x=-PI/2;scene.add(water);
  scene.fog=new T.FogExp2(0x385263,.0068);
  scene.add(new T.HemisphereLight(0xa4cef5,0x728998,1.30));
  const moon=new T.DirectionalLight(0xb7d9ff,3.7);
  moon.castShadow=true;moon.shadow.mapSize.set(1024,1024);
  Object.assign(moon.shadow.camera,{left:-46,right:46,top:46,bottom:-46,near:8,far:245});
  moon.shadow.camera.updateProjectionMatrix();
  moon.shadow.radius=2;moon.shadow.bias=-.00025;moon.shadow.normalBias=.045;
  scene.add(moon,moon.target);
  const rim=new T.DirectionalLight(0x96bbdc,1.02);
  rim.position.copy(V(17,-28,14));scene.add(rim);
  const hot=new T.PointLight(0xff9440,570,26,2);
  const east=new T.PointLight(0xffad54,315,17,2);
  hot.position.copy(V(-24.56,90-6.54,14.12));
  east.position.copy(V(11.88,90-2.8,14.96));
  const deck=new T.PointLight(0xff9e45,25,9,2);
  scene.add(hot,east,deck);
  return (t,x,y,site)=>{
    sky.material.uniforms.clock.value=t;
    water.material.uniforms.clock.value=t;
    water.material.uniforms.vessel.value.set(x,-y);
    moon.target.position.copy(V(0,site.y,12));
    moon.position.copy(V(-16,site.y+100,59));
    deck.position.copy(V(x,y-13.95,5.12));
  };
}
