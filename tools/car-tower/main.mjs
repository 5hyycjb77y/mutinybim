// SPDX-License-Identifier: Apache-2.0
import { makeStage } from "./stage.mjs";
import { presets, pathPose } from "./model.mjs";
import { prove } from "./proof.mjs";

const el = id => document.getElementById(id);
const say = (id,value) => { el(id).textContent = value; };
const cameras = [...document.querySelectorAll("[data-view]")];
const choices = [...document.querySelectorAll("[data-set]")];
const params = new URLSearchParams(location.search);
const clip = params.has("clip");
const fixed = params.has("frame") ? Math.max(0,Number(params.get("frame")) || 0) : null;
const clamp = (x,a=0,b=1) => Math.min(b,Math.max(a,x));
const ease = x => clamp(x)**2*(3-2*clamp(x));
const percent = t => (Math.round(t*100000000)/1000000)+"%";
const verdicts = {clear:"Clear",blocked:"Blocked",not_proven:"Not proven"};
const answers = {clear:"Met",blocked:"Short",not_proven:"Not proven"};
const fixture = () => ({height:Number(el("height").value),lift:Number(el("lift").value)});
const poses = {
  grid:"03   /   Puzzle grid",pickup:"03   /   C4 under B2",robot:"04   /   Rack shuttle",
  entry:"01   /   Turntable",pit:"02   /   Pit section",valet:"05 + 06   /   Valet",
};
const canvas = el("scene");
if(clip) document.body.classList.add("clip");
let stage;
try { stage=makeStage(canvas); }
catch(e){ console.warn(String(e));el("noGL").hidden=false; }
let t=.5, view="grid", yaw=0, pitch=0, zoom=1, receipt="", evidence=null, revision=0;
let cancelProof=null;
let running=false, origin=0, from=0, raf=0;
const isGrid = () => view==="grid" || view==="pickup";
const lastClear = () => evidence?.grid.verified?.[0]?.[1] ?? 0;
function target() {
  if (!isGrid() || !evidence || evidence.grid.verdict==="clear") return 1;
  if (!evidence.contact) return lastClear();
  const {start,end}=evidence.contact;
  return clamp(.5,start,end);
}
function witnessed() {
  const hit=evidence?.contact;
  return hit && hit.start<=t && t<=hit.end ? hit : null;
}
function labelPose(f,hit) {
  const dz=Math.round(pathPose(f,t).dz*1000);
  const grid=!!evidence && isGrid();
  if (grid && hit) return "B2 / C4 contact · "+dz+" mm rise";
  if (grid && (t===0||t===1) && evidence.rows[t===0?"start":"finish"]==="clear")
    return "Parked · "+(2100-f.height)+" mm below B2";
  if (grid && t>lastClear()) return "Proposed pose · clearance unknown";
  const labels={
    grid:"C3 + C4 · "+dz+" mm rise",
    pickup:"C3 + C4 · "+dz+" mm rise",
    pit:"Upper → lower stop · 3 m travel",
    entry:"Heading "+Math.round(360*t)+"° · Ø 5.5 m",
    robot:"Carriage · "+(6*t).toFixed(2)+" m up",
    valet:"Two-post deck · "+(1.9*t).toFixed(2)+" m",
  };
  return labels[view]+(!evidence?" · preview":"");
}
function render() {
  const f=fixture(), hit=witnessed();
  const xy=stage?.draw(f,t,{view,yaw,pitch,zoom,envelope:isGrid() && el("box").checked,hit:isGrid() && hit});
  // Requested geometry only: the drawing is never an input to the verdict.
  const scale=Math.min(.080,40/(2100-f.height)), base=29+(2100-f.height)*scale;
  el("line").setAttribute("d","M10 "+base+" Q132.5 "+(base-2*scale*f.lift)+" 255 "+base);
  el("dot").setAttribute("cx",String(10+245*t));
  el("dot").setAttribute("cy",String(base-4*scale*f.lift*t*(1-t)));
  say("cameraTag",poses[view]);
  say("pose",labelPose(f,hit));
  say("time",(100*t).toFixed(1)+"%");
  say("play",running?"Ⅱ  Pause":isGrid()?"▶  Run C4":"▶  Run");
  el("scrub").value=String(Math.round(10000*t));
  el("scrub").setAttribute("aria-valuetext",percent(t));
  const tag=el("pointTag");
  tag.hidden=!(isGrid() && hit && xy && xy.beam.x>6 && xy.beam.x<94 && xy.beam.y>15 && xy.beam.y<96);
  if(!tag.hidden){tag.style.left=xy.beam.x+"%";tag.style.top=xy.beam.y+"%";}
}
function tick() {
  raf=0;
  if(running) {
    const end=target();
    t=clamp(from+(performance.now()-origin)/7000,0,end);
    if(t>=end) running=false;
  }
  render();
  if(running) dirty();
}
function dirty(){ if(!raf) raf=requestAnimationFrame(tick); }
function setT(pos){ running=false; t=clamp(pos); dirty(); }
function reset(){ yaw=pitch=0;zoom=1;dirty(); }
function choose(next) {
  view=next;el("box").disabled=!isGrid();
  for(const btn of cameras) btn.setAttribute("aria-pressed",String(view===btn.dataset.view));
  running=false; reset();
}
function adjust() {
  const f=fixture();
  say("heightValue",f.height+" mm");say("liftValue",f.lift+" mm");
  for(const btn of choices) {
    const preset=presets[btn.dataset.set];
    btn.setAttribute("aria-pressed",String(preset.height===f.height && preset.lift===f.lift));
  }
}
function table(r,f) {
  const rows=el("rows");rows.replaceChildren();
  const add=(id,title,value,detail)=>{
    const tr=document.createElement("tr");
    for(const [i,text] of [id,title,answers[value]||"Unknown",value && value!=="not_proven"?detail:"Unknown"].entries()) {
      const td=document.createElement(i?"td":"th");
      td.textContent=text;if(i===2 && value)td.dataset.v=value;
      tr.append(td);
    }
    rows.append(tr);
  };
  const diff=2100-f.height-f.lift;
  const g=r?.rows || {};
  add("M130","Turntable · wall gap > 0",g.M130,"All 360°; 7 m square. Half-diagonal "+Math.hypot(2400,950).toFixed(1)+" mm.");
  add("M129","Pit · |stop offset| ≤ 0.5 mm",g.M129,"Two stages. Flush 0 m and 3 m. Ram travel checked.");
  add("M127","Shuffle · pair gap > 0",g.M127,g.M127==="blocked"?
    "B2 / C4. Contact cell "+percent(r.contact.start)+"–"+percent(r.contact.end)+". Not first impact.":
    "B2 to C4 top at peak: "+diff+" mm. All changing pairs clear.");
  add("M128","Tower · beam and rack gap > 0",g.M128,"4D check. Aisle 0–4 m, lift 0–6 m, yaw ±20°, shuttle 0–1.5 m.");
  add("M125","Two posts · deck ≥ 0 and ≤ 1,900 mm",g.M125,"Full declared vertical stroke.");
  add("M126","Four posts · |corner difference| ≤ 4 mm",g.M126,"All six cable pairs; maximum 3 mm under declared take-up.");
}
function clearEvidence(state) {
  cancelProof?.();cancelProof=null;revision++;
  evidence=null;receipt="";running=false;
  el("receipt").hidden=true;el("receipt").value="";
  document.body.dataset.state=state;
  const stale=state==="stale";
  el("play").disabled=el("copy").disabled=true;el("check").disabled=!stale;
  el("accept").style.width="0%";el("strike").style.width="0%";
  say("copyState","");say("seal","No receipt");
  say("verdict",stale?"Stale":"Checking…");
  say("explain",stale?"Fixture changed. Check this travel before trusting the old answer.":"Checking the sweep and replaying all six stations.");
  say("reader",stale?"Stale · recheck required":"Pending");
  say("stop",stale?"Not checked":"Pending");say("verified","Unknown");
  table(null,fixture());adjust();dirty();
}
function publish({result,digest,bytes}) {
  if(!result.ok) throw Error(result.error);
  evidence=result;receipt=bytes;
  const {grid:g,contact:hit,rows}=result;
  const f=fixture(), v=g.verdict;
  const parked=rows.start==="clear" && rows.finish==="clear";
  const diff=2100-f.height-f.lift;
  const a=parked?"Both ends clear. ":"";
  if(running) running=false;
  document.body.dataset.state=v;
  say("verdict",verdicts[v]);
  say("explain",v==="blocked" ? a+"C4 rises "+(-diff)+" mm past the underside of B2 at peak pickup."
    : v==="clear" ? a+"The top of C4 clears B2 by "+diff+" mm at peak pickup."
    : a+"Grazing boundary. Clearance past the verified prefix is unknown.");
  say("verified",g.verified?"0–"+percent(lastClear()):"EMPTY");
  say("stop",g.stop==="contact"?"Contact · "+g.failure:(g.stop || "None · complete"));
  say("reader", !g.verified?"Accepted an EMPTY clear prefix.":
    v==="clear"?"Accepted the full shuffle.":v==="blocked"?"Accepted only a clear prefix, plus a separate contact witness.":"Accepted only a clear prefix.");
  say("seal","SHA256 / "+digest.split(":")[1].slice(0,9));
  el("accept").style.width=percent(lastClear());
  if(hit){el("strike").style.left=percent(hit.start);el("strike").style.width=percent(hit.end-hit.start);}
  el("play").disabled=el("copy").disabled=false;
  el("receipt").value=bytes;
  table(result,f);dirty();
}
function check() {
  clearEvidence("checking");
  const at=revision, f=fixture();
  function receive(message) {
    if(revision!==at) return;
    if(message.error) {
      clearEvidence("error");
      say("verdict","Not proven");say("reader","Rejected · no usable receipt");
      say("stop","Reader or solver error");say("explain",message.error);
    } else publish(message);
    el("check").disabled=false;
  }
  // Keep orbit and sliders responsive on a heavy interval solve. A revised
  // question cancels its predecessor, even if the old reply was in transit.
  const local=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(revision===at) receive(prove(f));
  }));
  let worker,url;
  const release=()=>{
    worker?.terminate();
    if(url) URL.revokeObjectURL(url);
    if(cancelProof===release) cancelProof=null;
  };
  try {
    url=URL.createObjectURL(new Blob([CAR_TOWER_WORKER],{type:"text/javascript"}));
    worker=new Worker(url);
    cancelProof=release;
    worker.onmessage=({data})=>{ release();receive(data); };
    worker.onerror=e=>{ e.preventDefault();release();local(); };
    worker.postMessage(f);
  } catch {
    // Some file viewers allow a local script but not a blob worker.
    release();local();
  }
}
async function copy() {
  if(!evidence || !receipt) return;
  const at=revision;
  try {
    await navigator.clipboard.writeText(receipt);
    if(revision===at) {say("copyState","Checked JSON copied.");el("receipt").hidden=true;}
  } catch {
    if(revision!==at) return;
    const out=el("receipt");
    out.hidden=false;out.focus();out.select();out.setSelectionRange(0,out.value.length);
    say("copyState","Clipboard unavailable. Copy the selected JSON.");
  }
}
function desk() {
  for(const b of choices) b.onclick=()=>{
    const f=presets[b.dataset.set];
    el("height").value=String(f.height);
    el("lift").value=String(f.lift);
    setT(.5);check();
  };
  for(const id of ["height","lift"]) el(id).oninput=()=>clearEvidence("stale");
  for(const b of cameras) b.onclick=()=>choose(b.dataset.view);
  el("reset").onclick=reset;
  el("play").onclick=()=>{
    if(running){running=false;dirty();return;}
    const end=target();
    if(t>=end || t===.5) t=0;
    from=t; origin=performance.now();running=true;dirty();
  };
  el("scrub").oninput=e=>setT(Number(e.target.value)/10000);
  el("mid").onclick=()=>setT(.5);
  el("check").onclick=check;el("copy").onclick=copy;
  el("box").onchange=dirty;
  let drag=null;
  canvas.onpointerdown=e=>{
    if(!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,yaw,pitch};
  };
  canvas.onpointermove=e=>{
    if(!drag || !e.isPrimary) return;
    yaw=drag.yaw-(e.clientX-drag.x)*.005;
    pitch=clamp(drag.pitch+(e.clientY-drag.y)*.004,-.91,.91);
    dirty();
  };
  canvas.onlostpointercapture=canvas.onpointercancel=()=>{drag=null;};
  canvas.onwheel=e=>{
    e.preventDefault();
    zoom=clamp(zoom*Math.exp(-e.deltaY*.0014),.68,2.4);dirty();
  };
  canvas.onkeydown=e=>{
    if(e.key==="ArrowRight") yaw+=.09;
    else if(e.key==="ArrowLeft") yaw-=.09;
    else if(e.key==="ArrowUp") pitch-=.08;
    else if(e.key==="ArrowDown") pitch+=.08;
    else if(e.key==="+" || e.key==="=") zoom=clamp(zoom+.1,.68,2.4);
    else if(e.key==="-") zoom=clamp(zoom-.1,.68,2.4);
    else if(e.key==="Home") reset();
    else return;
    e.preventDefault();dirty();
  };
  window.addEventListener("resize",dirty);
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();running=false;el("noGL").hidden=false;});
  canvas.addEventListener("webglcontextrestored",()=>{el("noGL").hidden=true;dirty();});
  check();
}
// A nine-second, closed camera move. One clock samples all six independent
// programs. Reverse cuts back from peak to avoid passing off a collision as
// completed travel. ?clip&frame=4300 freezes a deterministic millisecond.
function reel(){
  const f=presets.rack;
  const check=prove(f).result;
  if(!check?.ok || !check.contact) throw Error("No witnessed contact");
  const hit=check.contact;
  let start=null;
  if(fixed===null) stage?.draw(f,0,{view:"grid",envelope:false,hit:null}); // Warm the shader cache.
  function frame() {
    const now=performance.now();
    if(start===null) start=now;
    const u=((fixed??(now-start))%9000)/9000;
    const advance=ease(u/.49)*(1-ease((u-.68)/.32));
    const pos=.5*advance;
    const push=ease((u-.395)/.175)*(1-ease((u-.68)/.24));
    const angle=.105*Math.sin((u-.06)*Math.PI*2)*(1-.5*push);
    stage?.draw(f,pos,{view:"grid",push,towerT:advance,zoom:1+.064*advance,yaw:angle,
      pitch:-.055*advance,hit:hit.start<=pos && pos<=hit.end ? hit : null,envelope:false});
    canvas.dataset.phase=pos.toFixed(6);
    if(fixed===null)requestAnimationFrame(frame);
  }
  window.addEventListener("keydown",e=>{if(e.key==="Escape")location.href=location.href.split("?")[0];});
  if(fixed!==null)window.addEventListener("resize",()=>requestAnimationFrame(frame));
  requestAnimationFrame(frame);
}
if(clip) reel();else desk();
