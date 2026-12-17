// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {MutinyThemeProvider,useMutinyColorScheme} from "../../packages/bim-ui/src/theme-provider";
import {MutinyWordmark} from "../../packages/bim-ui/src/brand";
import {presets,run,force,type Settings} from "./model";
import {makeScene} from "./scene";
const title={clear:"Clear",blocked:"Blocked",not_proven:"Not proven"};
const settingsKey=(s: Settings)=>JSON.stringify(s);
const fmt=(n:number)=>n.toFixed(3).replace(/\.?0+$/,"");
const cli=location.search.includes("clip");
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
const choose=(key:keyof typeof presets)=>presets[key];
type Run=ReturnType<typeof run>;
const result=(s:Settings)=>({proofs:run(s),key:settingsKey(s),settings:s});
const stock=result(presets.clash);
function verifiedRange(a: Run[string]["answer"]){
  if(a.prefix===0)return "EMPTY prefix";
  const out:number[][]=[];
  function go(p:any, v:number[][]){if(out.length>=a.prefix)return;if("split" in p){
    const i=p.split,[x,y]=v[i],m=x+(y-x)/2;
    go(p.left,v.map((b,j)=>i===j?[x,m]:b));go(p.right,v.map((b,j)=>i===j?[m,y]:b));
  }else out.push(v[0]);}
  go(a.witness.obstacles.proof,a.requested.map(b=>[...b]));
  return `${fmt(out[0][0])}–${fmt(out.at(-1)![1])}°`+(a.prefix<a.leaves?" · prefix only":" · full");
}
function App(){
  const [s,set]=useState<Settings>(presets.clash);
  const [done,checked]=useState(stock);
  const [working,setWorking]=useState(false);
  const [angle,A]=useState(90),[book,B]=useState(0);
  const [playing,P]=useState(cli&&!reduced.matches);
  const [fallback,F]=useState(""),[artError,art]=useState(false);
  const canvas=useRef<HTMLCanvasElement>(null), own=useRef<HTMLDivElement>(null);
  const scene=useRef<ReturnType<typeof makeScene>|undefined>(undefined);
  const {resolved,setPreference}=useMutinyColorScheme();
  const stale=done.key!==settingsKey(s);
  const rec=done.proofs.bed; const a=rec.answer; const w=a.contact?.at[0];
  const hit=w&&!stale?(w[0]+w[1])/2:null;
  const packet=JSON.stringify(Object.fromEntries(Object.entries(done.proofs).map(([k,v])=>[k,v.answer.witness])),null,2);
  useEffect(()=>{try{scene.current=makeScene(canvas.current!);return ()=>scene.current?.dispose()}catch{art(true)}},[]);
  const callback=useRef(()=>{});callback.current=()=>scene.current?.draw(s,angle,hit,book,playing?1:.15);
  useEffect(()=>{if(own.current)scene.current?.scheme(own.current);callback.current()},[resolved]);
  useEffect(()=>{const redraw=new ResizeObserver(()=>callback.current()); if(canvas.current)redraw.observe(canvas.current);return()=>redraw.disconnect()},[]);
  useEffect(()=>{callback.current()},[s,angle,hit,book,playing]);
  useEffect(()=>{
    if(!playing)return;let id:number;const start=performance.now();
    const Tick=(now:number)=>{
      const t=now-start,limit=hit??0;
      A(t<4700?90-(90-limit)*Math.min(1,t/2600):limit);
      B(Math.max(0,Math.min(1,(t-4000)/3000)));
      if(t<7000)id=requestAnimationFrame(Tick);else P(false);
    };id=requestAnimationFrame(Tick);return()=>cancelAnimationFrame(id);
  },[playing,hit]);
  function preset(name:keyof typeof presets){
    const next=choose(name);P(false);A(90);B(0);set(next);F("");setWorking(true);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{checked(result(next));setWorking(false)}));
  }
  function refold(){F("");if(reduced.matches){A(hit??0);B(1);return}P(false);requestAnimationFrame(()=>P(true));}
  async function copy(){
    if(stale||working)return;
    try{await navigator.clipboard.writeText(packet);F("Copied checked JSON.")}catch{F("Clipboard unavailable. Select and copy the checked JSON below.")}
  }
  const print=(key:string)=>title[done.proofs[key].answer.verdict];
  const expectedForce=force(done.settings);
  return <div className="app" ref={own}>
    <header><MutinyWordmark/><span className="k">MOVES / NIGHT WORKS II</span><button onClick={()=>setPreference?.(resolved==="dark"?"light":"dark")} aria-label="Toggle colour scheme">{resolved==="dark"?"Light":"Dark"}</button></header>
    <main>
      <section className="intro"><div className="k">№185 • INTERIORS / TRAVEL STUDY</div><h1>The Studio Flat</h1><p>A room can fit a bed in two positions and still have nowhere to put it in between.</p></section>
      <div className="grid"><section className="picture">
        <div className="frame"><canvas ref={canvas} aria-label="3D cutaway of a folding bed, pendant, desk and rotating bookcase"/>
          {artError&&<p role="alert">3D is unavailable here. The motion receipt and controls still work.</p>}
          <div className="graphic-label k">CUTAWAY / OUTSIDE-IN <span>4 × 7 M</span></div>
          {hit!==null&&Math.abs(angle-hit)<.2&&<div className="strike k">◆ FRAME × PENDANT · {fmt(hit)}°</div>}
        </div>
        <div className="sub"><button onClick={refold}>Play cutaway</button><button disabled={hit===null} onClick={()=>{P(false);A(hit!)}}>See contact</button><span className="k">M288 / 0° DOWN · 90° PARKED</span></div>
        <div className="sliders"><label>Bed tilt <output>{fmt(angle)}°</output><input aria-label="Bed tilt" type="range" value={angle} min="0" max="90" step=".01" onChange={e=>{P(false);A(+e.target.value)}}/></label>
          <label>Bookcase · pivot → slide → fold <output>{Math.round(book*100)}%</output><input aria-label="Bookcase motion" type="range" value={book} min="0" max="1" step=".01" onChange={e=>{P(false);B(+e.target.value)}}/></label></div>
      </section>
      <aside className="card">
        <div className="k">01 / MOTION RECEIPT</div>
        <div role="status" className={`verdict ${stale?"stale":a.verdict}`}>{working?"Checking…":stale?"Stale":title[a.verdict]}</div>
        <div className="presets"><button onClick={()=>preset("clash")} disabled={working}>Original</button><button onClick={()=>preset("repair")} disabled={working}>Moved shade</button><button onClick={()=>preset("boundary")} disabled={working}>Near boundary</button></div>
        <label className="slide">Shade setback <output>{Math.round(s.x*1000)} mm</output><input aria-label="Shade setback" type="range" min="1.15" max="2.1" step=".005" value={s.x} onChange={e=>{P(false);set({...s,x:+e.target.value});F("")}}/></label>
        <div className="flags"><label><input aria-label="Tired springs" type="checkbox" checked={s.tired} onChange={e=>set({...s,tired:e.target.checked})}/> Tired springs</label><label><input aria-label="Slow leg" type="checkbox" checked={s.late} onChange={e=>set({...s,late:e.target.checked})}/> Slow leg</label><label><input aria-label="Desk down" type="checkbox" checked={s.desk} onChange={e=>set({...s,desk:e.target.checked})}/> Desk down</label></div>
        <button className="recheck" disabled={working||!stale} onClick={()=>{setWorking(true);requestAnimationFrame(()=>requestAnimationFrame(()=>{checked(result(s));setWorking(false)}))}}>Check edit</button>
        <dl><dt>Requested range</dt><dd>0–90°</dd>
          <dt>Verified range</dt><dd>{stale?"Unknown (edited)":verifiedRange(a)}</dd>
          <dt>Stop reason</dt><dd>{stale?"Run check again":a.stop==="contact"?"Witnessed overlap":a.stop??"None"}</dd>
          <dt>Independent reader</dt><dd>{stale?"Last receipt is stale":rec.reader.status==="ok"?"Accepted":"Rejected"}</dd>
          <dt>Parked poses</dt><dd>{stale?"Unknown":`${print("bed-clear-end-down")} / ${print("bed-clear-end-stowed")}`}</dd>
          <dt>Contact witness</dt><dd>{stale||!w?"—":`${fmt(w[0])}–${fmt(w[1])}°`}</dd></dl>
        <p className="fine">{stale?"The previous result does not describe this edit.":"The witness is overlap, not first contact. The frame is partitioned into checked boxes; the lampshade is a square shade."}</p>
        <button disabled={working||stale} onClick={copy}>Copy checked JSON</button>
        <span className="fine" aria-live="polite">{fallback}</span>
        <details><summary>View exact checked packet</summary><textarea readOnly aria-label="Checked packet" value={stale?"":packet}/></details>
      </aside></div>
      <section className="card lower"><div className="k">02 / OBJECT REGISTER • SYNTHETIC</div><div className="rows">
        {([
          ["M288","Hand effort • 50–90 N",stale?"not proven":`${expectedForce[0]}–${expectedForce[1]} N · ${expectedForce[1]>90?"short":"met"}`,"Ideal declared residual torque, not a measured spring or safety rating."],
          ["M289","Leg locked before 10°",stale?"not proven":done.proofs.leg.answer.rows[0].status.replace("_"," "),"Declared cam timing only; no linkage closure or holding force."],
          ["M290","Pivot → slide → fold",stale?"not proven":[0,1,2].map(i=>print("book-"+i)).join(" / "),"Rigid carcass, retained shelf contents envelope, and bed against two fixed obstacles. No moving/moving claim."],
          ["M291","Bed / desk interlock",stale?"not proven":done.settings.desk?"Both down · Blocked":"Desk stowed · Clear","Declared exclusion. Overlap checked against a desk support held fixed, not two moving leaves."],
          ["M301","Recline gap ≥ 100 mm",stale?"not proven":"110 mm · met","Declared gap only, not a validated wall-hugger kinematic path."],
          ["M306","Seat lift ≥ 180 mm",stale?"not proven":"190 mm · met","Declared endpoint travel only, not a powered load trial."]
        ]).map(([id,name,value,note])=><article key={id}><span className="k">{id}</span><h3>{name}</h3><b>{value}</b><p className="fine">{note}</p></article>)}
      </div></section>
      <footer className="fine">Moves · Night Works II · coordination study only · not a furniture design or safety sign-off.</footer>
    </main></div>;
}
createRoot(document.getElementById("root")!).render(<MutinyThemeProvider presentation="standalone" initialColorScheme="dark" applyToDocument><App/></MutinyThemeProvider>);
