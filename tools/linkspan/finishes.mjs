// SPDX-License-Identifier: Apache-2.0
// The berth's painted surfaces. One fixed paint seed, independent of scene
// layout and reel time. Surface markings don't thicken either tested box.
import * as T from "three";

export function finishes(texture){
  let seed=179;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function wear(g,w,h,grit=1){
    const m=g.getImageData(0,0,w,h);
    for(let i=0;i<m.data.length;i+=4){
      const d=(rand()+rand()-1)*28*grit;
      for(let j=i;j<i+3;j++)m.data[j]+=d;
    }
    g.putImageData(m,0,0);
    for(let i=0;i<w*h*.004;i++){
      const x=rand()*w,y=rand()*h,r=1+rand()*4;
      g.fillStyle=i%3?"#280e0340":"#eee8d359";
      g.fillRect(x,y,r,.7+rand()*1.3);
      if(i%6===0){
        const rust=g.createLinearGradient(x,y,x,y+32);
        rust.addColorStop(0,"#50240a25");rust.addColorStop(1,"#50240a00");
        g.fillStyle=rust;g.fillRect(x,y,r,32);
      }
    }
    for(let i=0;i<350;i++){
      const x=rand()*w,y=rand()**3*6;
      g.fillStyle=i%3?"#d9e0da96":"#211c1799";
      g.fillRect(x,y,1+rand()*12,1.5);g.fillRect(x,h-y,1+rand()*14,1.8);
      g.fillRect(y,rand()*h,1.2,rand()*8);g.fillRect(w-y,rand()*h,1.4,rand()*7);
    }
  }
  function surface(kind){
    const map=texture(384,384,(g,w,h)=>{
      g.fillStyle="#edeeea";g.fillRect(0,0,w,h);
      const cast=kind==="concrete";
      for(let i=0;i<140;i++){
        const x=w*rand(),y=h*rand(),r=8+rand()*63;
        const d=g.createRadialGradient(x,y,0,x,y,r);
        d.addColorStop(0,i%4?"#372f242c":"#ffffff49");d.addColorStop(1,"#00000000");
        g.fillStyle=d;g.fillRect(x-r,y-r,2*r,2*r);
      }
      if(kind==="hazard"){
        g.fillStyle="#121d25";
        for(let x=-w;x<2*w;x+=128){
          g.beginPath();g.moveTo(x,0);g.lineTo(x+61,0);g.lineTo(x+61+w,h);g.lineTo(x+w,h);g.fill();
        }
      }
      if(cast){
        g.strokeStyle="#31373973";g.lineWidth=3;g.strokeRect(1,1,w-2,h-2);
        for(let x of [16,368])for(let y of [16,368]){
          g.fillStyle="#343a4268";g.beginPath();g.arc(x,y,3,0,Math.PI*2);g.fill();
        }
      }
      if(kind==="zinc")for(let i=0;i<200;i++){
        g.fillStyle="#d7e0e027";g.fillRect(w*rand(),h*rand(),rand()*90,rand()*3);
      }
      wear(g,w,h,cast?2.8:1);
    });
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=2;
    return map;
  }
  const finish=(which,roughness,metalness)=>new T.MeshStandardMaterial({
    vertexColors:true,map:surface(which),roughness,metalness
  });
  const paint=finish("paint",.57,.23),zinc=finish("zinc",.3,.52),
    tyre=finish("tyre",.94,.01),concrete=finish("concrete",.96,.02),
    hazard=finish("hazard",.57,.18);
  // Slip-resistant top face of the lip, UVs exactly cover 1500 x 4200 mm.
  const plateMap=texture(512,1434,(g,w,h)=>{
    g.fillStyle="#e2a039";g.fillRect(0,0,w,h);
    g.save();g.beginPath();g.rect(w-124,0,117,h);g.clip();
    g.fillStyle="#172330";
    for(let y=-220;y<h;y+=103){
      g.beginPath();g.moveTo(w-124,y);g.lineTo(w-124,y+53);
      g.lineTo(w,y+177);g.lineTo(w,y+124);g.fill();
    }
    g.restore();
    for(let i=0;i<4;i++){
      const y=12+i*(h-16)/4;
      g.fillStyle="#453e31";g.fillRect(14,y,357,343);
      g.fillStyle="#807a66";g.fillRect(14,y,357,2);
      for(let j=0;j<21;j++)for(let k=0;k<20;k++){
        g.save();g.translate(29+j*16,y+17+k*16);
        g.rotate((k+j)%2?.82:-.82);
        g.fillStyle="#282e33";g.fillRect(-8,-2,16,5);
        g.fillStyle="#96947a";g.fillRect(-8,-2,16,1.7);
        g.restore();
      }
      for(let x of [26,359])for(let dy of [10,330]){
        g.fillStyle="#162223";g.beginPath();g.arc(x,y+dy,5,0,Math.PI*2);g.fill();
        g.fillStyle="#adb9bd";g.fillRect(x-3,y+dy-3,6,5);
      }
      g.fillStyle="#ffcb6d";g.fillRect(0,y-7,372,2);
    }
    wear(g,w,h,1.25);
  });
  plateMap.anisotropy=4;
  const tread=new T.MeshStandardMaterial({map:plateMap,roughness:.64,metalness:.28});
  const rim=new T.MeshStandardMaterial({color:0xffb146,map:paint.map,roughness:.48,metalness:.31});
  const boss=new T.MeshStandardMaterial({color:0xf47636,map:zinc.map,roughness:.43,metalness:.36});
  function impact(k){
    for(const m of [tread,rim,boss]){
      m.emissive.set(0xff3521);
      m.emissiveIntensity=(m===tread?.095:m===rim?.47:1.6)*k;
    }
  }
  return {paint,zinc,tyre,concrete,hazard,tread,rim,boss,impact};
}
