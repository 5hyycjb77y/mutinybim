// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {createScene} from './scene.mjs';
import {contact,presets,prove,packet,verify} from './model.mjs';
const names={catch:'Mid-turn strike',clear:'Inset planter',unknown:'Missing bounds'};
const staticRows={
 'M182.drive':['M182 · Ring drive and radial joint','Declared no-slip drive; 8.5 m effective radius, 53.407075 m per hour. The 500 mm joint is between ideal concentric circles.'],
 'M183.fin':['M183 · Sliding sun-screen','One screen passes one fixed fin. Reserve applies over the 3 m stroke; 3 m opening in a declared 6 m bay.'],
 'M186.moat':['M186 · Bearing capacity','Declaration only: ±400 mm fits in the ±450 mm moat. A full coupled plate slide with yaw is not proven here.'],
};
const clip=new URLSearchParams(location.search).has('clip');
const noMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const words={blocked:'Blocked',clear:'Clear',not_proven:'Not proven'};
const limit={'<=':'≤','>=':'≥','>':'>'};
const fmt=n=>Number(n.toFixed(6)).toString();
const bands=x=>x?x.map(r=>r.map(fmt).join(' to ')).join(' / ')+'°':'EMPTY prefix';
const adapter=createMemoryColorSchemeAdapter('dark');
const initial={...presets.catch};
const build=f=>{const proof=prove(f),raw=packet(f,proof);if(!verify(raw,f))throw Error('Reader rejected packet');return {f,proof,raw};};
function App(){
 const [f,S]=useState(initial),[r,R]=useState(()=>build(initial)),[pose,P]=useState(15),[cam,C]=useState('planter'),
  [fallback,F]=useState(false),[playing,A]=useState(false),[status,T]=useState('');
 const node=useRef(null), canvas=useRef(null), scene=useRef(null), area=useRef(null), reelCaption=useRef(null), frame=useRef(0), didClip=useRef(false);
 const theme=useMutinyColorScheme(), stale=Object.keys(f).some(k=>f[k]!==r.f[k]);
 const proof=r.proof.results[0], sum=proof.rd.summary;
 const hit=!stale&&sum.verdict==='blocked'?contact(proof.w):null;
 const witness=hit?.pin[0];
 const onHit=Number.isFinite(witness)&&Math.abs(witness-pose)<1e-6;
 const stop=()=>{cancelAnimationFrame(frame.current);frame.current=0;A(false);};
 const set=(k,v)=>{stop();T('');S({...f,[k]:v});};
 const run=(next=f)=>{stop();T('');const r=build(next);R(r);const w=r.proof.results[0];P(w.rd.summary.verdict==='blocked'?contact(w.w)?.pin?.[0]??15:15);};
 const preset=k=>{const next={...presets[k]};S(next);run(next);};
 function draw(opts={}){scene.current?.draw({f,pose,cam,hit:onHit,...opts});if(reelCaption.current)reelCaption.current.textContent=opts.caption??"";}
 function reelFrame(u,scope=f,which=witness){
  const e=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
  const bad=Number.isFinite(which), w=which??30;
  if(u<1.2){draw({f:scope,caption:'01 / PARKED CLEAR',pose:0,cam:'overview',towards:'planter',blend:e(u/1.2),hit:false});return;}
  if(u<4.3){draw({f:scope,caption:u>=3.5&&bad?'02 / WITNESS AT '+fmt(w)+'°':'02 / SWEEP',pose:w*e((u-1.2)/2.3),cam:'planter',hit:bad&&u>=3.5,pulse:Math.max(0,1-Math.abs(u-3.57)*8)});return;}
  if(bad){
    draw({f:{...scope,radiusMm:13300},caption:'03 / '+(scope.radiusMm-13300)+' MM INSET · CLEAR',pose:30*e((u-4.3)/2),cam:'planter',towards:'overview',blend:e((u-5)/1.5),hit:false});
  }else draw({f:scope,pose:w,cam:'planter',towards:'overview',blend:e((u-4.3)/1.8),hit:false});
 }
 function play(){
  stop();if(noMotion){P(witness??15);C('planter');return;}
  A(true);const start=performance.now();
  const tick=now=>{const t=(now-start)/1000;reelFrame(t);if(t<6.6)frame.current=requestAnimationFrame(tick);else {stop();P(witness??30);C('planter');}};
  frame.current=requestAnimationFrame(tick);
 }
 useEffect(()=>{
  scene.current=createScene(canvas.current,node.current);F(!scene.current);draw();
  return ()=>{scene.current?.renderer.dispose();cancelAnimationFrame(frame.current);};
 },[]);
 useEffect(()=>{if(!playing)draw();},[f,pose,cam,r,playing]);
 useEffect(()=>{const ob=new ResizeObserver(()=>{if(!playing)draw()});ob.observe(canvas.current);return()=>ob.disconnect();},[f,pose,cam,r,playing]);
 useEffect(()=>{if(clip&&!didClip.current){didClip.current=true;play();}},[]);
 useEffect(()=>{
  window.skyRing190={read:()=>stale?null:r.raw,verify:raw=>verify(raw,f),
   setPose:n=>{stop();C('planter');P(n);},
   seek:s=>{stop();frame.current=requestAnimationFrame(()=>{frame.current=requestAnimationFrame(()=>reelFrame(s));});}};
 },[f,r,pose,cam,stale]);
 async function copy(){
  if(stale)return;
  try{await navigator.clipboard.writeText(r.raw);T('Copied exact checked JSON.');}
  catch{area.current.closest('details').open=true;area.current.focus();area.current.select();T('The exact checked JSON is selected.');}
 }
 const slider=(k,label,min,max,step,unit)=><label className="slider"><span>{label}<output>{f[k]}{unit}</output></span><input name={k} type="range" min={min} max={max} step={step} value={f[k]} onChange={e=>set(k,+e.target.value)}/></label>;
 return <div className="shell" ref={node}>
  <header><div className="word"><MutinyWordmark/><span>BIM / MOVES</span></div><div className="printh"><span>FIELD STUDY 190</span><button aria-label="Toggle light or dark theme" onClick={()=>theme.setPreference?.(theme.resolved==='dark'?'light':'dark')}>{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main>
   <div className="crumb">MOVES / NIGHT WORKS III / №190</div><h1>The Sky Ring</h1>
   <p className="sub">Both parked poses clear. Halfway around, the planter meets the column.</p>
   <section className="gallery" aria-label="Interactive night rooftop">
    <div className="stage"><canvas ref={canvas} aria-label="Three-dimensional rooftop, revolving floor and moving sun-screens"/>
     <div className="reel-caption" ref={reelCaption}/><div className="cue"><span className="loc">ROOF TEST / {cam==='planter'?'COLUMN 01':cam==='facade'?'SKIN':'SKYLINE'}</span><b>{playing?'REEL':pose.toFixed(1)+'°'}</b></div>
     {!playing&&onHit&&<div className="hit"><strong>WITNESS / COLUMN 01</strong><small>Strict contact, not first touch</small></div>}
     {fallback&&<div role="note" className="fallback">3D unavailable. Proof and reader still run.</div>}
    </div>
    <div className="direct"><div className="lens">{Object.entries({overview:'Rooftop',planter:'Strike',facade:'Façade'}).map(([key,name])=><button key={key} aria-pressed={cam===key} onClick={()=>{stop();C(key);}}>{name}</button>)}</div><button className="alt" onClick={()=>playing?stop():play()}>{playing?'Pause reel':'Play reel'}</button></div>
    <div className="preset">{Object.entries(names).map(([key,name])=><button key={key} aria-pressed={Object.keys(f).every(k=>f[k]===presets[key][k])} onClick={()=>preset(key)}>{name}</button>)}</div>
    <label className="slider pose"><span>Preview angle <output>{pose.toFixed(2)}°</output></span><input type="range" name="pose" min="0" max="30" step=".05" value={pose} onChange={e=>{stop();P(+e.target.value);}}/></label>
    <div className="scope">ONE SOLID PLANTER / ONE FIXED COLUMN · OTHER OBJECTS ILLUSTRATIVE</div>
   </section>
   <aside className="control">
    <div className="over">PROOF RECEIPT / M182</div>
    <div className="headline"><h2>Planter vs column</h2><span aria-live="polite" id="verdict" className={'verdict '+(!stale?sum.verdict:'')}>{stale?'Stale result':words[sum.verdict]}</span></div>
    <p>{stale?'Fixture changed. Recheck before relying on this receipt.':hit?'Planter and column share a strict witness at '+fmt(witness)+'°. This is not first contact.':sum.verdict==='clear'?'Selected planter and column stay separated for the full requested turn.':'Exact collision bounds are missing. The illustrative column remains visible.'}</p>
    {slider('radiusMm','Planter centre radius',13100,13700,5,' mm')}
    <label className="switch"><input type="checkbox" checked={f.exact} onChange={e=>set('exact',e.target.checked)}/> Exact column bounds</label>
    <div className="figs">{[
     ['Requested range','0 to 30°'],['Verified range',stale?'Stale':bands(sum.verified)],
     ['Stop reason',stale?'Inputs changed':sum.stop==='guard: column-bounds-present'?'Missing column bounds':sum.stop??'None'],
     ['Reader result',stale?'Recheck required':'Accepted exact JSON']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    {!stale&&!sum.verified&&<p>The reader accepts the EMPTY prefix. No continuous cleared travel is claimed.</p>}
    <button className="check" onClick={()=>run()}>Run all checks</button>
    <div className="receipt"><details><summary>Exact checked packet</summary><textarea aria-label="Checked JSON" ref={area} readOnly value={stale?'':r.raw}/></details>
    <button disabled={stale} onClick={copy}>Copy JSON</button><p role="status">{status}</p></div>
   </aside>
   <section className="secondary">
    <div className="over">REQUIREMENTS / SCOPE BY COUPON</div><h2>What the models can answer</h2>
    <p>Values are fixture inputs or proof bounds, not predictions of wear, occupancy, structure or wind.</p>
    <div className="rows">
    {r.proof.results.slice(1).map(({key,detail,rd})=><article key={key}><h3>{staticRows[key][0]}</h3><p>{staticRows[key][1]}</p>
     {key==='M183.fin'&&slider('finMm','Fin projection',200,470,5,' mm')}
     {detail.rows.map(i=><div className="row" key={i.id}><b>{i.id}</b><span>{limit[i.relation]??i.relation} {i.limit} · {stale?'stale':i.status==='unknown'?'not proven':i.status}
       {!stale&&i.status!=='unknown'&&i.achieved?' · '+i.achieved.map(fmt).join(' to '):''}</span></div>)}
     {key==='M183.fin'&&<div className="row"><b>50 mm full-travel reserve</b><span>{stale?'stale':rd.summary.verdict==='clear'?'met':rd.summary.verdict==='blocked'?'short':'not proven'}</span></div>}
    </article>)}
    <article><h3>M184 · Miura façade module</h3><p>One ideal zero-thickness vertex, positive branch from 1°; exact-flat excluded as singular. Full-module clash is not proven.</p>
     {slider('foldDeg','Final fold angle',5,19,1,'°')}
     <div className="row"><b>Fold depth</b><span>≤ 0.3 m · {stale?'stale':r.proof.fold.row.status.replace('_',' ')}</span></div>
     <div className="row"><b>Adjacent module clash</b><span>not proven · moving against moving</span></div>
    </article>
    </div>
   </section>
  </main>
  <footer>Synthetic rooftop · geometric motion proof only · no installation, design, or field approval</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={adapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
