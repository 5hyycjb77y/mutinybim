// SPDX-License-Identifier: Apache-2.0
import {canonicalJson,sha256HexOf} from "@permitzip/bim-kernel";
import {HELD_CLOSER_PRESETS,proveHeldCloser} from "../src/geometry/held-closer";
import {checkHeldCloserWitness} from "../src/geometry/held-closer-witness";

const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
type Edit={-readonly [K in keyof ReturnType<typeof proveHeldCloser>]:ReturnType<typeof proveHeldCloser>[K]};
function reseal(w:Edit) {
  const {travel,obstacles,schema,kind}=w;
  const header={schema,kind,travelDigest:sha({input:travel.input,verifiedRange:travel.verifiedRange}),obstacleDigest:sha(obstacles)};
  return {...header,travel,obstacles,digest:sha(header),storedDigest:sha({...header,travel,obstacles})};
}
describe("one shared driver, cam and captured shoe",()=>{
  test.each(Object.entries(HELD_CLOSER_PRESETS))("independent receipt replay: %s",(name,i)=>{
    const report=proveHeldCloser(i), result=checkHeldCloserWitness(JSON.parse(JSON.stringify(report)));
    expect(result.ok).toBe(true);
    expect(report.obstacles.verdict).toBe(name==="met"?"met":name==="unknown"?"not proven":"short");
    expect(report.obstacles.rows.filter(r=>r.status==="short").map(r=>r.key))
      .toEqual(name==="cam-short"?["cam"]:name==="shoe-short"?["outer"]:[]);
    if(name.endsWith("-short"))expect(report.obstacles.rows.filter(r=>r.status==="met")).toHaveLength(name==="cam-short"?4:5);
  });
  test("a sustained contact can still lack the declared hinge return torque",()=>{
    const w=proveHeldCloser({...HELD_CLOSER_PRESETS.met,hingeResistanceNmm:32});
    expect(w.obstacles.rows.filter(r=>r.status==="short").map(r=>r.key)).toEqual(["return"]);
    expect(checkHeldCloserWitness(w).ok).toBe(true);
  });
  test("closed form at t = 3/8, shared pose encloses x=288/11, radius=438/11 and lift=3",()=>{
    const a=proveHeldCloser(HELD_CLOSER_PRESETS.met);
    const pose=a.travel.poses![1]!;
    for(const [value,b] of [[288/11,pose.shoeXMm],[438/11,pose.shoeRadialMm],[3,pose.camStrokeMm]] as const){
      expect(b[0]).toBeLessThanOrEqual(value);expect(b[1]).toBeGreaterThanOrEqual(value);
    }
  });
  test.each([
    ["pose angle", (w:Edit)=>{w.travel.poses![1]!.t=.3;}],
    ["pose x", (w:Edit)=>{w.travel.poses![1]!.shoeXMm=[0,1];}],
    ["pose radial", (w:Edit)=>{w.travel.poses![1]!.shoeRadialMm=[0,1];}],
    ["cam stroke", (w:Edit)=>{w.travel.poses![1]!.camStrokeMm=[0,1];}],
    ["wrong captured rail", (w:Edit)=>{w.travel.input.railHeightMm=31;}],
    ["inflate exterior gap", (w:Edit)=>{w.travel.stored!.outer=[100,200];}],
    ["wrong preload", (w:Edit)=>{w.travel.input.preloadN=0;}],
    ["swap cam with shoe", (w:Edit)=>{w.obstacles.rows.reverse();}],
    ["omit rows", (w:Edit)=>{w.obstacles.rows.pop();}],
    ["replace stop", (w:Edit)=>{Object.assign(w.obstacles,{stop:"unsupported-domain"});}],
    ["replace verified endpoint", (w:Edit)=>{w.travel.verifiedRange=[0,.5];}],
    ["replace response", (w:Edit)=>{Object.assign(w.obstacles,{verdict:"short"});}],
    ["wrong axial load band", (w:Edit)=>{w.travel.input.openingLoadN=[0,50];}],
    ["remove pose", (w:Edit)=>{w.travel.poses!.pop();}],
    ["inflate window width", (w:Edit)=>{w.travel.input.slotHalfWidthMm=100;}],
  ] as const)("rejects re-sealed %s",(_label,edit)=>{
    const w=structuredClone(proveHeldCloser(HELD_CLOSER_PRESETS.met));edit(w);
    expect(checkHeldCloserWitness(reseal(w)).ok).toBe(false);
  });
});
