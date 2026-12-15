// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "../src/geometry/joint-graph";
import { readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { proveRing } from "../src/geometry/r25-m356";
import type { RingData } from "../src/geometry/r25-m356-witness";
import { proveWave, readWave, waveFixture, type WaveReceipt } from "../src/geometry/r26-m356";

const copy = <T>(a: T): T => JSON.parse(JSON.stringify(a));
const fixture = waveFixture();
const run = (p: Partial<RingData> = {}) => proveWave({ ...fixture, ...p });
const met = run(), small = run({ waveMm: .16 }), large = run({ waveMm: .42 });
const high = run({ torqueNmm: [63.95,64.05] }), unknown = run({ limitN: .540 });

// Independent diagnostic only. Compute all 64 × 66 in the covering chart,
// with no use of the certificate's IDs, apex subdivision or wave correction
// routines. Math.cos below is never used for a proof.
function inspect(w: WaveReceipt, j: number, s: number) {
  const c = w.answer.cells[j]!, l = w.ring.answer.load!;
  const mean = (v: readonly number[]) => (v[0]!+v[1]!)/2;
  const a = mean(l.meanMm), b = mean(l.ovalMm), P = 32*Math.PI/66;
  const Q = c.q[0]*(1-s) + c.q[1]*s, T = j+s;
  const contacts: number[][] = [];
  let error = 0;
  for (let i=0; i<64; i++) {
    const turns = (i/64+Q/2112-T/66);
    const d = (turns - Math.round(2*turns)/2)*64;
    const r = Math.abs(d);
    const warp = Math.sign(d)*Math.min(r,(16-r)/7);
    const center = P*(66*i/64 + (Q-warp)/32);
    const heel = a+b*Math.cos(Math.PI*d/16);
    const top = .25+b/4*(1-Math.min(2,r));
    if (!(heel < .2 && heel-.45 < top)) throw Error("invalid heel or root");
    for (let k=0; k<66; k++) {
      const v = center-P*k;
      const dx = v-66*P*Math.round(v/(66*P));
      if (top > .25+1e-12 && dx > 1e-12 && dx < .32-1e-12) throw Error("interference");
      if (top > .25+1e-12 && Math.abs(dx) <= 1e-12) {
        contacts.push([i,k]);
        const slot = c.pairs.findIndex(([f,h]) => i===f && k===h);
        const [p,q] = c.weights[slot]!;
        error = Math.max(error,Math.abs((top-.25)*4/b - ((1-s)*p+s*q)));
      }
    }
  }
  return { contacts, error };
}

describe("M356 · finite strain-wave handovers", () => {
  test("all 66 input intervals solve without a reference gear; closure benchmark from the two-tooth winding", () => {
    expect(readWave(copy(met),fixture)).toBe(true);
    for (const w of met.ring.trials) {
      expect(w.request.graph.constraints.map(c => c.kind)).toEqual(["zero","zero","zero","zero"]);
      expect(w.request.graph.seed).toHaveLength(4);
    }
    // Fixed annulus epicyclic relation: F(θf−θin) = C(0−θin).
    expect(met.answer.outputDeg).toBe((64-66)*360/64);
    expect(met.answer.ratio).toBe(-32);
    expect(met.answer.verifiedDeg).toBe(360);
    expect(met.answer.status).toBe("met");
    expect(met.lands!.summary.verdict).toBe("clear");
    expect(met.answer.heelGapMm![0]).toBeGreaterThan(.016);
    expect(met.answer.cells).toHaveLength(66);
  });
  test("closed pitch seam advances two flex identities, including opposing apex, without a gap", () => {
    const first = inspect(met,0,0).contacts;
    const end = inspect(met,65,1).contacts;
    expect(first).toEqual([[0,0],[32,33]]);
    expect(end).toEqual(first.map(([i,k])=>[i!+2,k]));
    for (let j=0; j<65; j++)
      expect(inspect(met,j,1).contacts).toEqual(inspect(met,j+1,0).contacts);
  });
  test("independent angular sweep: both flanks bear all the way across every crossfade", () => {
    for (let j=0; j<66; j++) for (const s of [.001,.125,.5,.9375,.999]) {
      const {contacts,error} = inspect(met,j,s);
      expect(contacts).toHaveLength(4);
      expect(error).toBeLessThan(1e-12);
    }
  });
  test("the same solved energy as R25, two apices plus the parallel shaft spring", () => {
    const prior = proveRing(fixture).answer.load!;
    expect(prior.normalEachN[0]).toBeLessThanOrEqual(met.answer.peakN![1]);
    expect(prior.normalEachN[1]).toBeGreaterThanOrEqual(met.answer.peakN![0]);
    expect(met.answer.peakN![1]).toBeLessThan(.544);
    const f = met.answer.toothTorqueEachApexNmm!, z = met.answer.shaftTorqueNmm!;
    expect(2*f[0]+z[0]).toBeLessThan(15.95);
    expect(2*f[1]+z[1]).toBeGreaterThan(16.05);
    expect(met.answer.crestOverlapMm![0]).toBeGreaterThan(.044);
  });
  test("undersize: no mesh, no rotation assigned; z=T/(16 ks)", () => {
    expect(readWave(small,small.fixture)).toBe(true);
    expect(small.answer.failure).toEqual({atDeg:0,pair:[0,0],kind:"unloaded"});
    expect(small.answer.faceAdvanceMm![1]).toBeLessThan(0);
    expect(small.answer.outputDeg).toBeNull();
    const z = small.ring.answer.load!.shaftMm;
    expect(z[0]).toBeLessThan(.05);
    expect(z[1]).toBeGreaterThan(.05);
  });
  test("oversize: strict native G2 point inside the actual matching heels, two pitches outside crest", () => {
    expect(readWave(large,large.fixture)).toBe(true);
    expect(large.answer.failure).toEqual({atDeg:0,pair:[2,2],kind:"heel"});
    expect(large.answer.heel2GapMm![1]).toBeLessThan(-.029);
    const leaf = large.lands!.proof[0]!;
    if (!("contact" in leaf)) throw Error("missing G2 point");
    const [v,y,z] = leaf.contact!.point.map(p=>1000*p);
    const l = large.ring.answer.load!;
    expect(Math.abs(v!)).toBeLessThan(.16);
    expect(y).toBeGreaterThan(.2);
    expect(y).toBeLessThan(l.meanMm[0]+l.ovalMm[0]*Math.cos(Math.PI/8));
    expect(z).toBeGreaterThan(-.9);
    expect(z).toBeLessThan(-.1);
    expect(large.answer.verifiedDeg).toBe(0);
  });
  test("one tooth exceeds cap at registration, not by averaging all the engaged teeth", () => {
    expect(readWave(high,high.fixture)).toBe(true);
    expect(high.answer.failure).toEqual({atDeg:0,pair:[0,0],kind:"cap"});
    expect(high.answer.peakN![0]).toBeGreaterThan(high.fixture.limitN);
    expect(high.answer.peakN![1]/2).toBeLessThan(high.fixture.limitN);
    expect(high.answer.verifiedDeg).toBe(360);
  });
  test("cannot certify a cap crossing or a grazing heel, even with a well behaved angle", () => {
    for (const w of [unknown,run({waveMm:.346})]) {
      expect(readWave(w,w.fixture)).toBe(true);
      expect(w.answer.status).toBe("not proven");
      expect(w.answer.verifiedDeg).toBe(0);
      expect(w.answer.cells).toEqual([]);
      expect(w.answer.peakN).toBeNull();
      expect(w.answer.ratio).toBeNull();
    }
  });
  test("stale fixture and invalid bands are refused", () => {
    const input = waveFixture(), w = proveWave(input);
    input.waveMm = .3;
    expect(readWave(w,input)).toBe(false);
    expect(readWave(w,fixture)).toBe(true);
    expect(()=>run({torqueNmm:[17,14]})).toThrow();
  });
});

// No answer hash is read. Editing the entire wire and reserializing is
// sufficient; the last cases include genuine native re-solves.
const attacks: [string, WaveReceipt, (w:WaveReceipt)=>void][] = [
  ["omit cell",met,w=>w.answer.cells.splice(32,1)],
  ["repeat interval",met,w=>{w.answer.cells[22]=copy(w.answer.cells[21]!);}],
  ["rename tooth",met,w=>{w.answer.cells[0]!.pairs[0]=[1,0];}],
  ["swap matching slot",met,w=>{w.answer.cells[17]!.pairs[1]=[18,19];}],
  ["drop second apex",met,w=>w.answer.cells[4]!.pairs.splice(2)],
  ["erase zero kiss",met,w=>w.answer.cells[8]!.tips.pop()],
  ["stationary seam",met,w=>{w.answer.cells[65]!.pairs[1]=[0,0];}],
  ["wrong terminal phase",met,w=>{w.answer.cells[65]!.q[1]=-65;}],
  ["reverse slope but same total",met,w=>{w.answer.cells[25]!.q[1]=-24;w.answer.cells[26]!.q[0]=-24;}],
  ["forge winding and ratio together",met,w=>{
    for (const c of w.answer.cells) c.q=[-2*c.j,-2*c.j-2];
    w.answer.ratio=-16;w.answer.outputDeg=-22.5;
  }],
  ["reversed ratio",met,w=>{w.answer.ratio=32;}],
  ["load on withdrawn strip",met,w=>{w.answer.cells[51]!.weights[0]=[1,1];}],
  ["split shift preserving sum",met,w=>{w.answer.cells[61]!.weights.splice(0,2,[.5,.5],[.5,.5]);}],
  ["alter cap witness",high,w=>{w.answer.peakN=[1,1.1];}],
  ["uncertain accepted",unknown,w=>{w.answer=copy(met.answer);}],
  ["fake index on lost mesh",small,w=>{w.answer.outputDeg=-11.25;}],
  ["wrong heel index",large,w=>{w.answer.failure!.pair=[0,0];}],
  ["false margin",met,w=>{w.answer.heelGapMm=[.2,.2];}],
  ["torque without shaft",met,w=>{w.answer.shaftTorqueNmm=[0,0];}],
  ["move G2 point",large,w=>{Object.assign(w.lands!.proof[0]!,{contact:{pair:0,point:[0,0,0]}});}],
  ["substitute valid graph from different load",met,w=>{w.ring=copy(high.ring);w.answer=copy(high.answer);w.lands=copy(high.lands);}],
  ["recompute without G2 pair",met,w=>{
    const g = w.lands!.request.graph;
    w.lands = solveGraph({...w.lands!.request,graph:{...g,pairs:g.pairs.slice(1)}});
    expect(readGraph(w.lands).status).toBe("ok");
  }],
  ["recompute moved land",met,w=>{
    const q:GraphRequest = w.lands!.request, g = q.graph;
    const bodies = g.bodies.map((b,i)=>i!==4 ? b : {...b,shape:{kind:"box" as const,
      center:[0,.5,0] as const,half:[.001,.001,.001] as const}});
    w.lands = solveGraph({...q,graph:{...g,bodies}});
    expect(readGraph(w.lands).status).toBe("ok");
  }],
  ["hide all collisions by dropping G2",large,w=>{w.lands=null;}],
  ["replace branch equation",met,w=>{w.ring.trials[0]=copy(proveRing(fixture).trials[0]!);}],
  ["edit equilibrium band",met,w=>{w.ring.answer.load!.normalEachN=[.3,.4];}],
];
test.each(attacks)("reader rejects: %s",(_name,source,mutate)=>{
  const w=copy(source);
  mutate(w);
  expect(readWave(copy(w),source.fixture)).toBe(false);
});
