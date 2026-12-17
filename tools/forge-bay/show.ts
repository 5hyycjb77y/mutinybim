// SPDX-License-Identifier: Apache-2.0
import { makeScene, pose } from "./scene";
import { presets, machines, stands, columns, pillar, boom, type Fixture } from "./model";
import { prove, replay, type Receipt } from "./receipt";
import type { Cut } from "./stations";

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=(id:string)=>el<HTMLInputElement>(id);
const text=(id:string,value:string)=>{if(el(id).textContent!==value)el(id).textContent=value;};
const button=(id:string)=>el<HTMLButtonElement>(id);
const params=new URLSearchParams(location.search),clip=params.has("clip");
if(clip)document.documentElement.classList.add("clip");
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const ids=["swing","drop","lag"] as const;
const range=input("time"),camera=el<HTMLSelectElement>("camera"),receipt=el<HTMLTextAreaElement>("receipt");
const fill=(r:HTMLInputElement)=>r.style.setProperty("--fill",100*(r.valueAsNumber-Number(r.min))/(Number(r.max)-Number(r.min))+"%");
const label={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"} as const;
const stations:Record<Cut,string>={press:"M267",run:"M096",plan:"BAY 07",toe:"M098",mono:"M097",jib:"M098",wall:"M099",form:"M265",brake:"M266"};
const run=(c:Cut)=>["run","plan","toe"].includes(c);
const length=(c:Cut)=>run(c)?16:c==="press"?6:["brake","form"].includes(c)?4:8;
const presetButtons=Array.from(document.querySelectorAll<HTMLButtonElement>("[data-preset]"));
let machine:Cut="press",fixture:Fixture={...presets.clear!},current:Receipt|null=null,wire="",playing=false,t=0,epoch=0;
let dirty=true,stopOnCatch=false,revision=0;
const canvas=el<HTMLCanvasElement>("bay");
const scene=canvas.getContext("webgl2",{antialias:true,preserveDrawingBuffer:true,powerPreference:"high-performance"})?makeScene(canvas):null;
if(!scene){
  el("fallback").hidden=false;canvas.hidden=true;
  for(const entry of camera.options)if(entry.value!=="plan")entry.disabled=true;
  button("reset").disabled=true;
}
function plan(s:number){
  const map=el<HTMLCanvasElement>("map");
  map.width=map.clientWidth*2;map.height=map.clientHeight*2;
  const ctx=map.getContext("2d")!,scale=Math.min(map.width/33,map.height/25);
  ctx.translate(map.width/2-15*scale,map.height/2+9*scale);ctx.scale(scale,-scale);
  ctx.fillStyle="#243741";ctx.fillRect(0,0,30,18);
  for(const o of [...machines,...stands,...columns,pillar,...boom]){
    ctx.fillStyle=o.id.startsWith("M098")?"#ffab35":"#809da2";
    ctx.fillRect(o.min[0],o.min[1],o.max[0]-o.min[0],o.max[1]-o.min[1]);
  }
  ctx.strokeStyle="#f8dfaf";ctx.lineWidth=.06;ctx.beginPath();ctx.moveTo(3,3);ctx.lineTo(23,13);ctx.stroke();
  const p=pose(s,fixture),swing=2*Math.sin(fixture.swing*Math.PI/180)/Math.sqrt(5);
  ctx.fillStyle="#fd7320";ctx.beginPath();ctx.arc(p[0]+swing,p[1]-2*swing,.8,0,2*Math.PI);ctx.fill();
  return "Hook  "+p.map(x=>x.toFixed(2)).join(" / ")+" m";
}
function controls(){
  text("swingOut","0–"+fixture.swing.toFixed(2)+"°");
  text("lagOut",fixture.lag.toFixed(1)+" mm");
  text("dropOut",fixture.drop+" mm");
  ids.forEach(id=>fill(input(id)));
  for(const b of presetButtons){
    const f=presets[b.dataset.preset!]!;
    b.setAttribute("aria-pressed",String(ids.every(id=>f[id]===fixture[id])));
  }
}
function sync(){
  epoch=performance.now()-1000*t;range.max=String(length(machine));
  text("play",playing?"Pause":t===length(machine)?"Replay":"Play");
  camera.value=machine;dirty=true;
}
function choose(c:Cut,at=0,autoplay=false){
  machine=scene?c:"plan";t=scene?at:run(c)?at:0;playing=autoplay;
  stopOnCatch=false;scene?.reset();sync();
}
function draw(){
  const spot=el("spot"),visible=scene&&current?.answer.contact&&machine==="toe"&&Math.abs(t-11)<.001;
  const position=scene?scene.frame(machine,fixture,t,clip,!!visible):plan(t);
  text("shot",stations[machine]);text("position",position);
  text("clock",t.toFixed(2)+" / "+length(machine)+" s");
  range.value=String(t);fill(range);
  spot.style.display=visible?"block":"none";
  if(visible){const [x,y]=scene!.project();spot.style.left=x+"px";spot.style.top=y+"px";}
  dirty=false;document.documentElement.dataset.rendered=machine;
}
function animate(now:number){
  if(playing){
    const end=length(machine);t=Math.max(0,(now-epoch)/1000);
    const hit=stopOnCatch&&current?.answer.contact;
    if(hit&&t>=hit.seconds){choose("toe",hit.seconds,false);}
    else if(stopOnCatch&&current?.answer.status==="not_proven"&&current.answer.travelStop&&t>=(current.answer.clearUntil??0)){
      choose("toe",current.answer.clearUntil??0,false);
    }else if(run(machine)&&t>=end){t=end;playing=false;sync();}
    else if(t>=end)t%=end;
    dirty=true;
  }
  if(dirty)draw();
  requestAnimationFrame(animate);
}

function checks(w:Receipt|null){
  const rows=el("checks");
  rows.replaceChildren();
  const a=w?.answer,c=a?.checks;
  type State=keyof typeof label;
  function test(id:string,name:string,info:string,state:State|undefined,shot:Cut,start:number){
    const b=document.createElement("button");b.className="test";b.dataset.check=shot;
    const badge=state==="not_proven"?"Not proven":state==="blocked"?"Short":state==="clear"?"Met":"Stale";
    const r=document.createElement("div"),title=document.createElement("strong"),flag=document.createElement("span");
    title.textContent=name;flag.textContent=badge;flag.className="code";flag.dataset.state=state??"stale";
    r.append(title,flag);
    const small=document.createElement("span");small.className="small";small.textContent=id;
    const note=document.createElement("span");note.className="detail";
    note.textContent=!state?"Unknown · recheck fixture":state==="not_proven"?"Unknown · "+info:info;
    b.append(small,r,note);
    b.onclick=()=>choose(shot,start,!reduced&&!run(shot));
    rows.appendChild(b);
  }
  test("M096 / TRAVERSE","Ladle clearance",a?.contact?"Boom toe at 11 s · not first contact":c?.travel==="clear"?"Gap > 0 through the full run":"full-run clearance",c?.travel,"toe",11);
  test("M096 / TRANSFER","Pick & drop","Each end ≥ 300 mm",
    c?.pick==="clear"&&c.drop==="clear"?"clear":c?.pick==="blocked"||c?.drop==="blocked"?"blocked":c?"not_proven":undefined,"plan",16);
  test("M096 / HOOK","Over press head",(c?.head==="not_proven"?"":(fixture.drop-6100)+" mm · ")+"minimum ≥ 500 mm",c?.head,"run",16);
  test("M267 / SCREW","Die before stop","560 < 600 mm · 4⅔ turns at 120 mm/rev",c?.M267,"press",3.12);
  test("M266 / BRAKE","Bed synchrony",fixture.lag.toFixed(1)+" mm · limit ≤ 0.5 mm over 3 m",c?.M266,"brake",2);
  test("M265 / FORM","Direct ram","420 ≤ 450 mm · ram above 1.05 m bed",c?.M265,"form",2);
  test("M097 / RAIL","Die from rack","R 4 m · 0–100° · underside > 2 m",c?.M097,"mono",3);
  test("M098 / PILLAR","Die change","96–180° inside 0–270° · reach ≤ 5 m",c?.M098,"jib",3);
  test("M099 / WALL","Blank transfer","3 + 2.5 m arms · underside > 1.5 m",c?.M099,"wall",3);
}
function resetEvidence(){
  revision++;current=null;receipt.value="";wire="";button("copy").disabled=true;
  text("copyStatus","");text("prefix","No current proof.");checks(null);
}
function runCheck(){
  resetEvidence();
  try{
    const data=JSON.stringify(prove(fixture));
    const result=replay(JSON.parse(data),fixture);
    if(result.status!=="ok")throw Error(result.reason);
    current=result.receipt;wire=data;receipt.value=wire;button("copy").disabled=false;
    const a=current.answer,c=a.checks,contact=a.contact;
    text("verdict",label[a.status]);el("verdict").dataset.state=a.status;
    const reasons=[];
    if(contact)reasons.push("Boom toe · 11 s");
    else if(c.travel==="not_proven")reasons.push("Grazing · depth limit");
    if(c.head!=="clear")reasons.push(c.head==="blocked"?"Hook too low":"Hook on limit");
    if(c.M266!=="clear")reasons.push("Brake offset");
    text("stop",reasons.join(" / ")||"None");
    text("verified",a.clearUntil===null?"EMPTY prefix":"0–"+a.clearUntil+" s");
    text("reader",a.clearUntil===null?"Accepted · EMPTY prefix":a.clearUntil<16?"Accepted · prefix only":"Accepted · full lift");
    const partials=Object.entries(current.graph).flatMap(([id,{summary:v}])=>
      v.prefix===v.leaves?[]:[id+": "+(v.prefix?"prefix only ("+v.prefix+"/"+v.leaves+" cells)":"EMPTY prefix")+" · "+v.stop]);
    text("prefix",partials.length?"Reader accepted these limited results: "+partials.join("; ")+". A valid counterexample can have no clear prefix.":"Reader accepted all declared checks over their full ranges.");
    const prefix=c.travel==="not_proven"?"The outer envelope grazes the jib. No solid hit was proved.":"";
    text("why",contact?"Both ends clear. At 11 s the pot hits the jib nose. First impact time is unknown.":
      c.M266==="blocked"?"The right ram lags by "+fixture.lag.toFixed(1)+" mm. The bed allows 0.5 mm.":
      c.head==="blocked"?"The hook finishes below its required level. Raise it and recheck.":
      c.head==="not_proven"?"The hook is on the clearance limit. The interval straddles it.":
      prefix||"The ladle clears. Try Catch: both ends still fit, but the route changes verdict.");
    checks(current);
  }catch(e){
    resetEvidence();text("verdict","Not proven");el("verdict").dataset.state="not_proven";
    text("verified","Unknown");text("reader","Rejected");text("stop","Reader error");text("why","No current evidence. "+String(e));
  }
  dirty=true;
}
function loadPreset(name:string){
  fixture={...presets[name]!};ids.forEach(id=>{input(id).value=String(fixture[id]);});controls();
  if(name==="clear")choose("press",2.21,!reduced);
  else if(name==="lag")choose("brake",2,false);
  else choose("toe",11,false);
  runCheck();sync();
}
for(const b of presetButtons)b.onclick=()=>loadPreset(b.dataset.preset!);
for(const id of ids){
  input(id).oninput=()=>{
    const last=current?.answer.status;
    fixture={...fixture,[id]:input(id).valueAsNumber};
    controls();playing=false;stopOnCatch=false;sync();resetEvidence();
    text("verdict","Stale");el("verdict").dataset.state="stale";
    text("why",(last?"Previous answer: "+label[last]+". ":"")+"Input changed. Check this fixture before using the result.");
    text("verified","Unknown");text("reader","Awaiting check");text("stop","Fixture edited");
  };
}
button("check").onclick=()=>{runCheck();sync();};
button("copy").onclick=async()=>{
  if(!current||!wire)return;
  const seq=revision,raw=wire;
  try{
    if(!navigator.clipboard)throw Error("Clipboard unavailable");
    await navigator.clipboard.writeText(raw);
    if(seq===revision)text("copyStatus","Copied exactly what the reader checked.");
  }catch{
    if(seq!==revision)return;
    el<HTMLDetailsElement>("wire").open=true;receipt.value=raw;receipt.focus();receipt.select();
    text("copyStatus","Clipboard unavailable. Copy the selected JSON below.");
  }
};
button("transfer").onclick=()=>{if(!current)runCheck();if(current){choose("run",0,true);stopOnCatch=true;}};
button("play").onclick=()=>{if(!playing&&t===length(machine))t=0;playing=!playing;sync();};
button("reset").onclick=()=>{scene?.reset();dirty=true;};
camera.onchange=()=>{
  const c=camera.value as Cut;
  choose(c,c==="toe"?11:c==="plan"?8:c==="press"?2.21:0,!reduced&&c!=="toe"&&c!=="plan");
};
range.oninput=()=>{playing=false;t=range.valueAsNumber;stopOnCatch=false;sync();};
for(const event of ["wheel","pointermove","dblclick"])canvas.addEventListener(event,()=>{dirty=true;});
new ResizeObserver(()=>{dirty=true;}).observe(canvas);
if(clip){
  const fixed=params.has("frame")&&Number.isFinite(Number(params.get("frame")));
  if(params.get("shot")==="catch"){
    // Optional transfer insert. Seek in lift seconds and hold at the reader's
    // example, never claiming a first-impact time. Bare ?clip is unchanged.
    loadPreset("catch");
    const end=(current as Receipt|null)?.answer.contact?.seconds;
    if(end!==undefined){
      const seek=fixed?Math.min(end,Math.max(0,Number(params.get("frame")))):0;
      choose(seek===end?"toe":"run",seek,!fixed);stopOnCatch=true;
    }
  }else choose("press",fixed?Math.max(0,Number(params.get("frame")))%6:0,!fixed);
}else loadPreset("clear");
draw();sync();requestAnimationFrame(animate);
// An explicit ESM entry gives esbuild the same module shape under a CommonJS root and in scratch.
export {};
