// SPDX-License-Identifier: Apache-2.0
/** The foundry's built fabric. X along rails, Y across bay, Z upwards. */
import * as T from "three";
import { assembly, brass, black, chrome, enamel, ochre, paint, seam, steel, yellow, type Shop, type Point } from "./foundry";
import { columns } from "./model";

export function shed(scene:T.Scene,d:Shop){
  const {box,rod,drum,ring,pool,glow,stripe,light,stencil}=d;
  const shop=assembly(scene),ceiling=assembly(scene),front=assembly(scene);
  ceiling.position.z=1.24;
  const texture=d.canvasTexture(768,768,ctx=>{
    let s=7021;const random=()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296);
    const im=ctx.createImageData(768,768);
    for(let i=0;i<im.data.length;i+=4){
      const g=43+random()*27;im.data[i]=g;im.data[i+1]=g*1.14;im.data[i+2]=g*1.20;im.data[i+3]=255;
    }
    ctx.putImageData(im,0,0);ctx.strokeStyle="#151a1d";ctx.lineWidth=3;ctx.strokeRect(1,1,766,766);
    for(let i=0;i<300;i++){ctx.strokeStyle=random()<.5?"#9ec4cd18":"#15171850";ctx.lineWidth=.4+random()*3;
      const a=random()*768,b=random()*768;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(a+random()*160,b+random()*30);ctx.stroke();}
    for(let i=0;i<24;i++){ctx.fillStyle="#0a0e1215";ctx.beginPath();ctx.ellipse(random()*768,random()*768,random()*90,random()*70,0,0,Math.PI*2);ctx.fill();}
  });
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(12,8);
  const floor=new T.Mesh(new T.PlaneGeometry(36,24),new T.MeshPhongMaterial({map:texture,shininess:12,specular:0x27383c}));
  floor.position.set(15,9,-.001);shop.add(floor);
  box(shop,[15,9,-.3],[32,20,.58],black);
  for(const y of [1.7,15.15])box(shop,[15,y,.008],[29,.07,.013],yellow);
  for(let x=.8;x<30;x+=.8)for(const y of [1.95,14.9])box(shop,[x,y,.012],[.4,.075,.017],ochre,0,.42);
  for(const y of [4,4.22])box(shop,[15,y,.012],[30,.095,.021],seam);
  for(let x=2;x<30;x+=1.4)box(shop,[x,4.11,.014],[.055,.32,.028],steel);
  for(const c of columns){
    const x=c.min[0]+.2,y=c.min[1]+.2,group=y<9?front:shop;
    box(group,[x,y,4.5],[.4,.4,9],steel);
    for(const u of [-.18,.18])box(group,[x+u,y,4.5],[.05,.48,9],seam);
    box(group,[x,y,.34],[.79,.79,.68],seam);
    for(let j=0;j<4;j++)box(group,[x,y,.8+j*.23],[.44,.44,.12],j%2?black:yellow);
    box(group,[x,y,8.55],[.73,.6,.52],black);pool(shop,[x,y,.024],2.1,2.1,0,.9);
  }
  for(const y of [0,18]){
    const g=y?shop:front;
    for(const z of [8.68,8.94])box(g,[15,y,z],[30.7,.45,.105],steel);
    box(g,[15,y,8.82],[30.7,.17,.25],seam);
    box(g,[15,y,9.02],[30.6,.15,.08],chrome);
  }
  box(shop,[15,18.5,5.7],[31,.25,11.4],seam);
  for(let x=0;x<=30;x+=.33)box(shop,[x,18.31,5.5],[.055,.085,11],0x273f48);
  for(let i=0;i<5;i++){
    const x=i*6+3;
    box(shop,[x,18.2,6.23],[5.5,.08,3.4],black);
    for(let j=0;j<6;j++)for(let k=0;k<4;k++){
      const c=[0x325164,0x537482,0x416378,0x385168,0x3e5969][(i*23+j*13+k*3)%5]!;
      stripe(shop,[x-2.25+j*.9,18.12,5.03+k*.8],[.83,.025,.73],c);
    }
    rod(shop,[x-2.7,17.91,4.45],[x+2.7,17.91,8.0],.065,black,6);
    rod(shop,[x+2.7,17.91,4.45],[x-2.7,17.91,8.0],.065,black,6);
    box(shop,[x,17.9,4.3],[5.65,.36,.13],steel);
    for(const u of [-1.95,1.95]){
      light(shop,[x+u,17.7,4.1]);
      pool(shop,[x+u,17.15,.02],4,5,0xf29029,.33);
    }
    for(let z=.35;z<3.7;z+=.17)box(shop,[x,18.1,z],[4.96,.16,.12],z>3.2?steel:0x37474e);
    for(let k=0;k<3;k++){
      const y=3+k*6;
      box(ceiling,[x,y,11.15],[6,.08,.22],steel);
      rod(ceiling,[x,y,11.12],[x,y,10],.025,black,8);light(ceiling,[x,y,9.93]);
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
  box(shop,[23,13,.42],[1.9,1.9,.8],seam,.06);
  for(let i=0;i<7;i++)box(shop,[22.22+i*.26,13,.88],[.16,1.8,.12],steel);
  for(const x of [10.78,11.46,12.14]){
    box(shop,[x,10.6,.56],[.66,1,1.12],steel,.05);
    for(let j=0;j<4;j++)box(shop,[x,10.6,1.14+j*.12],[.58,.83,.11],j%2?chrome:enamel);
  }
  // Adjacent tooling, conduit, and colour-coded service line.
  for(let j=0;j<3;j++){
    const x=28.3+j*.55;
    drum(shop,[x,16,.78],.22,1.54,j===0?ochre:steel,24);
    ring(shop,[x,16,1.42],.22,.04,chrome);drum(shop,[x,16,1.6],.11,.15,brass);
  }
  for(const [x,y,w,h] of [[26.1,13.5,6,5],[23.43,9.48,3,3],[17.85,1.6,5,5],[6.8,16.25,6,4],[23,13,4,4]] as const)
    pool(shop,[x,y,.02],w,h,0,.94);
  stencil(shop,[21,17.61,2.06],4,1.55,"BAY  07","#a6b1aa");
  // Plan only: floor-level centreline marks lay out the oblique traverse.
  // These show the request, never the verified-clear prefix.
  const route=assembly(scene);
  for(let i=0;i<43;i++){
    const u=(i+.5)/43;
    box(route,[3+20*u,3+10*u,.032],[.32,.078,.012],0xffd386,0,Math.atan2(1,2),true);
  }
  return {ceiling,front,route};
}

export function spindlePress(scene:T.Scene,d:Shop){
  const {rod,drum,ring,box,pinCircle,pool,stripe,glow,stencil}=d;
  const frame=assembly(scene,[26.1,13.5,0]);
  const slide=assembly(frame),wheel=assembly(slide,[0,0,5.67]);
  box(frame,[0,0,.3],[2.94,2.54,.6],seam,.075);
  box(frame,[0,0,.61],[2.72,2.29,.23],steel,.04);
  box(frame,[0,0,.81],[2.3,1.93,.27],paint,.05);
  box(frame,[0,0,.99],[1.33,1.36,.17],seam,.028);
  box(frame,[0,0,1.095],[1.03,1,.05],chrome,.02);
  // A separate hot specimen on the anvil. No ladle discharge is simulated.
  box(frame,[0,0,1.16],[.84,.62,.08],0xffaa20,.02,0,true);
  box(frame,[0,0,1.191],[.72,.52,.017],0xffee72,0,0,true);
  const flare=glow(frame,[.03,-.33,1.22],2.4,1.5,0xff640c,.57);
  const light=new T.PointLight(0xff640a,4,3,1.5);light.position.set(0,-.41,1.32);frame.add(light);
  pool(frame,[0,-.88,.026],5,4,0xff7d19,.62);
  for(const x of [-1.12,1.12]){
    box(frame,[x,.08,2.16],[.56,1.65,2.93],paint,.065);
    box(frame,[x,-.765,2.26],[.37,.065,2.46],enamel,.02);
    box(frame,[x,-.819,2.29],[.105,.045,2.3],steel,.012);
    box(frame,[x,.02,1.02],[.72,1.9,.44],enamel,.042);
    for(const y of [-.69,.69]){
      const xx=x*.72;
      rod(frame,[xx,y,.85],[xx,y,3.71],.078,chrome,20);
      for(const z of [1.05,3.43])drum(frame,[xx,y,z],.14,.19,brass,18);
      for(const z of [1.67,2.57])drum(slide,[xx,y,z+.2],.115,.17,steel);
      drum(frame,[x,y,4.45],.14,.2,black,6);
      drum(frame,[x,y,4.58],.08,.06,chrome,12);
    }
    for(let z=1.3;z<3.5;z+=.41)
      rod(frame,[x,-.84,z],[x,-.917,z],.046,chrome,6);
    for(const y of [-.4,.42]){
      rod(frame,[x*1.28,y,.6],[x*1.28,y,3.87],.026,brass,10);
      for(let z=1;z<3.48;z+=.64)box(frame,[x*1.27,y,z],[.09,.1,.05],black);
    }
    for(const y of [-1.05,1.05])drum(frame,[x,y,.65],.08,.085,black,6);
  }
  box(frame,[0,0,3.94],[2.93,2.09,.92],paint,.077);
  box(frame,[0,-1.039,3.95],[2.57,.089,.52],black,.028);
  stencil(frame,[0,-1.09,3.96],1.87,.435,"FORGE   177","#f7d79f");
  for(const x of [-1.1,1.1])for(const z of [3.78,4.12])
    rod(frame,[x,-1.07,z],[x,-1.14,z],.046,brass,6);
  for(const z of [3.59,4.34])box(frame,[0,.015,z],[2.96,2.13,.072],steel,.01);
  for(const z of [3.4,4.48]){
    drum(frame,[0,0,z],.61,.19,seam,32);
    drum(frame,[0,0,z+.12],.48,.17,brass,32);ring(frame,[0,0,z+.196],.39,.035,steel);
    pinCircle(frame,[0,0,z+.115],.535,12,.048,chrome);
  }
  box(slide,[0,0,2.30],[1.5,1.55,.68],enamel,.045);
  box(slide,[0,0,1.94],[1.25,1.19,.145],steel,.016);
  box(slide,[0,0,1.82],[.97,.92,.12],black,.012);
  box(slide,[0,-.783,2.27],[1.4,.036,.18],yellow);
  for(let i=-3;i<=3;i++)box(slide,[i*.19,-.81,2.27],[.085,.038,.184],black);
  drum(slide,[0,0,2.72],.55,.26,steel,32);
  drum(slide,[0,0,2.87],.39,.1,brass,32);
  drum(wheel,[0,0,-1.39],.223,2.92,steel,36);
  // One visible turn per 120 mm. Thread and wheel descend as one rigid part.
  const curve=new T.CatmullRomCurve3(Array.from({length:577},(_,i)=>{
    const a=i*Math.PI/12;return new T.Vector3(.241*Math.cos(a),.241*Math.sin(a),-.12*i/24);}));
  d.emit(wheel,new T.TubeGeometry(curve,576,.039,6,false),[0,0,.02],chrome);
  drum(wheel,[0,0,0],.39,.6,ochre,48);drum(wheel,[0,0,.31],.29,.092,steel,32);
  drum(wheel,[0,0,.38],.16,.065,black,8);
  pinCircle(wheel,[0,0,.316],.34,10,.034,chrome);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4,x=Math.cos(a),y=Math.sin(a);
    box(wheel,[.67*x,.67*y,0],[.68,.185,.225],ochre,.025,a);
    box(wheel,[.65*x,.65*y,.12],[.62,.05,.064],yellow,.012,a);
    drum(wheel,[.957*x,.957*y,.18],.045,.05,chrome,6);
  }
  for(const [z,t,c] of [[-.11,.085,steel],[.018,.108,ochre],[.135,.055,yellow]] as const)ring(wheel,[0,0,z],.99,t,c);
  for(let j=0;j<16;j++)ring(wheel,[0,0,.033],1.091,.012,j===0?0xffdf9e:0xff8f1c,true,j*Math.PI/8,j===0?.24:.055);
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
    light.intensity=2.1+13*pulse;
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
  const {rod,box,ring,drum,pinCircle,glow,pool,stencil}=d;
  const bridge=assembly(scene),car=assembly(bridge),hook=assembly(car),bail=assembly(hook),pot=assembly(hook);
  const ropes=assembly(car);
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
  box(hook,[0,0,.26],[.62,.55,.53],yellow,.05);
  for(const y of [-.287,.287])rod(hook,[0,y-.035,.26],[0,y+.035,.26],.19,black);
  rod(hook,[0,-.33,.26],[0,.33,.26],.076,chrome);
  for(const x of [-.79,.79]){
    rod(bail,[0,0,0],[x,0,-.47],.052,chrome);
    rod(bail,[x,0,-.47],[x,0,-2],.055,steel);
  }
  // A cylindrical 1.6 × 1.8 m pot. Its thin suspension and trunnions
  // are contextual, not members of the ladle clearance question.
  drum(pot,[0,0,-.915],.793,1.77,0x57372a,48);
  for(const [z,c] of [[-.043,steel],[-.23,black],[-1.46,black],[-1.73,steel]] as const)
    ring(pot,[0,0,z],.752,.045,c);
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    box(pot,[.779*Math.cos(a),.779*Math.sin(a),-.865],[.036,.078,1.16],j%2?brass:steel,0,a);
  }
  drum(pot,[0,0,-.02],.736,.024,0xff8208,48,true);
  drum(pot,[0,0,-.004],.69,.008,0xffea91,48,true);
  ring(pot,[0,0,-.075],.791,.009,0xff7114,true);
  pinCircle(pot,[0,0,-.107],.769,20,.022,brass);
  for(let i=0;i<18;i++){
    const a=i*2.4,r=.66*(i%7)/7;
    ring(pot,[Math.cos(a)*r,Math.sin(a)*r,.001],.018+(i%3)*.017,.009,0xff9a14,true);
  }
  stencil(pot,[0,-.82,-.83],.79,.33,"L  07","#f2ba69");
  const light=new T.PointLight(0xff6009,18,5,1.65);light.position.set(0,-.09,.42);pot.add(light);
  glow(pot,[0,-.41,.12],5.75,3.5,0xff5700,.68);
  glow(pot,[0,-.36,.135],3.8,.83,0xffb226,.55);
  const reflection=pool(scene,[0,0,.04],5.2,4.8,0xff7609,.55);
  const mist=Array.from({length:17},(_,j)=>glow(pot,[0,0,0],.21,.46,j%2?0xff7400:0xffc361,.2));
  return (p:Point,theta:number,seconds:number)=>{
    bridge.position.x=p[0];car.position.y=p[1];hook.position.z=p[2];
    ropes.position.z=9.36;ropes.scale.z=9.36-p[2]-.49;
    const direction=new T.Vector3(1,-2,0).normalize().multiplyScalar(Math.sin(theta));
    direction.z=-Math.cos(theta);
    bail.quaternion.setFromUnitVectors(new T.Vector3(0,0,-1),direction);
    pot.position.copy(direction).multiplyScalar(2);
    reflection.position.set(p[0]+pot.position.x,p[1]+pot.position.y,.04);
    mist.forEach((s,j)=>{
      const u=(seconds*.65+j*.338)%1,a=j*2.4+seconds*.56;
      s.position.set(.58*Math.cos(a)+.15*u,.43*Math.sin(a),u*.8);
      s.material.opacity=.24*(1-u);
    });
  };
}
