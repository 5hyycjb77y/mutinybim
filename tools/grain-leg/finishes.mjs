// SPDX-License-Identifier: Apache-2.0
// Night Works material library. Seeded once; the only moving texture below
// is addressed by absolute scene time in yard.mjs. No fetched images or fonts.
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";

function paint(seed,n,draw) {
  let s=seed;
  const r=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
  const c=document.createElement('canvas');
  c.width=c.height=n;
  const ctx=c.getContext('2d');
  draw(ctx,r,n);
  const tex=new T.CanvasTexture(c);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=2;
  return tex;
}
function surface(seed,roughness,metalness,pattern) {
  const map=paint(seed,256,(p,r,n)=>{
    const wet=pattern==="water";
    p.fillStyle=wet?"#536878":"#eeeeec";
    p.fillRect(0,0,n,n);
    if(pattern==="danger"){
      p.fillStyle="#d59536";p.fillRect(0,0,n,n);
      p.fillStyle="#151f28";
      for(let x=-n;x<n;x+=128){
        p.beginPath();p.moveTo(x,0);p.lineTo(x+64,0);p.lineTo(x+n+64,n);p.lineTo(x+n,n);p.fill();
      }
    }
    for(let i=0;i<5000;i++){
      p.fillStyle=i%3?"#18232e":"#ffffff";
      p.globalAlpha=.04+r()*(wet?.33:pattern==="concrete"?.23:.13);
      p.fillRect(n*r(),n*r(),r()*(wet?36:2)+.6,r()*2+.5);
    }
    if(wet)return;
    // Runoff, oxide beads and rubbed edges, in panel-local UV.
    for(let i=0;i<240;i++){
      p.globalAlpha=.03+r()*.11;p.fillStyle="#412813";
      p.fillRect(r()*n,r()*n,r()*4+.5,1+r()**3*73);
    }
    if(pattern==="concrete")return;
    for(let j=0;j<4;j++){
      p.globalAlpha=1;
      const g=p.createLinearGradient(0,0,0,31);
      g.addColorStop(0,"#ffffffc0");g.addColorStop(.07,"#121b2355");g.addColorStop(1,"#10142100");
      p.fillStyle=g;p.fillRect(0,0,n,31);
      for(let i=0;i<74;i++){
        p.globalAlpha=r()*.76;p.fillStyle=i%2?"#fefeff":"#463328";p.fillRect(n*r(),r()*3,2+r()*8,.5+r()*2);
      }
      p.translate(n,0);p.rotate(Math.PI/2);
    }
  });
  return new T.MeshStandardMaterial({map,roughness,metalness});
}
export const paintSteel=surface(178,.52,.26);
export const zinc=surface(179,.37,.48);
export const concrete=surface(180,.94,0,"concrete");
export const rubber=surface(181,.88,.025);
export const water=surface(182,.22,.36,"water");
water.map.repeat.set(21,36);
export const chevron=surface(183,.56,.15,"danger");
chevron.map.repeat.x=5;
export const softened=new RoundedBoxGeometry(1,1,1,1,.052);

// Long, narrow streaks over a continuous golden sheet, not a spark emitter.
// U spans the ribbon; V advances along the parabola.
export function grainSatin(){
  const map=paint(44,256,(p,r,n)=>{
    const g=p.createLinearGradient(0,0,n,0);
    for(const [k,c] of [[0,"#af5a11"],[.04,"#fff2b5"],[.2,"#ed8d22"],[.36,"#ffca53"],[.7,"#ce7215"],[.88,"#ffc955"],[1,"#fff2ae"]])g.addColorStop(k,c);
    p.fillStyle=g;p.fillRect(0,0,n,n);
    for(let i=0;i<4200;i++){
      p.fillStyle=i%3?"#fff3af":"#7f3f06";p.globalAlpha=r()*.54;
      const x=r()*n,y=r()*n,h=r()*17+1;
      for(const t of [y,y-n])p.fillRect(x,t,.7+r(),h);
    }
  });
  return new T.MeshBasicMaterial({map,side:T.DoubleSide});
}
