// SPDX-License-Identifier: Apache-2.0
import { evaluateLoadedHandoverCell, LOADED_HANDOVER_PRESETS, proveLoadedHandover, sealLoadedHandover, type LoadHandoverInput } from "../src/geometry/loaded-handover";
import { checkLoadedHandoverWitness } from "../src/geometry/loaded-handover-witness";
import { proveIdealHoist, readIdealHoist } from "../src/geometry/loaded-handover-hoist";

const { met, short, unknown } = LOADED_HANDOVER_PRESETS;
const read = checkLoadedHandoverWitness;
test.each([[met, "met", [0, 10]], [short, "short", null], [unknown, "not_proven", [0, 4]]] as const)(
  "closed support with separate overlapping holder evidence %#", (q, verdict, verified) => {
    const result = proveLoadedHandover(q);
    expect(result.result).toMatchObject({ verdict, verified });
    expect(read(result).accepted).toBe(true);
  });

test("independent redundant holders may not sum two inadequate capacities into one adequate load path", () => {
  const q: LoadHandoverInput = { domain: [0, 2], loadN: [100, 100], holders: [
    { id: "one", engages: [0, 0], releases: [2, 2], capacityN: [55, 60] },
    { id: "two", engages: [0, 0], releases: [2, 2], capacityN: [55, 60] },
  ] };
  const x = proveLoadedHandover(q);
  expect(x.result).toMatchObject({ verdict: "short", failure: { kind: "drop", range: [0, 2] } });
  expect(x.result.cells[0]!.supportN).toEqual([55, 60]);
  expect(read(x).accepted).toBe(true);
});
test("point handover is not positive overlap, does not fabricate an open-interval drop", () => {
  const q: LoadHandoverInput = { ...met, holders: met.holders.map((h, i) => i === 1 ? { ...h, engages: [4, 4] } : h) };
  const x = proveLoadedHandover(q);
  expect(x.result.cells.every(c => c.status === "met")).toBe(true);
  expect(x.result).toMatchObject({ verdict: "short", failure: { kind: "no_overlap", from: "pawl", to: "brake-wedge" }, verified: null });
  expect(read(x).accepted).toBe(true);
});
test("uncertain timing cannot inherit a capacity or a successful handover", () => {
  const q: LoadHandoverInput = { ...met, holders: met.holders.map((h, i) => i === 1 ? { ...h, engages: [3, 5] } : h) };
  const x = proveLoadedHandover(q);
  expect(x.result).toMatchObject({ verdict: "not_proven", verified: null });
  expect(x.result.transfers[0]!.status).toBe("not_proven");
  expect(read(x).accepted).toBe(true);
  expect(evaluateLoadedHandoverCell(q, [-1, 1])).toBeNull();
});
test("two closed-form one-phase controls: exact capacity meets, 1 N deficit is short", () => {
  const q: LoadHandoverInput = { domain: [0, 1], loadN: [100, 100], holders: [
    { id: "only", engages: [-1, -1], releases: [2, 2], capacityN: [100, 100] },
  ] };
  const pass = proveLoadedHandover(q);
  const fail = proveLoadedHandover({ ...q, loadN: [101, 101] });
  expect(pass.result.verdict).toBe("met");
  expect(fail.result.verdict).toBe("short");
  expect(read(pass).accepted && read(fail).accepted).toBe(true);
});
test.each([[3, 110, "met", 9], [5, 110, "short", 7], [3, 80, "not_proven", 6]] as const)(
  "native G4/G5 ideal hoist replay %#", (angle, force, verdict, count) => {
    const answer = proveIdealHoist(angle, force);
    expect(answer.load.result.verdict).toBe(verdict);
    expect(answer.kinematics).toHaveLength(count);
    expect(readIdealHoist(answer)).toBe(true);
    expect(readIdealHoist({ ...answer, kinematics: answer.kinematics.slice(1) })).toBe(false);
    expect(readIdealHoist({ ...answer, authored: { ...answer.authored, brakeEngage: 1 } })).toBe(false);
  });

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
type Witness = ReturnType<typeof proveLoadedHandover>;
type Edit = [string, keyof typeof LOADED_HANDOVER_PRESETS, (q: Mutable<Witness["request"]>, r: Mutable<Witness["result"]>) => void];
const edits: Edit[] = [
  ["tiling lost", "met", (_q, r) => { r.cells.pop(); }],
  ["tiling duplicated", "met", (_q, r) => { r.cells.push(r.cells[0]!); }],
  ["tiling gap", "met", (_q, r) => { r.cells[0]!.range[1] -= .25; }],
  ["capacity exaggerated", "met", (_q, r) => { r.cells[0]!.supportN[0] += 1; }],
  ["guaranteed holder invented", "met", (_q, r) => { r.cells[0]!.guaranteed.push("brake-wedge"); }],
  ["possible holder suppressed", "met", (_q, r) => { r.cells[0]!.possible = []; }],
  ["coupling allowed fraudulently", "met", (_q, r) => { r.cells[1]!.supportN = [235, 255]; }],
  ["overlap fake bounds", "met", (_q, r) => { r.transfers[0]!.overlap = [2, 2]; }],
  ["overlap wrong id", "met", (_q, r) => { r.transfers[0]!.to = "loaded-lever"; }],
  ["overlap check deleted", "met", (_q, r) => { r.transfers.pop(); }],
  ["new load leaves old evidence", "met", (q) => { q.loadN = [130, 150]; }],
  ["new contact timing leaves old evidence", "met", (q) => { q.holders[1]!.engages = [5, 5]; }],
  ["new capacity leaves old evidence", "met", (q) => { q.holders[1]!.capacityN = [50, 60]; }],
  ["witness moved outside failing region", "short", (_q, r) => { r.failure = { kind: "drop", range: [0, 1] }; }],
  ["witness dropped", "short", (_q, r) => { r.failure = null; }],
  ["verified range fabricated", "short", (_q, r) => { r.verified = [0, 10]; }],
  ["early stop altered", "unknown", (_q, r) => { r.stop = null; }],
  ["unknown promoted to met", "unknown", (_q, r) => { r.verdict = "met"; r.verified = [0, 10]; }],
];
test.each(edits)("re-sealed tamper rejected: %s", (_name, key, edit) => {
  const w = proveLoadedHandover(LOADED_HANDOVER_PRESETS[key]);
  const q = JSON.parse(JSON.stringify(w.request));
  const r = JSON.parse(JSON.stringify(w.result));
  edit(q, r);
  const outcome = read(sealLoadedHandover(q, r));
  expect(outcome.accepted).toBe(false);
  expect(outcome.reason).not.toBe("digest");
});

// Same standalone graph reader; Round24 does not fork the roll equations.
import { IDEAL_BASCULE_PRESETS, proveIdealBascule, readIdealBascule } from "../src/geometry/loaded-handover-bascule";
import { inspectGraph } from "../src/geometry/joint-graph-witness";
test.each([["met", "clear"], ["short", "blocked"], ["unknown", "not_proven"]] as const)(
  "M174 native rolling and positive track normal: %s", (key, grade) => {
    const fixture = IDEAL_BASCULE_PRESETS[key];
    const w = proveIdealBascule(fixture);
    expect(w.summary.verdict).toBe(grade);
    expect(readIdealBascule(w, fixture).status).toBe("ok");
    expect(readIdealBascule(w, { ...fixture, rackM: .4 }).status).toBe("rejected");
    if (key === "short") expect(w.summary.failure).toBe("rack-engagement-end-m");
    if (key === "unknown") expect(w.summary).toMatchObject({ prefix: 0, verified: null });
  });
test("M174 independent no-slip arc-length check: 1.5 m × 35 degrees = 0.9162978573 m", () => {
  const fixture = IDEAL_BASCULE_PRESETS.met;
  const w = proveIdealBascule(fixture);
  const maxTravel = 1.5 * 35 / 180 * Math.PI;
  expect(maxTravel).toBeCloseTo(.9162978573, 9);
  expect(inspectGraph(w)).toBeDefined();
  expect(proveIdealBascule({ ...fixture, rackM: maxTravel + .00001 }).summary.verdict).toBe("clear");
  expect(proveIdealBascule({ ...fixture, rackM: maxTravel - .01 }).summary.verdict).toBe("blocked");
});
