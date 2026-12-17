// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {V,PI,ink,iron,slate,steel,fog,fire,ochre,oxide,ivory,red,cyan} from './foundry.mjs';
import {progress,sites,ship,mastY,fenders,rack} from './yard.mjs';
import {strikeMap} from './finishes.mjs';
import {nightWatch} from './night-watch.mjs';
import {rollingLift} from './breakwater.mjs';

export function machines(scene,shop){
  const {box,beam,rod,group,mesh,glow,mark,ring,plate,solid,finish,pool}=shop;
  const rust='#8e432b',deck='#536572',bright='#f4be63';
  const tau=2*PI, rads=PI/180;
  function rail(g,a,b,y,z){
    const n=Math.ceil((b-a)/2);
    for(let j=0;j<=n;j++){
      const x=a+(b-a)*j/n;
      box(g,ochre,x,y,z+.5,.064,.064,1);
    }
    for(const h of [.47,1]) beam(g,bright,[a,y,z+h],[b,y,z+h],.064);
  }
  function truss(g,a,b,y,z,d,n,t=.23,base=steel){
    const w=(b-a)/n;
    for(const h of [0,d]){
      box(g,base,(a+b)/2,y,z+h,b-a,t*1.5,t*1.25);
      box(g,iron,(a+b)/2,y,z+h-t*.66,b-a,t*1.75,t*.27);
    }
    for(let i=0;i<=n;i++){
      const x=a+i*w;
      box(g,base,x,y,z+d/2,t,t,d);
      if (i<n) beam(g,i%3===1?fog:base,[x,y,z+(i%2)*d],[x+w,y,z+(1-i%2)*d],t*.82);
      for(const h of [0,d]){
        box(g,iron,x,y,z+h,t*2.32,t*1.8,t*2.17);
        rod(g,fog,[x,y-t,z+h],[x,y+t,z+h],t*.72);
      }
    }
  }
  function deckSlab(g,a,b,w,count,tint=steel,h=1.95){
    const mid=(a+b)/2;
    box(g,slate,mid,0,-.59,b-a,w*2-.6,.65);
    box(g,deck,mid,0,-.20,b-a,w*2-.4,.18);
    for(const sign of [-1,1]){
      const y=(w-.268)*sign;
      truss(g,a+.27,b-.27,y,-.74,h+.52,count,.22,tint);
      for(const offset of [.45,.95])box(g,iron,mid,y*offset,-.92,b-a,.3,.15);
      for(let i=0;i<count;i++){
        const p=a+(i+.5)*(b-a)/count;
        box(g,ochre,p,y,-.1,.65,.4,.13);
        beam(g,iron,[a+.09+i*(b-a)/count,-y,-.913],[a-.09+(i+1)*(b-a)/count,y,-.913],.09);
      }
    }
  }
  function bank(g,start,end,w=3.25){
    const mid=(start+end)/2;
    plate(g,finish.concrete,fog,mid,0,8.28,end-start,2*w,1.6);
    box(g,deck,mid,0,9.45,end-start,2*w,.8);
    for(const side of [-1,1]){
      rail(g,start,end,w*side,9.85);
      box(g,iron,mid,w*side,8.39,end-start,.25,.89);
    }
    const pier=mid<0?end-1.25:start+1.25;
    plate(g,finish.concrete,fog,pier,0,3,2.4,w*2,.72+8);
    for(let k=-3;k<=3;k++) box(g,rust,pier,k*w*.31,3,2.6,.26,8.9);
    box(g,ochre,pier,0,7.42,2.55,2*w+.2,.34);
    box(g,fire,pier,0,7.6,2.55,2*w+.2,.07,true);
  }
  function lightpost(g,x,y,z,r=5){
    rod(g,ink,[x,y,z],[x,y,z+r],.13);
    const p=x+(x>0?-1:1)*1.12;
    rod(g,steel,[x,y,z+r],[p,y,z+r+.27],.12);
    solid(g,iron,p,y,z+r+.327,.832,.546,.211);
    box(g,ivory,p,y,z+r+.16,.66,.34,.16,true);
    if(r===5)pool(g,p+1,y*.48,9.862,3.5);
    glow(g,fire,p,y,z+r+.16,6,true);
  }
  function tower(s){
    const p=group(scene,0,s.y), span=group(p,0,0,10);
    deckSlab(span,-25,25,4,13,steel,2.85);
    for(const y of [-1.75,-.25,.25,1.75])box(span,steel,0,y,.05,50,.15,.26);
    for(let i=-24;i<25;i++)box(span,rust,i,0,-.08,.23,4.9,.19);
    const counter=[],cables=[],shafts=[];
    for(const z of [49.5,52.5])box(p,ochre,0,0,z,50,.16,.16);
    for(const d of [-1,1]){
      const wheel=group(p,d*25,0,51);
      shafts.push(wheel);
      ring(wheel,steel,0,0,0,1.5,.14);
      for(let k=0;k<3;k++)beam(wheel,ochre,[0,0,0],[1.5*Math.cos(k*tau/3),0,1.5*Math.sin(k*tau/3)],.14);
    }
    for(const d of [-1,1]){
      const x=d*25, w=d*28;
      const cg=group(p,w,0,43);counter.push(cg);
      box(cg,iron,0,0,0,3,6,6);
      for(let i=0;i<7;i++) box(cg,i===0||i===6?ochre:steel,0,0,i*.82-2.5,3.12,6.2,.65);
      box(p,slate,d*26.5,0,2,8,13,7);
      for(const k of [-1,1]){
        const l=4.87*k;
        for(const u of [d*23,d*30]) box(p,steel,u,l,27,.8,.8,49);
        for(let j=0;j<8;j++){
          const h=4+5.9*j;
          box(p,iron,d*26.5,l,h,7.5,.58,.45);
          beam(p,steel,[d*23,l,h],[d*30,l,h+5.9],.34);
          beam(p,iron,[d*30,l,h],[d*23,l,h+5.9],.34);
          if(j%2===0) box(p,bright,d*26.5,l,h+.42,6,.31,.12,true);
        }
        const pulley=group(p,d*26.5,k*3,50);
        ring(pulley,ochre,0,0,0,1.5,.22);
        for(let j=0;j<4;j++)beam(pulley,steel,[0,0,0],[1.5*Math.cos(j*PI/2),0,1.5*Math.sin(j*PI/2)],.19);
        const lines=[group(p,x,k*3,50),group(p,w,k*3,50)];
        for(const g of lines) box(g,fog,0,0,-.5,.097,.097,1);
        cables.push({d,lines,pulley});
      }
      box(p,iron,d*26.5,0,49.05,7.8,10.3,.77);
      box(p,slate,d*26.5,0,53.3,8.8,11.2,.68);
      box(p,steel,d*26.5,0,55,6,7,3);
      for(let j=0;j<4;j++)box(p,ivory,d*26.5-2.2+1.45*j,-3.54,55,.89,.09,1.1,true);
      box(p,red,d*26.5,0,57,.4,.4,.7,true);glow(p,red,d*26.5,0,57,6);
      glow(p,fire,d*26.5,-4,55,8);
      for(const k of [-1,1])glow(span,fire,d*23,k*3.8,2,4);
    }
    for(const k of [-1,1]) truss(p,-24,24,4.7*k,49.5,3.35,12,.27);
    box(span,slate,0,-3.979,1.22,4.102,.04,1.45);
    mark(span,'02',0,-3.999,1.22,2.44,1.196);
    return (f,t)=>{
      const q=progress(s,t),z=35*q, extra=f.skew/1000*q;
      span.position.y=10+z+extra*.5;span.rotation.z=Math.atan2(extra,50);
      counter[0].position.y=43-z;counter[1].position.y=43-z-extra;
      for(const wheel of shafts)wheel.rotation.z=z/1.5;
      for(const {d,lines,pulley} of cables){
        const u=z+(d>0?extra:0);
        lines[0].scale.y=40-u;lines[1].scale.y=7+u;
        pulley.rotation.z=-d*u/1.5;
      }
    };
  }
  function swing(s){
    const p=group(scene,0,s.y), rim=s.id==='M177', r=rim?3.5:1.5;
    bank(p,-49,s.cx-22.89,3); bank(p,s.cx+22.89,49,3);
    const deckG=group(p,s.cx,0,10);
    deckSlab(deckG,-22.5,22.5,3,12,rim?oxide:steel);
    for(const side of [-1,1]){
      for(let j=-10;j<=10;j++)box(deckG,ochre,j*2.1,side*2.62,-.09,.85,.08,.04);
      box(deckG,ivory,side*22.2,0,1.6,.32,5.6,.18,true);
      glow(deckG,fire,side*22.2,-2.8,1.6,6);
    }
    rod(p,slate,[s.cx,0,-1],[s.cx,0,5.7],rim?8.1:4.8);
    rod(p,iron,[s.cx,0,5.7],[s.cx,0,7.9],rim?5.5:3);
    // Axisymmetric support race belongs to the fixed pier, not a
    // protruding rim on the checked rotating deck.
    ring(p,steel,s.cx,0,5.96,r,.32,'z');ring(p,ochre,s.cx,0,7.6,r,.35,'z');
    if(rim)for(let j=0;j<16;j++){
      const a=j*PI/8,c=Math.cos(a),h=Math.sin(a);
      rod(p,fog,[s.cx+3.2*c,3.2*h,6.8],[s.cx+3.8*c,3.8*h,6.8],.93);
    }
    for(const [x,y] of fenders){
      box(p,iron,x,y,4.7,1.93,1.93,10.9);
      for(let j=0;j<4;j++)box(p,j%2?ink:ochre,x,y,7.99+j*.52,2,2,.49);
      box(p,red,x,y,10.4,.33,.33,.55,true);glow(p,red,x,y,10.4,3.8);
    }
    return (_f,t)=>{deckG.rotation.y=s.sense*progress(s,t)*PI/2;};
  }
  function retractor(s){
    const p=group(scene,0,s.y), g=group(p,0,0,10);
    deckSlab(g,-15,10,2,8,ochre);bank(p,10.1,37,2);
    for(const k of [-1,1]){
      box(p,slate,-31,k*1.7,4.4,31,.85,8.8);
      box(p,iron,-31,k*1.7,8.57,31,.8,.31);
      for(let j=0;j<18;j++){
        const x=-16-j*1.75;
        rod(p,fog,[x,k*1.7-.44,8.7],[x,k*1.7+.44,8.7],.55);
      }
      box(g,ivory,9.8,k*1.8,1.3,.31,.33,.55,true);glow(g,fire,9.82,k*1.8,1.47,4);
    }
    lightpost(p,14,-1.82,9.85);
    return (_f,t)=>{g.position.x=-30*progress(s,t);};
  }
  const bascule=rollingLift(sites[0],scene,shop,bank,lightpost);
  const drives=[bascule.drive,tower(sites[1]),swing(sites[2]),swing(sites[3]),retractor(sites[4])];
  const hull=group(scene,ship.x),spar=nightWatch(hull,shop);
  const pin=new T.Sprite(new T.SpriteMaterial({map:strikeMap(),transparent:true,
    depthTest:false,depthWrite:false,fog:false}));
  pin.renderOrder=999;scene.add(pin);
  // Reproject the M174.pin centre exactly. Its time is a witnessed overlap,
  // NOT first contact. Neither moving solid is resized or displaced.
  const q=30*rads;
  pin.position.copy(V(-20-rack.radiusM*q+29.5*Math.cos(q)-.5*Math.sin(q),90,10+29.5*Math.sin(q)+.5*Math.cos(q)));
  const parts=[...bascule.faces,spar];
  for(const part of parts)part.emissive.set('#ff655f');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  return (f,t,witness,k)=>{
    for(const drive of drives)drive(f,t);
    hull.position.z=-mastY(f,t);
    pin.visible=witness&&Math.abs(t-60)<.03;
    // Single pulse on the closing hold of the failed reel. Static on desk.
    const flash=reduced.matches||k<2/3?0:Math.exp(-18*(k-2/3));
    pin.scale.setScalar(2.95+1.58*flash);
    for(const part of parts)part.emissiveIntensity=pin.visible ? .54+.47*flash : 0;
  };
}
