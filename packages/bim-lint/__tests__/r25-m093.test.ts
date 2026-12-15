// SPDX-License-Identifier: Apache-2.0
import { evaluateGraph, readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { proveHoist, readHoist, hoistFixture, type HoistReceipt } from "../src/geometry/r25-m093";
import { hoistGraph, type HoistInput } from "../src/geometry/r25-m093-witness";
const wire = <T>(w: T): T => JSON.parse(JSON.stringify(w));
const run = (patch: Partial<HoistInput> = {}) => {
  const f = {...hoistFixture(), ...patch};
  const w = wire(proveHoist(f));
  expect(readHoist(w, f)).toBe(true);
  return w;
};
describe("M093 one-pitch lever hand-over", () => {
  it("integrates a 4 × 8 face, uses full tension in each seat and never adds capacities", () => {
    const w = run();
    expect(w.answer.status).toBe("met");
    expect(w.contact.seats.map(s => s.tooth)).toEqual([0,11]);
    expect(w.contact).toMatchObject({angularGapDeg:14, areaMm2:32, returnGapMm:4});
    expect(w.loads.padMm).toEqual([46,50]);
    expect(w.loads.torqueNmm).toEqual([2280,2400]);
    expect(w.loads.jawN).toEqual([128,170]);
    expect(w.loads.wedgeN).toEqual([156,156]);
    expect(w.cells.map(c => c.supportN[0])).toEqual([128,156,156,156,128]);
    expect(w.witness.summary.verified).toEqual([[0,10]]);
  });
  it("reaches 24π/6 mm and resets the lever without unwinding", () => {
    const g = run().witness.request.graph;
    for (const t of [0,1,2,4,5,6,7,8,9,10]) {
      const state = evaluateGraph(g, [[t,t]], []);
      const point = (i:number) => state.expr(g.joints[i]!.q[0]!).v;
      const h = (t === 0 ? 0 : t === 1 ? 2 : 4) * Math.PI / 1000;
      expect(point(3)[0]).toBeLessThanOrEqual(h);
      expect(point(3)[1]).toBeGreaterThanOrEqual(h);
      if (t >= 5 && t <= 7) expect(point(2)[0]).toBeGreaterThan(.008);
      if (t >= 7) expect(Math.abs(point(1)[1])).toBeLessThan(1e-10);
    }
  });
  it("late brake witnesses a drop even with both strengths individually sufficient", () => {
    const w = run({brakeOn:[5,5]});
    expect(w.answer).toMatchObject({status:"short", reason:"open handoff gap", failureTicks:[4,5]});
    expect(w.cells.find(c => c.status === "short")!.possible).toEqual([]);
  });
  it("a zero-duration overlap fails without inventing a drop", () => {
    const w = run({brakeOn:[4,4]});
    expect(w.answer.reason).toBe("no positive overlap");
    expect(w.cells.every(c => c.status === "met")).toBe(true);
  });
  it("mixed overlap timing stays unknown", () => expect(run({brakeOn:[3,5]}).answer.status).toBe("not proven"));
  it("undersized withdrawal fails the strict clearance", () => expect(run({withdrawMm:8}).answer.reason).toBe("reset clearance"));
  it("the 5:12 static limit discriminates adjacent inputs", () => {
    expect(run({muMilli:[416,416]}).answer.failureTicks).toEqual([4,8]);
    expect(run({muMilli:[417,417]}).answer.status).toBe("met");
    expect(run({muMilli:[416,417]}).answer.status).toBe("not proven");
  });
  it("the brake overloads despite sufficient lever and friction", () => {
    const w = run({tensionN:[170,175], halfPadMm:4, handN:[30,35]});
    expect(w.answer.failureTicks).toEqual([4,8]);
    expect(w.witness.summary.failure).toMatch(/compression/);
  });
  it("short arm alone is insufficient", () => expect(run({leverSteps24mm:6, handN:[12,14]}).answer.failureTicks).toEqual([0,3]));
  it("a narrower face alone is insufficient", () => expect(run({halfPadMm:1,bearingMPa:[2,2]}).answer.failureTicks).toEqual([0,3]));
  it("invalid and out-of-model bands cannot pass", () => {
    expect(() => run({brakeOn:[1,2]})).toThrow();
    expect(() => run({muMilli:[NaN,500]})).toThrow();
    expect(() => run({halfPadMm:5})).toThrow();
    expect(readHoist(null)).toBe(false);
    expect(readHoist(run(), {...hoistFixture(), tensionN:[90,100]})).toBe(false);
  });
  it("isolates authored data from receipts", () => {
    const f = hoistFixture(), w = proveHoist(f);
    f.handN = [0,0]; expect(readHoist(w)).toBe(true);
  });
  // Native /3 has no checksum gate. Give every substitute a real valid proof.
  const edits: [string, (q:GraphRequest) => void][] = [
    ...Array.from({length:7}, (_, i): [string,(q:GraphRequest)=>void] => ["omit hook " + i, q => {
      q.graph.hooks!.require = q.graph.hooks!.require.filter((_,j)=>i!==j);
    }]),
    ...Array.from({length:5}, (_, i): [string,(q:GraphRequest)=>void] => ["omit reading " + i, q => {
      q.graph.rows = q.graph.rows.filter((_,j)=>i!==j);
    }]),
    ["detach chain", q=> { q.graph.joints[3]!.q = [0]; }],
    ["turn one tooth backwards", q=> { q.graph.joints[0]!.q = [-30]; }],
    ["leave lever engaged", q=> { q.graph.joints[1]!.q = [30]; }],
    ["keep dog seated", q=> { q.graph.joints[2]!.q = [0]; }],
    ["lighter load", q=> { q.graph.lash = [[1,2],...q.graph.lash!.slice(1)]; }],
    ["stronger hand", q=> { q.graph.lash = q.graph.lash!.map((s,i)=>i===1?[30,35]:s); }],
    ["stronger material", q=> { q.graph.lash = q.graph.lash!.map((s,i)=>i===2?[4,5]:s); }],
    ["higher friction", q=> { q.graph.lash = q.graph.lash!.map((s,i)=>i===3?[600,700]:s); }],
  ];
  const original = proveHoist(hoistFixture());
  it.each(edits)("rejects re-solved question: %s", (_, edit) => {
    const q:GraphRequest = wire(hoistGraph(hoistFixture()));
    edit(q);
    const witness = solveGraph(q);
    expect(readGraph(witness).status).toBe("ok");
    expect(readHoist({...original,witness})).toBe(false);
  });
  const forgeries: [string, (w:HoistReceipt)=>void][] = [
    ["advance two teeth", w=>{w.contact.seats[1]!.tooth=10;}],
    ["pad past rim", w=>{w.contact.rimMm=[45,48];}],
    ["angular overlap", w=>{w.contact.toothDeg=[0,25];}],
    ["claim partial seating", w=>{w.contact.seats[0]!.ticks=[0,5];}],
    ["invent area", w=>{w.contact.areaMm2=48;}],
    ["invent withdrawal", w=>{w.contact.returnGapMm=15;}],
    ["invent clearance", w=>{w.answer.whole=false;}],
    ["alter pad", w=>{w.loads.padMm=[45,51];}],
    ["sum overlap forces", w=>{w.cells[1]!.supportN=[284,326];}],
    ["omit brake-only", w=>{w.cells.splice(2,1);}],
    ["replace seat", w=>{w.cells[2]!.possible=["drive"];}],
    ["alter normal", w=>{w.loads.normalScaled=[0,0];}],
    ["erase friction demand", w=>{w.loads.downhillScaled=[0,0];}],
    ["alter μ reserve", w=>{w.loads.frictionReserveScaled=[1,1];}],
    ["invent native prefix", w=>{w.witness.summary.prefix=0;}],
    ["erase native proof", w=>{w.witness.proof=[];}],
  ];
  it.each(forgeries)("rejects bad evidence: %s", (_,edit) => {
    const w = wire(original); edit(w); expect(readHoist(w)).toBe(false);
  });
});
