// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { OPPOSED_CAM_PRESETS as presets, opposedCamCell, proveOpposedCam as prove } from "../src/geometry/opposed-cam";
import { readOpposedCam as read } from "../src/geometry/opposed-cam-witness";
import { opposedCamGraph } from "../src/geometry/opposed-cam-graph";
import { solveGraph } from "../src/geometry/joint-graph";
import { readGraph } from "../src/geometry/joint-graph-witness";
import { fixedSpragConeControl } from "../src/geometry/moving-contact";

test.each([["met","met"],["short","short"],["unknown","not proven"]] as const)("plain JSON %s preset", (preset,verdict)=>{
  const w=JSON.parse(JSON.stringify(prove(presets[preset])));
  expect(read(w)).toEqual({ok:true,verdict});
  expect(w.verified).toEqual(verdict==="met"?[0,2]:null);
});
test("the finite faces have separately checked G5 geometry, not contact mode",()=>{
  for(const [i,v] of [[presets.met,"clear"],[presets.unknown,"blocked"]] as const){
    const req=opposedCamGraph(i), w=solveGraph(req);
    expect(readGraph(w,req)).toMatchObject({status:"ok",summary:{verdict:v}});
  }
});
test("closed-form crossing (2−sqrt(3)), bearing balance, stop margin and actuator short",()=>{
  const m=prove(presets.met), [l,h]=m.transition!, root=2-Math.sqrt(3);
  expect(l).toBeLessThan(root);expect(h).toBeGreaterThan(root);
  expect(m.cells.some(c=>c.driver[0]===1)).toBe(true);
  expect(m.cells.at(-1)!.holdTorque[0]).toBeGreaterThan(41);
  expect(Math.max(...m.cells.map(c=>c.releaseNeed[1]))).toBeLessThan(71);
  const contact=opposedCamCell(presets.met,[1,1]), apart=opposedCamCell(presets.met,[0,0]);
  expect(contact.upper.normal[0]).toBeGreaterThan(39.999);
  expect(contact.lower.normal[0]).toBeGreaterThan(1.999);
  expect(contact.bearingY[0]).toBeGreaterThan(37.59);
  expect(apart.upper.gap[0]).toBeGreaterThan(1.999);
  expect(apart.upper.normal).toEqual([0,0]);
  expect(contact.upper.advanceSlip[1]).toBeLessThan(0);
  expect(contact.lower.advanceSlip[0]).toBeGreaterThan(0);
  expect(prove(presets.short).rows[1]).toEqual({id:"reverse-actuator",relation:"<=",limit:1,status:"short",at:1});
});
test("stop state and two passing fixed cones do not establish sticking or reverse freewheel",()=>{
  expect(prove(presets.met).holdFrictionDirection).toBe("unknown");
  expect(fixedSpragConeControl([.45,.5])).toMatchObject({insideStatus:"short",outsideStatus:"met",overrun:"not proven"});
  expect(fixedSpragConeControl([.6,.65])).toMatchObject({insideStatus:"met",outsideStatus:"met",overrun:"not proven"});
});
test("a lower contact that loses load, face edge, and ambiguous domain are not proven",()=>{
  expect(prove({...presets.met,lowerStopMm:7}).stop).toBe("contact-mode");
  expect(prove({...presets.met,halfFaceMm:4}).stop).toBe("face-end");
  expect(prove({...presets.met,travel:[0,1]}).stop).toBe("unsupported-domain");
  expect(()=>opposedCamCell(presets.met,[2,3])).toThrow(RangeError);
});

const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
type Mutable=Record<string,any>; // Intentional: fuzz untrusted, deserialized certificates.
function reseal(w:Mutable){
  const {digest:_,storedDigest:__,cells,endpoint,releaseAt,...claims}=w;
  w.digest=sha(claims);w.storedDigest=sha({...claims,cells,endpoint,releaseAt});
}
const attacks:[string,(w:Mutable)=>void][]=[
  ["missing partition",w=>{w.cells.splice(4,1);}],
  ["interchanged cells",w=>{[w.cells[0],w.cells[1]]=[w.cells[1],w.cells[0]];}],
  ["moved crossing bracket",w=>{w.transition=[.4,.4001];}],
  ["zero-gap inflation mistake",w=>{w.cells[0].upper.gap=[0,0];}],
  ["negative complementarity",w=>{w.cells.at(-1).upper.normal[0]=-1;}],
  ["outward invented force",w=>{w.cells.at(-1).upper.normal[0]=40;}],
  ["suppressed second force",w=>{w.cells[0].lower.normal=[0,0];}],
  ["forged surface point",w=>{w.cells[0].lower.diskLocalNormal[0]=[0,0];}],
  ["flipped race normal",w=>{w.cells[0].lower.worldNormal[1]=1;}],
  ["forged slider stop",w=>{w.cells[0].upper.faceY=[1,1];}],
  ["unbalanced bearing",w=>{w.cells.at(-1).bearingY=[0,0];}],
  ["changed stiffness band",w=>{w.input.upperK[1]=30;}],
  ["changed friction band",w=>{w.input.mu=[.5,.8];}],
  ["invented static mode",w=>{w.holdFrictionDirection="sticking";}],
  ["relabeled rotation slip",w=>{w.reverseSlip=["left","right"]; }],
  ["tiny actuator with old verdict",w=>{w.input.releaseTorqueNmm=1;w.rows[1].limit=1;}],
  ["removed strict hold relation",w=>{w.rows[0].relation=">=";}],
  ["contact solver after face cutoff",w=>{w.input.halfFaceMm=2;}],
  ["widened verified interval",w=>{w.verified=[0,3];}],
  ["false margin shortage",w=>{
    w.rows[0].status="short";w.rows[0].at=2;w.verdict="short";w.stop="witnessed-limit";w.verified=null;
  }],
];
test.each(attacks)("rejects resealed %s",(_n,mutate)=>{
  const w=JSON.parse(JSON.stringify(prove(presets.met)));mutate(w);reseal(w);
  expect(read(w).ok).toBe(false);
});
