// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {V,PI,ink,iron,slate,steel,fog,fire,ochre,oxide,ivory,red,cyan} from './foundry.mjs';
import {progress,sites,ship,mastY,fenders,rack} from './yard.mjs';

export function machines(scene,shop){
  const {box,beam,rod,group,mesh,glow,mark,ring,rnd}=shop;
  const rust='#8e432b',navy='#17374e',light='#d8dcd8',deck='#536572',bright='#f4be63';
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
      const y=(w-.23)*sign;
      truss(g,a+.27,b-.27,y,-.74,h+.52,count,.22,tint);
      for(const offset of [.45,.95])box(g,iron,mid,y*offset,-.92,b-a,.3,.15);
      for(let i=0;i<count;i++){
        const p=a+(i+.5)*(b-a)/count;
        box(g,ochre,p,y,-.1,.65,.4,.13);
        beam(g,iron,[a+i*(b-a)/count,-y,-.94],[a+(i+1)*(b-a)/count,y,-.94],.09);
      }
    }
  }
  function bank(g,start,end,w=3.25){
    const mid=(start+end)/2;
    box(g,slate,mid,0,8.28,end-start,2*w,1.6);
    box(g,deck,mid,0,9.45,end-start,2*w,.8);
    for(const side of [-1,1]){
      rail(g,start,end,w*side,9.85);
      box(g,iron,mid,w*side,8.39,end-start,.25,.89);
    }
    const pier=mid<0?end-1.25:start+1.25;
    box(g,iron,pier,0,3,2.4,w*2,.72+8);
    for(let k=-3;k<=3;k++) box(g,rust,pier,k*w*.31,3,2.6,.26,8.9);
    box(g,ochre,pier,0,7.42,2.55,2*w+.2,.34);
    box(g,fire,pier,0,7.6,2.55,2*w+.2,.07,true);
  }
  function lightpost(g,x,y,z,r=5){
    rod(g,ink,[x,y,z],[x,y,z+r],.13);
    const p=x+(x>0?-1:1)*1.12;
    rod(g,steel,[x,y,z+r],[p,y,z+r+.27],.12);
    box(g,ivory,p,y,z+r+.16,.66,.34,.19,true);
    glow(g,fire,p,y,z+r+.16,6,true);
  }
  function bascule(s){
    const p=group(scene,0,s.y),leaf=group(p,-20,0,10);
    bank(p,10.14,42);
    bank(p,-46,-31);
    box(p,slate,-25.3,0,1.45,11.4,9.7,4.4);
    deckSlab(leaf,0,29,3.25,8,'#b07546');
    box(leaf,rust,29.5,0,.5,1,6.5,3);
    // The centre of this solid girder, not the amber halo, is the
    // 60-second strict interior point from M174.pin.
    for(const side of [-1,1]){
      const y=side*3.09;
      box(leaf,ochre,29.5,y,.5,.98,.08,2.97);
      for(let i=0;i<5;i++)beam(leaf,ink,[29.12,y*1.024,-.84+i*.57],[29.87,y*1.024,-.43+i*.57],.14);
      box(leaf,ivory,29.5,y*.98,1.83,.67,.21,.13,true);
      glow(leaf,fire,29.5,y,1.8,5.2,true);
      const rim=side*3.48;
      box(p,iron,-24.5,rim,3.66,10.2,.9,.6);
      box(p,fog,-24.5,rim,3.78,10.2,1,.15);
      for(let n=0;n<18;n++){
        const x=-20+(.5-n)*PI/6;
        box(p,steel,x,rim,3.925,.21,.78,.3);
      }
      // 5° pitch marks are explanatory graphics, not tooth-profile proof.
      for(const [radius,tube,tint] of [[5.77,.31,iron],[5.53,.19,ochre],[4.97,.16,fog]]){
        ring(leaf,tint,0,rim,0,radius,tube,'y',-175*rads,85*rads);
      }
      for(let i=0;i<=17;i++){
        const a=(-90-i*5)*rads, c=Math.cos(a),h=Math.sin(a);
        const tooth=group(leaf,c*6,rim,h*6);tooth.rotation.z=a;
        box(tooth,steel,0,0,0,.39,.65,.22);
        if(i%2===0||i===17){
          beam(leaf,steel,[0,rim,0],[5.52*c,rim,5.52*h],.32);
          rod(leaf,ink,[5.3*c,rim-.33,5.3*h],[5.3*c,rim+.33,5.3*h],.17);
        }
      }
      ring(leaf,rust,0,rim,0,1.42,.39);
      ring(leaf,fire,0,rim*1.116,0,1.17,.047);
      rod(leaf,iron,[0,rim-.38,0],[0,rim+.38,0],2.4);
      for(let i=0;i<10;i++){
        let x=.86*Math.cos(tau*i/10), z=.86*Math.sin(tau*i/10);
        rod(leaf,bright,[x,rim-.44,z],[x,rim+.44,z],.14);
      }
      rod(leaf,fog,[0,rim-.45,0],[0,rim+.45,0],.85);
      beam(leaf,iron,[-3.2,rim,0],[1,rim,0],.8);
      for(let k=1;k<=7;k++){
        const x=k*29/8;
        box(leaf,ivory,x,y,1.24,.27,.17,.14,true);
        if(k%2===1)glow(leaf,fire,x,y,1.28,2.5);
      }
      for(let i=0;i<17;i++){
        const x=-20-i*.56;
        box(p,ochre,x,side*4.9,3.48,.2,.25,.32);
      }
    }
    for(let i=0;i<4;i++)box(leaf,oxide,-2.7,0,-.45+i*.51,1.65,5.65,.42);
    for(let i=0;i<9;i++)box(leaf,light,i*3.2+1.3,0,-.10,1.48,.07,.04);
    lightpost(p,13,-2.8,9.8,5);lightpost(p,13,2.8,9.8,5);lightpost(p,-30,-4.4,4,8);
    mark(p,'01',11.4,-3.32,5.85,5.3,1.98);
    for(const a of [10.9,-20.7]) {
      box(p,cyan,a,-3.36,7.8,.28,.25,.18,true);glow(p,cyan,a,-3.47,7.8,3.6);
    }
    return (f,t)=>{
      const q=progress(s,t)*s.stroke*rads;
      leaf.rotation.z=q;leaf.position.x=-20-rack.radiusM*q;
    };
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
    mark(span,'02    //    FREIGHT',0,-4.04,1.22,10,1.36);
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
    ring(p,steel,s.cx,0,5.96,r,.32,'z');ring(deckG,ochre,0,0,-2.4,r,.35,'z');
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
  const drives=[bascule(sites[0]),tower(sites[1]),swing(sites[2]),swing(sites[3]),retractor(sites[4])];
  const hull=group(scene,ship.x);
  function shell(profile,lo,hi,col){
    const s=new T.Shape(profile.map(([x,y])=>new T.Vector2(x,y)));
    const part=mesh(hull,new T.ExtrudeGeometry(s,{depth:hi-lo,bevelEnabled:false}),new T.MeshPhongMaterial({color:col,flatShading:true}),0,0,lo);
    part.rotation.x=-PI/2;
  }
  const lines=[[-3,-18],[-3.97,-16],[-3.97,7],[-3.25,10.5],[-1.65,12.9],[0,14],[1.65,12.9],[3.25,10.5],[3.97,7],[3.97,-16],[3,-18]];
  shell(lines,-.95,.57,'#922c1b');shell(lines,.57,2.7,'#21435b');shell(lines,2.7,2.87,ochre);shell(lines,2.87,3,'#294150');
  box(hull,light,0,-9.1,4.2,6.6,8.9,2.38);
  box(hull,rust,0,-9.1,5.43,7,9.12,.24);
  box(hull,slate,0,-7.75,6.06,6.28,5.3,1.13);
  box(hull,light,0,-7.75,6.8,6.74,5.82,.34);
  for(const d of [-1,1]){
    for(let k=0;k<6;k++){
      box(hull,k%4===0?cyan:ivory,(-2.5+k),-7.75+d*2.67,6.08,.8,.08,.72,true);
      box(hull,k%3?ivory:ink,-2.5+k,-9.1+d*4.46,4.3,.5,.08,.59,k%3!==0);
    }
    for(let j=0;j<5;j++)box(hull,ivory,3.16*d,-9.9+j*1.07,6,.06,.81,.7,true);
    for(let i=0;i<9;i++){
      const y=-14+i*2.4;
      ring(hull,ink,3.8*d,y,1.53,.49,.185,'x');
      beam(hull,steel,[3.78*d,y,2],[3.75*d,y+.2,2.99],.044);
    }
    mark(hull,'180',d*3.84,7.95,1.91,2.7,1.2,d>0?1.76:-1.76);
    glow(hull,d>0?'#44f0ba':red,3.33*d,-5,6.76,2.7);
    glow(hull,fire,3*d,-10,6.14,3.7);
    box(hull,oxide,d*2,5,3.05,2.75,8,.1);
  }
  mark(hull,'NIGHT WATCH',0,-18,1.7,4.6,1.15);
  for(let j=0;j<5;j++)box(hull,steel,0,1.3+j*1.76,3.03,7.1,.22,.17);
  // Square spar occupies the certified mast body, including the tip witness.
  const bands=[3,32];
  for(let j=0;j<6;j++){const z=7+j*4.45;bands.push(z-.87,z-.69,z-.68,z+.68);}
  for(const z of [9,15,23,28.6,31.77])bands.push(z-.13,z+.13);
  bands.sort((a,b)=>a-b);
  for(let j=1;j<bands.length;j++){
    const z=(bands[j]+bands[j-1])/2;
    const q=Math.abs(z-7-Math.round((z-7)/4.45)*4.45);
    const lit=[9,15,23,28.6,31.77].some(h=>Math.abs(z-h)<.13);
    const color=lit?(z>31?red:ivory):q<.68?rust:q<.87?ochre:light;
    box(hull,color,0,0,z,.72,.72,bands[j]-bands[j-1],lit);
  }
  for(let j=0;j<35;j++){
    const z=5+j*.67;
    rod(hull,iron,[-.21,-.335,z],[.21,-.335,z],.06);
  }
  for(const side of [-1,1])rod(hull,steel,[side*.2,-.335,4],[side*.2,-.335,28.1],.06);
  for(const z of [9,15,23,28.6,31.77]){
    const tint=z===31.77?red:ivory;
    glow(hull,tint,.15,-.38,z,z===31.77?5.1:2.75,true);
  }
  const pin=group(scene,0,90,0);
  ring(pin,red,0,0,0,1.16,.063);glow(pin,red,0,-.8,0,6.7,true);
  const q=30*rads;
  pin.position.copy(V(-20-6*q+29.5*Math.cos(q)-.5*Math.sin(q),90,10+29.5*Math.sin(q)+.5*Math.cos(q)));
  pin.visible=false;
  return (f,t,witness)=>{
    for(const drive of drives)drive(f,t);
    hull.position.z=-mastY(f,t);
    pin.visible=witness&&Math.abs(t-60)<.03;
  };
}
