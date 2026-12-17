// SPDX-License-Identifier: Apache-2.0
import { proveSoftHand, SOFT_HAND_PRESETS } from "../src/geometry/soft-hand";
import { checkSoftHandWitness, softHandSha } from "../src/geometry/soft-hand-witness";

const {met,short,unknown}=SOFT_HAND_PRESETS;
type Editable<T> = T extends string ? string : T extends number ? number : T extends object ? { -readonly [K in keyof T]:Editable<T[K]> } : T;
type Packet=Editable<ReturnType<typeof proveSoftHand>>;
const packet=():Packet=>JSON.parse(JSON.stringify(proveSoftHand(met)));
function reseal(w:ReturnType<typeof packet>){
  const {travel,obstacles,schema,kind}=w;
  const travelDigest=softHandSha(travel);
  const obstacleDigest=softHandSha({...obstacles,rows:obstacles.rows.map(({margin:_margin,...r}:Record<string,unknown>)=>r)});
  const head={schema,kind,travelDigest,obstacleDigest};
  const body={...head,travel,obstacles};return {...body,digest:softHandSha(head),storedDigest:softHandSha(body)};
}
describe("soft hand declared rigid-target proof",()=>{
  it.each([["met",met],["short",short],["not proven",unknown]] as const)("replays %s", (grade,input)=>{
    const w=proveSoftHand(input);
    expect(w.obstacles.verdict).toBe(grade);
    expect(w.travel.verifiedRange).toEqual(grade==="met"?input.range:null);
    expect(checkSoftHandWitness(JSON.parse(JSON.stringify(w))).ok).toBe(true);
  });
  it("matches a hand calculation with point inputs",()=>{
    const w=proveSoftHand({...met,range:[.75,1],object:{kind:"box",centreMm:[8,8],halfDepthMm:[4,4]},
      pressureMPa:[.25,.25],areaMm2:[40,40],tendonN:[12,12],tendonGain:[.5,.5],stiffnessNPerMm:[2,2]});
    // At 0.75: F=12 N, gap=4 mm, normal=4 N, reserve=3 N.
    // At 1: tip sticks at 4 mm, not the impossible free position 8 mm.
    w.obstacles.rows.forEach((r,j)=>{
      const expected=[4,3,1][j]!;
      expect(r.margin?.[0]).toBeLessThanOrEqual(expected);
      expect(r.margin?.[1]).toBeGreaterThanOrEqual(expected);
      expect((r.margin?.[1]??0)-(r.margin?.[0]??0)).toBeLessThan(1e-10);
    });
    expect(checkSoftHandWitness(w).ok).toBe(true);
  });
  it("separates grip from backing clearance",()=>{
    const w=proveSoftHand({...met,keepoutMm:4.5});
    expect(w.obstacles.rows.map(r=>r.status)).toEqual(["met","met","short"]);
    expect(w.obstacles.rows[2]?.at).toBe(1);
    expect(checkSoftHandWitness(w).ok).toBe(true);
  });
  it("stops beyond the small-displacement model",()=>{
    const w=proveSoftHand({...met,fingerLengthMm:50});
    expect(w.obstacles.stop).toBe("linear-domain");
    expect(checkSoftHandWitness(w).ok).toBe(true);
  });
  it("does not turn an uncertain contact onset into met or short",()=>{
    const w=proveSoftHand({...met,range:[.6,1]});
    expect(w.obstacles.rows[0]?.status).toBe("not proven");
    expect(checkSoftHandWitness(w).ok).toBe(true);
  });
  it.each([
    ["contact margin",(w:Packet)=>{w.obstacles.rows[0]!.margin=[10,11];}],
    ["force margin",(w:Packet)=>{w.obstacles.rows[1]!.margin=[10,11];}],
    ["clearance margin",(w:Packet)=>{w.obstacles.rows[2]!.margin=[10,11];}],
    ["force status",(w:Packet)=>{w.obstacles.rows[1]!.status="short";}],
    ["limit",(w:Packet)=>{w.obstacles.rows[2]!.limit=-1;}],
    ["relation",(w:Packet)=>{w.obstacles.rows[2]!.relation="≤";}],
    ["units",(w:Packet)=>{w.obstacles.rows[2]!.units="N";}],
    ["swapped requirements",(w:Packet)=>{w.obstacles.rows.reverse();}],
    ["unproved prefix",(w:Packet)=>{w.travel.verifiedRange=[0,1];}],
    ["driver substitution",(w:Packet)=>{w.travel.input.range=[.1,1];}],
    ["pressure changed",(w:Packet)=>{w.travel.input.pressureMPa=[.01,.02];}],
    ["tendon changed",(w:Packet)=>{w.travel.input.tendonGain=[.01,.02];}],
    ["keepout changed",(w:Packet)=>{w.travel.input.keepoutMm=3;}],
    ["wrong mode scope",(w:Packet)=>{w.travel.input.fingerLengthMm=40;}],
    ["object missing",(w:Packet)=>{w.travel.input.object.kind="unsupported";}],
    ["wrong stop",(w:Packet)=>{w.obstacles.stop="witnessed-limit";}],
    ["forged failure pose",(w:Packet)=>{w.obstacles.rows[0]!.at=.8;}],
  ] as const)("refuses re-sealed %s",(_n,change)=>{
    const w=packet();change(w);
    expect(checkSoftHandWitness(reseal(w)).ok).toBe(false);
  });
});
