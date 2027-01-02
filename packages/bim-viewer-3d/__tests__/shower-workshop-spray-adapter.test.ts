// SPDX-License-Identifier: Apache-2.0
import * as THREE from "three";
import { adaptShowerWorkshopVisual, NativeShowerWorkshopVisual } from "../src/shower-workshop-spray-adapter";

// Plain structural fixture mirroring PR2/3 native read outputs. Native host
// composition is independently verified in its own opt-in read fixture.
type V = [number, number, number];
function fixture(selected = ["rain"]) {
  const outletIds = [...selected].sort();
  const mode = { id: selected.length === 1 ? "rain-only" : "combined", outletIds };
  const binding = { modelId: "generic-shower", revisionId: "model-content-fingerprint", configurationId: "effective-configuration-fingerprint-" + mode.id };
  const preview = {
    ...binding, revision: 4, revisionBasis: "working_snapshot", savedRevisionEvidence: false, unsavedRecordIds: [],
    requestedModeId: mode.id, status: "ready", sourceCoverage: "complete", declaredSourceCoverage: "complete",
    effective: { mode, outlets: outletIds.map(id => ({ id, groupId: id, nativePartId: "native-" + id })) },
    issues: [], commands: [], externalSourcesVerified: false, engineeringApproval: false,
  };
  const blockerIds = ["floor", "threshold", "native-rain", "native-other"];
  const paths = outletIds.flatMap(outletId => {
    const originMm: V = [outletId === "rain" ? 750 : 1000, 400, 2100];
    const rows = [];
    for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) {
      const len = Math.hypot(x * .06, y * .06, 1);
      const direction: V = [x * .06 / len, y * .06 / len, -1 / len];
      const distanceMm = 2100 / -direction[2];
      const pointMm: V = [originMm[0] + distanceMm * direction[0], originMm[1] + distanceMm * direction[1], 0];
      rows.push({ outletId, sampleId: JSON.stringify([outletId, 0, x, y]), originMm, direction,
        hit: { blockerIds: ["floor"], distanceMm, pointMm } as { blockerIds: string[]; distanceMm: number; pointMm: V } | null,
        exteriorCrossing: { kind: "not_seen" } as { kind: string; pointMm?: V } });
    }
    return rows;
  });
  const trace = {
    status: "sampled_declared_geometry", binding, mode,
    coverage: { binding, kind: "verified_native_model_scope", sourceId: "threshold", outletIds: ["rain", "other"],
      blockerIds, unresolvedBlockerIds: [] as string[] },
    physicalContainment: "not_proven", paths,
    counts: { samples: paths.length, hits: paths.length, noHit: 0, exteriorBeforeHit: 0, exteriorUnresolved: 0 },
  };
  const native = {
    status: "sampled_declared_geometry", preview: JSON.parse(JSON.stringify(preview)) as typeof preview, geometryComplete: true,
    basis: "native_model_records_only", reason: null,
    nativeOutlets: [{ outletId: "rain", nativeId: "native-rain" }, { outletId: "other", nativeId: "native-other" }],
    nativeBlockers: blockerIds.map(nativeId => ({ nativeId, blockerIds: [nativeId] })),
    nativeBoundaryId: "threshold", trace, physicalContainment: "not_proven",
  };
  const current = { configuration: preview, boundaryPartId: "threshold" };
  return { current, native };
}

test("exact selected grid and independent boundary bind existing renderer, immutable inputs", () => {
  for (const selected of [["rain"], ["rain", "other"]]) {
    const { current, native } = fixture(selected);
    const before = JSON.stringify([current, native]);
    const adapted = adaptShowerWorkshopVisual(current, native);
    if (adapted.status !== "bound") throw Error(adapted.reason);
    expect(adapted.receipt.binding.outletIds).toEqual([...selected].sort());
    expect(adapted.receipt.paths).toHaveLength(selected.length * 49);
    expect(adapted.receipt.binding.geometryRevision).toBe(JSON.stringify([current.configuration.revisionId, current.boundaryPartId]));
    expect(adapted.receipt.paths[0]!.originMm).not.toBe(native.trace.paths[0]!.originMm);
    const root = new THREE.Scene(); const visual = new NativeShowerWorkshopVisual(root);
    expect(visual.start(current, native, 9)).toMatchObject({ status: "active", draws: selected.length, streaks: 98 * selected.length });
    expect(root.children).toHaveLength(selected.length);
    expect(visual.step(0.3, current).status).toBe("active");
    visual.stop(); expect(root.children).toHaveLength(0);
    expect(JSON.stringify([current, native])).toBe(before);
  }
});

test("all stale change dimensions refuse; step disposes exactly once, cannot revive", () => {
  const { current, native } = fixture();
  for (const change of [
    { ...current, boundaryPartId: "other-boundary" },
    { ...current, configuration: { ...current.configuration, revisionId: "different" } },
    { ...current, configuration: { ...current.configuration, modelId: "other-model" } },
    { ...current, configuration: { ...current.configuration, configurationId: "changed" } },
    fixture(["rain", "other"]).current,
    { ...current, configuration: { ...current.configuration, sourceCoverage: "incomplete" } },
    { ...current, configuration: { ...current.configuration, effective: { ...current.configuration.effective,
      outlets: [{ id: "rain", nativePartId: "same-label-different-native" }] } } },
  ]) {
    expect(adaptShowerWorkshopVisual(change, native).status).toBe("refused");
    const scene = new THREE.Scene(), visual = new NativeShowerWorkshopVisual(scene);
    visual.start(current, native, 3);
    const mesh = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    let disposed = 0;
    mesh.geometry.addEventListener("dispose", () => disposed++);
    mesh.material.addEventListener("dispose", () => disposed++);
    expect(visual.step(0.1, change).status).toBe("refused");
    expect(scene.children).toHaveLength(0);
    expect([visual.step(0.2, current).status, disposed]).toEqual(["refused", 2]);
    expect(visual.result.reason).toMatch(/^Water visualization unavailable:/);
    visual.dispose(); expect(disposed).toBe(2);
  }
});

test("claimed complete geometry cannot hide no-hit, unknown scope, invalid inventory, forged endpoints/counts", () => {
  const breakers: Array<(f: ReturnType<typeof fixture>) => void> = [
    f => { f.native.geometryComplete = false; },
    f => { f.native.trace.status = "incomplete"; },
    f => { f.native.trace.coverage.kind = "unverified_native_read"; },
    f => { f.native.trace.coverage.kind = "synthetic_fixture"; },
    f => { f.native.trace.coverage.unresolvedBlockerIds.push("floor"); },
    f => { f.native.trace.binding.revisionId = "old"; },
    f => { f.native.trace.mode.outletIds.push("other"); },
    f => { f.native.trace.coverage.sourceId = "other-boundary"; },
    f => { f.native.nativeOutlets[0]!.nativeId = "wrong"; },
    f => { f.native.nativeBlockers.pop(); },
    f => { f.native.trace.paths[0]!.hit = null; },
    f => { f.native.trace.paths[0]!.hit!.pointMm[0] += 99; },
    f => { f.native.trace.paths[0]!.hit!.distanceMm = NaN; },
    f => { f.native.trace.paths[0]!.hit!.distanceMm = 0; },
    f => { f.native.trace.paths[0]!.hit!.blockerIds = ["unlisted"]; },
    f => { f.native.trace.paths[0]!.direction[2] = 99; },
    f => { f.native.trace.paths[0]!.exteriorCrossing = { kind: "unresolved" }; },
    f => { f.native.trace.paths[0]!.sampleId = f.native.trace.paths[1]!.sampleId; },
    f => { f.native.trace.paths[0]!.sampleId = JSON.stringify(["rain",0,-4,-3]); },
    f => { f.native.trace.paths.pop(); },
    f => { f.native.trace.counts.noHit = 1; },
    f => { f.native.trace.counts.exteriorBeforeHit = 1; },
  ];
  for (const breakIt of breakers) {
    const good = fixture(), bad = fixture();
    breakIt(bad);
    expect(adaptShowerWorkshopVisual(bad.current, bad.native).status).toBe("refused");
    const root = new THREE.Scene(); const visual = new NativeShowerWorkshopVisual(root);
    visual.start(good.current, good.native, 2);
    expect(visual.start(bad.current, bad.native, 2).status).toBe("refused");
    expect(visual.step(0.1, good.current).reason).toMatch(/^Water visualization unavailable:/);
    expect(root.children).toHaveLength(0);
    visual.dispose();
  }
});

test("before-hit crossing remains a nonapproval visual path; count and coordinate check", () => {
  const { current, native } = fixture();
  const p = native.trace.paths[0]!;
  const halfway: V = [
    (p.originMm[0] + p.hit!.pointMm[0]) / 2, (p.originMm[1] + p.hit!.pointMm[1]) / 2, p.originMm[2] / 2,
  ];
  p.exteriorCrossing = { kind: "before_hit", pointMm: halfway };
  native.trace.counts.exteriorBeforeHit = 1;
  expect(adaptShowerWorkshopVisual(current, native).status).toBe("bound");
  p.exteriorCrossing.pointMm![0] += 10;
  expect(adaptShowerWorkshopVisual(current, native).status).toBe("refused");
});

test("invalid or absent plain native read refuses without throw", () => {
  const { current, native } = fixture();
  for (const raw of [null, undefined, false, {}, { ...native, trace: null }]) {
    expect(adaptShowerWorkshopVisual(current, raw).status).toBe("refused");
  }
  for (const config of [null, undefined, {}, { ...current.configuration, revisionBasis: "unproven" }]) {
    expect(adaptShowerWorkshopVisual({ ...current, configuration: config }, native).status).toBe("refused");
  }
});
