// SPDX-License-Identifier: Apache-2.0
/** The foundry's built fabric. X along rails, Y across bay, Z upwards. */
import * as T from "three";
import { assembly, brass, black, lining, warning, contactBelt, chrome, enamel, ochre, paint, seam, steel, yellow, type Shop, type Point } from "./foundry";
import { serviceGallery } from "./gantry";
import { columns } from "./model";

export function shed(scene:T.Scene,d:Shop){
  const {box,rod,drum,ring,pool,glow,stripe,light}=d;
  const shop=assembly(scene),ceiling=assembly(scene),front=assembly(scene);
  ceiling.position.z=1.24;
  const side=serviceGallery(scene,d);
  const texture=d.canvasTexture(768,768,ctx=>{
    let s=7021;const random=()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296);
    const im=ctx.createImageData(768,768);
    for(let i=0;i<im.data.length;i+=4){
      const g=43+random()*36;im.data[i]=g;im.data[i+1]=g*1.14;im.data[i+2]=g*1.20;im.data[i+3]=255;
    }
    ctx.putImageData(im,0,0);ctx.strokeStyle="#151a1d";ctx.lineWidth=3;ctx.strokeRect(1,1,766,766);
    for(let i=0;i<300;i++){ctx.strokeStyle=random()<.5?"#9ec4cd18":"#15171850";ctx.lineWidth=.4+random()*3;
      const a=random()*768,b=random()*768;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(a+random()*160,b+random()*30);ctx.stroke();}
    for(let i=0;i<24;i++){ctx.fillStyle="#0a0e1215";ctx.beginPath();ctx.ellipse(random()*768,random()*768,random()*90,random()*70,0,0,Math.PI*2);ctx.fill();}
  });
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(10,6);
  const floor=new T.Mesh(new T.PlaneGeometry(32,20),new T.MeshStandardMaterial({map:texture,roughness:.71,metalness:.12,bumpMap:texture,bumpScale:.017}));
  floor.receiveShadow=true;floor.position.set(15,9,-.001);shop.add(floor);
  box(shop,[15,9,-.104],[32,20,.192],black);
  for(const y of [1.7,15.15])box(shop,[15,y,.008],[29,.07,.013],yellow);
  for(let x=.8;x<30;x+=.8)for(const y of [1.95,14.9])box(shop,[x,y,.012],[.4,.075,.017],ochre,0,.42);
  for(const y of [4,4.22])box(shop,[15,y,.012],[30,.095,.021],seam);
  for(let x=2;x<30;x+=1.4)box(shop,[x,4.11,.014],[.055,.32,.028],steel);
  for(const c of columns){
    const x=c.min[0]+.2,y=c.min[1]+.2,group=y<9?front:shop;
    box(group,[x,y,4.5],[.14,.4,9],steel);
    for(const u of [-.17,.17])box(group,[x+u,y,4.5],[.06,.4,9],seam);
    box(group,[x,y,.34],[.4,.4,.68],seam);
    for(let j=0;j<4;j++)box(group,[x,y,.8+j*.23],[.394,.394,.12],j%2?black:yellow);
    box(group,[x,y,8.55],[.4,.4,.52],black);pool(shop,[x,y,.024],2.1,2.1,0,.9);
  }
  for(const y of [0,18]){
    const g=y?shop:front;
    for(const z of [8.68,8.94])box(g,[15,y,z],[30.7,.45,.105],steel);
    box(g,[15,y,8.82],[30.7,.17,.25],seam);
    box(g,[15,y,9.02],[30.6,.15,.08],chrome);
    for(const x of [.27,29.73]){
      const inner=x<1?1:-1;
      box(g,[x,y,9.12],[.53,.46,.15],brass,.018);
      box(g,[x,y,9.4],[.26,.4,.56],warning,.014);
      rod(g,[x+.13*inner,y,9.39],[x+.32*inner,y,9.39],.149,black);
      for(const off of [-.16,.16])drum(g,[x+.21*inner,y+off,9.2],.034,.055,chrome,6);
    }
  }
  box(shop,[15,18.5,5.7],[31,.25,11.4],seam);
  for(let x=0;x<=30;x+=.33)box(shop,[x,18.31,5.5],[.055,.085,11],0x273f48);
  for(let i=0;i<5;i++){
    const x=i*6+3;
    box(shop,[x,18.2,6.23],[5.5,.08,3.4],black);
    for(let j=0;j<6;j++)for(let k=0;k<4;k++){
      const c=[0x1b3650,0x6e92a7,0x33546f,0x1d3349,0x385771][(i*23+j*13+k*3)%5]!;
      stripe(shop,[x-2.25+j*.9,18.12,5.03+k*.8],[.83,.025,.73],c);
    }
    rod(shop,[x-2.7,17.91,4.45],[x+2.7,17.91,8.0],.065,black,6);
    rod(shop,[x+2.7,17.91,4.45],[x-2.7,17.91,8.0],.065,black,6);
    box(shop,[x,17.9,4.3],[5.65,.36,.13],steel);
    for(const u of [-1.95,1.95]){
      light(shop,[x+u,17.7,4.1]);
      pool(shop,[x+u,17.15,.02],6.8,8.2,0xff8d26,.57);
    }
    for(let z=.35;z<3.7;z+=.17)box(shop,[x,18.1,z],[4.96,.16,.12],z>3.2?steel:0x37474e);
    for(let k=0;k<3;k++){
      const y=3+k*6;
      box(ceiling,[x,y,11.15],[6,.08,.22],steel);
      rod(ceiling,[x,y,11.12],[x,y,10],.025,black,8);light(ceiling,[x,y,9.93]);
      pool(shop,[x,y,.019],9,9,0xfd8526,.49);
    }
  }
  for(const z of [3.8,4.04,8.23,8.5]){
    rod(shop,[-.6,17.75,z],[30.6,17.75,z],.085,z===4.04?ochre:steel);
    for(let x=0;x<=30;x+=3)rod(shop,[x-.04,17.75,z],[x+.04,17.75,z],.125,seam);
  }
  for(let x=0;x<=30;x+=6){
    for(const z of [10.25,11.6])box(ceiling,[x,9,z],[.18,18.5,.16],seam);
    for(let k=0;k<12;k++)rod(ceiling,[x,k*1.5,k%2?10.25:11.6],[x,k*1.5+1.5,k%2?11.6:10.25],.077,steel,6);
  }
  // Daylight beyond the open door: silhouettes on the slipway.
  for(let x=-28;x<=40;x+=4){
    const h=4+3*Math.sin(3*x);box(shop,[x,29,1.8],[4,3,h],0x172a36);
    if(x%12===0){drum(shop,[x,32,6],.6,15,steel,12);stripe(shop,[x,32,13.6],[.1,.1,.1],0xff6640);}
  }
  // The furnace at pick: its mouth is below the declared load envelope.
  const hearth=assembly(shop,[3,3,0]);
  hearth.scale.z=.72;
  pool(hearth,[0,0,.026],7,7,0xf65c09,.6);
  drum(hearth,[0,0,.64],1.52,1.28,enamel,24);drum(hearth,[0,0,1.3],1.37,.16,brass);
  ring(hearth,[0,0,1.39],1.02,.19,black);drum(hearth,[0,0,1.38],1,.025,0xffba3e,36,true);
  glow(hearth,[0,0,1.47],4,2,0xff4c05,.7);
  for(let j=0;j<12;j++)box(hearth,[1.46*Math.cos(j*Math.PI/6),1.46*Math.sin(j*Math.PI/6),.74],[.2,.16,1.18],steel,0,j*Math.PI/6);
  for(const [x,y] of [[23,13],[3,3]] as const){
    for(let i=0;i<12;i++)ring(shop,[x,y,.025],1.68,.022,yellow,false,Math.PI*i/6,.33);
  }
  // Cooling table at drop, and a bank of dies on the monorail side.
  box(shop,[23,13,.42],[1.88,1.88,.8],seam,.06);
  for(const s of [-1,1]){
    box(shop,[23,13+s*.932,.538],[1.76,.06,.218],warning,.008);
    for(let k=-3;k<=3;k++){
      const x=23+k*.256;
      rod(shop,[x,13+s*.88,.872],[x,13+s*.967,.872],.038,brass,6);
      box(shop,[x,13+s*.941,.253],[.153,.038,.157],black,.016);
    }
  }
  pool(shop,[23,13,.008],4.7,4.2,0,.95);
  for(let i=0;i<7;i++){
    const x=22.22+i*.26;
    rod(shop,[x,12.11,.869],[x,13.89,.869],.08,steel,24);
    for(const y of [12.2,13.8])rod(shop,[x,y-.024,.869],[x,y+.024,.869],.081,chrome,24);
  }
  for(const x of [10.78,11.46,12.14]){
    box(shop,[x,10.6,.56],[.66,1,1.12],steel,.05);
    for(let j=0;j<4;j++)box(shop,[x,10.6,1.17+j*.12],[.58,.83,.11],j%2?chrome:enamel);
  }
  // Adjacent tooling, conduit, and colour-coded service line.
  for(let j=0;j<3;j++){
    const x=28.3+j*.55;
    drum(shop,[x,16,.78],.22,1.54,j===0?ochre:steel,24);
    ring(shop,[x,16,1.42],.22,.04,chrome);drum(shop,[x,16,1.6],.11,.15,brass);
  }
  for(const [x,y,w,h] of [[26.1,13.5,6,5],[23.43,9.48,3,3],[17.85,1.6,5,5],[6.8,16.25,6,4],[23,13,4,4]] as const)
    pool(shop,[x,y,.02],w,h,0,.94);

  // Plan only: floor-level centreline marks lay out the oblique traverse.
  // These show the request, never the verified-clear prefix.
  const route=assembly(scene);
  for(let i=0;i<43;i++){
    const u=(i+.5)/43;
    box(route,[3+20*u,3+10*u,.032],[.32,.078,.012],0xffd386,0,Math.atan2(1,2),true);
  }
  return {ceiling,front,route,side};
}

export function spindlePress(scene:T.Scene,d:Shop){
  const {rod,drum,ring,box,pinCircle,pool,glow,stencil,turn}=d;
  const frame=assembly(scene,[26.1,13.5,0]);
  const slide=assembly(frame),wheel=assembly(slide,[0,0,5.67]);
  // Deep plinth, two bolsters, and machined grooves in the bolster top.
  box(frame,[0,0,.15],[2.94,2.54,.3],seam,.047);
  box(frame,[0,0,.445],[2.76,2.24,.54],enamel,.091);
  box(frame,[0,0,.668],[2.91,2.45,.154],paint,.025);
  box(frame,[0,0,.766],[1.66,2.04,.064],black,.014);
  for(let j=-3;j<=3;j++){
    box(frame,[j*.218,0,.812],[.185,2.02,.077],steel,.014);
    rod(frame,[.335*j,-1.121,.474],[.335*j,-1.17,.474],.048,chrome,6);
  }
  box(frame,[0,0,.957],[1.33,1.36,.214],seam,.028);
  box(frame,[0,0,1.091],[1.05,1.03,.058],chrome,.017);
  // A separate hot specimen on the anvil. No ladle discharge is simulated.
  box(frame,[0,0,1.16],[.84,.62,.08],0xffa215,.01,0,true);
  box(frame,[0,0,1.191],[.72,.52,.017],0xffee72,0,0,true);
  const flare=glow(frame,[.03,-.33,1.22],2.4,1.5,0xff640c,.57);
  const light=new T.PointLight(0xff650c,7,3.1,1.55);light.position.set(0,-.63,1.28);frame.add(light);
  pool(frame,[0,-1.35,.026],5,4,0xff7d19,.62);
  // Four bolted bosses and columns leave the die daylight visible. Each guide
  // carries a sliding bronze bush; there is no panel hiding the screw.
  for(const x of [-1.025,1.025]){
    for(const y of [-.78,.78]){
      const post=assembly(frame,[x,y,0]);
      turn(post,[[.18,.29],[.40,.29],[.42,.33],[.42,.82],[.38,.88],[.33,.89],[.29,.99],[.27,1.09],[.19,1.09]],paint,40);
      for(const z of [.385,.77,3.68,4.38]){
        drum(post,[0,0,z],.423,.088,seam);
        pinCircle(post,[0,0,z+.046],.385,12,.025,chrome);
      }
      drum(post,[0,0,2.45],.187,2.95,chrome,40);
      for(const z of [1.08,3.48]){
        drum(post,[0,0,z],.246,.173,steel);
        ring(post,[0,0,z],.242,.018,brass);
      }
      drum(post,[0,0,4.02],.403,.69,paint,40);
      drum(post,[0,0,4.458],.325,.081,steel,40);
      drum(post,[0,0,4.574],.264,.152,black,6);
      drum(post,[0,0,4.679],.176,.07,chrome,32);
      const sleeve=assembly(slide,[x,y,2.395]);
      turn(sleeve,[[.187,-.359],[.29,-.359],[.307,-.332],[.307,.332],[.29,.359],[.187,.359]],enamel,32);
      for(const z of [-.36,.36])drum(sleeve,[0,0,z],.261,.08,brass);
      rod(frame,[1.4*Math.sign(x),y,.82],[1.4*Math.sign(x),y,3.79],.031,brass);
      for(const z of [1.08,3.39])rod(frame,[x,y,z],[1.4*Math.sign(x),y,z],.051,steel,10);
      for(const k of [-1,1])drum(frame,[x+.312*k,y*1.454,.31],.052,.068,chrome,6);
    }
    box(frame,[x,.05,.485],[.74,2.24,.51],paint,.086);
    box(frame,[x,0,4.036],[.73,1.64,.78],paint,.061);
  }
  // Ribbed, cast-iron arched crown around the fixed nut. The 3D section
  // deliberately stays inside the M267 press prism.
  const arch=new T.Shape();
  arch.moveTo(-1.175,3.61);arch.lineTo(-.89,3.61);
  arch.bezierCurveTo(-.66,3.61,-.71,3.76,-.37,3.76);
  arch.lineTo(.37,3.76);arch.bezierCurveTo(.71,3.76,.66,3.61,.89,3.61);
  arch.lineTo(1.175,3.61);arch.lineTo(1.175,4.32);
  arch.lineTo(.96,4.32);arch.bezierCurveTo(.62,4.32,.61,4.6,0,4.6);
  arch.bezierCurveTo(-.61,4.6,-.62,4.32,-.96,4.32);arch.lineTo(-1.175,4.32);arch.closePath();
  const crown=new T.ExtrudeGeometry(arch,{depth:1.82,bevelSegments:3,bevelThickness:.04,bevelSize:.04,curveSegments:10});
  d.emit(frame,crown,[0,.91,0],paint,new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2));
  for(const y of [-.97,.97]){
    for(const s of [-1,1]){
      rod(frame,[.71*s,y,4.34],[.35*s,y,4.52],.054,enamel);
      rod(frame,[.73*s,y,3.7],[.35*s,y,3.83],.054,enamel);
    }
    for(let k=-2;k<=2;k++)box(frame,[.32*k,y,4.1],[.049,.105,k%2?.61:.54],enamel,.018);
  }
  box(frame,[0,-1.041,4.13],[.757,.048,.295],black,.014);
  stencil(frame,[0,-1.066,4.128],.587,.185,"P-177","#e4e2c7");
  for(const x of [-.328,.328])for(const z of [4.04,4.22])rod(frame,[x,-1.062,z],[x,-1.087,z],.022,brass,6);
  for(const z of [3.61,4.565]){
    drum(frame,[0,0,z],.648,.174,enamel,48);
    drum(frame,[0,0,z+.1],.478,.126,brass,48);
    ring(frame,[0,0,z+.151],.389,.027,chrome);
    pinCircle(frame,[0,0,z+.09],.54,12,.051,steel);
  }
  drum(frame,[0,0,3.483],.53,.212,steel);
  drum(frame,[0,0,3.345],.425,.113,brass);
  box(slide,[0,0,2.395],[2.07,1.64,.586],paint,.072);
  for(const z of [2.107,2.689])box(slide,[0,0,z],[1.83,1.53,.079],steel,.012);
  box(slide,[0,0,1.98],[1.25,1.19,.174],steel,.016);
  box(slide,[0,0,1.828],[.97,.92,.136],black,.012);
  box(slide,[0,-.828,2.39],[1.41,.034,.217],warning);
  for(let k=-3;k<=3;k++)rod(slide,[k*.204,-.816,2.55],[k*.204,-.856,2.55],.027,chrome,6);
  drum(slide,[0,0,2.762],.657,.104,steel,48);
  pinCircle(slide,[0,0,2.83],.572,12,.045,brass);
  drum(slide,[0,0,2.852],.467,.092,brass,48);
  drum(wheel,[0,0,-1.39],.223,2.92,steel,36);
  // One visible turn per 120 mm. Thread and wheel descend as one rigid part.
  const curve=new T.CatmullRomCurve3(Array.from({length:577},(_,i)=>{
    const a=i*Math.PI/12;return new T.Vector3(.241*Math.cos(a),.241*Math.sin(a),-.12*i/24);}));
  d.emit(wheel,new T.TubeGeometry(curve,576,.039,6,false),[0,0,.02],chrome);
  drum(wheel,[0,0,0],.403,.628,steel,48);
  drum(wheel,[0,0,.306],.319,.107,ochre,32);
  drum(wheel,[0,0,.382],.203,.072,black,8);
  pinCircle(wheel,[0,0,.319],.352,12,.03,chrome);
  // Turning stock: 2.20 m OD, stepped rim, bright turned shoulders, witness mark.
  turn(wheel,[[.813,-.237],[1.04,-.237],[1.089,-.194],[1.089,.191],[1.043,.236],[.827,.236],[.793,.198],[.793,-.20],[.813,-.237]],steel,96);
  turn(wheel,[[1.089,-.125],[1.098,-.114],[1.098,.114],[1.089,.125]],seam,96);
  for(const z of [-.175,.175])ring(wheel,[0,0,z],1.086,.013,chrome);
  pinCircle(wheel,[0,0,.24],.923,20,.032,steel);
  for(let j=0;j<6;j++){
    const a=j*Math.PI/3,x=Math.cos(a),y=Math.sin(a);
    box(wheel,[.602*x,.602*y,0],[.595,.188,.264],ochre,.042,a);
    box(wheel,[.617*x,.617*y,.119],[.537,.058,.076],brass,.018,a);
    drum(wheel,[.748*x,.748*y,.147],.047,.055,chrome,6);
  }
  for(let j=0;j<16;j++){
    const r=assembly(wheel);r.rotation.z=j*Math.PI/8;
    box(r,[1.0965,0,0],[.005,.042,j===0?.2:.092],j===0?yellow:chrome);
  }
  const sparks=Array.from({length:42},(_,i)=>{
    const g=assembly(frame);
    rod(g,[0,0,0],[.04+Math.sin(i*17)*.017,0,.072],.009,i%3?0xff9820:0xffe2a2,4,true);
    glow(g,[0,0,0],.15,.16,0xff6000,.51);
    return g;
  });
  return (u:number)=>{
    // A cosine ease changes playback speed, never the proved stroke.
    const stroke=.56*(1-Math.cos(2*Math.PI*u))/2;
    slide.position.z=-stroke;wheel.rotation.z=2*Math.PI*stroke/.12;
    const pulse=Math.exp(-Math.pow((u-.5)*22,2));
    flare.material.opacity=.42+pulse*.56;
    flare.position.y=-.33-.55*pulse;
    light.intensity=5.8+39*pulse;
    sparks.forEach((g,i)=>{
      const r=(u-.5)*5-(i%7)*.008,a=i*2.39996,v=1.13+.72*Math.sin(i*21);
      g.visible=r>=0&&r<1;
      g.position.set((.32+1.57*r)*Math.cos(a),-.64-.83*r-(.16+1.4*r)*Math.abs(Math.sin(a)),1.19+v*r-2.52*r*r);
      g.rotation.set(r*4,a-1.7*r,a);
    });
    return stroke;
  };
}

export function overhead(scene:T.Scene,d:Shop){
  const {rod,box,ring,drum,glow,pool}=d;
  const bridge=assembly(scene),car=assembly(bridge),hook=assembly(car),bail=assembly(hook),pot=assembly(hook);
  const ropes=assembly(car);
  bail.matrixAutoUpdate=false;
  for(const x of [-.7,.7]){
    box(bridge,[x,9,9.45],[.48,18.7,.64],ochre,.035);
    for(const z of [9.14,9.76])box(bridge,[x,9,z],[.62,18.85,.08],yellow);
    for(let y=.2;y<18;y+=.73)box(bridge,[x,y,9.44],[.55,.05,.6],brass);
    for(const y of [0,18]){
      box(bridge,[0,y,9.24],[2.9,.5,.37],seam);
      for(const s of [-1,1])rod(bridge,[s*.96,y-.29,9.27],[s*.96,y+.29,9.27],.21,black,18);
    }
    for(const y of [-.21,.21])rod(ropes,[x*.28,y,-1],[x*.28,y,0],.018,chrome,8);
  }
  box(car,[0,0,9.96],[2.08,1.49,.41],steel,.04);
  box(car,[0,0,9.59],[.87,1.21,.75],enamel,.04);
  rod(car,[-.72,0,10.32],[.72,0,10.32],.285,black,24);
  for(let j=-6;j<=6;j++)rod(car,[j*.092-.025,0,10.32],[j*.092+.025,0,10.32],.296,steel,16);
  box(hook,[0,0,.266],[.62,.55,.517],ochre,.05);
  for(const s of [-1,1]){
    box(hook,[s*.305,0,.282],[.049,.494,.254],warning,.015);
    rod(hook,[s*.27,-.227,.061],[s*.24,.227,.061],.038,seam,8);
  }
  for(const y of [-.287,.287])rod(hook,[0,y-.035,.26],[0,y+.035,.26],.19,black);
  rod(hook,[0,-.33,.26],[0,.33,.26],.076,chrome);
  // The lower yoke and sleeves stay inside the load cylinder. The upper
  // sling is context only. Its pivot follows the declared 2 m bearing,
  // keeping the vessel plumb. The hot contents never cross the top plane.
  for(const s of [-1,1]){
    const x=.748*s;
    rod(bail,[0,0,0],[x,0,-.51],.063,steel);
    rod(bail,[x,0,-.51],[x,0,-1.75],.051,steel);
    rod(bail,[x,0,-.51],[x*.27,0,-.23],.026,chrome);
    rod(bail,[x,-.062,-.51],[x,.062,-.51],.084,black);
    rod(pot,[0,0,-.424],[.784*s,0,-.424],.121,steel,32);
    rod(pot,[.658*s,0,-.424],[.737*s,0,-.424],.178,brass,32);
    rod(pot,[x,0,.26],[x,0,-.424],.043,steel);
    rod(pot,[.734*s,0,-.424],[.781*s,0,-.424],.149,seam,28);
    rod(pot,[.782*s,0,-.424],[.79*s,0,-.424],.094,chrome,6);
    for(const a of [-1,1])rod(pot,[x,0,-.43],[.64*s,a*.326,-.675],.033,steel,8);
  }
  // The tapered refractory below the impact belt is inset from the proof
  // cylinder. Keep the witnessed section at the FULL 800 mm proof radius.
  d.turn(pot,[[0,-1.8],[.474,-1.8],[.535,-1.726],[.731,-1.07],[.745,-.68],[.646,-.47],[.691,-.072],[.659,-.02],[.56,-.02],[.549,-.159],[0,-.159]],lining,96);
  const belt=assembly(pot);
  d.turn(belt,[[.731,-1.099],[.788,-1.061],[.8,-1.03],[.8,-.712],[.766,-.67],[.724,-.67]],steel,192);
  d.turn(pot,[[.515,-1.744],[.555,-1.744],[.607,-1.544],[.594,-1.514]],seam);
  ring(pot,[0,0,-1.72],.547,.018,steel);
  for(const z of [-1.061,-.699])ring(pot,[0,0,z],.773,.022,seam);
  for(let j=0;j<18;j++){
    const a=j*Math.PI/9,cs=Math.cos(a),sn=Math.sin(a);
    rod(pot,[.569*cs,.569*sn,-1.561],[.74*cs,.74*sn,-1.07],.024,j%3?seam:steel,6);
    rod(pot,[.757*cs,.757*sn,-1.014],[.794*cs,.794*sn,-1.014],.018,chrome,6);
    // Cast lining tiles, staggered by two millimetres at the joints.
    ring(pot,[0,0,-.076],.625,.067,lining,false,a,.341);
  }
  d.turn(pot,[[.655,-.264],[.693,-.245],[.711,-.12],[.702,-.066],[.669,-.046]],seam);
  ring(pot,[0,0,-.169],.701,.012,brass);
  ring(pot,[0,0,-.072],.696,.011,0xff7f1b,true);
  ring(pot,[0,0,-.036],.595,.032,0xff9a19,true);
  drum(pot,[0,0,-.056],.577,.059,0xff8118,72,true);
  drum(pot,[0,0,-.027],.525,.017,0xffe675,72,true);
  for(let i=0;i<19;i++){
    const a=i*2.4,r=.435*(i%7)/7;
    ring(pot,[Math.cos(a)*r,Math.sin(a)*r,-.019],.018+(i%3)*.017,.011,0xffa31c,true);
  }
  const hotBelt=assembly(pot);
  for(const z of [-.729,-1.025])d.turn(hotBelt,[[.8,z-.009],[.8,z+.009]],0xff655f,192,true);
  d.turn(hotBelt,[[.731,-1.099],[.788,-1.061],[.8,-1.035],[.8,-1.034],[.799,-1.034],[.799,-1.016],[.8,-1.016],[.8,-.738],[.799,-.738],[.799,-.72],[.8,-.72],[.8,-.712],[.766,-.67],[.724,-.67]],contactBelt,192);
  const light=new T.PointLight(0xff6609,21,4.42,1.65);light.position.set(0,-.08,.39);pot.add(light);
  glow(pot,[0,-.385,.09],4.92,2.58,0xff5700,.66);
  glow(pot,[0,-.36,.076],3.3,.62,0xffb226,.57);
  const reflection=pool(scene,[0,0,.04],5.2,4.8,0xff7609,.55);
  const mist=Array.from({length:17},(_,j)=>glow(pot,[0,0,0],.21,.46,j%2?0xff7400:0xffc361,.2));
  return (p:Point,theta:number,seconds:number,contact:boolean)=>{
    hotBelt.visible=contact;belt.visible=!contact;
    bridge.position.x=p[0];car.position.y=p[1];hook.position.z=p[2];
    ropes.position.z=9.36;ropes.scale.z=9.36-p[2]-.49;
    const direction=new T.Vector3(1,-2,0).normalize().multiplyScalar(Math.sin(theta));
    direction.z=-Math.cos(theta);
    // Trim the two plumb links to the upper sockets of the upright vessel.
    // The sheared yoke connects both sides without tilting the checked load.
    bail.matrix.set(1,0,-2*direction.x/1.75,0, 0,1,-2*direction.y/1.75,0,
      0,0,-(2*direction.z+.26)/1.75,0, 0,0,0,1);
    bail.matrixWorldNeedsUpdate=true;
    pot.position.copy(direction).multiplyScalar(2);
    reflection.position.set(p[0]+pot.position.x,p[1]+pot.position.y,.04);
    mist.forEach((s,j)=>{
      const u=(seconds*.65+j*.338)%1,a=j*2.4+seconds*.56;
      s.position.set(.58*Math.cos(a)+.15*u,.43*Math.sin(a),u*.8);
      s.material.opacity=.24*(1-u);
    });
  };
}
