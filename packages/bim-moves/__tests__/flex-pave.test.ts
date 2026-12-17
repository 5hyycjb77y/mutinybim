// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { flexBlindFixture, flexShadeFixture, proveFlexPave } from "../src/geometry/flex-pave";
import { checkFlexPaveWitness } from "../src/geometry/flex-pave-witness";
const sha=(x:unknown)=>`sha256:${sha256HexOf(canonicalJson(x))}`;
function reseal(w:ReturnType<typeof proveFlexPave>){
  const {digest:_d,storedDigest:_s,tree,travel,obstacles,...head}=w;
  const declared={...head,travelDigest:sha(travel),obstacleDigest:sha(obstacles)};
  return {...declared,tree,travel,obstacles,digest:sha(declared),storedDigest:sha({...declared,tree,travel,obstacles})};
}
const accepted=(w:unknown)=>checkFlexPaveWitness(JSON.parse(JSON.stringify(w))).ok;
const met=()=>proveFlexPave(flexBlindFixture);
const short=()=>proveFlexPave({...flexBlindFixture,heightLimit:40});
const unknown=()=>proveFlexPave({...flexBlindFixture,obstacles:[[[0,3],[0,3]]]});
describe("declared driver-dependent flex paving",()=>{
  it("proves both models over complete closed driver boxes",()=>{
    for(const x of [flexBlindFixture,flexShadeFixture]){
      const w=proveFlexPave(x);
      expect(w.travel.verified).toEqual(x.driver);
      expect(w.obstacles.verdict).toBe("met");
      expect(accepted(w)).toBe(true);
    }
  });
  it("does not sample only the endpoints: last fold drops from 50 to 32 mm",()=>{
    const w=short();
    expect(w.obstacles.stop).toBe("height-violation");
    expect(w.obstacles.failure?.driver[0]).toBeGreaterThan(4);
    expect(w.obstacles.failure?.driver[0]).toBeLessThan(8);
    expect(accepted(w)).toBe(true);
    const end=proveFlexPave({...flexBlindFixture,driver:[[8,8],[0,1]],heightLimit:40});
    expect(end.obstacles.verdict).toBe("met");
  });
  it("never turns an outer-envelope overlap into a concrete contact",()=>{
    const w=unknown();
    expect(w.obstacles.stop).toBe("outer-overlap");
    expect(w.travel.verified).toBeNull();
    expect(w.obstacles.failure).toBeNull();
    expect(accepted(w)).toBe(true);
  });
  it("witnesses crossed independent shade rails",()=>{
    const w=proveFlexPave({...flexShadeFixture,driver:[[15,22],[5,10]]});
    expect(w.obstacles.failure?.row).toBe("rail-order");
    expect(accepted(w)).toBe(true);
  });
  it("keeps a subdivided full-box proof distinct from single-leaf coverage",()=>{
    const w=proveFlexPave({...flexBlindFixture,driver:[[6,8],[0,1]],heightLimit:48});
    expect(w.obstacles.verdict).toBe("short");
    expect(Array.isArray(w.tree)).toBe(true);
    expect(accepted(w)).toBe(true);
  });
  const altered=[
    ["empty prefix asserted full",unknown(),{travel:{input:unknown().travel.input,verified:flexBlindFixture.driver}}],
    ["false input geometry",met(),{travel:{...met().travel,input:unknown().travel.input}}],
    ["altered driver with unseen shortage",met(),{travel:{input:short().travel.input,verified:flexBlindFixture.driver}}],
    ["removed partition child",short(),{tree:[0,"met"]}],
    ["replaced whole partition",short(),{tree:"met"}],
    ["invalid axis",short(),{tree:[2,"met","met"]}],
    ["fabricated failure",met(),{obstacles:{...met().obstacles,failure:{driver:[0,0],row:"height"}}}],
    ["overlap repurposed as contact",unknown(),{tree:"short"}],
    ["wrong verified domain",met(),{travel:{...met().travel,verified:[[0,2],[0,1]]}}],
    ["wrong verdict",met(),{obstacles:{...met().obstacles,verdict:"short"}}],
    ["wrong governing relation",met(),{obstacles:{...met().obstacles,rows:met().obstacles.rows.map(r=>({...r,relation:">"}))}}],
    ["wrong stop",met(),{obstacles:{...met().obstacles,stop:"outer-overlap"}}],
    ["missing guide assumption",met(),{assumptions:met().assumptions.slice(1)}],
    ["witness outside authored box",short(),{obstacles:{...short().obstacles,failure:{driver:[20,0],row:"height"}}}],
    ["false terminal fold witness",short(),{obstacles:{...short().obstacles,failure:{driver:[8,0],row:"height"}}}],
  ] as const;
  it.each(altered)("refuses re-sealed change: %s",(_label,w,change)=>{
    expect(accepted(reseal({...w,...change} as ReturnType<typeof proveFlexPave>))).toBe(false);
  });
});
