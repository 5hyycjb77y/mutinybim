// SPDX-License-Identifier: Apache-2.0
import { canonicalJson,sha256HexOf } from "@permitzip/bim-kernel";
import { kitForLock,lockCards } from "../src/geometry/r25-m029-truth";
import { proveLockTransfer,readLockTransfer,type LockTransferReceipt } from "../src/geometry/r26-m029";

const entrance=kitForLock("entrance");
const fresh=()=>proveLockTransfer(entrance,"entrance");
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const sha=(v:unknown)=>"sha256:"+sha256HexOf(canonicalJson(v));

describe("M029 • transmission rack",()=>{
  test.each(lockCards)("independent chart × all rest edges: %s",card=>{
    const k=kitForLock(card);
    const w=proveLockTransfer(k,card);
    expect(w.verdict).toBe("met");
    expect(w.verified).toBe(11*w.states.length);
    expect(w.verified).toBeGreaterThan(0);
    expect(w.baseline.matches.filter(x=>x.status==="met").map(x=>x.card)).toEqual([card]);
    expect(readLockTransfer(clone(w),k,card)).toBe(true);
    expect(w.graphs.every(g=>g.summary.verdict==="clear")).toBe(true);
    expect(w.parts.every(x=>x.status==="met"&&x.fitUm>0&&x.marginUm>0&&x.forceMarginMn>0)).toBe(true);
    expect(w.torques.every(t=>t.reserve>0)).toBe(true);
    expect(w.safety.bolt.status).toBe(k.deadbolt?"met":"absent");
  });
  test("sized for simultaneous peak pickup, not two separate lever strokes",()=>{
    const w=fresh();
    // R25 latch peak + new plate incl ridge + two spring U fingers.
    const peak=(22.75+13.5+7)*(15+14/16)+36;
    expect(w.torques.find(t=>t.port==="innerHub+")!.demand).toBe(1000*peak);
    expect(w.margins?.brakeMn).toBe(500);
    expect(w.margins?.stopMn).toBe(2000);
    expect(w.verified).toBe(66);
    expect(w.graphs.flatMap(g=>g.request.graph.pairs)).toHaveLength(
      w.hulls.reduce((n,a,i)=>n+w.hulls.slice(i+1).filter(b=>b.joint!==a.joint).length,0)-w.contact.length);
    expect(w.profiles?.bolt.filter(x=>x.ridge6===24).map(x=>x.q6)).toEqual([32,40]);
    expect(w.profiles?.latch.at(-1)?.tail).toBe(10);
  });
  test.each([[0,"met"],[489,"met"],[490,"not proven"],[499,"not proven"],[500,"not proven"],
    [501,"short"],[600,"short"],[800,"short"],[801,"not proven"],[-1,"not proven"],[.5,"not proven"]] as const)(
    "%i µm: %s",(play,result)=>{
      const w=proveLockTransfer(entrance,"entrance",play);
      expect(w.verdict).toBe(result);
      expect(readLockTransfer(clone(w),entrance,"entrance",play)).toBe(true);
      if(result!=="met"){
        expect(w.verified).toBe(0);
        expect(w.rows).toHaveLength(0);
        expect(w.safety.inside.status).toBe("not proven");
      }
      if(result==="short")expect(w.counterexample?.trace).toEqual(["stopLock","keyUnlock"]);
    });
  test("pull link and plate are different parts",()=>{
    const k={...entrance,link:false},w=proveLockTransfer(k,"entrance");
    expect(w.verdict).toBe("short");
    expect(w.safety.bolt.status).toBe("met");
    expect(w.safety.inside.index).toBe(22);
    expect(w.rows[22]).toMatchObject({action:"inside",latch:true,bolt:false,after:{bolt:true,door:"closed"}});
    expect(readLockTransfer(clone(w),k,"entrance")).toBe(true);
  });
  test("short toe: the wrong cam cannot release the dog",()=>{
    const k={...kitForLock("classroom"),outsideCam:"lockOnly" as const};
    const w=proveLockTransfer(k,"classroom");
    expect(w.parts.find(x=>x.id==="key.release")).toMatchObject({marginUm:-1000,strokeUm:0,status:"short"});
    expect(w.rows[25]).toMatchObject({action:"keyUnlock",after:{dog:true}});
    expect(w.verdict).toBe("short");
    expect(readLockTransfer(clone(w),k,"classroom")).toBe(true);
  });
  test("removing the blade does not change the card, but fails the hold",()=>{
    const k={...entrance,guard:false};
    const w=proveLockTransfer(k,"entrance");
    expect(w.verdict).toBe("short");
    expect(w.safety.guard.status).toBe("short");
    expect(w.baseline.matches.find(x=>x.card==="entrance")!.status).toBe("met");
    expect(readLockTransfer(clone(w),k,"entrance")).toBe(true);
  });
  test("missing receiver and off-chart placement both withhold closure",()=>{
    for(const k of [{...entrance,deadbolt:false},{...entrance,fitOffsetMm:.75},{...entrance,outsideSpring:false}]){
      const w=proveLockTransfer(k,"entrance");
      expect(w.verdict).toBe("not proven");
      expect(w.verified).toBe(0);
      expect(readLockTransfer(clone(w),k,"entrance")).toBe(true);
    }
  });
  test("expected job cannot be supplied by the receipt",()=>{
    const w=fresh();
    expect(readLockTransfer(w,entrance,"entrance",101)).toBe(false);
    expect(readLockTransfer(w,{...entrance,link:false},"entrance")).toBe(false);
    expect(readLockTransfer(w,entrance,"office")).toBe(false);
  });
});

// Re-seal both hashes after each false claim. A hash comparison alone
// would accept every case. Test through the shipped composite entry point.
type Edit=(w:LockTransferReceipt)=>void;
const edits:[string,Edit][]=[
  ["pin hull",w=>{w.hulls.find(x=>x.id==="outer:15")!.hi[0]=12;}],
  ["toe reversal",w=>{w.fingers[0]!.sign*=-1;}],
  ["omitted link",w=>{w.fingers.splice(2,1);}],
  ["contact list",w=>{w.contact.pop();}],
  ["plate slot",w=>{w.profiles!.bolt[2]!.out6=0;}],
  ["ridge width",w=>{w.profiles!.bolt[4]!.ridge6=20;}],
  ["secondary pin",w=>{w.profiles!.bolt[4]!.keeper6=0;}],
  ["blade",w=>{w.profiles!.latch[2]!.lift=1;}],
  ["leaf",w=>{w.graphs[0]!.proof=[];}],
  ["unchecked pair",w=>{w.graphs[0]!.request.graph.pairs=[];}],
  ["unexamined page",w=>{w.graphs.pop();}],
  ["hub arm",w=>{w.margins!.armUm+=1;}],
  ["plunger return",w=>{w.margins!.plungerMn=10;}],
  ["loaded stop",w=>{w.margins!.stopMn=9999;}],
  ["pressure",w=>{w.parts[0]!.forceMarginMn+=1;}],
  ["fit",w=>{w.parts[0]!.fitUm+=1;}],
  ["play",w=>{w.parts[0]!.marginUm+=1;}],
  ["torque",w=>{w.torques[1]!.demand-=100;}],
  ["receiver grade",w=>{w.parts[0]!.status="short";}],
  ["inside safety",w=>{w.safety.inside.index=0;}],
  ["bolt state",w=>{w.states[1]!.bolt=!w.states[1]!.bolt;}],
  ["successor",w=>{w.rows[0]!.to+=1;}],
  ["reachability",w=>{w.rows.pop();}],
  ["law",w=>{Object.assign(w.laws,{hubMu:[0,0]});}],
  ["relabel",w=>{Object.assign(w,{verdict:"short"});}],
];
describe("independently reject re-sealed counterclaims",()=>{
  let original:LockTransferReceipt;
  beforeAll(()=>{ original=fresh(); });
  test.each(edits)("%s",(_,edit)=>{
    const w=clone(original);
    edit(w);
    const {storedDigest,...body}=w;
    const {digest,baseline,graphs,hulls,contact,fingers,...answer}=body;
    Object.assign(body,{digest:sha(answer)});
    const forged={...body,storedDigest:sha(body)};
    expect(forged.storedDigest).not.toEqual(storedDigest);
    expect(readLockTransfer(forged,entrance,"entrance")).toBe(false);
  });
});
