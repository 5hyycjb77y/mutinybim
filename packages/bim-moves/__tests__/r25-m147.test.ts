// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "../src/geometry/joint-graph";
import { evaluateGraph, inspectGraph, readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { proveSkid, readSkid, skidFixture, type SkidReceipt } from "../src/geometry/r25-m147";
import { readSkidBinding, skidAnswer, skidQuestion, type SkidInput } from "../src/geometry/r25-m147-witness";

const run = (patch: Partial<SkidInput> = {}): SkidReceipt => {
  const f = { ...skidFixture(), ...patch };
  const w = JSON.parse(JSON.stringify(proveSkid(f)));
  expect(readSkid(w, f)).toBe(true);
  return w;
};
const levels = (topM: number): Partial<SkidInput> => ({ floor: { topM, halfM: [0.62, 0.50] } });
const reading = (w: SkidReceipt, index: number) => {
  const g = w.witness!.request.graph;
  return evaluateGraph(g, g.drivers.map(x => x.range), []).expr(g.hooks!.require[index]!.value).v;
};
describe("M147: four pressure skirts on the moving plate", () => {
  it("replays all coverage cells, including lift, edge support and ten body pairs", () => {
    const w = run(), g = w.witness!.request.graph;
    expect(w.answer).toEqual({ status: "met", reason: null, fullBox: true });
    const report = inspectGraph(w.witness!);
    expect(report.cells.length).toBeGreaterThan(1);
    expect(report.rows).toHaveLength(20);
    expect(g.pairs).toHaveLength(10);
    expect(g.hooks!.inflate).toHaveLength(4);
    expect(report.rows.every(r => r.status === "met")).toBe(true);
    expect(w.witness!.summary.verified).toEqual([[-0.1, 0.1], [-0.1, 0.1], [-12, 12]]);
    // Independent p = F/A, hence F = p A; gauge pressure × projected wetted
    // area (OpenStax University Physics I §14.1, Pressure on a surface).
    // 4 × (1/8 m)^2 = 1/16 m². 90,000/16 - 5000 = 625 N.
    for (const cell of report.cells) {
      const state = evaluateGraph(g, cell.drivers, []);
      [[625,1750], [0.0039,0.00439], [0.0039,0.00439], [25,65]].forEach(([a,b], i) => {
        const [l,h] = state.expr(g.hooks!.require[i]!.value).v;
        expect(l).toBeLessThanOrEqual(a!); expect(h).toBeGreaterThanOrEqual(b!);
        expect(l).toBeCloseTo(a!,9); expect(h).toBeCloseTo(b!,9);
      });
    }
  });
  it("can supply full lift but violate minimum film on the raised floor", () => {
    const w = run(levels(0.004));
    expect(reading(w, 0)[0]).toBeGreaterThan(624);
    expect(reading(w, 1)[1]).toBeLessThan(0.001);
    expect(w.answer).toEqual({ status: "short", reason: "skirt film m", fullBox: false });
    expect(w.witness!.summary.stop).toBe("limit"); // not a fictitious material contact
  });
  it("does not invent the floor, even with plentiful lift", () => {
    const w = run({ floor: null, supplyKPa: [130, 135] });
    expect(w.witness).toBeNull();
    expect(w.answer).toEqual({ status: "not proven", reason: "missing receiving floor", fullBox: false });
  });
  it("witnesses bearing reach failure above a sunken floor", () => {
    expect(run(levels(-0.004)).answer.reason).toBe("bearing reach m");
  });
  it("catches lift deficit even when both gap limits hold", () => {
    const w = run({ supplyKPa: [45,55] });
    expect(w.answer.reason).toBe("lift reserve N");
    expect(reading(w,1)[0]).toBeGreaterThan(0.001);
    expect(reading(w,1)[1]).toBeLessThan(0.006);
  });
  it("catches excess drag", () => {
    expect(run({ dragMu: [0.04, 0.05] }).answer.reason).toBe("pull reserve N");
  });
  it("refuses to float over an edge of a narrow receiving surface", () => {
    const w = run({ floor: { topM: 0, halfM: [0.1,0.5] } });
    expect(w.answer.status).toBe("short"); expect(w.answer.reason).toMatch(/edge/);
  });
  it("witnesses a rigid collision and rejects a point outside the post", () => {
    const w = run({ stopXY: [0.35,0.2] });
    expect(w.answer.reason).toBe("plate / stop");
    const leaf = w.witness!.proof[0]!;
    if (!("contact" in leaf) || !leaf.contact) throw Error("missing contact");
    leaf.contact.point = [0, 0, 0];
    expect(readSkid(w)).toBe(false);
  });
  it("straddling pressure and floor bands are unknown, never green", () => {
    for (const w of [run({ supplyKPa: [70,80] }), run(levels(0.003))]) {
      expect(w.answer.status).toBe("not proven");
      expect(w.answer.reason).toMatch(/unresolved/);
      expect(w.answer.fullBox).toBe(false);
    }
  });
  it("does not reuse a receipt after an edit, or alias the input", () => {
    const f = skidFixture(), w = proveSkid(f);
    f.floor!.topM = 0.004;
    expect(readSkid(w)).toBe(true); expect(readSkid(w,f)).toBe(false);
  });
  it("rejects malformed pressures and incomplete fixtures", () => {
    for (const supplyKPa of [[100,90], [NaN, 90], [100, Infinity], [-1,5], [12]] as const)
      expect(() => proveSkid({ ...skidFixture(), supplyKPa: supplyKPa as [number, number] })).toThrow();
    expect(readSkid({})).toBe(false);
  });
  it("rejects a forged physical result even before graph replay", () => {
    const w = run(levels(0.004));
    w.witness!.summary = run().witness!.summary;
    w.answer = skidAnswer(w.witness!.summary);
    expect(readSkidBinding(w)).toBe(false);
  });
  it("rejects missing separation evidence even with binding intact", () => {
    const w = run();
    let leaf = w.witness!.proof[0]!;
    while ("split" in leaf) leaf = leaf.left;
    leaf.planes = leaf.planes.slice(1);
    expect(readSkidBinding(w)).toBe(true);
    expect(readSkid(w)).toBe(false);
  });
});

// Re-solve a changed question completely. Each forged receipt passes G5 on its
// own merits; only the skid reader knows it is NOT a proof of this fixture.
type Edit<T> = { -readonly [K in keyof T]: Edit<T[K]> };
type Change = (g: Edit<GraphRequest["graph"]>) => void;
const changes: [string, Change][] = [
  ["omit horizontal compliance", g => { g.hooks!.inflate.pop(); }],
  ["halve pressure bulge", g => { g.lash![2] = [0.000015,0.000016]; }],
  ["erase pressure spread", g => { g.lash![0] = [100,100]; }],
  ["reduce payload", g => { g.lash![1] = [1000,2000]; }],
  ["turn drag off", g => { g.lash![3] = [0,0]; }],
  ["increase pull", g => { g.lash![4] = [200,300]; }],
  ["replace lift law", g => { g.hooks!.require[0]!.value = 1; }],
  ["allow film collapse", g => { g.hooks!.require[1]!.limit = -1; }],
  ["allow excessive bearing height", g => { g.hooks!.require[2]!.limit = 1; }],
  ["omit edge check", g => { g.hooks!.require.pop(); }],
  ["omit a stop pair", g => { g.pairs.pop(); }],
  ["omit a floor pair", g => { g.pairs.splice(2,1); }],
  ["shrink skirt", g => { const b = g.bodies[1]!.shape; if (b.kind === "box") b.half[0] = 0.015; }],
  ["shift one bag", g => { const b = g.bodies[2]!.shape; if (b.kind === "box") b.center[1] = 0; }],
  ["detach bag from yaw", g => { g.bodies[3]!.frame = 1; }],
  ["raise datum", g => { g.joints[0]!.at[2] = 0.036; }],
  ["move floor", g => { g.joints[3]!.at[2] = 0.001; }],
  ["remove yaw", g => { g.drivers[2]!.range = [0,0]; }],
  ["narrow translation", g => { g.drivers[0]!.range = [-0.01,0.01]; }],
  ["declare skirt solid", g => { g.bodies[1]!.envelopeOnly = false; }],
];
it.each(changes)("refuses a freshly re-solved substitute: %s", (_, edit) => {
  const fixture = skidFixture();
  const q: Edit<GraphRequest> = JSON.parse(JSON.stringify(skidQuestion(fixture)));
  edit(q.graph);
  const witness = solveGraph(q);
  expect(readGraph(witness).status).toBe("ok");
  expect(readSkid({ model: "r25-m147/v1", fixture, witness, answer: skidAnswer(witness.summary) })).toBe(false);
});
