// SPDX-License-Identifier: Apache-2.0
import { traceShowerPaths, type ShowerPathInput, type ShowerPathReceipt, type ShowerPathBlocker, type ShowerPathSource, type ShowerVector3 as V } from "../src/shower-path-evidence";

const X: V = [1, 0, 0], Y: V = [0, 1, 0], Z: V = [0, 0, 1];
const binding = { modelId: "demo", revisionId: "rev-1", configurationId: "cfg-1" };
const box = (id: string, centerMm: V, halfSizeMm: V): ShowerPathBlocker => ({ id, centerMm, halfSizeMm, axes: [X, Y, Z] });
const emitter = (id: string, x: number): ShowerPathSource => ({
  id, originsMm: [[x, -500, 2000], [x + 10, -500, 2000], [x - 10, -500, 2000], [x, -490, 2000], [x, -510, 2000]],
  forward: [0, 0.6, -0.8], across: X, up: [0, 0.8, 0.6], coneDeg: 25,
});
function fixture(open = false): ShowerPathInput {
  const blockers = [box("floor", [0, 0, -10], [3000, 3000, 10]), box("curb", [0, 0, 50], [1000, 40, 50]),
    open ? box("door", [-1000, 500, 1000], [6, 500, 1000]) : box("door", [0, 0, 1000], [1000, 6, 1000])];
  const revisionId = open ? "rev-2" : binding.revisionId;
  const b = { ...binding, revisionId };
  return { ...b, requestedModeId: "combined", mode: { id: "combined", outletIds: ["rain", "body-1", "body-2"] },
    sources: [emitter("rain", 0), emitter("body-1", 150), emitter("body-2", 300)], blockers,
    coverage: { binding: b, kind: "synthetic_fixture", sourceId: "synthetic-closed-open", outletIds: ["rain", "body-1", "body-2"], blockerIds: blockers.map((v) => v.id), unresolvedBlockerIds: [] },
    exteriorPlane: { pointMm: [0, 40, 0], outward: Y }, maxDistanceMm: 10000 };
}
function accepted(r: ShowerPathReceipt): Exclude<ShowerPathReceipt, { status: "refused" }> {
  if (r.status === "refused") throw new Error(r.reason);
  return r;
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const subtract = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
// An independent six-face intersection implementation, with world-space face points.
function faceOracle(o: V, d: V, b: ShowerPathBlocker, horizon: number): number | null {
  const inside = b.axes.every((axis, i) => Math.abs(dot(subtract(o, b.centerMm), axis)) <= b.halfSizeMm[i]!);
  if (inside) return 0;
  let best = Infinity;
  for (const i of [0, 1, 2] as const) for (const sign of [-1, 1]) {
    const axis = b.axes[i];
    const n = dot(d, axis);
    if (Math.abs(n) < 1e-14) continue;
    const p = (dot(subtract(b.centerMm, o), axis) + sign * b.halfSizeMm[i]!) / n;
    if (p < 0 || p > horizon) continue;
    const q: V = [o[0] + p * d[0], o[1] + p * d[1], o[2] + p * d[2]];
    if (b.axes.every((a, j) => j === i || Math.abs(dot(subtract(q, b.centerMm), a)) <= b.halfSizeMm[j]! + 1e-7)) best = Math.min(best, p);
  }
  return best === Infinity ? null : best;
}
function transform(input: ShowerPathInput, mirrored: boolean, angle: number): ShowerPathInput {
  const c = Math.cos(angle), s = Math.sin(angle), reflect = mirrored ? -1 : 1;
  const dir = ([x, y, z]: V): V => [reflect * x * c - y * s, reflect * x * s + y * c, z];
  const p = (v: V): V => { const [x, y, z] = dir(v); return [x + 12000, y - 9000, z + 100]; };
  return { ...input, sources: input.sources.map((v) => ({ ...v, originsMm: v.originsMm.map(p), forward: dir(v.forward), across: dir(v.across), up: dir(v.up) })),
    blockers: input.blockers.map((b) => ({ ...b, centerMm: p(b.centerMm), axes: [dir(b.axes[0]), dir(b.axes[1]), dir(b.axes[2])] })),
    exteriorPlane: { pointMm: p(input.exteriorPlane.pointMm), outward: dir(input.exteriorPlane.outward) } };
}
describe("illustrative shower first-hit evidence", () => {
  test("closed/open door changes sampled plane crossings; does not prove dry", () => {
    const closed = fixture(), open = fixture(true);
    const a = accepted(traceShowerPaths(closed, closed)), b = accepted(traceShowerPaths(open, open));
    expect(a.counts.samples).toBe(735);
    expect(a.counts.exteriorBeforeHit).toBe(0);
    expect(b.counts.exteriorBeforeHit).toBeGreaterThan(0);
    expect(b.physicalContainment).toBe("not_proven");
    expect(a.physicalContainment).toBe("not_proven");
    expect(traceShowerPaths(open, closed).status).toBe("refused");
    expect(a.paths.map((v) => v.sampleId)).toEqual(b.paths.map((v) => v.sampleId));
  });
  test("nearest hit parity and stable identities through rotation and mirroring", () => {
    for (const open of [false, true]) {
      const f = fixture(open);
      const baseline = accepted(traceShowerPaths(f, f));
      for (const mirror of [false, true]) for (const angle of [0, 0.37, 1.2, Math.PI]) {
        const g = transform(f, mirror, angle), result = accepted(traceShowerPaths(g, g));
        expect(result.counts).toEqual(baseline.counts);
        for (let i = 0; i < result.paths.length; i++) {
          const path = result.paths[i]!, ref = baseline.paths[i]!;
          const hits = g.blockers.map((b) => faceOracle(path.originMm, path.direction, b, g.maxDistanceMm)).filter((n): n is number => n !== null);
          const nearest = hits.length ? Math.min(...hits) : null;
          expect(path.sampleId).toEqual(ref.sampleId);
          expect(path.hit?.blockerIds).toEqual(ref.hit?.blockerIds);
          if (nearest === null) expect(path.hit).toBeNull();
          else {
            expect(path.hit?.distanceMm).toBeCloseTo(nearest, 6);
            expect(path.hit?.distanceMm).toBeCloseTo(ref.hit!.distanceMm, 6);
          }
        }
      }
    }
  });
  test("mode metadata bound to explicit effective IDs, any stale or duplicate ID refuses", () => {
    const f = fixture();
    for (const [mode, outletIds, count] of [["rain-only", ["rain"], 245], ["paired", ["body-1", "body-2"], 490], ["combined", ["rain", "body-1", "body-2"], 735]] as const) {
      const next = { ...f, requestedModeId: mode, mode: { id: mode, outletIds } };
      const r = accepted(traceShowerPaths(next, next));
      expect(r.mode).toEqual({ id: mode, outletIds: [...outletIds].sort() });
      expect(r.counts.samples).toBe(count);
    }
    for (const invalid of [
      { ...f, mode: { id: "rain-only", outletIds: ["rain"] } },
      { ...f, mode: { id: "combined", outletIds: ["rain", "removed"] } },
      { ...f, mode: { id: "combined", outletIds: ["rain"] } },
      { ...f, mode: { id: "combined", outletIds: ["rain", "rain"] } },
      { ...f, sources: f.sources.filter((s) => s.id !== "body-1") },
      { ...f, coverage: { ...f.coverage, binding: { ...f, configurationId: "stale" } } },
      { ...f, coverage: { ...f.coverage, blockerIds: [] } },
      { ...f, blockers: f.blockers.slice(1) },
      { ...f, blockers: f.blockers.slice(1), coverage: { ...f.coverage, unresolvedBlockerIds: [f.blockers[1]!.id] } },
    ]) expect(traceShowerPaths(invalid, f).status).toBe("refused");
  });
  test("missing blocker or unverified read cannot claim complete, or label unverified crossing", () => {
    const f = fixture(true);
    const r = accepted(traceShowerPaths({ ...f, blockers: f.blockers.filter((b) => b.id !== "door"), coverage: { ...f.coverage, unresolvedBlockerIds: ["door"] } }, f));
    expect(r.status).toBe("incomplete");
    expect(r.counts.exteriorUnresolved).toBe(735);
    expect(r.physicalContainment).toBe("not_proven");
    const native = accepted(traceShowerPaths({ ...f, coverage: { ...f.coverage, kind: "unverified_native_read" } }, f));
    expect(native.status).toBe("incomplete");
    expect(native.counts.exteriorBeforeHit).toBe(0);
    const noHit = accepted(traceShowerPaths({ ...f, maxDistanceMm: 5 }, f));
    expect(noHit.status).toBe("incomplete");
    expect(noHit.counts.noHit).toBe(735);
  });
  test("invalid axes, NaN, oversized geometry, zero half sizes and malformed sparse arrays refuse", () => {
    const f = fixture();
    for (const invalid of [
      { ...f, maxDistanceMm: NaN },
      { ...f, maxDistanceMm: 100001 },
      { ...f, sources: [{ ...f.sources[0], forward: [0, 0, 0] as V }, ...f.sources.slice(1)] },
      { ...f, sources: [{ ...f.sources[0], coneDeg: Infinity }, ...f.sources.slice(1)] },
      { ...f, blockers: [{ ...f.blockers[0]!, axes: [X, X, Z] as const }, ...f.blockers.slice(1)] },
      { ...f, blockers: [{ ...f.blockers[0]!, halfSizeMm: [1, 0, 1] as V }, ...f.blockers.slice(1)] },
      { ...f, sources: Array(3) },
      { ...f, blockers: Array(3) },
    ]) expect(traceShowerPaths(invalid, f).status).toBe("refused");
  });
  test("coincident nearest boxes retain all tied IDs independent of input order", () => {
    const f = fixture(), extra = { ...f.blockers[0]!, id: "a-floor" };
    const a = { ...f, blockers: [...f.blockers, extra], coverage: { ...f.coverage, blockerIds: [...f.coverage.blockerIds, extra.id] } };
    const b = { ...a, blockers: [...a.blockers].reverse(), sources: [...a.sources].reverse(), mode: { ...a.mode, outletIds: [...a.mode.outletIds].reverse() } };
    const result = accepted(traceShowerPaths(a, a));
    expect(result.paths.some((p) => p.hit?.blockerIds.join("/") === "a-floor/floor")).toBe(true);
    expect(traceShowerPaths(b, b)).toEqual(result);
  });
});
