// SPDX-License-Identifier: Apache-2.0
import { evaluateGraph, readGraph } from "../src/geometry/joint-graph-witness";
import { lockKit, lockCaseParts, solveLockCase, sealLockCase, readLockCase, type LockCaseReceipt } from "../src/geometry/r25-m029-case";
import { lockCaseProjection, readLockCaseBinding } from "../src/geometry/r25-m029-case-witness";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const full = lockKit({ insideCam: "switch" });
const clean = solveLockCase(full);
const foul = solveLockCase(lockKit({ fitOffsetMm: 2 }));
const edge = solveLockCase(lockKit({ fitOffsetMm: .75 }));
describe("Lock Bench carrier geometry G1/G2", () => {
  test("full Cartesian strokes, reconstructed over all bearing specimens", () => {
    expect(clean.verdict).toBe("met");
    expect(readLockCase(copy(clean),full)).toBe(true);
    const { request: {graph}, summary, proof } = clean.witness;
    expect(summary).toMatchObject({verdict:"clear",prefix:1,leaves:1,verified:graph.drivers.map(d => d.range)});
    expect(graph.drivers).toHaveLength(12);
    expect(graph.lash![0]).toEqual([0,4]); // indicator interval
    expect(graph.rows).toHaveLength(120);
    expect(lockCaseParts(full)).toHaveLength(16);
    expect(graph.pairs).toHaveLength(20*16+16*15/2+34+35+2);
    const leaf = proof[0]!;
    if (!("planes" in leaf)) throw Error("expected one box");
    expect(leaf.planes.every(Boolean)).toBe(true);
    const pairs = new Set(graph.pairs.map(([x,y]) => x+":"+y));
    for (let i = 20; i < 36; ++i)
      for (let j = 0; j < i; ++j) expect(pairs.has(j+":"+i)).toBe(true);
    // Pin-to-pin remains a required separation. Only a rigid parent disc
    // and the working yoke pad are exempt from each pin's G2 projection.
    for (const pin of [36,37]) {
      const id=graph.bodies[pin]!.id;
      for (let i=0;i<pin;i++) {
        const part=graph.bodies[i]!.id;
        expect(pairs.has(i+":"+pin)).toBe(part!=="yoke" && part+":pin"!==id);
      }
    }
    const { expr } = evaluateGraph(graph,graph.drivers.map(d=>d.range),[]);
    // Concentric journal in circular bore: e² < (R-r)². Worst opposite
    // corners give 0.16²-2*0.04² = 0.0224 mm². No single pose suffices.
    const seats = graph.rows.filter(r => r.id.endsWith(":journal-fit"));
    expect(seats).toHaveLength(5);
    for (const r of seats) {
      const [l,h] = expr(r.value).v;
      expect(l).toBeGreaterThan(0); expect(l).toBeCloseTo(.0224,10);
      expect(h).toBeCloseTo(.24**2,10);
    }
  });
  test("removing all optional cartridges does not silently remove the latch spring", () => {
    const bare = lockKit({guard:false,insideSpring:false,outsideSpring:false,dog:"none",stops:false,
      insideCam:"none",outsideCam:"none",thumbturn:"none",deadbolt:false,link:false,indicator:false});
    expect(lockCaseParts(bare).map(p=>p.id)).toEqual(["latch","yoke","insideHub","outsideHub","latchSpring"]);
    const answer = solveLockCase(bare);
    expect(answer.verdict).toBe("met");
    expect(readLockCase(copy(answer),bare)).toBe(true);
    expect(readLockCase(answer,full)).toBe(false);
  });
  test.each([-.76,-.75,-.74,.74,.75,.76])("slot fit at signed offset %s mm", fitOffsetMm => {
    const k = lockKit({fitOffsetMm,handing:"R",dog:"fixed"});
    const w = solveLockCase(k);
    const actual = 1-Math.abs(fitOffsetMm);
    expect(w.verdict).toBe(actual > .25 ? "met" : actual < .25 ? "short" : "not proven");
    expect(readLockCase(copy(w),k)).toBe(true);
    if (actual === .25) {
      expect(w.witness.summary).toMatchObject({prefix:0,verified:null,failure:null});
      expect(w.reason).toContain("unresolved: latch:slot-1");
    }
    if (actual < .25) expect(w.witness.summary.stop).toBe("limit");
  });
  test.each([-2,2])("the solid shank, not the reversible-bevel envelope, hits a rail at %s mm", fitOffsetMm => {
    const k=lockKit({fitOffsetMm}), w=solveLockCase(k);
    expect(readLockCase(copy(w),k)).toBe(true);
    expect(w.verdict).toBe("short");
    expect(w.reason).toBe((fitOffsetMm > 0 ? "aboveLatch" : "belowLatch")+" / latchHeel");
    const t=w.witness.proof[0]!;
    if (!("contact" in t) || !t.contact) throw Error("no contact");
    const [x,y,z]=t.contact.point.map(n=>n*1000);
    expect(x).toBeGreaterThan(10);expect(x).toBeLessThan(30);
    expect(Math.abs(y!-(48+fitOffsetMm))).toBeLessThan(5);
    expect(Math.abs(y!-(fitOffsetMm > 0 ? 56 : 40))).toBeLessThan(2);
    expect(Math.abs(z!)).toBeLessThan(4);
    expect(lockCaseProjection(k,"met")).toBe(false);
  });
  test("a swapped handed cartridge changes the request even when the hull is invariant", () => {
    const k=lockKit({handing:"R",insideCam:"switch"}), r=solveLockCase(k);
    expect(readLockCase(r,full)).toBe(false);
    expect(r.declaredDigest).not.toBe(clean.declaredDigest);
    expect(r.storedDigest).toBe(clean.storedDigest);
    k.fitOffsetMm=2;
    expect(readLockCase(r,k)).toBe(false);
    expect(r.kit.fitOffsetMm).toBe(0);
  });
  test("malformed kit stops before any positive result", () => {
    expect(() => solveLockCase(lockKit({fitOffsetMm:NaN}))).toThrow();
    expect(() => solveLockCase(lockKit({fitOffsetMm:-11}))).toThrow();
    expect(() => solveLockCase({...full,...{guard:"yes" as unknown as boolean}})).toThrow();
    expect(readLockCase(null,full)).toBe(false);
  });
});

type Change = (w: Record<string,any>) => void;
const cases: [string,LockCaseReceipt,Change][] = [
  ["latch slot shifted",clean,w=>{w.witness.request.graph.joints[0].at[1]=.05;}],
  ["smaller shank",clean,w=>{w.witness.request.graph.bodies.at(-1).shape.half[0]/=2;}],
  ["virtual collision exception",clean,w=>{w.witness.request.graph.excludeAdjacent=true;}],
  ["drop carrier pair and its separator",clean,w=>{w.witness.request.graph.pairs.splice(70,1);w.witness.proof[0].planes.splice(70,1);}],
  ["shorter independent stroke",clean,w=>{w.witness.request.graph.drivers[0].range[1]=5;}],
  ["frozen bearing specimen",clean,w=>{w.witness.request.graph.lash[1][0]=2.22;}],
  ["erase indicator travel",clean,w=>{w.witness.request.graph.lash[0][1]=0;}],
  ["shorter through-pin",clean,w=>{w.witness.request.graph.bodies[36].shape.height[0]=-.004;}],
  ["suppress pin-pin",clean,w=>{w.witness.request.graph.pairs.splice(-3,1);w.witness.proof[0].planes.splice(-3,1);}],
  ["change pin eccentricity",clean,w=>{w.witness.request.graph.bodies[37].shape.center[1]=-.014;}],
  ["hide a slot",clean,w=>{w.witness.request.graph.rows.pop();}],
  ["drop bore clearance",clean,w=>{w.witness.request.graph.rows.find((r:any)=>r.id.endsWith(":journal-fit")).limit=-1;}],
  ["inflate guide allowance",clean,w=>{w.witness.request.graph.rows[0].limit=0;}],
  ["zero the separator",clean,w=>{w.witness.proof[0].planes[0]=[0,0,0];}],
  ["skip unseparated body",clean,w=>{w.witness.proof[0].planes[0]=null;}],
  ["missing inclusion",clean,w=>{w.witness.proof[0].inclusion=null;}],
  ["missing cell",clean,w=>{w.witness.proof=[];}],
  ["truncate checked range",clean,w=>{w.witness.summary.verified[0][1]=0;}],
  ["remove fitted cam after checking",clean,w=>{w.kit.insideCam="none";}],
  ["false contact point",foul,w=>{w.witness.proof[0].contact.point=[0,0,0];}],
  ["substitute a different pair",foul,w=>{w.witness.proof[0].contact.pair=0;}],
  ["invent the failure reason",foul,w=>{w.reason="guard";}],
  ["pass a collision",foul,w=>{w.verdict="met";}],
  ["pass an empty prefix",edge,w=>{w.witness.summary.verdict="clear";w.witness.summary.prefix=1;w.verdict="met";}],
  ["make uncertainty into a hit",edge,w=>{w.verdict="short";}],
];
test.each(cases)("reject after resealing: %s", (_name, source, change) => {
  const w=copy(source);
  change(w);
  const forged=sealLockCase(w.kit,w.witness,{verdict:w.verdict,reason:w.reason});
  expect(readLockCase(forged,source.kit)).toBe(false);
  if (readGraph(w.witness).status==="ok" && w.verdict===source.verdict && w.reason===source.reason)
    expect(readLockCaseBinding(source.kit,w.kit,w.witness.request)).toBe(false);
});
