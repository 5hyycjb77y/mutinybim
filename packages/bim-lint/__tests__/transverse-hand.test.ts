// SPDX-License-Identifier: Apache-2.0
import { proveTransverseHand, TRANSVERSE_HAND_PRESETS as presets } from "../src/geometry/transverse-hand";
import { checkTransverseHandWitness, transverseHandSha } from "../src/geometry/transverse-hand-witness";
type Editable<T> = T extends string ? string : T extends number ? number : T extends object ? { -readonly [K in keyof T]:Editable<T[K]> } : T;
type Packet=Editable<ReturnType<typeof proveTransverseHand>>;
function make(k:keyof typeof presets){const p=presets[k];return proveTransverseHand(p.fixture,p.range);}
function reseal(w:Packet){
  const {schema,kind,travel,obstacles}=w;
  const {axial,...t}=travel;
  const travelDigest=transverseHandSha({...t,axialDigest:axial.digest});
  const obstacleDigest=transverseHandSha({verdict:obstacles.verdict,stop:obstacles.stop,rows:obstacles.rows.map(({margin:_m,...r})=>r)});
  const header={schema,kind,travelDigest,obstacleDigest};
  const body={...header,travel,obstacles};return {...body,digest:transverseHandSha(header),storedDigest:transverseHandSha(body)};
}
it.each([["met","met"],["short","short"],["unknown","not proven"]] as const)("replays %s",(k,verdict)=>{
  const w=make(k);
  expect(w.obstacles.verdict).toBe(verdict);
  expect(checkTransverseHandWitness(JSON.parse(JSON.stringify(w))).ok).toBe(true);
  if(k!=="met")expect(w.obstacles.displacementMm).toBeNull();
});
it("satisfies the exact unequal-pad stiffness point under signed shear",()=>{
  const {fixture,range}=presets.met;
  const pad={mu:[.55,.6],stiffnessNPerMm:[5,5]} as const;
  const f={...fixture,transverseLoadN:[-2,-2],pads:[pad,pad,pad,{...pad,stiffnessNPerMm:[10,10]}]} as const;
  const w=proveTransverseHand(f,range);
  // y = -2 / (5+5+5+10) = -0.08 and sum(k_i*y) = -2.
  expect(w.obstacles.displacementMm?.[0]).toBeCloseTo(-.08,12);
  expect(w.obstacles.displacementMm?.[1]).toBeCloseTo(-.08,12);
  expect(checkTransverseHandWitness(w).ok).toBe(true);
});
it("only the underallocated weak pad is short",()=>{
  const w=make("short");
  expect(w.obstacles.rows.map(r=>r.status)).toEqual(["short","met","met","met","met"]);
  expect(w.travel.verifiedRange).toBeNull();
});
it("fails closed when two axial contacts cannot hold",()=>{
  const {fixture,range}=presets.met;
  const w=proveTransverseHand({...fixture,axial:{...fixture.axial,axialLoadN:[20,20]}},range);
  expect(w.obstacles.stop).toBe("axial-hold-not-proven");
  expect(w.obstacles.rows.every(r=>r.margin===null)).toBe(true);
  expect(checkTransverseHandWitness(w).ok).toBe(true);
});
it("withholds a stick pose when travel clearance is short",()=>{
  const {fixture,range}=presets.met;
  const w=proveTransverseHand({...fixture,travelLimitMm:.05},range);
  expect(w.obstacles.rows.map(r=>r.status)).toEqual(["met","met","met","met","short"]);
  expect(w.obstacles.displacementMm).toBeNull();
  expect(checkTransverseHandWitness(w).ok).toBe(true);
});
const attacks:[string,(w:Packet)=>void][]=[
  ["enclosure",w=>{w.obstacles.rows[0]!.margin=[100,101];}],
  ["strict slip relation",w=>{w.obstacles.rows[0]!.relation="≥";}],
  ["displacement",w=>{w.obstacles.displacementMm=[0,0];}],
  ["transverse load",w=>{w.travel.fixture.transverseLoadN=[20,21];}],
  ["friction band",w=>{w.travel.fixture.pads[0].mu=[.01,.02];}],
  ["harder pad",w=>{w.travel.fixture.pads[0].stiffnessNPerMm=[80,80];}],
  ["first normal share",w=>{w.travel.fixture.leftFirstNormalFraction=[.01,.02];}],
  ["axial substitution",w=>{w.travel.fixture.axial.axialLoadN=[20,20];}],
  ["clearance",w=>{w.travel.fixture.travelLimitMm=.001;}],
  ["unproved driver range",w=>{w.travel.verifiedRange=[0,1];}],
  ["changed nested command",w=>{w.travel.axial.travel.requested=[0,1];}],
  ["forged accepted grade",w=>{w.obstacles.rows[0]!.status="short";}],
  ["wrong pad identity",w=>{w.obstacles.rows.reverse();}],
  ["invalid friction band",w=>{w.travel.fixture.pads[1].mu=[.9,.5];}],
  ["wrong stop",w=>{w.obstacles.stop="axial-hold-not-proven";}],
];
it.each(attacks)("rejects re-sealed %s",(_label,tamper)=>{
  const w:Packet=JSON.parse(JSON.stringify(make("met")));tamper(w);
  expect(checkTransverseHandWitness(reseal(w)).ok).toBe(false);
});
