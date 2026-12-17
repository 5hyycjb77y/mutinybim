// SPDX-License-Identifier: Apache-2.0
import {iron,ink,slate,steel,ochre,fire,fog,oxide,red,ivory,cyan} from './foundry.mjs';

// Backdrop only. A strip belongs to a single 120 m reach; chunking avoids
// drawing the far port in the gearing close-up.
export function harbour(scene,{group,box,rod,glow,beam,rnd,ring,mark,pool}){
  function crane(g,x,y,h,k){
    const tint=k===1?'#9d653b':'#876039', top=h+4;
    for(const d of [-1,1]){
      for(const n of [-1,1]){
        beam(g,tint,[x+4*d,y+5*n,2],[x+1.9*d,y+1.7*n,h],.74);
        beam(g,iron,[x-3*d,y+4*n,9],[x+1.9*d,y+1.7*n,h],.43);
      }
      box(g,tint,x+2*d,y,8,.6,9,.68);
      beam(g,ink,[x+5*k,y+d,top+8],[x-16*k,y+d,top+1.8],.14);
      beam(g,steel,[x+5*k,y+d,top+8],[x+10*k,y+d,top+1.8],.2);
      beam(g,tint,[x+5*k,y+d,top+8],[x,y+d,top],.43);
      for(let j=0;j<13;j++){
        const xx=x+(-16+j*2)*k;
        beam(g,tint,[xx,y+1.2*d,top],[xx+k,y+1.2*d,top+1.8],.19);
        beam(g,tint,[xx+k,y+1.2*d,top+1.8],[xx+2*k,y+1.2*d,top],.19);
      }
      box(g,tint,x-3*k,y+d*1.2,top+1.8,26,.32,.28);
    }
    box(g,iron,x,y,h,6,6,1.2);
    box(g,slate,x,y,h+2,6,5,3);
    box(g,ivory,x,y-2.52,h+2,4.7,.06,1,true);
    box(g,tint,x-3*k,y,top,26,3,.54);
    box(g,slate,x+9*k,y,top+1,3,3.4,3);
    for(let i=0;i<2;i++)rod(g,steel,[x-(12+i)*k,y,top],[x-12.45*k,y,top-9],.068);
    box(g,ochre,x-12.45*k,y,top-9,.9,.78,.72);
    box(g,red,x+5*k,y,top+8,.52,.52,.72,true);
    glow(g,red,x+5*k,y,top+8,3.4);
  }
  for(let n=-1;n<6;n++){
    const p=group(scene,0,n*120);p.userData.backdrop=true;
    for(const d of [-1,1]){
      const x=d*20;
      for(let i=0;i<4;i++) {
        const y=i*30+15;
        box(p,iron,55*d,y,.56,70,29.98,2.82);
        box(p,iron,x+.27*d,y,1.78,.48,29.92,.5);
        box(p,ochre,x+.18*d,y,2.09,.42,29.98,.16);
        for(let j=0;j<8;j++){
          const by=y-14+j*3.75;
          box(p,ink,x+.04*d,by,.35,.14,.72,2.7);
        }
        const x0=d*22;
        if(i!==3){
          rod(p,steel,[x0,y,2],[x0,y,9],.17);
          beam(p,iron,[x0,y,9],[x0-d*1.53,y,9.31],.22);
          box(p,ivory,x0-d*1.53,y,9.19,.82,.52,.17,true);
          glow(p,fire,x0-d*1.53,y,9.15,5,true);
          pool(p,26.15*d,y,1.976,12);
          box(p,fire,x+.07*d,y,.73,.16,4.4,.14,true);
        }
      }
      for(let k=0;k<7;k++){
        const y=4+k*17;
        const wide=10+rnd()*13,x0=(60+rnd()*19)*d,h=8+rnd()*26;
        box(p,k%3===1?slate:ink,x0,y,h/2,wide,12,h);
        box(p,iron,x0,y,h,wide+1,12.4,1.05);
        for(let j=0;j<5;j++){
          if (rnd()>.36)box(p,rnd()>.4?ivory:cyan,x0-wide*.5+2+j*(wide-4)/4,y-6.1,h-2,1.27,.09,.72,true);
          if (rnd()>.18)box(p,rnd()>.27?fire:cyan,x0-wide*.501*d,y-4+j*2,h*.65,.18,1.55,.55,true);
        }
        if(k%2===1){
          const stack=25+rnd()*29;
          rod(p,iron,[x0,y,h],[x0,y,h+stack],1.7);
          for(let j=0;j<4;j++)rod(p,j%2?fog:oxide,[x0,y,h+stack-j*2],[x0,y,h+stack-j*2-1.89],1.86);
          box(p,red,x0,y,h+stack,.48,.48,.61,true);
        }
      }
      if(d<0)crane(p,-48,37+n,18+4*rnd(),d);
      if(d>0)crane(p,48,112,18+3*rnd(),d);
      for(let c=0;c<6;c++){
        const h=6+Math.floor(rnd()*10),x0=(40+8*(c%2))*d,y=10+Math.floor(c/2)*13;
        rod(p,c%2?iron:steel,[x0,y,2],[x0,y,h],6.6);
        for(const z of [3,h*.72,h])ring(p,slate,x0,y,z,3.32,.088,'z');
        box(p,ivory,x0-3.33*d,y,h-.85,.12,1,.17,true);
      }
      box(p,'#203849',34*d,59,5.9,16,20,8.4);
      box(p,steel,34*d,59,10.35,16.6,21,.66);
      for(let i=0;i<12;i++){
        box(p,iron,25.94*d,50+i*1.61,5.9,.28,.27,8.4);
        box(p,i%3===0?ochre:ivory,25.87*d,50+i*1.61,8,.22,.87,1,true);
      }
      for(let j=0;j<7;j++){
        const x0=d*(25+(j%3)*2.85),y=8+Math.floor(j/3)*13;
        for(let k=0;k<1+rnd()*2;k++){
          const z=3.35+k*2.69;
          box(p,[oxide,slate,steel,ochre][Math.floor(rnd()*4)],x0,y,z,2.63,11.67,2.61);
          for(let i=0;i<7;i++)box(p,iron,x0-1.34*d,y-5.1+1.7*i,z,.07,.1,2.45);
        }
      }
    }
    if(n===0||n===3){
      const cabin=group(p,28,79);
      box(cabin,iron,0,0,7,5.6,5.6,12);
      box(cabin,steel,0,0,13,7.9,7.9,.62);
      box(cabin,slate,0,0,14.72,6.81,6.81,3.1);
      box(cabin,iron,0,0,16.4,7.9,7.9,.46);
      for(let j=-2;j<=2;j++) {
        box(cabin,ivory,j*1.24,-3.44,14.92,1.02,.08,1.68,true);
        box(cabin,'#ffe295',-3.44,j*1.24,14.92,.08,1.02,1.68,true);
      }
      mark(cabin,'180',0,-2.8,10,2.8,1.02);
      glow(cabin,fire,-3.52,-1.8,14.9,6);
      rod(cabin,fog,[0,0,16.4],[0,0,23.3],.14);
      box(cabin,red,0,0,23.3,.34,.34,.6,true);
    }
  }

}
