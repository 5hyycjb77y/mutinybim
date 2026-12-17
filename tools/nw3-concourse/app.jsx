// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {makeScene} from './scene.mjs';
import {contact,presets,prove,verify} from './model.mjs';
const initial=presets.catch, adapter=createMemoryColorSchemeAdapter('dark');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches, clip=new URLSearchParams(location.search).has('clip');
const verdict={clear:'Clear',blocked:'Blocked',not_proven:'Not proven'};
const titles={M121comb:'Rotor / outer comb clearance reserve',M078:'Escalator · 30° flight',M079:'Pallet walk · 12° ramp',M080:'Moving belt',M120:'Tripod detent',M122:'Swing-wing gateline',M123:'Retractable wide lane',M124:'Drop-arm lane',M119:'Fold-down bollard'};
const sub={M121comb:'All three wings against a fixed comb coupon enlarged by 20 mm; other cage details excluded.',M078:'Rigid 1 m steps in a 1007 mm skirt gap. Beam section measured at the highest step below it; no chain sag.',M079:'Rigid 400 mm pitch and declared 5 m transition radius; no tooth engagement or pallet flex solved.',M080:'Equal 350 mm drums, 30 m centres; declared take-up band, no traction or slip prediction.',M120:'Ideal indexing stop. Spring-force hold from census is not rederived here.',M122:'Full-open coupon only. Not a crossing or operating safety check.',M123:'Two parked wings each retract 450 mm; open coordinate check only.',M124:'Ideal rotating arm against floor and one fixed adjacent cabinet.',M119:'45 mm folded stop with explicit end support; loads and locking excluded.'};
const fmt=n=>Number(n.toFixed(3));
function App(){
 const [f,setFixture]=useState(initial),[checked,setChecked]=useState(null),[pose,setPose]=useState(60),[cam,setCam]=useState('rotor'),[play,setPlay]=useState(false),[stage,setStage]=useState(''),[notice,setNotice]=useState(''),[fallback,setFallback]=useState(false);
 const theme=useMutinyColorScheme(), cv=useRef(null), shell=useRef(null), text=useRef(null), frame=useRef(0), renderer=useRef(null), did=useRef(false), current=useRef(null);
 const stale=Boolean(checked)&&Object.keys(f).some(k=>f[k]!==checked.fixture[k]);
 const main=checked?.results[0], summary=main?.rd.summary, hit=main&&contact(main.w), pin=hit?.pin?.[0]??60;
 const shownHit=!stale&&summary?.verdict==='blocked'&&Math.abs(pose-pin)<.3&&cam!=='hall';
 const shown=stale?'Stale result':summary?verdict[summary.verdict]:'Checking…';
 current.current={f,pose,cam,phase:pose/30,hit:shownHit};
 function stop(){cancelAnimationFrame(frame.current);frame.current=0;setPlay(false);setStage('');}
 function redraw(){renderer.current?.draw(current.current);}
 function run(next=f){
  stop();setNotice('');const data=prove(next);setChecked({fixture:{...next},...data});
  const q=contact(data.results[0].w);if(q){setPose(q.pin[0]);setCam('rotor');}
  return data;
 }
 function set(k,v){stop();setNotice('');setFixture(o=>({...o,[k]:v}));}
 function preset(key){const next=presets[key];setFixture(next);run(next);}
 function frameAt(t,fixture,cut,withRepair=false){
  if(t<1.4)return {cam:'hall',f:fixture,pose:0,phase:t,hit:false,stage:'01 / THE EMPTY CONCOURSE'};
  if(t<4.8){const a=Math.min(cut,(t-1.4)/2.1*cut);return {cam:'rotor',f:fixture,pose:a,phase:t,hit:a===cut&&withRepair,flare:Math.max(0,1-Math.abs(t-3.67)*1.2),stage:a===cut&&withRepair?'02 / WITNESSED CONTACT':'02 / ONE INDEX'};}
  return {cam:'rotor',f:withRepair?presets.clear:fixture,pose:Math.min(120,(t-4.8)/2.3*120),phase:t,hit:false,stage:'03 / '+(withRepair?'BRACKET MOVED OUT':'REPLAY')};
 }
 function go(fixture=f, key=stale?null:hit){
   stop();if(reduced){setCam('rotor');setPose(key?.pin?.[0]??120);return;}
   const start=performance.now(),cut=key?.pin?.[0]??120;
   setPlay(true);
   let memo='';
   function tick(now){
    const t=(now-start)/1000;
    const a=frameAt(t,fixture,cut,!!key);
    renderer.current?.draw(a);
    if(a.stage!==memo){memo=a.stage;setStage(memo);}
    if(t<7.9)frame.current=requestAnimationFrame(tick);
    else{setCam('rotor');setPose(cut);stop();}
   }
   frame.current=requestAnimationFrame(tick);
 }
 useEffect(()=>{
  renderer.current=makeScene(cv.current,shell.current);
  if(!renderer.current)setFallback(true);
  redraw();
  const obs=new ResizeObserver(()=>{if(!frame.current)redraw();});obs.observe(cv.current);
  return()=>{obs.disconnect();cancelAnimationFrame(frame.current);renderer.current?.dispose();};
 },[]);
 useEffect(()=>{if(!did.current){did.current=true;const result=run(initial);if(clip)go(initial,contact(result.results[0].w));}},[]);
 useEffect(()=>{if(!frame.current)redraw();},[pose,cam,f,checked,theme.resolved,play]);
 useEffect(()=>{window.concourse189={read:()=>stale?null:checked?.raw??null,verify:raw=>verify(raw,f),setPose:x=>{stop();setPose(x);},
  seek:t=>{stop();renderer.current?.draw(frameAt(t,initial,60,true));}};},[checked,f,stale]);
 async function copy(){
  if(stale||!checked)return;
  try{if(!navigator.clipboard?.writeText)throw Error('no clipboard');await navigator.clipboard.writeText(checked.raw);setNotice('Copied exact checked JSON.');}
  catch{text.current.closest('details').open=true;text.current.focus();text.current.select();setNotice('Clipboard unavailable. The checked JSON is selected.');}
 }
 const slider=(k,n,lo,hi,s=1,unit='mm')=><label className="slider"><span>{n}<output>{f[k]} {unit}</output></span><input name={k} type="range" min={lo} max={hi} step={s} value={f[k]} onChange={e=>set(k,+e.target.value)}/></label>;
 const summaryValues=[['Requested range','0 – 120°'],['Verified range',stale?'Stale':summary?.verified?summary.verified[0].map(fmt).join(' – ')+'°':'EMPTY prefix'],
 ['Stop reason',stale?'Inputs changed':summary?.stop==='contact'?'Pinned contact':summary?.stop?.startsWith('guard:')?'Exact bracket bounds missing':summary?.stop??'None'],
 ['Reader result',stale?'Recheck required':checked?'Accepted exact JSON':'Pending']];
 return <div className="shell" ref={shell}>
  <header><div className="word"><MutinyWordmark/><span>MOVES / NIGHT WORKS III / №189</span></div><div className="printh"><button onClick={()=>theme.setPreference?.(theme.resolved==='dark'?'light':'dark')} aria-label="Toggle light or dark theme">{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main>
   <h1>The Concourse</h1><p className="sub">After the last train, the rotor clears both stops and catches a fixed light bracket halfway through its index.</p>
   <section className="gallery">
    <div className="stage">
     <canvas ref={cv} aria-label="3D synthetic concourse and rotor wing"/>
     {fallback&&<div className="fallback" role="note">3D is unavailable. Use the independent proof beside it.</div>}
     <div className="cue"><span className="loc">{stage||({hall:'01 / TRANSFER HALL',rotor:'02 / ROTOR WING',plan:'03 / PLAN SECTION'})[cam]}</span><b>{play?'REEL':pose.toFixed(1)+'°'}</b></div>
     {shownHit&&!play&&<div className="hit"><strong>CONTACT PIN / {pin}°</strong><small>Witness, not first contact</small></div>}
    </div>
    <div className="direct">
     <div className="preset">{[['catch','Mid-index hit'],['clear','Move bracket out'],['unknown','Missing bracket bounds'],['low','Low beam']].map(([key,name])=><button key={key} onClick={()=>preset(key)} aria-pressed={!stale&&Object.keys(f).every(k=>f[k]===presets[key][k])}>{name}</button>)}</div>
    </div>
    <div className="direct"><div className="lens">{[['rotor','Rotor'],['hall','Hall'],['plan','Plan']].map(([k,n])=><button key={k} aria-pressed={cam===k} onClick={()=>{stop();setCam(k);}}>{n}</button>)}</div><button className="alt" onClick={()=>play?stop():go()}>{play?'Pause reel':'Play reel'}</button></div>
    <label className="slider pose"><span>Preview angle <output>{pose.toFixed(1)}°</output></span><input name="pose" type="range" min="0" max="120" step=".5" value={pose} onChange={e=>{stop();setPose(+e.target.value);}}/></label>
   </section>
   <aside className="control">
    <div className="over">M121 / ROTOR WINGS × FIXED LIGHT BRACKET</div>
    <div className="headline"><h2>One 120° index</h2><span className={'verdict '+(!stale?summary?.verdict??'':'')} id="verdict" aria-live="polite">{shown}</span></div>
    <p>{stale?'Fixture changed. Recheck before relying on the prior receipt.':hit?`Wing 1 overlaps the bracket at a checked ${pin}° pin. The accepted Clear prefix stops before that pose.`:summary?.verdict==='clear'?'All three rigid wings clear the fixed bracket throughout the requested index.':'No exact bracket body: a proxy is not proof of Clear or Blocked.'}</p>
    {slider('radiusMm','Bracket radius',575,1100,5)}
    <label className="switch"><input type="checkbox" checked={f.actual} onChange={e=>set('actual',e.target.checked)}/> Exact bracket bounds available</label>
    <div className="figs">{summaryValues.map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    <button className="check" onClick={()=>run()}>Run all checks</button>
    <div className="copy"><button disabled={!checked||stale} onClick={copy}>Copy JSON</button><span role="status"> {notice}</span></div>
    <details><summary>View and select checked JSON</summary><textarea ref={text} aria-label="Checked JSON" readOnly value={stale?'':checked?.raw??''}/></details>
   </aside>
   <section className="secondary">
    <div className="over">REQUIREMENT ROWS / SYNTHETIC ONLY</div><h2>From transfer bank to street</h2>
    <p>The rotor receipt covers only the named collision pairings. Declared limits and illustrative trim do not constitute installed equipment or access-system approval.</p>
    {slider('beamMm','Headroom beneath transfer beam',1900,2800,10)}
    <div className="rows">{checked?.results.slice(1).map(a=><article key={a.key}><h3>{titles[a.key]} <small>{a.key.slice(0,4)}</small></h3><p>{sub[a.key]}</p>
     {a.detail.rows.length?a.detail.rows.map(x=><div key={x.id} className="row"><b>{x.id}</b><span>{x.relation==='>='?'≥':x.relation==='<='?'≤':x.relation} {x.limit} · {stale?'stale':x.status==='unknown'?'not proven · unknown':x.status}{!stale&&x.status!=='unknown'&&x.achieved?' · '+x.achieved.map(fmt).join(' – '):''}</span></div>):
      <div className="row"><b>Fixed-obstacle sweep</b><span>{stale?'stale':a.rd.summary.verdict==='clear'?'met':a.rd.summary.verdict==='blocked'?'short':'not proven'}</span></div>}
    </article>)}</div>
   </section>
  </main>
  <footer>Synthetic motion study · no physical equipment, field installation, life-safety or compliance claim.</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={adapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
