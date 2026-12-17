// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {createScene} from './scene.mjs';
import {contact,presets,makeReceipt,verify,descriptions} from './model.mjs';
const themeAdapter=createMemoryColorSchemeAdapter('dark');
const noMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const wantsClip=new URLSearchParams(location.search).has('clip');
const words={clear:'Clear',blocked:'Blocked',not_proven:'Not proven'};
const stopWords={contact:'Strict interior overlap', 'guard: scaffold-tube-exact-bounds':'Exact tube bounds unavailable'};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const r3=x=>Number(x.toFixed(3));
function App(){
 const [f,setF]=useState(presets.catch),[checked,setChecked]=useState(()=>({f:presets.catch,...makeReceipt(presets.catch)})),
 [pose,setPose]=useState(12.875),[view,setView]=useState('detail'),[playing,setPlaying]=useState(false),[clipboard,setClipboard]=useState(''),
 [fallback,setFallback]=useState(false);
 const canvas=useRef(),root=useRef(),renderer=useRef(),frame=useRef(0),area=useRef(),one=useRef(false);
 const theme=useMutinyColorScheme();
 const stale=!same(f,checked.f), a=checked.results[0], verdict=a.rd.summary.verdict, witness=contact(a.witness), h=witness?.pin?.[0];
 const hit=!stale&&h!==undefined&&Math.abs(pose-h)<.025&&view!=='core';
 const draw=(o={})=>renderer.current?.draw({pose,overhang:f.overhang,hit,lens:view,u:pose/30,...o});
 const stop=()=>{cancelAnimationFrame(frame.current);frame.current=0;setPlaying(false);};
 function run(next=f){
  stop();const p=makeReceipt(next);
  if(!verify(p.raw,next))throw Error('Reader refused the exact receipt.');
  setChecked({f:next,...p});setClipboard('');setView('detail');
  setPose(contact(p.results[0].witness)?.pin?.[0]??(p.results[0].rd.summary.verdict==='clear'?30:0));
 }
 const clipHit=checked.f===presets.catch||same(checked.f,presets.catch);
 function renderClip(t){
  if(!stale&&clipHit){
   if(t<1.5)draw({pose:9*t/1.5,lens:'wide',hit:false,u:t/6});
   else if(t<3.6)draw({pose:9+(h-9)*Math.min(1,(t-1.5)/1.35),lens:'detail',hit:t>=2.85,u:.4});
   else if(t<5)draw({pose:h,lens:'detail',hit:false,overhang:200*(5-t)/1.4,u:.4});
   else draw({pose:h+(30-h)*Math.min(1,(t-5)/3),lens:t>6.7?'wide':'detail',hit:false,overhang:0,u:Math.min(1,(t-5)/3)});
  }else draw({pose:(h??30)*Math.min(1,t/3),lens:view,hit:!stale&&h!==undefined&&t>=3,u:Math.min(1,t/3)});
 }
 function play(){
  stop();if(noMotion){setPose(h??30);setView('detail');return;}
  setPlaying(true);const start=performance.now();
  const step=now=>{const t=(now-start)/1000;renderClip(t);
   if(t<8.1)frame.current=requestAnimationFrame(step);
   else{setPose(h??30);setView('detail');stop();}
  };
  frame.current=requestAnimationFrame(step);
 }
 useEffect(()=>{
  renderer.current=createScene(canvas.current,root.current);
  if(!renderer.current)setFallback(true);
  draw();return()=>{cancelAnimationFrame(frame.current);renderer.current?.dispose();};
 },[]);
 useEffect(()=>{if(wantsClip&&!one.current){one.current=true;play();}},[]);
 useEffect(()=>{if(!playing)draw();const ob=new ResizeObserver(()=>!playing&&draw());
  ob.observe(canvas.current);return()=>ob.disconnect();},[pose,view,f,checked,playing,theme.resolved]);
 useEffect(()=>{window.hoistway188={
  read:()=>stale?null:checked.raw,verify:raw=>verify(raw,f),
  seek:t=>{stop();frame.current=requestAnimationFrame(()=>renderClip(Math.max(0,Math.min(8.1,t))));}
 };},[f,checked,stale,pose,view]);
 function edit(key,value){stop();setClipboard('');setF({...f,[key]:value});}
 async function copy() {
  if(stale)return;
  try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(checked.raw);setClipboard('Copied exact checked JSON.');}
  catch{area.current.closest('details').open=true;area.current.focus();area.current.select();setClipboard('Clipboard unavailable. Exact checked JSON selected.');}
 }
 const slider=(id,label,unit,min,max,step)=> <label className="slider"><span>{label}<output>{f[id]} {unit}</output></span>
  <input name={id} type="range" min={min} max={max} step={step} value={f[id]} onChange={e=>edit(id,+e.target.value)}/></label>;
 return <div className="shell" ref={root}>
  <header><div className="word"><MutinyWordmark/><span>MOVES / NIGHT WORKS III / №188</span></div>
   <div className="printh"><span>FIELD STUDY 188</span><button aria-label="Toggle light or dark theme" onClick={()=>theme.setPreference?.(theme.resolved==='dark'?'light':'dark')}>{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main>
   <h1>The Hoistway</h1><p className="sub">The cage clears both landings. A tube left in the mast tie crosses its path halfway up.</p>
   <section className="gallery" aria-label="Three-dimensional hoist study">
    <div className="stage"><canvas ref={canvas} aria-label="Cage and scaffold tube at the mast tie"/>
     {fallback&&<div className="fallback" role="note">3D unavailable. The proof and reader still run.</div>}
     <div className="cue"><span className="loc">{view==='wide'?'01 / BUILDING FACE':view==='core'?'03 / CORE LIFTS':'02 / MAST TIE'}</span><b>{playing?'REEL PLAYING':r3(pose)+' m'}</b></div>
     {hit&&!playing&&<div className="hit"><strong>CAGE / TUBE</strong><small>Witness at {r3(h)} m · not first contact</small></div>}
    </div>
    <div className="direct"><div className="lens">{[['wide','Mast'],['detail','Tie detail'],['core','Core']].map(([k,l])=><button key={k} aria-pressed={view===k} onClick={()=>{stop();setView(k)}}>{l}</button>)}</div>
    <button className="alt" onClick={()=>playing?stop():play()}>{playing?'Pause reel':'Play reel'}</button></div>
    <label className="slider pose"><span>Cage pose<output>{r3(pose)} m</output></span><input type="range" name="pose" min="0" max="30" step=".025" value={pose}
      onChange={e=>{stop();setView('detail');setPose(+e.target.value)}}/></label>
    <div className="preset">{[['catch','Tube in path'],['clear','Tube cut back'],['unknown','Unverified tube'],['thin','Short requirements']].map(([k,l])=><button key={k} onClick={()=>{setF(presets[k]);run(presets[k]);}}>{l}</button>)}</div>
    <div className="scene-note">Cutaway illustrations show the related core lifts at the same site. Only the exact cage and tube pair make the primary motion proof.</div>
   </section>
   <aside className="control">
    <div className="over">PRIMARY CHECK / M077</div>
    <div className="headline"><h2>Cage versus tube</h2><span className={'verdict '+(!stale?verdict:'')} id="verdict" aria-live="polite">{stale?'Stale result':words[verdict]}</span></div>
    <p>{stale?'The fixture changed. Recheck before using the previous receipt.':verdict==='blocked'?('The reader verified contact at '+r3(h)+' m. This is a pose witness, not first contact.'):verdict==='clear'?'The fixed tube box clears the cage over the entire requested range.':'The tube is visible as a sketch, but there is no exact obstacle basis.'}</p>
    {slider('overhang','Projection from tie','mm',0,350,5)}
    <label className="switch"><input type="checkbox" checked={f.bounds} onChange={e=>edit('bounds',e.target.checked)}/> Exact tube bounds available</label>
    <div className="figs">{[['Requested range','0 – 30 m'],['Verified range',stale?'Stale':a.rd.summary.verified?.map(x=>x.map(r3).join(' – ')).join(' / ')?.concat(' m')??'EMPTY prefix'],
     ['Stop reason',stale?'Inputs changed':(stopWords[a.rd.summary.stop]??a.rd.summary.stop??'None')],['Reader result',stale?'Recheck required':'Accepted exact JSON']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    {!stale&&!a.rd.summary.verified&&<p>No initial span was certified. {verdict==='blocked'?'The contact pose is independently verified.':'The unverified fixture cannot certify the stroke.'}</p>}
    <button className="check" onClick={()=>run()}>Run all checks</button>
   </aside>
   <section className="secondary">
    <div className="over">ALL EIGHT MECHANISMS</div><h2>What the model knows</h2>
    <p>Requirement rows below use declared ideal dimensions, pressure, static mass and motion ratios, not results from an installed elevator.</p>
    {slider('casing','Hydraulic casing depth','m',10,12,.1)}{slider('vacuumLoad','Vacuum car and load','kg',135,350,5)}{slider('slowDoor','Slow leaf travel','mm',375,550,25)}
    <div className="grid">{checked.results.map(x=><article key={x.id}><h3>{descriptions[x.id][0]} <small>{x.id}</small></h3>
      <p>{descriptions[x.id][1]}</p>
      {x.id==='M077'&&<div className="row"><b>Cage clears the tube for 0–30 m</b><span>{stale?'stale':({clear:'met',blocked:'short',not_proven:'not proven'})[verdict]}</span></div>}
      {x.detail.rows.map(y=><div className="row" key={y.id}><b>{y.id}</b><span>{y.relation} {r3(y.limit)} · {stale?'stale':y.status==='unknown'?'not proven':y.status}{!stale&&y.status!=='unknown'&&y.achieved?' · '+y.achieved.map(r3).filter((v,i,l)=>!i||v!==l[0]).join('–'):''}</span></div>)}
    </article>)}</div>
   </section>
   <section className="receipt"><h2>Reader receipt</h2><p>The exact JSON includes the chosen fixture, eight requests, witnesses and reader-replayed summaries.</p>
    <button disabled={stale} onClick={copy}>Copy JSON</button><span role="status"> {clipboard}</span>
    <details><summary>View and select checked JSON</summary><textarea aria-label="Checked JSON" ref={area} readOnly value={stale?'':checked.raw}/></details>
   </section>
  </main>
  <footer>Synthetic visualization · no field engineering, rated controls, installation or safety approval.</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={themeAdapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
