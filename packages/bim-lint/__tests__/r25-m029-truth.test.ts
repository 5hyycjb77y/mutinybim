// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { kitForLock, lockActions, lockCards, proveLockTruth, readLockTruth,
  type LockAction, type LockCard, type LockTruthReceipt } from "../src/geometry/r25-m029-truth";
import { solveLockDeadbolt } from "../src/geometry/r25-m029-deadbolt";
import { proveLockLatch, latchInput } from "../src/geometry/r25-m029-latch";
import { proveLockControls, controlsInput } from "../src/geometry/r25-m029-controls";
import { solveLockCase } from "../src/geometry/r25-m029-case";

const json=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const by=(v:LockTruthReceipt,from:number,action:LockAction)=>v.rows.find(r=>r.from===from&&r.action===action)!;
const hash=(obj:unknown)=>"sha256:"+sha256HexOf(canonicalJson(obj));
function reseal(w:LockTruthReceipt) {
  const {storedDigest,...body}=w;
  const {digest,physics,...answer}=body;
  const sealed={...answer,digest:hash(answer),physics};
  expect(storedDigest && digest).toBeTruthy();
  return {...sealed,storedDigest:hash(sealed)};
}
const kit=kitForLock("entrance");
const reference=proveLockTruth(kit,"entrance");
const missing=proveLockTruth({...kit,link:false},"entrance");

describe("M029 · one input per full operating stroke, from rest",()=>{
  // Closed form state counts: 2 door positions × one permanent hub state,
  // two switch/bolt states or three selector/bolt states. Not 8 by fiat.
  const counts:Record<LockCard,number>={passage:2,privacy:4,office:4,classroom:4,storeroom:2,
    corridor:4,entrance:6,storeBolt:4,classroomSecurity:4};
  test.each([...lockCards])("%s matches only its declared behavior contract in both hands",card=>{
    for (const handing of ["L","R"] as const) {
      const k={...kitForLock(card),handing};
      const w=json(proveLockTruth(k,card));
      expect(readLockTruth(w,k,card)).toBe(true);
      expect(w.verdict).toBe("met");
      expect(w.matches.filter(m=>m.status==="met").map(m=>m.card)).toEqual([card]);
      expect(w.matches.filter(m=>m.status==="short" && m.first!==null)).toHaveLength(8);
      expect(w.states).toHaveLength(counts[card]);
      expect(w.verified).toEqual(11*counts[card]);
      expect(w.required).toEqual(w.rows);
      expect(w.safety.inside.status).toBe("met");
      expect(w.safety.bolt.status).toBe(k.deadbolt?"met":"absent");
      const seen=new Set([0]);
      for (const id of seen) {
        expect(w.rows.filter(r=>r.from===id).map(r=>r.action)).toEqual(lockActions);
        for (const a of lockActions) {
          const r=by(w,id,a);
          expect(w.states[r.to]).toEqual(r.after);
          seen.add(r.to);
        }
      }
      expect(seen.size).toBe(counts[card]);
    }
  });

  test("full shared actuator budget includes selector across both dwells",()=>{
    expect(reference.transfer!.boltDrive).toEqual({strokeMm:12,selectorN:1,peakN:833/64,
      inputReserveN:191/64,takeoffReserveNmm:2865/64,coupled:true});
    expect(reference.transfer!.insideBudgetNmm).toBe(740);
  });
  test("same 12 mm stroke, same latch release, link removed leaves 12 mm of bolt",()=>{
    const thrown=by(reference,0,"keyLock").to;
    expect(reference.states[thrown]).toEqual({door:"closed",dog:true,bolt:true});
    expect(by(reference,thrown,"stopUnlock").to).toBe(thrown);
    expect(by(reference,thrown,"inside")).toMatchObject({latch:true,bolt:true,after:{door:"open",bolt:false,dog:false}});
    const index=missing.safety.inside.index!;
    expect(missing.rows[index]).toMatchObject({action:"inside",latch:true,bolt:false,after:{door:"closed",bolt:true}});
    expect(missing.required[index]).toMatchObject({latch:true,bolt:true,after:{door:"open",bolt:false}});
    expect(missing.matches.find(m=>m.card==="entrance")!.first).toBe(index);
    expect(missing.safety.inside.status).toBe("short");
    expect(missing.physics.deadbolt.insidePullMm).toBe(0);
    expect(readLockTruth(json(missing),missing.kit,"entrance")).toBe(true);
  });
  test("wrong reverse cam: engagement works, release does not",()=>{
    const k={...kitForLock("classroom"),outsideCam:"lockOnly" as const};
    const w=proveLockTruth(k,"classroom");
    expect(by(w,0,"keyLock").after.dog).toBe(true);
    const rowIndex=w.matches.find(m=>m.card==="classroom")!.first!;
    expect(w.rows[rowIndex]).toMatchObject({action:"keyUnlock",after:{dog:true}});
    expect(w.required[rowIndex]!.after.dog).toBe(false);
    expect(readLockTruth(json(w),k,"classroom")).toBe(true);
  });
  test("stops without a receiver: passage-like outputs, failed control check",()=>{
    const k={...kitForLock("office"),dog:"none" as const};
    const w=proveLockTruth(k,"office");
    expect(by(w,0,"stopLock").to).toBe(0);
    expect(w.matches.find(m=>m.card==="passage")!.status).toBe("met");
    expect(w.verdict).toBe("short");
    expect(readLockTruth(json(w),k,"office")).toBe(true);
  });
  test("fixed-hub requirement from an actual free open state, not just the initial state",()=>{
    for (const card of ["storeroom","storeBolt"] as const) {
      const k={...kitForLock(card),dog:"none" as const,stops:true,outsideCam:"none" as const,
        insideCam:"switch" as const,thumbturn:"switch" as const,deadbolt:true,link:false};
      const w=proveLockTruth(k,card);
      expect(w.required.every(r=>r.after.dog && (r.action!=="outside" || !r.latch))).toBe(true);
      expect(w.matches.find(m=>m.card===card)!.first).toBe(0);
      expect(readLockTruth(json(w),k,card)).toBe(true);
    }
  });
  test("passage and corridor do not acquire an independent dog or bolt from an entrance trace",()=>{
    const p=proveLockTruth(kit,"passage"),c=proveLockTruth(kit,"corridor");
    expect(p.required.every(r=>!r.after.bolt && !r.after.dog)).toBe(true);
    expect(c.required.every(r=>r.after.bolt===r.after.dog)).toBe(true);
    expect(readLockTruth(json(p),kit,"passage")).toBe(true);
    expect(readLockTruth(json(c),kit,"corridor")).toBe(true);
  });
  test("a selector-only change cannot satisfy an unrelated card",()=>{
    const w=proveLockTruth(kit,"passage");
    expect(w.rows).toEqual(reference.rows);
    expect(w.states).toEqual(reference.states);
    expect(w.verdict).toEqual("short");
    expect(w.reason).toEqual("behavior-mismatch");
    expect(readLockTruth(json(w),kit,"passage")).toBe(true);
  });
  test("inaccessible throw never proves an installed bolt by vacuity",()=>{
    const k={...kitForLock("passage"),deadbolt:true,link:true};
    const w=proveLockTruth(k,"passage");
    expect(w.verdict).toBe("not proven");
    expect(w.safety.inside.reason).toBe("throw-unreachable");
    expect(readLockTruth(json(w),k,"passage")).toBe(true);
  });
  test("empty closure never proves cards, no empty prefix becomes a successful proof",()=>{
    for(const patch of [{insideSpring:false},{outsideSpring:false},{fitOffsetMm:.75},{fitOffsetMm:.125},{fitOffsetMm:2}]){
      const k={...kit,...patch};
      const w=proveLockTruth(k,"entrance");
      expect(w.verified).toBe(0);
      expect(w.matches.every(m=>m.status==="not proven")).toBe(true);
      expect(w.safety.inside.status).toBe("not proven");
      expect(w.verdict).toBe((patch.fitOffsetMm??2)<1?"not proven":"short");
      expect(readLockTruth(json(w),k,"entrance")).toBe(true);
    }
  });
  test("guard end-load trial independent of operating trace",()=>{
    const w=proveLockTruth({...kit,guard:false},"entrance");
    expect(w.rows).toEqual(reference.rows);
    expect(w.safety.guard.status).toEqual("short");
    expect(w.verdict).toBe("short");
    expect(readLockTruth(json(w),w.kit,"entrance")).toBe(true);
  });
  test("caller mutation and target rebinding",()=>{
    const k={...kit}, w=proveLockTruth(k,"entrance");
    k.link=false;
    expect(readLockTruth(w,k,"entrance")).toBe(false);
    expect(readLockTruth(w,kit,"office")).toBe(false);
    expect(readLockTruth(w,kit,"entrance")).toBe(true);
  });
});

const mutations:[string,(r:LockTruthReceipt)=>void][]=[
  ["drop an action",r=>{r.rows.pop();}],
  ["duplicate edge",r=>{r.rows[0]=r.rows[1]!;}],
  ["closed cycle to nowhere",r=>{r.rows[0]!.to=998;}],
  ["invent a reachable state",r=>{r.states.push({door:"closed",dog:false,bolt:true});}],
  ["reorder graph",r=>{r.states.reverse();}],
  ["lost retract",r=>{r.rows[0]!.latch=false;}],
  ["phantom withdraw",r=>{r.rows[0]!.bolt=true;}],
  ["change relocking",r=>{r.rows[0]!.relocks=true;}],
  ["rewrite evidence",r=>{r.rows[0]!.after.dog=true;}],
  ["swap target table",r=>{r.required=missing.rows;}],
  ["swap trace and target",r=>{r.rows=missing.rows;r.required=missing.rows;}],
  ["swap first mismatch",r=>{r.matches[0]!.first=77;}],
  ["erase failed comparison",r=>{r.matches.pop();}],
  ["fake extent",r=>{r.verified++;}],
  ["invert guard",r=>{r.safety.guard.status="short";}],
  ["invent index",r=>{r.safety.inside.index=0;}],
  ["remove bolt claim",r=>{r.safety.bolt.status="absent";}],
  ["erase spring check",r=>{r.safety.returns.reason="none";}],
  ["conceal verdict",r=>{r.verdict="not proven";}],
  ["spoof reason",r=>{r.reason="hub-return";}],
  ["fresh valid bolt, different load",r=>{r.physics.deadbolt=solveLockDeadbolt(kit,[1,2]);}],
  ["fresh valid bolt, different linkage",r=>{r.physics.deadbolt=missing.physics.deadbolt;}],
  ["fresh alternate latch",r=>{r.physics.latch=proveLockLatch(latchInput({...kit,guard:false}));}],
  ["fresh alternate cam",r=>{r.physics.controls=proveLockControls(controlsInput({...kit,outsideCam:"switch"}));}],
  ["fresh alternate assembly",r=>{r.physics.assembly=solveLockCase({...kit,indicator:false});}],
  ["negative shared reserve",r=>{r.transfer!.boltDrive!.inputReserveN=-1;}],
  ["erase selector load",r=>{r.transfer!.boltDrive!.selectorN=0;}],
  ["drop takeoff reserve",r=>{Reflect.deleteProperty(r.transfer!.boltDrive!,"takeoffReserveNmm");}],
  ["invent shared torque",r=>{r.transfer!.insideBudgetNmm=900;}],
  ["omit physics",r=>{Reflect.deleteProperty(r,"physics");}],
];
test.each(mutations)("M029 · reject a re-sealed proof: %s",(_,mutate)=>{
  const forged=json(reference);
  mutate(forged);
  expect(readLockTruth(json(reseal(forged)),kit,"entrance")).toBe(false);
});
