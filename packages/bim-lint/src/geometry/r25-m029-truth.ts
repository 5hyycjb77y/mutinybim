// SPDX-License-Identifier: Apache-2.0
/**
 * The Lock Bench №174: deterministic rest-to-rest traces, not a product
 * specification. Only one authorized, full-stroke input at a time. Position
 * of each momentary actuator is on the edge; dog and bolt store its effects.
 * A successful release includes a request to open, then the input returns.
 * No simultaneous controls, impact, key profiles or field approval.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { lockKit, readLockCase, solveLockCase, type LockKit } from "./r25-m029-case";
import { latchInput, proveLockLatch } from "./r25-m029-latch";
import { checkLockLatch } from "./r25-m029-latch-witness";
import { controlsInput, proveLockControls } from "./r25-m029-controls";
import { checkLockControls } from "./r25-m029-controls-witness";
import { solveLockDeadbolt, readLockDeadbolt } from "./r25-m029-deadbolt";
import { checkLockTableBinding } from "./r25-m029-truth-witness";

export const lockActions = ["inside", "outside", "keyLock", "keyUnlock", "innerLock", "innerUnlock",
  "turnLock", "turnUnlock", "stopLock", "stopUnlock", "door"] as const;
export type LockAction = typeof lockActions[number];
export const lockCards = ["passage", "privacy", "office", "classroom", "storeroom",
  "corridor", "entrance", "storeBolt", "classroomSecurity"] as const;
export type LockCard = typeof lockCards[number];
export type LockState = { door:"open"|"closed"; dog:boolean; bolt:boolean };
export type LockStep = { from:number; action:LockAction; to:number; after:LockState;
  latch:boolean; bolt:boolean; relocks:boolean };
type Verdict = "met"|"short"|"not proven";
type Requirement = { status: Verdict|"absent"; reason:string; index:number|null };
type Match = {card:LockCard; status:Verdict; first:number|null};
const hash = (x:unknown) => "sha256:" + sha256HexOf(canonicalJson(x));

/** Suggestions only: changing a suggestion cannot change an acceptance card. */
export function kitForLock(card:LockCard):LockKit {
  const empty = lockKit({dog:"none", stops:false, outsideCam:"none", deadbolt:false,
    thumbturn:"none", link:false, indicator:false});
  switch (card) {
    case "passage": return empty;
    case "privacy": return {...empty, dog:"switch", thumbturn:"switch", outsideCam:"release", indicator:true};
    case "office": return {...empty, dog:"switch", stops:true, outsideCam:"release"};
    case "classroom": return {...empty, dog:"switch", outsideCam:"switch"};
    case "storeroom": return {...empty, dog:"fixed", outsideCam:"latch"};
    case "corridor": return lockKit({stops:false});
    case "entrance": return lockKit();
    case "storeBolt": return lockKit({stops:false, dog:"fixed", thumbturn:"none"});
    case "classroomSecurity": return {...empty, dog:"switch", insideCam:"switch", outsideCam:"release"};
  }
}

// Behavior contracts. These do not read the kit, proof, cam type or any
// solver output. Rows for the observed states are requested only after the
// as-built machine has been explored. Equal initial states + equal outputs
// and successors on their full reachable closure imply trace equivalence.
function permanent(card:LockCard) { return card==="storeroom" || card==="storeBolt"; }
function contract(card:LockCard, s:LockState, a:LockAction) {
  const office = card==="office" || card==="entrance";
  const dual = card==="corridor" || card==="entrance";
  const keyBolt = dual || card==="storeBolt";
  const latch = a==="inside" || (a==="outside" && !s.dog) ||
    (a==="keyUnlock" && (keyBolt || card==="storeroom"));
  let dog=s.dog, bolt=s.bolt;
  if ((a==="keyLock" && keyBolt) || (a==="turnLock" && dual)) {
    bolt = dog = true;
  } else if ((a==="inside" && s.bolt && keyBolt) || (a==="keyUnlock" && keyBolt) ||
    (a==="turnUnlock" && dual)) {
    bolt=false; dog=permanent(card);
  } else if (!bolt) {
    if ((office && a==="stopLock") || (card==="privacy" && a==="turnLock") ||
      (card==="classroom" && a==="keyLock") || (card==="classroomSecurity" && a==="innerLock")) dog=true;
    if ((office && a==="stopUnlock") || (card==="privacy" && a==="turnUnlock") ||
      (card==="classroomSecurity" && a==="innerUnlock") ||
      (a==="keyUnlock" && !permanent(card) && card!=="passage")) dog=false;
  }
  const door = latch && !bolt ? "open" : a==="door" && !bolt ? "closed" : s.door;
  return {after:{door,dog,bolt} as LockState, latch, bolt:s.bolt && !bolt, relocks:latch && dog};
}
function parts(kit:LockKit) {
  return {assembly:solveLockCase(kit), latch:proveLockLatch(latchInput(kit)),
    controls:proveLockControls(controlsInput(kit)), deadbolt:solveLockDeadbolt(kit)};
}
type Parts = ReturnType<typeof parts>;
function actuate(p:Parts, s:LockState, a:LockAction) {
  const c=p.controls.capabilities, l=p.latch.capabilities, b=p.deadbolt;
  let {dog, bolt, door}=s;
  let latch=false;
  const drive = (direction:"throw"|"pull") => {
    bolt=direction==="throw";
    if (bolt && c.boltLocks==="met") dog=true;
    if (!bolt && c.boltUnlocks==="met") dog=false;
  };
  const selector = (engage:string, release:string) => {
    if (bolt) return; // selector held by the thrown bolt
    if (engage==="met" && c.dogBlocks==="met") dog=true;
    if (release==="met" && c.dogReleases==="met") dog=false;
  };
  switch (a) {
    case "inside":
      latch=l.insideRetracts==="met";
      if (bolt && b.coupled==="met") drive("pull");
      break;
    case "outside": latch=!(dog && c.dogBlocks==="met") && l.outsideRetracts==="met"; break;
    case "keyLock":
      if (c.outsideThrowsBolt==="met") drive("throw");
      else selector(c.outsideLocks,"");
      break;
    case "keyUnlock":
      if (c.outsideWithdrawsBolt==="met") drive("pull");
      else selector("",c.outsideUnlocks);
      latch=c.outsideRetracts==="met" && l.yokeRetracts==="met";
      break;
    case "innerLock": selector(c.insideLocks,""); break;
    case "innerUnlock": selector("",c.insideUnlocks); break;
    case "turnLock":
      if (c.thumbThrowsBolt==="met") drive("throw");
      else selector(c.thumbLocks,"");
      break;
    case "turnUnlock":
      if (c.thumbWithdrawsBolt==="met") drive("pull");
      else selector("",c.thumbUnlocks);
      break;
    case "stopLock": selector(c.stopsLock,""); break;
    case "stopUnlock": selector("",c.stopsUnlock); break;
    case "door": if (!bolt && l.strikeCloses==="met") door="closed"; break;
  }
  if (latch && !bolt) door="open";
  return {after:{door,dog,bolt}, latch, bolt:s.bolt && !bolt, relocks:latch && dog};
}
const code = (s:LockState) => s.door+Number(s.dog)+Number(s.bolt);
function enumerate(kit:LockKit,p:Parts,ready:boolean) {
  const states:LockState[]=[], rows:LockStep[]=[];
  const find=(q:LockState)=>states.findIndex(s=>code(s)===code(q));
  if (ready) states.push({door:"closed", dog:kit.dog==="fixed", bolt:false});
  for (const [from,s] of states.entries()) {
    for (const action of lockActions) {
      const observed=actuate(p,s,action);
      let to=find(observed.after);
      if (to<0) to=states.push({...observed.after})-1;
      rows.push({from,action,to,...observed});
    }
  }
  function table(card:LockCard) {
    return rows.map(({from,action})=>{
      // A kit can reach states the requested card cannot. Preserve door
      // position and project only the card's supported memory coordinates.
      // In particular the storeroom outside is fixed in every row.
      const actual=states[from]!;
      const bolt=actual.bolt && (card==="corridor" || card==="entrance" || card==="storeBolt");
      const dog=permanent(card) || (from!==0 && card!=="passage" && (card==="corridor"?bolt:actual.dog));
      const before={door:actual.door,dog,bolt};
      const desired=contract(card,before,action);
      return {from,action,to:find(desired.after),...desired};
    });
  }
  const matches=lockCards.map((card):Match=>{
    if (!ready) return {card,status:"not proven",first:null};
    const rules=table(card);
    const first=rows.findIndex((r,i)=>{
      const expected=rules[i]!;
      return expected.latch!==r.latch || expected.bolt!==r.bolt || expected.relocks!==r.relocks ||
        expected.to!==r.to || (i===0 && permanent(card)!==states[0]!.dog);
    });
    return {card,status:first<0?"met":"short",first:first<0?null:first};
  });
  return {states,rows,matches,table};
}
function requirement(status:Requirement["status"],reason:string,index:number|null=null):Requirement {
  return {status,reason,index};
}

export function proveLockTruth(source:LockKit,target:LockCard) {
  if (!lockCards.includes(target)) throw new TypeError("unknown behavior card");
  const kit={...source}, physics=parts(kit), {assembly,latch,controls,deadbolt}=physics;
  const l=latch.capabilities;
  const fit=assembly.verdict==="met";
  const returns:Verdict = !fit ? "not proven" :
    l.insideReturns==="short" || l.outsideReturns==="short" ? "short" :
      l.insideReturns==="met" && l.outsideReturns==="met" ? "met" : "not proven";
  // Bind both contact charts on one actuator. A switch shuttle delivers
  // 4 mm per 12 mm input; <=2 N * 4/12 <=1 N on the driving side.
  // Charge this external load over ALL plate cells, including the dwells,
  // even though the plate proof already padded the ramp for a selector.
  // Effort extrema have 1/64 N outward guards; sums/products are dyadic.
  const boltDrive=(()=>{
    const b=deadbolt.proof;
    if (!b) return null;
    const shuttle=controls.witness.traces.filter(t=>t.source==="deadbolt");
    const selectorN=shuttle.length===0?0:1;
    const coupled=shuttle.length===(kit.dog==="switch"?2:0) && shuttle.every(t=>
      t.status==="met" && t.travelMm===b.stroke && t.drivenMm===4 &&
      t.drivenMm*controls.input.dogDragN[1]<=selectorN*b.stroke);
    const peakN=Math.max(...b.cells.map(c=>c.effortN[1]))+selectorN;
    const inputReserveN=b.fixture.inputLimitN-peakN;
    const takeoffReserveNmm=b.fixture.takeoffLimitNmm-b.fixture.hubRadiusMm*peakN;
    return {strokeMm:b.stroke,selectorN,peakN,inputReserveN,takeoffReserveNmm,coupled};
  })();
  const joined=!kit.deadbolt || (boltDrive!==null && boltDrive.coupled &&
    boltDrive.inputReserveN>=0 && boltDrive.takeoffReserveNmm>=0);
  const ready=fit && joined && returns==="met" && l.latchReturns==="met" && l.strikeCloses==="met" &&
    latch.status!=="not proven" && controls.status!=="not proven" && deadbolt.verdict!=="not proven" &&
    (!kit.deadbolt || deadbolt.holds==="met");
  const {states,rows,matches,table}=enumerate(kit,physics,ready);
  const fail=rows.findIndex(r=>r.action==="inside" && (!r.latch || (states[r.from]!.bolt && !r.bolt)));
  const untested=kit.deadbolt && !states.some(s=>s.bolt);
  const safety={
    inside:!ready?requirement("not proven","closure-unavailable"):
      fail>=0?requirement("short","one-stroke-incomplete",fail):
        untested?requirement("not proven","throw-unreachable"):requirement("met","all-reachable-inside-strokes"),
    guard:fit?requirement(l.guardHolds,"latch-end-load"):requirement("not proven","case-fit"),
    bolt:!kit.deadbolt?requirement("absent","no-bolt"):
      fit?requirement(deadbolt.holds,"bolt-end-load"):requirement("not proven","case-fit"),
    returns:requirement(returns,"both-free-hub-returns")
  };
  const match=matches.find(m=>m.card===target)!;
  const reason=!fit?"case-fit":kit.fitOffsetMm!==0?"latch-offset":returns!=="met"?"hub-return":!ready?"no-rest-closure":
    fail>=0?"one-stroke-incomplete":safety.guard.status!=="met"?"latch-end-load":
    controls.status!=="met"?"control-stroke":untested?"throw-unreachable":
    match.status!=="met"?"behavior-mismatch":"complete";
  const statuses=[assembly.verdict,latch.status,controls.status,deadbolt.verdict,match.status,
    ...Object.values(safety).map(s=>s.status)];
  const verdict:Verdict=statuses.includes("short")?"short":
    !ready || statuses.includes("not proven")?"not proven":"met";
  // Coaxial hub outputs share the same 15 mm arm, t=tan(angle/2)
  // through 1/2. The positive motion is simultaneous; add load *bounds*,
  // never rates or stroke lengths. Both integer ceilings are exact.
  const transfer=ready ? {armMm:15,t:[0,.5],strokeMm:12,
    insideBudgetNmm:latch.input.leverBudgetNmm+
      (kit.link ? deadbolt.proof?.fixture.takeoffLimitNmm ?? 0 : 0),
    externalYokeBudgetN:latch.input.yokeBudgetN,boltDrive} : null;
  const answer={schema:"mutiny.spatial/3",kind:"M029-lock-bench",kit,target,
    requested:"all reachable states × 11 actions", verified:rows.length, verdict,reason,
    transfer,states,rows,required:table(target),matches,safety} as const;
  const body={...answer,digest:hash(answer),physics};
  return {...body,storedDigest:hash(body)};
}
export type LockTruthReceipt=ReturnType<typeof proveLockTruth>;

/** Public reader: child evidence must be bound to the caller's request and
 * independently replayed before the table reader can consume its conclusions.
 * A hash or freshly minted nested certificate is not a substitute for replay. */
export function readLockTruth(value:unknown, expected:LockKit, target:LockCard):boolean {
  try {
    const v=value as LockTruthReceipt;
    if (!expected || target!==v.target || canonicalJson(expected)!==canonicalJson(v.kit)) return false;
    const {storedDigest,...body}=v;
    const {digest,physics,...answer}=body;
    return readLockCase(physics.assembly,expected) &&
      checkLockLatch(physics.latch,latchInput(expected)) &&
      checkLockControls(physics.controls,controlsInput(expected)) &&
      readLockDeadbolt(physics.deadbolt,expected) &&
      checkLockTableBinding(answer,physics) && hash(answer)===digest && hash(body)===storedDigest;
  } catch { return false; }
}
