// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {createScene} from './scene.mjs';
import {contact,packet,presets,proof,readPacket} from './model.mjs';
const adapter=createMemoryColorSchemeAdapter('dark');
const clip=new URLSearchParams(location.search).has('clip');
const noMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const verdict={clear:'Clear',blocked:'Blocked',not_proven:'Not proven'};
const rel={'>=':'≥','<=':'≤','>':'>'};
const fmt=v=>Number(v.toFixed(3)).toLocaleString('en-US',{maximumFractionDigits:3});
const initial=presets.catch;
const summaries={
 M087:['Mobile scissor','Stacked-platform endpoint only; the checked gap is rail top to duct underside.'],
 M088:['Straight telescopic boom','Ideal fixed 50° boom; no slew, travel or basket projection in the reach limit.'],
 M090:['Vertical personnel mast','Fixed base and centered fitting; rail-top gap evaluated at declared full height.'],
 M086:['Loading table','Ideal horizontal actuator, weight 5 kN, 2.02 m pin span and 72° high stop. No load rating or hardware validation.']
};
function App(){
 const [f,setF]=useState(initial),[res,setRes]=useState(null),[view,setView]=useState('boom'),[angle,setAngle]=useState(35),[playing,setPlaying]=useState(false),[copy,setCopy]=useState(''),[fallback,setFallback]=useState(false);
 const theme=useMutinyColorScheme(), host=useRef(), canvas=useRef(), tx=useRef(), scene=useRef(), raf=useRef(0), once=useRef(false);
 const stale=!!res&&Object.keys(f).some(k=>f[k]!==res.f[k]);
 const main=res?.checks[0]?.r.summary;
 const hit=!stale&&main?.verdict==='blocked'?contact(res.checks[0].w):null;
 const boomAngle=hit?.pin[0]??35;
 function halt(){cancelAnimationFrame(raf.current);raf.current=0;setPlaying(false);}
 function draw(ex={}){
  scene.current?.draw({f,pose:angle,view,impact:!!hit&&Math.abs(boomAngle-angle)<.01,progress:.94,...ex});
 }
 function inspect(next=f){
  halt();setCopy('');
  const checks=proof(next),raw=packet(next,checks);
  if(!readPacket(raw,next))throw Error('The independent reader refused the exact checked JSON.');
  const witness=checks[0].r.summary.verdict==='blocked'?contact(checks[0].w):null;
  setRes({f:{...next},checks,raw});setAngle(witness?.pin[0]??(checks[0].r.summary.verdict==='clear'?70:0));
  return witness;
 }
 const ease=t=>{const v=Math.max(0,Math.min(1,t));return v*v*(3-2*v);};
 function reelAt(t,next,witness,full){
  const contactAngle=witness?.pin[0]??70;
  if(t<2){
   draw({f:next,pose:0,view:'wide',progress:.4+.6*ease(t/2),impact:false});
  }else if(t<5.4||!full){
   draw({f:next,pose:contactAngle*ease((t-2)/2.5),view:'boom',progress:1,impact:!!witness&&t>=4.5});
  }else{
   draw({f:presets.clear,pose:70*ease((t-5.4)/3),view:'detail',progress:1,impact:false});
  }
 }
 function play(next=f,witness=hit,full=false){
  halt();if(noMotion){setView('boom');setAngle(witness?.pin[0]??70);return;}
  setPlaying(true);const start=performance.now();
  const tick=now=>{const t=(now-start)/1e3;reelAt(t,next,witness,full);
   if(t<(full?9.6:6.1)){raf.current=requestAnimationFrame(tick);}
   else if(full){setF({...presets.clear});inspect(presets.clear);setView('detail');}
   else{setView('boom');setAngle(witness?.pin[0]??70);halt();}
  };raf.current=requestAnimationFrame(tick);
 }
 useEffect(()=>{
  scene.current=createScene(canvas.current,host.current);if(!scene.current)setFallback(true);draw();
  if(!once.current){once.current=true;const a=inspect(initial);if(clip)play(initial,a,true);}
  return()=>{cancelAnimationFrame(raf.current);scene.current?.renderer.dispose();};
 },[]);
 useEffect(()=>{if(!playing)draw();},[f,res,view,angle,playing,theme.resolved]);
 useEffect(()=>{const ro=new ResizeObserver(()=>{if(!playing)draw();});ro.observe(canvas.current);return()=>ro.disconnect();},[f,res,view,angle,playing]);
 useEffect(()=>{window.liftYard187={
   read:()=>stale?null:res?.raw??null,verify:s=>readPacket(s,f),
   setPose:a=>{halt();setAngle(a);setView('boom');},
   seek:t=>{halt();const witness=contact(proof(presets.catch)[0].w);raf.current=requestAnimationFrame(()=>reelAt(t,initial,witness,true));}
 };},[f,res,stale,angle,view]);
 const edit=(k,v)=>{halt();setCopy('');setF(old=>({...old,[k]:v}));};
 const preset=k=>{const next={...presets[k]};setF(next);inspect(next);setView('boom');};
 async function copyJSON(){
  if(stale||!res)return;
  try{if(!navigator.clipboard?.writeText)throw Error('no clipboard');await navigator.clipboard.writeText(res.raw);setCopy('Copied exact checked JSON.');}
  catch{tx.current.closest('details').open=true;tx.current.focus();tx.current.select();setCopy('Clipboard unavailable. The checked JSON is selected.');}
 }
 const slider=(k,label,lo,hi,step,unit)=><label className="slider" key={k}><span>{label}<output>{fmt(f[k])} {unit}</output></span><input name={k} type="range" min={lo} max={hi} step={step} value={f[k]} onChange={e=>edit(k,+e.target.value)}/></label>;
 const band=main?.verified?.map(a=>a.map(fmt).join(' – ')+'°').join(' / ');
 return <div className="shell" ref={host}>
  <header><div className="word"><MutinyWordmark/><span>MOVES / NIGHT WORKS III / №187</span></div><div className="printh"><button aria-label="Toggle light or dark theme" onClick={()=>theme.setPreference(theme.resolved==='dark'?'light':'dark')}>{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main><h1>The Lift Yard</h1><p className="sub">Both parked positions clear. The upper boom hits the sprinkler main on the way up.</p>
  <section className="gallery">
   <div className="stage"><canvas ref={canvas} aria-label="3D cutaway of five lifts at a night atrium"/>
    {fallback&&<div className="fallback">3D unavailable. Proof and reader still run.</div>}
    <div className="cue"><span className="loc">ATRIUM / NIGHT FIT-OUT</span><b>{angle.toFixed(1)}°</b></div>
    {hit&&Math.abs(boomAngle-angle)<.01&&!playing&&<div className="hit"><strong>CONTACT WITNESS / {fmt(boomAngle)}°</strong><small>Not first contact</small></div>}
   </div>
   <div className="direct"><div className="lens">
    {[['wide','Yard'],['boom','Boom'],['detail','Close']].map(([id,l])=><button key={id} aria-pressed={id===view} onClick={()=>{halt();setView(id)}}>{l}</button>)}
   </div><button className="alt" onClick={()=>playing?halt():play(f,hit)}>{playing?'Pause reel':'Play pose'}</button></div>
   <div className="preset">{[['catch','Mid-stroke hit'],['clear','Raise main'],['tangent','Grazing'],['unknown','Missing bounds'],['stress','Stress the limits']].map(([k,l])=><button key={k} onClick={()=>preset(k)}>{l}</button>)}</div>
   <label className="slider pose"><span>Preview elevation <output>{angle.toFixed(1)}°</output></span><input aria-label="Preview elevation" name="pose" type="range" min="0" max="70" step=".1" value={angle} onChange={e=>{halt();setAngle(+e.target.value);}}/></label>
  </section>
  <aside className="control"><div className="over">PRIMARY CHECK / M089</div><h2>Upper-boom travel</h2><span id="verdict" aria-live="polite" className={'verdict '+(stale?'':main?.verdict??'')}>{stale?'Stale result':verdict[main?.verdict]??'Checking…'}</span>
   <p>{stale?'Fixture changed. Check again before relying on the receipt.':hit?'The reader confirms overlap at '+fmt(boomAngle)+'° (a witness, not first contact).':main?.verdict==='not_proven'?(f.geometry?'Only the stated prefix cleared. The grazed region remains unverified.':'No obstacle body was supplied. Contact and clearance are unknown.'):'The upper-boom box is clear of this fixed main over the requested range.'}</p>
   <div className="figs">
    {[['Requested range','0 – 70°'],['Verified range',stale?'Stale':band??'EMPTY prefix'],
      ['Stop reason',stale?'Inputs changed':main?.stop?.startsWith('guard')?'Missing sprinkler bounds':main?.stop==='contact'?'Witnessed contact':main?.stop??'None'],
      ['Reader result',stale?'Recheck required':res?'Accepted exact JSON':'Pending']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}
   </div>
   {slider('mainLift','Raise sprinkler main',0,2.8,.05,'m')}
   <label className="switch"><input type="checkbox" checked={f.geometry} onChange={e=>edit('geometry',e.target.checked)}/> Main collision bounds loaded</label>
   <button className="check" onClick={()=>inspect()}>Run all checks</button>
   <p>The check covers only the rigid upper boom against this one main; basket, chassis and other steel are outside scope.</p>
   <button disabled={!res||stale} onClick={copyJSON}>Copy JSON</button><span role="status"> {copy}</span>
   <details><summary>View and select checked JSON</summary><textarea ref={tx} aria-label="Checked JSON" readOnly value={!stale?res?.raw??'':''}/></details>
  </aside>
  <section className="secondary"><div className="over">REQUIREMENT ROWS</div><h2>Five machines, one fit-out</h2>
   <p>Sampled motion is illustration. Apart from the upper-boom sweep, each result checks an explicitly declared endpoint or ideal law only.</p>
   <div className="row-grid">
   {res?.checks.slice(1).map(({key,detail})=><article key={key}><h3>{summaries[key][0]} <small>{key}</small></h3><p>{summaries[key][1]}</p>
    {key==='M087'&&slider('deck','Full platform level',7.4,8.35,.05,'m')}
    {key==='M088'&&slider('telescope','Extension',2,11,.25,'m')}
    {key==='M090'&&slider('mast','Full mast level',8.3,9.25,.05,'m')}
    {key==='M086'&&slider('start','Starting pin angle',9,25,1,'°')}
    {detail.rows.map(x=><div key={x.id} className="row"><b>{x.id}</b><span>{rel[x.relation]} {fmt(x.limit)} · {stale?'stale':x.status==='unknown'?'not proven':x.status}{!stale&&x.achieved?' · '+fmt(x.achieved[0]):''}</span></div>)}
   </article>)}
   </div>
  </section></main><footer>Synthetic coordination study · no on-site lift, structural or installation approval</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={adapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
