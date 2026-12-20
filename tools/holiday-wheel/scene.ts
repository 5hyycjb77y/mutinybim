// SPDX-License-Identifier: Apache-2.0
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { barHigh, barLow, cabinPoses, check, stageLift, step, wheel } from "../../packages/bim-moves/src/examples/holiday-wheel";
import { set, stage } from "./set";

const el = <E extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as E;
const button=(id:string)=>el<HTMLButtonElement>(id);
const canvas=el<HTMLCanvasElement>("scene");
const press=(ids:string[],choice:string)=>ids.forEach(id=>button(id).setAttribute("aria-pressed",String(id===choice)));
const rad=Math.PI/180;
const scene=new T.Scene();
const camera=new T.PerspectiveCamera(42,1,.1,250);
const context=canvas.getContext("webgl2",{antialias:true,alpha:true});
if(!context){el("fallback").hidden=false;throw Error("WebGL 2 unavailable")}
const renderer=new T.WebGLRenderer({canvas,context,antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
renderer.setClearColor(0,0);
canvas.style.background="linear-gradient(#061734,#25417b 40%,#e4a0a0 69%,#fcd1ac)";
scene.fog=new T.FogExp2(0x365488,.013);
scene.add(new T.HemisphereLight(0xdbeaff,0xb68f95,1.65));
const moon=new T.DirectionalLight(0xffe0a6,2);moon.position.set(-15,20,18);scene.add(moon);
const controls=new OrbitControls(camera,canvas);
controls.enableDamping=true;controls.enablePan=false;controls.minDistance=4;controls.maxDistance=76;
controls.maxPolarAngle=Math.PI*.53;
const model=set(scene),theatre=stage(scene);
const views=["wide","clock","close","side"];
let view="wide",showTab=false;
function frame(id:string) {
  view=id;press(views,id);
  document.querySelector("header")!.classList.toggle("compact",id!=="wide");
  const narrow=canvas.clientWidth<=850;
  const scale=Math.max(1,(narrow?1.12:1.63)/camera.aspect);
  const [target,eye]=({
    wide:[[-.15,10.8,0],[3,4.4,42]],
    clock:[[-15.4,9.4,-5.5],[-4,1.5,22]],
    close:[[2,2.4,0],[3,1.4,11]],
    side:[[.8,4,0],[18,2.8,4]],
    stage:[[-12,2.8,3.3],[1.5,1.6,13.8]],
    finale:[[-2.8,10.7,1],[5,3.5,42]],
  } as Record<string,[[number,number,number],[number,number,number]]>)[id]!;
  controls.target.set(...target);
  camera.position.set(...eye).multiplyScalar(scale).add(controls.target);
  controls.update();
}
views.forEach(id=>button(id).onclick=()=>frame(id));
function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();frame(view);
}
new ResizeObserver(resize).observe(canvas);resize();
const snow=new Float32Array(1350*3);
for(let i=0;i<snow.length;i+=3){
  snow[i]=Math.random()*90-45;snow[i+1]=Math.random()*48;snow[i+2]=Math.random()*60-30;
}
const flakes=new T.BufferGeometry();flakes.setAttribute("position",new T.BufferAttribute(snow,3));
scene.add(new T.Points(flakes,new T.PointsMaterial({color:0xfffaff,size:.065,transparent:true,opacity:.82})));
const sparkle=new T.Group();scene.add(sparkle);
for(let i=0;i<130;i++){
  const flake=new T.Mesh(new T.BoxGeometry(.12,.23,.06),new T.MeshBasicMaterial({color:[0xffce56,0xe84057,0x50e5cd,0xffffff][i%4]}));
  sparkle.add(flake);
}
sparkle.visible=false;
const angle=el<HTMLInputElement>("angle"),out=el<HTMLOutputElement>("degrees");
let deg=0,playing=false;
function turn(a:number){
  deg=a;angle.value=String(a);out.value=a.toFixed(1)+"°";
  model.axle.rotation.z=a*rad;
  cabinPoses(a).forEach(({centerM},i)=>model.pods[i]!.position.set(...centerM));
}
function play(value:boolean){playing=value;button("play").textContent=value?"Pause":"Play"}
angle.oninput=()=>{play(false);turn(+angle.value)};
button("play").onclick=()=>play(!playing);
button("home").onclick=()=>{play(false);turn(0)};
button("step").onclick=()=>{play(false);turn((Math.floor(deg/step+1e-6)+1)*step%360)};
let north=4;
let answer:ReturnType<typeof check>;
const locations={away:4,edge:1.2,inside:0};
function place(id:keyof typeof locations){
  play(false);north=locations[id];
  const f=wheel(north);
  const crate=f.obstacles[0]!;
  model.crate.position.set((crate.min[0]+crate.max[0])/2,0,-north);
  press(Object.keys(locations),id);
  answer=check(f);
  const hit=answer.contact, state=answer.verdict;
  el("status").textContent={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"}[state];
  el("status").style.color={clear:"#83edcc",blocked:"#ff9383",not_proven:"#ffdb91"}[state];
  el("detail").textContent=hit?
    hit.body+" meets the crate within "+hit.at[0]![0].toFixed(2)+"–"+hit.at[0]![1].toFixed(2)+"°. This interval does not locate first contact.":
    state==="clear"?"Every cabin box misses the crate over the full turn. Move it into the path to see a mid-turn hit.":
    "Their edges may overlap. The checker found neither proven separation nor a centre inside the crate.";
  button("jump").textContent=hit?"View contact":"See the midpoint";
  turn(0);
}
for(const id of Object.keys(locations) as (keyof typeof locations)[])button(id).onclick=()=>{place(id);frame("close")};
button("jump").onclick=()=>{
  play(false);const span=answer.contact?.at[0];
  turn(span?(span[0]+span[1])/2:step/2);frame("close");
};
button("receipt").onclick=()=>{
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([JSON.stringify(answer.witness)],{type:"application/json"}));
  link.download="wheel-"+answer.verdict+".json";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
};
place("away");

const audio=document.querySelector<HTMLAudioElement>("#radio");
const bpm=145,seconds=60/bpm;
const cues=["Lights up","Call the bus","Roll the wheel","Cast wave","Gold lights","Finale"];
const kit=["Place 12 deck panels","Add four truss towers","Set the canopy","Add lights & PA","Place the support frames","Fit the axle and rim","Hang 12 cabins"];
const built=["Empty stage pad","12 deck panels","Deck + 4 truss towers","Canopy in place","Stage ready · build the wheel","Two support frames","Wheel on its axle","Stage and wheel ready"];
const go=button("go"),build=button("build"),prompt=el("prompt");
const meter=el<HTMLProgressElement>("beat");
let phase=0,live=false,points=0,index=0,start=0,wheelAt=-1,flashAt=-1,bus=false;
let starting=false,runId=0,parked=false,liftAt=-1,waving=false;
if(!audio)el("credit").textContent="Silent rehearsal · 145 BPM";
function feedback(message:string){prompt.textContent=message}
function rig(){
  const inLift=showTab&&phase===2;
  theatre.bar.visible=!showTab||phase>=2;
  theatre.bar.position.y=inLift?barLow:barHigh;
  theatre.brace.visible=inLift;
  theatre.brace.position.z=parked?-.6:.95;
  button("park").hidden=!inLift||parked;
  el("lift").textContent="";
  build.disabled=false;
  theatre.phases.forEach((g,i)=>g.visible=!showTab||i<phase);
  model.stands.visible=!showTab||phase>=5;
  model.axle.visible=!showTab||phase>=6;
  model.pods.forEach(p=>p.visible=!showTab||phase>=7);
  lock(showTab&&phase<kit.length);
  el("parts").textContent=built[phase]!;el<HTMLProgressElement>("rig").value=phase;
  build.hidden=phase===kit.length;build.textContent=kit[phase]??"";
  go.disabled=phase<kit.length;
  if(phase<kit.length)feedback("Build the set to unlock the show.");
  else feedback(answer.verdict==="clear"?"Ready for six cues. Watch the bar and tap on gold.":"Wheel held. Move the crate away in the Wheel tab.");
  if(inLift){
    const result=check(stageLift(parked));
    build.disabled=result.verdict!=="clear";
    build.textContent=build.disabled?"Lift held":"Lift bar and set canopy";
    feedback(build.disabled?"The bar misses the brace at both stops. Check the space between them.":"The bar can pass the parked brace.");
    el("lift").textContent=result.verdict==="blocked"?"Blocked · Lighting bar meets the brace mid-lift.":
      result.verdict==="clear"?"Clear · Lighting bar versus brace only.":"Not proven · Lift held.";
  }
}
button("park").onclick=()=>{parked=true;rig()};
function lock(value:boolean){
  for(const id of ["play","home","step","angle"])el<HTMLButtonElement>(id).disabled=value;
}
function stop(){
  runId++;live=false;starting=false;audio?.pause();play(false);lock(false);go.textContent="Start show";
  wheelAt=-1;flashAt=-1;bus=false;waving=false;meter.value=0;el("label").textContent="Standby";sparkle.visible=false;
  for(const lamp of theatre.lamps){lamp.intensity=12;lamp.color.setHex(0xffb23b)}
}
function tab(on:boolean){
  stop();liftAt=-1;showTab=on;press(["travelTab","showTab"],on?"showTab":"travelTab");
  el("travel").hidden=on;el("show").hidden=!on;el("score").textContent="";
  rig();frame(on?"stage":"wide");
}
button("travelTab").onclick=()=>tab(false);button("showTab").onclick=()=>tab(true);
build.onclick=()=>{
  if(phase===2){
    if(liftAt>=0||check(stageLift(parked)).verdict!=="clear")return;
    build.disabled=true;build.textContent="Lifting…";liftAt=performance.now();return;
  }
  phase=Math.min(kit.length,phase+1);rig();frame(phase>=5?"wide":"stage");
};
button("reset").onclick=()=>{stop();phase=0;parked=false;liftAt=-1;el("score").textContent="";rig();frame("stage");turn(0)};
const elapsed=()=>audio?audio.currentTime:(performance.now()-start)/1000;
function nextCue(){return (8+index*8)*seconds}
function cueLabel(){
  el("score").textContent=points+" / 600";
  el("label").textContent=index<cues.length?"Cue "+(index+1)+" / 6":"Curtain call";
  go.textContent=cues[index]??"Finish";go.disabled=index===cues.length;
}
async function begin(){
  if(phase<kit.length||starting)return;
  answer=check(wheel(north));
  if(answer.verdict!=="clear"){feedback("Wheel held. Choose Wheel → Away, then return to the stage.");return}
  stop();const ticket=runId;starting=true;lock(true);frame("stage");turn(0);
  if(audio){
    audio.currentTime=0;audio.volume=.48;
    try{await audio.play()}catch{if(ticket===runId){stop();feedback("Audio could not start. Try enabling audio in your browser.")}return}
  }
  if(ticket!==runId)return;
  starting=false;start=performance.now();live=true;points=0;index=0;cueLabel();feedback("Stand by for the first cue.");
}
function fire(){
  if(!live){void begin();return}
  if(index>=cues.length)return;
  const now=elapsed(),delta=Math.abs(now-nextCue());
  if(delta>.58){feedback("A little early. Tap when the bar turns gold.");return}
  const score=delta<.22?100:65;
  points+=score;
  if(index===0)theatre.lamps.forEach(l=>l.intensity=35);
  if(index===1)bus=true;
  if(index===2 && check(wheel(north)).verdict==="clear"){wheelAt=now;frame("finale")}
  if(index===3){waving=true;frame("stage")}
  if(index===4)theatre.lamps.forEach(l=>{l.color.setHex(0xffce53);l.intensity=55});
  if(index===5){flashAt=now;frame("finale")}
  feedback(cues[index]+" · +"+score);index++;cueLabel();
}
go.onclick=fire;
window.addEventListener("keydown",e=>{
  if(e.code==="Space"&&showTab&&phase===kit.length&&!e.repeat){e.preventDefault();fire()}
});
function advance(){
  const now=elapsed();
  while(index<cues.length && now>nextCue()+.58){
    feedback("Missed "+cues[index]!.toLowerCase()+". Keep going!");index++;cueLabel();
  }
  if(index<cues.length){
    const left=nextCue()-now;
    meter.value=Math.min(1,1-left/(8*seconds));go.style.background=left<=.58?"#ffda94":"#a9c5d8";
  } else {meter.value=1;feedback("Curtain call · "+points+" points")}
  if(wheelAt>=0)turn(((now-wheelAt)*9)%360);
  if(flashAt>=0){
    sparkle.visible=true;
    sparkle.children.forEach((p,i)=>{
      const t=now-flashAt;
      p.position.set(-13+(i%17-8)*t,4+(4+i%9)*t-4.9*t*t,3+Math.sin(i)*t*3);
      p.rotation.set(i+t*3,t*6,i);p.visible=p.position.y>.1;
    });
  }
  if(now>=56*seconds||audio?.ended){
    stop();go.disabled=false;go.textContent="Play again";feedback("Curtain call! "+points+" of 600 points.");el("label").textContent="Show complete";
  }
}
rig();
let last=performance.now(),clockAt=-Infinity;
renderer.setAnimationLoop(now=>{
  const dt=Math.max(0,Math.min((now-last)*.001,.06));last=now;
  if(playing)turn((deg+dt*8)%360);
  if(liftAt>=0){
    const u=T.MathUtils.clamp((now-liftAt)/2000,0,1);
    theatre.bar.position.y=barLow+(barHigh-barLow)*u*u*(3-2*u);
    if(u===1){liftAt=-1;phase=3;rig()}
  }
  if(live)advance();
  if(now-clockAt>1000){model.clock();clockAt=now}
  const beat=live?elapsed()/seconds:0;
  theatre.players.forEach((p,i)=>{
    p.position.y=.96+Math.abs(Math.sin(Math.PI*(beat+i*.5)))*(live ? .27 : 0);
    p.rotation.z=live ? .13*Math.sin(beat*Math.PI+i) : 0;
    p.userData.arms.forEach((arm:T.Group,k:number)=>arm.rotation.z=waving?(k?1:-1)*(.6+.55*Math.sin(beat*Math.PI+i)):0);
  });
  theatre.bus.visible=bus;theatre.bus.position.x=bus?1.05*Math.sin(beat*.55):0;
  for(let i=1;i<snow.length;i+=3)snow[i]=(snow[i]!+48-dt*(.45+(i%11)*.075))%48;
  flakes.attributes.position!.needsUpdate=true;controls.update();renderer.render(scene,camera);
});
