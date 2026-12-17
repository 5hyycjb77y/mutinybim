// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {createScene} from './scene.mjs';
import {contact,declarative,irisRequest,presets,prove,readGraph} from './model.mjs';

const initial={...presets.catch};
const titles={
 'M171.tip':['Practice hall','Iris tip caps vs. scoreboard'],
 'M167.rails':['Main bowl','Rail leaves: tower clearance and declared skew'],
 'M168.coupon':['Velodrome','Single radial segment vs. fixed mast'],
 'M168.nest':['Velodrome nesting','One moving segment versus the nearest parked elevation band'],
 'M169.folds':['Fan plaza','Membrane radius and cable travel (declared)'],
 'M170.stops':['Entrance hall','Ideal scissor pin angles (declared)'],
 'M172.end':['Entrance side bay','Cushion endpoint open area (declared)'],
};
const verdict={clear:'Clear',blocked:'Blocked',not_proven:'Not proven'};
const ranges=(bands)=>bands?bands.map(a=>a.map(x=>Number(x.toFixed(3))).join(' – ')).join(' / '):'EMPTY prefix';
const clip=new URLSearchParams(location.search).has('clip');
const noMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function verify(raw,f){
 try{
  const pkt=JSON.parse(raw), reqs={'M171.tip':irisRequest(f),...declarative(f)};
  if(pkt.schema!=='moves.toy/183' || pkt.checks.length!==Object.keys(reqs).length || Object.keys(pkt.fixture).length!==Object.keys(f).length ||
    Object.keys(f).some(k=>f[k]!==pkt.fixture[k]))return false;
  return Object.entries(reqs).every(([id,q],i)=>pkt.checks[i]?.key===id&&readGraph(pkt.checks[i].proof,q).status==='ok');
 }catch{return false;}
}
const adapter=createMemoryColorSchemeAdapter('dark');
function App(){
 const [f,setF]=useState(initial),[check,setCheck]=useState(null),[t,setT]=useState(35),[cam,setCam]=useState('iris'),
 [copy,setCopy]=useState(''),[working,setWorking]=useState(false),[playing,setPlaying]=useState(false),[fallback,setFallback]=useState(false);
 const canvas=useRef(null),node=useRef(null),text=useRef(null),renderer=useRef(null), frame=useRef(0),initialRun=useRef(false);
 const theme=useMutinyColorScheme();
 const stale=check&&Object.keys(check.fixture).some(k=>check.fixture[k]!==f[k]);
 const main=check?.results[0], witness=main&&contact(main.w);
 const proofAngle=witness?.pin?.[0]??35;
 const visible=cam==='iris'&&main?.rd.summary.verdict==='blocked'&&!stale&&Math.abs(t-proofAngle)<.6;
 const petalIdx=witness?Number(main.rd.summary.failure?.match(/petal (\d)/)?.[1]??1)-1:0;
 function draw(props={}){
  renderer.current?.draw({where:cam,pose:t,travel:42,couponPose:85,f,
    impact:visible,which:petalIdx,pinLocal:witness?.point,...props});
 }
 function stop(){cancelAnimationFrame(frame.current);frame.current=0;setPlaying(false);}
 function inspect(next=f){
  stop();setWorking(true);setCopy('');
  const results=prove(next);
  const raw=JSON.stringify({schema:'moves.toy/183',fixture:next,checks:results.map(a=>({key:a.key,proof:a.w}))},null,2);
  if(!verify(raw,next))throw Error('Second reader refused the exact packet');
  setCheck({fixture:{...next},raw,results});setWorking(false);
  const hit=contact(results[0].w);if(hit){setT(hit.pin?.[0]??35);setCam('iris');}
  return {raw,hit};
 }
 function play(next=f,target=witness){
  stop();if(noMotion){setCam('iris');setT(target?.pin?.[0]??35);return;}
  setPlaying(true);const start=performance.now(),endAngle=target?.pin?.[0]??70;
  const go=now=>{
   const u=(now-start)/1000, ease=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};
   if(u<3.35)draw({f:next,where:'opening',towards:'opening',pose:0,travel:60*ease(u/3.2),impact:false});
   else if(u<4.20)draw({f:next,where:'opening',towards:'iris',blend:ease((u-3.35)/.85),travel:60,pose:0,impact:false});
   else draw({f:next,where:'iris',towards:'iris',travel:60,pose:endAngle*ease((u-4.20)/2.8),
    impact:Boolean(target)&&u>=7,which:target?.pair??0,pinLocal:target?.point});
   if(u<8.1)frame.current=requestAnimationFrame(go);
   else{setCam('iris');setT(endAngle);stop();}
  };frame.current=requestAnimationFrame(go);
 }
 useEffect(()=>{
  renderer.current=createScene(canvas.current,node.current);
  if(!renderer.current)setFallback(true);
  draw();
  return()=>{cancelAnimationFrame(frame.current);renderer.current?.renderer.dispose();};
 },[]);
 useEffect(()=>{
  if(initialRun.current)return;
  initialRun.current=true;
  const a=inspect(initial);if(clip)play(initial,a.hit);
 },[]);
 useEffect(()=>{ if(!playing)draw(); },[cam,t,f,check,playing]);
 useEffect(()=>{const observer=new ResizeObserver(()=>{if(!playing)draw()});canvas.current&&observer.observe(canvas.current);return()=>observer.disconnect();},[cam,t,f,check,playing]);
 useEffect(()=>{
  window.openRoof183={
   read:()=>stale?null:check?.raw??null,verify:raw=>verify(raw,f),
   setPose:a=>{stop();setCam('iris');setT(a);},
   seek:s=>{stop();const t=Math.max(0,Math.min(8.1,s));frame.current=requestAnimationFrame(()=>draw(
    t<3.35?{where:'opening',towards:'opening',travel:Math.min(60,t/3.2*60),pose:0,impact:false}:
    {where:'iris',towards:'iris',travel:60,pose:proofAngle*Math.max(0,Math.min(1,(t-4.20)/2.8)),impact:!!witness&&t>=7&&!stale}));}
  };
 },[f,check,stale,cam,t,playing]);
 function set(k,v){stop();setCopy('');setF(old=>({...old,[k]:v}));}
 function preset(key){const next={...presets[key]};setF(next);inspect(next);}
 async function copyJSON(){
  if(!check||stale)return;
  try{if(!navigator.clipboard?.writeText)throw Error('no clipboard');await navigator.clipboard.writeText(check.raw);setCopy('Copied exact checked JSON.');}
  catch{text.current.closest('details').open=true;text.current.focus();text.current.select();setCopy('Clipboard unavailable. The checked JSON is selected.');}
 }
 const current=stale?'Stale result':main?verdict[main.rd.summary.verdict]:'Checking…';
 const slider=(k,label,lo,hi,step=1,unit='')=><label className="slider" key={k}><span>{label}<output>{f[k]}{unit}</output></span>
  <input type="range" name={k} value={f[k]} min={lo} max={hi} step={step} onChange={e=>set(k,+e.target.value)}/></label>;
 return <div className="shell" ref={node}>
  <header><div className="word"><MutinyWordmark/><span>BIM / MOVES</span></div>
    <div className="printh"><span>FIELD STUDY 183</span><button onClick={()=>theme.setPreference?.(theme.resolved==='dark'?'light':'dark')} aria-label="Toggle light or dark theme">{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main>
   <h1>The Open Roof</h1><p className="sub">Night Works II <span> / </span> six mechanisms at a synthetic sports campus</p>
   <section className="gallery">
    <div className="stage">
     <canvas ref={canvas} aria-label="Three-dimensional roof study"/>
     {fallback&&<div role="note" className="fallback">3D unavailable here. The solver and independent reader still run below.</div>}
     <div className="cue"><span className="loc">{({iris:'03 / PRACTICE HALL',opening:'01 / MAIN BOWL',coupon:'02 / VELODROME',campus:'00 / CAMPUS'})[cam]}</span><b>{playing?'REEL PLAYING':cam==='iris'?t.toFixed(1)+'°':'CAMERA'}</b></div>
     {visible&&<div className="hit"><strong>WITNESS / TIP 01</strong><small>Not first contact</small></div>}
    </div>
    <div className="direct">
      <div className="lens">{[['opening','Bowl'],['iris','Iris'],['coupon','Mast'],['campus','Campus']].map(([id,label])=><button key={id} aria-pressed={cam===id} onClick={()=>{stop();setCam(id);}}>{label}</button>)}</div>
      <button className="alt" onClick={()=>playing?stop():play(f,stale?null:witness)}>{playing?'Pause reel':'Play reel'}</button>
    </div>
    <label className="slider pose"><span>Iris preview angle <output>{t.toFixed(1)}°</output></span>
     <input name="pose" type="range" min="0" max="70" step=".5" value={t} onChange={e=>{stop();setCam('iris');setT(+e.target.value);}}/></label>
   </section>
   <aside className="control">
    <div className="over">PRIMARY CHECK / M171</div>
    <div className="headline"><h2>Scoreboard clearance</h2><span className={'verdict '+(!stale&&main?.rd.summary.verdict||'')} id="verdict" aria-live="polite">{current}</span></div>
    <p>{stale?'Fixture changed. Recheck before relying on the old receipt.':main?.rd.summary.failure?main.rd.summary.failure+(witness?.pin?' at '+proofAngle.toFixed(1)+'° (witness, not first contact).':'.'):'Eight tip caps against one fixed board; trim, hinge housings and soft shells are outside this check.'}</p>
    <div className="preset">{[['catch','Mid-stroke hit'],['high','Raise the board'],['clear','Lower the board'],['unknown','Missing bounds']].map(([k,label])=><button key={k} onClick={()=>preset(k)}>{label}</button>)}</div>
    {slider('scoreTop','Scoreboard top',3.15,11.75,.05,' m')}
    <label className="switch"><input type="checkbox" checked={f.roofGeometry} onChange={e=>set('roofGeometry',e.target.checked)}/> Board collision bounds loaded</label>
    <div className="figs">
     {[['Requested range','0 – 70°'],['Verified range',stale?'Stale':main?.rd.summary.verified?ranges(main.rd.summary.verified)+'°':main?'EMPTY prefix':'—'],
      ['Stop reason',stale?'Inputs changed':main?.rd.summary.stop==='guard: scoreboard-bounds-present'?'Missing scoreboard bounds':main?.rd.summary.stop??'None'],
      ['Reader result',stale?'Recheck required':check?'Accepted exact JSON':'Pending']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}
    </div>
    <button className="check" onClick={()=>inspect()} disabled={working}>Run all checks</button>
   </aside>
   <section className="secondary">
    <div className="over">FIVE OTHER MECHANISMS</div><h2>What each model can answer</h2>
    <p>The rail skew, membrane and cushion laws are declared inputs, not field predictions. The mast strike is deliberately independent of the iris preset.</p>
    {slider('lagMm','Bogie skew',0,80,1,' mm')}{slider('foldMm','Minimum membrane fold radius',110,205,1,' mm')}
    {slider('deflation','Cushion deflation at stop',0,100,1,'%')}
    {check?.results.slice(1).map(a=><article key={a.key}><h3>{titles[a.key][0]} <small>{a.key.split('.')[0]}</small></h3>
      <p>{titles[a.key][1]} · {stale?'Stale':verdict[a.rd.summary.verdict]}</p>
      {a.detail.rows.map(x=><div key={x.id} className="row"><b>{x.id}</b><span>{x.relation} {x.limit} · {stale?'stale':x.status==='unknown'?'not proven':x.status}{!stale&&x.achieved?' · '+ranges([x.achieved]):''}</span></div>)}
    </article>)}
   </section>
   <section className="receipt"><h2>Reader receipt</h2><p>Each shape and motion is bundled with the witness the independent reader checked. A blocked receipt may have an empty verified prefix; the named pin certifies contact only at that pose.</p>
    <button disabled={!check||stale} onClick={copyJSON}>Copy JSON</button><span role="status"> {copy}</span>
    <details><summary>View and select checked JSON</summary><textarea ref={text} aria-label="Checked JSON" readOnly value={!stale?check?.raw??'':''}/></details>
   </section>
  </main>
  <footer>Synthetic demonstration · no field engineering, structural or installation approval</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={adapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
