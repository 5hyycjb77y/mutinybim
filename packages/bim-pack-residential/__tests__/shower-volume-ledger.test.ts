// SPDX-License-Identifier: Apache-2.0
import { studyShowerVolumes, type ShowerVolumeSpec, type ShowerVolumeEvent, type ShowerVolumeSource, type ShowerVolumeReceipt } from "../src/shower-volume-ledger";

const spec: ShowerVolumeSpec = { modelId: "fixture", revisionId: "r1", configurationId: "c1", mode: { id: "combined", outletIds: ["rain", "body"] },
  drainId: "drain", startMs: 0, initialStockUl: 1000, geometryBasis: "synthetic_declared", drainConnection: "connected", drainConnectionEvidenceId: "fixture-connection" };
function known(outletId: string, volumeUl: number, stockUl: number, exteriorUl = 0, unresolvedUl = 0, witnessed = false): ShowerVolumeSource {
  return { outletId, volumeUl, basis: witnessed ? "measured" : "assumed", evidenceId: "declared-fixture-volume",
    allocation: { stockUl, exteriorUl, unresolvedUl, basis: witnessed ? "witnessed_transfer" : "declared_distribution", evidenceId: "declared-fixture-allocation" } };
}
function event(eventId: string, step: number, sources: readonly ShowerVolumeSource[], drainUl: number | null): ShowerVolumeEvent {
  return { modelId: spec.modelId, revisionId: spec.revisionId, configurationId: spec.configurationId, eventId, modeId: spec.mode.id,
    startMs: step * 1000, endMs: (step + 1) * 1000, sources, drain: { id: spec.drainId, requestUl: drainUl, evidenceId: "fixture-request" } };
}
function accepted(r: ShowerVolumeReceipt): Exclude<ShowerVolumeReceipt, { status: "refused" }> {
  if (r.status === "refused") throw new Error(r.reason);
  return r;
}
const seed = event("e1", 0, [known("rain", 6000, 4500, 1000, 500), known("body", 4000, 3500, 500, 0, true)], 3000);
const shutoff = event("e2", 1, [known("rain", 0, 0), known("body", 0, 0)], 10000);
describe("declared shower water custody", () => {
  test("exact known volume conservation, declared and witnessed transfers distinguished, stock-capped drain", () => {
    const r = accepted(studyShowerVolumes(spec, [seed, shutoff], spec));
    expect(r.totals).toEqual({ knownIncomingUl: 10000, stockUl: 0, removedByDrainUl: 9000, declaredExteriorUl: 1000, witnessedExteriorUl: 500, unresolvedAllocationUl: 500, unknownSourceIntervals: 0 });
    expect(r.intervals[0]?.stockAfterUl).toBe(6000);
    expect(r.intervals[1]?.uncreditedDrainRequestUl).toBe(4000);
    expect(r.balanceResidualUl).toBe(0);
    expect(r.status).toBe("incomplete");
    expect(r.physicalContainment).toBe("not_proven");
  });
  test("fully declared positive balance is not a dry or measured result", () => {
    const e = event("positive", 0, [known("rain", 2000, 2000), known("body", 1000, 1000)], 500);
    const r = accepted(studyShowerVolumes(spec, [e], spec));
    expect(r.status).toBe("declared_balance");
    expect(r.totals.stockUl).toBe(3500);
    expect(r.balanceResidualUl).toBe(0);
    expect(r.physicalContainment).toBe("not_proven");
    expect(r.events[0]?.sources.every((source) => source.volumeUl !== null && source.basis === "assumed")).toBe(true);
  });
  test("identical retries in any later position are idempotent, changed event content refuses", () => {
    const r = accepted(studyShowerVolumes(spec, [seed, shutoff], spec));
    const retried = { ...seed, sources: [...seed.sources].reverse() };
    expect(studyShowerVolumes(spec, [seed, retried, shutoff, seed], spec)).toEqual(r);
    expect(studyShowerVolumes(spec, [seed, shutoff, { ...seed, drain: { ...seed.drain, requestUl: 3001 } }], spec).status).toBe("refused");
    expect(studyShowerVolumes(spec, [seed, { ...seed, eventId: "duplicate-volume" }], spec).status).toBe("refused");
  });
  test("restart derives byte-identical receipts from normalized events, never trusted totals", () => {
    const first = accepted(studyShowerVolumes(spec, [seed], spec));
    const reopened = JSON.parse(JSON.stringify(first));
    reopened.totals.stockUl = 1000000;
    const continued = studyShowerVolumes(reopened.spec, [...reopened.events, shutoff], spec);
    expect(JSON.stringify(continued)).toBe(JSON.stringify(studyShowerVolumes(spec, [seed, shutoff], spec)));
    expect(studyShowerVolumes(reopened.spec, reopened.events, { ...spec, revisionId: "r2" }).status).toBe("refused");
  });
  test("missing flow stays unknown, missing allocation goes entirely unresolved, absent outlet refuses", () => {
    const missing = event("unknown", 0, [
      { outletId: "rain", volumeUl: null, missingReason: "No product rate or measured volume" },
      { outletId: "body", volumeUl: 5000, basis: "assumed", evidenceId: "fixture", allocation: null },
    ], null);
    const r = accepted(studyShowerVolumes(spec, [missing], spec));
    expect(r.totals).toEqual({ knownIncomingUl: 5000, stockUl: 1000, removedByDrainUl: 0, declaredExteriorUl: 0, witnessedExteriorUl: 0, unresolvedAllocationUl: 5000, unknownSourceIntervals: 1 });
    expect(r.intervals[0]?.unknownOutletIds).toEqual(["rain"]);
    expect(r.status).toBe("incomplete");
    expect(studyShowerVolumes(spec, [{ ...missing, sources: missing.sources.slice(1) }], spec).status).toBe("refused");
    expect(studyShowerVolumes(spec, [{ ...missing, sources: missing.sources.slice(0, 1).concat(missing.sources.slice(0, 1)) }], spec).status).toBe("refused");
  });
  test("disconnected, unknown or changed drain cannot remove known stock", () => {
    for (const drainConnection of ["disconnected", "unknown"] as const) {
      const s = { ...spec, drainConnection };
      const r = accepted(studyShowerVolumes(s, [seed], s));
      expect(r.totals.removedByDrainUl).toBe(0);
      expect(r.totals.stockUl).toBe(9000);
      expect(r.status).toBe("incomplete");
    }
    expect(studyShowerVolumes(spec, [seed], { ...spec, drainId: "replacement" }).status).toBe("refused");
    const native = accepted(studyShowerVolumes({ ...spec, geometryBasis: "unverified_native_read" }, [seed], spec));
    expect(native.status).toBe("incomplete");
    expect(native.totals.removedByDrainUl).toBe(0);
    expect(native.totals.stockUl).toBe(9000);
    expect(native.physicalContainment).toBe("not_proven");
  });
  test("reject stale or mismatched mode, revision, time gap/overlap and invalid integer inputs", () => {
    for (const e of [
      { ...seed, revisionId: "r2" }, { ...seed, configurationId: "c2" }, { ...seed, modeId: "rain" },
      { ...seed, startMs: 1 }, { ...seed, endMs: 0 }, { ...seed, endMs: 0.5 },
      { ...seed, drain: { ...seed.drain, requestUl: NaN } }, { ...seed, drain: { ...seed.drain, requestUl: -1 } },
      { ...seed, sources: [known("rain", 2.5, 2.5), seed.sources[1]] },
      { ...seed, sources: [known("rain", Infinity, 1), seed.sources[1]] },
      { ...seed, sources: [known("rain", 10, 1, 1, 1), seed.sources[1]] },
      { ...seed, sources: [known("rain", -0, 0), seed.sources[1]] },
      { ...seed, sources: Array(2) },
      { ...seed, drain: { ...seed.drain, id: "old-drain" } },
      { ...seed, sources: [{ ...seed.sources[0], rayCount: 245 }, seed.sources[1]] },
      { ...seed, sources: [{ ...seed.sources[0], volumeUl: undefined }, seed.sources[1]] },
    ]) expect(studyShowerVolumes(spec, [e as ShowerVolumeEvent], spec).status).toBe("refused");
    expect(studyShowerVolumes(spec, [seed], { ...spec, mode: { id: spec.mode.id, outletIds: ["rain"] } }).status).toBe("refused");
    expect(studyShowerVolumes(spec, [seed, { ...shutoff, startMs: 999 }], spec).status).toBe("refused");
    expect(studyShowerVolumes({ ...spec, initialStockUl: Number.MAX_SAFE_INTEGER }, [seed], spec).status).toBe("refused");
  });
  test("seeded exact BigInt oracle across 128 independent 12-interval scenarios", () => {
    let rng = 1234567;
    const rand = (n: number) => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng % n; };
    for (let j = 0; j < 128; j++) {
      const s = { ...spec, initialStockUl: rand(10000) };
      let stock = BigInt(s.initialStockUl), incoming = 0n, drained = 0n, exterior = 0n;
      const es: ShowerVolumeEvent[] = [];
      for (let k = 0; k < 12; k++) {
        const a = rand(100000), b = rand(100000), ea = rand(a + 1), eb = rand(b + 1), request = rand(100000);
        es.push(event(`e-${j}-${k}`, k, [known("rain", a, a - ea, ea), known("body", b, b - eb, eb)], request));
        incoming += BigInt(a + b); exterior += BigInt(ea + eb); stock += BigInt(a - ea + b - eb);
        const remove = stock < BigInt(request) ? stock : BigInt(request);
        stock -= remove; drained += remove;
      }
      const r = accepted(studyShowerVolumes(s, es, s));
      expect(BigInt(r.totals.stockUl)).toBe(stock);
      expect(BigInt(r.totals.knownIncomingUl)).toBe(incoming);
      expect(BigInt(r.totals.declaredExteriorUl)).toBe(exterior);
      expect(BigInt(r.totals.removedByDrainUl)).toBe(drained);
      expect(BigInt(s.initialStockUl) + incoming).toBe(stock + drained + exterior);
    }
  });
});
