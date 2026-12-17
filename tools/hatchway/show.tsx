// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {MutinyThemeProvider,useMutinyColorScheme} from "../../packages/bim-ui/src/theme-provider";
import {MutinyWordmark} from "../../packages/bim-ui/src/brand";
import {stage,type Frame} from "./scene";
import {presets,type Fixture} from "./model";
import {prove,replay} from "./receipt";
const qs=new URLSearchParams(location.search),clip=qs.has("clip");
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
const words={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"} as const;
const grade=(s:string)=>s.replaceAll("_"," ");
function Theme(){
 const s=useMutinyColorScheme();
 return <button className="theme-options" aria-label={"Switch to "+(s.resolved==="dark"?"light":"dark")+" theme"}
  onClick={()=>s.setPreference?.(s.resolved==="dark"?"light":"dark")}>{s.resolved==="dark"?"Dark":"Light"} scheme</button>;
}
type Result={wire:string;reader:ReturnType<typeof replay>;fixture:Fixture};
function compute(f:Fixture):Result{
 const wire=JSON.stringify(prove(f)),reader=replay(JSON.parse(wire),f);
 return {wire,reader,fixture:f};
}
function App(){
 const [fixture,F]=useState<Fixture>(presets.blocked),[result,R]=useState(()=>compute(presets.blocked));
 const [view,V]=useState<Frame["view"]>(clip?"section":"roof");
 const [clock,C]=useState(clip&&reduce ? .57 : 0),[playing,P]=useState(clip&&!reduce),[fallback,FB]=useState(false);
 const [copied,Copy]=useState(""),[expanded,E]=useState(false);
 const panel=useRef<HTMLDivElement>(null),receipt=useRef<HTMLTextAreaElement>(null),world=useRef<ReturnType<typeof stage>|undefined>(undefined);
 const theme=useMutinyColorScheme();
 const fresh=fixture.trayMm===result.fixture.trayMm&&fixture.bollardMm===result.fixture.bollardMm&&fixture.spring===result.fixture.spring;
 const summary=result.reader.status==="ok"?result.reader.summary:null;
 const hit=fresh?summary?.witness:null;
 const angle=Math.min(1,Math.max(0,clock))*110;
 const frozen=hit&&view!=="vault"?Math.min(angle,hit.angleDeg):angle;
 const strike=!!hit&&angle>=hit.angleDeg&&view!=="vault";
 useLayoutEffect(()=>{
   try{world.current=stage(panel.current!)}catch{FB(true)}
   return ()=>world.current?.dispose();
 },[]);
 useLayoutEffect(()=>{world.current?.render({angle:frozen,time:clock,hit:strike,fixture,view});},[frozen,clock,strike,fixture,view,theme.resolved]);
 useEffect(()=>{
  if(!playing)return;
  const base=performance.now()-clock*5000;
  let id=0;
  const frame=(now:number)=>{
   const t=Math.min(1,(now-base)/5000);C(t);
   if(t<1)id=requestAnimationFrame(frame);else P(false);
  };
  id=requestAnimationFrame(frame);return ()=>cancelAnimationFrame(id);
 // Playback closure is tied to Play/Pause; manual seeking pauses first.
 },[playing]);
 const select=(f:Fixture)=>{P(false);C(0);F(f);R(compute(f));Copy("");};
 const set=(f:Fixture)=>{P(false);F(f);Copy("");};
 const copy=async()=>{
  try{await navigator.clipboard.writeText(result.wire);Copy("Copied exact checked JSON.");}
  catch{E(true);requestAnimationFrame(()=>{receipt.current?.focus();receipt.current?.select();});Copy("Select and copy the exact checked JSON below.");}
 };
 const prefix=summary?.prefixDeg??0, interval=prefix===0?"EMPTY prefix":`0°–${prefix.toFixed(prefix===110?0:3)}°${prefix<110?" (prefix only)":""}`;
 const verdict=summary?.verdict??"not_proven";
 return <div className={clip?"clip":""}>
   <header className="bar"><MutinyWordmark/><span className="brand-sub">/ Night Works II</span><strong>Moves · field studies</strong><Theme/></header>
   <main className="frame"><header className="heading"><div><div className="kicker">Test station 05 / 05 · Envelope & openings</div><h1>The Hatchway</h1><p className="muted">The ends look clear. Watch what the leaf meets on the way.</p></div><span className="number">№186 / hatches & access</span></header>
    <div className="deck">
     <section className="pane" aria-label="Playable mechanical model"><div ref={panel} className="scene">
      {fallback&&<div className="fallback">WebGL is unavailable. The proof and checked JSON still work.</div>}
      <div className="flag"><span>{view==="vault"?"SIDEWALK VAULT":view==="section"?"VENT / TRAY SECTION":"ROOFTOP CUTAWAY"}</span><span id="frame-angle">{frozen.toFixed(2)}°{strike?" · CONTACT":frozen>0?" · LINK RELEASED":""}</span></div></div>
      <div className="tools">
       {(["roof","section","vault"] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>V(v)}>{v==="roof"?"Roof":v==="section"?"Detail":"Vault"}</button>)}
       <button id="play" onClick={()=>{if(playing)P(false);else if(reduce)C(hit?Math.min(1,hit.angleDeg/110+.001):1);else{if(clock>=1)C(0);P(true);}}}>{playing?"Pause":reduce?"Step to result":"Play"}</button>
       <input aria-label="Scrub travel" type="range" min="0" max="1" step=".001" value={clock} onChange={e=>{P(false);C(Number(e.target.value));}}/>
      </div>
     </section>
     <aside className="pane"><div className="controls"><div className="axis">Fixture editor</div>
      <h2>Vent leaf / cable tray</h2>
      <div className="presets">{Object.entries(presets).map(([k,f])=><button key={k} data-preset={k} onClick={()=>select(f)}>{k==="blocked"?"Catch":k==="clear"?"Raise tray":"Near edge"}</button>)}</div>
      <label className="control">Tray above hinge <code>{fixture.trayMm} mm</code><input aria-label="Tray height" type="range" min="540" max="950" value={fixture.trayMm} onChange={e=>set({...fixture,trayMm:Number(e.target.value)})}/></label>
      <label className="control">Bollard centre from hinge A <code>{fixture.bollardMm} mm</code><input aria-label="Bollard position" type="range" min="100" max="2300" step="10" value={fixture.bollardMm} onChange={e=>set({...fixture,bollardMm:Number(e.target.value)})}/></label>
      <label className="control">Ideal opening torque<select aria-label="Ideal opening torque" value={fixture.spring} onChange={e=>set({...fixture,spring:e.target.value as Fixture["spring"]})}><option value="declared">Declared 35 N·m</option><option value="cold">Cold scenario: 11 N·m</option></select></label>
      <button className="primary" onClick={()=>{R(compute(fixture));Copy("");}}>Check fixture</button>
     </div>
     <div className="proof">
      <span id="verdict" className={"chip "+(fresh?verdict:"stale")}>{fresh?words[verdict]:"Stale · recheck"}</span>
      <dl><dt>Requested</dt><dd>0°–110°</dd><dt>Verified</dt><dd id="verified">{fresh?interval:"Unknown for edited fixture"}</dd>
       <dt>Stop reason</dt><dd id="stop">{!fresh?"Fixture edited since check":summary?.stop??"None"}</dd>
       <dt>Second reader</dt><dd id="reader">{!fresh?"Previous receipt only":summary?"Accepted":result.reader.status==="rejected"?result.reader.reason:"Rejected"}</dd>
       <dt>Parked ends</dt><dd>{fresh&&summary?summary.ventPark.map(x=>words[x]).join(" / "):"Unknown"}</dd></dl>
      {hit&&<p id="witness"><b>{hit.angleDeg.toFixed(2)}°</b> · west leaf touches tray. Witness pose, not first contact.</p>}
      <div className="receipt"><button disabled={!fresh||!summary} onClick={copy}>Copy JSON</button><button disabled={!fresh||!summary} aria-expanded={expanded} onClick={()=>E(!expanded)}>Show JSON</button><small role="status">{copied}</small></div>
      {expanded&&fresh&&summary&&<textarea ref={receipt} aria-label="Exact checked JSON" readOnly value={result.wire}/>}
     </div></aside>
    </div>
    <details className="pane rows"><summary>Eight rows · scope and assumptions</summary><div className="inside">
     <article className="note"><b>M061 · Spring vent</b><p>Declared hinge torque margin ≥ 0 N·m: {fresh&&summary?grade(summary.scope.force):"not proven"}. Conservative open-area model ≥ 1.45 m²: {fresh&&summary?grade(summary.scope.area):"not proven"}. No linkage closure or flow calculation. Vapour is visual only.</p></article>
     <article className="note"><b>M059 · Access lid</b><p>Roof sample against the square core inside the conduit: {fresh&&summary?.lidWitness?"Blocked at a witnessed 53.13° pose":"Not proven"}. Ideal edge lift ≤130 N: {fresh&&summary?grade(summary.scope.lift):"not proven"}. Hold-open arm latch not proved.</p></article>
     <article className="note"><b>M060 · Sidewalk leaves</b><p>Leaf B waits for leaf A in the declared program: {fresh&&summary?grade(summary.scope.sequence):"not proven"}. Each rigid leaf vs one parked bollard: {fresh&&summary?words[summary.scope.vault]:"Not proven"}. No leaf-to-leaf motion proof.</p></article>
     <article className="note"><b>M118 · Bollard</b><p>Declared rigid stroke reaches 900 mm; no hydraulic force, impact resistance or site claim.</p></article>
     <article className="note"><b>M187 / M188 · Curtain dampers</b><p>Illustrative only. Closing force, travel and airflow not proven.</p></article><article className="note"><b>M193 / M194 · Other dampers</b><p>Illustrative only. Actuation and closure not proven.</p></article>
    </div></details>
    <p className="hint muted"><small>Synthetic coordination study. Not for sizing, fabrication, life-safety, or commissioning. Only named solid pairs are checked.</small></p>
   </main>
 </div>;
}
createRoot(document.getElementById("app")!).render(<MutinyThemeProvider presentation="standalone" initialColorScheme="dark" applyToDocument><App/></MutinyThemeProvider>);
