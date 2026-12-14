/** @jest-environment node */
import { flexsplineMaterialRows, leafStageMaterialRows } from "../src/geometry/elastic-wiring";
import { FLEXSPLINE_BASE, FLEXSPLINE_RUNS, PRESCRIBED_ONLY } from "../src/geometry/flexspline";
import { solveLeafStage, type LeafStageProblem } from "../src/geometry/leaf-stage";
import type { ElasticMaterial } from "../src/geometry/elastic-types";

// Round 18's merge wiring: stress histories from the flexspline and the leaf stage graded by elastic-rows.
const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);
const status = (rows: readonly { id: string; status: string }[], id: string) => rows.find((r) => r.id === id)!.status;

describe("the flexspline rim study's tooth root", () => {
  it("contact-holds is short at the base w0, so fatigue is not_proven however the prescribed shape would grade", () => {
    const rows = flexsplineMaterialRows(FLEXSPLINE_BASE, { ny: 1.5, nf: 1.5 }, { kind: "infinite" });
    expect(ids(rows)).toEqual(["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"]);
    expect(status(rows, "model-validity")).toBe("met");
    const fatigue = rows.find((r) => r.id === "fatigue")!;
    expect(fatigue.status).toBe("not_proven");
    expect(fatigue.why.startsWith(PRESCRIBED_ONLY)).toBe(true);
    expect(fatigue.why).toMatch(/would give (met|short|not_proven)/);
  });
  it("a Marin record would apply K_f a second time: refused", () => {
    const k = { band: [1, 1] as const, source: "t" };
    const marin = { ...FLEXSPLINE_BASE, material: { ...FLEXSPLINE_BASE.material, derating: { kind: "marin" as const, ka: k, kb: k, kc: k, kd: k, ke: k, Kf: k } } };
    expect(flexsplineMaterialRows(marin, { ny: 1.5, nf: 1.5 }, { kind: "infinite" }).every((r) => r.status === "not_proven")).toBe(true);
  });
  it("out of the model's range: no history, every row not_proven", () => {
    expect(flexsplineMaterialRows(FLEXSPLINE_RUNS["too-large"], { ny: 1.5, nf: 1.5 }, { kind: "infinite" }).every((r) => r.status === "not_proven")).toBe(true);
  });
  it("no declared safety factor: never defaulted", () => {
    const rows = flexsplineMaterialRows(FLEXSPLINE_BASE, undefined, { kind: "infinite" });
    expect(status(rows, "design-margin-yield")).toBe("not_proven");
  });
});

// The leaf stage of leaf-stage.test.ts (F only varies). Its leaves carry E only, so a material record is declared
// here: synthetic numbers for the wiring, not a material recommendation. Stainless has no endurance knee.
const pen = (F: number): LeafStageProblem => ({
  kind: "leaf-stage", leaf: { L: 50, t: [0.245, 0.255], b: [9.95, 10.05], E: [193000, 200000] }, separation: 30,
  loadAt: [-25, 0], pen: [5, 0], force: { F: [F, F], dir: [0, 1] }, ruler: [0, 1], stroke: 4.5, straightTol: 400, returnTol: 5,
  reversibleLimit: [1000, 1000],
});
const cite = (lo: number, hi: number) => ({ band: [lo, hi] as const, source: "synthetic, for the round-18 wiring test" });
const LEAF_STEEL: ElasticMaterial = {
  id: "leaf-synthetic", E: cite(193000, 200000), nu: cite(0.27, 0.3), Sy: cite(1100, 1200), Sut: cite(1300, 1400),
  density: cite(7.8e-6, 8.0e-6), endurance: { kind: "finite", Sf: cite(500, 550), cycles: 1e7 },
  derating: { kind: "component", source: "synthetic component-level value" }, reversibleLimit: cite(1000, 1000),
};

describe("the parallel-leaf stage's two leaf roots", () => {
  const met = solveLeafStage(pen(2.5));
  it("graded on its certified load cycle; a finite-life record refuses an infinite-life claim", () => {
    const finite = leafStageMaterialRows(met, LEAF_STEEL, { ny: 1.5, nf: 1.5 }, { kind: "units", units: 1e6 });
    expect(ids(finite)).toEqual(["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"]);
    expect(status(finite, "model-validity")).toBe("met");
    const infinite = leafStageMaterialRows(met, LEAF_STEEL, { ny: 1.5, nf: 1.5 }, { kind: "infinite" });
    expect(status(infinite, "fatigue")).not.toBe("met");
  });
  it("a factor regrades the same path and never changes it", () => {
    const a = leafStageMaterialRows(met, LEAF_STEEL, { ny: 1, nf: 1.5 }, { kind: "units", units: 1e6 });
    const b = leafStageMaterialRows(met, LEAF_STEEL, { ny: 8, nf: 1.5 }, { kind: "units", units: 1e6 });
    expect(a.find((r) => r.id === "model-validity")).toEqual(b.find((r) => r.id === "model-validity"));
    expect(status(b, "design-margin-yield")).toBe("short");
  });
  it("not the same specimen: an E band that does not hold the stage's is refused", () => {
    const other = { ...LEAF_STEEL, E: cite(205000, 210000) };
    expect(leafStageMaterialRows(met, other, { ny: 1.5, nf: 1.5 }, { kind: "units", units: 1e6 }).every((r) => r.status === "not_proven")).toBe(true);
  });
  it("a path that stopped early (12 N, past the reversible limit) is not graded on its proven part", () => {
    const stopped = solveLeafStage(pen(12));
    expect(stopped.stop).not.toBe("");
    expect(leafStageMaterialRows(stopped, LEAF_STEEL, { ny: 1.5, nf: 1.5 }, { kind: "units", units: 1e6 }).every((r) => r.status === "not_proven")).toBe(true);
  });
});
