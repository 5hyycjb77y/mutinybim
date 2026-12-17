/** @jest-environment node */
import { certifyFold, intrusionBound, type FoldLeaves } from "../src/geometry/fold";

// Neon's synthetic 14 × 14 ft four-fold bay door: two leaves per side, 1.0668 m each.
const W = 4.2672, LEAF = 1.0668, MARGIN = 0.05;
const door = (e: number): FoldLeaves => ({ a: LEAF, b: LEAF, e });
const RAD = Math.PI / 180;
const exact = (k: FoldLeaves, deg: number) => k.a * Math.cos(deg * RAD) + Math.sqrt(k.b ** 2 - (k.e - k.a * Math.sin(deg * RAD)) ** 2);

it("certifies the whole 0–88° stroke with a +40 mm track offset as one unbinding branch", () => {
  const k = door(0.04);
  const proof = certifyFold(k, 88);
  expect(proof.state).toBe("certified");
  const { segments } = proof;
  expect(segments[0]!.fromDeg).toBe(0);
  expect(segments.at(-1)!.toDeg).toBe(88);
  for (const [i, seg] of segments.entries()) {
    if (i) expect(seg.fromDeg).toBe(segments[i - 1]!.toDeg);
    for (let f = 0; f <= 1; f += 0.125) {
      const s = exact(k, seg.fromDeg + f * (seg.toDeg - seg.fromDeg));
      expect(s).toBeGreaterThanOrEqual(seg.far[0]);
      expect(s).toBeLessThanOrEqual(seg.far[1]);
    }
  }
  // Clear opening, both sides folded alike, from the first angle where it stays above 3.20 m.
  const opening = segments.map((seg) => ({ seg, clearM: W - 2 * intrusionBound(k, seg, MARGIN) }));
  const last = opening.findLastIndex((o) => o.clearM < 3.2);
  const from = opening[last + 1];
  console.log(JSON.stringify({ segments: segments.length, clearsFromDeg: from?.seg.fromDeg,
    clearAt88: +opening.at(-1)!.clearM.toFixed(4) }));
  expect(from).toBeDefined();
  expect(opening.at(-1)!.clearM).toBeGreaterThan(3.2);
});

it("halts honestly short of the bind with a −20 mm track offset", () => {
  const k = door(-0.02);
  const bindDeg = Math.asin((k.b + k.e) / k.a) / RAD; // second leaf square to the track: ∂F/∂s = 0
  expect(bindDeg).toBeCloseTo(78.888, 3);
  const proof = certifyFold(k, 88);
  expect(proof.state).toBe("not-proven");
  if (proof.state !== "not-proven") return;
  console.log(JSON.stringify({ bindDeg: +bindDeg.toFixed(4), certifiedToDeg: +proof.certifiedToDeg.toFixed(4), segments: proof.segments.length }));
  expect(proof.reason).toBe("bind-or-unresolved");
  expect(proof.certifiedToDeg).toBeLessThan(bindDeg);
  expect(proof.certifiedToDeg).toBeGreaterThan(bindDeg - 0.5);
});

it("never certifies past a bind, at any track offset that has one", () => {
  for (const e of [-0.005, -0.02, -0.06, -0.15]) {
    const k = door(e);
    const bindDeg = Math.asin((k.b + k.e) / k.a) / RAD;
    const proof = certifyFold(k, 89.5);
    expect(proof.state).toBe("not-proven");
    if (proof.state === "not-proven") expect(proof.certifiedToDeg).toBeLessThan(bindDeg);
  }
});
