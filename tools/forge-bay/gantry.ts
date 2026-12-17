// SPDX-License-Identifier: Apache-2.0
/** Service architecture beyond the press and outside the transfer corridor. */
import * as T from "three";
import { assembly, brass, black, chrome, enamel, ochre, seam, steel, yellow, type Shop } from "./foundry";

export function serviceGallery(scene:T.Scene,d:Shop){
  const {box,rod,drum,ring,pool,light,glow}=d;
  const bay=assembly(scene);
  const side=assembly(scene);
  // The eastern pump gallery occupies X ≥ 27.93 m. The west stairs,
  // door and guard posts sit behind the shutter line's maintenance aisle.
  for(const y of [3,9,15]){
    box(side,[30.52,y,5.6],[.32,5.98,11.2],seam);
    box(side,[30.32,y,6],[.08,5.76,3.32],black);
    for(let i=0;i<8;i++)for(let k=0;k<4;k++){
      const tint=[0x375067,0x172736,0x4f708d,0x1c344b,0x273c50][(i+7*k+y)%5]!;
      box(side,[30.26,y-2.45+i*.7,4.83+k*.78],[.06,.64,.71],tint,0,0,true);
    }
    for(const z of [3.94,4.2,8.14])rod(side,[30.04,y-3,z],[30.04,y+3,z],.092,steel);
    box(side,[30.16,y,3.76],[.41,5.79,.13],steel);
    rod(side,[30.13,y-2.84,4.4],[30.13,y+2.84,7.62],.062,seam,8);
    rod(side,[30.13,y+2.84,4.4],[30.13,y-2.84,7.62],.062,seam,8);
    light(side,[29.98,y,3.58]);
    pool(bay,[29.2,y,.015],6.1,7.7,0xff8325,.63);
  }
  for(const [x,y,z] of [[29.8,9,3.35],[21.08,17.53,3.89],[29.86,15.07,3.38]] as const){
    const lamp=new T.PointLight(0xff9a42,39,7.7,1.7);
    lamp.position.set(x,y,z);side.add(lamp);
  }
  // Cast-iron bolted risers at the back, behind the stock stand.
  for(let i=0;i<4;i++){
    const x=24.6+i*.75;
    drum(bay,[x,17.4,2],.196,4,i===1?ochre:steel);
    for(const z of [.26,1.5,3.52]){
      drum(bay,[x,17.4,z],.23,.12,seam);
      ring(bay,[x,17.4,z],.225,.012,chrome);
      d.pinCircle(bay,[x,17.4,z+.063],.215,12,.018,brass);
    }
    rod(bay,[x,17.41,3.94],[x,17.85,3.94],.193,steel);
  }
  // A deck, grated steps, midrail and kick plates. Treads are 160 mm high.
  for(let i=0;i<12;i++){
    const y=8.95+i*.27,z=.16+i*.16;
    box(bay,[28.64,y,z],[1.22,.27,.084],steel,.012);
    box(bay,[28.64,y-.125,z+.021],[1.19,.023,.044],yellow);
    for(let j=-2;j<=2;j++)box(bay,[28.64,y+.045*j,z+.043],[1.16,.012,.006],black);
  }
  for(const x of [28.05,29.23]){
    rod(bay,[x,8.83,.06],[x,12.14,1.96],.076,seam,6);
    for(const z of [.53,1.08]){
      rod(bay,[x,8.88,z+.16],[x,12.03,z+1.98],.031,yellow);
      rod(bay,[x,12.03,z+1.98],[x,16.9,z+1.98],.031,yellow);
    }
    for(let j=0;j<8;j++){
      const y=8.89+1.04*j,z=Math.min(.16+.607*j,1.98);
      rod(bay,[x,y,z-.1],[x,y,z+1.08],.028,yellow);
    }
    for(const y of [12.14,14.4,16.78])box(bay,[x,y,.95],[.138,.138,1.9],seam);
    box(bay,[x,14.44,2.04],[.06,4.85,.15],ochre);
  }
  box(bay,[28.65,14.44,1.9],[1.41,4.89,.16],steel,.02);
  for(const x of [20.98,28.64]){
    const z=x<22?0:1.98;
    // Low service doorway; no labels above the ladle.
    box(bay,[x,17.95,z+1.01],[1.28,.11,2.02],black);
    box(bay,[x,17.87,z+.98],[1.08,.07,1.96],enamel,.018);
    box(bay,[x,17.82,z+1.48],[.84,.044,.56],black);
    box(bay,[x,17.79,z+1.48],[.75,.017,.45],0xed934a,0,0,true);
    for(let j=-1;j<=1;j++)box(bay,[x+j*.2,17.77,z+1.48],[.024,.045,.47],seam);
    box(bay,[x+.34,17.8,z+.9],[.23,.09,.043],chrome);
    if(!z){light(bay,[x,17.57,3.98]);glow(bay,[x,17.78,z+1.44],2.4,1.8,0xff732c,.28);}
  }
  for(const x of [20.06,21.9,27.99,29.28]){
    const y=x<23?17.12:8.36;
    box(bay,[x,y,.04],[.35,.35,.08],black);
    drum(bay,[x,y,.47],.113,.88,yellow,18);
    for(const z of [.62,.76])drum(bay,[x,y,z],.116,.084,black,18);
    drum(bay,[x,y,.92],.114,.053,steel);
    pool(bay,[x,y,.006],1.1,1.1,0,.86);
  }
  return side;
}
