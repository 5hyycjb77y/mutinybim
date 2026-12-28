/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, ROUTING_PIPE_HEADINGS_FEATURE, readModelSnapshot, planCommit, validateModel, withUpgradePolicy, type Command, type ModelState, type RunSize } from "../src";

const NOW = () => "2026-12-28T12:00:00.000Z";
const RAD = Math.PI / 180;
const PIPE: RunSize = { shape: "pipe", nominalMm: 25.4, material: "copper" };
const SYSTEM = { id: "sys-cw", kind: "domestic_cold_water" as const, name: "Cold Water" };
let seq = 0;

function attempt(model: ModelState, command: Command, supportsHeadings = true) {
  seq += 1;
  return withUpgradePolicy((feature) => supportsHeadings || feature !== ROUTING_PIPE_HEADINGS_FEATURE, () => planCommit(model, [], { idempotencyKey: `ph-${seq}`, baseRevision: model.revision, actor: { id: "t", name: "T", kind: "human" }, command, clientSessionId: "t" }, NOW, []));
}
function commit(model: ModelState, command: Command): ModelState {
  const res = attempt(model, command);
  if (!res.ok) throw new Error(`${command.type} refused: ${res.error.message}`);
  return res.model;
}
const empty = (): ModelState => commit(
  { modelId: "ph", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS },
  { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
const spoke = (deg: number): Command => ({
  type: "route_run", idPrefix: `p${deg}`, domain: "pipe", system: SYSTEM, levelId: "L1", size: PIPE, elevationMm: 2500,
  points: [10000, 16000].map((r) => ({ x: r * Math.cos(deg * RAD), y: r * Math.sin(deg * RAD) })),
} as Command);
const angle = (angleDeg: number): Command => ({ type: "set_working_angle", angleDeg } as Command);

const FREE = { ...SYSTEM, planHeadings: "any" as const };
const run = (idPrefix: string, system: object, points: readonly (readonly [number, number])[], more: object = {}): Command =>
  ({ type: "route_run", idPrefix, domain: "pipe", system, levelId: "L1", size: PIPE, elevationMm: 2500, points: points.map(([x, y]) => ({ x, y })), ...more } as Command);
const at = (r: number, deg: number): [number, number] => [r * Math.cos(deg * RAD), r * Math.sin(deg * RAD)];
/** A spoke at `deg`, then a turn of `turn` degrees at its outer end. */
const bent = (deg: number, turn: number): [number, number][] => {
  const [x, y] = at(16000, deg);
  const [dx, dy] = at(3000, deg + turn);
  return [at(10000, deg), [x, y], [x + dx, y + dy]];
};

describe("straight pipe in a round building", () => {
  it("draws spokes 5 degrees apart in one system, and they stay valid when the working angle changes", () => {
    let m = empty();
    for (const deg of [10, 15, 21.3]) m = commit(m, run(`p${deg}`, FREE, [at(10000, deg), at(16000, deg)]));
    expect(validateModel(m)).toEqual([]);
    m = commit(m, angle(7));
    expect(validateModel(m)).toEqual([]);
    const reopened = readModelSnapshot(JSON.stringify(m), "pipe headings save/reopen");
    expect(reopened.elements[SYSTEM.id]).toEqual(m.elements[SYSTEM.id]);
    expect(validateModel(reopened)).toEqual([]);
  });

  it("still turns only at the angles its elbows make", () => {
    const m = empty();
    expect(validateModel(commit(m, run("ok", FREE, bent(10, 90))))).toEqual([]);
    expect(validateModel(commit(m, run("ok45", FREE, bent(10, 45))))).toEqual([]);
    const res = attempt(m, run("no", FREE, bent(10, 7)));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/The turn at point 2 is 7/);
  });

  it("takes a square branch off a spoke", () => {
    let m = commit(empty(), run("main", FREE, [at(10000, 10), at(16000, 10)]));
    const [x, y] = at(13000, 10);
    const [dx, dy] = at(2000, 100);
    m = commit(m, run("br", FREE, [[x, y], [x + dx, y + dy]], { from: { kind: "run_branch", segmentId: "main-s1" } }));
    expect(validateModel(m)).toEqual([]);
  });

  it("leaves every other system as it was", () => {
    const res = attempt(empty(), spoke(10));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/Leg 1 runs at 10/);
  });

  it("can be turned on for a system that already exists", () => {
    let m = commit(empty(), run("a", SYSTEM, [[0, 0], [3000, 0]]));
    m = commit(m, { type: "set_system_design", systemId: SYSTEM.id, design: { pipe: { planHeadings: "any" } } } as Command);
    m = commit(m, spoke(10));
    expect(validateModel(m)).toEqual([]);
  });

  it("offsets a riser square to a spoke", () => {
    const [x, y] = at(10000, 10);
    let m = commit(empty(), { ...run("r", FREE, []), points: [{ x, y }, { x, y, elevationMm: 8500 }] } as Command);
    const [dx, dy] = at(500, 10);
    m = commit(m, { type: "offset_run", idPrefix: "jog", segmentId: "r-s1", atMm: 2000, offset: { x: dx, y: dy, z: 0 }, style: "90" });
    expect(validateModel(m)).toEqual([]);
  });
});

describe("persisted system policy and old peers", () => {
  it("reset preserves geometry and unrelated design, then flags existing skewed legs", () => {
    let m = commit(empty(), run("spoke", FREE, [at(10000, 10), at(16000, 10)]));
    m = commit(m, { type: "set_system_design", systemId: SYSTEM.id, design: { pipe: { hazenC: 130 } } });
    const old = m.elements["spoke-s1"];
    m = commit(m, { type: "set_system_design", systemId: SYSTEM.id, design: { pipe: { planHeadings: null } } });
    expect(m.elements["spoke-s1"]).toEqual(old);
    expect(m.elements[SYSTEM.id]).toMatchObject({ design: { pipe: { planHeadings: null, hazenC: 130 } } });
    expect(validateModel(m)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "unsupported_geometry", elementIds: ["spoke-s1"] })]));
    expect(attempt(m, run("another", SYSTEM, [at(10000, 15), at(16000, 15)])).ok).toBe(false);
    const reopened = readModelSnapshot(JSON.stringify(m), "pipe headings reset save/reopen");
    expect(reopened.elements[SYSTEM.id]).toEqual(m.elements[SYSTEM.id]);
    expect(validateModel(reopened)).toEqual(validateModel(m));
  });
  it("old peers refuse explicit opt-in or clear, and ordinary pipes remain legal", () => {
    const m = empty();
    expect(attempt(m, run("skew", FREE, [at(10000, 10), at(16000, 10)]), false).ok).toBe(false);
    const normal = commit(m, run("square", SYSTEM, [[0, 0], [3000, 0]]));
    for (const planHeadings of ["any", null] as const) {
      expect(attempt(normal, { type: "set_system_design", systemId: SYSTEM.id, design: { pipe: { planHeadings } } }, false).ok).toBe(false);
    }
    expect(attempt(normal, run("next", SYSTEM, [[0, 2000], [3000, 2000]]), false).ok).toBe(true);
    const opted = commit(normal, { type: "set_system_design", systemId: SYSTEM.id, design: { pipe: { planHeadings: "any" } } });
    expect(attempt(opted, spoke(10), false).ok).toBe(false);
  });
  it("does not silently opt an existing ordinary system into free headings", () => {
    const m = commit(empty(), run("square", SYSTEM, [[0, 0], [3000, 0]]));
    const refused = attempt(m, run("skew", FREE, [at(10000, 10), at(16000, 10)]));
    expect(refused.ok).toBe(false);
    expect(m.elements[SYSTEM.id]).not.toMatchObject({ design: { pipe: { planHeadings: "any" } } });
  });
});

it("keeps new policy pipe-only and refuses an opted riser jog on an older peer", () => {
  const duct = { type: "route_run", idPrefix: "duct", domain: "duct", levelId: "L1",
    size: { shape: "round", diameter: 250 }, system: { id: "sa", kind: "supply_air", planHeadings: "any" },
    elevationMm: 2500, points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }] } as const;
  expect(attempt(empty(), duct as unknown as Command).ok).toBe(false);
  const [x, y] = at(10000, 10);
  const riser = commit(empty(), { ...run("r-old", FREE, []), points: [{ x, y }, { x, y, elevationMm: 8500 }] } as Command);
  const [dx, dy] = at(500, 10);
  const jog: Command = { type: "offset_run", idPrefix: "old-jog", segmentId: "r-old-s1", atMm: 2000, offset: { x: dx, y: dy, z: 0 }, style: "90" };
  expect(attempt(riser, jog, false).ok).toBe(false);
  expect(attempt(riser, jog, true).ok).toBe(true);
});
