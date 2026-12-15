// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { flexBeltFixture, proveFlexBelt } from "../src/geometry/flex-belt";
import { checkFlexBeltWitness } from "../src/geometry/flex-belt-witness";

const s=(x:unknown)=>`sha256:${sha256HexOf(canonicalJson(x))}`;
function reseal(w:ReturnType<typeof proveFlexBelt>){
  const {storedDigest:_a,digest:_b,travel,obstacles,...head}=w;
  const declared={...head,travelDigest:s(travel),obstacleDigest:s(obstacles)};
  return {...declared,travel,obstacles,digest:s(declared),storedDigest:s({...declared,travel,obstacles})};
}
describe("declared two-span belt take-up",()=>{
  const correct=proveFlexBelt(flexBeltFixture);
  const long=proveFlexBelt({...flexBeltFixture,extension:[0,25]});
  const loose=proveFlexBelt({...flexBeltFixture,takeup:[0,18]});
  const uncertain=proveFlexBelt({...flexBeltFixture,obstacles:[[[0,2],[0,2]]]});
  const unsupported=proveFlexBelt({...flexBeltFixture,takeup:[0,450]});
  test("agrees with corner elongation arithmetic and exact no-claim controls",()=>{
    expect(correct.obstacles.verdict).toBe("met");
    expect(long.obstacles.failure).toEqual({at:[25,0,1051,1020],row:"maximum-elongation"});
    expect(loose.obstacles.failure).toEqual({at:[0,18,1050,1022],row:"minimum-elongation"});
    expect(uncertain.obstacles.stop).toBe("outer-overlap");
    expect(uncertain.travel.verified).toBeNull();
    expect(unsupported.obstacles.stop).toBe("unsupported-domain");
    for(const w of [correct,long,loose,uncertain,unsupported])expect(checkFlexBeltWitness(JSON.parse(JSON.stringify(w))).ok).toBe(true);
  });
  const mutations=[
    {travel:{...correct.travel,input:long.travel.input}},
    {travel:{...correct.travel,input:uncertain.travel.input}},
    {travel:{...correct.travel,verified:[[0,25],[0,5]]}},
    {obstacles:{...correct.obstacles,rows:correct.obstacles.rows.slice(1)}},
    {obstacles:{...correct.obstacles,verdict:"short"}},
    {obstacles:{...correct.obstacles,stop:"outer-overlap"}},
    {obstacles:{...correct.obstacles,failure:{at:[0,0,1050,1022],row:"minimum-elongation"}}},
    {travel:{...correct.travel,verified:null}},
    {assumptions:[]},
  ] as const;
  test.each(mutations)("declines semantic forgery %# after re-sealing",(patch)=>{
    const w=reseal({...correct,...patch} as ReturnType<typeof proveFlexBelt>);
    expect(checkFlexBeltWitness(w).ok).toBe(false);
  });
});
