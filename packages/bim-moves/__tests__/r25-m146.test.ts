// SPDX-License-Identifier: Apache-2.0
import {
  boardingPreset as f, inspectBoarding, readBoarding, sealBoarding, solveBoarding,
  type BoardingInput, type BoardingReceipt,
} from "../src/geometry/r25-m146";
import { evaluateGraph, type Band, type GraphTree } from "../src/geometry/joint-graph-witness";
import { readRoutedTension } from "../src/geometry/routed-tension";
import { routeTensionQuestion } from "../src/geometry/routed-tension-witness";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const met = solveBoarding(f);
const short = solveBoarding({ ...f, seamLoadN: [10, 15] });
const unknown = solveBoarding({ ...f, soffitM: 1.9, maxDepth: 0 });
const partial = solveBoarding({ ...f, seamLoadN: [10, 265] });
const inside = (b: Band, v: number) => {
  expect(v).toBeGreaterThanOrEqual(b[0]);
  expect(v).toBeLessThanOrEqual(b[1]);
};

describe("M146 two header canopy", () => {
  test.each([met, short, unknown, partial])("serialized native replay %#", w => {
    expect(readBoarding(copy(w), w.input)).toMatchObject({ status: "ok", summary: w.native.witness.summary });
    expect(readRoutedTension(copy(w).native).status).toEqual("ok");
  });
  test("fixed terminal, finite opposing mounts, two axial seams, all drivers", () => {
    const view = inspectBoarding(met);
    expect(view.summary).toMatchObject({ verdict: "clear", leaves: 3, prefix: 3,
      verified: [[0,72],[-20,20],[-4,6],[1.25,2.75],[0,720]] });
    expect(view.rows.every(r => r.status === "met")).toBe(true);
    const g = met.native.witness.request.graph;
    expect(g.pairs).toHaveLength(9);
    expect(g.bodies.map(b => b.frame)).toEqual([-1,4,-1,4,-1,4]);
    expect(g.hooks!.inflate).toHaveLength(6);
    expect(g.guards).toHaveLength(8);
    for (const cell of view.bands!) {
      expect(cell.members).toHaveLength(2);
      for (const m of cell.members) {
        expect(m.tensionN[0]).toBeGreaterThanOrEqual(10);
        expect(m.tensionN[1]).toBeLessThanOrEqual(275);
        expect(m.slackM).toEqual([0,0]);
        expect(m.lengthM[0]).toBeGreaterThanOrEqual(0.8);
        expect(m.lengthM[1]).toBeLessThanOrEqual(3);
      }
    }
  });
  test("analytic level docking: wheel=72°, yaw=tilt=0, jack=720°; both seams L²=(2−.25+π/10)²+.02²", () => {
    const { graph } = met.native.witness.request;
    const pose = evaluateGraph(graph, [72,0,0,2,720].map((q): Band => [q,q]), []);
    const exact = Math.hypot(1.75 + Math.PI/10,0.02);
    for (const m of routeTensionQuestion(met.native.fixture).measurements) {
      const d = pose.expr(m.length).v, n = pose.expr(m.signedN).v;
      inside(d, exact);
      expect(d[1] - d[0]).toBeLessThan(1e-12);
      inside(n, (exact - 0.7)*100);
      inside(n, (exact - 0.65)*120);
    }
  });
  test("independent forward transform: corners and centre of each native cell", () => {
    const rad = Math.PI/180;
    let evaluations = 0;
    for (const cell of inspectBoarding(met).bands!) {
      for (let mask = 0; mask <= 32; mask++) {
        const v = cell.drivers.map(([a,b], i) => mask === 32 ? (a+b)/2 : (mask >> i) & 1 ? b : a);
        const x = v[0]!*rad/4, r = v[1]!*rad/2, t = v[2]!*rad;
        const a = v[3]! - 0.125, b = v[4]!/36000 + 0.125;
        const l = a*Math.cos(t) + b*Math.sin(t), z = -a*Math.sin(t) + b*Math.cos(t) - 0.125;
        cell.members.forEach((m,i) => {
          const side = i ? 0.3125 : -0.3125;
          const d = Math.hypot(x + l*Math.cos(r) - side*Math.sin(r) - 0.125,
            l*Math.sin(r) + side*Math.cos(r) - side, z);
          inside(m.lengthM,d);
          inside(m.tensionN,(d-0.7)*100);
          inside(m.tensionN,(d-0.65)*120);
          evaluations++;
        });
      }
    }
    expect(evaluations).toBe(198);
  });
  test("weak eye: entire cell exceeds rated cap, not a geometric collision", () => {
    const { summary, violation } = inspectBoarding(short);
    expect(summary).toMatchObject({ verdict:"blocked", stop:"limit", failure:"Port: tension cap N", prefix:0 });
    expect(violation!.measured[0]).toBeGreaterThan(15);
    expect(violation!.cell).toHaveLength(5);
  });
  test("geometry negative: overextended beyond physical stroke", () => {
    const view = inspectBoarding(solveBoarding({ ...f, axialStrokeM:[0.4,0.6] }));
    expect(view.summary).toMatchObject({ verdict:"blocked", stop:"limit", failure:"Port maximum span m" });
    expect(view.violation!.measured[0]).toBeGreaterThan(0.6);
  });
  test("soffit overlap cannot certify a material hit, or clear the canopy", () => {
    const view = inspectBoarding(unknown);
    expect(view.summary).toMatchObject({ verdict:"not_proven", verified:null, stop:"guard: Port cabin below soffit" });
    expect(view.rows.every(r => !r.achieved && r.status === "unknown")).toBe(true);
    expect(view.bands).toEqual([]);
    expect(view.violation).toBeNull();
  });
  test("partial box retains individual cells only; no extremum for remainder", () => {
    const view = inspectBoarding(partial);
    expect(view.summary.verdict).toBe("not_proven");
    expect(view.cells.length).toBeGreaterThan(0);
    expect(view.cells.length).toBeLessThan(view.summary.leaves);
    expect(view.rows.every(r => r.status === "unknown")).toBe(true);
  });
  test("missing law never defaults to an unloaded canopy", () => {
    const { stiffnessNPerM: omitted, ...rest } = f;
    expect(omitted.length).toBe(2);
    expect(() => solveBoarding(rest as BoardingInput)).toThrow(/material band/);
  });
  test("edited fixture cannot borrow a stale receipt", () => {
    const settings = copy(f), w = solveBoarding(settings);
    settings.maxTunnelM = 3;
    expect(readBoarding(w, settings).status).toBe("rejected");
    expect(readBoarding(w, f).status).toBe("ok");
  });
});

type Writable<T> = { -readonly [K in keyof T]: Writable<T[K]> };
function first(t: Writable<GraphTree>): Writable<Exclude<GraphTree, {split:number}>> {
  return "split" in t ? first(t.left) : t;
}
const attacks: [string, (w: Writable<BoardingReceipt>) => void][] = [
  ["anchor to travelling chassis", w => { w.native.fixture.graph.bodies[0]!.frame = 0; }],
  ["reduce to an origin band", w => {
    const r = w.native.fixture.members[0]!.route;
    if (r.kind === "eyes") r.anchors[0]!.point = [0,0,0];
  }],
  ["cross the seams", w => {
    const r = w.native.fixture.members[1]!.route;
    if (r.kind === "eyes") r.anchors[1]!.point[1] *= -1;
  }],
  ["remove second load path", w => { w.native.fixture.members.pop(); }],
  ["erase finite pin radius", w => {
    const pin = w.native.fixture.graph.bodies[2]!.shape;
    if (pin.kind === "capsule") pin.radius = 1e-5;
  }],
  ["remove mounting pair", w => { w.native.fixture.graph.pairs.pop(); }],
  ["disable keepout", w => { w.native.fixture.graph.hooks!.inflate.pop(); }],
  ["erase soffit guard", w => { w.native.fixture.graph.guards!.pop(); }],
  ["skip stroke", w => { w.native.fixture.graph.hooks!.require.splice(3,1); }],
  ["omit one stiffness band", w => { w.native.witness.request.graph.lash!.pop(); }],
  ["reverse jack", w => { w.native.witness.request.graph.joints[4]!.q[0] = -0.02; }],
  ["pin wheel", w => { w.native.witness.request.graph.drivers[0]!.range = [0,0]; }],
  ["erase plane", w => { first(w.native.witness.proof[0]!).planes.pop(); }],
  ["false separation", w => { first(w.native.witness.proof[0]!).planes[0] = [0,0,1]; }],
  ["skip leaf", w => { first(w.native.witness.proof[0]!).inclusion = null; }],
  ["forge prefix", w => { w.native.witness.summary.prefix = 0; }],
];
test.each(attacks)("re-sealed M146 tamper: %s", (_, edit) => {
  const w = copy(met) as Writable<BoardingReceipt>;
  edit(w);
  const r = readBoarding(sealBoarding(w));
  expect(r.status).toBe("rejected");
  if (r.status === "rejected") expect(r.reason).not.toMatch(/seal/);
});

// Even with the input AND matching compiled question both replaced, native
// replay must reject the former green proof for changed physical conditions.
test.each([
  ["force limit", short], ["roof and budget", unknown],
  ["stroke", solveBoarding({ ...f, axialStrokeM:[0.4,0.6] })],
  ["spring", solveBoarding({ ...f, stiffnessNPerM:[900,1000] })],
] as const)("re-sealed false clear: %s", (_, next) => {
  const w = copy(next);
  const forged = sealBoarding({ ...w, native:{ ...w.native, witness:{
    ...met.native.witness, request:w.native.witness.request,
  } } });
  expect(readBoarding(forged)).toMatchObject({ status:"rejected" });
  expect(readRoutedTension(forged.native).status).toBe("rejected");
});
