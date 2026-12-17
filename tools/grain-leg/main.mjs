// SPDX-License-Identifier: Apache-2.0
import {PRESETS,SETUP} from "./questions.mjs";
import {readRun,solveRun,receipts} from "./model.mjs";
import {makeYard} from "./yard.mjs";
const $ = sel => document.querySelector(sel), all = sel => [...document.querySelectorAll(sel)];
const params=new URLSearchParams(location.search), clip=params.has("clip");
if(clip) document.body.classList.add("clip");
const state={
  fixture:{...PRESETS.design},station:"head",clip,time:0,progress:null,yaw:0,pitch:0,zoom:1,
};
let packet, wire, stale, checked;
let paused=!clip && matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmt=(x,n=2)=>Number(x.toFixed(n)).toString();
const speed=()=>state.fixture.speed.toFixed(3)+" m/s";
function controls(){
  for(const name of Object.keys(state.fixture)){
    const val=state.fixture[name];
    $("#"+name).value=val;
    $('output[for="'+name+'"]').textContent=name==="speed"?speed():name==="slew"?"±"+val+"°":val+" mm";
  }
  const s=state.fixture.speed;
  $("#requested").textContent="u 0–1 · "+fmt(Math.min(s,1.75),3)+"–"+fmt(Math.max(s,1.75),3)+" m/s";
}
function cls(status){return status==="met"?"ok":status==="short"?"bad":"unk";}
function showRows(){
  const f=state.fixture,a=packet.answer,R=receipts(packet);
  function add(name,s,detail){
    const div=document.createElement("div");div.className="check";
    const head=document.createElement("div");head.className="h";
    const title=document.createElement("b");title.textContent=name;head.appendChild(title);
    const status=document.createElement("span");status.textContent=s;status.className=cls(s);head.appendChild(status);
    const note=document.createElement("small");note.textContent=detail;
    div.append(head,note);$("#checks").appendChild(div);
  }
  function val(key,i,factor=1,n=1){return fmt(R[key][i][0]*factor,n);}
  const s=a.statuses;
  add("M245 · Throw",s.sweep, f.lip+" < x < "+f.hood+" mm. "+(R.sweep?
    "Full sweep: "+fmt(R.sweep[0][0])+"–"+fmt(R.sweep[0][1])+" mm.":
    "Full clear range unknown. "+(R.middle?"Midpoint x ≈ "+val("middle",0)+" mm.":"Midpoint unknown.")));
  add("M245 · Casing",s.M245,R.M245?
    "Head / boot / cheek: "+[0,1,2].map(i=>val("M245",i,1000)).join(" / ")+" mm > 0.":"Outside proof: unknown.");
  add("M243 · Auger",s.M243,R.M243?val("M243",0)+" mm ≥ 12 mm · one full turn.":s.M243==="short"?
    "Declared "+f.radial+" mm < 12 mm. Empty clear prefix.":"Gap ≥ 12 mm unresolved. Verified value unknown.");
  add("M242 · Apron",s.M242,R.M242?"Wrap chord "+val("M242",1,1000)+" mm > 230 mm slat.":"Unknown.");
  add("M237 · Gallery",s.M237,R.M237?
    "35° trough rise "+val("M237",1,1000)+" mm > 100 mm load. Belt "+val("M237",0,1,3)+" m ≤ 81.8 m.":"Unknown.");
  add("M276 · Two belt routes",[s.stage1,s.stage2].every(v=>v==="met")?"met":"not proven",
    R.stock.every(Boolean)?"Both stages 0–3 m ≤ 3 m. Each route "+fmt(R.stock[0][0],4)+" m throughout.":"Route length unknown.");
  add("M276 · Hatch",s.hatch,R.hatch?
    "8–14 m × ±"+f.slew+"°. All four plan gaps > 0; lower bound "+(Math.floor(Math.min(...R.hatch.map(r=>r[0]))*1000)/1000).toFixed(3)+" m.":
    ((s.hatch==="short"?"Witnessed "+a.reasons.hatch:"Gap > 0 unresolved")+". All-reach clearance unknown; inspect cells in JSON."));
}
function invalidate(){
  stale=true;checked=false;state.midpoint=null;
  $("#verdict").textContent="Stale";$("#verdict").className="unk";$("#reader").textContent="Stale · run again";
  $("#reason").textContent="Inputs changed. The previous answer no longer applies.";
  $("#verified").textContent="Unknown";$("#stop").textContent="Not checked";$("#meter i").style.width="0";
  $("#checks").textContent="Run checks on this fixture.";$("#copy").disabled=true;
  $("#json").value="";$("#seal").textContent="Stale receipt hidden.";$("#copyMsg").textContent="";
  all("[data-preset]").forEach(b=>b.classList.remove("active"));
}
function run(){
  controls();invalidate();
  const f=state.fixture;wire=JSON.stringify(solveRun(f));packet=JSON.parse(wire);
  const r=readRun(packet,f);
  $("#checks").replaceChildren();
  if(!r.accepted){$("#reader").textContent="Rejected";$("#reason").textContent=r.reason;return;}
  state.midpoint=packet.answer.midpoint;
  checked=true;stale=false;$("#copy").disabled=false;
  const a=packet.answer,p=packet.graphs.sweep.summary,mid=packet.graphs.middle.summary;
  const status=a.verdict==="Clear"?"ok":a.verdict==="Blocked"?"bad":"unk";
  $("#verdict").textContent=a.verdict;$("#verdict").className=status;
  const reasons=Object.keys(a.reasons).filter(k=>a.reasons[k]&&k!=="middle");
  const reason=reasons.map(k=>({sweep:"Throw",hatch:"Hatch",M243:"Auger"}[k]??k)+": "+a.reasons[k]).join(" / ");
  $("#stop").textContent=reason||"None";
  const accepted=p.verified?.[0][1];
  $("#verified").textContent=accepted==null?"EMPTY prefix":accepted<1?"u 0–"+accepted+" only":"u 0–1 · full";
  const extra=["hatch","M243"].filter(id=>a.statuses[id]!=="met").map(id=>
    (id==="M243"?"auger":"hatch")+(a.ranges[id]===null?" EMPTY prefix":" prefix only"));
  const limit=[accepted!==1?"throw prefix only":"",mid.verified===null?"midpoint EMPTY prefix":"",...extra].filter(Boolean);
  $("#reader").textContent="Accepted"+(limit.length?" · "+limit.join(" / "):"");
  $("#reader").className=limit.length?"unk":"ok";
  $("#meter i").style.width=((accepted??0)*100)+"%";
  const R=receipts(packet);
  const positions=[R.start,R.middle,R.end].map(m=>m?fmt(m[0][0],2):"unknown");
  let result="Start / middle / end: "+positions.join(" → ")+" mm. ";
  if(p.verdict==="clear")result+="All throws inside.";
  else if(p.verdict==="not_proven")result+="At the boundary. Only the stated prefix clears.";
  else if(!R.middle)result+="Midpoint unknown. See stop reason.";
  else result+=p.failure.startsWith("past")?"Falls back at the lip.":"Crosses the hood "+fmt(-R.middle[2][0],2)+" mm high.";
  $("#reason").textContent=result;
  $("#json").value=wire;$("#seal").textContent=packet.digest.slice(0,25)+"…";
  showRows();
}
function preset(key){
  state.fixture={...PRESETS[key]};run();
  all("[data-preset]").forEach(b=>b.classList.toggle("active",key===b.dataset.preset));
}
function camera(name){
  state.station=name;state.yaw=0;state.pitch=0;state.zoom=1;
  all("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
  const [title,note]={
    pit:["Receiving pit","Truck to slat chain, then a 6 m screw to the boot. The front casing is open for inspection."],
    head:["Head pulley","Midpoint throw · single point, no drag. Gold ribbon illustrates the path. Red marks a miss, not impact."],
    quay:["From pit to ship","A 30 m leg hoists the grain. A 40 m gallery carries it across the quay to two telescoping stages."],
    hatch:["Loading hatch","Two synchronised 3 m strokes over a 10 m hatch. The check covers every reach and slew combination."],
  }[name];
  $("#cameraName").textContent=title;$("#explain").textContent=note;
}
all("[data-preset]").forEach(b=>b.onclick=()=>{preset(b.dataset.preset);camera("head");});
all("[data-view]").forEach(b=>b.onclick=()=>camera(b.dataset.view));
all("input").forEach(el=>el.oninput=()=>{state.fixture[el.id]=Number(el.value);controls();invalidate()});
$("#go").onclick=run;
$("#copy").onclick=async()=>{
  if(stale||!checked||!readRun(JSON.parse(wire),state.fixture).accepted)return;
  try{await navigator.clipboard.writeText(wire);$("#copyMsg").textContent="Checked JSON copied.";}
  catch{
    $("#serial").open=true;$("#json").value=wire;$("#json").focus();$("#json").select();
    $("#copyMsg").textContent="JSON selected below. Copy it manually.";
  }
};
function pause(on){
  paused=on;$("#pause").textContent=on?"Play":"Pause";$("#pause").classList.toggle("play",on);
}
$("#pause").onclick=()=>pause(!paused);
preset(Object.hasOwn(PRESETS,params.get("preset"))?params.get("preset"):"design");
camera("head");pause(paused);
const canvas=$("#scene");
let yard;
try{yard=makeYard(canvas);}
catch(err){
  console.warn("No WebGL2",err);$("#noGL").hidden=false;
  const fallback=document.createElement("canvas");canvas.replaceWith(fallback);const g=fallback.getContext("2d");
  all("[data-view]").forEach(b=>b.disabled=b.dataset.view!=="head");
  yard={draw({fixture:f,time}) {
    fallback.width=fallback.clientWidth;fallback.height=fallback.clientHeight;
    const k=Math.min(fallback.width/1.85,fallback.height/1.88);
    g.translate((fallback.width-1.38*k)/2,.30*fallback.height);g.scale(k,k);
    g.lineWidth=.016;g.strokeStyle="#527c92";g.beginPath();g.arc(0,.715,.5,0,Math.PI*2);g.stroke();
    g.fillStyle="#f4ad44";g.fillRect(f.lip/1000-.036,.7848,.036,.182);g.fillRect(f.hood/1000,.7848,.036,.182);
    for(let i=0;i<50;i++){const u=((i+time*8)%50)/125;g.fillRect(.175+u*f.speed,u*u*SETUP.g/2,.01,.01);}
    return {station:"head"};
  }};
}
let drag;
canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY,state.yaw,state.pitch];canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(!drag)return;state.yaw=drag[2]-(e.clientX-drag[0])*.006;
  state.pitch=Math.max(-.7,Math.min(.75,drag[3]+(e.clientY-drag[1])*.005));};
canvas.onlostpointercapture=()=>{drag=null};
canvas.onwheel=e=>{if(clip)return;e.preventDefault();state.zoom=Math.max(.65,Math.min(2.3,state.zoom*Math.exp(e.deltaY*.001)));};
let last=performance.now(),shot,lastPose;
function draw(){
  const key=paused?JSON.stringify([state,innerWidth,innerHeight,devicePixelRatio]):null;
  if(key && key===lastPose)return;
  lastPose=key;
  shot=yard.draw(state);
  $("#live").textContent=({pit:"Ø400 · P400 mm",head:speed(),quay:"40 m gallery",hatch:
    fmt(shot.reach??8,2)+" m  /  "+fmt(shot.angle??0,1)+"°"})[shot.station];
}
if(params.has("at")&&Number.isFinite(Number(params.get("at")))){
  state.time=Number(params.get("at"));pause(true);
}
function frame(now) {
  if(!paused)state.time+=Math.max(0,now-last)/1000;
  last=now;draw();requestAnimationFrame(frame);
}
draw();requestAnimationFrame(frame);
// Reel harness. Time is absolute; no hidden timers or frame-count state.
window.grainLeg={
  seek(t){if(!Number.isFinite(t))throw Error("time in seconds required");pause(true);state.time=t;draw();return shot;},
  inspect(){return {time:state.time,shot,stale,checked,webgl:$("#noGL").hidden};},
  verify(json){return readRun(JSON.parse(json),state.fixture);},
};
