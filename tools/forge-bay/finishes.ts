// SPDX-License-Identifier: Apache-2.0
/** Night shift material library. Seeded canvas work only; no image requests. */
import * as T from "three";
import type { Point, Shop } from "./foundry";

type Canvas=Shop["canvasTexture"];
function noise(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

export function finishes(canvas:Canvas){
  const rand=noise(124),tau=Math.PI*2;
  function stock(kind:"mill"|"paint"|"lining"|"rubber"|"warning"){
    return canvas(512,512,c=>{
      const cast=kind==="lining",worn=kind==="paint",mill=kind==="mill";
      const pixels=c.createImageData(512,512);
      for(let y=0;y<512;y++){
        const line=mill?22*rand():0;
        for(let x=0;x<512;x++){
          const value=201+(cast?75:45)*(rand()-.5)+line;
          const i=(y*512+x)*4;
          pixels.data[i]=value;pixels.data[i+1]=value;pixels.data[i+2]=value;pixels.data[i+3]=255;
        }
      }
      c.putImageData(pixels,0,0);
      if(kind==="warning"){
        c.fillStyle="#ffb634";c.fillRect(0,0,512,512);c.fillStyle="#151c20";
        for(let x=-512;x<1024;x+=128){
          c.beginPath();c.moveTo(x,512);c.lineTo(x+63,512);c.lineTo(x+307,0);c.lineTo(x+244,0);c.fill();
        }
      }
      for(let i=0;i<(cast?3200:1100);i++){
        c.fillStyle=rand()<.56?"#130c0824":"#fff2be10";
        c.beginPath();c.ellipse(512*rand(),512*rand(),2+rand()*(cast?14:25),1+rand()*(mill?2:16),mill?0:rand()*tau,0,tau);c.fill();
      }
      if(worn||cast||kind==="warning"){
        const grime=c.createLinearGradient(0,0,0,512);
        grime.addColorStop(0,"#fff9d460");grime.addColorStop(.06,"#b39b6b0a");
        grime.addColorStop(.73,"#36140000");grime.addColorStop(1,"#1106079f");
        c.fillStyle=grime;c.fillRect(0,0,512,512);
        for(let j=0;j<110;j++)c.fillRect(512*rand(),rand()*32,rand()*6,rand()*175);
        for(let i=0;i<4;i++){
          c.fillStyle="#f4e5be4d";c.fillRect(0,0,512,2);
          for(let j=0;j<210;j++){
            c.fillStyle=rand()<.7?"#f4e4c795":"#592c157d";
            c.fillRect(512*rand(),rand()*6,rand()*30,rand()**5*13);
          }
          c.translate(512,0);c.rotate(Math.PI/2);
        }
      }
      for(let j=0;j<400;j++){
        c.strokeStyle=rand()<.42?"#fffbdc3d":"#130f1633";c.lineWidth=.3+rand()*1.7;
        const x=rand()*512,y=rand()*512;
        c.beginPath();c.moveTo(x,y);c.lineTo(x+80*rand(),y+(mill?0:rand()*28-14));c.stroke();
      }
    });
  }
  const mill=stock("mill"),paint=stock("paint"),slag=stock("lining"),rubber=stock("rubber");
  // Colour, gloss and casting texture are independent from inspection colours.
  const surface=(map:T.Texture,metalness:number,roughness:number,bumpScale=0)=>
    new T.MeshStandardMaterial({map,metalness,roughness,vertexColors:true,...(bumpScale?{bumpMap:map,bumpScale}:{})});
  return [
    surface(paint,.31,.46,.008),
    new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}),
    surface(mill,.69,.31,.004),
    surface(slag,.08,.82,.026),
    surface(rubber,.02,.87),
    new T.MeshStandardMaterial({map:stock("warning"),metalness:.25,roughness:.58}),
    new T.MeshStandardMaterial({map:mill,color:0xff655f,emissive:0xff2017,emissiveIntensity:.35,metalness:.5,roughness:.32}),
    new T.MeshStandardMaterial({map:stock("warning"),color:0xff655f,emissive:0xff2518,emissiveIntensity:.67,metalness:.3,roughness:.45})
  ];
}

/** Broad cold rooflights and two furnace reflections in the steel, not a panorama. */
export function reflections(scene:T.Scene,canvas:Canvas){
  const tex=canvas(512,256,c=>{
    c.fillStyle="#1f2838";c.fillRect(0,0,512,256);
    c.fillStyle="#769fc0";c.fillRect(0,0,512,92);
    for(let i=0;i<16;i++){
      c.fillStyle=i%4?"#d6efff":"#4d6e85";c.fillRect(i*32,48,25,58);
      c.fillStyle=i%4?"#393239":"#ffc16a";c.fillRect(i*32+2,119,23,19);
    }
    c.fillStyle="#4c4041";c.fillRect(0,158,512,98);
    c.fillStyle="#ef6324";c.fillRect(205,146,75,42);
  });
  tex.mapping=T.EquirectangularReflectionMapping;
  scene.environment=tex;scene.environmentIntensity=.91;
}

/** A read-only cue for a native positive witness; never a collision test. */
export function strike(scene:T.Scene,d:Shop,p:Point){
  const cue=new T.Group();scene.add(cue);cue.position.set(...p);
  d.glow(cue,[0,0,0],1.26,1.26,0xff3929,.65);
  const light=new T.PointLight(0xff2318,1.2,1.14,1.3);
  light.position.set(-.16,-.18,.13);cue.add(light);
  return cue;
}
