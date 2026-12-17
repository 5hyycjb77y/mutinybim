// SPDX-License-Identifier: Apache-2.0
// Procedural paint bench. Dedicated seed: changing a finish must not move
// the skyline, and jumping the film cannot resample the wear.
import * as T from 'three';

export function paintBench(){
  let seed=739;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function paint(w,h,base,details,wear=1){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const c=canvas.getContext('2d');
    c.fillStyle=base;c.fillRect(0,0,w,h);
    details?.(c,w,h);
    // Dirt washed down vertical faces, salt pitting and abraded edges.
    const rain=c.createLinearGradient(0,0,0,h);
    rain.addColorStop(0,'#0d10175a');rain.addColorStop(.09,'#17202705');
    rain.addColorStop(.78,'#161a2605');rain.addColorStop(1,'#120e1060');
    c.globalAlpha=wear;c.fillStyle=rain;c.fillRect(0,0,w,h);
    for(let i=0;i<w*2;i++){
      c.fillStyle=random()>.8?'#ffffff12':'#30180911';
      c.fillRect(random()*w,random()*h,1+random()*3,(.01+random()*.21)*h);
    }
    for(let i=0;i<(w+h)*2;i++){
      c.fillStyle=random()>.4?'#ffeacf99':'#2110136a';
      c.fillRect(random()*w,(random()<.5?h-4:0)+random()*3,random()*7,1);
      c.fillRect((random()<.5?w-3:0)+random()*2,random()*h,1,random()*6);
    }
    const pixels=c.getImageData(0,0,w,h);
    for(let i=0;i<pixels.data.length;i+=4){
      const v=(random()-.5)*wear*55;
      for(let j=0;j<3;j++)pixels.data[i+j]+=v;
    }
    c.putImageData(pixels,0,0);
    const tex=new T.CanvasTexture(canvas);
    tex.anisotropy=1;tex.colorSpace=T.SRGBColorSpace;
    return tex;
  }
  const plate=paint(256,256,'#fdfcf9');
  const zinc=paint(128,128,'#f4f6fb',(c,w,h)=>{
    for(let i=0;i<400;i++){
      c.fillStyle='#383f4b18';c.fillRect(random()*w,random()*h,6,3);
    }
  },.58);
  const stone=paint(256,256,'#e1ded7',(c,w,h)=>{
    c.fillStyle='#2c2d3377';
    for(let j=0;j<5;j++)c.fillRect(0,j*h/5,w,1);
    for(let j=0;j<4;j++)for(let k=0;k<5;k++)c.fillRect(24+66*j,24+51*k,4,3);
    for(let j=0;j<500;j++)c.fillRect(random()*w,random()*h,random()*3,1);
  },1.3);
  const caution=paint(512,256,'#ffbd4c',(c,w,h)=>{
    c.save();c.fillStyle='#17202a';c.transform(1,0,-.58,1,0,0);
    for(let i=0;i<7;i++)c.fillRect(i*112,0,56,h);
    c.restore();
    c.fillStyle='#a84f26';c.fillRect(0,0,w,30);c.fillRect(0,h-31,w,31);
    for(const y of [12,241])for(let x=13;x<w;x+=48){
      c.fillStyle='#4d2112';c.fillRect(x-2,y,8,8);c.fillStyle='#f2c4a1';c.fillRect(x-2,y,7,3);
    }
  });
  const spar=paint(128,2048,'#eee6db',(c,w,h)=>{
    const row=z=>(32-z)/29*h;
    c.fillStyle='#bc4323';
    for(let j=0;j<6;j++)c.fillRect(0,row(7.68+j*4.45),w,h*1.36/29);
    c.fillStyle='#263843';
    for(let a of [20,100])c.fillRect(a,row(28.3),7,row(4)-row(28.3));
    for(let j=0;j<35;j++)c.fillRect(20,row(5+j*.67),84,4);
    c.fillStyle='#f4af46';
    for(let j=0;j<6;j++)c.fillRect(0,row(6.32+j*4.45),w,h*.155/29);
  },.38);
  function material(map,roughness,metalness,color='#ffffff'){
    return new T.MeshStandardMaterial({map,roughness,metalness,color});
  }
  return {
    paint:material(plate,.49,.27),zinc:material(zinc,.31,.58),rubber:material(plate,.96,.015),
    concrete:material(stone,.94,.025),caution:material(caution,.54,.19),
    spar:material(spar,.65,.18),
    panel:(color)=>material(plate,.47,.27,color)
  };
}

// Screen-facing, depth-independent annotation: the witnessed point is
// strictly INSIDE both opaque solids. The drawn rays are not debris.
export function strikeMap(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  const c=canvas.getContext('2d');c.translate(256,256);
  const haze=c.createRadialGradient(0,0,0,0,0,246);
  for(const [f,col] of [[0,'#fffbce'],[.08,'#ffcf76fa'],[.21,'#ff655fbb'],[.46,'#ff36113a'],[1,'#ff160000']])haze.addColorStop(f,col);
  c.fillStyle=haze;c.fillRect(-256,-256,512,512);
  for(let j=0;j<28;j++){
    const a=j*2.4,r=j%4===0?246:67+(89*j)%134;
    c.save();c.rotate(a);
    c.fillStyle=j%3?'#ffca73':'#fffedc';
    c.beginPath();c.moveTo(0,-3);c.lineTo(r,0);c.lineTo(0,2.5);c.fill();
    c.restore();
  }
  c.strokeStyle='#ffefe1';c.lineWidth=2.5;
  for(let j=0;j<4;j++){c.beginPath();c.arc(0,0,96,j*Math.PI/2+.18,(j+1)*Math.PI/2-.18);c.stroke()}
  c.beginPath();c.arc(0,0,15,0,Math.PI*2);c.fillStyle='#fff';c.fill();
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
  return tex;
}
