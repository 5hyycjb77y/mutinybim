// SPDX-License-Identifier: Apache-2.0
import { lockKit } from "../src/geometry/r25-m029-case-witness";
import { controlsInput, controlsTravelRequest, proveLockControls,
  type ControlsInput, type LockControlsReceipt } from "../src/geometry/r25-m029-controls";
import { checkLockControls } from "../src/geometry/r25-m029-controls-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { readGraph } from "../src/geometry/joint-graph-witness";
import { paveNdSha } from "../src/geometry/pave-nd-witness";

const question = (o:Partial<ControlsInput>={}) => ({...controlsInput(lockKit()),...o});
const solve=(o:Partial<ControlsInput>={})=>proveLockControls(question(o));
const get=(r:LockControlsReceipt,action:string)=>r.witness.traces.find(t=>t.action===action)!;
const round=(r:LockControlsReceipt):LockControlsReceipt=>JSON.parse(JSON.stringify(r));
function reseal(r:LockControlsReceipt) {
  const {schema,kind,input,capabilities,status,stop,witness}=r;
  return {...r,declaredDigest:paveNdSha({schema,kind,input,capabilities,status,stop}),storedDigest:paveNdSha(witness)};
}

test("positive drive: combined reverse loads the yoke and bolt together",()=>{
  const r=solve();
  expect(checkLockControls(round(r),question())).toBe(true);
  expect(r.status).toBe("met");
  expect(get(r,"outsideWithdrawsBolt")).toMatchObject({effort:294,unit:"Nmm",total:684,limit:800});
  expect(get(r,"outsideRetracts")).toMatchObject({effort:390,total:684,drivenMm:12,returnReserveN:.5});
  expect(get(r,"boltLocks")).toMatchObject({travelMm:12,reduction:3,drivenMm:4});
  expect(get(r,"stopsUnlock")).toMatchObject({unit:"N",effort:6.5,drivenMm:4});
});
test("full quarter-turn follower faces clear native graph; shorten a face past neutral",()=>{
  const request=controlsTravelRequest(question());
  const w=solveGraph(request);
  expect(readGraph(w,request).status).toBe("ok");
  expect(w.summary).toMatchObject({verdict:"clear",verified:[[-90,90]],leaves:1});
  request.graph.hooks!.require[1]!.limit=.011;
  request.graph.drivers[0]!.range=[0,0];
  expect(solveGraph(request).summary.verdict).toBe("blocked");
});
test("an asymmetric 5 mm gap defeats only the negative stroke",()=>{
  const r=solve({outsideCam:"lockOnly"});
  expect(r.status).toBe("short");
  expect(r.capabilities).toMatchObject({outsideLocks:"met",outsideUnlocks:"short"});
  expect(get(r,"outsideUnlocks")).toMatchObject({drivenMm:0,endGapMm:1,stop:"insufficient-throw"});
});
test("no movable target: buttons stroke, no dog moves",()=>{
  const r=solve({dog:"none"});
  expect(r.status).toBe("short");
  for (const a of ["stopsLock","stopsUnlock"])
    expect(get(r,a)).toMatchObject({riseMm:4,drivenMm:0,target:false,stop:"no-moving-target"});
  expect(r.capabilities).toMatchObject({dogBlocks:"short",dogReleases:"met"});
});
test("a fixed stop blocks outside rotation but leaves the external yoke path",()=>{
  const r=solve({dog:"fixed",stops:false,outsideCam:"latch",thumbturn:"none",deadbolt:false});
  expect(r.status).toBe("met");
  expect(r.capabilities).toMatchObject({dogBlocks:"met",dogReleases:"short",outsideRetracts:"met"});
});
test("opposed rods shift the same dog; release only has one rod",()=>{
  const r=solve({outsideCam:"release",thumbturn:"switch",insideCam:"switch"});
  expect(r.capabilities).toMatchObject({outsideLocks:"short",outsideUnlocks:"met",insideLocks:"met",
    insideUnlocks:"met",thumbLocks:"met",thumbUnlocks:"met"});
});
test("a marginal return or shared effort cannot certify the travel",()=>{
  expect(solve({rodDragN:[.5,1]}).stop).toBe("stopsLock:rod-return-unproved");
  const low=solve({availableNmm:[683.75,900]});
  expect(low.status).toBe("not proven");
  expect(low.capabilities).toMatchObject({outsideRetracts:"not proven",
    outsideWithdrawsBolt:"not proven",outsideThrowsBolt:"met"});
  expect(solve({availableNmm:[684,900]}).status).toBe("met");
  expect(solve({dogDragN:[1,3.25]}).capabilities.boltLocks).toBe("not proven");
  expect(solve({buttonN:[6.25,10]}).capabilities.stopsLock).toBe("not proven");
});
test("closed forms at 3-4-5, plus an exhaustive 504 selection census",()=>{
  // tan(θ/2)=1/2 gives cos=3/5 and sin=4/5. 5× lift,
  // 5× torque lever arm and 5× dog travel at the SAME pin pose.
  const c=get(solve(),"outsideWithdrawsBolt");
  expect(c.atFourFifths).toEqual({pinX5:36,signedInput5:-48,delivered5:48});
  expect(get(solve(),"boltUnlocks").atFourFifths.delivered5).toBe(16);
  let count=0;
  for (const dog of ["none","fixed","switch"] as const)
    for (const stops of [true,false]) for (const deadbolt of [true,false])
      for (const thumbturn of ["none","bolt","switch"] as const)
        for (const insideCam of ["none","switch"] as const)
          for (const outsideCam of ["none","switch","latch","release","lockOnly","bolt","combined"] as const) {
            const q=question({dog,stops,deadbolt,thumbturn,insideCam,outsideCam});
            const r=proveLockControls(q);
            expect(checkLockControls(round(r),q)).toBe(true);
            expect(r.capabilities.outsideRetracts==="met").toBe(outsideCam==="latch" || outsideCam==="combined");
            expect(r.capabilities.stopsLock==="met").toBe(stops && dog==="switch");
            count++;
          }
  expect(count).toBe(504);
});
test("invalid source and non-lattice force questions cannot produce a certificate",()=>{
  expect(()=>solve({dog:"invalid" as "none"})).toThrow();
  expect(()=>solve({rateNPerMm:[.2499999,.5]})).toThrow();
  expect(()=>solve({dogDragN:[1,-1]})).toThrow();
  expect(()=>solve({buttonN:[Number.NaN,10]})).toThrow();
  expect(checkLockControls(solve(),question({dog:"fixed"}))).toBe(false);
});

const changes:[string,(r:LockControlsReceipt)=>void][]=[
  ["collar point",r=>{r.witness.dog.collarMm=5;}],
  ["dog slot",r=>{r.witness.dog.lockedNearMm=8;}],
  ["dog retraction",r=>{r.witness.dog.openNearMm=6;}],
  ["dog motion at rest",r=>{r.witness.dog.pointSpeedMmPerRad=0;}],
  ["false intermediate",r=>{get(r,"outsideRetracts").atFourFifths.delivered5=44;}],
  ["wrong rod side",r=>{get(r,"outsideRetracts").sense=1;}],
  ["cam radius",r=>{get(r,"outsideWithdrawsBolt").travelMm=11;}],
  ["unphysical free lift",r=>{get(r,"thumbThrowsBolt").gapMm=1;}],
  ["wrong transmission",r=>{get(r,"boltLocks").reduction=2;}],
  ["missing load",r=>{get(r,"outsideRetracts").effort=2;}],
  ["ignore simultaneous",r=>{get(r,"outsideRetracts").total=390;}],
  ["stale return",r=>{get(r,"stopsLock").returnReserveN=2;}],
  ["pretend target",r=>{get(r,"boltLocks").target=false;}],
  ["fake proof",r=>{r.capabilities.outsideLocks="met";}],
  ["disappeared rod",r=>{r.witness.traces.splice(2,1);}],
  ["duplicate rod",r=>{r.witness.traces.push(get(r,"stopsUnlock"));}],
  ["new force band",r=>{r.input.rodDragN=[1,1];}],
  ["new housing",r=>{r.input.dog="fixed";}],
  ["new profile",r=>{r.input.outsideCam="lockOnly";}],
  ["unfounded refusal",r=>{r.status="not proven";}],
  ["wrong stop",r=>{r.stop="other";}],
];
test.each(changes)("reject resealed %s",(_,change)=>{
  const r=round(solve()); change(r);
  expect(checkLockControls(reseal(r))).toBe(false);
});
test("reject resealed success on a short reverse cam or a stopped proof",()=>{
  for (const r of [solve({outsideCam:"lockOnly"}),solve({rodDragN:[.5,1]})]) {
    r.status="met"; r.stop=null;
    expect(checkLockControls(reseal(r))).toBe(false);
  }
});
