// SPDX-License-Identifier: Apache-2.0
// Standalone toy: actual steering witness and actual independent replay, with a separate plan illustration.
import { deriveVehicleSteer, solveVehicleSteer } from "../../packages/bim-moves/src/geometry/vehicle-steer";
import { readVehicleSteerWitness } from "../../packages/bim-moves/src/geometry/vehicle-steer-witness";
import type { SteerBody, SteerRect, SteerTwist, VehicleSteerInput } from "../../packages/bim-moves/src/geometry/vehicle-steer-types";

type Rig = VehicleSteerInput["kind"];
type Pose = { x: number; y: number; yaw: number };
type Range = readonly [number, number] | null;
type Row = { status: string; value?: unknown; limit?: number; component?: string };
type Replay = ReturnType<typeof solveVehicleSteer>;

const rigs = [
  { key: "all-wheel", title: "Crab hauler", sub: "All-wheel steer · road", code: "01" },
  { key: "articulated", title: "Hinge loader", sub: "Articulated · off-road", code: "02" },
  { key: "differential", title: "Yard tug", sub: "Differential · two-side drive", code: "03" },
  { key: "mecanum", title: "Dock shuttle", sub: "Mecanum · four-wheel platform", code: "04" },
] as const;
const deg = (x: number) => x * Math.PI / 180;
const fresh = () => ({ mode: "all-wheel", obstacle: "off", hingeProgram: "steady", mecanumMode: "body", fl: -5, fr: 5, rl: 5, rr: -5, front: 25, rear: -15, speed: 1100, hinge: 30,
  left: 5, right: 8, vx: 450, vy: 420, w: 0.32, duration: 5, maxDiameter: 17000 });
let rig: Rig = "all-wheel", settings = fresh(), generation = 0;
let current: { input: VehicleSteerInput; witness: Replay; twists: readonly SteerTwist[]; json: string } | null = null;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const yard = document.getElementById("yard") as unknown as SVGSVGElement;
const controls = $("controls"), buttons = $("vehicles"), results = $("results");
const scrub = $<HTMLInputElement>("scrub"), jsonInput = $<HTMLTextAreaElement>("json"), copy = $<HTMLButtonElement>("copy");
const showJson = $<HTMLButtonElement>("showJson"), run = $<HTMLButtonElement>("run");
const jsonDetails = $<HTMLDetailsElement>("jsonDetails");
const fixed = (n: number, digits = 2) => Number.isFinite(n) ? n.toFixed(digits).replace(/\.?0+$/, "") : "—";
const nmm = (n: number) => Number.isFinite(n) ? n.toLocaleString("en", { maximumFractionDigits: 1 }) : "—";
const rangeText = (r: Range, empty: string) => r ? fixed(r[0]) + " to " + fixed(r[1]) + " s" : empty;
const esc = (x: unknown) => String(x).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c] ?? c));
const mid = (a: readonly [number, number]) => (a[0] + a[1]) / 2;
const pair = (a: unknown): a is readonly [number, number] => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite);

function makeInput(): VehicleSteerInput {
  const s = settings;
  // The centered post is inside the start footprint of every synthetic rig.
  const obstacles: VehicleSteerInput["obstacles"] = s.obstacle === "post" ? [{id:"post-P1",rect:[180,380,-150,150]}] :
    s.obstacle === "gate" ? [{id:"gate-G1",rect:[3900,4250,1300,4400]}] :
    s.obstacle === "corner-post" ? [{id:"corner-post",rect:[945,955,945,955]}] : [];
  const base = { start: { x: 0, y: 0, yaw: 0 }, obstacles, maxTurningDiameter: s.maxDiameter };
  switch (rig) {
    case "all-wheel": return {...base, kind:rig, body:[-2900,3400,-1060,1060],frontAxle:2400,rearAxle:2000,halfTrack:880,
      steerLimit:deg(42), program:[{ duration:s.duration,mode:s.mode === "crab" ? "crab" : "all-wheel",speed:s.speed,front:deg(s.front),rear:deg(s.mode === "crab" ? s.front : s.rear) }] };
    case "articulated": return {...base,kind:rig,frontBody:[-160,2590,-1025,1025],rearBody:[-2480,40,-1000,1000],frontAxle:1780,rearAxle:1620,hingeLimit:deg(42),
      program:s.hingeProgram === "change" ? [{duration:s.duration/2,speed:s.speed,hinge:deg(s.hinge)},
        {duration:s.duration/2,speed:s.speed,hinge:deg(s.hinge <= 55 ? s.hinge+5 : s.hinge-5)}] :
        [{duration:s.duration,speed:s.speed,hinge:deg(s.hinge)}] };
    case "differential": return {...base,kind:rig,body:[-1050,1450,-715,715],wheelRadius:180,track:1150,
      program:[{duration:s.duration,left:s.left,right:s.right}]};
    case "mecanum": return {...base,kind:rig,body:[-940,940,-630,630],wheelRadius:124,halfLength:690,halfWidth:500,wheelLimit:[14,14,14,14],
      program:[s.mecanumMode === "wheels" ? {duration:s.duration,wheels:[s.fl,s.fr,s.rl,s.rr]} :
        {duration:s.duration,command:{vx:s.vx,vy:s.vy,w:s.w}}]};
  }
}
function slider(key: keyof typeof settings, label: string, limits: readonly [number, number, number], unit: string) {
  const wrap = document.createElement("div"); wrap.className = "control";
  const input = document.createElement("input"), out = document.createElement("span"), labelEl = document.createElement("label");
  const labelText = document.createElement("span");
  input.id = "control-" + key;
  input.type = "range"; input.min = String(limits[0]); input.max = String(limits[1]); input.step = String(limits[2]); input.value = String(settings[key]);
  labelText.textContent = label; labelEl.htmlFor = input.id;
  out.textContent = input.value + unit; labelEl.append(labelText,out);wrap.append(labelEl,input);controls.append(wrap);
  input.addEventListener("input", () => { out.textContent = input.value + unit; Object.assign(settings,{ [key]: Number(input.value) }); markEdited(); });
}
function choice(key: "mode" | "obstacle" | "mecanumMode" | "hingeProgram", label: string, values: ReadonlyArray<readonly [string,string]>) {
  const wrap = document.createElement("div"); wrap.className = "control";
  const input = document.createElement("select"), labelEl = document.createElement("label"); input.id = "control-"+key; labelEl.htmlFor = input.id;
  labelEl.textContent = label;
  for (const [value,caption] of values) input.append(new Option(caption,value));
  input.value = String(settings[key]); wrap.append(labelEl,input); controls.append(wrap);
  input.addEventListener("change", () => { settings[key] = input.value; if (key === "mode" || key === "mecanumMode") { mountControls(); $(input.id).focus(); } markEdited(); });
}
function mountControls() {
  controls.replaceChildren();
  if (rig === "all-wheel") {
    choice("mode","Steering mode",[["all-wheel","Front/rear steer"],["crab","Crab · parallel axles"]]);
    slider("front",settings.mode === "crab" ? "Both axles" : "Front axle angle",[-55,55,1],"°");
    if (settings.mode !== "crab") slider("rear","Rear axle angle",[-55,55,1],"°");
    slider("speed","Forward speed",[0,2000,50]," mm/s");
  } else if (rig === "articulated") {
    choice("hingeProgram","Hinge program",[["steady","Hold the hinge angle"],["change","Change hinge midway · unsupported"]]);
    slider("hinge","Hinge angle",[-60,60,1],"°");
    slider("speed","Forward speed",[0,2000,50]," mm/s");
  } else if (rig === "differential") {
    slider("left","Left wheel rate",[-14,14,0.25]," rad/s");
    slider("right","Right wheel rate",[-14,14,0.25]," rad/s");
  } else {
    choice("mecanumMode","Drive input",[["body","Body velocity (inverse)"],["wheels","Written wheel rates (forward)"]]);
    if(settings.mecanumMode === "wheels") {
      slider("fl","Front-left wheel",[-16,16,.25]," rad/s"); slider("fr","Front-right wheel",[-16,16,.25]," rad/s");
      slider("rl","Rear-left wheel",[-16,16,.25]," rad/s"); slider("rr","Rear-right wheel",[-16,16,.25]," rad/s");
    } else {
      slider("vx","Forward command",[-1500,1500,25]," mm/s");
      slider("vy","Sideways command",[-1500,1500,25]," mm/s");
      slider("w","Yaw command",[-1.25,1.25,0.01]," rad/s");
    }
  }
  slider("duration","Program duration",[0.5,10,0.5]," s");
  // All rig defaults fit this stepping grid; allow a real failed requirement without changing a physical limit.
  slider("maxDiameter","Max turning circle",[1000,32000,250]," mm");
  choice("obstacle","Declared obstacles",[["off","Open training yard"],["gate","East service gate"],["post","Post at start · conflict control"],["corner-post","Diagonal post · mid-turn control"]]);
  const note = rig === "all-wheel" ? "Synthetic steering lock: 42°. In crab mode both axle angles match." :
    rig === "articulated" ? "Synthetic hinge limit: 42°. Assumes the hinge angle is held through this step." :
    rig === "differential" ? "Negative wheel rate reverses that side. Equal rates give no finite circle witness." :
    "Independent nominal command. Each synthetic wheel has a 14 rad/s limit.";
  $("programNote").textContent = note;
}
for (const item of rigs) {
  const b = document.createElement("button"); b.type = "button"; b.dataset.rig = item.key;
  b.innerHTML = esc(item.code + " / " + item.title) + "<small>"+esc(item.sub)+"</small>";
  b.setAttribute("aria-pressed", String(rig === item.key));
  b.addEventListener("click", () => {
    if (rig === item.key) return;
    rig = item.key; settings = fresh(); mountControls();
    for (const x of buttons.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x.dataset.rig === rig));
    markEdited();
  }); buttons.append(b);
}
function rowText(row: Row | undefined, unit: string): string {
  if (!row) return "";
  const value = pair(row.value) ? (unit === "°" ? row.value.map(x => fixed(x * 180 / Math.PI)).join(" to ") : row.value.map(x => nmm(x)).join(" to ")) + " " + unit : "";
  const limit = row.limit === undefined ? "" : (row.status === "met" ? "≤ " : row.status === "short" ? "> " : "limit ") + (unit === "°" ? fixed(row.limit * 180 / Math.PI) : nmm(row.limit)) + " " + unit;
  return [row.component, value, limit].filter(Boolean).join(" · ");
}
function resultRow(title: string, tag: string, state: "met" | "short" | "unknown", note: string) {
  const el = document.createElement("section"); el.className = "result";
  el.innerHTML = "<strong>"+esc(title)+" <span class=\"verdict "+state+"\">"+esc(tag)+"</span></strong><p>"+esc(note)+"</p>";
  results.append(el);
}
const labelStatus = (x: string | undefined): ["met" | "short" | "unknown", string] =>
  x === "met" ? ["met","Met"] : x === "short" ? ["short","Witnessed failure"] : ["unknown","Not proven"];

function showResults(w?: Replay) {
  results.replaceChildren();
  if (!w) {
    resultRow("Turning circle","Not checked","unknown","No current replayed evidence.");
    resultRow("Steering / wheel limits","Not checked","unknown","Run a check for the current controls.");
    resultRow("Obstacles","Not checked","unknown","No current clearance result.");
    return;
  }
  const travel = w.travel, obstacles = w.obstacles;
  const turn = travel.turning;
  const [turnStyle, turnLabel] = labelStatus(turn.status);
  const limit = turn.limit === null ? "No diameter limit verified." : (turn.status === "met" ? "≤ " : turn.status === "short" ? "> " : "Maximum ") + nmm(turn.limit) + " mm.";
  resultRow("Turning circle",turnLabel,turnStyle,pair(turn.value) ?
    "Outer footprint diameter: " + turn.value.map(nmm).join(" to ") + " mm. " + limit :
    "No supported full-circle diameter witness for this drive. " + limit);
  const all = travel.gates.map(x => x.gate);
  // No invented gate for the differential rig; it declares drive rates, not a maximum wheel rate.
  const gate = all.find(x => x.status === "short") ?? all.find(x => x.status === "not proven") ?? all[0];
  const unit = gate?.kind === "wheels" ? "rad/s" : "°";
  const [gateStyle, gateLabel] = labelStatus(gate?.status);
  resultRow("Steering / wheel limits",gate ? gateLabel : "Not applicable",gateStyle,
    gate ? rowText(gate,unit) || "The declared limit could not be verified." : "No steering-stop or wheel-rate limit was declared for this program.");
  const obstacleTag = obstacles.verdict === "Clear" ? "Met" : obstacles.verdict === "Blocked" ? "Witnessed failure" : "Not proven";
  const obstacleStyle = obstacles.verdict === "Clear" ? "met" : obstacles.verdict === "Blocked" ? "short" : "unknown";
  const hit = obstacles.contact;
  const clearance = obstacles.clearRange ? "Clear prefix: " + rangeText(obstacles.clearRange,"") : "No clear prefix established (empty prefix)";
  resultRow("Obstacles",obstacleTag,obstacleStyle,hit ?
    "Contact with " + hit.obstacle + " (" + hit.body + ") at " + fixed(hit.at) + " s. " + clearance + "." :
    clearance + "." + (obstacles.stop ? " Stop: " + obstacles.stop + "." : ""));
}
function markEdited() {
  generation++; current = null;
  scrub.disabled = true; scrub.value = "0"; $("scrubLabel").textContent = "Not checked";
  copy.disabled = showJson.disabled = true;
  jsonInput.value = ""; jsonDetails.open = false; $("copyStatus").textContent = "";
  $("requested").textContent = "0 to " + fixed(settings.duration) + " s";
  $("verified").textContent = "Not checked";
  $("solverVerdict").textContent = $("stopReason").textContent = $("readerResult").textContent = "Not checked";
  $("runNote").textContent = "Controls changed. Run again; the previous witness is no longer current.";
  showResults(); draw(makeInput(),[],0,null,null);
}
function runCheck() {
  const input = makeInput();
  try {
    const witness = solveVehicleSteer(input);
    // Check the serialization we give to the user, not the earlier JS object.
    const json = JSON.stringify(witness, null, 2);
    const replay = readVehicleSteerWitness(JSON.parse(json),input);
    if (!replay.accepted) throw new Error("Independent replay refused: " + replay.reason);
    const twists = deriveVehicleSteer(input).twists;
    current = { input,witness,twists,json };
    const travel = witness.travel;
    $("requested").textContent = rangeText(travel.requestedRange,"No range requested");
    $("verified").textContent = rangeText(travel.verifiedRange,"No verified prefix");
    $("runNote").textContent = "Independent replay accepted." + (!travel.verifiedRange
      ? " No verified travel (empty prefix)." : travel.verifiedRange[1] < (travel.requestedRange?.[1] ?? 0)
        ? " Only a prefix of the requested travel was verified." : "");
    $("solverVerdict").textContent = witness.obstacles.verdict;
    $("stopReason").textContent = witness.obstacles.stop ?? "None";
    $("readerResult").textContent = "Accepted";
    jsonInput.value = json; copy.disabled = showJson.disabled = false;
    const tmax = travel.requestedRange?.[1] ?? 0;
    scrub.disabled = tmax <= 0 || !twists.length;
    scrub.value = String(Math.round(Math.min(1,((travel.verifiedRange?.[1] ?? 0) / (tmax || 1))) * 700));
    $("copyStatus").textContent = "";
    showResults(witness); updatePlan();
  } catch(e) {
    markEdited();
    $("readerResult").textContent = "Rejected";
    $("runNote").textContent = "No accepted witness: " + (e instanceof Error ? e.message : String(e));
  }
}
run.addEventListener("click",runCheck);
$("reset").addEventListener("click",() => { settings = fresh(); mountControls(); markEdited(); });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
  b.addEventListener("click", () => {
    settings=fresh();
    if (b.dataset.preset === "short") {
      settings.maxDiameter=1000;
      settings.obstacle=rig === "differential" ? "corner-post" : "post";
      if(rig === "differential") { settings.left=-1; settings.right=1; }
    } else if (b.dataset.preset === "unknown") {
      if(rig === "all-wheel") settings.mode="crab";
      if(rig === "articulated") settings.hingeProgram="change";
      if(rig === "differential") settings.left=settings.right;
      if(rig === "mecanum") { settings.mecanumMode="wheels"; settings.fl=-4; }
    }
    mountControls(); markEdited(); runCheck();
  });
}
scrub.addEventListener("input",updatePlan);
showJson.addEventListener("click",() => {
  if (!current) return;
  jsonDetails.open = true; jsonInput.focus(); jsonInput.select();
});
copy.addEventListener("click",async () => {
  if (!current) return;
  const ticket = generation, artifact = current.json;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(artifact);
    if (ticket === generation && current?.json === artifact) $("copyStatus").textContent = "Copied exact replayed witness.";
  } catch {
    if (ticket !== generation || current?.json !== artifact) return;
    jsonDetails.open = true; jsonInput.focus(); jsonInput.select();
    $("copyStatus").textContent = "Clipboard unavailable. JSON selected; copy it manually.";
  }
});

function bodies(input: VehicleSteerInput): readonly SteerBody[] {
  if (input.kind !== "articulated") return [{id:"body",rect:input.body,yaw:[0,0]}];
  return [{id:"front",rect:input.frontBody,yaw:[0,0]},{id:"rear",rect:input.rearBody,yaw:[0,0]}];
}
// Only used for the visual plan. The proof above uses the interval solver/checker, not these sampled points.
function advance(p: Pose, g: SteerTwist, t: number): Pose {
  const vx=mid(g.vx),vy=mid(g.vy), w=mid(g.w);
  const q = w*t;
  const a = Math.abs(q) < 1e-8 ? t : Math.sin(q)/w;
  const b = Math.abs(q) < 1e-8 ? q*t/2 : (1-Math.cos(q))/w;
  const dx=a*vx-b*vy,dy=b*vx+a*vy;
  return {x:p.x+Math.cos(p.yaw)*dx-Math.sin(p.yaw)*dy,y:p.y+Math.sin(p.yaw)*dx+Math.cos(p.yaw)*dy,yaw:p.yaw+q};
}
function corners(p: Pose,r: SteerRect,yaw = 0): Array<readonly [number,number]> {
  const c = Math.cos(p.yaw+yaw),s = Math.sin(p.yaw+yaw);
  return ([[r[0],r[2]],[r[1],r[2]],[r[1],r[3]],[r[0],r[3]]] as const).map(([x,y])=>[p.x+c*x-s*y,p.y+s*x+c*y]);
}
function sample(input:VehicleSteerInput, gs: readonly SteerTwist[], time: number) {
  let p = {...input.start}, remaining=time;
  for (const g of gs) {
    if (remaining <= g.duration) return {pose:advance(p,g,Math.max(0,remaining)),bodies:g.bodies};
    p=advance(p,g,g.duration); remaining-=g.duration;
  }
  return {pose:p,bodies:gs.at(-1)?.bodies ?? bodies(input)};
}
function draw(input:VehicleSteerInput, gs: readonly SteerTwist[], time: number, verified:Range, contact:Replay["obstacles"]["contact"]) {
  const horizon=gs.reduce((s,g)=>s+g.duration,0);
  const verifiedTo=Math.min(horizon,verified?.[1]??0);
  const count=72;
  const all=Array.from({length:count+1},(_,i)=>sample(input,gs,i*horizon/count));
  const prefix=verified && verifiedTo > 0 ? Array.from({length:count+1},(_,i)=>sample(input,gs,i*verifiedTo/count)) : [];
  const selected=sample(input,gs,Math.min(time,horizon));
  const contactPose = contact ? sample(input,gs,contact.at).pose : null;
  const footprint=[...all.flatMap(q=>q.bodies.flatMap(b=>corners(q.pose,b.rect,mid(b.yaw)))),
    ...input.obstacles.flatMap(o=>corners({x:0,y:0,yaw:0},o.rect)),
    [-3300,-2900],[6700,4900]];
  const minx=Math.min(...footprint.map(p=>p[0]))-450,maxx=Math.max(...footprint.map(p=>p[0]))+450;
  const miny=Math.min(...footprint.map(p=>p[1]))-450,maxy=Math.max(...footprint.map(p=>p[1]))+450;
  const zoom=Math.min(570/(maxx-minx),330/(maxy-miny));
  const px=(x:number)=>320+(x-(minx+maxx)/2)*zoom;
  const py=(y:number)=>188-(y-(miny+maxy)/2)*zoom;
  const pairStr=(p:readonly [number,number])=>px(p[0]).toFixed(1)+","+py(p[1]).toFixed(1);
  const line=(x1:number,y1:number,x2:number,y2:number,sty:string)=>"<line x1=\""+px(x1)+"\" y1=\""+py(y1)+"\" x2=\""+px(x2)+"\" y2=\""+py(y2)+"\" "+sty+"/>";
  const points=(xs:typeof all)=>xs.map(x=>pairStr([x.pose.x,x.pose.y])).join(" ");
  const shapes:string[]=[];
  shapes.push('<rect width="640" height="376" fill="#0b1b23"/>');
  for (let x=Math.ceil(minx/1000)*1000; x<maxx; x+=1000) shapes.push(line(x,miny,x,maxy,'stroke="#29434b" opacity=".66"'));
  for (let y=Math.ceil(miny/1000)*1000; y<maxy; y+=1000) shapes.push(line(minx,y,maxx,y,'stroke="#29434b" opacity=".66"'));
  shapes.push(line(minx,0,maxx,0,'stroke="#547077" stroke-dasharray="4 5" opacity=".72"'));
  shapes.push(line(0,miny,0,maxy,'stroke="#547077" stroke-dasharray="4 5" opacity=".72"'));
  for(const o of input.obstacles) {
    const w=(o.rect[1]-o.rect[0])*zoom,h=(o.rect[3]-o.rect[2])*zoom, x=px(o.rect[0]),y=py(o.rect[3]);
    shapes.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#ffc46b" fill-opacity=".2" stroke="#ffc46b" stroke-width="1.8"/>');
    shapes.push('<text x="'+(x+5)+'" y="'+(y-5)+'" fill="#ffc46b" font-size="10">'+esc(o.id)+'</text>');
  }
  if(horizon>0) {
    shapes.push('<polyline points="'+points(all)+'" fill="none" stroke="#98aeb4" opacity=".85" stroke-dasharray="5 4" stroke-width="2"/>');
    if(prefix.length) shapes.push('<polyline points="'+points(prefix)+'" fill="none" stroke="#77e5cf" stroke-width="2.5"/>');
  }
  const sel=selected.pose, colors=["#77e5cf","#83aefa"];
  selected.bodies.forEach((b,i)=>{
    const fill=colors[i%colors.length]!;
    shapes.push('<polygon points="'+corners(sel,b.rect,mid(b.yaw)).map(pairStr).join(" ")+'" fill="'+fill+'" fill-opacity=".21" stroke="'+fill+'" stroke-width="1.8"/>');
  });
  const nose=[sel.x+Math.cos(sel.yaw)*550,sel.y+Math.sin(sel.yaw)*550] as const;
  shapes.push(line(sel.x,sel.y,nose[0],nose[1],'stroke="#e9f6ee" stroke-width="2"'));
  shapes.push('<circle cx="'+px(sel.x)+'" cy="'+py(sel.y)+'" r="4" fill="#e9f6ee"/>');
  if(contactPose) shapes.push('<circle cx="'+px(contactPose.x)+'" cy="'+py(contactPose.y)+'" r="8" fill="none" stroke="#ff9b91" stroke-width="2"/>');
  shapes.push('<text x="15" y="23" fill="#a8b9ba" font-size="11" letter-spacing="1">TOP VIEW · +X → · +Y ↑</text>');
  shapes.push('<line x1="17" y1="350" x2="'+(17+1000*zoom)+'" y2="350" stroke="#a8b9ba" stroke-width="2"/><text x="17" y="366" fill="#a8b9ba" font-size="10">1 m</text>');
  yard.innerHTML = shapes.join("");
}
function updatePlan() {
  if (!current) return;
  const w = current.witness;
  const time = (w.travel.requestedRange?.[1] ?? 0) * Number(scrub.value) / 1000;
  const horizon=current.twists.reduce((s,g)=>s+g.duration,0);
  $("scrubLabel").textContent= fixed(time) + " s" + (time>horizon ? " · no pose beyond stop" : "");
  draw(current.input,current.twists,time,w.travel.verifiedRange,w.obstacles.contact);
}
mountControls();
markEdited();
runCheck();
