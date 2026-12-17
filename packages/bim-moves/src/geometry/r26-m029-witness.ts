// SPDX-License-Identifier: Apache-2.0
/**
 * Standalone transfer lemma. The public reader additionally binds the
 * incoming kit to the frozen drawing, G2 pairs and R25 component readers.
 * Recompute pressure, combined loading and the contact charts here. No
 * replay of producer decisions, no digest check in this lemma.
 */
type K={insideSpring:boolean;outsideSpring:boolean;guard:boolean;dog:string;stops:boolean;
  outsideCam:string;insideCam:string;thumbturn:string;deadbolt:boolean;link:boolean;fitOffsetMm:number};
type Grade="met"|"short"|"not proven";
type State={door:string;dog:boolean;bolt:boolean};
type Row={from:number;to:number;action:string;after:State;latch:boolean;bolt:boolean;relocks:boolean};
type Baseline={physics:{
  latch:{input:{endLoadN:number[];toothCapacityN:number[];hubPreloadNmm:number[];bearingDragNmm:number[];
    yokePreloadN:number[];latchPreloadN:number[];liftPreloadN:number[];plungerPreloadN:number[]}};
  deadbolt:{proof:{fixture:{bearingN:number[]}}|null}};
  kit:K;target:string;verdict:Grade;reason:string;states:State[];rows:Row[];safety:unknown};
type Hull={id:string;joint:string;part:string;lo:number[];hi:number[]};
type Rack={hulls:Hull[];contact:string[][];fingers:{id:string;rotor:string;bar:string;sign:number;radius:number;gap:number}[]};
type Part={id:string;contact:string;strokeUm:number;marginUm:number;forceMarginMn:number;fitUm:number;status:Grade};

function eq(a:unknown,b:unknown):boolean{
  if(typeof a==="number")return Number.isFinite(a)&&a===b;
  if(a===null||typeof a!=="object")return a===b;
  if(!b||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  if(Array.isArray(a)&&(keys.length!==a.length||a.length!==(b as unknown[]).length))return false;
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&
    eq((a as Record<string,unknown>)[key],(b as Record<string,unknown>)[key]));
}
function demand(test:boolean){if(!test)throw Error("rack inconsistency");}

// Check the continuous contact inequalities from drawing coordinates.
// The rack consists of rectangles except the analytic faces below. Check
// EVERY unjoined separation again in exact half-mm lattice coordinates.
function clearances(r:Rack) {
  const fit=new Map<string,number>(), mates=new Set<string>();
  for(const [x,y] of r.contact) {mates.add(x+"/"+y);mates.add(y+"/"+x);}
  for(const a of r.hulls) for(const b of r.hulls){
    if(a.joint===b.joint||mates.has(a.id+"/"+b.id))continue;
    let best=0;
    for(const j of [0,1,2]) best=Math.max(best,a.lo[j]!-b.hi[j]!,b.lo[j]!-a.hi[j]!);
    demand(best>0);fit.set(a.part,Math.min(fit.get(a.part)??Infinity,1000*best));
  }
  return fit;
}

function faces(k:K,r:Rack) {
  const at=(id:string)=>r.hulls.find(h=>h.id===id)!;
  const pairs:string[][]=[];
  function contact(id:string,other:string) {
    const a=at(id),b=at(other);
    demand(a.joint!==b.joint&&Math.max(a.lo[2]!,b.lo[2]!)<Math.min(a.hi[2]!,b.hi[2]!));
    pairs.push([id,other]);
  }
  for(const f of r.fingers) {
    const tip=at(f.id+".tip"),bar=at(f.bar),s=f.sign;
    const length=f.bar==="dog"?4:12, half=length/2+1;
    const edge=s>0?tip.hi[0]!-length:-tip.lo[0]!-length;
    // Exact normal gap on a full positive drive is initial gap +
    // receiver displacement - finger advance. A zero-gap face moves
    // the receiver as max(old,advance); reverse is min(old,L-advance).
    demand(edge===-half-f.gap && bar.lo[0]===-half && bar.hi[0]===half);
    demand((tip.hi[1]!-bar.lo[1]!)===(length===4?.5:1.5));
    demand((tip.hi[2]!-tip.lo[2]!)===2 && bar.hi[2]!>=tip.hi[2]! && bar.lo[2]!<=tip.lo[2]!);
    if(f.radius) {
      const pad=at(tip.joint+".pad"),pin=at(f.rotor+":"+f.radius);
      // The half-angle chart t in [0,T] gives signed pin advance
      // 2Rt/(1+t²), nondecreasing as 1-t²>=0. Tangential coordinate
      // stays in [-R,0]. Opposite rod retreats away on this stroke.
      const t=f.radius===15?.5:1;
      demand(2*f.radius*t===length*(1+t*t));
      demand(pad.lo[1]!<-f.radius && pad.hi[1]!>0 && (s>0?pad.lo[0]===1:pad.hi[0]===-1));
      demand(pin.lo[0]!<=-length-1 && pin.hi[0]!>=length+1 && pin.lo[1]!<=-f.radius-1 &&
        pin.hi[1]!>=1 && pin.lo[2]!<=pad.lo[2]! && pin.hi[2]!>=pad.hi[2]!);
      if(tip.joint===f.id) contact(pad.id,pin.id);
    }
    if(!f.gap) contact(tip.id,f.bar); else demand(f.id==="key.release" && f.gap>length);
  }
  if(k.dog!=="none"){
    contact("lug","dog.tooth");
    // Rib at x=7+d. The r=1 rim at 8cos touches y=1 at rest;
    // velocity 8 in the +Y direction. At d=4 min x=11 exceeds 9.
    demand(at("lug").hi[0]===9&&at("dog.tooth").lo[0]===7&&at("dog.tooth").lo[1]===1);
  }
  contact("tail","yoke");
  if(k.guard){
    contact("blade","tail");contact("blade","yoke");contact("ramp","bridge");contact("plunger","bridge");
    demand(at("bridge").lo[1]===39 && at("blade").lo[0]===-1 && at("blade").lo[1]===36 &&
      at("tail").hi[1]===37 && at("tail").lo[0]===-3);
  }
  if(k.deadbolt){
    contact("jaw.lower","bolt");contact("jaw.upper","bolt");
    demand(at("bolt").lo[0]===0&&at("bolt").hi[0]===2&&at("bolt").lo[1]===69&&at("bolt").hi[1]===83);
    if(k.dog==="switch"){
      contact("keeper.lip","dog");contact("reset.ridge","dog");
      demand(at("keeper.lip").lo[0]===-1&&at("reset.ridge").hi[0]===1&&at("dog").lo[1]===95&&at("dog").hi[1]===97);
    }
  }
  demand(eq(pairs,r.contact));
}

// Rebuild support extrema at both ends of every linear cell. The lower
// jaw has maximum under the runner at X=0, upper has minimum at X=2.
// At both corners the clearance is zero, not a permissible penetration.
function cells(k:K){
  const latch=[0,1,2,12].map(s=>{
    const tail=s<=2?0:s-2,lift=k.guard?(s>2?2:s):null;
    // At rest under load the blade edge is flush with the heel and
    // overlaps by 1. Raising it to 2 leaves 1 running clearance.
    // For s<=1 even the yoke ends at -4, before the blade at -1.
    demand(s<=1? s-5 < -1 : !k.guard || lift!>=1);
    demand(tail===0 || !k.guard || lift===2);
    return {s,tail,lift};
  });
  const bolt=k.deadbolt?[0,12,16,24,32,40,56,60,72].map(q6=>{
    const out6=q6<=12?0:q6>=60?72:3*(q6-12)/2;
    if(k.dog!=="switch")return {q6,out6,ridge6:null,keeper6:null};
    // Distance from migrating peak Y=90+out to the whole [95,97]
    // bearing edge, *not* a sample of its centre.
    const peak=540+out6, ridge6=Math.max(0,24-Math.max(570-peak,peak-582,0));
    const keeper6=q6<24?q6:24;
    demand(ridge6<=keeper6 && q6<=3*keeper6);
    return {q6,out6,ridge6,keeper6};
  }):[];
  return {latch,bolt};
}

function limits(){
  return {contactN:[90,110],facePressureMPa:[150,180],hubMu:[0,1/16],rollerMu:[0,0],
    padMu:[1/4,1/4],padNormalN:[20,24],boltAxialN:[-3,3],selectorDragN:[1,2],
    fingerSpringMn:[1250,1500],fingerRateMnPerMm:[62.5,125],guideDragMn:[0,500],
    buttonFaceMn:[2500,3000],insideNmm:[500,740],outsideNmm:500,commandNmm:800};
}

function rate(k:K,r:Rack,p:number) {
  const fit=clearances(r); faces(k,r);
  const parts:Part[]=[];
  const part=(id:string,contact:string,strokeUm:number,marginUm:number,forceMarginMn:number)=>{
    const fitUm=fit.get(id)!;
    demand(Number.isSafeInteger(fitUm)&&fitUm>0);
    const status=marginUm<0?"short":Math.min(marginUm,forceMarginMn)>0?"met":"not proven";
    parts.push({id,contact,strokeUm,marginUm,forceMarginMn,fitUm,status});
  };
  // Whole-stroke extrema in mN. Upper spring endpoints plus guide drag.
  // On a stopped stroke there is no actuator overdrive, and no force
  // carry-over to a subsequent action. A button may still load the lip:
  // 3000 < 5000 minimum brake on the flat; on the ramp 5000>1.5*3000
  // even with an assisting axial load. The dog drag never supplies work.
  const tail=4750+14500+(k.guard?3500:0);
  const jaw=6000+4500+(k.dog==="switch"?3000:0);
  const grouped=new Map<string,number>();
  for(const a of r.fingers){
    const face=r.hulls.find(h=>h.id===a.id+".tip")!;
    const shoe=r.hulls.find(h=>h.id===a.bar)!;
    const x=(face.hi[1]!-shoe.lo[1]!)*1000-p;
    const length=a.radius===15?12:a.radius||4;
    const load=a.bar==="yoke"?tail:a.bar==="plate"?jaw:2000;
    const spring=2000+125*length;
    const twin=face.joint==="key.pull" && k.outsideCam==="combined";
    const normal=(twin?jaw+tail:load)+spring;
    const areaCapacity=Math.max(x,0)*300;
    const margin=Math.min(90000-normal,areaCapacity-(a.radius?load:3000));
    const names:Record<string,string>={dog:"outside dog",yoke:"retractor",plate:"dwell plate"};
    part(a.id,(a.sign>0?"Advance":"Reverse")+" → "+names[a.bar],1000*Math.max(0,length-a.gap),
      a.gap?1000*(length-a.gap):x,margin);
    if(!a.radius||face.joint!==a.id)continue;
    const port=a.rotor+(a.sign<0?"-":"+");
    // Upper Jacobian + sliding cost, in 16ths of a millimetre.
    const arm16=a.radius===15?254:16*a.radius;
    grouped.set(port,(grouped.get(port)??0)+normal*arm16);
  }
  const torques=Array.from(grouped,([port,x])=>{
    const h=port==="outer+"||port==="innerHub+";
    const demand=x/16+(h?36000:0);
    const available=!h?800000:k.link&&port==="innerHub+"?740000:500000;
    return {port,demand,available,reserve:available-demand};
  });
  part("latch.tail","Retractor → tail · 2 mm pickup",10000,2000,90000-tail);
  if(k.guard)part("guard","Plunger / retractor → blade → heel",2000,1000,60000-40000);
  if(k.dog!=="none")part("dog","Outside collar → dog tooth",k.dog==="switch"?4000:0,1000,90000-500000/8);
  if(k.deadbolt){
    part("plate","Dwell jaws → bolt runner",12000,2000,90000-jaw);
    part("bolt","Runner → stop · axial hold",12000,2000,60000-40000);
    if(k.dog==="switch")part("selector","Bolt ridge / plate lip → outside dog",4000,2000,86000);
  }
  return {parts,torques};
}

/** Check the already replayed R25 closure against the *new* contacts.
 * Pull/throw bits derive from which installed fingers finish a full
 * stroke, not from an ideal control port or the target function name. */
function replay(b:Baseline,r:Rack,parts:Part[]) {
  const sources=["innerHub","outer","key","key","inner","inner","turn","turn","stops","stops","close"];
  const k=b.kit;
  for(const [i,row] of b.rows.entries()) {
    const state=b.states[row.from]!, j=i%11, sign=j<2||j%2===1?1:-1;
    const drives=r.fingers.filter((f,n)=>f.sign===sign&&parts[n]!.status==="met"&&
      (j===8||j===9?f.rotor==="button":f.rotor===sources[j]));
    const hit=(id:string)=>drives.some(f=>f.bar===id);
    const latch=hit("yoke")&&!(j===1&&state.dog);
    const bolt=hit("plate")?sign<0:state.bolt;
    let dog=state.dog;
    if(k.dog==="switch"){
      if(bolt)dog=true;
      else if(state.bolt)dog=false; // ridge during withdrawal
      else if(hit("dog"))dog=sign<0;
    }
    const door=bolt?state.door:latch?"open":j===10?"closed":state.door;
    demand(eq(row.after,{door,bolt,dog}) && row.latch===latch &&
      row.bolt===(state.bolt&&!bolt) && row.relocks===(dog&&latch));
  }
}

export function checkRackBinding(a:unknown,reference:unknown,drawing:unknown,pages:unknown):boolean{
  try{
    const b=reference as Baseline,r=drawing as Rack,k=b.kit,p=(a as {playUm:number}).playUm;
    const invalid=!Number.isInteger(p)||p<0||p>800;
    const wantsBolt=k.thumbturn==="bolt"||k.outsideCam==="combined"||k.outsideCam==="bolt";
    const wantsDog=k.stops||k.insideCam==="switch"||k.thumbturn==="switch"||
      ["release","switch","lockOnly"].includes(k.outsideCam);
    const stop=invalid?"outside-play-chart":k.fitOffsetMm!==0||!b.rows.length?b.reason:
      (k.deadbolt!==wantsBolt||k.link&&!k.deadbolt||wantsDog&&k.dog!=="switch")?"unsupported-receiver-set":null;
    const graphs=pages as {summary:{verdict:string}}[];
    const fit=!stop && graphs.length!==0 && graphs.every(g=>g.summary.verdict==="clear");
    const {parts,torques}=fit?rate(k,r,p):{parts:[],torques:[]};
    const miss=parts.find(x=>x.status==="short" && !(k.outsideCam==="lockOnly"&&x.id==="key.release"));
    const edge=parts.find(x=>x.status==="not proven");
    const run=fit&&!miss&&!edge&&!torques.some(t=>t.available<=t.demand);
    if(run)replay(b,r,parts);
    const reason=stop??(!fit?"swept-fit":miss?miss.id+":face-miss":edge?edge.id+":edge-or-pressure":
      !run?"input-budget":b.reason);
    const verdict=miss?"short":run?b.verdict:"not proven";
    const bad={status:"not proven",reason,index:null};
    // Independent rest proof. Recover clearances from the rated faces
    // and sampled *joins* of the analytic cells, not the nominal table.
    const h=b.physics.latch.input, f=limits();
    const end=h.endLoadN[1]!, loss=f.guideDragMn[1]!, minBrake=1000*f.padMu[0]!*f.padNormalN[0]!;
    const margins=run?{
      leverNmm:h.hubPreloadNmm[0]!-h.bearingDragNmm[1]!,armUm:1000*(9-14*f.hubMu[1]!),
      followerMn:f.fingerSpringMn[0]!-loss,yokeMn:h.yokePreloadN[0]!*1000-loss,
      tailMn:h.latchPreloadN[0]!*1000-loss,
      bladeMn:k.guard?h.liftPreloadN[0]!*1000-loss:null,
      plungerMn:k.guard?h.plungerPreloadN[0]!*1000-loss-3500/2:null,
      guardHoldMn:k.guard?(h.toothCapacityN[0]!-end)*1000:null,
      boltHoldMn:k.deadbolt?(b.physics.deadbolt.proof!.fixture.bearingN[0]!-end)*1000:null,
      brakeMn:k.deadbolt?minBrake-1500*f.boltAxialN[1]!:null,
      stopMn:k.deadbolt&&k.stops?minBrake-f.buttonFaceMn[1]!:null
    }:null;
    const chart=fit?cells(k):null;
    const engaged=(id:string,stroke:number)=>parts.some(x=>x.id===id&&x.strokeUm===stroke&&x.status==="met");
    const rest=!!margins&&k.insideSpring&&k.outsideSpring&&engaged("outside",12000)&&
      engaged("inside",12000)&&Object.values(margins).every(v=>v===null||v>0);
    const guarded=engaged("guard",2000)&&chart?.latch[0]?.lift===0&&chart.latch.at(-1)?.lift===2&&
      margins!==null&&margins.guardHoldMn!>0;
    const bolted=engaged("bolt",12000)&&engaged("plate",12000)&&chart?.bolt[1]?.out6===0&&
      chart.bolt.at(-2)?.out6===72&&margins!==null&&margins.boltHoldMn!>0;
    const issue=b.rows.findIndex((row,i)=>i%11===0&&(!row.latch||row.after.bolt));
    const one=rest&&engaged("latch.tail",10000)&&(!k.deadbolt||bolted&&engaged("inside.link",12000));
    const safety=run?{
      inside:issue<0?{status:one?"met":"not proven",reason:"all-reachable-inside-strokes",index:null}:
        {status:"short",reason:"one-stroke-incomplete",index:issue},
      guard:{status:!k.guard?"short":guarded?"met":"not proven",reason:"latch-end-load",index:null},
      bolt:{status:!k.deadbolt?"absent":bolted?"met":"not proven",reason:k.deadbolt?"bolt-end-load":"no-bolt",index:null},
      returns:{status:rest?"met":"not proven",reason:"both-free-hub-returns",index:null}
    }:{inside:bad,guard:bad,bolt:bad,returns:bad};
    if(run){
      demand(rest&&eq(b.safety,safety));
      if(k.deadbolt)demand(b.states.some(q=>q.bolt)&&((issue<0)===k.link));
    }
    const parked=miss?.id==="key.dog"&&k.stops;
    const counterexample=miss?{trace:parked?["stopLock","keyUnlock"]:[miss.id],
      detail:"At "+p+" µm setback the full stroke misses the receiving face by "+(p-500)+" µm."+
        (parked?" Only key.dog is trimmed: the parked plate never traverses the reset ridge, so the dog stays engaged.":"")}:
      run&&verdict==="short"?{trace:[b.reason],detail:"See the first differing reachable row or the failed rest test."}:null;
    return eq({schema:"mutiny.spatial/3",kind:"M029-transfer-rack",kit:k,target:b.target,playUm:p,laws:limits(),
      requested:"all reachable states × 11 actions",verified:run?b.rows.length:0,verdict,reason,safety,counterexample,
      states:run?b.states:[],rows:run?b.rows:[],parts,torques,margins,profiles:chart},a);
  }catch{return false;}
}
