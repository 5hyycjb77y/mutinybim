// SPDX-License-Identifier: Apache-2.0
/**
 * No solver or reader imports. One half of a proof composition, not a
 * stand-alone product validator. readLockTruth first replays all four physical
 * proofs on the same kit and fixed load bands. Here the control routing is
 * recovered from delivered contact travel, not the capability booleans, and
 * the finite fixed point is checked independently, including negative rows.
 */
type Grade = "met"|"short"|"not proven"|"absent";
type Kit = {dog:string; deadbolt:boolean; insideSpring:boolean; outsideSpring:boolean;
  guard:boolean; link:boolean; fitOffsetMm:number};
type Pin = {source:string; travelMm:number; action:string; target:boolean; drivenMm:number; demandMm:number; status:string};
type Evidence = {
  assembly:{verdict:Grade};
  controls:{input:{dogDragN:readonly number[]}; status:Grade; witness:{dog:{lockedNearMm:number|null; openNearMm:number|null};
    traces:readonly Pin[]}};
  latch:{status:Grade; input:{endLoadN:readonly number[];leverBudgetNmm:number;yokeBudgetN:number};
    forces:{insideHub:{torqueMaxNmm:number};normalMaxN:number}|null;
    capabilities:Record<string,Grade>};
  deadbolt:{verdict:Grade; holds:Grade; insidePullMm:number|null; endLoadN:readonly number[];
    proof:{fixture:{hubRadiusMm:number;hubT:readonly number[];takeoffLimitNmm:number;inputLimitN:number};
      stroke:number; cells:readonly {effortN:readonly number[]}[]}|null};
};
type State = {door:"open"|"closed";dog:boolean;bolt:boolean};
type Row = {from:number;action:string;to:number;after:State;latch:boolean;bolt:boolean;relocks:boolean};
type Demand = {status:Grade; reason:string; index:number|null};
const req=(status:Grade,reason:string,index:number|null=null):Demand=>({status,reason,index});
const alphabet=["inside","outside","keyLock","keyUnlock","innerLock","innerUnlock","turnLock",
  "turnUnlock","stopLock","stopUnlock","door"];
// Independent declarative action sets: pull latch, engage/release selector,
// throw/withdraw bolt, fixed selector. No kit suggestions or F numbers.
type Rule=[string,string,string,string,string,boolean];
const cards:Record<string,Rule>={
  passage:["01","","","","",false],
  privacy:["01","6","37","","",false],
  office:["01","8","39","","",false],
  classroom:["01","2","3","","",false],
  storeroom:["03","","","","",true],
  corridor:["013","","","26","037",false],
  entrance:["013","8","9","26","037",false],
  storeBolt:["03","","","2","03",true],
  classroomSecurity:["01","4","35","","",false],
};
function equal(a:unknown,b:unknown):boolean {
  if (a===b) return true;
  if (typeof a!=="object" || typeof b!=="object" || !a || !b ||
    Array.isArray(a)!==Array.isArray(b) || Object.keys(a).length!==Object.keys(b).length) return false;
  if (Array.isArray(a) && Array.isArray(b) && a.length!==b.length) return false;
  return Object.entries(a).every(([k,v])=>Object.hasOwn(b,k) && equal(v,(b as Record<string,unknown>)[k]));
}
function unpack(bits:number):State {
  return {door:bits&4?"open":"closed", dog:!!(bits&2), bolt:!!(bits&1)};
}
type Transition = [number,boolean];
/** bits 4/2/1 = open/dogged/thrown. Closing requires a parked bolt;
 * opening requires an observed withdrawal with the bolt parked at end. */
function step(before:number, a:number, pulls:boolean, selector:number, travel:number):Transition {
  const bolt=travel<0 ? before&1 : travel;
  const dog=selector<0 ? before&2 : selector*2;
  const open=bolt?before&4:pulls?4:a===10?0:before&4;
  return [open|dog|bolt,pulls];
}
function specification(before:number,a:number,rule:Rule):Transition {
  const [pulls,locks,unlocks,throws,retracts,fixed]=rule;
  const j=String(a);
  const bolt=throws.includes(j)?1:retracts.includes(j) && (a!==0 || !!(before&1)) ? 0:-1;
  const dog=fixed?1:bolt>=0?bolt:before&1?-1:locks.includes(j)?1:unlocks.includes(j)?0:-1;
  return step(before,a,pulls.includes(j) && !(a===1 && (before&2)),dog,bolt);
}
function physical(p:Evidence) {
  const c=p.controls.witness;
  const moves=new Set(c.traces.filter(t=>t.target && t.drivenMm===t.demandMm &&
    t.status==="met").map(t=>t.action));
  const dogPresent=c.dog.lockedNearMm!==null;
  const dogFixed=dogPresent && c.dog.openNearMm===c.dog.lockedNearMm;
  const setting=["","","outsideLocks","outsideUnlocks","insideLocks","insideUnlocks",
    "thumbLocks","thumbUnlocks","stopsLock","stopsUnlock",""];
  const driving=["","","outsideThrowsBolt","outsideWithdrawsBolt","","",
    "thumbThrowsBolt","thumbWithdrawsBolt","","",""];
  const advance=(before:number,a:number):Transition=>{
    const bolt=a===0 && (before&1) && p.deadbolt.insidePullMm===12 ? 0 :
      moves.has(driving[a]!) ? 1-a%2:-1;
    let dog=-1;
    if (bolt>=0 && moves.has(bolt?"boltLocks":"boltUnlocks")) dog=bolt;
    if (bolt<0 && !(before&1) && moves.has(setting[a]!)) dog=1-a%2;
    const pulls=a===0 || (a===1 && !(before&2)) || (a===3 && moves.has("outsideRetracts"));
    return step(before,a,pulls,dog,bolt);
  };
  return {origin:dogFixed?2:0,advance};
}
function row(from:number,a:number,before:number,t:Transition,order:number[]):Row {
  const [next,latch]=t;
  return {from,action:alphabet[a]!,to:order.indexOf(next),after:unpack(next),latch,
    bolt:!!(before&1) && !(next&1), relocks:latch && !!(next&2)};
}

/** Internal table lemma. Only readLockTruth verifies both this lemma and the
 * serialised component proofs; this is deliberately not a barrel export. */
export function checkLockTableBinding(value:unknown,verified:unknown):boolean {
  try {
    const p=verified as Evidence;
    const {kit,target}=value as {kit:Kit;target:string};
    if (!Object.hasOwn(cards,target) || !equal(Object.keys(p).sort(),["assembly","controls","deadbolt","latch"])) return false;
    if (!equal(p.deadbolt.endLoadN,[35,40]) || !equal(p.latch.input.endLoadN,[35,40])) return false;
    const fit=p.assembly.verdict==="met", rest=kit.insideSpring && kit.outsideSpring;
    const returns:Grade=!fit || kit.fitOffsetMm!==0?"not proven":rest?"met":"short";
    const run=returns==="met" && p.controls.status!=="not proven" && p.latch.status!=="not proven" &&
      p.deadbolt.verdict!=="not proven" && (!kit.deadbolt || p.deadbolt.holds==="met");
    let boltDrive=null;
    if (run) {
      const l=p.latch;
      if (!["insideRetracts","outsideRetracts","latchReturns","strikeCloses","yokeRetracts"]
        .every(k=>l.capabilities[k]==="met") || !l.forces || l.forces.normalMaxN>24 ||
        l.input.yokeBudgetN!==24 || l.input.leverBudgetNmm!==500 || l.forces.insideHub.torqueMaxNmm>500) return false;
      if (kit.deadbolt) {
        const b=p.deadbolt.proof;
        if (!b || b.fixture.hubRadiusMm!==15 || !equal(b.fixture.hubT,[0,.5]) || b.stroke!==12 ||
          b.fixture.inputLimitN!==16 || b.fixture.takeoffLimitNmm!==240 ||
          p.deadbolt.insidePullMm!==(kit.link?12:0)) return false;
        // Integer 1/64 N ticks: check both plate directions against the full
        // 12 mm plunger and rederive a common, not per-piece, reserve.
        const pins=p.controls.witness.traces.filter(t=>t.source==="deadbolt");
        if (pins.length!==(kit.dog==="switch"?2:0) || !equal(p.controls.input.dogDragN,[1,2]) ||
          pins.some(t=>t.travelMm!==12 || t.status!=="met" || t.drivenMm!==4 || t.drivenMm*2>t.travelMm)) return false;
        const selectorN=pins.length?1:0;
        const cells=b.cells.map(x=>64*x.effortN[1]!);
        if (!equal(cells,[385,selectorN?769:673,385])) return false;
        const tick=Math.max(...cells)+64*selectorN;
        if (tick>16*64 || 15*tick>240*64) return false;
        boltDrive={strokeMm:12,selectorN,peakN:tick/64,inputReserveN:(1024-tick)/64,
          takeoffReserveNmm:(15360-15*tick)/64,coupled:true};
      }
    }
    const {origin,advance}=physical(p);
    // Set expansion, then verify the canonical discovery order, terminal
    // outputs AND destination IDs. No unused Cartesian states can be spliced in.
    const closure=new Set<number>(run?[origin]:[]);
    for (const before of closure) {
      for (let a=0;a<11;a++) closure.add(advance(before,a)[0]);
    }
    const order=[...closure];
    const rows=order.flatMap((bits,i)=>alphabet.map((_,a)=>row(i,a,bits,advance(bits,a),order)));
    const desired=(rule:Rule)=>order.flatMap((bits,i)=>{
      // Project onto independent card memory: only the door bit is
      // universal. A fixed selector has no free state, and a selector
      // operated exclusively by the bolt follows its memory.
      const bolt=rule[3].length ? bits&1 : 0;
      const dog=rule[5] ? 2 : rule[1].length ? (i===0 ? 0 : bits&2) : 2*bolt;
      const before=(bits&4)|dog|bolt;
      return alphabet.map((_,a)=>row(i,a,before,specification(before,a,rule),order));
    });
    const matches=Object.entries(cards).map(([card,rule])=>{
      if (!run) return {card,status:"not proven",first:null};
      const diff=desired(rule).findIndex((r,j)=>!equal(r,rows[j]));
      const first=rule[5]!==!!origin ? 0 : diff<0?null:diff;
      return {card,status:first===null?"met":"short",first};
    });
    const bad=rows.findIndex(r=>r.action==="inside" && (!r.latch || r.after.bolt));
    const noThrow=kit.deadbolt && !order.some(bits=>!!(bits&1));
    const safety={
      inside:!run?req("not proven","closure-unavailable"):bad!==-1?req("short","one-stroke-incomplete",bad):
        noThrow?req("not proven","throw-unreachable"):req("met","all-reachable-inside-strokes"),
      guard:!fit?req("not proven","case-fit"):req(kit.fitOffsetMm!==0?"not proven":kit.guard?"met":"short","latch-end-load"),
      bolt:!kit.deadbolt?req("absent","no-bolt"):fit?req(p.deadbolt.holds,"bolt-end-load"):req("not proven","case-fit"),
      returns:req(returns,"both-free-hub-returns"),
    };
    const matched=matches.find(m=>m.card===target)!;
    const reason=!fit?"case-fit":kit.fitOffsetMm!==0?"latch-offset":returns!=="met"?"hub-return":!run?"no-rest-closure":
      bad!==-1?"one-stroke-incomplete":safety.guard.status!=="met"?"latch-end-load":
      p.controls.status!=="met"?"control-stroke":noThrow?"throw-unreachable":
      matched.first!==null?"behavior-mismatch":"complete";
    const refuted=p.assembly.verdict==="short" || p.latch.status==="short" ||
      p.controls.status==="short" || p.deadbolt.verdict==="short" || matched.first!==null || bad!==-1;
    const verdict=refuted?"short":run && !noThrow?"met":"not proven";
    return equal(value,{schema:"mutiny.spatial/3",kind:"M029-lock-bench",kit,target,
      requested:"all reachable states × 11 actions",verified:rows.length,verdict,reason,
      transfer:run?{armMm:15,t:[0,.5],strokeMm:12,insideBudgetNmm:kit.link && kit.deadbolt ? 740:500,
        externalYokeBudgetN:24,boltDrive}:null,
      states:order.map(unpack),rows,required:desired(cards[target]!),matches,safety});
  } catch {return false;}
}
