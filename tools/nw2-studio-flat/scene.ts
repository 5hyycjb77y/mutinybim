// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Settings } from "./model";

export function makeScene(canvas:HTMLCanvasElement) {
  const scene=new T.Scene();
  const cam=new T.PerspectiveCamera(37,1,.1,35);
  const look=new T.Vector3(1.02,.8,.1);
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.86;
  let mat:Record<string,T.MeshStandardMaterial>={};
  for(const id of ["wood","wall","edge","metal","accent","fabric","dark","warning","danger","glass"])
    mat[id]=new T.MeshStandardMaterial({roughness:id==="metal"?.29:.84,metalness:id==="metal"?.35:0});
  mat.glass.emissiveIntensity=.32;
  const box=(parent:T.Object3D, c:number[], d:number[], m:string)=>{
    const dims=d as [number,number,number];
    const shape=Math.min(...d)>.15 && (m==="accent"||m==="glass"||m==="fabric") ? new RoundedBoxGeometry(...dims,2,.016) : new T.BoxGeometry(...dims);
    const o=new T.Mesh(shape,mat[m]);
    o.position.set(...c as [number,number,number]);o.castShadow=true;o.receiveShadow=true;
    parent.add(o);return o;
  };
  const parent=(p:T.Object3D,x:number,y:number,z:number)=>{const n=new T.Group();n.position.set(x,y,z);p.add(n);return n};
  const shell=parent(scene,-.01,0,0);
  for(let k=0;k<29;k++) box(shell,[1.64,-.065,-3.42+k*.242],[4,.13,.239],k%4===2?"wall":"wood");
  box(shell,[-.28,1.3,0],[.18,2.6,7],"wall");
  box(shell,[1.64,1.3,3.49],[4,2.6,.08],"wall");
  box(shell,[-.17,.055,0],[.05,.11,7],"edge");
  box(shell,[1.64,.055,3.42],[4,.11,.05],"edge");
  // Picture books, joinery and side lighting make the dimensioned volumes feel occupied.
  for(let j=0;j<4;j++) box(shell,[-.14, .55+j*.47,-3.18],[.16,.018,.42],"edge");
  for(let j=0;j<11;j++) box(shell,[-.14,.62+(j%4)*.47,-3.16+(j%3)*.12],[.105,.14+(j%3)*.025,.075], j%2?"fabric":"metal");
  box(shell,[2.43,.012,.13],[2.25,.022,2.08],"dark");
  for(let j=0;j<9;j++) box(shell,[2.43,.025,-.755+j*.22],[2.25,.002,.009],"metal");
  for(const y of [-.86,.86]) box(shell,[-.12,1.34,y],[.27,2.25,.085],"edge");
  box(shell,[-.12,2.43,0],[.27,.09,1.8],"edge");
  const hinge=parent(shell,0,.4,0);
  const core=box(hinge,[1,0,0],[2,.3,1.6],"accent");
  const ends=[box(hinge,[1.98,0,0],[.04,.3,1.604],"edge"),box(hinge,[.02,0,0],[.04,.3,1.604],"edge")];
  box(hinge,[1,.14,0],[1.87,.024,1.42],"fabric");
  for(const z of [-.35,.35]) box(hinge,[.21,.16,z],[.31,.027,.52],"wall");
  for (let j=0;j<8;j++) box(hinge,[.55+j*.158,.158,0],[.012,.005,1.34],"metal");
  const shade=parent(shell,1.3,1.8,0);
  const pendant=box(shade,[0,.12,0],[.4,.24,.4],"glass");
  for(const z of [-.2,.2]) box(shade,[0,.023,z],[.4,.05,.012],"edge");
  box(shade,[0,.483,0],[.007,.486,.007],"metal");
  const bulb=new T.PointLight(0xffffff,13,4,2);bulb.position.set(0,.11,0);shade.add(bulb);
  const path=new T.BufferGeometry().setFromPoints(Array.from({length:91},(_,i)=>new T.Vector3(2*Math.cos(i*Math.PI/180),.4+2*Math.sin(i*Math.PI/180),.825)));
  const arcMat=new T.LineDashedMaterial({color:0xffffff,dashSize:.038,gapSize:.035,transparent:true,opacity:.64});
  const arc=new T.Line(path,arcMat);arc.computeLineDistances();shell.add(arc);
  const desk=parent(shell,.38,.75,-1.12);box(desk,[.3,0,0],[.6,.055,1.2],"wood");
  const support=box(shell,[1,.39,-.795],[1.2,.66,.39],"edge");
  const book=parent(shell,.03,0,1.52),slide=parent(book,0,0,0);
  box(slide,[.5,1.05,0],[1,2.1,.35],"wood");
  for(let j=0;j<4;j++) {
    box(slide,[.5,.35+j*.47,-.191],[.94,.033,.17],"edge");
    for(let k=0;k<7;k++) box(slide,[.14+k*.113,.46+j*.47,-.21],[.082,.16+(k%3)*.033,.094],["wall","accent","metal","fabric"][(k+j)%4]);
  }
  const guest=parent(slide,.95,.4,0);
  box(guest,[0,0,-1],[.9,.22,2],"fabric");
  box(guest,[0,.115,-.24],[.67,.057,.36],"wall");
  const rest=parent(shell,.57,0,-2.55);
  box(rest,[.42,.4,0],[.61,.21,.73],"fabric");
  box(rest,[.14,.72,0],[.18,.7,.73],"edge");
  for(const z of [-.39,.39])box(rest,[.4,.53,z],[.52,.14,.06],"wood");
  const contact=new T.Mesh(new T.SphereGeometry(.061,18,9),mat.danger);shell.add(contact);
  const spot=new T.PointLight(0xffffff,11,7);spot.position.set(2,2.5,-2.5);scene.add(spot);
  const amb=new T.HemisphereLight(0xffffff,0xffffff,.76);scene.add(amb);
  const sun=new T.DirectionalLight(0xffffff,.95);sun.position.set(3,6,2);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-5});scene.add(sun);
  function scheme(root:HTMLElement){
    const css=getComputedStyle(root); const token=(k:string)=>css.getPropertyValue("--mutiny-"+k).trim();
    const col=(k:string)=>new T.Color(token(k));
    const mix=(a:string,b:string,r:number)=>col(a).lerp(col(b),r);
    mat.wood.color.copy(mix("muted","warning",.3));
    mat.wall.color.copy(mix("panel","text",.28));
    mat.edge.color.copy(mix("border","text",.15));
    mat.metal.color.copy(col("muted")); mat.fabric.color.copy(mix("text","accent",.18));
    mat.dark.color.copy(col("canvas")); mat.accent.color.copy(col("accent"));
    mat.warning.color.copy(col("warning")); mat.danger.color.copy(col("danger"));
    mat.glass.color.copy(mix("text","warning",.62));mat.glass.emissive.copy(col("warning"));
    renderer.toneMappingExposure=root.closest("[data-mutiny-scheme=light]")?1.1:.86;
    scene.background=col("canvas");scene.fog=new T.Fog(col("canvas"),8,19);
    bulb.color.copy(mix("text","warning",.58));spot.color.copy(mix("text","warning",.18));
    amb.groundColor.copy(col("muted"));arcMat.color.copy(col("selection"));
  }
  function draw(s:Settings,a:number, hit:number|null, bk:number, zoom:number){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h) return;
    if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio())) renderer.setSize(w,h,false);
    cam.aspect=w/h;cam.fov=w<h?47:36;cam.updateProjectionMatrix();
    const tight=zoom+(w<h?.05:0);
    cam.position.set(5.12-tight*.7,3.47-tight*.43,-5.22+tight*2.25);
    cam.lookAt(look.x+.07*tight,look.y+.25*tight,look.z+.3*bk);
    hinge.rotation.z=a*Math.PI/180;
    shade.position.set(s.x,s.h,0);
    const strike=hit!==null&&Math.abs(a-hit)<.2;
    core.material=strike?mat.danger:mat.accent; for(const e of ends)e.material=strike?mat.danger:mat.edge;
    pendant.material=strike?mat.danger:mat.glass;contact.visible=strike;
    if(strike){const ang=a*Math.PI/180;contact.position.set(1.97*Math.cos(ang),.4+1.97*Math.sin(ang),0);}
    desk.rotation.z=s.desk?0:Math.PI/2;support.visible=s.desk;
    book.rotation.y=Math.min(1,bk*3)*Math.PI/2;slide.position.x=Math.max(0,Math.min(1,bk*3-1))*.6;
    guest.rotation.x=(1-Math.max(0,Math.min(1,bk*3-2)))*Math.PI/2;
    renderer.render(scene,cam);
  }
  return {scheme,draw,dispose:()=>renderer.dispose()};
}
