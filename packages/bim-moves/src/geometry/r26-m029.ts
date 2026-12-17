// SPDX-License-Identifier: Apache-2.0
/** №174: serialized teaching rack. The R25 card receipt is an independently
 * checked reference table, NOT a certificate of force or fit for this rack.
 * Each installed finger has a finite pad and a signed working face. The
 * reachability proof below consumes those faces, not card names. */
import { canonicalJson,sha256HexOf } from "@permitzip/bim-kernel";
import { solveGraph } from "./joint-graph";
import { readGraph } from "./joint-graph-witness";
import { type LockKit } from "./r25-m029-case";
import { sameLockCase } from "./r25-m029-case-witness";
import { lockActions,proveLockTruth,readLockTruth,type LockCard,type LockState,type LockStep,type LockTruthReceipt } from "./r25-m029-truth";
import { drawRack,rackQuestions,type Rack } from "./r26-m029-drawing";
import { checkRackBinding } from "./r26-m029-witness";

type Grade="met"|"short"|"not proven";
type Part={id:string;contact:string;status:Grade;fitUm:number;strokeUm:number;marginUm:number;forceMarginMn:number};
const hash=(v:unknown)=>"sha256:"+sha256HexOf(canonicalJson(v));

/** Exact mN / μm / N.mm ticks. All coefficients are integers or small
 * dyadics. The contact ratings are declared, not inferred material strength.
 * Contact faces are frictionless except for the split hub drive, guides
 * and drag pad. A stopped button delivers <=3 N AT the selector. */
function law() {
  return {
    contactN:[90,110],facePressureMPa:[150,180],hubMu:[0,.0625],rollerMu:[0,0],
    padMu:[.25,.25],padNormalN:[20,24],boltAxialN:[-3,3],selectorDragN:[1,2],
    fingerSpringMn:[1250,1500],fingerRateMnPerMm:[62.5,125],guideDragMn:[0,500],
    buttonFaceMn:[2500,3000],insideNmm:[500,740],outsideNmm:500,commandNmm:800,
  } as const;
}

function inScope(k:LockKit,p:number,b:LockTruthReceipt) {
  if(!Number.isInteger(p)||p<0||p>800) return "outside-play-chart";
  if(k.fitOffsetMm!==0 || !b.rows.length) return b.reason;
  const bolt=k.thumbturn==="bolt" || ["bolt","combined"].includes(k.outsideCam);
  const slide=k.stops || k.thumbturn==="switch" || k.insideCam==="switch" ||
    ["switch","release","lockOnly"].includes(k.outsideCam);
  if((k.link||bolt)&&!k.deadbolt || slide&&k.dog!=="switch" || k.deadbolt&&!bolt)
    return "unsupported-receiver-set";
  return null;
}

function transfer(r:Rack,b:LockTruthReceipt,p:number) {
  const k=b.kit, parts:Part[]=[], l=law();
  // A shared disk drives all engaged branches. Bound every connected
  // load at once, including the blade, dog reset, pad and return springs.
  const latch=1000*b.physics.latch.forces!.normalMaxN;
  const selector=l.selectorDragN[1]*1000;
  const pad=l.padMu[1]*l.padNormalN[1]*1000;
  const plate=pad+1.5*(1000*l.boltAxialN[1]+(k.dog==="switch"?selector:0));
  const reserve=l.contactN[0]*1000;
  const inputs=new Map<string,number>();
  function add(id:string,contact:string,strokeUm:number,marginUm:number,forceMarginMn:number){
    const selected=r.hulls.filter(h=>h.part===id);
    const fitUm=Math.min(...selected.flatMap(a=>r.hulls.filter(b=>a.joint!==b.joint &&
      !r.contact.some(([x,y])=>x===a.id&&y===b.id||x===b.id&&y===a.id)).map(b=>
        Math.max(...a.lo.map((x,i)=>Math.max(x-b.hi[i]!,b.lo[i]!-a.hi[i]!)))*1000)));
    const status:Grade=marginUm<0?"short":marginUm>0&&forceMarginMn>0&&fitUm>0?"met":"not proven";
    parts.push({id,contact,strokeUm,fitUm,marginUm,forceMarginMn,status});
  }
  for(const f of r.fingers) {
    const stroke=f.bar==="dog"?4:12;
    const drive=f.bar==="dog"?selector:f.bar==="plate"?plate:latch;
    const depth=(stroke===4?500:1500)-p;
    const force=Math.max(0,depth)*2*l.facePressureMPa[0]-(f.radius?drive:l.buttonFaceMn[1]);
    const arm=f.radius===15?15+14*l.hubMu[1]:f.radius;
    // One spring per independent U, not per tooth of a common U.
    const separate=f.id!=="key.latch" || k.outsideCam!=="combined";
    const spring=separate ? l.fingerSpringMn[1]+l.fingerRateMnPerMm[1]*stroke+l.guideDragMn[1] : 0;
    const key=f.rotor+(f.sign>0?"+":"-");
    if (f.radius) inputs.set(key,(inputs.get(key)??0)+arm*(drive+spring));
    const name=f.bar==="yoke"?"retractor":f.bar==="plate"?"dwell plate":"outside dog";
    // Both key teeth also share one pin. Size its common normal,
    // not just the pressure at this individual terminal.
    const common=k.outsideCam==="combined" && (f.id==="key.pull" || f.id==="key.latch");
    const pin=common ? plate+latch+3500 : drive+spring;
    add(f.id,(f.sign===1?"Advance":"Reverse")+" → "+name,Math.max(0,stroke-f.gap)*1000,
      f.gap ? (stroke-f.gap)*1000:depth,Math.min(force,reserve-pin));
  }
  const torques=Array.from(inputs,([port,peak])=>{
    const hub=port==="outer+"||port==="innerHub+";
    const available=1000*(hub?port==="innerHub+"&&k.link?l.insideNmm[1]:l.outsideNmm:l.commandNmm);
    const demand=peak+(hub?36000:0); // mN.mm, includes bearing drag + hub spring
    return {port,demand,available,reserve:available-demand};
  });
  add("latch.tail","Retractor → tail · 2 mm pickup",10000,2000,reserve-latch);
  if(k.guard) add("guard","Plunger / retractor → blade → heel",2000,1000,20000);
  if(k.dog!=="none") add("dog","Outside collar → dog tooth",k.dog==="fixed"?0:4000,1000,reserve-62500);
  if(k.deadbolt) {
    add("plate","Dwell jaws → bolt runner",12000,2000,reserve-plate);
    add("bolt","Runner → stop · axial hold",12000,2000,20000);
    if(k.dog==="switch") add("selector","Bolt ridge / plate lip → outside dog",4000,2000,reserve-2*selector);
  }
  return {parts,torques};
}

/** Build the as-fitted graph from the available working faces. A single
 * command is followed by full release; plate and selector are retained.
 * A ridge sweep opens the selector only on an actual bolt traversal;
 * the secondary 4 mm pin permits a repeated release at the parked stop. */
function table(k:LockKit,r:Rack,parts:Part[]) {
  const states:LockState[]=[{door:"closed",dog:k.dog==="fixed",bolt:false}], rows:LockStep[]=[];
  const acts=new Set(r.fingers.filter(f=>parts.some(a=>a.id===f.id&&a.status==="met")).map(f=>f.id));
  const movable=k.dog==="switch";
  for(const [from,state] of states.entries()) for(const action of lockActions) {
    const after={...state};
    const prefix=action.startsWith("key")?"key":action.startsWith("turn")?"turn":
      action.startsWith("inner")?"inner":"stops";
    const release=action.endsWith("Unlock");
    let latch=false;
    if(action==="inside"){
      latch=acts.has("inside");
      if(state.bolt && acts.has("inside.link")){
        after.bolt=false;
        if(movable) after.dog=false;
      }
    }else if(action==="outside") latch=!state.dog && acts.has("outside");
    else if(action==="door"){
      if(!state.bolt) after.door="closed";
    }else{
      latch=release && acts.has(prefix+".latch");
      if(acts.has(prefix+(release?".pull":".throw"))) {
        after.bolt=!release;
        if(movable && (!release || state.bolt || acts.has(prefix+".dog"))) after.dog=!release;
      }
      if(!after.bolt && movable && acts.has(prefix+(release?".release":".lock"))) after.dog=!release;
    }
    if(latch&&!after.bolt) after.door="open";
    let to=states.findIndex(v=>v.door===after.door && v.dog===after.dog && v.bolt===after.bolt);
    if(to<0) to=states.push(after)-1;
    rows.push({from,action,after,to,latch,bolt:state.bolt&&!after.bolt,relocks:latch&&after.dog});
  }
  return {states,rows};
}

/** All joins of both piecewise-linear profiles in sixth-mm ticks.
 * At every q, d lies in [ridge, keeper]. The roller over that lip
 * never jams: ridge <= keeper at both ends of each affine cell.
 * At q=0 d=0; the ridge forces d=4 on the crossing before it falls
 * away. Coulomb retention keeps d=4 until a reverse/independent push. */
function profiles(k:LockKit) {
  const cap=(x:number,n:number)=>Math.min(n,Math.max(0,x));
  const latch=[0,1,2,12].map(s=>({s,tail:Math.max(0,s-2),lift:k.guard?cap(s,2):null}));
  const bolt=k.deadbolt?[0,12,16,24,32,40,56,60,72].map(q6=>{
    const out6=cap((q6-12)*1.5,72);
    const ridge6=k.dog==="switch"?cap(Math.min(out6-6,66-out6),24):null;
    const keeper6=k.dog==="switch"?cap(q6,24):null;
    return {q6,out6,ridge6,keeper6};
  }):[];
  return {latch,bolt};
}

/** End loads are separate rest tests. Three independent return margins
 * are needed: hub under separation, finger following the pin, and the
 * positive Jacobian after allowing tangential friction. */
function mechanics(b:LockTruthReceipt,parts:Part[],rows:LockStep[]){
  const k=b.kit, l=law(), h=b.physics.latch.input;
  const test=(id:string)=>parts.find(f=>f.id===id)!;
  const pass=(id:string)=>test(id).status==="met";
  const fail=rows.findIndex(r=>r.action==="inside" && (!r.latch || r.after.bolt));
  const capacity=h.toothCapacityN[0],endN=h.endLoadN[1];
  const margins={
    leverNmm:h.hubPreloadNmm[0]-h.bearingDragNmm[1],
    armUm:9000-14000*l.hubMu[1],
    followerMn:l.fingerSpringMn[0]-l.guideDragMn[1],
    yokeMn:1000*h.yokePreloadN[0]-l.guideDragMn[1],
    tailMn:1000*h.latchPreloadN[0]-l.guideDragMn[1],
    bladeMn:k.guard?1000*h.liftPreloadN[0]-l.guideDragMn[1]:null,
    plungerMn:k.guard?1000*(h.plungerPreloadN[0]-1.75)-l.guideDragMn[1]:null,
    guardHoldMn:k.guard?1000*(capacity-endN):null,
    boltHoldMn:k.deadbolt?1000*(b.physics.deadbolt.proof!.fixture.bearingN[0]-endN):null,
    brakeMn:k.deadbolt?1000*(l.padMu[0]*l.padNormalN[0]-1.5*l.boltAxialN[1]):null,
    stopMn:k.deadbolt&&k.stops?1000*l.padMu[0]*l.padNormalN[0]-l.buttonFaceMn[1]:null
  };
  const req=(status:Grade|"absent",reason:string,index:number|null=null)=>({status,reason,index});
  const end=profiles(k).bolt;
  const inside=pass("inside")&&test("latch.tail").strokeUm===10000&&
    (!k.deadbolt||k.link&&pass("inside.link")&&end.at(-1)!.out6===72);
  const flat=!k.deadbolt||end.slice(0,2).every(x=>x.out6===0)&&end.slice(-2).every(x=>x.out6===72);
  const returns=k.insideSpring&&k.outsideSpring&&Object.values(margins).every(m=>m===null||m>0);
  return {margins,safety:{
    inside:fail>=0?req("short","one-stroke-incomplete",fail):
      req(inside?"met":"not proven","all-reachable-inside-strokes"),
    guard:req(!k.guard?"short":pass("guard")&&margins.guardHoldMn!>0?"met":"not proven","latch-end-load"),
    bolt:!k.deadbolt?req("absent","no-bolt"):req(flat&&pass("bolt")&&margins.boltHoldMn!>0?"met":"not proven","bolt-end-load"),
    returns:req(returns?"met":"not proven","both-free-hub-returns")
  }};
}

export function proveLockTransfer(kit:LockKit,target:LockCard,playUm=100) {
  if(!Number.isFinite(playUm)) throw TypeError("finite play required");
  const baseline=proveLockTruth(kit,target);
  const stop=inScope(kit,playUm,baseline);
  const rack:Rack=stop?{hulls:[],contact:[],fingers:[]}:drawRack(kit);
  const graphs=stop?[]:rackQuestions(rack).map(q=>solveGraph(q));
  const fit=!stop && graphs.every(g=>g.summary.verdict==="clear");
  const {parts,torques}=fit?transfer(rack,baseline,playUm):{parts:[],torques:[]};
  const unresolved=parts.find(x=>x.status==="not proven");
  const miss=parts.find(x=>x.status==="short" && (x.id!=="key.release" || kit.outsideCam!=="lockOnly"));
  const run=fit && !miss && !unresolved && torques.every(t=>t.reserve>0);
  const {states,rows}=run?table(kit,rack,parts):{states:[],rows:[]};
  if (run && (!sameLockCase(rows,baseline.rows)||!sameLockCase(states,baseline.states))) throw Error("unbound transition");
  const reason=stop??(!fit?"swept-fit":miss?miss.id+":face-miss":unresolved?unresolved.id+":edge-or-pressure":
    !run?"input-budget":baseline.reason);
  const verdict:Grade=miss?"short":run?baseline.verdict:"not proven";
  const held={status:"not proven" as const,reason,index:null};
  const {safety,margins}=run?mechanics(baseline,parts,rows):
    {safety:{inside:held,guard:held,bolt:held,returns:held},margins:null};
  if(run && !sameLockCase(safety,baseline.safety)) throw Error("unsupported rest contract");
  const parked=miss?.id==="key.dog" && kit.stops;
  const counterexample=miss?{trace:parked?["stopLock","keyUnlock"]:[miss.id],
    detail:"At "+playUm+" µm setback the full stroke misses the receiving face by "+(-miss.marginUm)+" µm."+
      (parked?" Only key.dog is trimmed: the parked plate never traverses the reset ridge, so the dog stays engaged.":"")}:
    run && verdict==="short"?{trace:[baseline.reason],detail:"See the first differing reachable row or the failed rest test."}:null;
  const answer={schema:"mutiny.spatial/3",kind:"M029-transfer-rack",kit:baseline.kit,target,playUm,laws:law(),
    requested:"all reachable states × 11 actions",verified:rows.length,verdict,reason,safety,
    counterexample,states,rows,parts,torques,margins,profiles:fit?profiles(kit):null} as const;
  const body={...answer,digest:hash(answer),...rack,graphs,baseline};
  return {...body,storedDigest:hash(body)};
}
export type LockTransferReceipt=ReturnType<typeof proveLockTransfer>;

/** Composite public reader: both native zero-import readers are mandatory.
 * Neither a nominal card match nor an altered, re-sealed rack suffices. */
export function readLockTransfer(raw:unknown,expected:LockKit,target:LockCard,playUm=100):boolean {
  try {
    const v=raw as LockTransferReceipt;
    const {storedDigest,...body}=v;
    const {baseline,graphs,digest,hulls,contact,fingers,...answer}=body;
    if(!sameLockCase(expected,v.kit)||target!==v.target||playUm!==v.playUm||
      !readLockTruth(baseline,expected,target)) return false;
    const rack=inScope(expected,playUm,baseline)?null:drawRack(expected);
    if(!sameLockCase(rack??{hulls:[],contact:[],fingers:[]},{hulls,contact,fingers})) return false;
    const pages=rack?rackQuestions(rack):[];
    if(graphs.length!==pages.length || !pages.every((q,i)=>readGraph(graphs[i]!,q).status==="ok")) return false;
    return checkRackBinding(answer,baseline,{hulls,contact,fingers},graphs) &&
      digest===hash(answer) && storedDigest===hash(body);
  }catch{return false;}
}
