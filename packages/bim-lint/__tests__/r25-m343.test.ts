// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { proveSprag as prove, SPRAG_PRESETS as presets, spragGraph } from "../src/geometry/r25-m343";
import { readSprag as read } from "../src/geometry/r25-m343-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { readGraph } from "../src/geometry/joint-graph-witness";
import { fixedSpragConeControl } from "../src/geometry/moving-contact";

test.each([["met","met",null],["short","short","breakaway-drag"],["unknown","not proven","flank-support"]] as const)(
  "%s preset survives JSON", (id,verdict,stop)=>{
    const w=JSON.parse(JSON.stringify(prove(presets[id])));
    expect(read(w)).toEqual({ok:true,verdict});
    expect(w.stop).toBe(stop);expect(w.verified).toEqual(verdict==="met"?[0,60]:null);
  });
test("G5 sector and flank support on both rotating frame graphs, not a friction proof",()=>{
  for(const reverse of [false,true]){
    for(const [i,verdict] of [[presets.met,"clear"],[presets.unknown,"blocked"]] as const){
      const g=spragGraph(i,reverse),w=solveGraph(g);
      expect(readGraph(w,g)).toMatchObject({status:"ok",summary:{verdict}});
      expect(readGraph(w,spragGraph(i,!reverse)).status).toBe("rejected");
    }
  }
});
test("round 22 counterexample: neither one passing cone nor two prove overrun",()=>{
  expect(fixedSpragConeControl([.45,.5])).toMatchObject({insideStatus:"short",outsideStatus:"met",overrun:"not proven"});
  expect(fixedSpragConeControl([.6,.65])).toMatchObject({insideStatus:"met",outsideStatus:"met",overrun:"not proven"});
  expect(prove({...presets.met,outerStatic:[.6,.65]}).stop).toBe("contact-mode");
  expect(prove({...presets.met,preloadRad:0}).stop).toBe("unsupported-domain");
});
test("closed form shaft torque 50 F + 65 T = P, both loads positive, breakaway not running drag controls",()=>{
  const w=prove(presets.met),v=w.vertices[15]!;
  expect(v.drive.Ni[0]).toBeCloseTo(10.93125,10);
  expect(v.drive.No[0]).toBeCloseTo(11.46875,10);
  expect(v.drive.T[0]).toBeCloseTo(-3.6,10);
  expect(v.transition.dragNmm[0]).toBeCloseTo(50*16*13*257/(20*2080+13*3725),10);
  expect(v.slip.dragNmm[1]).toBeLessThan(13);
  expect(v.transition.dragNmm[0]).toBeGreaterThan(29);
  expect(prove({...presets.met,dragCapNmm:14}).verdict).toBe("short");
  expect(prove({...presets.met,dragCapNmm:v.transition.dragNmm[0]}).stop).toBe("drag-unresolved");
});
test("check all six force/moment directions at 81 interior and corner material choices",()=>{
  const w=prove(presets.met);
  let peak=0;
  for(const K of [140,151,160])for(const a of [.6,.632,.65])
  for(const k of [.12,.14,.16])for(const b of [.92,.93,.96]){
    const c=255/257,s=32/257,P=.1*K;
    const edge=-a*P/(65*s+a*(65*c-50));
    const kinetic=-k*P/(65*s+k*(65*c-50));
    peak=Math.max(peak,-50*edge,-50*kinetic);
    for(const f of [5,2,0,edge/2,edge,kinetic]){
      const T=(P-50*f)/65,No=(f+c*T)/s,Ni=c*No+s*T;
      expect(Ni).toBeGreaterThan(0);expect(No).toBeGreaterThan(0);
      expect(b*No).toBeGreaterThan(Math.abs(T));
      expect(a*Ni+1e-12).toBeGreaterThan(Math.abs(f));
      if(f===kinetic)expect(f+k*Ni).toBeCloseTo(0,12);
    }
  }
  expect(Math.max(...w.vertices.map(v=>v.transition.dragNmm[1]))).toBeCloseTo(peak,9);
});
test("unknown mode and incomplete profiles withhold a pass; bands declared and ordered",()=>{
  for(const w of [prove({...presets.met,innerKinetic:[.5,.6]}),prove({...presets.met,innerStatic:[.45,.5]}),
    prove({...presets.met,outerLobeMm:8}),prove({...presets.met,cageTravelDeg:91})]){
    expect(read(w)).toEqual({ok:true,verdict:"not proven"});expect(w.verified).toBeNull();
  }
  expect(()=>prove({...presets.met,driveNmm:NaN})).toThrow();
  expect(read({})).toEqual({ok:false});
});
const hash=(body:unknown)=>"sha256:"+sha256HexOf(canonicalJson(body));
type Mutable=Record<string,any>; // Deliberately mutate serialized receipts, not typed solver inputs.
const attacks:[string,(w:Mutable)=>void][]=[
  ["wrong radius",w=>{w.geometry.outerRadiusMm=5;}],
  ["shifted centre",w=>{w.geometry.outerCentreMm[1]=[8,8];}],
  ["zero supporting plane",w=>{w.geometry.backingMarginMm=[0,0];}],
  ["wrong arm",w=>{w.geometry.closingArmMm=[-1,-1];}],
  ["reversed contact",w=>{w.geometry.outerUnitRadial[0]=[-1,-1];}],
  ["shifted touch",w=>{w.geometry.outerContactMm[0]=[65,65];}],
  ["changed profile",w=>{w.input.outerLobeMm=8;}],
  ["forgot migration",w=>{w.motion.innerMigrationDeg=[0,60];}],
  ["reversed slip",w=>{w.motion.reverseSlipPerCageRadMm=100;}],
  ["wrong spring",w=>{w.vertices[2].cageClockwiseNmm=[0,0];}],
  ["wrong stiffness",w=>{w.input.springNmmRad=[100,200];}],
  ["missing vertex",w=>{w.vertices.pop();}],
  ["reused vertex",w=>{w.vertices[7]=w.vertices[6];}],
  ["impossible load",w=>{w.vertices[8].drive.Ni=[-1,-1];}],
  ["outer contact lost",w=>{w.vertices[8].drive.No=[0,0];}],
  ["unbalanced moment",w=>{w.vertices[0].drive.T=[0,0];}],
  ["inflated grip",w=>{w.vertices[3].wedgeInner=[10,10];}],
  ["reverse breakaway removed",w=>{w.vertices[6].transition=w.vertices[6].slip;}],
  ["invented overrun force",w=>{w.vertices[3].slip.F=[0,0];}],
  ["zero slip drag",w=>{w.vertices[8].slip.dragNmm=[0,0];}],
  ["sliding outer race",w=>{w.motion.outerSlip=1;}],
  ["wrong kinetic band",w=>{w.input.innerKinetic=[.05,.08];}],
  ["unproved cap",w=>{w.input.dragCapNmm=13;}],
  ["widened travel",w=>{w.verified=[0,120];}],
  ["false failure",w=>{w.stop="breakaway-drag";w.failedVertex=2;w.verified=null;w.verdict="short";}],
];
test.each(attacks)("reject re-sealed %s",(_label,attack)=>{
  const w:Mutable=JSON.parse(JSON.stringify(prove(presets.met)));
  attack(w);
  const {digest:_,storedDigest:__,geometry,vertices,...claims}=w;
  w.digest=hash(claims);w.storedDigest=hash({...claims,geometry,vertices});
  expect(read(w)).toEqual({ok:false});
});
