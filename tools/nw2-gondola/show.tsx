// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {MutinyThemeProvider,useMutinyColorScheme} from "@permitzip/bim-ui";
import {MutinyWordmark} from "@permitzip/bim-ui";
import * as T from "three";
import { OBSTACLES,FIN,crown,presets,solve,davit,monorail,pantograph,tierPoseAt,paveTier,checkTierWitness,tilt,socketGap,type Settings } from "./proof";

const deg=(x:number)=>x*Math.PI/180;
const show=(n:number)=>Number(n.toFixed(4)).toString();
const names={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"};
const clip = new URL(location.href).searchParams.has("clip");
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const hitAt=(r:ReturnType<typeof solve>)=>r.answer.contact?.at[0]?.reduce((a,b)=>(a+b)/2);
const vec=(v:readonly number[])=>new T.Vector3(v[0],v[2],-v[1]);
const demos=[davit(),monorail(),pantograph()].map(f=>{const a=paveTier(f);return {a,r:checkTierWitness(a.witness,f)};});
function prefixEnd(r:ReturnType<typeof solve>){
 let n=0,best:number|null=null;
 const visit=(p:typeof r.receipt.obstacles.proof,l:number,h:number)=>{
  if(n>=r.answer.prefix)return;
  if("split" in p){if(p.split!==0)throw new Error("expected a single varying coordinate");const m=(l+h)/2;visit(p.left,l,m);visit(p.right,m,h);}
  else{n++;best=h;}
 };
 visit(r.receipt.obstacles.proof,0,90);return best;
}

function scene(host:HTMLDivElement){
 const col=(n:string)=>getComputedStyle(host).getPropertyValue("--mutiny-"+n).trim();
 const color=(n:string)=>new T.Color(col(n));
 const r=new T.WebGLRenderer({antialias:true,powerPreference:"low-power"});
 r.setPixelRatio(Math.min(devicePixelRatio,1.5));r.outputColorSpace=T.SRGBColorSpace;
 r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.09;
 host.replaceChildren(r.domElement);
 const s=new T.Scene();s.background=color("surface");
 const a=new T.AmbientLight(color("text"),.56);s.add(a);
 const key=new T.DirectionalLight(color("text"),1.45);key.position.set(4,15,10);s.add(key);
 const rim=new T.DirectionalLight(color("accent"),1.7);rim.position.set(-9,4,-12);s.add(rim);
 const fill=new T.DirectionalLight(color("viewer-hover"),2.1);fill.position.set(11,-1,-3);s.add(fill);
 const camera=new T.PerspectiveCamera(34,1,.1,500);
 const matte=new T.MeshStandardMaterial({color:color("surface").lerp(color("muted"),.72),metalness:.55,roughness:.52});
 const dark=new T.MeshStandardMaterial({color:color("surface").lerp(color("muted"),.48),metalness:.3,roughness:.87});
 const pavement=new T.MeshStandardMaterial({color:color("viewer-background"),metalness:.05,roughness:1});
 const yellow=new T.MeshStandardMaterial({color:color("accent"),metalness:.32,roughness:.36});
 const cage=new T.MeshStandardMaterial({color:color("accent"),metalness:.46,roughness:.31,emissive:color("accent"),emissiveIntensity:.16});
 const warm=new T.MeshBasicMaterial({color:color("warning")});
 const spark=new T.MeshBasicMaterial({color:color("danger")});
 const cyan=new T.MeshBasicMaterial({color:color("viewer-hover")});
 const rail=new T.MeshStandardMaterial({color:color("muted").lerp(color("text"),.3),metalness:.82,roughness:.26});
 const shape=new T.BoxGeometry(1,1,1), cylinder=new T.CylinderGeometry(1,1,1,8);
 function box(p:number[],d:number[],mat:T.Material,parent:T.Object3D=s){
  const m=new T.Mesh(shape,mat);m.position.copy(vec(p));m.scale.set(d[0]!,d[2]! ,d[1]!);parent.add(m);return m;
 }
 function rod(parent:T.Object3D,mat:T.Material){const m=new T.Mesh(cylinder,mat);parent.add(m);return m;}
 function aim(mesh:T.Mesh,from:T.Vector3,to:T.Vector3,radius:number){
  const d=new T.Vector3().subVectors(to,from);mesh.position.copy(from).addScaledVector(d,.5);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize());
  mesh.scale.set(radius,d.length(),radius);
 }
 box([-15,-15,-80],[36,36,160],dark);
 box([-15,-15,-.16],[36.25,36.25,.32],matte);
 // Forty floors at declared pitch below the proving datum. Window strips are scene context.
 for(let i=0;i<40;i++){
  const z=-2-i*4;
  box([3.015,-15,z],[.12,35.8,1.1],i%3===0?warm:dark);
  box([-15,3.015,z],[35.8,.12,1.1],i%5===0?cyan:dark);
 }
 for(let j=0;j<12;j++){
  const p=-30+j*3;
  box([3.12,p,-80],[.17,.08,159.8],matte);
  box([p,3.12,-80],[.08,.17,159.8],matte);
  if(p < -3){
   box([3,p,2.35],[.6,.3,2.3],dark);
   box([p,3,2.35],[.3,.6,2.3],dark);
  }
 }
 box([-15,-15,-159.5],[112,112,1],pavement);
 for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
  if(Math.abs(i)<4&&Math.abs(j)<4)continue;
  box([i*7,j*7,-158.99],[2.1,.11,.04],(i+j)%3===0?cyan:warm);
 }
 for(const y of [-.68,.68]){
  box([-12,y,.05],[25,.105,.1],rail);
  box([y,-12,.05],[.105,25,.1],rail);
 }
 for(let i=0;i<22;i++)box([-i*.95,0,.018],[.13,1.93,.036],dark);
 const staticMeshes=OBSTACLES.map(o=>box(o.min.map((n,i)=>(n+o.max[i]!)/2),o.min.map((n,i)=>o.max[i]!-n),o===FIN?matte:dark));
 // Fin C-17 has a fixed diagonal outrigger beyond the parapet. Cosmetic supports only.
 for(const h of [1.23,2.05,2.87]){
  const m=rod(s,rail);aim(m,vec([3,3,h]),vec([11.14,8.23,h]),.065);
 }
 box([0,0,.36],[3.2,2.02,.62],dark);
 for(const x of [-1,1])for(const y of [-.76,.76])box([x,y,.14],[.41,.28,.28],rail);
 box([0,0,.71],[2.34,1.5,.12],yellow);
 box([0,0,1.75],[1.2,1,2.15],matte);
 const swivel=rod(s,yellow);aim(swivel,vec([0,0,2.78]),vec([0,0,3.15]),.42);
 const boom=rod(s,yellow),boomChord=rod(s,rail);
 const braces=Array.from({length:13},()=>rod(s,rail));
 const cradle=new T.Group();s.add(cradle);
 box([0,0,-.52],[6,.9,.16],cage,cradle);
 box([0,0,-.42],[5.8,.69,.055],dark,cradle);
 const nearEnd=box([2.91,0,.12],[.15,.9,.92],cage,cradle);
 for(const y of [-.4,.4]){
  for(const z of [-.34,.57])box([0,y,z],[6,.065,.07],cage,cradle);
  for(let i=0;i<=12;i++)box([i*.485-2.91,y,.105],[.047,.05,.89],cage,cradle);
  box([0,y,-.39],[5.9,.03,.08],warm,cradle);
 }
 for(const x of [-2.9,2.9])box([x,0,.57],[.065,.88,.065],cage,cradle);
 const cable=[rod(s,rail),rod(s,rail)],light=new T.PointLight(color("warning"),28,9,2);cradle.add(light);
 light.position.set(2,0,.5);
 const contactMark=new T.Mesh(new T.IcosahedronGeometry(.16,1),spark);s.add(contactMark);
 const trace=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:color("accent"),transparent:true,opacity:.56,dashSize:.19,gapSize:.22}));s.add(trace);
 let traceKey="";
 const rings=Array.from({length:3},(_,i)=>{
  const m=new T.Mesh(new T.TorusGeometry(.23+i*.18,.015,6,36),spark);s.add(m);return m;
 });
 const res=()=>{
  const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
  r.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 };
 const observer=new ResizeObserver(res);observer.observe(host);res();
 return {
  draw(f:ReturnType<typeof crown>,param:Settings,slew:number,impact:boolean,first:number|undefined,orbit:number){
   const p=tierPoseAt(f,[slew,param.luff,param.payout]);if(!p)return;
   const from=vec(p.origins[2]!),tip=vec(p.origins[3]!);tip.y+=param.payout;
   const body=vec(p.centres[0]!);cradle.position.copy(body);
   aim(boom,from,tip,.102);aim(boomChord,from.clone().add(new T.Vector3(0,.2,0)),tip.clone().add(new T.Vector3(0,.2,0)),.058);
   for(const [i,m] of braces.entries())aim(m,from.clone().lerp(tip,i/14),from.clone().lerp(tip,(i+1)/14).add(new T.Vector3(0,.2,0)),.044);
   for(const [i,x] of [-2.67,2.67].entries())aim(cable[i]!,tip.clone().add(new T.Vector3(x,.13,0)),body.clone().add(new T.Vector3(x,.59,0)),.021);
   nearEnd.material=impact?spark:cage;
   staticMeshes[0]!.material=impact?spark:matte;
   const point=vec(p.centres[1]!);contactMark.visible=impact;contactMark.position.copy(point);
   const profile=param.luff+"|"+param.payout;
   if(traceKey!==profile){traceKey=profile;trace.geometry.dispose();trace.geometry=new T.BufferGeometry().setFromPoints(Array.from({length:61},(_,i)=>{const t=i*1.5, rr=12*Math.cos(deg(param.luff));return vec([rr*Math.cos(deg(t))+2.95,rr*Math.sin(deg(t)), 3+12*Math.sin(deg(param.luff))-param.payout]);}));trace.computeLineDistances();}
   const target=new T.Vector3(5.8,1.9,-3.9);
   camera.position.set(25+orbit*3,19-orbit*4,26+orbit*1.5);
   if(host.clientWidth < 520){camera.position.multiplyScalar(1.2);target.x=4.1;}
   camera.lookAt(target);
   for(const ring of rings){ring.visible=impact;ring.position.copy(point);ring.quaternion.copy(camera.quaternion);}
   r.render(s,camera);
  },
  dispose(){observer.disconnect();s.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();if(o.material instanceof T.Material)o.material.dispose();}});r.dispose();r.domElement.remove();},
 };
}
function diagram(kind:"davit"|"rail"|"panto"|"shaft",active=false){
 const secondary="var(--mutiny-muted)", key="var(--mutiny-accent)", bad="var(--mutiny-danger)";
 const tray=(x:number,y:number,w:number,transform?:string)=><g transform={transform} stroke={key}><path d={`M${x} ${y} h${w} v12 h-${w} z`}/><path d={`M${x} ${y+6} h${w}`}/></g>;
 return <svg aria-hidden="true" viewBox="0 0 184 82" width="100%" height="72" fill="none" strokeWidth="1.8" style={{margin:"5px 0",background:"var(--mutiny-canvas)",borderRadius:6}}>
 {kind==="davit"?<><path stroke={secondary} d="M16 30H168M30 27v-14h30v49m94-35v-14h-30v49"/>{tray(52,60,79,active?"rotate(7 52 60)":undefined)}<path d="M61 61h65" stroke={active?bad:key} strokeDasharray="2 3"/></>:
 kind==="rail"?<><path stroke={secondary} d="M18 25h80q30 0 42 18t23 17h13M18 19h80q30 0 42 18t23 17h13"/><path d="M107 29v24m18-18v18" stroke={key}/>{tray(99,52,37)}<path d="M18 46h70" stroke={secondary} strokeDasharray="3 4"/></>:
 kind==="panto"?<><path stroke={secondary} d="M22 63h129v-17h16v28H22z"/><path stroke={key} d="m37 47 38-31 44 30m-82 8 38-31 44 30m0-7v18"/>{tray(105,63,33)}</>:
 <><path stroke={secondary} d="M66 8v67m-10-63h20m-20 18h20m-20 18h20m-20 18h20"/><path stroke={active?bad:key} strokeDasharray="5 3" d="M90 11v56"/>{[12,30,48,66].map((y,i)=><circle key={y} cx="66" cy={y} r="3" stroke={active&&i===2?bad:key}/>)}{tray(86,54,48)}</>}
 </svg>;
}
type Renderer=ReturnType<typeof scene>;
function App(){
 const [settings,setSettings]=useState<Settings>(presets.low),[checked,setChecked]=useState(()=>solve(presets.low));
 const [seek,setSeek]=useState(clip&&reduced?44:0),[playing,setPlaying]=useState(clip&&!reduced);
 const [lag,setLag]=useState(false),[miss,setMiss]=useState(false),[copied,setCopied]=useState(""),[visual,setVisual]=useState(true);
 const scheme=useMutinyColorScheme(),host=useRef<HTMLDivElement>(null),render=useRef<Renderer|null>(null),ta=useRef<HTMLTextAreaElement>(null);
 const stale=JSON.stringify(settings)!==JSON.stringify({luff:checked.fixture.drivers[1]!.range[0],payout:checked.fixture.drivers[2]!.range[0],depth:checked.fixture.maxDepth});
 const witnessAt=stale?undefined:hitAt(checked);
 const impact=witnessAt!==undefined&&Math.abs(seek-witnessAt)<.09;
 const current=crown(settings),wire=JSON.stringify(checked.receipt),prefix=prefixEnd(checked);
 const setPreset=(f:Settings)=>{setSettings(f);const r=solve(f);setChecked(r);setSeek(hitAt(r)??0);setPlaying(false);setCopied("");};
 const check=()=>{const r=solve(settings);setChecked(r);setCopied("");};
 useEffect(()=>{
  if(!host.current)return;
  try{const r=scene(host.current);render.current=r;setVisual(true);return ()=>{r.dispose();render.current=null;};}catch{setVisual(false);}
 },[scheme.resolved]);
 useEffect(()=>{render.current?.draw(current,settings,seek,impact,witnessAt,clip?seek/90:0);},[settings,seek,impact,witnessAt,scheme.resolved]);
 useEffect(()=>{
  if(!playing)return;
  let start=0,id=0;
  const frame=(now:number)=>{
   if(!start)start=now;
   const dt=now-start, length=6500, t=Math.min(dt,length);
   const hitTime=witnessAt===undefined?Infinity:5100*witnessAt/90;
   const angle = t>=hitTime&&t<=hitTime+1400 ? witnessAt! : Math.min(90,90*(t-(t>=hitTime+1400?1400:0))/(witnessAt===undefined?6500:5100));
   setSeek(angle);
   if(dt<length)id=requestAnimationFrame(frame);else setPlaying(false);
  };id=requestAnimationFrame(frame);return ()=>cancelAnimationFrame(id);
 },[playing,witnessAt]);
 async function copy(){
  try{await navigator.clipboard.writeText(wire);setCopied("Copied exact checked JSON.");}
  catch{ta.current?.focus();ta.current?.select();setCopied("Exact checked JSON selected for manual copy.");}
 }
 const update=(which:"luff"|"payout",n:number)=>{setPlaying(false);setCopied("");setSettings({...settings,[which]:n});};
 const value=(label:string,value:string,cls="")=><div className="stat"><small>{label}</small><b className={cls}>{value}</b></div>;
 const contact=checked.answer.contact;
 return <>
 <header><div className="brand"><MutinyWordmark/><span className="id">Moves / Night Works II / №182</span></div><button onClick={()=>scheme.setPreference?.(scheme.resolved==="dark"?"light":"dark")} aria-label="Toggle color scheme">{scheme.resolved==="dark"?"Light scheme":"Dark scheme"}</button></header>
 <main>
 <div className="eyebrow">01 / Crown Transfer</div><h1>The Gondola</h1>
 <p>Parked clear. Dropped clear. Not clear on the turn.</p>
 <div className="layout">
 <div className="stage" aria-label="3D crown rig"><div ref={host} style={{position:"absolute",inset:0}}/>
 <div className="slate"><div className="eyebrow">Synthetic tower · Roof +160 m</div><b>{visual?"Roof car / NE corner":"WebGL unavailable. Proof and controls still work."}</b></div>
 <div className={"stage-label "+(impact?"collide":"")}><span>{impact?"CONTACT · CRADLE END × C-17":stale?"EDITED · RECHECK BEFORE READING":"SLEW / Luff "+show(settings.luff)+"°"}</span><span>{show(seek)}°</span></div></div>
 <section className="card"><h2>Slew proof</h2>
 <div className="row"><button className={JSON.stringify(settings)===JSON.stringify(presets.low)?"active":""} onClick={()=>setPreset(presets.low)}>Low luff</button><button className={JSON.stringify(settings)===JSON.stringify(presets.high)?"active":""} onClick={()=>setPreset(presets.high)}>High luff</button><button className={settings.depth===0?"active":""} onClick={()=>setPreset(presets.unresolved)}>Limited proof</button></div>
 <label>Luff <output>{settings.luff}°</output><input aria-label="Luff angle" type="range" min="10" max="60" step="1" value={settings.luff} onChange={e=>update("luff",+e.target.value)}/></label>
 <label>Ideal hanger drop <output>{settings.payout} m</output><input aria-label="Hanger drop" type="range" min=".8" max="2.2" step=".1" value={settings.payout} onChange={e=>update("payout",+e.target.value)}/></label>
 <label>Inspect slew pose <output>{show(seek)}°</output><input aria-label="Slew pose" type="range" min="0" max="90" step=".05" value={seek} onChange={e=>{setPlaying(false);setSeek(+e.target.value)}}/></label>
 <div className="row"><button className="primary" onClick={check}>Run proof</button><button onClick={()=>{if(reduced){setSeek(witnessAt??90);return;}setPlaying(!playing)}}>{reduced?"Show key pose":playing?"Pause":"Play sweep"}</button><button disabled={witnessAt===undefined} onClick={()=>{setPlaying(false);setSeek(witnessAt??0)}}>Witness pose</button></div>
 {stale&&<p role="status" className="accent"><strong>Stale.</strong> Results below describe the last checked fixture.</p>}
 <div className="stats">
 {value("Requested range","0–90°")}
 {value("Verified range",prefix===null?"EMPTY prefix":"0–"+show(prefix)+"°"+(prefix===90?"":" prefix only"))}
 {value("Solver verdict",names[checked.answer.verdict],"status-"+checked.answer.verdict)}
 {value("Stop reason",checked.answer.stop??"None")}
 {value("Reader result",checked.reader.status==="ok"?"Accepted exact receipt":"Rejected")}
 {value("First contact",checked.answer.verdict==="clear"?"None in scope":"Unknown")}
 </div>
 <p className="muted">{contact?"Rigid witness point inside "+contact.obstacle+" at "+show(contact.at[0]![0])+"–"+show(contact.at[0]![1])+"°. Not first contact.":checked.answer.verdict==="clear"?"All listed crown obstacles separated over the requested range.":"An empty prefix is not clearance."}</p>
 <div className="row rule"><button disabled={stale} onClick={copy}>Copy checked JSON</button><span className="muted" aria-live="polite">{copied}</span></div>
 <details><summary>Exact receipt / text fallback</summary><textarea ref={ta} aria-label="Exact checked receipt" readOnly value={wire}/></details>
 </section></div>
 <section className="table" aria-label="Mechanism family proof">
 <div className="card"><small className="eyebrow">M105 / Twin davit</small>{diagram("davit",lag)}<b>Platform tilt ≤ 1°</b><p>{show(tilt(lag?.14:.04))}° · {tilt(lag?.14:.04)<=1?"met":"short"}</p><button onClick={()=>setLag(!lag)}>{lag?"Nominal hoist":"Lag a hoist"}</button><p className="muted">6 m projected attachment spacing. Davit arm / finial: {names[demos[0]!.a.verdict]} (tier reader {demos[0]!.r.status}).</p></div>
 <div className="card"><small className="eyebrow">M106 / Monorail</small>{diagram("rail")}<b>Soffit clearance ≥ 150 mm</b><p>250 mm · {demos[1]!.a.rows[0]!.status}</p><p className="muted">Rigid world-level cradle under fixed soffit, R8 m bend; roll and drive forces unmodeled.</p></div>
 <div className="card"><small className="eyebrow">M107 / Pantograph</small>{diagram("panto")}<b>Reach ≥ 3 m</b><p>{demos[2]!.a.rows[0]!.status} · roof edge {names[demos[2]!.a.verdict]}</p><p className="muted">25–40° symmetric link slice, gondola only. No links, forces, or moving-body collision claimed.</p></div>
 <div className="card"><small className="eyebrow">M108 / Restraint</small>{diagram("shaft",miss)}<b>Socket interval ≤ 12 m</b><p>{socketGap(miss?[0,12,36]:[0,12,24,36])} m · {miss?"short":"met"}</p><button onClick={()=>setMiss(!miss)}>{miss?"Restore socket":"Miss one socket"}</button><p className="muted">Declared capture events only; engagement dynamics unmodeled.</p></div>
 </section>
 </main><footer className="muted">Synthetic geometry only. Fixed roof-car pose; no rope sway, structural capacity, field controls, or people. Dark scene support geometry is illustrative; the proof includes the listed boxes only.</footer>
 </>;
}
createRoot(document.getElementById("root")!).render(<MutinyThemeProvider initialColorScheme="dark" presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
