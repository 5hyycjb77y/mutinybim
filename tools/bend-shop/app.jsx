// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MutinyThemeProvider,MutinyWordmark,useMutinyColorScheme,createMemoryColorSchemeAdapter} from '@permitzip/bim-ui';
import {createScene} from './scene.mjs';
import {design as describe,presets,prove,verify,packet,envelope} from './model.mjs';
import {CHART,MATERIAL,CLAMP,MARGIN,OD,WALL} from './geometry.mjs';
import {eligibility} from './controls/simulator.mjs';
import {inspectTube,ROUTES,TOLERANCE,CONTROL_FEED} from './inspection.mjs';

const words={blocked:'Blocked',clear:'Clear',not_proven:'Not proven'};
const labels={catch:'As drawn',reverse:'Reverse order',long:'Long roll',moved:'Pad moved',tight:'Tight radius',short:'Short grip',missing:'Missing boundary'};
const axisNames={Y:'Feed',B:'Roll',C:'Bend'};
const small=n=>Math.abs(n)<1e-9?0:n;
const fmt=(n,dec=2)=>Number.isFinite(n)?small(n).toFixed(dec).replace(/\.0+$|(?<=\.[0-9])0+$/,''):'Unknown';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const clip=new URLSearchParams(location.search).has('clip');
const adapter=createMemoryColorSchemeAdapter('dark');
const cache=new Map();
function read(f){
 const key=JSON.stringify(f);if(cache.has(key))return cache.get(key);
 const proof=prove(f),raw=packet(f,proof);
 if(!verify(raw,f))throw Error('The independent reader rejected this receipt');
 const value={f:{...f},proof,raw,guard:envelope(proof.steps)};
 cache.set(key,value);if(cache.size>5)cache.delete(cache.keys().next().value);
 return value;
}
const focus=(r)=>!r.f.exact?4:Math.max(0,r.proof.steps.findIndex(x=>x.summary?.verdict!=='clear'));
const frac=(step)=>Math.min(1,Math.abs((step.contact?.coordinate??0)/(step.s.amount||1)));
const requirement=(label,test,value,limit,note)=>({label,test,value,limit,note});
function App(){
 const [f,S]=useState(presets.catch),[r,R]=useState(()=>read(presets.catch)),[stepIndex,J]=useState(4),
  [fraction,F]=useState(()=>frac(read(presets.catch).proof.steps[4])),[lens,L]=useState('strike'),
  [fallback,K]=useState(false),[playing,A]=useState(false),[status,T]=useState(''),
  [showGuard,G]=useState(false),[coupon,Q]=useState(null),[inspect,I]=useState(false),
  [mock,U]=useState({clamp:true,pressure:true,returned:true}),[benchRoute,H]=useState(null),
  [benchControl,B]=useState(false),[benchMark,M]=useState(2),[layers,W]=useState('both');
 const theme=useMutinyColorScheme();
 const stale=Object.keys(f).some(k=>f[k]!==r.f[k]), step=r.proof.steps[stepIndex],d=r.proof.d;
 const detail=coupon===null?step:coupon===0?r.proof.coupon:r.proof.couponRepair;
 const sum=!stale?detail.summary:null;
 const contact=!stale?detail.contact:null;
 const audit=inspect?inspectTube(f,benchRoute??f.orientation,benchControl):null;
 const hit=contact&&Math.abs(fraction-(coupon===null?frac(step):.5))<=.0001&&!inspect?contact:null;
 const scopeFraction=coupon===null?fraction*step.s.amount:-fraction*90;
 const chartRows=stale?[]:[
  requirement('Drawn vs rebuilt tangent points',d.maxError<=.1,fmt(d.maxError,6)+' mm','≤ 0.1 mm','Maximum over six tangency points in the drawn coordinate frame.'),
  requirement('Bend radius / outside diameter',d.chartOkay,fmt(d.rto,3),'≥ '+CHART.minimumRtoD,'Synthetic tooling chart only. No supplied tooling evidence outside it.'),
  requirement('Outside diameter / wall thickness',d.dto<=CHART.maxDtoT,fmt(d.dto,3),'≤ '+CHART.maxDtoT,'Declared '+OD+' mm OD and '+WALL+' mm wall. Demonstrated chart calls for a mandrel at ≥ '+CHART.mandrelAtDtoT+'.'),
  requirement('Shortest straight between bends',d.grip>=CLAMP+MARGIN,fmt(d.grip)+' mm','≥ '+(CLAMP+MARGIN)+' mm',CLAMP+' mm fictional grip and '+MARGIN+' mm allowance.'),
  requirement('Rebuilt angle error',d.angleError<=MATERIAL.angleTolerance,fmt(d.angleError,5)+'°','≤ '+MATERIAL.angleTolerance+'°','Illustrative alloy A table: '+fmt(MATERIAL.overbendPerDegree,5)+'° of springback per nominal degree. Not a material prediction.'),
 ];
 const dom=useRef(null),can=useRef(null),scene=useRef(null),area=useRef(null),frame=useRef(0),shot=useRef(null),
   hud=useRef(null),didClip=useRef(false),grid=useRef(null),clipMode=useRef(clip),gaugeText=useRef(null),markLabels=useRef([]),
   observedBench=useRef(null);
 const stop=()=>{cancelAnimationFrame(frame.current);frame.current=0;A(false);grid.current?.removeAttribute('data-live-step');};
 const set=(k,v)=>{stop();T('');I(false);Q(null);G(false);S({...f,[k]:v});};
 const doRun=(next=f)=>{
  stop();I(false);Q(null);G(false);T('');H(null);B(false);W('both');M(2);
  try {const res=read(next), at=focus(res);R(res);J(at);F(frac(res.proof.steps[at]));L(res.proof.steps[at].contact?'strike':'tool');}
  catch(e){T(e.message);}
 };
 const usePreset=k=>{const p={...presets[k]};S(p);doRun(p);};
 const chooseStep=(i)=>{stop();Q(null);I(false);J(i);L(r.proof.steps[i].contact?'strike':r.proof.steps[i].s.name==='Y'?'feed':'tool');F(stale?0:frac(r.proof.steps[i]));};
 const openCoupon=n=>{stop();I(false);Q(n);L('coupon');F(n===0?.5:1);};
 const subject=stale?describe(f):d;
 const draw=(extra={})=>{
  const args={f,d:subject,stage:step.s,at:fraction,lens,inspect,hit,guard:showGuard&&!stale?r.guard:null,coupon,bench:audit,mark:benchMark,overlay:layers,...extra};
  const frame=scene.current?.draw(args),labels=frame?.labels??[];
  dom.current?.toggleAttribute('data-reel-frame',!!extra.caption);
  const inspectionFrame=!!args.bench&&!!args.inspect;
  const carried=!!args.bench&&typeof args.transfer==='number';
  observedBench.current=inspectionFrame||carried?{stage:inspectionFrame?'gauging':'transfer',reel:!!extra.caption,
   route:args.bench.route,feedControl:args.bench.feedControl,tolerance:args.bench.tolerance,maximum:args.bench.maximum,
   marks:args.bench.marks.map(x=>({id:x.id,drawing:[...x.drawing],measured:[...x.measured],residual:x.residual})),
   chosen:args.mark,layers:args.overlay,shownSteelLengthMm:frame?.steelLengthMm??null,transferSample:frame?.transferWitness??null}:null;
  if(dom.current&&observedBench.current)dom.current.dataset.benchPhase=observedBench.current.stage;
  else if(dom.current)delete dom.current.dataset.benchPhase;
  markLabels.current.forEach((node,i)=>{
   if(!node)return;
   const k=labels[i];node.hidden=!k?.visible;
   if(k){node.style.left=100*k.x+'%';node.style.top=100*k.y+'%';node.dataset.active=String(args.mark===i);node.dataset.fail=String(k.fail);}
  });
  if(shot.current){shot.current.textContent=extra.caption??'';shot.current.dataset.strike=String(!!extra.hit);}
  if(hud.current){hud.current.textContent=extra.hud??'';hud.current.dataset.hot=String(!!extra.hit);}
  if(gaugeText.current){
   const b=args.bench,t=inspectionFrame?b.marks[args.mark]:null,text=gaugeText.current;
   text.hidden=!t;
   if(t){text.dataset.state=b.pass?'match':'offset';text.querySelector('strong').textContent=(b.feedControl?'OFFSET CONTROL':'DRAWING DATUM A')+' / '+t.id;
    text.querySelector('span').textContent='Δ '+t.residual.toFixed(3)+' mm · Max '+b.maximum.toFixed(3)+' mm';
    text.querySelector('small').textContent=b.feedControl?'Drawn-frame mismatch · whiskers ×45 only':ROUTES[b.route]+' · six-point match';}
  }
 };
 function reelFrame(t){
  // Pure clock: the same time has exactly the repeatable scene and label.
  const k=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
  const bad=read(presets.catch).proof,good=read(presets.reverse).proof;
  const strike=bad.steps[4],end=frac(strike);
  let i=0,res=bad,l='wide',target=l,blend=0,x=0,contact=null,note,bench=false,transfer=null,mark=0;
  if(t<1.8){note='01 / DRAWING RECEIVED · THREE BENDS';target='tool';blend=k((t-.5)/1.3);}
  else if(t<2.75){i=0;x=k((t-1.8)/.95);l='feed';note='02 / Y FEED · LOAD THE FIRST STRAIGHT';}
  else if(t<3.8){i=2;x=k((t-2.75)/1.05);l='tool';note='03 / C FORM · FIRST BEND';}
  else if(t<4.8){i=3;x=k((t-3.8));l='feed';note='04 / Y FEED · BRING THE SECOND MARK TO DATUM';}
  else if(t<6.95){i=4;x=end*k((t-4.8)/1.17);l='strike';contact=t>=5.97?strike.contact:null;note=contact?'05 / '+fmt(strike.contact.coordinate)+'° · LEG 1 MEETS THE OUTRIGGER PAD':'05 / B ROLL · BOTH PARKED POSES CLEAR';}
  else if(t<8.55){res=good;i=0;x=0;l='wide';target='feed';blend=k((t-7.35)/1.2);note='06 / TURN THE PART END FOR END';}
  else if(t<15.30){res=good;const ticks=[0,2,3,4,5,6,7,8];const p=(t-8.55)/.84375;const n=Math.min(7,Math.floor(p));i=ticks[n];x=k(p-n);l=good.steps[i].s.name==='Y'?'feed':good.steps[i].s.name==='B'?'strike':'tool';note='07 / REVERSED '+good.steps[i].s.id+' · '+axisNames[good.steps[i].s.name].toUpperCase()+' · CLEAR';}
  else if(t<17.8){res=good;i=8;x=1;l='tool';target='inspection';blend=k((t-15.30)/2.50);transfer=blend;
   note='08 / RELEASE TO INSPECTION · ILLUSTRATIVE TRANSFER';}
  else {res=good;i=8;x=1;l='inspection';bench=true;mark=Math.min(5,Math.floor((t-17.8)/.54));
   note='09 / ALL SIX TANGENT POINTS MATCH · ≤ 0.10 MM';}

  const materialPreset=res===good?presets.reverse:presets.catch;
  const hudRows=t<1.8?Math.floor(t/.47)+1:3;
  const tape=['PROGRAM / Y  ·  B  ·  C',...res.d.rows.slice(0,Math.min(3,hudRows)).map((v,k)=>(t>=1.8&&k===Math.floor(i/3)&&!bench?'▶':' ')+' '+(k+1)+'   '+fmt(v.Y)+'  '+fmt(v.B)+'°  '+fmt(v.C)+'°')].join('\n');
  grid.current?.setAttribute('data-live-step',String(i));
  const checking=bench||transfer!==null;
  draw({f:materialPreset,d:res.d,stage:res.steps[i].s,at:x,hit:contact,lens:l,towards:target==='wide'?l:target,blend,inspect:bench,
   bench:checking?inspectTube(presets.reverse,'reverse'):null,transfer,mark,overlay:'both',
   pulse:checking?0:Math.max(0,1-Math.abs(t-5.98)*3.3),guard:null,coupon:null,caption:note,hud:checking?'':tape});

 }
 async function play(){
  stop();if(reduced){L('inspection');I(true);return;}
  // Prime expensive evidence before starting the clock so the first beat is deterministic.
  read(presets.catch);read(presets.reverse);A(true);
  const start=performance.now();
  const tick=now=>{const t=(now-start)/1000;reelFrame(t);if(t<22.05)frame.current=requestAnimationFrame(tick);
    else {stop();H('reverse');B(false);W('both');M(5);Q(null);I(true);L('inspection');}};

  frame.current=requestAnimationFrame(tick);
 }
 useEffect(()=>{
  scene.current=createScene(can.current,dom.current);K(!scene.current);draw();
  return ()=>{scene.current?.renderer.dispose();cancelAnimationFrame(frame.current);};
 },[]);
 useEffect(()=>{if(!playing)draw();},[f,r,stepIndex,fraction,lens,playing,inspect,coupon,showGuard,benchRoute,benchControl,benchMark,layers]);
 useEffect(()=>{const o=new ResizeObserver(()=>{if(!playing)draw()});o.observe(can.current);return()=>o.disconnect();},[f,r,stepIndex,fraction,lens,playing,inspect,coupon,showGuard,benchRoute,benchControl,benchMark,layers]);
 useEffect(()=>{if(clipMode.current&&!didClip.current){didClip.current=true;play();}},[]);
 useEffect(()=>{window.bendShop193={
  read:()=>stale?null:r.raw,verify:raw=>verify(raw,f),
  seek:t=>{stop();read(presets.reverse);frame.current=requestAnimationFrame(()=>{frame.current=requestAnimationFrame(()=>reelFrame(t));});},
  move:n=>{stop();F(n);},preset:usePreset,
  inspection:()=>observedBench.current,
 };},[f,r,stepIndex,lens,stale,benchRoute,benchControl,benchMark,layers]);
 async function copy(){
  if(stale)return;
  // Read exactly the serialized bytes the standalone reader accepted.
  try{await navigator.clipboard.writeText(r.raw);T('Copied exact checked JSON.');}
  catch{area.current.closest('details').open=true;area.current.focus();area.current.select();T('Exact checked JSON selected.');}
 }
 const slider=(k,label,min,max,unit)=><label className="slider"><span>{label}<output>{f[k]}{unit}</output></span><input name={k} type="range" min={min} max={max} step="1" value={f[k]} onChange={e=>set(k,+e.target.value)}/></label>;
 const unitStep=coupon===null&&step.s.name==='Y'?' mm':'°';
 const endValue=coupon===null?(step.s.name==='Y'?step.s.amount:step.s.amount):-90;
 const p=sum?.verified?.[0]?.[1];
 const verified=stale?'Stale':!sum?'Not checked':typeof p!=='number'?'EMPTY prefix':('0 to '+fmt(p*Math.sign(endValue)*(unitStep===' mm'?1000:1),5)+unitStep);
 const state=stale?'Stale result':words[sum?.verdict??'not_proven'];
 const stopped=stale?'Fixture changed':sum?.stop??detail.stop??'None';
 const overviewAction=(key)=>{stop();I(key==='inspection');Q(null);L(key);};
 const routePick=(key)=>{stop();H(key);B(false);M(2);Q(null);I(true);L('inspection');};
 const markPick=(i)=>{stop();M(i);L('clock');};

 return <div className="shell" ref={dom}>
  <header><div className="word"><MutinyWordmark/><span>BIM / MOVES</span></div><div className="printh"><span>WORKCELL STUDY 193</span><button aria-label="Toggle light or dark theme" onClick={()=>theme.setPreference?.(theme.resolved==='dark'?'light':'dark')}>{theme.resolved==='dark'?'Light':'Dark'} scheme</button></div></header>
  <main>
    <div className="crumb">MOVES / MASTERPIECE / №193</div><h1>The Bend Shop</h1>
    <p className="sub">The part fits at both ends of the roll. The first leg clips the outrigger on the way round.</p>
    <section className="gallery" aria-label="Interactive bender cell">
      <div className="stage"><canvas ref={can} aria-label="Three-dimensional rotary-draw bender, tube, tooling and workcell"/>
      <div className="reel-caption" ref={shot}/><div className="reel-hud" ref={hud}/>
      <div className="gauge-live" ref={gaugeText} hidden><strong/><span/><small/></div>
      {Array.from({length:6},(_,i)=><span className="gauge-point" key={i} ref={e=>markLabels.current[i]=e} hidden aria-hidden="true">T{i+1}</span>)}<div className="cue"><span className="loc">{coupon!==null?'NATIVE C COUPON':inspect?'INSPECTION BENCH':'ROTARY-DRAW CELL'}</span><b>{playing?'REEL':inspect?'DRAWN / REBUILT':coupon!==null?'C '+fmt(scopeFraction)+'°':step.s.id+' / '+fmt(scopeFraction)+unitStep}</b></div>
      {!playing&&hit&&<div className="hit"><strong>CONTACT / {hit.fixed.toUpperCase()}</strong><small>{hit.moving.split(' / ')[0]} · strict overlap, not first touch</small></div>}
      {fallback&&<div role="note" className="fallback">3D unavailable. Proof and reader still run.</div>}</div>
      <div className="direct"><div className="lens">{Object.entries({wide:'Bench',tool:'Tool stack',strike:'Strike',inspection:'Part overlay'}).map(([key,name])=><button key={key} aria-pressed={(lens===key||key==='inspection'&&inspect)&&coupon===null} onClick={()=>overviewAction(key)}>{name}</button>)}</div><button className="alt" onClick={()=>playing?stop():play()}>{playing?'Pause reel':'Play reel'}</button></div>
      <div className="preset">{Object.entries(labels).map(([key,name])=><button key={key} aria-pressed={Object.keys(f).every(k=>f[k]===presets[key][k])} onClick={()=>usePreset(key)}>{name}</button>)}</div>
      <label className="slider pose"><span>Scrub selected move <output>{fmt(scopeFraction)}{unitStep}</output></span><input name="pose" type="range" min="0" max="1" step=".001" value={fraction} onChange={e=>{stop();I(false);F(+e.target.value);}}/></label>
      {audit&&!playing&&<div className="inspection" aria-label="Drawing-frame inspection">
       <div className="inspection-head"><div><div className="over">A-END DATUM / NO BEST FIT</div>
        <h2>Clock the finished part.</h2></div><div className={'inspection-status '+(audit.pass?'pass':'fail')} role="status">{audit.pass?'6 / 6 match':'Offset detected'}<small>Max Δ <b>{audit.maximum.toFixed(3)} mm</b> · ≤ {TOLERANCE.toFixed(2)} mm</small></div></div>
       <p>Clamp station marks T1–T6 stay in drawing order, even when the program runs end for end. The residual compares models, not measured steel; it does not clear a machine move.</p>
       <div className="inspection-buttons" role="group" aria-label="Inspection route">
        {Object.entries(ROUTES).map(([key,name])=><button aria-pressed={audit.route===key} key={key} onClick={()=>routePick(key)}>{'Gauge '+name.toLowerCase()}</button>)}
        <button aria-pressed={benchControl} onClick={()=>B(!benchControl)}>Inject +{CONTROL_FEED.toFixed(2)} mm feed error</button>
       </div>
       <div className="inspection-buttons" role="group" aria-label="Inspection layers">
        {Object.entries({both:'Both paths',drawing:'Drawing only',built:'Rebuilt only'}).map(([key,name])=><button key={key} aria-pressed={layers===key} onClick={()=>W(key)}>{name}</button>)}
        <button onClick={()=>L('inspection')}>Whole bench</button>
       </div>
       <div className="inspection-marks" role="group" aria-label="Tangent gauges">
        {audit.marks.map((m,i)=><button key={m.id} aria-label={'Clock '+m.id} aria-pressed={benchMark===i} data-fail={m.residual>audit.tolerance} onClick={()=>markPick(i)}><strong>{m.id}</strong><span>{m.residual.toFixed(3)}<small> mm</small></span></button>)}
       </div>
       <div className="inspection-legend"><span>Dashed · drawing</span><span>Steel · reconstructed</span>{benchControl&&<span>Whiskers ×45 for display only</span>}</div>
      </div>}
      <div className="scope">FORMED TAIL / SIX FIXED BODIES · STOCK, MOVING TOOLS, FORMING AND CLAMP CONTACT ARE ILLUSTRATIVE</div>
    </section>
    <aside className="control">
      <div className="reel-scope" role="note">WORKBENCH ONLY / REEL USES SEPARATE CHECKED PRESETS</div>
      <div className="over">PROOF RECEIPT / {coupon===null?'STEP '+step.s.id:'C COUPON'}</div>
      <div className="headline"><span aria-live="polite" id="verdict" className={'verdict '+(sum?.verdict??'')}>{state}</span></div>
      <h2>{coupon===null?axisNames[step.s.name]+' / Bend '+(step.s.row+1):'Straight leg vs lubricant stand'}</h2>
      <p>{stale?'Fixture changed. Recheck before relying on the previous answer.':contact?contact.moving.split(' / ')[0]+' intersects '+contact.fixed+' at '+fmt(contact.coordinate,5)+'°. This is a strict witness, not first contact.':sum?.verdict==='clear'?'The represented tube body stays separated from the declared obstacles throughout this step.':'No continuous clearance is claimed past the stop.'}</p>
      {slider('obstacle','Outrigger pad offset',0,850,' mm')}{slider('radius','Drawn bend radius',62,115,' mm')}{slider('middle','Middle straight',90,820,' mm')}
      <label className="switch"><input type="checkbox" checked={f.exact} onChange={e=>set('exact',e.target.checked)}/> Exact outrigger boundary</label>
      <div className="figs">{[['Requested range','0 to '+fmt(endValue)+unitStep],['Verified range',verified],
        ['Stop reason',stopped],['Reader result',stale?'Recheck required':sum?'Accepted exact JSON':'No proof requested']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      {!stale&&sum&&sum.verdict!=='clear'&&<p>{sum.verified?'The reader accepts only the shown cleared prefix.':'The reader accepts the EMPTY prefix. No continuous cleared travel is claimed.'}</p>}
      <button className="check" onClick={()=>doRun()}>Run all checks</button>
      <div className="receipt"><details><summary>Exact checked packet</summary><textarea aria-label="Checked JSON" ref={area} readOnly value={stale?'':r.raw}/></details>
      <button disabled={stale} onClick={copy}>Copy JSON</button><p role="status">{status}</p></div>
    </aside>
    <section className="secondary">
     <div className="over">FROM DRAWING TO WORKCELL</div><h2>Read the program, then read the machine.</h2>
     <p>Y is the straight fed before a bend. B reorients the bend plane. C includes the fictional overbend. Select an axis to see its own proof. These numbers are not executable machine code.</p>
     <div className="program" ref={grid}>
       <div className="gridhead" aria-hidden="true"><b>BEND</b><b>Y / MM</b><b>B / °</b><b>C / °</b></div>
       {d.rows.map((p,i)=><div className="gridrow" key={i}><b>0{i+1}</b>{['Y','B','C'].map((a,j)=>{
        const ix=i*3+j,pr=r.proof.steps[ix], verdict=pr.summary?.verdict??'not_proven';
        return <button className={verdict} data-step={ix} key={a} aria-pressed={!inspect&&coupon===null&&ix===stepIndex} onClick={()=>chooseStep(ix)}><strong>{stale?'—':fmt(p[a])}</strong><small>{stale?'Stale':words[verdict]}</small></button>;
       })}</div>)}
     </div>
     <div className="rows requirements">
       {chartRows.map(a=><article key={a.label}><h3>{a.label}</h3><p>{a.note}</p><div className="row"><b>{a.value}</b><span>{a.limit} · {a.test?'met':'short'}</span></div></article>)}
       {stale&&<p>Design rows are stale. Recheck the current fixture to display values.</p>}
     </div>
    </section>
    <section className="secondary">
     <div className="over">WORKCELL DEMONSTRATION / SOFTWARE ONLY</div><h2>The simulated interlock panel</h2>
     <div className="rows">
     <article><h3>State, not a wiring diagram</h3>
      {[['clamp','Clamp die closed'],['pressure','Pressure die closed'],['returned','Bend arm returned']].map(([k,t])=><label className="switch" key={k}><input type="checkbox" checked={mock[k]} onChange={e=>U({...mock,[k]:e.target.checked})}/>{t}</label>)}
      {['B','C'].map(k=>{const v=eligibility(k,mock);return <div className="row" key={k}><b>{k} · {v.allowed?'permitted in demo':'refused in demo'}</b><span>{v.reason}</span></div>})}
     </article>
     <article><h3>Illustrative spatial reserve</h3><p>Enclosing span of the represented tail on all nine Clear steps, including a declared 150 mm margin on each side. It is not a light-curtain specification or a safety distance.</p>
      <div className="row"><b>Local X, Y and Z spans</b><span>{!stale&&r.guard?r.guard.map(x=>x.join(' to ')).join(' / ')+' mm':'not proven'}</span></div>
      <button disabled={stale||!r.guard} aria-pressed={showGuard} onClick={()=>{stop();G(!showGuard);}}>Show reserve in scene</button>
     </article></div>
    </section>
    <section className="secondary coupon">
      <div className="over">OPUS CROSS-CHECK / SEPARATE FIXTURE</div><h2>One leg, one stand, one C swing.</h2>
      <p>The native exercise uses a 640 × 42 × 42 mm box and a plain stand box. Its first-contact interval is separate from the roll above. This page’s reader independently accepts a strict witness at 45° and verifies the stand moved 679 mm.</p>
      <button onClick={()=>openCoupon(0)}>View coupon strike</button><button onClick={()=>openCoupon(679)}>View stand moved</button>
    </section>
  </main>
  <footer>Synthetic dimensions, tooling and controls · no real machine programs, forming simulation, safety approvals or installation claims.</footer>
 </div>;
}
createRoot(document.getElementById('root')).render(<MutinyThemeProvider initialStudioPreset="mutiny" initialColorScheme="dark" colorSchemeAdapter={adapter} presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
