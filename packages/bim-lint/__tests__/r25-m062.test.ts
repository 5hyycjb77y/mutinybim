// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { checkSectionalDoor as read, solveSectionalDoor as run, sectionalFixture as f, sectionalPose } from "../src/geometry/r25-m062";

type Proof = ReturnType<typeof run>;
const sha = (value: unknown) => "sha256:" + sha256HexOf(canonicalJson(value));
function seal(r: Proof) {
  const { cells, guide, unresolved, drum, digest: _d, storedDigest: _s, ...head } = r;
  const body = { ...head, digest: sha(head), cells, guide, unresolved, drum };
  return { ...body, storedDigest: sha(body) };
}
function roundTrip(r: Proof): Proof { return JSON.parse(JSON.stringify(r)); }
const met = run(f), short = run({...f, minHingeCos:.9}), partial = run({...f,maxDepth:6});
test("M062 full bend: chart, G5 and both chords checked across the entire range", () => {
  expect(met.verdict).toBe("met");
  expect(met.verifiedRange).toEqual(f.rangeMm);
  expect(met.guide.status).toBe("met");
  expect(met.drum?.summary.verdict).toBe("clear");
  expect(met.rows.every(x=>x.status==="met")).toBe(true);
  expect(seal(met)).toEqual(met);
  expect(read(roundTrip(met))).toBe(true);
  for (const [j,p] of sectionalPose(-400).entries()) {
    expect(p[0][0]).toBeCloseTo(0,4);expect(p[1][0]).toBeCloseTo(-400+200*j,4);
  }
  for (const [j,p] of sectionalPose(340).entries()) {
    expect(p[1][0]).toBeCloseTo(200,4);expect(p[0][0]).toBeCloseTo(540-100*Math.PI+200*j,4);
  }
});
test("15°→75° hand oracle: 60° sector holds a 200 mm chord; arc-length spacing would shrink it",()=>{
  const [a,b]=sectionalPose(200*Math.PI/12);
  // cos 15°=(√6+√2)/4; sin 15°=(√6−√2)/4, 75° swaps them.
  const h=50*(Math.sqrt(6)+Math.sqrt(2)), l=50*(Math.sqrt(6)-Math.sqrt(2));
  for(const [band,v] of [[a[0],200-h],[a[1],l],[b[0],200-l],[b[1],h]] as const) {
    expect(band[0]).toBeLessThanOrEqual(v);expect(band[1]).toBeGreaterThanOrEqual(v);
  }
  expect((a[0][0]+b[0][0])/2).toBeCloseTo(77.525513,5);
  expect((a[1][0]+b[1][0])/2).toBeCloseTo(122.474487,5);
  expect(Math.hypot(b[0][0]-a[0][0],b[1][0]-a[1][0])).toBeCloseTo(200,5);
  // Independent numeric control for the wrong construction 2R sin(L/2R).
  expect(400*Math.sin(.5)).toBeCloseTo(191.770215,5);
});
test("end poses clear the hinge limit; only interior excursion witnesses the failure",()=>{
  expect(short.failure?.q).toBe(-30);
  expect(short.failure?.row).toBe("hinge cosine");
  expect(short.failure?.margin[1]).toBeLessThan(-.33);
  expect(read(roundTrip(short))).toBe(true);
  for (const rangeMm of [[-400,-399],[339,340]] as const) {
    expect(run({...f,rangeMm,minHingeCos:.9,maxResidualN:300}).verdict).toBe("met");
  }
});
test("spring, wrap, force and chart can each independently stop the proof",()=>{
  const lost=run({...f,stiffnessNmPerRad:[.73,.74]});
  // 740 mm taken up / 50 mm radius = 14.8 rad. (10.2−.73·14.8)/.05−2 = −14.08 N.
  expect(lost.failure?.row).toBe("tension floor");
  expect(lost.failure?.margin[1]).toBeCloseTo(-14.08,5);
  const load=run({...f,panelWeightN:[128,129]});
  expect(load.failure?.row).toBe("opening assist");
  const low=run({...f,torqueAtStartNm:[10.95,11.1],tensionWindowN:[2,230],maxResidualN:12});
  expect(low.failure?.row).toBe("closing restraint");
  const large=run({...f,rollerRadiusMm:13}),small=run({...f,rollerRadiusMm:7});
  expect(large.guide.failure?.row).toBe("inside");
  expect(small.guide.failure?.row).toBe("lip-overlap");
  for (const x of [lost,load,low,large,small]) {expect(x.verdict).toBe("short");expect(read(roundTrip(x))).toBe(true);}
});
test("empty, partial and exact boundary do not overclaim",()=>{
  const empty=run({...f,maxDepth:0}), grazing=run({...f,rollerRadiusMm:12});
  expect(partial.verifiedRange).toEqual([-400,-353.75]);
  expect(empty.verifiedRange).toBeNull();
  expect(grazing.guide.status).toBe("not proven");
  for(const x of [empty,partial,grazing]){expect(x.verdict).toBe("not proven");expect(read(roundTrip(x))).toBe(true);}
});
test.each([.2938954398395,.29389543983953104,.2938954398396])("a marginal hinge bound %p must survive independent wire replay",minHingeCos=>{
  const input={...f,minHingeCos};
  const result=roundTrip(run(input));
  expect(result.verdict).toBe("met");
  expect(result.verifiedRange).toEqual(input.rangeMm);
  expect(read(result,input)).toBe(true);
});
test("a leaf too tight for the reader splits or stops instead of publishing an unreadable pass",()=>{
  const input={...f,rangeMm:[0,.1] as const,maxResidualN:200,minHingeCos:.6110178423877};
  for (const maxDepth of [0,1]) {
    const job={...input,maxDepth}, result=roundTrip(run(job));
    expect(result.verdict).toBe(maxDepth ? "met" : "not proven");
    expect(result.verifiedRange).toEqual(maxDepth ? input.rangeMm : null);
    expect(result.stop).toBe(maxDepth ? null : "subdivision budget");
    expect(read(result,job)).toBe(true);
  }
});
test("unsupported input or missing sections do not become valid answers",()=>{
  expect(()=>run({...f,rangeMm:[-410,340]})).toThrow();
  expect(()=>run({...f,stiffnessNmPerRad:[.64,-.1]})).toThrow();
  for(const x of [null,{},123,{...met,drum:null},{...met,guide:null}])expect(read(x)).toBe(false);
});
const bad: [string,Proof,(r:Proof)=>void][]=[
  ["wider hinge requirement",met,r=>{r.input.minHingeCos=.95;}],
  ["excess stiffness",met,r=>{r.input.stiffnessNmPerRad=[.73,.74];}],
  ["extra panel weight",met,r=>{r.input.panelWeightN=[128,130];}],
  ["less residual effort",met,r=>{r.input.maxResidualN=1;}],
  ["mismatched rail",met,r=>{r.guide=run({...f,rollerRadiusMm:11}).guide;}],
  ["missing front pin",met,r=>{r.cells[0]!.left=[[0,0],[200,200]];}],
  ["wrong chord root",met,r=>{r.cells[12]!.right=r.cells[4]!.right;}],
  ["truncated sweep",met,r=>{r.cells.pop();}],
  ["gap at seam",met,r=>{r.cells.splice(7,1);}],
  ["overlap",met,r=>{r.cells.unshift(r.cells[0]!);}],
  ["invalid geometry",met,r=>{r.input.rollerRadiusMm=13;}],
  ["replacement graph",met,r=>{r.drum=run({...f,torqueAtStartNm:[10,10.1]}).drum;}],
  ["missing drum",met,r=>{r.drum=null;}],
  ["fabricated witness pose",short,r=>{r.failure!.q=-400;}],
  ["wrong failed row",short,r=>{r.failure!.row="opening assist";}],
  ["false failure size",short,r=>{r.failure!.margin=[-1,-.9];}],
  ["false complete prefix",partial,r=>{r.verifiedRange=f.rangeMm;}],
  ["false full verdict",partial,r=>{r.verdict="met";}],
  ["budget switched",partial,r=>{r.input.maxDepth=8;}],
  ["unresolved cell erased",partial,r=>{r.unresolved=null;}],
];
test.each(bad)("reject resealed %s",(_label,real,change)=>{
  const copy=roundTrip(real);change(copy);expect(read(seal(copy))).toBe(false);
});

test("question pinning distinguishes two otherwise valid receipts",()=>{
  expect(read(met,f)).toBe(true);
  expect(read(short,f)).toBe(false);
  expect(read(met,{...f,maxResidualN:41})).toBe(false);
});
test("741 independent arc-length poses: chord, hinge and quasi-static effort audit",()=>{
  // Diagnostics only. Native trig and numerical virtual displacements are
  // confined to this independent oracle, not the continuous certificates.
  function xy(s:number) {
    if (s<0) return {x:0,y:s};
    if (s>100*Math.PI) return {x:200+s-100*Math.PI,y:200};
    return {x:200*(1-Math.cos(s/200)),y:200*Math.sin(s/200)};
  }
  function next(s:number) {
    let lo=s,hi=s+320;
    const p=xy(s);
    for(let i=0;i<45;i++){
      const m=(lo+hi)/2,b=xy(m);
      if (Math.hypot(p.x-b.x,p.y-b.y)<200) lo=m;else hi=m;
    }
    return (lo+hi)/2;
  }
  function assemble(s:number) {
    const t=next(s),a=xy(s),b=xy(t),c=xy(next(t));
    return {a,b,c,height:(a.y+2*b.y+c.y)/2};
  }
  let peak=0,minimum=1;
  for(let s=-400;s<=340;s++){
    const {a,b,c}=assemble(s);
    const cosine=((b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y))/40000;
    minimum=Math.min(minimum,cosine);
    const rate=(assemble(s+.001).height-assemble(s-.001).height)/.002;
    for(const weight of f.panelWeightN)for(const torque of f.torqueAtStartNm)for(const k of f.stiffnessNmPerRad){
      const force=20*(torque-k*(s+400)/50);
      peak=Math.max(peak,Math.abs(weight*rate-force));
    }
  }
  expect(minimum).toBeGreaterThan(.3);
  expect(minimum).toBeLessThan(.6);
  expect(peak).toBeLessThan(40);
  expect(peak).toBeGreaterThan(10);
});
