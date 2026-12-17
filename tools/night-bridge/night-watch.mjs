// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {PI,ink,iron,steel,fog,fire,ochre,oxide,ivory,red,cyan} from './foundry.mjs';

// Build only between chine stations, never inflate with a smooth hull.
// Local envelope: hull ±4 × [-18,14] × [-1,3.2], wheelhouse
// ±3.6 × [-14,-4] × [3,7]. Profiles below are in model metres.
export function nightWatch(g,shop){
  const {finish,mesh,rod,ring,glow,mark,box,beam,solid}=shop;
  const light='#f1e9d1',navy='#1d4357';
  // y, topside half-beam, sheer height, half-beam at waterline
  const lines=[
    [-18,2.75,3.18,2.23],[-17.7,3.2,3.145,2.68],[-16.28,3.68,3.075,3.29],
    [-14,3.72,3.001,3.49],[-4,3.72,3.001,3.49],[1.4,3.72,2.65,3.49],
    [4.75,3.72,2.56,3.49],[7,3.62,2.59,3.26],[9.24,3.21,2.714,2.57],
    [11.37,2.46,2.92,1.58],[13.02,1.15,3.11,.58],[14,.055,3.19,.03]
  ];
  const triangle=(x,y,z)=>[x,z,-y];
  function strip(stations,material){
    const pos=[],uv=[];
    for(let i=1;i<stations.length;i++){
      const a=stations[i-1],b=stations[i];
      for(const [x,y] of [[0,0],[1,0],[0,1],[1,0],[1,1],[0,1]]){
        pos.push(...(x?b:a)[y]);uv.push((i-1+x)/(stations.length-1),y);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.computeVertexNormals();material.side=T.DoubleSide;
    mesh(g,geo,material,0,0,0);
  }
  const levels=([y,w,h,b])=>[[b*.65,-.99],[b,.31],[b+.035,.56],[w,h-.39],
    [w+.073,h-.38],[w+.073,h-.205],[w+.061,h-.106],[w,h]];
  const paints=['#74241a','#a04124',navy,iron,ink,'#efa445',navy].map(finish.panel);
  for(let i=0;i<paints.length;i++){
    for(const d of [-1,1]){
      strip(lines.map(row=>levels(row).slice(i,i+2).map(([x,z])=>triangle(x*d,row[0],z))),paints[i]);
    }
    for(const row of [lines[0],lines.at(-1)]){
      strip(levels(row).slice(i,i+2).map(([x,z])=>[triangle(-x,row[0],z),triangle(x,row[0],z)]),paints[i]);
    }
  }
  const nonskid=finish.panel('#456372');nonskid.roughness=.81;
  strip(lines.map(([y,w,h])=>[triangle(-w,y,h),triangle(w,y,h)]),nonskid);
  // Raised heel shoe bridges the sheer line and the spar sole at 3 m.
  solid(g,iron,0,0,2.857,1.68,1.56,.419);
  solid(g,ochre,0,0,3.09,1.43,1.24,.152);
  for(const x of [-.53,.53])for(const y of [-.38,.38])rod(g,steel,[x,y,3.154],[x,y,3.197],.138);
  mark(g,'NIGHT WATCH',0,-18,1.75,3.49,.78,0,'#e1d9bd');
  for(const d of [-1,1]){
    for(let i=0;i<8;i++){
      const y=-13.6+i*2.68;
      ring(g,ink,3.813*d,y,1.47,.488,.157,'x');
      rod(g,steel,[3.76*d,y,1.947],[3.72*d,y+.147,y>-4?2.47:2.95],.053);
    }
    // Fairleads and aft deck bitts are below the rail of the hull box.
    for(const y of [4.4,7.41,9.4]){
      solid(g,iron,d*2.29,y,2.75,.41,.64,.49);
      for(const k of [-1,1])rod(g,ink,[d*2.29,y+.144*k,2.944],[d*2.29,y+.144*k,3.16],.146);
    }
    for(let i=0;i<5;i++)solid(g,oxide,d*1.078,2.61+i*1.54,2.766,2.05,1.47,.53);
    box(g,ochre,d*2.123,5.44,2.80,.076,7.68,.56);
  }
  // Chamfered aft house on a coaming, service doors and a protected
  // exterior stair on the aft-starboard corner.
  solid(g,'#204555',0,-9,3.17,5.99,9.56,.32);
  solid(g,light,0,-9,4.22,5.4,9.12,2.02);
  for(const d of [-1,1]){
    const x=d*2.79;
    for(let j=0;j<5;j++){
      const y=-11.12+j*1.37;
      rod(g,iron,[x*.942,y,4.3],[x*.989,y,4.3],.534);
      rod(g,j%3?ivory:navy,[x*.989,y,4.3],[x,y,4.3],.36,j%3!==0);
    }
    rod(g,ink,[d*2.56,-13.46,3.12],[d*2.56,-13.46,5.19],.29);
    box(g,navy,1.63*d,-13.563,4.31,.89,.098,.778);
    box(g,ivory,1.63*d,-13.619,4.31,.731,.035,.62,true);
    box(g,steel,1.63*d,-13.65,4.31,.042,.06,.682);
    box(g,steel,.44*d,-13.659,4.098,.086,.137,1.84);
    for(const z of [3.88,4.57])box(g,iron,d*.387,-13.737,z,.146,.127,.073);
  }
  solid(g,'#8c5835',0,-13.613,4.082,.825,.122,1.793);
  box(g,iron,0,-13.701,4.565,.59,.052,.52);
  box(g,ivory,0,-13.731,4.566,.485,.041,.433,true);
  rod(g,ochre,[.22,-13.76,4.05],[.22,-13.859,4.05],.086);
  box(g,ink,0,-13.77,5.202,.638,.427,.165);
  box(g,ivory,0,-13.862,5.082,.52,.23,.094,true);
  glow(g,fire,0,-13.96,5.069,2.51);
  for(let i=0;i<9;i++)box(g,steel,3.117,-13.475+i*.315,3.28+i*.231,.682,.314,.093);
  for(let i=0;i<=2;i++)box(g,ochre,3.434,-13.46+i*1.27,3.74+.925*i,.057,.053,1.03);
  beam(g,ochre,[3.434,-13.46,4.254],[3.434,-10.913,6.105],.054);
  // Bridge wings, sloped pilothouse windows with steel reveals, sun visor.
  solid(g,oxide,0,-8.12,5.248,7.12,7.04,.192);
  solid(g,light,0,-7.68,5.553,5.445,5.074,.483);
  solid(g,navy,0,-7.68,6.012,5.069,4.84,1.055);
  for(const d of [-1,1]){
    for(let j=0;j<6;j++){
      const col=['#d5853f','#fbbc70','#ffe2a3','#fcdeb6','#93cfd7','#f3a75a'][j];
      const x=(j-2.5)*.919;
      const pane=mesh(g,new T.BoxGeometry(.827,.87,.087),new T.MeshBasicMaterial({color:col}),x,-7.68+d*2.65,6.134);
      pane.rotation.x=-.269*d;
    }
    for(let j=0;j<5;j++){
      const y=-7.68+(j-2)*1.022;
      const pane=mesh(g,new T.BoxGeometry(.078,.885,.919),new T.MeshBasicMaterial({color:j===3?cyan:'#ffda93'}),d*2.761,y,6.137);
      pane.rotation.z=-.276*d;
    }
    for(const dy of [-1,1]){
      beam(g,light,[d*2.61,-7.68+dy*2.535,5.7],[d*2.9,-7.68+dy*2.806,6.591],.196);
    }
    for(let i=0;i<5;i++){
      const x=(i-2)*.919;
      beam(g,iron,[x,-7.68+d*2.536,5.705],[x,-7.68+d*2.767,6.589],.103);
    }
    for(let i=0;i<4;i++){
      const y=-7.68+(i-1.5)*1.022;
      beam(g,iron,[d*2.64,y,5.701],[d*2.89,y,6.586],.106);
    }
    for(let i=0;i<6;i++)box(g,steel,d*3.42,-10.44+1.15*i,5.781,.047,.061,.889);
    for(const z of [5.704,6.195])rod(g,light,[d*3.42,-10.44,z],[d*3.42,-4.695,z],.041);
    box(g,d>0?'#50e4ac':red,d*3.095,-5.029,6.801,.209,.48,.174,true);
    glow(g,d>0?'#50e4ac':red,d*3.212,-5.029,6.81,2.73);
    glow(g,fire,d*2.2,-10.439,6.153,2.4);
  }
  solid(g,'#304b59',0,-7.68,6.59,6.388,6.062,.138);
  solid(g,light,0,-7.68,6.73,6.156,5.953,.19);
  solid(g,ochre,0,-7.68,6.85,5.666,5.496,.08);
  for(const x of [-1.7,1.7])solid(g,steel,x,-12.36,5.516,1.09,1.053,.588);

  // The spar is the complete checked box, not a narrower decorative pole.
  // Paint the ladder flush. Light bands are on the surface, never added
  // outside it, so even a grazing camera sees the true silhouette.
  const spar=finish.spar;
  mesh(g,new T.BoxGeometry(.72,29,.72),spar,0,0,17.5);
  for(const z of [9,15,23,28.6,31.77]){
    const tint=z>31?red:ivory;
    const light=new T.MeshBasicMaterial({color:tint,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    mesh(g,new T.BoxGeometry(.72,.164,.72),light,0,0,z);
    glow(g,tint,.125,-.36,z,z>31?5.1:2.75,true);
  }
  return spar;
}
