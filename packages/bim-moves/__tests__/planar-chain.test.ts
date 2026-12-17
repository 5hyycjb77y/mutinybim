/** @jest-environment node */
import { certifyChain, type ChainProof, type ChainSegment, type PlanarChain } from "../src/geometry/chain";
import { fourBar, fourBarPose, fourFold, hatchLidDeg, hatchStrut, roofHatch, type HatchDims } from "../src/geometry/chain-templates";
import { certifyFold } from "../src/geometry/fold";
import type { I } from "../src/geometry/interval";

const RAD = Math.PI / 180;
const holds = (x: I, v: number) => x[0] <= v && v <= x[1];
/** Sample each segment's driver range and check a closed form against an enclosure. */
function sampled(segments: readonly ChainSegment[], check: (seg: ChainSegment, t: number) => void) {
  for (const [i, seg] of segments.entries()) {
    if (i) expect(seg.from).toBe(segments[i - 1]!.to);
    for (let f = 0; f <= 1; f += 0.125) check(seg, seg.from + f * (seg.to - seg.from));
  }
}
const summary = (p: ChainProof) => ({ state: p.state, segments: p.segments.length,
  ...(p.state === "not-proven" ? { reason: p.reason, certifiedTo: +p.certifiedTo.toFixed(5) } : {}) });

describe("(a) four-fold leaf pair, fold.ts's slider-crank as a 9-unknown chain", () => {
  const LEAF = 1.0668;
  const door = (e: number) => ({ a: LEAF, b: LEAF, e });
  const exact = (k: ReturnType<typeof door>, deg: number) => k.a * Math.cos(deg * RAD) + Math.sqrt(k.b ** 2 - (k.e - k.a * Math.sin(deg * RAD)) ** 2);

  it("certifies 0–88° at +40 mm and encloses the closed-form carriage position", () => {
    const k = door(0.04), t = fourFold(k);
    const proof = certifyChain(t.chain, { from: 0, to: 88, start: t.start });
    console.log(JSON.stringify({ fold: summary(proof) }));
    expect(proof.state).toBe("certified");
    expect(proof.segments.at(-1)!.to).toBe(88);
    sampled(proof.segments, (seg, deg) => expect(holds(seg.poses.carriage!.x, exact(k, deg))).toBe(true));
    // The track joint's travel is the carriage position too, read back through the P joint.
    sampled(proof.segments, (seg, deg) => expect(holds(seg.joints.track!, exact(k, deg))).toBe(true));
  });

  it("halts short of the −20 mm bind, as fold.ts does", () => {
    const k = door(-0.02), t = fourFold(k);
    const bindDeg = Math.asin((k.b + k.e) / k.a) / RAD;
    const proof = certifyChain(t.chain, { from: 0, to: 88, start: t.start });
    const toy = certifyFold(k, 88);
    console.log(JSON.stringify({ bindDeg: +bindDeg.toFixed(4), chain: summary(proof), toy: toy.state === "not-proven" ? +toy.certifiedToDeg.toFixed(4) : toy.state }));
    expect(proof.state).toBe("not-proven");
    if (proof.state !== "not-proven") return;
    expect(proof.reason).toBe("bind-or-unresolved");
    expect(proof.certifiedTo).toBeLessThan(bindDeg);
    expect(proof.certifiedTo).toBeGreaterThan(bindDeg - 0.5);
  });

  it("never certifies past a bind, at any track offset that has one", () => {
    for (const e of [-0.005, -0.06, -0.15]) {
      const k = door(e), t = fourFold(k);
      const bindDeg = Math.asin((k.b + k.e) / k.a) / RAD;
      const proof = certifyChain(t.chain, { from: 0, to: 89.5, start: t.start });
      expect(proof.state).toBe("not-proven");
      if (proof.state === "not-proven") expect(proof.certifiedTo).toBeLessThan(bindDeg);
    }
  });
});

describe("(b) four-bar", () => {
  it("certifies a Grashof crank-rocker over a full turn and comes back to its start pose", () => {
    const d = { ground: 4, crank: 1, coupler: 4, rocker: 3 }, t = fourBar(d);
    const proof = certifyChain(t.chain, { from: 0, to: 360, start: t.start });
    console.log(JSON.stringify({ crankRocker: summary(proof) }));
    expect(proof.state).toBe("certified");
    sampled(proof.segments, (seg, deg) => {
      const p = fourBarPose(d, deg);
      expect(holds(seg.poses.rocker!.deg, p.rockerDeg)).toBe(true);
      expect(holds(seg.poses.coupler!.box.x, p.C[0]) && holds(seg.poses.coupler!.box.y, p.C[1])).toBe(true);
    });
    const end = proof.segments.at(-1)!.poses;
    expect(holds(end.rocker!.deg, t.start.rocker!.deg)).toBe(true);
    expect(holds(end.crank!.deg, 360)).toBe(true);
  });

  it("halts a non-Grashof chain just short of its dead centre", () => {
    const d = { ground: 4, crank: 2, coupler: 3, rocker: 2.5 }, t = fourBar(d);
    // Dead centre: coupler and rocker in line, |BD| = coupler + rocker.
    const limitDeg = Math.acos((d.crank ** 2 + d.ground ** 2 - (d.coupler + d.rocker) ** 2) / (2 * d.crank * d.ground)) / RAD;
    const proof = certifyChain(t.chain, { from: 0, to: 180, start: t.start });
    console.log(JSON.stringify({ limitDeg: +limitDeg.toFixed(4), nonGrashof: summary(proof) }));
    expect(proof.state).toBe("not-proven");
    if (proof.state !== "not-proven") return;
    expect(proof.reason).toBe("bind-or-unresolved");
    expect(proof.certifiedTo).toBeLessThan(limitDeg);
    expect(proof.certifiedTo).toBeGreaterThan(limitDeg - 0.5);
    sampled(proof.segments, (seg, deg) => expect(holds(seg.poses.rocker!.deg, fourBarPose(d, deg).rockerDeg)).toBe(true));
  });

  it("refuses a chain that is not one-input", () => {
    const t = fourBar({ ground: 4, crank: 1, coupler: 4, rocker: 3 });
    const proof = certifyChain({ ...t.chain, joints: t.chain.joints.slice(0, 3) }, { from: 0, to: 10, start: t.start });
    expect(proof).toMatchObject({ state: "not-proven", reason: "not-square", certifiedTo: 0 });
  });
});

describe("(c) roof access hatch (corpus M059), driven by its strut", () => {
  const h: HatchDims = { lid: 0.9, thickness: 0.06, body: [0.35, -0.25], pin: 0.3, stopDeg: 90 };

  it("certifies the strut stroke to 85° and encloses the closed-form lid angle and corner", () => {
    const t = roofHatch(h), from = hatchStrut(h, 0), to = hatchStrut(h, 85);
    const proof = certifyChain(t.chain, { from, to, start: t.start });
    console.log(JSON.stringify({ hatch: summary(proof), strutMm: [+(from * 1000).toFixed(1), +(to * 1000).toFixed(1)] }));
    expect(proof.state).toBe("certified");
    sampled(proof.segments, (seg, L) => {
      const deg = hatchLidDeg(h, L);
      expect(holds(seg.poses.lid!.deg, deg)).toBe(true);
      expect(holds(seg.joints.hinge!, deg)).toBe(true);
      expect(holds(seg.joints.strut!, L)).toBe(true);
      // The lid's far top corner, for a later clearance check.
      const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
      const box = seg.poses.lid!.box;
      expect(holds(box.x, h.lid * c - h.thickness * s) && holds(box.y, h.lid * s + h.thickness * c)).toBe(true);
    });
  });

  it("halts at the hold-open stop instead of driving the lid past 90°", () => {
    const t = roofHatch(h), at90 = hatchStrut(h, 90);
    const proof = certifyChain(t.chain, { from: hatchStrut(h, 0), to: 0.7, start: t.start });
    console.log(JSON.stringify({ strutAt90Mm: +(at90 * 1000).toFixed(3), hatchStop: summary(proof) }));
    expect(proof.state).toBe("not-proven");
    if (proof.state !== "not-proven") return;
    expect(proof.reason).toBe("end-stop");
    expect(proof.detail).toContain("hinge");
    expect(proof.certifiedTo).toBeLessThan(at90);
    expect(proof.certifiedTo).toBeGreaterThan(at90 - 1e-3);
    for (const seg of proof.segments) expect(seg.joints.hinge![1]).toBeLessThanOrEqual(90);
  });
});

it("a slide driver on a line through the origin certifies a long stroke in a few segments (length scale from its travel)", () => {
  const chain: PlanarChain = { ground: "head", driver: "drop", links: [{ id: "head" }, { id: "bar" }],
    joints: [{ id: "drop", kind: "P", a: "head", b: "bar", line: { at: [0, 0], dir: [0, -1] }, point: [0, 0] }] };
  const p = certifyChain(chain, { from: 3000, to: 0, start: { bar: { x: 0, y: -3000, deg: 0 } } });
  expect(p.state).toBe("certified");
  expect(p.segments.length).toBeLessThan(20);
});
