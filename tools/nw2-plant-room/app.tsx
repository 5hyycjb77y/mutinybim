// SPDX-License-Identifier: Apache-2.0
import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {MutinyThemeProvider,useMutinyColorScheme} from "../../packages/bim-ui/src/theme-provider";
import {MutinyWordmark} from "../../packages/bim-ui/src/brand";
import {issue,presets,fanReadings,position,type Inputs} from "./proof";
import {makeScene} from "./scene";
const clip=new URLSearchParams(location.search).has("clip");
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
const num=(x:number,d=1)=>x.toFixed(d);
function App(){
 const theme=useMutinyColorScheme();const [input,setInput]=useState<Inputs>({...presets.Blocked!});
 const [signed,setSigned]=useState<{input:Inputs; run:ReturnType<typeof issue>}|null>(null);
 const [shot,setShot]=useState(false),[angle,setAngle]=useState(0),[notify,setNotify]=useState(""),[mode,setMode]=useState<"bay"|"contact">("bay");
 const [inputsOK,setInputsOK]=useState(true);const [error,setError]=useState(""),stage=useRef<HTMLDivElement>(null),world=useRef<ReturnType<typeof makeScene>|null>(null),last=useRef(0);
 const stale=!!signed&&JSON.stringify(input)!==JSON.stringify(signed.input);
 const run=signed?.run,hit=run?.result.firstContact;
 const stopAngle=hit?hit.at[1]-45:!stale&&run?.result.state==="not-proven"?run.result.prefix.travel:90;
 const strike=!stale&&!!hit&&Math.abs(angle-stopAngle)<.019;
 const fan=fanReadings(input);
 const endMake=75;
 const ready=inputsOK&&!stale&&run?.result.state==="clear"&&angle>=endMake&&!input.worn&&!input.stretch;
 const verdict=run?.result.state==="clear"?"Clear":run?.result.state==="blocked"?"Blocked":"Not proven";
 function certificate(i:Inputs){try{setSigned({input:{...i},run:issue(i)});setNotify("");setError("");}catch(e){setSigned(null);setError(String(e));}}
 function preset(name:string){const selected=presets[name]!;setInput({...selected});setAngle(0);setShot(false);last.current=0;setMode("bay");certificate(selected);}
 useEffect(()=>{
  if(stage.current)try{world.current=makeScene(stage.current)}catch{setError("3D unavailable in this browser. The section diagram and proof are still usable.")}
  certificate(input);
  if(clip&&!reduced())setShot(true);
  return ()=>world.current?.dispose();
 },[]);
 useEffect(()=>{
  let frame=0;
  const draw=(seconds:number,a:number,m:"bay"|"contact",s:boolean)=>world.current?.draw(seconds,a,input,s,m,!!ready);
  if(!shot){draw(last.current,angle,mode,strike);return;}
  const start=performance.now(),len=9.4;let ended=false;
  const next=(stamp:number)=>{
   const t=Math.min(len,(stamp-start)/1000);last.current=t;
   const a=Math.min(90,Math.max(0,(t-1.3)*9),stopAngle);
   const m=t>=3.05&&t<7.7?"contact":"bay";
   setMode(m);setAngle(a);
   world.current?.draw(t,a,input,!!hit&&!stale&&Math.abs(a-stopAngle)<.019,m,inputsOK&&!stale&&run?.result.state==="clear"&&a>=75&&!input.worn&&!input.stretch);
   if(t<len)frame=requestAnimationFrame(next);else {ended=true;setShot(false);}
  };
  frame=requestAnimationFrame(next);
  return()=>{if(!ended)cancelAnimationFrame(frame);};
 },[shot,input,theme.resolved,stale,stopAngle,shot?null:mode,shot?null:angle,inputsOK]);
 const edit=(part:Partial<Inputs>)=>{setShot(false);setInput({...input,...part});setNotify("");}
 const p=position(angle), endpoint=input.shaftMm-position(0).y-14;
 const rows=[
 ["M226","Closed overlap","≥ 10 mm",fan.overlap+" mm","met"],
 ["M226","Free area at open","≥ 50%",num(fan.openFree)+"%","met"],
 ["M224","Small sheave wrap","≥ 120°",num(fan.beltWrap)+"°","met"],
 ["M224","Belt length",num(fan.min,0)+"–"+num(fan.max,0)+" mm",num(fan.beltLength)+" mm",input.stretch?"short":"met"],
 ["M224","Fan speed, no slip","motor × 0.5",fan.fanRpm+" rpm","met"],
 ["M225","Tip clearance","≥ 3 mm",fan.pitchClearance+" mm",input.worn?"short":"met"],
 ["M223","Radial inlet gap","5–9 mm",fan.impellerGap+" mm","met"],
 ["M227","Throat / vane gap","> 0 mm",fan.turbineGap+" mm","met"],
 ["M189/190","Closing with no clash","whole travel","Unknown","not proven"],
 ["M191/192","Return under spring / gravity","whole travel","Unknown","not proven"],
 ];
 return <>
 <header><MutinyWordmark/><span>NIGHT WORKS <b>II</b> / №184</span><button aria-label="Toggle color scheme" onClick={()=>theme.setPreference?.(theme.resolved==="dark"?"light":"dark")}>{theme.resolved==="dark"?"Light":"Dark"} mode</button></header>
 <main>
 <h1>The Plant Room</h1><p className="intro">The link bar clears at both ends. The strike is in between.</p>
 <div className="layout"><section className="view">
 <div className="scene" ref={stage} aria-label="Interactive 3D roof plant room">
 <div className="fid"><span>MECHANICAL / ROOF EAST</span><span>{num(angle)}°</span></div>
 <div className="frame-label"><span>{mode==="bay"?"01 / ROOFTOP CUTAWAY":"02 / LINKAGE WITNESS"}</span><b>{strike?"LINK BAR × JACKSHAFT":ready?"FAN PERMISSIVE · DEMO ON":"FAN PERMISSIVE · DEMO OFF"}</b></div>
 </div>
 <div className="toolbar">
 <button onClick={()=>{if(reduced()){setMode("contact");setAngle(stopAngle);}else setShot(!shot)}}>{shot?"Pause":"Play the strike"}</button>
 <button onClick={()=>{setShot(false);setAngle(stopAngle);setMode("contact")}}>Jump to evidence</button>
 <button onClick={()=>{setShot(false);setMode(mode==="bay"?"contact":"bay")}}>{mode==="bay"?"Contact camera":"Bay camera"}</button>
 </div>
 <label className="slider">Blade pose <output>{num(angle)}°</output><input aria-label="Blade pose" type="range" min="0" max="90" step=".01" value={angle} onChange={e=>{setShot(false);setAngle(+e.target.value)}}/></label>
 {angle>stopAngle+.02&&<p className="alert">Past the verified prefix. This pose is illustrative, not clear travel.</p>}
 </section>
 <aside><div className="panel">
 <div className="kicker">INTAKE / M226 + M190</div>
 <h2>Motion receipt</h2><span className={"chip "+(!stale?verdict.split(" ")[0].toLowerCase():"")}>{stale?"Stale · rerun":run?verdict:"Pending"}</span>
 <dl>
 <div><dt>Requested range</dt><dd>0–90° blade</dd></div>
 <div><dt>Verified range</dt><dd>{!run||stale?"Unknown":run.result.prefix.travel===0&&!run.result.prefix.includesLimit?"EMPTY prefix":`0–${num(run.result.prefix.travel,4)}° ${run.result.prefix.includesLimit?"inclusive":"exclusive at stop"}`}</dd></div>
 <div><dt>Stop reason</dt><dd>{stale?"Fixture changed":run?.result.state==="blocked"?"Exact contact":run?.result.state==="not-proven"?"Journal extents only; body not supplied":"None"}</dd></div>
 <div><dt>Reader result</dt><dd>{stale?"Previous evidence only":run?.reader.status!=="ok"?"Not checked":run.result.state==="clear"?"Accepted · entire travel":run.result.state==="blocked"?"Accepted · contact re-derived":"Travel accepted · no exact contact"}</dd></div>
 <div><dt>Parked endpoint gap</dt><dd>{input.outer?"Unknown":num(endpoint,3)+" mm at both ends"}</dd></div>
 </dl>
 {hit&&!stale&&<p className="witness">Link bar × jackshaft journal at {num(hit.at[0]-45,6)}–{num(hit.at[1]-45,6)}°.</p>}
 {run?.result.state==="not-proven"&&!stale&&<p className="witness">Independent reader does not turn an outer bound into a contact. Only the reported prefix is cleared by the solver.</p>}
 </div>
 <div className="panel"><div className="kicker">EDITABLE FIXTURE</div><h2>Park the jackshaft</h2>
 <div className="presets">{Object.keys(presets).map(k=><button key={k} onClick={()=>preset(k)}>{k}</button>)}</div>
 <label className="slider">Depth <output>{input.shaftMm} mm</output><input aria-label="Jackshaft depth" type="range" min="147" max="235" step="1" value={input.shaftMm} onChange={e=>edit({shaftMm:+e.target.value})}/></label>
 <label className="option"><input type="checkbox" checked={input.outer} onChange={e=>edit({outer:e.target.checked})}/> Extents-only obstacle</label>
 <label className="option"><input type="checkbox" checked={inputsOK} onChange={e=>setInputsOK(e.target.checked)}/> Virtual damper / alarm / overload inputs healthy</label>
 <div className="actions"><button onClick={()=>certificate(input)}>Check motion</button><button disabled={!run||stale} onClick={async()=>{try{await navigator.clipboard.writeText(run!.bytes);setNotify("Exact checked JSON copied.");}catch{document.querySelector("textarea")?.focus();document.querySelector("textarea")?.select();setNotify("Select and copy the checked JSON below.");}}}>Copy JSON</button></div>
 <span role="status">{notify}</span>{error&&<p className="alert">{error}</p>}
 </div></aside></div>
 <div className="detail">
 <section className="panel"><div className="kicker">SECTION / PROOF GEOMETRY</div><h2>Read the intermediate pose</h2>
 <svg className="section" viewBox="0 0 280 130" role="img" aria-label="Section plot of the swinging crank and parked journal">
 <path className="arc" d="M151 115 A74 74 0 0 0 151 11"/><path className="datum" d="M98 65 H257 M98 10 V121"/>
 <circle cx="98" cy="65" r="4"/><path className="crank" d={`M98 65 L${98+p.y*.5} ${65+p.x*.5}`}/>
 <rect className={strike?"strike":"tip"} x={98+p.y*.5-2} y={45+p.x*.5} width="4" height="40"/>
 <rect className={input.outer?"outer":strike?"strike":"journal"} x={98+input.shaftMm*.5-5} y="60" width="10" height="10"/>
 <text x="4" y="63">Blade pivot</text><text x="173" y="88">Jackshaft journal</text>
 </svg>
 <p>The exact fixture checks the square journal lug, not the full damper. Crank-pivot axes are turned into the proof plane; the two contact bodies are at the same lateral depth. This is a synthetic section, not product geometry.</p>
 </section>
 <section className="panel rows"><div className="kicker">DECLARED STUDIES / NOT THE MOTION RECEIPT</div><h2>Fan and damper checks</h2>
 <div className="toggles"><label className="option"><input type="checkbox" checked={input.stretch} onChange={e=>edit({stretch:e.target.checked})}/> Stretched belt</label><label className="option"><input type="checkbox" checked={input.worn} onChange={e=>edit({worn:e.target.checked})}/> Worn pitch cam</label></div>
 <div className="scroll"><table><thead><tr><th>Requirement</th><th>Limit</th><th>Result</th><th>Status</th></tr></thead><tbody>{rows.map(([code,label,limit,value,status])=><tr key={label}><th><small>{code}</small> {label}</th><td>{limit}</td><td>{value}</td><td className={status}>{status}</td></tr>)}</tbody></table></div>
 <p>Separate scalar exercises on declared geometry. No airflow, weather, fan certification, spring or control timing proof. Opposed damper is parked for the motion check.</p>
 </section></div>
 <details className="panel"><summary>Checked witness JSON · copy fallback</summary><textarea readOnly aria-label="Checked witness JSON" value={!stale?run?.bytes??"":""} /></details>
 <footer><span>MUTINY / MOTION STUDY №184</span><span>SIMULATION ONLY · NO HARDWARE OR COMMISSIONING CLAIMS</span></footer>
 </main>
 </>;
}
createRoot(document.getElementById("root")!).render(<MutinyThemeProvider initialColorScheme="dark" presentation="standalone" applyToDocument><App/></MutinyThemeProvider>);
