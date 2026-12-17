// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {createScene} from './scene.mjs';
import {contact,packet,presets,proof,readPacket,range,dock,chuteBox,measures,axleLoads,designParams,yd3,simulatedGate,travelLatch} from './model.mjs';
import {beats,duration,frame} from './reel.mjs';
import vol from './volume-data.json';
const adapter=createMemoryColorSchemeAdapter('dark');
const url=new URLSearchParams(location.search),autoClip=url.has('clip'),clean=url.has('clean');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const verdict={clear:'Clear',blocked:'Blocked',not_proven:'Not proven'};
const fmt=(v,n=2)=>v.toLocaleString('en-US',{maximumFractionDigits:n});
const angle=v=>fmt(v,3)+'°';
const titles={flip:'Booster vs. chute', 'park-deployed':'Parked down vs. chute','park-stowed':'Parked up vs. chute',
 'hopper-lip':'Booster vs. hopper and lip','keeper-window':'Entire travel-keeper window',
 'dock-yaw':'01 · Turn aft bearing','dock-slide':'02 · Draw carrier into cradle','extension-first':'First extension vs. ladder','extension-second':'Second extension vs. ladder'};
const rows={
 'hopper-lip':'80–100° above horizontal, including the upper parked pose. Synthetic fixed hopper and lip boxes only.',
 'keeper-window':'−1.190 to −1.110 m main-chute centre X, conservatively enclosed in one wider box.',
 'dock-yaw':'Nominal full 0–180° turn at the aft stop, using the folded 1.80 m box and six declared stationary obstacles.',
 'dock-slide':'Nominal full 750 mm stroke at fixed 180° yaw. The same six boxes are stationary; guide and pin interfaces are excluded.',
 'extension-first':'180° about the first outlet pin, yaw locked straight back.',
 'extension-second':'180° about the second pin, with the first leaf already extended.'
};
const styles=[
 ['catch','Chute out'],['clear','Travel stow'],['unknown','Missing bounds'],['short','Slow drive · full load']
];
const aci='https://www.concrete.org/frequentlyaskedquestions.aspx?faqid=770';
const same=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]);
const grade=(bool)=>bool?'met':'short';
function App(){
 const [f,setF]=useState(presets.catch),[r,setR]=useState(null),[pose,setPose]=useState(46),[sceneMode,setSceneMode]=useState('yard'),
  [clip,setClip]=useState(autoClip),[playing,setPlaying]=useState(false),[renderShot,setShot]=useState(null),[fallback,setFallback]=useState(false),
  [status,setStatus]=useState(''),[brake,setBrake]=useState(true),[keeper,setKeeper]=useState(false),[moving,setMoving]=useState(false),[drumMode,setDrumMode]=useState('charge'),
  [gate,setGate]=useState(''),[revolutions,setRev]=useState(0),[overlays,setOverlays]=useState(false);
 const theme=useMutinyColorScheme(),host=useRef(),canvas=useRef(),scene=useRef(),tx=useRef(),last=useRef(),raf=useRef(0),simRaf=useRef(0),once=useRef(false);
 const stale=!!r&&!same(f,r.fixture), main=r?.answers[0]?.summary, hit=!stale&&main?.verdict==='blocked'?contact(r.answers[0].witness):null;
 const current=renderShot?.beat??null;
 const dockKey=renderShot?.dockStep==='yaw'?'dock-yaw':renderShot?.dockStep==='slide'?'dock-slide':null;
 const dockCertificate=r?.answers.find(a=>a.key===dockKey)?.summary;
 const stageCaption=renderShot?.dockStep==='yaw'?angle(renderShot.chute)+' / 180°':
  renderShot?.dockStep==='slide'?fmt(renderShot.cradle*dock.stroke*1000,0)+' / 750 mm':
  renderShot?.dockStep==='latch'?(renderShot.keeper>=.999?'Pin shown seated':'Pin shown raised'):null;
 function study(ex={}){
  return {f,view:sceneMode,t:14,boost:pose,chute:f.mode==='stowed'?180:0,stowed:f.mode==='stowed',cut:sceneMode==='drum',
   fill:.59,spin:.36,unfold:0,hit:!!hit&&Math.abs(hit.pin[0]-pose)<.003&&sceneMode==='catch',mark:hit?.point,overlays,...ex};
 }
 function draw(x){last.current=x;scene.current?.draw(x);}
 function halt(){cancelAnimationFrame(raf.current);raf.current=0;setPlaying(false);}
 function check(next=f){
  halt();setShot(null);setStatus('');setGate('');
  const answers=proof(next),raw=packet(next,answers);if(!readPacket(raw,next))throw Error('Independent reader refused checked JSON');
  setR({fixture:{...next},answers,raw});
  const witness=contact(answers[0].witness);
  setPose(witness?.pin[0]??(answers[0].summary.verdict==='clear'?100:-8));return witness;
 }
 const preview=(t)=>{const d=frame(t);last.current=d;draw(d);setShot(d);return d;};
 function play(){
  halt();setClip(true);
  if(reduced){preview(26.3);return;}
  setPlaying(true);const start=performance.now();let lastUpdate=-1;
  const tick=now=>{
   const t=Math.min(duration,(now-start)/1000);
   const d=frame(t);draw(d);
   const i=Math.round(t*8);if(i!==lastUpdate){setShot(d);lastUpdate=i;}
   if(t<duration)raf.current=requestAnimationFrame(tick);else halt();
  };raf.current=requestAnimationFrame(tick);
 }
 function replayFrame(t){halt();setClip(true);return preview(t);}
 function preset(k){const n={...presets[k]};setKeeper(n.mode==='stowed');setF(n);setClip(false);check(n);setSceneMode('catch');}
 function edit(k,value){
  cancelAnimationFrame(simRaf.current);setMoving(false);halt();setShot(null);setStatus('');setGate('');
  setF({...f,[k]:value});
 }
 function simulation(request){
  const g=simulatedGate({f,answers:r?.answers,stale,brake,keeper,moving,request});setGate(g);
  if(request==='boost'&&g==='Allowed in simulation'){
   setClip(false);setShot(null);setSceneMode('catch');setPose(-8);
   if(reduced){setPose(100);return;}
   setMoving(true);const start=performance.now();
   const tick=now=>{const t=Math.min(1,(now-start)/1850);setPose(-8+108*t*t*(3-2*t));if(t<1)simRaf.current=requestAnimationFrame(tick);else setMoving(false);};simRaf.current=requestAnimationFrame(tick);
  }
 }
 useEffect(()=>{
  scene.current=createScene(canvas.current,host.current);if(!scene.current)setFallback(true);
  if(!once.current){once.current=true;check(presets.catch);if(autoClip)play();else draw(study());}
  return()=>{cancelAnimationFrame(raf.current);cancelAnimationFrame(simRaf.current);scene.current?.dispose();};
 },[]);
 useEffect(()=>{if(!playing)draw(clip&&renderShot?renderShot:study());},[r,f,pose,playing,sceneMode,theme.resolved,clip,renderShot,overlays]);
 useEffect(()=>{const ro=new ResizeObserver(()=>{if(last.current)draw(last.current);});ro.observe(canvas.current);return()=>ro.disconnect();},[]);
 useEffect(()=>{
   window.elevenYards192={read:()=>stale?null:r?.raw??null,verify:s=>readPacket(s,f),
    seek:time=>replayFrame(time),frame:time=>frame(time),exit:()=>{halt();setClip(false);},setPose:a=>{halt();setClip(false);setPose(a);setSceneMode('catch');},
    chute:()=>scene.current?.chute(),verification:()=>stale?null:r?.answers.map(({key,summary})=>[key,summary])};
 },[f,r,stale,pose,clip]);
 const s=measures(f), mixOk=s.mixRPM>=12&&s.mixRPM<=18, slowOk=s.agitateRPM>=2&&s.agitateRPM<=4;
 const low=vol.fine.extrema[0],high=vol.fine.extrema[1],diam=vol.closed;
 const section=(view)=>{halt();setClip(false);setShot(null);setSceneMode(view);};
 const some=main?.verified?.map(pair=>pair.map(angle).join(' to ')).join(' / ')??'EMPTY prefix';
 const slider=(k,name,lo,hi,step,unit)=> <label className="slider"><span>{name}<output>{fmt(f[k],3)} {unit}</output></span><input type="range" name={k} min={lo} max={hi} step={step} value={f[k]} onChange={e=>edit(k,+e.target.value)}/></label>;
 function toggleMode(next){
   if(next==='mix'&&!mixOk){setGate('Refused · declared drive cannot reach the mixing band');return;}
   if(next==='agitate'&&!slowOk){setGate('Refused · below declared agitation band');return;}
   setDrumMode(next);setGate('Selected demo drum mode: '+next);
   if(next==='charge')setRev(0);
   if(next==='mix')setRev(f.turns); // Count a compressed illustrative batch, not real time.
 }
 async function copy(){
  if(stale||!r)return;
  try{if(!navigator.clipboard?.writeText)throw Error('No clipboard');await navigator.clipboard.writeText(r.raw);setStatus('Copied the exact checked JSON.');}
  catch{tx.current.closest('details').open=true;tx.current.focus();tx.current.select();setStatus('Clipboard unavailable. The exact checked JSON is selected.');}
 }
 return <div className={'shell'+(clip?' is-clip':'')+(clean?' clean-clip':'')} ref={host}>
  <header><div className="word"><MutinyWordmark/><span>MOVES <i>/</i> MASTERPIECE <i>/</i> №192</span></div><div className="printh"><button onClick={()=>theme.setPreference(theme.resolved==='dark'?'light':'dark')}>{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main>
   <div className="intro"><div className="over">BATCH 02 <span> / </span> NIGHT POUR</div><h1>Eleven Yards</h1><p className="sub">Both parked poses clear. On the way up, the booster axle meets the chute.</p></div>
   <section className="gallery" aria-label="Machine and reel">
    <div className="stage"><canvas ref={canvas} aria-label="3D synthetic ready-mix mixer during a night pour"/>
     {fallback&&<div className="fallback">3D unavailable. The checks and exact receipt still work.</div>}
     <div className="cue"><span className="loc">{clip?(current?.id==='catch'?'GHOST REHEARSAL':'NIGHT POUR'):'MACHINE STUDY'}</span><b>{clip?current?.title??'Charge':sceneMode==='mud'?'Moulded rubber apron':angle(pose)}</b></div>
     {clip&&renderShot&&<div className="shot-sub"><b>{current.title}</b><span>{current.note}</span></div>}
     {clip&&stageCaption&&<div className="dock-meter" aria-label="Docking stage readout">
      <b>{stageCaption}</b><span>{dockKey?(stale?'Bench receipt stale':dockCertificate?.verdict==='clear'?'Nominal bounds · Clear':'No accepted bench proof'):'Illustrative keeper'}</span></div>}
     {((!clip&&sceneMode==='catch'&&hit&&Math.abs(pose-hit.pin[0])<.003)||(clip&&renderShot?.hit))&&<div className="hit"><strong>ENVELOPE CONTACT / {angle(clip?46:hit.pin[0])}</strong><small>Strict witness, not first contact</small></div>}
     {clip&&renderShot&&<div className="clock"><span>{fmt(renderShot.speed,2)} rpm</span><strong>{renderShot.revolutions}<small> turns</small></strong></div>}
    </div>
    <div className="direct">
     <div className="lens">{[['yard','Full truck'],['drum','Drum section'],['catch','Booster'],['mud','Mudflap']].map(([id,l])=><button key={id} aria-pressed={!clip&&sceneMode===id} onClick={()=>section(id)}>{l}</button>)}</div>
     <button className="alt" onClick={()=>playing?halt():play()}>{playing?'Pause reel':'Play full reel'}</button>
    </div>
    {clip?<div className="beats" aria-label="Reel shots">{beats.map(beat=><button key={beat.id} aria-pressed={current?.id===beat.id} onClick={()=>replayFrame((beat.time+beat.end)/2+(beat.id==='catch'?.4:0))}>{beat.title}</button>)}</div>:
     <><div className="preset">{styles.map(([k,label])=><button key={k} aria-pressed={same(f,presets[k])} onClick={()=>preset(k)}>{label}</button>)}</div>
     <label className="slider pose"><span>Booster pose <output>{angle(pose)} above horizontal</output></span><input aria-label="Booster pose" type="range" min={-8} max={100} step=".1" value={pose} onChange={e=>{halt();setPose(+e.target.value);setSceneMode('catch');}}/></label></>}
   </section>
   <aside className="control">
    <div className="over">01 / {clip?'BENCH FIXTURE RECEIPT':'MOTION RECEIPT'}</div><h2>Will it fold away?</h2>
    <span id="verdict" aria-live="polite" className={'verdict '+(stale?'':main?.verdict??'')}>{stale?'Stale result':verdict[main?.verdict]??'Checking…'}</span>
    {clip&&<p className="small">The reel shows its own nominal state; this receipt stays with the selected bench fixture.</p>}
    <p>{stale?'The fixture changed. Run the checks again to get a new receipt.':hit?`The booster and chute envelopes overlap at ${angle(hit.pin[0])} above horizontal. That point is a witness, not first contact.`:main?.verdict==='not_proven'?'Missing exact chute collision bounds. Contact and clearance are unknown.':'The checked booster box clears this particular fixed chute through the requested turn.'}</p>
    <div className="figs">{[
      ['Requested range','−8° to 100°'],
      ['Verified range',stale?'Stale':some],
      ['Stop reason',stale?'Inputs changed':main?.stop==='contact'?'Witnessed contact':main?.stop?'Missing exact chute body':'None'],
      ['Reader result',stale?'Recheck required':r?'Accepted exact JSON':'Pending']
    ].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    {hit&&<p className="small">EMPTY prefix means the independent browser reader accepted the contact witness only; it certified no earlier degrees.</p>}
    <label className="switch"><input type="checkbox" checked={overlays} onChange={e=>{setClip(false);setSceneMode('catch');setOverlays(e.target.checked);}}/> Show declared collision bodies</label>
    {slider('trim','Shift fixed chute along X',-.15,.15,.005,'m')}
    <button className="check" onClick={()=>check()}>Run motion checks</button>
    {hit&&<button className="jump" onClick={()=>{section('catch');setPose(hit.pin[0]);}}>Show contact witness</button>}
    <div className="copy"><button disabled={!r||stale} onClick={copy}>Copy JSON</button><span role="status">{status}</span></div>
    <details><summary>Exact checked JSON</summary><textarea ref={tx} aria-label="Exact checked JSON" readOnly value={stale?'':r?.raw??''}/></details>
   </aside>
   <section className="panel">
    <div className="over">02 / THE TWO THINGS THAT CAN GO WRONG</div>
    <h2>Space to turn. Room to hold.</h2>
    <div className="pair">
     <article><h3>The booster can strike mid-flip</h3>
      <p>The native Mutiny example starts at −8° and ends at 100° above horizontal. With the unshifted level chute, the two parked poses have <b>744.08 mm</b> and <b>178.24 mm</b> clearance. First contact falls between <b>27.65094° and 27.65176° of travel from deployed</b>; the native envelope witness is at the upper edge. The original 1.75 m fixture (X −2.00 to −0.25 m) cleared by at least <b>158.26 mm</b>. The full 1.80 m fixed stow box (X −2.05 to −0.25 m) was separately checked for this cut.</p>
      <p className="small">These are the exact native reference fixtures, not numbers for an edited slider setting. The browser independently checks the selected fixture and can witness a later, deeper overlap. Neither replay covers tires, compliance or a physical vehicle.</p>
     </article>
     <article><h3>Eleven on paper isn’t eleven at every phase</h3>
      <p>The three-piece drum is <b>{fmt(diam.gross,3)} m³</b> gross. At the brief’s 63% and 80% factors that’s <b>{fmt(diam.mixingYd)} yd³</b> and <b>{fmt(diam.agitatingYd)} yd³</b>. Bare, tilted 13°, the open lip holds <b>{fmt(diam.bare/yd3)} yd³</b> by circular-section integration.</p>
      <p><span className={'label '+grade(low.capacity/yd3>=11)}>{grade(low.capacity/yd3>=11)}</span> Sampled with two flights: <b>{fmt(low.capacity/yd3)}–{fmt(high.capacity/yd3)} yd³</b> (objective: sampled minimum ≥ 11 yd³).</p>
      <p className="small">Priority flood on {fmt(low.grid[0]*1000,1)} mm axial cells, 24 equally spaced phases over one 180° repeat. Those are sampled extremes, not a worst-case bound. Finer/coarser disagreement is retained in the evidence; local trapped pockets don’t establish achievable loading. The model is static; the fluid in the reel is illustration.</p>
     </article>
    </div>
   </section>
   <section className="panel dock-panel" aria-label="Docking sequence and proof boundary">
    <div className="over">03 / DOCKING STUDY</div><h2>Turn. Draw forward. Seat.</h2>
    <ol className="dock-cards">{[['yaw','Turn the bearing','dock-yaw'],['slide','Draw the carrier','dock-slide'],['latch','Seat the keeper',null]].map(([id,label,check])=>{
     const beat=beats.find(b=>b.id===id), value=r?.answers.find(a=>a.key===check)?.summary;
     return <li key={id}><button onClick={()=>replayFrame((beat.time+beat.end)/2)}>{label}</button>
      <span className={'label '+(!check||stale?'':value?.verdict??'')}>{!check?'Illustration':stale?'stale':verdict[value?.verdict]??'Pending'}</span>
      <p>{beat.note}</p></li>;
    })}</ol>
    <p className="small">The nominal yaw and slide (trim = 0; independent of the fixed-flip slider) have the same 1.80 × 0.60 × 0.30 m rigid body, with the booster parked down. They check only six declared boxes; the slide guide, latch engagement, neighboring hardware and the entire combined machine are not certified. The independent keeper witness covers a separate fixed box for the subsequent booster flip.</p>
   </section>
   <section className="panel">
    <div className="over">04 / REQUIREMENT ROWS</div><h2>What was actually checked</h2>
    <div className="pair">
     <div>{r?.answers.slice(1).map(({key,summary})=><article key={key} className="machine-row">
      <div><h3>{titles[key]}</h3><span className={'label '+(stale?'':summary.verdict)}>{stale?'stale':summary.verdict==='clear'?'met':summary.verdict==='blocked'?'short':'not proven'}</span></div>
      <p>{rows[key]??'Static exact box at the end of the rotation.'} {stale?'':summary.verdict==='clear'?'Clear.':summary.verdict==='blocked'?'Blocked.':'Clearance unknown.'}</p>
     </article>)}</div>
     <div>
      <article className="machine-row"><div><h3>Mixing speed · 12 ≤ rpm ≤ 18</h3><span className={'label '+grade(mixOk)}>{grade(mixOk)}</span></div><p>900 rpm synthetic motor ÷ {f.ratio}:1 reduction yields <b>{fmt(s.mixRPM)} rpm.</b> Greater reduction means less drum speed.</p>{slider('ratio','Motor : drum reduction',45,90,1,':1')}</article>
      <article className="machine-row"><div><h3>Agitation · 2 ≤ rpm ≤ 4</h3><span className={'label '+grade(slowOk)}>{grade(slowOk)}</span></div><p>150 rpm declared at the motor gives <b>{fmt(s.agitateRPM)} rpm</b> at the drum.</p></article>
      <article className="machine-row"><div><h3>Mix count · 70 ≤ turns ≤ 100</h3><span className={'label '+grade(f.turns>=70&&f.turns<=100)}>{grade(f.turns>=70&&f.turns<=100)}</span></div>{slider('turns','Mix count',50,115,1,'turns')}<p>Speed bands and typical count: <a href={aci}>ACI FAQ</a>. ACI does not recommend mixing-speed rotation while driving.</p></article>
      <article className="machine-row"><div><h3>Torque demand ≤ rated output</h3><span className={'label '+grade(s.drumTorque<=s.rated)}>{grade(s.drumTorque<=s.rated)}</span></div><p>{fmt(s.drumTorque/1000)} ≤ {fmt(s.rated/1000)} kN·m? Demand is the declared 11 yd³ mass × g × 65 mm effective lever arm; output uses 21 MPa, 105 cm³/rev, stated efficiencies and gearbox cap. Design computation only.</p></article>
     </div>
    </div>
   </section>
   <section className="panel">
    <div className="over">05 / SOFTWARE-ONLY REHEARSAL</div>
    <h2>Travel interlock rehearsal</h2>
    <p>The booth accepts booster lift only against this model’s window, load and park inputs. An editable software demonstration, not a vehicle or machine control system.</p>
    <div className="pair">
     <article><h3>Declared static axle reactions</h3><p>Force and moment balance with a prescribed 13% booster share when down. Loads shown as mass-equivalent tonnes. Limits are synthetic, not road or hardware ratings.</p>
      <table><caption>Axle-load computation</caption><thead><tr><th>Specimen</th><th>Steer ≤9.7 t</th><th>Tandem ≤19.8 t</th><th>Booster ≤7.3 t</th><th>Row</th></tr></thead><tbody>
       {Object.entries(s.axles).map(([k,v])=><tr key={k}><th>{k}</th>{v.map((kg,i)=><td key={i}>{fmt(kg/1000)}</td>)}<td><span className={'label '+grade(v.every((x,i)=>x>=0&&x<=designParams.limits[i]))}>{grade(v.every((x,i)=>x>=0&&x<=designParams.limits[i]))}</span></td></tr>)}
      </tbody></table><p>Raising the modeled booster leaves the other axles within the declared limits at or below <b>{fmt(s.liftYd)} yd³</b> ({fmt(s.liftAt,0)} kg). This is static and centred; it says nothing about real distribution in motion.</p>
     </article>
     <article><h3>Operator test card <small>SIM ONLY</small></h3>
      {slider('fill','Load in drum',0,11,.1,'yd³')}
      <label className="switch"><input type="checkbox" checked={brake} onChange={e=>{setBrake(e.target.checked);setGate('');}}/> Park brake set</label>
      <label className="switch"><input type="checkbox" checked={keeper} onChange={e=>{setKeeper(e.target.checked);setGate('');}}/> Simulated keeper seated</label>
      <div className="lens"><button onClick={()=>simulation('boost')}>Try booster lift</button><button onClick={()=>simulation('chute')}>Try chute swing</button></div>
      <div className="lights">{[['Travel keeper',!!r&&!stale&&f.mode==='stowed'&&keeper&&chuteBox(f).center[0]>=travelLatch.min-1e-12&&chuteBox(f).center[0]<=travelLatch.max+1e-12&&r.answers[0].summary.verdict==='clear'],['Axle limit',s.loadedNow<=s.liftAt],['Park brake',brake],['Mix count 70–100',revolutions>=70&&revolutions<=100]].map(([name,on])=><span key={name}><i className={on?'on':''}/>{name}</span>)}</div>
      <div className="lens">{['charge','mix','agitate','discharge'].map(m=><button key={m} aria-pressed={drumMode===m} onClick={()=>toggleMode(m)}>{m}</button>)}</div>
      <p id="gate" aria-live="polite">{gate||'Set a preset and test the conditions.'} · {revolutions} simulated mix turns</p>
     </article>
    </div>
   </section>
  </main><footer>EXHIBIT №192 <span> / </span> SYNTHETIC GEOMETRY AND SOFTWARE ONLY <span> / </span> NOT A VEHICLE RATING OR INSTRUCTION</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={adapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
