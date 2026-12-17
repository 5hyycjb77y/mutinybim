/** @jest-environment node */
import { certifyChain, type ChainProof, type ChainSegment, type PlanarChain } from "../src/geometry/chain";
import { fourBar, fourBarPose, fourFold, hatchStrut, roofHatch, type HatchDims } from "../src/geometry/chain-templates";
import { checkChainWitness } from "../src/geometry/chain-witness";

const LEAF = 1.0668;
const hatch: HatchDims = { lid: 0.9, thickness: 0.06, body: [0.35, -0.25], pin: 0.3, stopDeg: 90 };
const crank = fourBar({ ground: 4, crank: 1, coupler: 4, rocker: 3 });
const segs = (p: ChainProof) => p.segments.map((s) => ({ ...s }));
const check = (ch: PlanarChain, run: { from: number; to: number }, s: readonly ChainSegment[]) => checkChainWitness(ch, run, s);
let full: ChainSegment[];
beforeAll(() => {
  const p = certifyChain(crank.chain, { from: 0, to: 360, start: crank.start });
  if (p.state !== "certified") throw new Error("crank-rocker fixture did not certify");
  full = segs(p);
});

describe("accepts the solver's own proofs", () => {
  it("crank-rocker full turn, four-fold at +40 mm, a reversed run", () => {
    expect(check(crank.chain, { from: 0, to: 360 }, full)).toEqual({ ok: true, to: 360, segments: full.length });
    const ff = fourFold({ a: LEAF, b: LEAF, e: 0.04 }), p = certifyChain(ff.chain, { from: 0, to: 88, start: ff.start });
    expect(p.state).toBe("certified");
    expect(check(ff.chain, { from: 0, to: 88 }, p.segments)).toMatchObject({ ok: true, to: 88 });
    const back = certifyChain(crank.chain, { from: 90, to: 10, start: Object.fromEntries(Object.entries(crank.start)) });
    if (back.state === "certified") expect(check(crank.chain, { from: 90, to: 10 }, back.segments)).toMatchObject({ ok: true, to: 10 });
  });

  it("halted proofs check up to where they stop: the −20 mm bind and the hatch's hold-open stop", () => {
    const ff = fourFold({ a: LEAF, b: LEAF, e: -0.02 }), p = certifyChain(ff.chain, { from: 0, to: 88, start: ff.start });
    expect(p.state).toBe("not-proven");
    if (p.state === "not-proven") expect(check(ff.chain, { from: 0, to: 88 }, p.segments)).toEqual({ ok: true, to: p.certifiedTo, segments: p.segments.length });
    const t = roofHatch(hatch), run = { from: hatchStrut(hatch, 0), to: 0.7 };
    const h = certifyChain(t.chain, { ...run, start: t.start });
    expect(h.state === "not-proven" && h.reason).toBe("end-stop");
    if (h.state === "not-proven") expect(check(t.chain, run, h.segments)).toMatchObject({ ok: true, to: h.certifiedTo });
  });
});

describe("rejects tampering", () => {
  const i = 10;
  it("a box moved off the root", () => {
    const s = segs({ state: "certified", segments: full }), b = s[i]!.box;
    s[i] = { ...s[i]!, box: b.map(([lo, hi], k) => (k === 2 ? [lo + 0.9 * (hi - lo), hi + 0.9 * (hi - lo)] : [lo, hi])) };
    expect(check(crank.chain, { from: 0, to: 360 }, s)).toMatchObject({ ok: false, segment: i });
  });
  it("a shrunk pose enclosure, joint value or link box", () => {
    const shrink = ([lo, hi]: readonly [number, number]) => [lo + 0.45 * (hi - lo), hi - 0.45 * (hi - lo)] as const;
    const s1 = segs({ state: "certified", segments: full });
    const widest = s1[i]!.u.reduce((b, x, k, u) => (x[1] - x[0] > u[b]![1] - u[b]![0] ? k : b), 0);
    s1[i] = { ...s1[i]!, u: s1[i]!.u.map((x, k) => (k === widest ? shrink(x) : x)) };
    expect(check(crank.chain, { from: 0, to: 360 }, s1)).toEqual({ ok: false, segment: i, reason: "enclosure" });
    const s2 = segs({ state: "certified", segments: full }), jid = crank.chain.joints[1]!.id;
    s2[i] = { ...s2[i]!, joints: { ...s2[i]!.joints, [jid]: shrink(s2[i]!.joints[jid]!) } };
    expect(check(crank.chain, { from: 0, to: 360 }, s2)).toEqual({ ok: false, segment: i, reason: "joint" });
    const s3 = segs({ state: "certified", segments: full }), lid = Object.keys(s3[i]!.poses)[0]!;
    const p = s3[i]!.poses[lid]!;
    s3[i] = { ...s3[i]!, poses: { ...s3[i]!.poses, [lid]: { ...p, box: { x: shrink(p.box.x), y: p.box.y } } } };
    expect(check(crank.chain, { from: 0, to: 360 }, s3)).toEqual({ ok: false, segment: i, reason: "pose" });
  });
  it("a late start, a gap, a dropped segment, an overshoot", () => {
    expect(check(crank.chain, { from: 0, to: 360 }, full.slice(1))).toMatchObject({ ok: false, reason: "start" });
    const g = segs({ state: "certified", segments: full });
    g[i] = { ...g[i]!, from: g[i]!.from + 1e-6 };
    expect(check(crank.chain, { from: 0, to: 360 }, g)).toMatchObject({ ok: false, segment: i, reason: "gap" });
    const d = [...full.slice(0, i), { ...full[i + 1]!, from: full[i - 1]!.to }, ...full.slice(i + 2)];
    expect(check(crank.chain, { from: 0, to: 360 }, d)).toMatchObject({ ok: false, segment: i });
    expect(check(crank.chain, { from: 0, to: 300 }, full)).toMatchObject({ ok: false, reason: "direction" });
  });
  it("a box too small to hold the root over its whole interval (Krawczyk)", () => {
    const s = segs({ state: "certified", segments: full });
    s[i] = { ...s[i]!, box: s[i]!.u.map(([lo, hi]) => [(lo + hi) / 2 - 1e-6, (lo + hi) / 2 + 1e-6] as const) };
    expect(check(crank.chain, { from: 0, to: 360 }, s)).toEqual({ ok: false, segment: i, reason: "krawczyk" });
  });
  it("a switch to the other assembly branch partway (join)", () => {
    const d = { ground: 4, crank: 1, coupler: 4, rocker: 3 }, at = full[i]!.from, p = fourBarPose(d, at);
    // Mirror C across the line B–D: the "down" assembly at the same crank angle.
    const [bx, by] = p.B, [dx, dy] = [p.D[0] - bx, p.D[1] - by], L2 = dx * dx + dy * dy;
    const k = ((p.C[0] - bx) * dx + (p.C[1] - by) * dy) / L2, fx = bx + k * dx, fy = by + k * dy;
    const C = [2 * fx - p.C[0], 2 * fy - p.C[1]] as const, DEG = 180 / Math.PI;
    const down = { crank: { x: 0, y: 0, deg: at }, coupler: { x: bx, y: by, deg: Math.atan2(C[1] - by, C[0] - bx) * DEG },
      rocker: { x: 4, y: 0, deg: Math.atan2(C[1], C[0] - 4) * DEG } };
    const other = certifyChain(crank.chain, { from: at, to: 360, start: down });
    expect(other.state).toBe("certified");
    expect(check(crank.chain, { from: at, to: 360 }, other.segments)).toMatchObject({ ok: true });
    expect(check(crank.chain, { from: 0, to: 360 }, [...full.slice(0, i), ...other.segments])).toEqual({ ok: false, segment: i, reason: "join" });
  });
  it("a proof that runs through a stop the chain declares", () => {
    const stopped: PlanarChain = { ...crank.chain, joints: crank.chain.joints.map((j) => (j.id === crank.chain.driver ? { ...j, stops: { max: 200 } } : j)) };
    expect(check(stopped, { from: 0, to: 360 }, full)).toMatchObject({ ok: false, reason: "stop" });
  });
  it("another chain's dimensions", () => {
    const other = fourBar({ ground: 4, crank: 1.05, coupler: 4, rocker: 3 });
    expect(check(other.chain, { from: 0, to: 360 }, full)).toMatchObject({ ok: false });
  });
  it("a malformed chain or segment", () => {
    expect(check({ ...crank.chain, joints: crank.chain.joints.slice(0, 3) }, { from: 0, to: 360 }, full)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    const s = segs({ state: "certified", segments: full });
    s[i] = { ...s[i]!, end: s[i]!.end.slice(1) };
    expect(check(crank.chain, { from: 0, to: 360 }, s)).toEqual({ ok: false, segment: i, reason: "bad-input" });
  });
});
