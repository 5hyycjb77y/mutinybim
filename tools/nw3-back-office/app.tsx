// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {MutinyThemeProvider,useMutinyColorScheme} from "../../packages/bim-ui/src/theme-provider";
import {MutinyWordmark} from "../../packages/bim-ui/src/brand";
import {presets,run,rowsFor,drawerState,type Settings} from "./model";
import {makeScene} from "./scene";
const labels={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"};
const fmt=(n:number)=>n.toFixed(3).replace(/\.?0+$/,"");
const clip=new URLSearchParams(location.search).has("clip"),reduced=matchMedia("(prefers-reduced-motion: reduce)");
const initial=run(presets.clash),clearRun=run(presets.repair);
const initialWitness=initial.table.answer.contact?.at[0]??[0,0];
type Answer=ReturnType<typeof run>[string]["answer"];
function verified(a:Answer){
 if(!a.prefix)return "EMPTY prefix";
 const out:number[][]=[];
 function go(node:any,lo:number,hi:number){
  if(out.length>=a.prefix)return;
  if("split" in node){const mid=lo+(hi-lo)/2;go(node.left,lo,mid);go(node.right,mid,hi);}else out.push([lo,hi]);
 }
 go(a.witness.obstacles.proof,a.requested[0][0],a.requested[0][1]);
 return fmt(out[0][0])+"–"+fmt(out.at(-1)![1])+"°"+(a.prefix<a.leaves?" · prefix only":" · full");
}
function App(){
 const [s,S]=useState<Settings>(presets.clash),[done,D]=useState({gap:presets.clash.gap,proofs:initial}),[a,A]=useState(clip&&reduced.matches?(initialWitness[0]+initialWitness[1])/2:0),[reel,Q]=useState(clip&&!reduced.matches),
  [fallback,F]=useState(""),[error,E]=useState(false),[second,X]=useState(false),[n,N]=useState(0);
 const stale=s.gap!==done.gap, rec=done.proofs.table, ans=rec.answer, w=ans.contact?.at[0];
 const hit=w&&!stale?(w[0]+w[1])/2:null;
 const packet=JSON.stringify(Object.fromEntries(Object.entries(done.proofs).map(([k,v])=>[k,v.answer.witness])),null,2);
 const cvs=useRef<HTMLCanvasElement>(null), root=useRef<HTMLDivElement>(null), sc=useRef<ReturnType<typeof makeScene>|undefined>(undefined);
 const {resolved,setPreference}=useMutinyColorScheme();
 useEffect(()=>{try{sc.current=makeScene(cvs.current!);return()=>sc.current?.dispose()}catch{E(true)}},[]);
 const draw=useRef(()=>{});draw.current=()=>sc.current?.draw(s,a,hit,second,0,n);
 useEffect(()=>{if(root.current)sc.current?.scheme(root.current);draw.current()},[resolved]);
 useEffect(()=>{const o=new ResizeObserver(()=>draw.current());if(cvs.current)o.observe(cvs.current);return()=>o.disconnect()},[]);
 useEffect(()=>draw.current(),[s,a,hit,second,n]);
 function preset(k:keyof typeof presets){const p={...presets[k],broken:s.broken};Q(false);S(p);D({gap:p.gap,proofs:k==="clash"?initial:k==="repair"?clearRun:run(p)});A(0);N(0);F("");}
 useEffect(()=>{
  if(!reel)return;
  let last=performance.now(),t=0,id=0,repaired=false;
  const tick=(now:number)=>{
   t+=Math.min(180,Math.max(0,now-last));last=now;
   if(t<3300){A((hit??90)*Math.min(1,t/2100));}
   else {if(!repaired){S({...presets.repair,broken:s.broken});D({gap:presets.repair.gap,proofs:clearRun});repaired=true;} const p=Math.min(1,(t-3300)/2200);A(p*90);N(p);}
   if(t<5850)id=requestAnimationFrame(tick);else Q(false);
  };
  id=requestAnimationFrame(tick);return()=>cancelAnimationFrame(id);
 },[reel]);
 function play(){if(reduced.matches){A(hit??90);N(hit===null?1:0);return;}preset("clash");Q(true);}
 async function copy(){if(stale||rec.reader.status!=="ok")return;try{await navigator.clipboard.writeText(packet);F("Copied checked JSON.")}catch{F("Clipboard unavailable. Select and copy the checked JSON below.")}}
 const strike=hit!==null&&Math.abs(a-hit)<.16;
 const drawers=drawerState(s.broken,second);
 return <div className="app" ref={root}>
  <header><MutinyWordmark/><span className="k">MOVES / NIGHT WORKS III / №191</span><button aria-label="Toggle colour scheme" onClick={()=>setPreference?.(resolved==="dark"?"light":"dark")}>{resolved==="dark"?"Light":"Dark"}</button></header>
  <main>
   <section className="intro"><h1>The Back Office</h1><p>Flat clears. Upright clears. On the way up, the training table hits the shelf.</p></section>
   <div className="grid">
    <section className="picture">
     <div className="frame"><canvas ref={cvs} aria-label="3D cutaway of the night-lit project office, moving table and wall shelf"/>
      {error&&<p role="alert">3D is unavailable here. The checks still work.</p>}
      <div className="graphic-label k">TRAINING BAY / NIGHT SHIFT <span>10 × 7 M OFFICE</span></div>
      {strike&&<div className="strike k">◆ TOP × SHELF · {fmt(hit!)}°</div>}
     </div>
     <div className="sub"><div className="presets"><button onClick={()=>preset("clash")}>Original</button><button onClick={()=>preset("repair")}>Pull out 300 mm</button><button onClick={()=>preset("boundary")}>Near boundary</button></div><button onClick={play}>Play cutaway</button><button disabled={hit===null} onClick={()=>{Q(false);A(hit!)}}>See contact</button></div>
     <div className="sliders"><label>Top angle <output>{fmt(a)}°</output><input aria-label="Top angle" type="range" value={a} min="0" max="90" step=".01" onChange={e=>{Q(false);A(+e.target.value)}}/></label>
     <label>Wall setback <output>{Math.round(s.gap*1000)} mm</output><input aria-label="Wall setback" type="range" value={s.gap} min=".08" max=".50" step=".001" onChange={e=>{Q(false);S({...s,gap:+e.target.value});F("")}}/></label>
     <label>Furniture studies <output>{Math.round(n*100)}%</output><input aria-label="Furniture studies" type="range" value={n} min="0" max="1" step=".01" onChange={e=>{Q(false);N(+e.target.value)}}/></label></div>
    </section>
    <aside className="card">
     <div className="k">01 / MOTION RECEIPT</div>
     <div role="status" className={"verdict "+(stale?"stale":ans.verdict)}>{stale?"Stale":labels[ans.verdict]}</div>
     <button className="recheck" disabled={!stale} onClick={()=>D({gap:s.gap,proofs:run(s)})}>Check edit</button>
     <dl><dt>Requested range</dt><dd>0–90°</dd>
     <dt>Verified range</dt><dd>{stale?"Unknown (edited)":verified(ans)}</dd>
     <dt>Solver verdict</dt><dd>{stale?"Stale":labels[ans.verdict]}</dd>
     <dt>Stop reason</dt><dd>{stale?"Run check again":ans.stop==="contact"?"Witnessed overlap":ans.stop==="depth-limit"?"Interval depth reached":ans.stop??"None"}</dd>
     <dt>Independent reader</dt><dd>{stale?"Last receipt is stale":rec.reader.status==="ok"?"Accepted":"Rejected"}</dd>
     <dt>Parked poses</dt><dd>{stale?"Unknown":labels[done.proofs.flat.answer.verdict]+" / "+labels[done.proofs.vertical.answer.verdict]}</dd>
     <dt>Contact witness</dt><dd>{stale||!w?"Unknown":fmt(w[0])+"–"+fmt(w[1])+"°"}</dd></dl>
     <p className="fine">Rigid tabletop vs. fixed shelf only. A witnessed overlap is not the first contact.</p>
     <button disabled={stale||rec.reader.status!=="ok"} onClick={copy}>Copy checked JSON</button><span className="fine" aria-live="polite">{fallback}</span>
     <details open={fallback.startsWith("Clipboard unavailable")||undefined}><summary>View exact checked packet</summary><textarea readOnly aria-label="Checked packet" value={stale?"":packet}/></details>
    </aside>
   </div>
   <section className="card lower">
    <div className="k">02 / REQUIREMENT REGISTER · SYNTHETIC</div>
    <p><label><input aria-label="Broken interlock" type="checkbox" checked={s.broken} onChange={e=>{S({...s,broken:e.target.checked});X(false)}}/> Broken interlock</label>{" "}<button onClick={()=>X(!second)}>{second?"Reset drawer request":"Try second drawer"}</button>{" "}<span aria-live="polite" data-drawers>{second?(drawers.tips?"Two open · static tip condition":"Request refused · one open"):"One drawer open"}</span></p>
    <div className="rows"><article><span className="k">M295</span><h3>Tabletop clears shelf over full turn</h3><b>{stale||ans.verdict==="not_proven"?"not proven":ans.verdict==="clear"?"met":"short"}</b><p className="fine">Only the primary rigid tabletop is measured; background nesting is illustrated.</p></article>
     {rowsFor(s).map(x=><article key={x.id}><span className="k">{x.id}</span><h3>{x.title}</h3><b>{x.status} · {x.value}</b><p className="fine">{x.detail}</p></article>)}
    </div>
   </section>
   <footer className="fine">Moves · Night Works III · synthetic coordination study only. Not furniture design, manufacturing or safety approval.</footer>
  </main>
 </div>;
}
createRoot(document.getElementById("root")!).render(<MutinyThemeProvider presentation="standalone" initialColorScheme="dark" applyToDocument><App/></MutinyThemeProvider>);
