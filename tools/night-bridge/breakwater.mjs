// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {PI,ink,iron,slate,steel,fog,fire,ochre,oxide,ivory,cyan} from './foundry.mjs';
import {progress,rack} from './yard.mjs';

const paint='#cc622d', buff='#faa83b', zinc='#96abb8';
const pitch=PI/6; // 6 m radius, illustrative marks every 5 degrees

// Fab detail strictly within the local truss-bound:
// x 0..29, y ±3.25, z -1..2. The full-size tip is a separate box.
function leafDeck(g,{box,solid,beam,rod,glow}){
  box(g,slate,14.5,0,-.187,29,5.86,.20);
  for(let i=0;i<8;i++){
    const x=1.8125+3.625*i;
    box(g,'#596874',x,0,-.07,3.60,5.5,.035);
    box(g,'#dfdbc9',x,0,-.048,1.65,.098,.005);
    for(const side of [-1,1]){
      box(g,buff,x,2.31*side,-.049,3.59,.078,.006);
      beam(g,iron,[x-1.71,2.69*side,-.893],[x+1.71,-2.69*side,-.893],.115);
    }
  }
  // Five continuous I-stringers on diaphragms, web stiffeners and walk rails.
  for(let i=-2;i<=2;i++){
    const y=1.22*i;
    box(g,iron,14.5,y,-.565,29,.085,.61);
    for(const z of [-.851,-.32])box(g,steel,14.5,y,z,29,.32,.08);
  }
  for(let j=0;j<=8;j++){
    const x=.28+3.555*j;
    box(g,iron,x,0,-.61,.19,5.77,.58);
    box(g,paint,x,0,-.937,.29,5.75,.08);
  }
  for(const side of [-1,1]){
    const y=side*2.95;
    solid(g,paint,14.5,y,-.47,29,.40,.88);
    for(const z of [-.92,-.066])box(g,ochre,14.5,y,z,29,.60,.10);
    solid(g,paint,14.5,y,1.78,29,.39,.33);
    box(g,buff,14.5,y,1.96,29,.476,.072);
    for(const h of [.41,.93])rod(g,zinc,[.035,side*2.68,h],[28.965,side*2.68,h],.063);
    for(let i=0;i<=8;i++){
      const x=.28+3.555*i;
      solid(g,paint,x,y,.66,.27,.27,2.31);
      if(i<8){
        beam(g,paint,[x,y,i%2?1.71:-.44],[x+3.555,y,i%2?-.44:1.71],.235);
        box(g,zinc,x+1.77,side*2.68,.43,.066,.066,1.14);
      }
      for(const z of [-.47,1.69]){
        box(g,'#9b3b1e',x,3.126*side,z,.54,.132,.48);
        for(const dx of [-.155,.155])for(const dz of [-.124,.124]){
          rod(g,zinc,[x+dx,3.18*side,z+dz],[x+dx,3.232*side,z+dz],.081);
        }
      }
      if(i%2===0){
        box(g,ink,x,3.113*side,1.38,.36,.22,.178);
        box(g,ivory,x,3.11*side,1.248,.26,.23,.11,true);
        glow(g,fire,x,3.205*side,1.248,i===8?5:3.25,i===8);
      }
    }
  }
}

// Paired external cheek plates: throughout the 80° stroke the ballast
// stays outside the ±3.25 m truss corridor. The ideal rack, not this
// tooth illustration or the ballast, is what the mechanism card checks.
function rocker(leaf,p,d,{box,solid,mesh,rod,ring,plate,finish,mark}){
  const y=d*3.98, at=(offset)=>y+d*offset;
  const start=-175*PI/180,end=-PI/2;
  function sector(lo,hi,thick,offset,tint){
    const shape=new T.Shape();
    shape.absarc(0,0,hi,start,end,false);
    shape.absarc(0,0,lo,end,start,true);
    shape.closePath();
    const geo=new T.ExtrudeGeometry(shape,{depth:thick,curveSegments:22,
      bevelEnabled:true,bevelSize:.023,bevelThickness:.023,bevelSegments:1});
    // Normalise the cap UVs. Default extrusion coordinates are world units.
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(uv.getX(i)+6)/6,(uv.getY(i)+6)/6);
    mesh(leaf,geo,finish.panel(tint),0,at(offset)+thick/2,0);
  }
  sector(.39,5.85,.54,0,'#864022');
  sector(4.99,5.78,.76,0,paint);
  sector(5.70,5.846,.89,0,'#acc2c6');
  sector(4.88,5.04,.87,0,ochre);
  sector(1.93,2.10,.78,0,paint);
  for(const angle of [-174,-147,-119,-91]){
    const rib=shopLine(angle);
    solid(rib,paint,3.28,0,0,3.52,.78,.158);
    box(rib,buff,3.27,d*.393,0,3.5,.032,.064);
  }
  function shopLine(angle){
    const a=new T.Group();a.position.z=-y;a.rotation.z=angle*PI/180;
    leaf.add(a);return a;
  }
  for(let i=0;i<=17;i++){
    const tooth=shopLine(-90-i*5);
    box(tooth,steel,5.97,0,0,.285,.704,.191);
    for(const r of [5.2,5.49]){
      rod(tooth,iron,[r,.36*d,0],[r,.416*d,0],.137);
      rod(tooth,zinc,[r,.416*d,0],[r,.457*d,0],.078);
    }
  }
  for(let j=0;j<3;j++){
    const a=shopLine(-160+j*28);
    rod(a,'#562b1c',[3.48,d*.266,0],[3.48,d*.298,0],1.34);
    rod(a,'#373136',[3.48,d*.298,0],[3.48,d*.324,0],1.17);
    rod(a,'#a34e29',[3.48,d*.324,0],[3.48,d*.349,0],.85);
  }
  // Split rear weights inside the outboard cheeks; they stay above
  // the track as the leaf rolls. Bolted retainers wrap the cast pack.
  solid(leaf,'#663321',-2.54,y,.02,5.09,1.18,1.08);
  for(let k=0;k<4;k++){
    plate(leaf,finish.concrete,'#a8a399',-3.35,y,.855+k*.5,3.16,1.2,.466);
  }
  solid(leaf,paint,-3.36,y,2.71,3.49,1.26,.28);
  for(const x of [-4.62,-2.07]){
    solid(leaf,iron,x,at(.593),1.12,.23,.15,3.49);
    for(let j=0;j<4;j++)rod(leaf,zinc,[x,at(.65),.855+j*.5],[x,at(.686),.855+j*.5],.11);
  }
  box(leaf,ink,-3.34,at(.607),1.6,2.05,.026,.74);
  mark(leaf,'4 × CW',-3.34,at(.62),1.6,1.86,.6,d>0?PI:0,'#d6d8ca');

  // Hub, axle and shoulder. The webs front and back close on the axle,
  // without a decorative shaft through the proof body.
  solid(leaf,paint,.69,d*3.50,.23,1.245,.50,1.58);
  rod(leaf,oxide,[0,at(-.53),0],[0,at(.54),0],3.31);
  rod(leaf,iron,[0,at(.54),0],[0,at(.63),0],2.84);
  ring(leaf,ochre,0,at(.644),0,1.37,.052);
  rod(leaf,steel,[0,at(.63),0],[0,at(.727),0],1.57);
  rod(leaf,ink,[0,at(.727),0],[0,at(.761),0],1.29);
  rod(leaf,zinc,[0,at(.761),0],[0,at(.89),0],.88);
  for(let i=0;i<12;i++){
    const x=1.075*Math.cos(PI*i/6),z=1.075*Math.sin(PI*i/6);
    rod(leaf,ink,[x,at(.63),z],[x,at(.676),z],.241);
    rod(leaf,zinc,[x,at(.676),z],[x,at(.743),z],.166);
  }
  solid(p,iron,-24.34,y,3.537,10.42,1.41,.27);
  box(p,steel,-24.34,y,3.731,10.4,1.194,.121);
  for(let i=0;i<18;i++){
    const x=-20+(.5-i)*pitch;
    box(p,zinc,x,y,3.942,.189,.91,.30);
    for(const s of [-1,1])rod(p,steel,[x,y+s*.54,3.782],[x,y+s*.54,3.87],.087);
  }
}

export function rollingLift(s,scene,shop,bank,lightpost){
  const {group,box,rod,solid,mark,glow,plate,finish,pool,mesh}=shop;
  const p=group(scene,0,s.y),leaf=group(p,-20,0,10);
  bank(p,10.14,42);
  bank(p,-46,-31);
  plate(p,finish.concrete,'#818894',-25.3,0,1.23,11.4,10.3,4.38);
  box(p,iron,-25.3,0,3.31,11.4,10.45,.24);
  leafDeck(leaf,shop);
  for(const d of [-1,1])rocker(leaf,p,d,shop);
  // Exact 1 × 6.5 × 3 m solid. Safety paint is a face, not extra geometry.
  const cap=finish.panel('#b4552d'),striped=finish.caution.clone();
  cap.roughness=.77;striped.roughness=.73;
  const tip=mesh(leaf,new T.BoxGeometry(1,3,6.5),[striped,cap,cap,cap,striped,striped],29.5,0,.5);
  tip.castShadow=tip.receiveShadow=true;
  lightpost(p,13,-2.8,9.8,5);lightpost(p,13,2.8,9.8,5);
  // Narrow inspection walk and amber flood, beyond the moving cheek.
  plate(p,finish.concrete,'#868689',-25.3,-6.025,1.23,11.4,1.78,4.38);
  solid(p,iron,-25.3,-6.025,3.406,11.4,1.79,.15);
  pool(p,-23.8,-6.025,3.483,2.1);
  for(let j=0;j<8;j++){
    const x=-30.7+1.53*j;
    box(p,ochre,x,-6.85,3.973,.074,.074,1.034);
    if(j<7)for(const z of [3.936,4.46])rod(p,ochre,[x,-6.85,z],[x+1.53,-6.85,z],.071);
  }
  // Support the luminaire at the landward end: keep the camera's view of
  // the rear pack and the rail unobstructed.
  solid(p,ink,-30.5,-6.54,3.76,.54,.51,.61);
  rod(p,iron,[-30.5,-6.54,3.76],[-30.5,-6.54,15.72],.197);
  rod(p,steel,[-30.5,-6.54,14.42],[-24.56,-6.54,14.42],.166);
  rod(p,steel,[-30.5,-6.54,15.69],[-24.56,-6.54,14.42],.086);
  solid(p,iron,-24.56,-6.54,14.32,1.17,.62,.27);
  box(p,ivory,-24.56,-6.54,14.12,.96,.53,.137,true);
  glow(p,fire,-24.56,-6.54,14.12,7.6,true);
  // Fixed pier ID and inspection ladder; no floating text.
  for(let i=0;i<20;i++)box(p,steel,12.145,-3.341,.42+i*.355,.403,.087,.052);
  for(const x of [11.93,12.36])box(p,ochre,x,-3.325,3.782,.057,.134,7.246);
  solid(p,iron,11.068,-3.298,5.806,1.39,.125,1.44);
  mark(p,'01',11.068,-3.3605,5.806,1.35,1.16);
  plate(p,finish.caution,'#ffffff',-25.4,-6.936,2.76,5,.057,.47);
  for(const a of [10.9,-20.7]){
    const y=a<0?-6.93:-3.36,z=a<0?2.86:7.8;
    box(p,cyan,a,y,z,.28,.25,.18,true);glow(p,cyan,a,y-.125,z,3.6);
  }
  return {faces:[cap,striped],drive(_f,t){
    const q=progress(s,t)*s.stroke*(PI/180);
    leaf.rotation.z=q;leaf.position.x=-20-rack.radiusM*q;
  }};
}
