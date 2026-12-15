// SPDX-License-Identifier: Apache-2.0
import { evaluateOpposingHandCell, OPPOSING_HAND_PRESETS as presets, proveOpposingHand } from "../src/geometry/opposing-hand";
import { checkOpposingHandWitness, opposingHandSha } from "../src/geometry/opposing-hand-witness";
type Editable<T> = T extends string ? string : T extends number ? number : T extends object ? { -readonly [K in keyof T]:Editable<T[K]> } : T;
type Packet=Editable<ReturnType<typeof proveOpposingHand>>;
function reseal(w:Packet) {
  const {travel,obstacles,schema,kind}=w;
  const {rows,translationMm:_stored,...claims}=obstacles;
  const travelDigest=opposingHandSha(travel),obstacleDigest=opposingHandSha({...claims,rows:rows.map(({margin:_margin,...row})=>row)});
  const head={schema,kind,travelDigest,obstacleDigest}, body={...head,travel,obstacles};
  return {...body,digest:opposingHandSha(head),storedDigest:opposingHandSha(body)};
}
const make=(key:keyof typeof presets)=>{
  const {fixture,range}=presets[key];return proveOpposingHand(fixture,range);
};
describe("opposing hand",()=>{
  it.each([["met","met"],["short","short"],["unknown","not proven"]] as const)("replays %s",(preset,grade)=>{
    const w=make(preset);
    expect(w.obstacles.verdict).toBe(grade);
    expect(checkOpposingHandWitness(JSON.parse(JSON.stringify(w))).ok).toBe(true);
  });
  it("balances a nonzero applied load in the same driver cell",()=>{
    const r=evaluateOpposingHandCell(presets.met.fixture,[.75,.75]);
    expect(r.translationMm?.[0]).toBeCloseTo(.125,12);
    expect(r.rows[0]?.margin?.[0]).toBeCloseTo(1.75,12); // N_L=3.75; required 2.
    expect(r.rows[1]?.margin?.[0]).toBeCloseTo(3.75,12); // N_R=5.75; exactly 2 N higher.
  });
  it("does not claim a saved pose after the left contact goes infeasible",()=>{
    const w=make("short");
    expect(w.obstacles.rows.map(r=>r.status)).toEqual(["short","not proven","not proven","not proven","not proven"]);
    expect(w.obstacles.translationMm).toBeNull();
    expect(w.travel.verifiedRange).toBeNull();
  });
  it("separates force from a backing clearance limit",()=>{
    const f=presets.met.fixture;
    const w=proveOpposingHand({...f,left:{...f.left,travelLimitMm:3}},presets.met.range);
    expect(w.obstacles.rows.map(r=>r.status)).toEqual(["met","met","short","met","met"]);
    expect(checkOpposingHandWitness(w).ok).toBe(true);
  });
  it("refuses an undeclared object",()=>{
    const w=proveOpposingHand({...presets.met.fixture,object:"unsupported"},presets.met.range);
    expect(w.obstacles.stop).toBe("unsupported-object");
    expect(checkOpposingHandWitness(w).ok).toBe(true);
  });
  const attacks:[string,(w:Packet)=>void][]=[
    ["force enclosure",w=>{w.obstacles.rows[0]!.margin=[99,100];}],
    ["translation",w=>{w.obstacles.translationMm=[.2,.3];}],
    ["axial load",w=>{w.travel.fixture.axialLoadN=[20,20];}],
    ["left gap",w=>{w.travel.fixture.left.gapMm=[80,80];}],
    ["right tendon",w=>{w.travel.fixture.right.tendonThrustN=[0,0];}],
    ["left pressure",w=>{w.travel.fixture.left.pressureThrustN=[0,0];}],
    ["bad stiffness",w=>{w.travel.fixture.left.stiffnessNPerMm=[0,0];}],
    ["ceiling",w=>{w.travel.fixture.maximumShiftMm=.01;}],
    ["force minimum",w=>{w.travel.fixture.minimumNormalN=20;}],
    ["unsupported geometry",w=>{w.travel.fixture.object="unsupported";}],
    ["interval",w=>{w.travel.verifiedRange=[0,1];}],
    ["grade",w=>{w.obstacles.rows[1]!.status="short";}],
    ["row identity",w=>{w.obstacles.rows.reverse();}],
    ["unit",w=>{w.obstacles.rows[0]!.units="mm";}],
    ["limit",w=>{w.obstacles.rows[2]!.limit=2;}],
  ];
  it.each(attacks)("rejects re-sealed %s",(_name,change)=>{
    const w:Packet=JSON.parse(JSON.stringify(make("met")));change(w);
    expect(checkOpposingHandWitness(reseal(w)).ok).toBe(false);
  });
});
