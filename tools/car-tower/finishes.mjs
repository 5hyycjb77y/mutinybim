// SPDX-License-Identifier: Apache-2.0
// Night Works · fixed paint recipes, no fetched maps or clock/random state.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function texture(w,h,draw) {
  const c=document.createElement("canvas"); c.width=w; c.height=h;
  draw(c.getContext("2d"));
  const t=new T.CanvasTexture(c); t.colorSpace=T.SRGBColorSpace; return t;
}
export function seeded(seed) {
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}

// The bevel is cut *in* on all three axes. Each profile retains its original
// bounding box; the three collision sections of each I-beam stay square.
export const eased=new RoundedBoxGeometry(1,1,1,1,.042);
const rand=seeded(181);
function pitting(c,w,h,n,scale=1) {
  for(let i=0;i<n;i++){
    c.fillStyle=rand()<.76?"rgba(14,26,33,.18)":"rgba(236,236,219,.38)";
    c.fillRect(w*rand(),h*rand(),(.5+rand()**3*9)*scale,.35+rand()*1.7*scale);
  }
}
const rolled=texture(512,256,c=>{
  const g=c.createLinearGradient(0,0,0,256);
  for(const [k,col] of [[0,"#fff"],[.05,"#a7a6a1"],[.18,"#e0e4e6"],[.58,"#cfd5d6"],[.9,"#afb4b6"],[.96,"#788692"],[1,"#ebeced"]])g.addColorStop(k,col);
  c.fillStyle=g;c.fillRect(0,0,512,256);
  // Mottled zinc, water trails, then abrasion and exposed rolled edges.
  for(let i=0;i<740;i++){
    c.fillStyle=rand()<.5?"#090f1412":"#ffffff22";
    const x=512*rand(),y=256*rand();
    c.beginPath(); c.moveTo(x,y);
    c.lineTo(x+17*rand(),y-14*rand());c.lineTo(x+24*rand(),y+14*rand());c.fill();
  }
  for(let i=0;i<70;i++){
    c.fillStyle="#4d322019";c.fillRect(512*rand(),0,1+5*rand(),rand()**4*255);
  }
  pitting(c,512,256,2900);
  c.fillStyle="#fbfeff"; c.fillRect(0,0,512,4); c.fillRect(0,253,512,3);
  for(let i=0;i<160;i++)c.fillRect(rand()*510,i%2?3:249,rand()**2*32,rand()*4);
});
const livery=texture(256,256,c=>{
  const g=c.createLinearGradient(0,0,0,256);
  for(const [k,col] of [[0,"#fffcf0"],[.05,"#f3ede6"],[.35,"#e5e8ee"],[.76,"#a2a8ad"],[.82,"#9dabad"],[.87,"#dae3e9"],[1,"#738597"]])g.addColorStop(k,col);
  c.fillStyle=g;c.fillRect(0,0,256,256);
  pitting(c,256,256,150,.6);
});
const tread=texture(128,64,c=>{
  c.fillStyle="#929292"; c.fillRect(0,0,128,64);
  for(let i=0;i<128;i+=5){
    c.fillStyle="#2a3236"; c.fillRect(i,4,1.8,56);
    c.fillStyle="#c2c2c2"; c.fillRect(i+2,4,2,56);
  }
});
export const metal=new T.MeshStandardMaterial({map:rolled,roughness:.43,metalness:.53});
export const paint=new T.MeshStandardMaterial({map:rolled,roughness:.63,metalness:.22});
export const rubber=new T.MeshStandardMaterial({map:tread,roughness:.96,metalness:0});
export const enamel=new T.MeshStandardMaterial({
  map:livery,vertexColors:true,side:T.DoubleSide,roughness:.46,metalness:.16,
});
export const concrete=new T.MeshStandardMaterial({map:rolled,roughness:.93,metalness:.01});
// Ink lives on the member face, not on a hovering sign bracket.
export function stencil(group,caption,x,y,z,w,h,ink="#d4e4ed",ground="#142833",bands=0){
  const H=128,W=Math.min(2048,Math.round(H*w/h));
  const map=texture(W,H,c=>{
    c.fillStyle=ground;c.fillRect(0,0,W,H);
    c.fillStyle=ink;
    if(bands){
      const pitch=(caption ? .6 : 1)*W/bands;
      for(let i=-1;i<bands;i++) {
        c.beginPath(); c.moveTo(i*pitch,0); c.lineTo((i+.48)*pitch,0);
        c.lineTo((i+.48)*pitch-H*.46,H);c.lineTo(i*pitch-H*.46,H);c.fill();
      }
    }
    if(caption) {
      c.textBaseline="middle"; c.textAlign="center";c.font="900 108px monospace";
      c.fillText(caption,W*(bands ? .8 : .5),H*.535,W*(bands ? .32 : .87));
    }
    c.fillStyle="#0004";c.fillRect(0,0,W,9); c.fillRect(0,H-7,W,7);
    pitting(c,W,H,Math.floor(W*1.4),1.25);
  });
  map.anisotropy=4;
  const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
    map,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }));
  face.position.set(x,y,z);group.add(face);return face;
}

// A luminous witness, not confetti, debris, elapsed time or a first-impact
// claim. The centre of the pin is exactly the reader's world coordinate.
// Both solids themselves get hot edges; the glow decays with scrub position.
export function witness(scene,parts) {
  const materials=new Map();
  for(const part of parts) part.traverse(mesh=>{
    if(!mesh.material?.isMeshStandardMaterial) return;
    if(!materials.has(mesh.material))materials.set(mesh.material,mesh.material.clone());
    mesh.material=materials.get(mesh.material);
  });
  const glow=texture(512,512,c=>{
    c.translate(256,256);
    const radial=c.createRadialGradient(0,0,0,0,0,256);
    for(const [k,v] of [[0,"#fff"],[.045,"#ffffed"],[.082,"#ffbc8e"],[.15,"#ff655fee"],[.42,"#ff382a73"],[.67,"#ff311e26"],[1,"#fc251400"]])radial.addColorStop(k,v);
    c.fillStyle=radial;c.fillRect(-256,-256,512,512);
    for(const [angle,len,width] of [[0,256,7],[1.19,205,4],[2.24,145,3],[.08,175,2]]) {
      c.save(); c.rotate(angle);
      const line=c.createLinearGradient(-len,0,len,0);
      line.addColorStop(0,"#ff655f00");line.addColorStop(.25,"#ff655f");line.addColorStop(.5,"#ffffc9");
      line.addColorStop(.75,"#ff655f");line.addColorStop(1,"#ff655f00");
      c.fillStyle=line;c.beginPath();c.moveTo(-len,0);c.lineTo(0,-width);c.lineTo(len,0);c.lineTo(0,width);c.fill();
      c.restore();
    }
  });
  const impact=new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,depthWrite:false,depthTest:false,fog:false}));
  impact.renderOrder=100;scene.add(impact);
  return (hit,t,camera)=>{
    const pulse=hit ? Math.max(0,1-(t-hit.start)/.085)**2 : 0;
    for(const m of materials.values()){
      m.emissive.setHex(0xff655f);
      m.emissiveIntensity=hit ? (m.vertexColors ? .135 : .37)+.27*pulse : 0;
    }
    impact.visible=!!hit;
    if(!hit) return;
    impact.position.set(hit.point[0],hit.point[2],-hit.point[1]);
    const extent=impact.position.distanceTo(camera.position)*(.143+.110*pulse);
    impact.scale.set(extent,extent,1);
  };
}
