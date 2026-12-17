// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {add,lerp,moved,stageArc,OD} from './geometry.mjs';
import {obstacles,couponObstacle,couponStage} from './model.mjs';
const axis=new T.Vector3(0,1,0), rad=Math.PI/180;
const activePalette=(host,n)=>new T.Color(getComputedStyle(host).getPropertyValue('--mutiny-'+n).trim());
export function createScene(canvas,host){
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});}catch{return null;}
 renderer.setPixelRatio(Math.min(1.45,devicePixelRatio||1));renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 const s=new T.Scene(), c=new T.PerspectiveCamera(37,1,.035,53);c.up.set(0,0,1);
 const a=activePalette(host,'accent'),m=activePalette(host,'muted'),text=activePalette(host,'text'),danger=activePalette(host,'danger');
 const night=new T.Color('#101923'), lamp=new T.Color('#ffd29a'), oil=new T.Color('#3b6974');
 s.background=night;s.fog=new T.Fog(night,8,19);
 const mat=(color,metalness=.25,roughness=.5,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra});
 const dark=mat('#242c34',.38,.49), body=mat('#365968',.44,.55), face=mat('#567784',.48,.48), steel=mat('#a8bec4',.58,.34),
  edge=mat('#d1dce0',.57,.26), brass=mat('#ab7850',.50,.41), greased=mat('#384044',.68,.40), rubber=mat('#111618',.05,.80),
  stock=mat('#94c9cd',.42,.26), hot=mat(danger,.16,.28,{emissive:danger,emissiveIntensity:1.2}), warmth=mat(lamp,.05,.4,{emissive:lamp,emissiveIntensity:2.1}),
  cool=mat(a,.1,.40,{emissive:a,emissiveIntensity:1}), warning=mat('#d8a765',.18,.53),
  chalk=new T.LineDashedMaterial({color:'#f6d18a',dashSize:.040,gapSize:.020,transparent:true,opacity:.95,depthTest:false});
 const unit=new T.BoxGeometry(1,1,1);
 const group=(p,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g;};
 function obj(g,geometry,material,pos,shadow=true){
  const q=new T.Mesh(geometry,material);q.position.set(...pos);q.castShadow=shadow;q.receiveShadow=true;g.add(q);return q;
 }
 const rounds=new Map();
 function box(g,mt,x,y,z,l,w,h,r=0,shadow=true){
  if(r){const key=[l,w,h,r].join('/');if(!rounds.has(key))rounds.set(key,new RoundedBoxGeometry(l,w,h,2,r));return obj(g,rounds.get(key),mt,[x,y,z],shadow);}
  const mesh=obj(g,unit,mt,[x,y,z],shadow);mesh.scale.set(l,w,h);return mesh;
 }
 function cyl(g,mt,x,y,z,r,depth,which=2,n=48){
  const mesh=obj(g,new T.CylinderGeometry(r,r,depth,n),mt,[x,y,z]);
  if(which===2)mesh.rotation.x=Math.PI/2;if(which===0)mesh.rotation.z=-Math.PI/2;return mesh;
 }
 function torus(g,mt,p,r,d,which=2){
  const mesh=obj(g,new T.TorusGeometry(r,d,10,48),mt,p);if(which===0)mesh.rotation.y=Math.PI/2;return mesh;
 }
 function bar(g,mt,x,y,rr=.008){
  const start=new T.Vector3(...x),end=new T.Vector3(...y), d=end.clone().sub(start);
  const mesh=cyl(g,mt,...start.clone().lerp(end,.5).toArray(),rr,d.length(),1,12);
  mesh.quaternion.setFromUnitVectors(axis,d.normalize());return mesh;
 }
 const A=new T.AmbientLight('#b1d3ec',.65);s.add(A,new T.HemisphereLight('#c0e8ff','#57463d',1.15));
 const key=new T.SpotLight('#ffe3bf',87,11,.73,.80,1.3);key.position.set(-.1,.12,4.1);key.target.position.set(-.65,.05,.70);
 key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.025;s.add(key,key.target);
 const soft=new T.PointLight('#80d7ef',17,7,1.6);soft.position.set(1,-2.4,2.7);s.add(soft);
 const back=new T.PointLight('#ffbf79',13,7,1.7);back.position.set(-2.6,1.8,2.8);s.add(back);
 const strike=new T.PointLight(danger,0,2,1.8);s.add(strike);
 const ground=group(s);box(ground,mat('#26313a',.10,.88),0,0,-.057,26,22,.11,.012,false);
 const jointGround=mat('#32434b',.05,.95);
 for(let k=-6;k<7;k++){box(ground,jointGround,k*1.2,0,.001,.009,13,.001,0,false);box(ground,jointGround,0,k*1.2,.001,13,.009,.001,0,false);}
 // Empty off-shift shop. The practical task lighting is in frame for the wide lens.
 const wall=group(s);
 for (const y of [3.45]){
  box(wall,dark,0,y,2.0,18,.16,4);
  box(wall,greased,0,y*.97,.20,18,.11,.40);
  for(let x=-7;x<8;x+=1.20)box(wall,face,x,y*.97,2.03,.06,.07,3.80);
 }
 for(const x of [-2.8,-.3,2.2]){
  box(wall,dark,x,.25,3.12,1.1,.28,.065,.028);
  box(wall,warmth,x,.25,3.08,1.02,.20,.025,.009);
  bar(wall,greased,[x-.38,.25,3.15],[x-.38,.25,4.25],.012);
  bar(wall,greased,[x+.38,.25,3.15],[x+.38,.25,4.25],.012);
 }
 const machine=group(s);
 const bed=group(machine,.8,0,0);bed.rotation.z=Math.PI;
 // 4 m bed, leveled feet, folded-panel seams, cross bracing and linear rails.
 for(const x of [-3.70,-2.75,-1.95,-.28])for(const y of [-.245,.245]){
  cyl(bed,greased,x,y,.030,.075,.055);cyl(bed,steel,x,y,.076,.027,.048,2,6);
 }
 box(bed,body,-2,0,.135,4,.60,.11,.020);box(bed,dark,-2,0,.247,3.98,.48,.13,.013);
 for(const y of [-.245,.245]){
  box(bed,face,-2,y,.28,3.98,.045,.16,.012);
  box(bed,steel,-1.92,y,.396,3.86,.032,.032,.007);
  box(bed,edge,-1.92,y,.417,3.76,.012,.009,.003);
  for(let k=0;k<22;k++)cyl(bed,greased,-3.77+k*.169,y,.419,.007,.004,2,8);
 }
 // Bed spine is illustrative (the checked bed box is explicitly outlined in proofs below).
 for(const x of [-3.35,-2.55,-1.74,-.93]){
  box(bed,body,x,-.26,.27,.72,.025,.19,.011);
  box(bed,greased,x,-.281,.30,.14,.009,.023,.004);
 }
 for(let k=0;k<9;k++)box(bed,rubber,-.29,-.264,.27-k*.011,.2,.014,.004,.001,false);
 const head=group(machine,.06,-.18,0);
 box(head,body,.13,-.06,.452,.52,.43,.72,.038);
 box(head,face,.08,-.217,.620,.345,.036,.337,.013);
 box(head,dark,.14,-.04,.825,.57,.44,.09,.023);
 box(head,steel,.075,.02,.864,.38,.28,.045,.012);
 box(head,greased,.07,-.246,.62,.18,.018,.132,.006);
 for(const x of [.005,.14])for(const z of [.575,.665])cyl(head,edge,x,-.258,z,.011,.01,1,6);
 const die=group(machine,0,.084,.95);
 cyl(die,greased,0,0,-.046,.115,.045);cyl(die,steel,0,0,0,.093,.057);
 torus(die,edge,[0,0,.033],.084,.007);torus(die,greased,[0,0,.034],.039,.004);cyl(die,brass,0,0,.040,.027,.029,2,6);
 for(let k=0;k<8;k++){const t=k*Math.PI/4;cyl(die,greased,.057*Math.cos(t),.057*Math.sin(t),.033,.006,.007,2,6);}
 const arm=group(die);box(arm,body,-.142,-.006,-.037,.266,.093,.053,.017);
 box(arm,steel,-.139,-.052,.017,.176,.055,.046,.008);
 const clamp=group(arm,-.141,-.106,.041);
 box(clamp,brass,0,0,0,.138,.065,.036,.006);box(clamp,greased,0,.036,.005,.098,.015,.016,.004);
 const pressure=group(machine,.19,-.075,.978);
 box(pressure,steel,0,0,0,.28,.079,.043,.010);box(pressure,brass,.017,.043,0,.195,.019,.023,.005);
 // Wiper taper, pressure and clamp wear marks, lock bolts.
 const wiper=new T.Shape().moveTo(0,0).lineTo(.124,0).lineTo(.122,.034).lineTo(.014,.058).closePath();
 obj(machine,new T.ExtrudeGeometry(wiper,{depth:.021,bevelEnabled:true,bevelThickness:.004,bevelSize:.004,bevelSegments:2}),brass,[.013,.028,.971]);
 for(let k=0;k<12;k++){
  const dx=(k-5.5)*.008;
  box(clamp,edge,dx,.043,.011,.0022,.001,.010,.0003,false);
  box(pressure,greased,dx,.053,.004,.003,.001,.016,.0003,false);
 }
 const carriage=group(bed,-1.67,0,0);
 for(const y of [-.24,.24])box(carriage,greased,0,y,.449,.36,.117,.080,.014);
 box(carriage,body,0,0,.547,.413,.478,.188,.024);
 box(carriage,face,.01,0,.761,.268,.272,.34,.025);
 cyl(carriage,steel,.153,0,1,.099,.14,0);cyl(carriage,brass,.228,0,1,.072,.065,0);
 cyl(carriage,greased,.267,0,1,.044,.026,0);
 torus(carriage,edge,[.284,0,1],.032,.003,0);
 for(let k=0;k<6;k++){
  const th=k*Math.PI/3;const a=.054*Math.cos(th),b=1+.054*Math.sin(th);
  cyl(carriage,greased,.266,a,b,.010,.013,0,6);
 }
 box(carriage,warmth,-.20,-.08,.891,.017,.105,.018,.004);
 let cable=new T.CatmullRomCurve3([[-3.9,-.31,.40],[-3.4,-.32,.39],[-2.85,-.34,.44],[-2.43,-.40,.58]].map(v=>new T.Vector3(...v)));
 obj(bed,new T.TubeGeometry(cable,20,.034,10,false),rubber,[0,0,0]);
 for(let k=0;k<19;k++){const p=cable.getPoint(k/21);box(bed,greased,p.x,p.y,p.z,.042,.079,.049,.006,false);}
 const hose=new T.CatmullRomCurve3([[0,-.32,.23],[.23,-.405,.25],[.38,-.45,.47],[.34,-.35,.70],[.29,-.28,.79]].map(v=>new T.Vector3(...v)));
 obj(machine,new T.TubeGeometry(hose,24,.012,8,false),rubber,[0,0,0]);
 const mandrel=group(machine,.043,0,1);
 cyl(mandrel,steel,.13,0,0,.011,.235,0);for(let i=0;i<4;i++){obj(mandrel,new T.SphereGeometry(.014,16,12),i%2===0?edge:steel,[-i*.030,0,0]);}
 // Shop keep-out markings and fixed solids. These details never alter boxes.
 const post=group(s,-.35,-1.15,0);
 box(post,dark,0,0,.019,.185,.17,.029,.008);box(post,warning,0,0,.56,.069,.069,1.11,.007);
 box(post,greased,0,.038,.63,.043,.018,.89,.004);
 for(let k=0;k<8;k++)box(post,cool,0,.05,.28+k*.095,.010,.007,.010,.002,false);
 const fixtures=obstacles({obstacle:0});
 const pad=group(s), padBlock=box(pad,warning,0,0,0,.036,.020,.020,.003);
 box(pad,steel,0,-.009,-.127,.060,.012,.245,.004);box(pad,dark,0,-.009,-.251,.096,.076,.036,.008);
 for(const dx of [-.007,.007])cyl(pad,edge,dx,-.013,.008,.004,.004,2,6);
 const stand=group(s,.8,-.72,0);
 box(stand,dark,0,0,.025,.142,.142,.046,.008);
 for(const x of [-.048,.048])for(const y of [-.048,.048])box(stand,greased,x,y,.58,.013,.013,1.08,.003);
 const standTop=box(stand,face,0,0,1.176,.138,.138,.043,.010);
 cyl(stand,brass,0,0,1.132,.052,.06);cyl(stand,greased,0,0,1.155,.028,.022,2,8);
 const couponSolid=box(s,stock,0,0,0,.64,.042,.042,.003);couponSolid.visible=false;
 // Stipple the painted work zone and put a quietly lit inspection bench beyond the head.
 for(let k=0;k<26;k++){
  box(ground,k%2===0?warning:dark,-3.9+k*.178,-1.31,.003,.132,.035,.001,0,false).rotation.z=-.46;
 }
 // Non-contact checking bench. The A-stop and gauge saddles are presentation geometry,
 // never part of the cell collision pair set. A high side lamp leaves the path unobstructed.
 const deck=group(s,.76,2.05,0);
 box(deck,dark,-.202,.22,.865,.935,1.47,.072,.011);
 for(const y of [-.45,.24,.91])for(const x of [-.66,.25])box(deck,greased,x,y,.437,.054,.055,.86,.007);
 const plate=mat('#30474e',.47,.61), inlay=mat('#9daeb1',.52,.49), gauge=mat('#c99f67',.53,.37);
 box(deck,plate,-.068,.185,.904,.855,1.35,.022,.008);
 for(let i=0;i<11;i++)box(deck,inlay,.325,-.40+i*.115,.916,i%5===0?.060:.025,.002,.001,0,false);
 for(const y of [-.49,.885])for(const x of [-.50,.435])cyl(deck,steel,x,y,.902,.013,.008,2,6);
 box(deck,dark,-.53,.850,1.54,.060,.060,1.29,.009);
 bar(deck,steel,[-.53,.850,2.17],[-.03,.52,2.17],.021);
 box(deck,warmth,-.01,.50,2.146,.27,.071,.022,.009);
 const benchLamp=new T.SpotLight('#ffe9c1',38,4,.72,.80,2);benchLamp.position.set(.70,2.57,2.17);benchLamp.target.position.set(.79,2.17,.91);s.add(benchLamp,benchLamp.target);
 const traceGeometry=new T.BufferGeometry();
 traceGeometry.setAttribute('position',new T.BufferAttribute(new Float32Array(23*3),3));
 const trace=new T.Line(traceGeometry,chalk);s.add(trace);trace.visible=false;trace.renderOrder=4;
 const gaugeQuiet=new T.MeshBasicMaterial({color:'#eab875',depthTest:false,transparent:true,opacity:.85});
 const gaugeGood=new T.MeshBasicMaterial({color:'#e8fa9d',depthTest:false});
 const gaugeBad=new T.MeshBasicMaterial({color:'#ff995e',depthTest:false});
 const ringGeo=new T.TorusGeometry(.029,.0018,8,36);
 const inspectionMarks=Array.from({length:6},()=>{
  const mesh=obj(s,ringGeo,gaugeQuiet,[0,0,0],false);mesh.visible=false;mesh.renderOrder=6;
  return mesh;
 });
 const thimble=group(s);cyl(thimble,steel,0,0,0,.040,.013);
 cyl(thimble,mat('#ede7ce',.14,.56),0,0,.007,.034,.002);
 for(let i=0;i<12;i++){
  const t=i*Math.PI/6;box(thimble,dark,.029*Math.cos(t),.029*Math.sin(t),.0087,.006,.001,.001,0,false).rotation.z=t;
 }
 const needle=group(thimble,0,0,.009);box(needle,brass,.011,0,0,.026,.002,.001,0,false);
 const gaugePost=group(s),tracker=box(gaugePost,gauge,0,0,0,.02,.022,1,.003);
 const foot=box(gaugePost,dark,0,0,0,.065,.057,.031,.003);
 const shoe=box(gaugePost,steel,0,0,0,.070,.021,.013,.004);
 const datumPuck=torus(s,cool,[0,0,0],.029,.003,0);
 const travelBand=torus(s,brass,[0,0,0],.0219,.00125,0);
 const deltaMaterials=[new T.LineBasicMaterial({color:'#ffae67',depthTest:false}),new T.LineBasicMaterial({color:'#ffd486',depthTest:false})];
 const deltaLines=Array.from({length:6},(_,i)=>{
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(6),3));
  const line=new T.Line(geometry,deltaMaterials[i%2]);line.visible=false;line.renderOrder=7;s.add(line);return line;
 });
 const tracePos=traceGeometry.getAttribute('position');
 const toolQ=new T.Quaternion(),fixedQ=new T.Quaternion(),turnQ=new T.Quaternion();
 const toolBasis=new T.Matrix4(),vector=x=>new T.Vector3(...x),turnOrigin=new T.Vector3();
 const paperOrigin=new T.Vector3(.335,1.61,.944),viewNormal=new T.Vector3(0,0,1);
 function setLinePos(x,i,p){x.setXYZ(i,...p);x.needsUpdate=true;}
 function ringAt(ring,p,axis){
  ring.position.set(...p);
  ring.quaternion.setFromUnitVectors(viewNormal,vector(axis).normalize());
 }

 const guide=new T.Box3Helper(new T.Box3(),a);s.add(guide);guide.visible=false;
 const collision=new T.Mesh(new T.SphereGeometry(.025,16,12),hot);s.add(collision);collision.visible=false;
 const rods=[], tips=[], capGeo=new T.SphereGeometry(OD/2000,16,11),rodGeo=new T.CylinderGeometry(OD/2000,OD/2000,1,18);
 for(let i=0;i<52;i++){const rod=obj(s,rodGeo,stock,[0,0,0]),tip=obj(s,capGeo,stock,[0,0,0]);rods.push(rod);tips.push(tip);}
 const blank=cyl(s,greased,0,0,1,.020,2.1,0);
 const capEnd=torus(s,edge,[0,0,0],OD/2000-.0015,.002,0), hole=cyl(s,rubber,0,0,0,.017,.002,0);
 const liveAxis=new T.Vector3(), start=new T.Vector3(), end=new T.Vector3();
 function rodsOf(parts,hitLabel){
  for(let i=0;i<rods.length;i++){
   const p=parts[i],r=rods[i],tip=tips[i];r.visible=tip.visible=!!p;if(!p)continue;
   start.set(...p.a).multiplyScalar(.001);end.set(...p.b).multiplyScalar(.001);liveAxis.copy(end).sub(start);
   r.scale.set(1,liveAxis.length(),1);r.position.copy(start).lerp(end,.5);
   if(liveAxis.length()>0)r.quaternion.setFromUnitVectors(axis,liveAxis.normalize());
   r.material=tip.material=hitLabel&&hitLabel===p.label?hot:stock;tip.position.copy(start);
  }
  capEnd.visible=hole.visible=!!parts[0];
  if(parts[0]){
   const d=parts[0];start.set(...d.a).multiplyScalar(.001);end.set(...d.b).multiplyScalar(.001);liveAxis.copy(end).sub(start).normalize().negate();
   capEnd.position.copy(start).addScaledVector(liveAxis,.0019);hole.position.copy(start).addScaledVector(liveAxis,.0024);
   capEnd.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),liveAxis);hole.quaternion.setFromUnitVectors(axis,liveAxis);
  }
 }
 // A camera move is generated from the reel clock; no asynchronous machine simulation.
 const lenses={
  wide:{p:[3.0,-4.45,3.35],look:[1.45,.09,.64],z:1.02},
  tool:{p:[1.67,-1.72,1.77],look:[-.07,.05,.89],z:1.1},
  strike:{p:[.97,2.68,1.68],look:[-.56,.31,.74],z:1.17},
  feed:{p:[2.8,-2.35,1.78],look:[.95,0,.82],z:1.03},
  inspection:{p:[2.56,3.24,2.86],look:[.738,2.21,1.107],z:1.12},
  clock:{p:[1.57,2.63,1.97],look:[.748,1.85,1.15],z:1.14},
  coupon:{p:[1.72,2.77,2.09],look:[-.33,.24,.82],z:1.15},
 };
 const pa=new T.Vector3(),pb=new T.Vector3(),la=new T.Vector3(),lb=new T.Vector3();
 function draw({f,d,stage,at=0,lens='wide',towards=lens,blend=0,hit=null,inspect=false,pulse=0,guard=null,coupon=null,bench=null,transfer=null,mark=2,overlay='both'}){
  const w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);if(w<=0||h<=0)return;
  const ratio=renderer.getPixelRatio();
  if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))renderer.setSize(w,h,false);
  const ob=obstacles(f).find(o=>o.id==='Outrigger pad');
  pad.position.set(...ob.center.map(n=>n/1000));padBlock.material=hit?.fixed==='Outrigger pad'?hot:warning;
  if(coupon!==null){const o=couponObstacle(coupon);stand.position.set(o.center[0]/1000,o.center[1]/1000,0);}
  else stand.position.set(.8,-.72,0);
  standTop.material=hit?.fixed==='Lubricant stand'?hot:face;
  mandrel.visible=lens==='tool'&&!inspect&&coupon===null;mandrel.position.x=.28+(stage?.name==='C'?at*.18:0);
  const gauging=!!bench&&inspect, transferring=!!bench&&transfer!==null;
  deck.visible=gauging||transferring||lens==='wide';benchLamp.visible=deck.visible;
  trace.visible=gauging&&overlay!=='built';thimble.visible=gaugePost.visible=gauging&&overlay!=='drawing';
  travelBand.visible=gauging||transferring;datumPuck.visible=gauging;
  couponSolid.visible=coupon!==null;guide.visible=!!guard;
  for(const x of [...inspectionMarks,...deltaLines])x.visible=false;

  if(guard){guide.box.min.set(...guard.map(x=>x[0]/1000));guide.box.max.set(...guard.map(x=>x[1]/1000));guide.updateMatrixWorld(true);}
  const x=stage?.name==='Y'?-.94-at*(stage.amount/1000):stage?.row===0?-1.58:stage?.row===1?-1.70:-1.52;
  carriage.position.x=x;blank.position.x=(.8-x+1.17)/2;blank.visible=!inspect&&coupon===null&&!transferring;blank.scale.y=Math.max(.01,.8-x-1.17)/2.1;clamp.position.y=stage?.name==='C'?-.106:-.142;pressure.position.y=stage?.name==='C'?-.075:-.101;
  arm.rotation.z=stage?.name==='C'?stage.amount*at*rad:0;
  let labels=[],transferTarget=null,transferWitness=null;
  if(bench&&(gauging||transferring)){
   const {release}=bench;
   if(transferring){
    toolBasis.makeBasis(...release.axes.map(vector));toolQ.setFromRotationMatrix(toolBasis);
    const smooth=t=>{const a=Math.min(1,Math.max(0,t));return a*a*(3-2*a);};
    const lateral=smooth((transfer-.22)/.53);
    const up=transfer<.22?smooth(transfer/.22):transfer>.75?1-smooth((transfer-.75)/.25):1;
    turnQ.copy(toolQ).slerp(fixedQ,lateral);
    turnOrigin.copy(vector(release.origin).multiplyScalar(.001)).lerp(paperOrigin,lateral);
    const bottom=Math.min(...bench.measuredPath.map(p=>vector(p).multiplyScalar(.001).applyQuaternion(turnQ).z))-.021;
    turnOrigin.z+=up*Math.max(0,1.067-turnOrigin.z-bottom);

   }else{turnQ.copy(fixedQ);turnOrigin.copy(paperOrigin);}
   const map=p=>vector(p).multiplyScalar(.001).applyQuaternion(turnQ).add(turnOrigin).toArray();
   const drawn=bench.drawingPath.map(map), made=bench.measuredPath.map(map);
   if(trace.visible){
    drawn.forEach((p,i)=>setLinePos(tracePos,i,p));trace.geometry.setDrawRange(0,drawn.length);
    trace.computeLineDistances();trace.geometry.computeBoundingSphere();
   }
   const mm=p=>p.map(x=>x*1000);
   rodsOf(overlay==='drawing'&&gauging?[]:made.slice(1).map((b,i)=>({a:mm(made[i]),b:mm(b)})));
   if(transferring){
    const mins=new T.Vector3(Infinity,Infinity,Infinity),maxs=new T.Vector3(-Infinity,-Infinity,-Infinity);
    for(const p of made){const q=vector(p);mins.min(q);maxs.max(q);}
    const r=OD/2000;
    const deskMayOverlap=mins.x-r<1.214&&maxs.x+r>.091&&mins.y-r<3.005&&maxs.y+r>1.535;
    transferWitness={floatsAboveDesk:!deskMayOverlap||mins.z-r>.915,lowMm:1000*(mins.z-r),deskTopMm:915};
    transferTarget=mins.add(maxs).multiplyScalar(.5);

   }

   // The copper A-end witness band travels on the same centreline, not on the gauging overlay.
   const orient=bench.marks[0].axis;
   const bandPoint=lerp(bench.endpoints.measured[0],bench.marks[0].measured,.09);
   ringAt(travelBand,map(bandPoint),vector(orient).applyQuaternion(turnQ).toArray());
   if(gauging){
    const a=map(bench.endpoints.drawing[0]);
    ringAt(datumPuck,a,orient);
    bench.marks.forEach((m,i)=>{
     const p=map(m.drawing),ring=inspectionMarks[i];ring.visible=true;
     ringAt(ring,p,m.axis);
     ring.scale.setScalar(i===mark?1.45:1);ring.material=m.residual>bench.tolerance?gaugeBad:i===mark?gaugeGood:gaugeQuiet;
     labels.push({id:m.id,p:m.id==='T1'?add(p,[0,-.035,.043]):add(p,[0,0,.044]),fail:m.residual>bench.tolerance});
     if(overlay==='both'&&m.residual>bench.tolerance){
      const line=deltaLines[i],pos=line.geometry.getAttribute('position');line.visible=true;
      setLinePos(pos,0,p);setLinePos(pos,1,map(add(m.drawing,m.delta.map(x=>45*x))));line.geometry.computeBoundingSphere();
     }
    });
    const p=map(bench.marks[mark].drawing);
    foot.position.set(p[0]-.073,p[1]-.050,.915);
    tracker.position.set(foot.position.x,foot.position.y,(.93+p[2]+.052)/2);tracker.scale.z=Math.max(.02,p[2]+.052-.93);
    shoe.position.set(p[0]-.051,p[1]-.036,p[2]+.051);
    thimble.position.set(p[0]-.061,p[1]-.054,p[2]+.073);
    thimble.rotation.set(.33,-.25,-.20);
    needle.rotation.z=Math.PI*.8-Math.min(1,bench.marks[mark].residual/.275)*5.1;
   }
  }else if(coupon===null){
   const path=stage?stage.pieces.map(p=>({a:moved(stage,p.a,at),b:moved(stage,p.b,at),label:p.label})):[];
   const arc=stage?stageArc(stage,d,at):[];
   rodsOf([...path,...arc.slice(1).map((b,i)=>({a:arc[i],b}))],hit?.moving.split(' / ')[0]);
  }else {
   rodsOf([]);
   const p=moved(couponStage,[-320,-84,1000],at);
   couponSolid.position.set(...p.map(n=>n/1000));couponSolid.rotation.z=-90*at*rad;couponSolid.material=hit?hot:stock;
  }
  collision.visible=!!hit;
  if(hit&&stage){
   const point=hit.point.map((p,i)=>p*1000+stage.pivot[i]);
   collision.position.set(...moved(stage,point,at).map(n=>n/1000));strike.position.copy(collision.position);strike.position.z+=.1;
  }else if(hit){const point=hit.point.map((p,i)=>p*1000+couponStage.pivot[i]);collision.position.set(...moved(couponStage,point,at).map(n=>n/1000));strike.position.copy(collision.position);}
  strike.intensity=hit?3.2+7*pulse:0;
  const P=lenses[lens],Q=lenses[towards];pa.set(...P.p);pb.set(...Q.p);la.set(...P.look);lb.set(...Q.look);
  c.position.copy(pa.lerp(pb,blend));la.lerp(lb,blend);
  if(transferTarget){
   const spread=Math.sin(Math.PI*transfer);
   c.position.copy(transferTarget).add(new T.Vector3(1.9,1.48*(2*transfer-1),1.65+spread*.40));
   la.copy(transferTarget);
  }
  if(lens==='clock'&&gauging){
   const p=vector(bench.marks[mark].drawing).multiplyScalar(.001).add(paperOrigin);
   c.position.copy(p).add(new T.Vector3(.89,-.54,.78));la.copy(p);
  }
  c.lookAt(la);c.aspect=w/h;
  c.zoom=(P.z+(Q.z-P.z)*blend)*(w/h<1.32?.82:1);c.updateProjectionMatrix();
  renderer.render(s,c);
  return {transferWitness,steelLengthMm:rods.filter(x=>x.visible).reduce((t,x)=>t+x.scale.y*1000,0),
   labels:labels.map(k=>{const p=vector(k.p).project(c);return {id:k.id,x:(p.x+1)/2,y:(1-p.y)/2,fail:k.fail,visible:Math.abs(p.x)<.95&&Math.abs(p.y)<.95&&Math.abs(p.z)<1};})};

 }
 return {draw,renderer};
}
