/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { canonicalJson } from "@permitzip/bim-kernel";
import { checkSpatialLoop, spatialLoopFixture, type SpatialLoopMove, type SpatialLoopWitness } from "../src/geometry/spatial-loop";
import { checkSpatialLoopWitness, sealSpatialLoop } from "../src/geometry/spatial-loop-witness";

type Kind = SpatialLoopMove["model"]["kind"];
type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const fixture = spatialLoopFixture;
const copy = (w: SpatialLoopWitness): Mutable<SpatialLoopWitness> => JSON.parse(JSON.stringify(w));
const solve = (k: Kind, override: Partial<SpatialLoopMove> = {}) => checkSpatialLoop({ ...fixture(k), ...override });
function accepted(k: Kind, override: Partial<SpatialLoopMove> = {}) {
  const r = solve(k, override);
  expect(checkSpatialLoopWitness(copy(r.witness))).toMatchObject({
    ok: true, verdict: r.verdict, status: r.row.status, verified: r.verified, cells: r.witness.travel.cells.length,
  });
  return r;
}
function holds(v: readonly [number, number], x: number) {
  expect(v[0]).toBeLessThanOrEqual(x);
  expect(v[1]).toBeGreaterThanOrEqual(x);
}

describe("loop closure over the full driver box", () => {
  const models: Kind[] = ["sarrus", "origami", "rzeppa", "delta", "stewart"];
  it.each(models)("%s meets the default limits, with a separate witnessed violation", (k) => {
    const good = accepted(k), bad = accepted(k, { limits: [2, 3] });
    expect(good.verified).toEqual(fixture(k).drivers);
    expect(good.row.status).toBe("met");
    expect(good.verdict).toBe("clear");
    expect(bad).toMatchObject({ stop: "limit-violated", verdict: "blocked", row: { status: "short", at: fixture(k).drivers } });
    expect(bad.witness.travelDigest).toBe(good.witness.travelDigest);
    expect(bad.witness.obstacleDigest).not.toBe(good.witness.obstacleDigest);
  });

  it("M333 — the Sarrus straight-line mechanism, H=2a sin θ, reach a cos θ", () => {
    // https://en.wikipedia.org/wiki/Sarrus_linkage, orthogonal equal-arm case.
    const p = accepted("sarrus", { drivers: [[30, 30]] }).witness.travel.cells[0]!.pose;
    holds(p[0]!, Math.sqrt(3) / 4);
    holds(p[1]!, 0.5);
    expect(p[1]![1] - p[1]![0]).toBeLessThan(1e-9);
  });
  it("M184 — Miura metric under a 30° fold", () => {
    // Schenk & Guest, Geometry of Miura-folded metamaterials, PNAS (2013), doi:10.1073/pnas.1217998110.
    const p = accepted("origami", { drivers: [[30, 30]] }).witness.travel.cells[0]!.pose;
    // sector = 60°, L/a = sqrt(1 - 3/16)
    const l = Math.sqrt(13) / 4;
    [0.8 * 0.75 / l, 0.4 / l, 0.6 * l, 0.6 * Math.sqrt(3) / 4].forEach((x, i) => holds(p[i]!, x));
  });
  it("M347 — six bisector-plane centres with equal drive phases at 45°", () => {
    // Rzeppa construction, https://en.wikipedia.org/wiki/Constant-velocity_joint#Rzeppa_joint.
    // Project the centre into each shaft's perpendicular frame. Both atan2 values must equal φ.
    const p = accepted("rzeppa", { drivers: [[45, 45]] }).witness.travel.cells[0]!.pose;
    const h = Math.PI / 9;
    for (let i = 0; i < 6; i++) {
      const phi = Math.PI * (45 + i * 60) / 180;
      const azimuth = Math.atan2(Math.cos(h) * Math.sin(phi), Math.cos(phi));
      const x = 0.05 * Math.cos(azimuth), y = 0.05 * Math.sin(azimuth);
      holds(p[3 * i]!, x);
      holds(p[3 * i + 1]!, y);
      holds(p[3 * i + 2]!, Math.sin(h) * x);
      expect(Math.cos(Math.atan2(y, x * Math.cos(h)) - phi)).toBeCloseTo(1, 12);
    }
    const turn = accepted("rzeppa", { drivers: [[-360, 0]], limits: [-0.016, 0.016] });
    expect(turn.row.status).toBe("short");
    expect(turn.row.at).not.toBeNull();
  });
  it("M249 — symmetric Delta benchmark and independent crank intervals", () => {
    // Clavel, Device for the movement and positioning of an element in space (US4976582).
    // At equal zero angles the three forearm spheres are centred on a circle of radius 0.75.
    const r = accepted("delta");
    const [x, y, z] = r.witness.travel.cells[0]!.pose;
    holds(x!, 0); holds(y!, 0); holds(z!, -Math.sqrt(1.25 ** 2 - 0.75 ** 2));
    expect(z![1] - z![0]).toBeLessThan(0.04);
    const mixed = accepted("delta", { drivers: [[-1, -0.5], [0, 0.25], [0.5, 1]] });
    expect(mixed.verdict).toBe("clear");
    // The other assembly is a separate question. The same drivers do not dictate the branch.
    const m = fixture("delta").model;
    if (m.kind !== "delta") throw Error("wrong fixture");
    const upper = accepted("delta", { model: { ...m, assembly: [[-0.04, 0.04], [-0.04, 0.04], [0.96, 1.04]] }, limits: [0.98, 1.02] });
    holds(upper.witness.travel.cells[0]!.pose[2]!, 1);
    expect(upper.witness.travelDigest).not.toBe(r.witness.travelDigest);
  });
  it("M250 — inverse strut formula at a translated, yawed pose in a six-dimensional box", () => {
    // D. Stewart, A platform with six degrees of freedom, Proc. IMechE 180 (1965).
    // Generate actuator lengths from a known nonzero pose, independent of the direct solver.
    const m = fixture("stewart").model;
    if (m.kind !== "stewart") throw Error("wrong fixture");
    const yaw = 0.00003, t = [0.00002, -0.00001, 1.00001] as const;
    const target = [...t, 0, 0, Math.tan(yaw / 2)];
    const drivers = m.base.map(([bx, by, bz], i): [number, number] => {
      const [x, y, z] = m.top[i]!;
      const d = Math.hypot(t[0] + x * Math.cos(yaw) - y * Math.sin(yaw) - bx, t[1] + x * Math.sin(yaw) + y * Math.cos(yaw) - by, t[2] + z - bz);
      return [d - 1e-6, d + 1e-6];
    });
    const r = accepted("stewart", { drivers });
    expect(r.row.status).toBe("met");
    const p = r.witness.travel.cells[0]!.pose;
    for (const [i, v] of target.entries()) {
      holds(p[i]!, v);
      expect(p[i]![1] - p[i]![0]).toBeLessThan(0.006);
    }
  });
});

describe("safe stops, coverage and digest boundaries", () => {
  it("both Sarrus toggles and the flat Miura branch verify the empty set", () => {
    for (const r of [accepted("sarrus", { drivers: [[0, 50]] }), accepted("sarrus", { drivers: [[45, 90]] }), accepted("origami", { drivers: [[0, 70]] })]) {
      expect(r).toMatchObject({ verdict: "not_proven", verified: null, stop: "singular-branch", row: { status: "not_proven", at: null } });
      expect(r.witness.travel.cells).toEqual([]);
    }
  });
  it("a cone outside the declared bend domain refuses, with no invented ball coordinates", () => {
    const r = accepted("rzeppa", { model: { kind: "rzeppa", radius: 0.05, bend: 180 } });
    expect(r).toMatchObject({ verdict: "not_proven", stop: "outside-domain", verified: null });
  });
  it("unreachable or singular assemblies are never promoted from local samples", () => {
    const m = fixture("stewart").model;
    if (m.kind !== "stewart") throw Error("wrong fixture");
    const rankLoss = accepted("stewart", { model: { ...m, base: m.top } });
    const unreachable = accepted("delta", { drivers: [[80, 90], [80, 90], [80, 90]] });
    for (const r of [rankLoss, unreachable]) expect(r).toMatchObject({ verdict: "not_proven", stop: "assembly-not-certified", verified: null });
  });
  it("an interval straddling the limit is unresolved until a whole offending cell is found", () => {
    const unresolved = accepted("sarrus", { limits: [0.4, 0.7], depth: 0 });
    expect(unresolved).toMatchObject({ stop: "limit-unresolved", verified: [[30, 60]], row: { status: "not_proven", at: null } });
    const resolved = accepted("sarrus", { limits: [0.4, 0.7] });
    expect(resolved.row.status).toBe("short");
    const failing = resolved.witness.travel.cells.find(({ box }) => box === resolved.row.at);
    expect(failing!.pose[1]![0]).toBeGreaterThan(0.7);
  });
  it("subdivides three independent Delta cranks, retaining a common pose branch", () => {
    // Every closed octant contains (0,0,0), where z is exactly the limit.
    const r = accepted("delta", { depth: 3, limits: [-1.5, -1] });
    expect(r.stop).toBe("limit-unresolved");
    const { cells } = r.witness.travel;
    expect(cells).toHaveLength(8);
    expect(new Set(cells.map(({ box }) => JSON.stringify(box))).size).toBe(8);
    for (const { box, pose } of cells) {
      expect(box.every(([a, b]) => b - a === 1)).toBe(true);
      holds(pose[2]!, -1);
    }
  });
  it("all four seals match external SHA-256 over the correct canonical views", () => {
    const w = solve("stewart").witness;
    const { digest, storedDigest, ...body } = w;
    const { obstacles, travel, ...head } = body;
    const { cells: _cells, Y: _y, ...inputs } = travel;
    const { at: _at, ...row } = obstacles.row;
    const sha = (v: unknown) => "sha256:" + createHash("sha256").update(canonicalJson(v)).digest("hex");
    expect([w.travelDigest, w.obstacleDigest, digest, storedDigest]).toEqual([sha(inputs), sha({ ...obstacles, row }), sha(head), sha(body)]);
    const changed = copy(w);
    changed.travel.cells[0]!.pose[0]![1] += 1e-6;
    const fresh = sealSpatialLoop(changed);
    expect(checkSpatialLoopWitness(fresh).ok).toBe(true);
    expect(fresh.digest).toBe(w.digest);
    expect(fresh.storedDigest).not.toBe(w.storedDigest);
  });
  it("malformed declarations and nonfinite JSON values cannot yield a proof", () => {
    expect(() => solve("stewart", { drivers: [[0, 1]] })).toThrow();
    expect(() => solve("sarrus", { limits: [1, 0] })).toThrow();
    expect(() => solve("delta", { depth: 99 })).toThrow();
    expect(checkSpatialLoopWitness(null).ok).toBe(false);
    const w = copy(solve("sarrus").witness);
    w.travel.cells[0]!.pose[0]![0] = NaN;
    expect(checkSpatialLoopWitness(w).ok).toBe(false);
  });
});

describe("re-sealed tampering, each rejected by the independent reader", () => {
  type Edit = (w: Mutable<SpatialLoopWitness>) => void;
  const clear = solve("sarrus").witness, fail = solve("sarrus", { limits: [0.4, 0.7] }).witness;
  const stopped = solve("origami", { drivers: [[0, 30]] }).witness;
  const platform = solve("stewart").witness, delta = solve("delta").witness;
  const edits: [string, SpatialLoopWitness, Edit][] = [
    ["assumption omitted", clear, (w) => { w.assumes.pop(); }],
    ["false verdict", clear, (w) => { w.obstacles.verdict = "blocked"; }],
    ["wrong reading", clear, (w) => { w.obstacles.row.quantity = "fold-depth"; }],
    ["narrowed height", clear, (w) => { w.travel.cells[0]!.pose[1] = [0.55, 0.65]; }],
    ["wrong arm geometry", clear, (w) => { w.travel.model = { kind: "sarrus", arm: 0.8 }; }],
    ["false assembly range", clear, (w) => { w.travel.verified = [[32, 60]]; }],
    ["different limits", clear, (w) => { w.obstacles.row.limits = [0, 0.1]; }],
    ["phantom contact", clear, (w) => { w.obstacles.row.at = [[30, 60]]; }],
    ["forged short as met", fail, (w) => { w.obstacles.row.status = "met"; w.obstacles.verdict = "clear"; w.obstacles.row.at = null; w.obstacles.stop = null; }],
    ["wrong failure location", fail, (w) => { w.obstacles.row.at = [[30, 30]]; }],
    ["gap in coverage", fail, (w) => { w.travel.cells.splice(1, 1); }],
    ["overlap", fail, (w) => { w.travel.cells[0]!.box[0]![1] += 1; }],
    ["duplicated leaf", fail, (w) => { w.travel.cells.push(w.travel.cells[0]!); }],
    ["illegal depth", fail, (w) => { w.travel.depth = 0; }],
    ["forged stop reason", fail, (w) => { w.obstacles.stop = "singular-branch"; }],
    ["forged travel after failed closure", stopped, (w) => { w.travel.verified = w.travel.drivers; }],
    ["invented measurements", stopped, (w) => { w.travel.cells.push({ box: w.travel.drivers, pose: [[0, 1]] }); }],
    ["forged assembly matrix", platform, (w) => { w.travel.Y![0]!.fill(0); }],
    ["angular coordinate omitted", platform, (w) => { w.travel.cells[0]!.pose.pop(); }],
    ["substituted strut", platform, (w) => { w.travel.drivers[3] = w.travel.verified![3] = w.travel.cells[0]!.box[3] = [4, 5]; }],
    ["collapsed Delta box", delta, (w) => { if (w.travel.model.kind === "delta") w.travel.model.assembly[1] = [0, 0]; }],
    ["altered forearm", delta, (w) => { if (w.travel.model.kind === "delta") w.travel.model.rod = 3; }],
    ["invented upper branch", delta, (w) => { w.travel.cells[0]!.pose[2] = [0.9, 1.1]; }],
    ["sixth ball deleted", solve("rzeppa").witness, (w) => { w.travel.cells[0]!.pose.splice(15); }],
    ["Miura crease flattened", solve("origami").witness, (w) => { w.travel.cells[0]!.pose[3] = [0, 0]; }],
  ];
  it.each(edits)("%s", (_, original, edit) => {
    const forged = copy(original);
    edit(forged);
    const check = checkSpatialLoopWitness(sealSpatialLoop(forged));
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.fault).not.toBe("digests");
  });
  it.each(["travelDigest", "obstacleDigest", "storedDigest", "digest"] as const)("unsealed edit of %s", (field) => {
    expect(checkSpatialLoopWitness({ ...clear, [field]: "sha256:" + "0".repeat(64) })).toEqual({ ok: false, fault: "digests" });
  });
});
