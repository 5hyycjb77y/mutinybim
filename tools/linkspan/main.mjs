// SPDX-License-Identifier: Apache-2.0
import {check,locate,read} from "./engine.mjs";
import {bays,PRESETS} from "./linkspan-witness.mjs";
import {createBerth} from "./berth.mjs";

const $=id=>document.getElementById(id),text=(id,s)=>$(id).textContent=s;
const params=new URLSearchParams(location.search),movie=params.has("clip"),clean=movie&&params.has("clean");
const fixed=movie&&params.has("frame")&&Number.isFinite(+params.get("frame"))?+params.get("frame"):null;
if(movie){document.body.classList.add("reel");$("reelHud").hidden=clean}
const tabs=Array.from(document.querySelectorAll("[data-shot]")),modes=Array.from(document.querySelectorAll("[data-mode]"));
const dec=(n,p=2)=>n.toFixed(p).replace("-","−"),signed=(n,p=2)=>(n>0?"+":"")+dec(n,p);
const pretty={blocked:"Blocked",clear:"Clear",not_proven:"Not proven"};
const lower=(x,p=3)=>dec(Math.floor(x*10**p)/10**p,p),upper=(x,p=3)=>dec(Math.ceil(x*10**p)/10**p,p);
const summary=s=>'<span class="'+s.verdict+'">'+pretty[s.verdict]+'</span>';
const vColor=(v="")=>document.documentElement.style.setProperty("--v",v==="clear"?"var(--cool)":v==="blocked"?"var(--hot)":"var(--gold)");
const ease=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t)),lerp=(a,b,t)=>a+t*(b-a);
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
const keys=["tideMm","knuckleMm","bedMm"];
let f={...PRESETS.catch},receipt=null,shot="berth",orbit=0,tilt=0,zoom=1,drag=null,started=null,world,version=0;
let dirty=true,epoch=performance.now();
const canvas=$("harbour");
try{world=createBerth(canvas)}
catch{canvas.hidden=true;$("alt").hidden=false;text("hint","WebGL unavailable · section only");tabs.forEach(b=>b.disabled=true)}
const dockViews=[...document.querySelectorAll("[data-close]")];
const freight=()=>dockViews.some(b=>b.dataset.close===shot);
function labels(){
  text("tideLabel",signed(f.tideMm/1e3)+" m");text("bedLabel",dec(f.bedMm/1e3)+" m");text("knuckleLabel",f.knuckleMm+" mm");
  keys.forEach(k=>$(k).value=f[k]);
  for(const b of modes)b.setAttribute("aria-pressed",keys.every(k=>f[k]===PRESETS[b.dataset.mode][k]));
  for(const b of tabs)b.setAttribute("aria-pressed",b.dataset.shot===(freight()?"freight":shot));
  for(const b of dockViews)b.setAttribute("aria-pressed",b.dataset.close===shot);
  $("bays").hidden=!freight();
  $("hint").hidden=freight();
  text("cam",world?"0"+(tabs.findIndex(b=>b.dataset.shot===(freight()?"freight":shot))+1)+" / "+shot.toUpperCase():"SECTION A / M136");
  text("replay",freight()?"↻ Deploy":"↻ Replay drop");
  dirty=true;
}
function changeCam(s){shot=s;orbit=tilt=0;zoom=1;labels()}
function invalidate(note="Fixture changed. Run the check again.",heading="Stale result"){
  version++;if(window.linkspan)window.linkspan.ready=false;receipt=null;started=null;
  vColor();text("verdict",heading);text("message",note);
  $("copy").disabled=$("replay").disabled=true;$("raw").hidden=$("copyMsg").hidden=true;$("record").value="";
  text("requestVal","0° → 72°");text("verifiedVal","Unknown");text("solverVal",heading);
  text("stopVal","Not checked");text("readerVal","Not checked");
  $("readerVal").style.color="var(--gold)";
  for(const k of ["prefix","tides","range","pose","beds","reach","digest","laws","control"])text(k,"");
  text("pose","Unverified geometry. Check again before using this position.");
  text("prefix","The previous receipt no longer applies. No current verdict.");
  labels();
}
function verified(s){
  if(!s.verified)return "EMPTY prefix";
  const [x,y]=s.verified[0];return x+"° → "+y+"°";
}
function finishAngle(r){
  return r.contact?72-r.contact.fall:r.selected.summary.verdict==="clear"?0:72-(r.selected.summary.verified?.[0]?.[1]??0);
}
function unit(r,transform=x=>dec(x,2)){
  return r?.achieved&&r.status!=="unknown"?transform((r.achieved[0]+r.achieved[1])/2):"Unknown";
}
const bearing=r=>unit(r,x=>dec(x*1000,1)+" mm"),grade=(r,slope)=>unit(r,x=>dec(100*Math.sqrt(Math.max(0,x))/slope)+"%");
function limits(r){
  if(!r?.achieved||r.status==="unknown")return "Unknown";
  const [a,b]=r.achieved;
  return a===b?String(a):lower(a,5)+" to "+upper(b,5);
}
const badge=r=>'<span class="'+({met:"clear",unknown:"not_proven",short:"blocked"}[r.status]??"not_proven")+'">'+
  (r.status==="unknown"?"not proven":r.status)+'</span>';
function pinRow(k,mm,cells){
  return '<tr data-mm="'+mm+'" class="'+(mm===f[k]?"selected":"")+'"><td><button type="button">'+
    (k==="bedMm"?dec(mm/1000):signed(mm/1000))+' m</button></td>'+cells.map(c=>"<td>"+c+"</td>").join("")+"</tr>";
}
const table=(head,lines)=>"<table><thead><tr>"+head.map(h=>"<th>"+h+"</th>").join("")+"</tr></thead><tbody>"+lines.join("")+"</tbody></table>";
const rel={">=":"≥","<=":"≤",">":"&gt;","<":"&lt;"};
function ledger(r){
  const S=r.result.answer.summary,keysOf=k=>Object.keys(S).filter(s=>s.startsWith(k+":")).map(s=>+s.split(":")[1]).sort((a,b)=>a-b);
  const ts=keysOf("tide"),bs=keysOf("bed");
  const whole=S.wholeSwing,g=r.rows("allTides"),d=r.rows("allBeds"),m=r.rows("deployment");
  const allMet=rows=>rows.every(item=>item.status==="met");
  text("stations",ts.length===7?"Seven tide stations":"Seven stations + selected tide");
  $("tides").innerHTML=table(["Tide","Lip sweep","If seated","Reached","Grade","Floor"],ts.map(mm=>{
    const q=r.rows("tide:"+mm),w=S["swing:"+mm];
    return pinRow("tideMm",mm,[summary(w),bearing(q[0]),w.verdict==="clear"?badge(q[0]):"Unknown",grade(q[1],12),unit(q[2])+" m"]);
  }));
  const fullRange=whole.verified?verified(whole)+" across "+whole.verified[1][0]+" to "+whole.verified[1][1]+" m":"EMPTY prefix";
  $("range").innerHTML="<b>Full swing · all tides −2 to +3 m:</b> "+summary(whole)+
    ". Clear range: "+fullRange+". Stop: "+(whole.stop??"none")+".<br>"+
    (allMet(g)&&S.allTides.verdict==="clear"?"Bearing if seated ≥ "+lower(g[0].achieved[0]*1000,1)+" mm. Gangway met: grade ≤ "+upper(Math.sqrt(g[1].achieved[1])*100/12,2)+
    "%, chord "+lower(g[2].achieved[0])+"–"+upper(g[2].achieved[1])+" m.":"Full-band geometry not proven. See limits.");
  $("beds").innerHTML=table(["Bed","01 · M132<br>≤ 1:5 · ≥ 180 mm","02 · M134<br>≤ 1:8 · ≥ 150 mm","03 · M135<br>≤ 1:8 · ≥ 180 mm","Hook · M137<br>20–520 mm","Wheel · M138<br>80–380 mm"],bs.map(mm=>{
    const q=r.rows("bed:"+mm);
    return pinRow("bedMm",mm,[...bays.map((b,i)=>grade(q[i*2],b.grade)+" · "+bearing(q[i*2+1])),bearing(q[6]),bearing(q[8])]);
  }));
  text("reach",allMet(d)&&allMet(m)&&S.allBeds.verdict==="clear"&&S.deployment.verdict==="clear"?"All bed heights 1.00–1.40 m: deck, bearing, stroke and alignment limits met. Deployment covers 0–100%.":"One or more full-height limits are not established. See the individual rows.");
  const b=r.result.answer;
  text("control","Separate reference controls: M132 torsion / walk-down, "+b.walkDown+"; M134 air bag, "+b.bellows+". These fixed controls do not prove actuation at every bed height. Evidence below is bounded outward, not sampled. Grades use squared utilization; 1.0 is the limit.");
  $("laws").innerHTML=table(["Continuous envelope","Bounds","Test","Result"],
    [["Tide −2…+3 m",g],["Bed 1…1.4 m",d],["Deploy 0…100% × all beds",m]].flatMap(([title,rows])=>[
      '<tr><td colspan="4" class="eyebrow">'+title+'</td></tr>',
      ...rows.map(a=>'<tr><td>'+a.id+'</td><td>'+limits(a)+'</td><td>'+rel[a.relation]+" "+a.limit+'</td><td>'+badge(a)+'</td></tr>')]));
}
function present(r){
  const a=r.result.answer.summary,s=r.selected.summary,v=s.verdict,h=signed(f.tideMm/1000)+" m";
  vColor(v);text("verdict",pretty[v]);text("solverVal",pretty[v]);text("readerVal","Accepted");
  $("readerVal").style.color="var(--cool)";
  text("requestVal","0° → 72°");text("verifiedVal",verified(s));text("stopVal",s.stop??"None");
  const b=bearing(r.rows("tide:"+f.tideMm)[0]);
  text("message",v==="clear"?"The lip seats at "+h+" with "+b+" of bearing.":
    v==="blocked"?"At "+h+", the lip hits the knuckle "+dec(72-r.contact.fall,2)+"° above level.":"Clearance unresolved. Bearing after the stop is unknown.");
  const park="Parked poses at "+h+": raised "+pretty[a.raised.verdict]+", seated "+pretty[a.seated.verdict]+". ";
  text("prefix",park+(s.verified===null?"The reader accepts an EMPTY clear prefix. ":v==="clear"?"The reader accepts the full drop. ":"The reader accepts a clear prefix only. ")+
    (v==="blocked"?"Contact is witnessed, not a first-touch estimate.":v==="not_proven"?"The rest of the sweep is unknown.":""));
  text("pose",r.contact?"Contact witness: ["+r.contact.point.map(x=>dec(x,3)).join(", ")+"] m in the ferry frame. Actual seated bearing unknown.":
    v==="clear"?"Seat reached. The red knuckle lies outside the swept plate.":"Shown at the last verified angle. The reader cannot prove separation beyond it.");
  text("digest","Receipt · "+r.packet.declaredDigest.slice(0,22)+"…");
  $("copy").disabled=$("replay").disabled=false;
  ledger(r);
}
function run(){
  invalidate("Reading the full sweep and both terminal decks.","Checking…");
  const expected={...f},tag=version;
  requestAnimationFrame(()=>{
    if(tag!==version)return;
    try{
      const r=check(expected);
      if(tag!==version)return;
      receipt=r;present(r);
      started=movie||reduce?null:performance.now();epoch=performance.now();dirty=true;
      window.linkspan.ready=true;
    }catch(e){
      invalidate("Cannot verify this fixture. "+e.message,"Not proven");
      text("readerVal","Rejected");console.error(e);
    }
  });
}
for(const k of keys)$(k).addEventListener("input",()=>{
  f[k]=+$(k).value;
  if(world&&k==="bedMm"&&!freight())changeCam("freight");
  if(world&&k==="knuckleMm")changeCam("hinge");
  if(world&&k==="tideMm"&&freight())changeCam("berth");
  invalidate();
});
for(const b of dockViews)b.onclick=()=>{changeCam(b.dataset.close);started=receipt&&!reduce?performance.now():null};
for(const b of tabs)b.onclick=()=>{changeCam(b.dataset.shot);started=receipt&&!reduce?performance.now():null};
for(const b of modes)b.onclick=()=>{f={...PRESETS[b.dataset.mode]};if(world)changeCam("hinge");run()};
for(const [list,k] of [["beds","bedMm"],["tides","tideMm"]])$(list).onclick=e=>{
  const row=e.target.closest("[data-mm]");if(!row)return;
  f[k]=+row.dataset.mm;if(world)changeCam(list==="beds"?"freight":"hinge");run();
};
$("solve").onclick=run;
$("replay").onclick=()=>{if(receipt)started=performance.now()};
$("copy").onclick=async()=>{
  if(!receipt)return;
  const r=receipt;
  $("raw").hidden=false;$("record").value=r.json;
  let copied=false;
  try{await navigator.clipboard.writeText(r.json);copied=true}catch{}
  if(r!==receipt)return;
  $("copyMsg").hidden=false;text("copyMsg",copied?"Copied the checked receipt.":"Select and copy the receipt below.");
  if(!copied){$("record").focus();$("record").select()}
};
canvas.onpointerdown=e=>{if(!movie){drag={x:e.clientX,y:e.clientY,orbit,tilt};canvas.setPointerCapture(e.pointerId)}};
canvas.onpointermove=e=>{
  if(!drag||movie)return;
  orbit=drag.orbit+.008*(e.clientX-drag.x);tilt=drag.tilt+.006*(e.clientY-drag.y);dirty=true;
};
canvas.onpointercancel=canvas.onpointerup=()=>{drag=null};
canvas.ondblclick=()=>changeCam(shot);
window.addEventListener("resize",()=>dirty=true);
new ResizeObserver(()=>dirty=true).observe(canvas);

function section({h,angle,offset,contact}){
  const x=Math.sqrt(400-(h-.6)**2),y=170,k=97,p=z=>63+(z-x)*k;
  const boss=p(21+offset),deck=p(21);
  const line="#395160",cyan="#68d9ad",gold="#e8b970",muted="#b8d0d7",red="#ff655f";
  return '<g fill="none" stroke="'+line+'" stroke-width=".6">'+Array.from({length:13},(_,i)=>
    '<path d="M0 '+(y-i*24.25)+'h350 M'+(63+i*24.25)+' 0v198"/>').join("")+'</g>'+
    '<path d="M0 '+(y+Math.tan(Math.asin((h-.6)/20))*63)+' L63 170" stroke="#7097a8" stroke-width="9"/>'+
    '<path d="M'+deck+' 174H350" stroke="#7597a6" stroke-width="8"/>'+
    '<path d="M108 31 A145.5 145.5 0 0 1 208.5 170" stroke="'+muted+'" fill="none" stroke-dasharray="3 4"/>'+
    '<g transform="translate(63 170) rotate('+(-angle)+')"><rect width="145.5" height="11.64" y="-11.64" fill="'+gold+'" stroke="#ffd99b"/><path d="M0 -6h145" stroke="#73593d" stroke-dasharray="2 5"/></g>'+
    '<circle cx="63" cy="170" r="7" fill="#18323f" stroke="'+gold+'" stroke-width="2"/>'+
    '<rect x="'+(boss-3.88)+'" y="'+(y-.68*k)+'" width="7.76" height="7.76" fill="'+red+'" stroke="#ffcbb8"/>'+
    '<path d="M'+boss+' 101l16 -26h70" stroke="'+red+'" stroke-width="1" fill="none"/>'+
    (contact?'<circle cx="'+p(contact[0])+'" cy="'+(y-contact[2]*k)+'" r="10" fill="none" stroke="'+red+'" stroke-width="2"/>':"")+
    '<g font-family="monospace" font-size="11" fill="'+muted+'"><text x="14" y="22" fill="'+cyan+'">'+dec(angle,2)+'°</text>'+
    '<text x="'+(boss+17)+'" y="69" fill="'+red+'">KNUCKLE</text><text x="16" y="191">PIVOT</text><text x="253" y="191">FERRY</text></g>';
}
const time=(t,a,b)=>ease((t-a)/(b-a));
function reel(milliseconds,r){
  const t=((milliseconds%18000)+18000)%18000/1000;
  const low=r.result.answer.summary["swing:-2000"],high=r.result.answer.summary["swing:3000"];
  const mid=r.contact;
  const first=time(t,3,7),last=time(t,11,15);
  const h=t<=3?-2:t<7?lerp(-2,.6,first):t<=11?.6:t<15?lerp(.6,3,last):3;
  let angle,contact=null,title,sub,clip;
  if(t<3){
    angle=72*(1-time(t,.3,1.86)+time(t,2.45,3));title="The Linkspan";
    sub="Low water   /   "+pretty[low.verdict]+"   /   "+bearing(r.rows("tide:-2000")[0])+" if seated";
    clip={u:"berth",v:"tunnel",k:time(t,1.95,4.8)};
  }else if(t<7){
    angle=72;title="Five metres of tide";sub="One moving doorway. A rigid, telescoping floor.";
    clip=t<4.8?{u:"berth",v:"tunnel",k:time(t,1.95,4.8)}:{u:"tunnel",v:"berth",k:time(t,4.8,7)};
  }else if(t<11){
    angle=72-(mid?.fall??0)*(time(t,7.15,8.9)-time(t,10.25,11));
    contact=t>=8.9&&t<=10.25?mid?.point:null;
    title=contact?"Blocked at +0.60 m":"Watch the lip";
    sub=contact?"Witnessed overlap   /   "+dec(72-mid.fall,2)+"° above level":"Both parked positions are clear.";
    clip={u:"berth",v:"hinge",k:time(t,7,8.35)};
  }else if(t<15){
    angle=72;title="Higher water";sub="The hinge pulls back towards shore.";
    clip={u:"hinge",v:"berth",k:time(t,11,13.3)};
  }else{
    angle=72*(1-time(t,15,16.5));title="Seated at +3.00 m";
    sub="High water   /   "+pretty[high.verdict]+"   /   "+bearing(r.rows("tide:3000")[0])+" if seated";
    clip={u:"berth",v:"berth",k:0};
    if(t<16.5)title="High water";
  }
  return {h,angle,contact,clip,title,sub,seconds:t,bedM:1.2,offset:.32};
}
let previous="",last=0;
function draw(o){
  if(world)world.render(o);
  else $("alt").innerHTML='<svg width="100%" height="100%" viewBox="0 0 350 198">'+section(o)+"</svg>";
  if(movie){text("reelTitle",o.title);text("reelSub",o.sub);text("reelTide","TIDE "+signed(o.h)+" m");return}
  const token=[o.angle,o.h,o.offset,!!o.contact].join();
  if(previous!==token){$("section").innerHTML=section(o);previous=token}
  text("h",signed(o.h)+" m");
  text("motion",freight()?"BED "+dec(o.bedM)+" m  /  "+dec(o.deploy*100,0)+"%":"LIP "+dec(o.angle,2)+"°");
}
function frame(t){
  requestAnimationFrame(frame);
  if(movie&&!receipt)return;
  if(movie&&fixed!==null&&!dirty)return;
  if(!movie&&!dirty&&started===null&&(reduce||t-last<1000/24))return;
  dirty=false;last=t;
  if(movie){draw(reel(fixed??t-epoch,receipt));return}
  const a=started===null?1:ease((t-started)/1800);
  if(a>=1)started=null;
  draw({h:f.tideMm/1000,bedM:f.bedMm/1000,offset:f.knuckleMm/1000,shot,orbit,tilt,zoom,
    angle:receipt?lerp(72,finishAngle(receipt),freight()?1:a):72,deploy:freight()?a:1,
    contact:receipt?.contact&&(a===1||freight())?receipt.contact.point:null,seconds:reduce?0:(t-epoch)/1000});
}
window.linkspan={
  ready:false,get webgl(){return !!world},get json(){return receipt?.json??null},
  verify(json){return read(JSON.parse(json),{...f})},
  frameAt(ms){if(!receipt||!movie)return;const p=reel(ms,receipt);draw(p);return p}
};
labels();run();requestAnimationFrame(frame);
