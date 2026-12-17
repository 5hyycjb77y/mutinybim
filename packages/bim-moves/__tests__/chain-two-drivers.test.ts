/** @jest-environment node */
/**
 * Two drivers on a straight path in driver space (geometry/chain.ts `drivers`): each driven joint
 * runs from its `from` to its `to` as t goes 0 → 1, one driver row each. Closed forms: a two-link
 * arm's tip by forward kinematics, a five-bar's coupler point by two circles, a polar arm (a hinge
 * and a slide driven together). The independent checker accepts the solver's proofs and refuses
 * proofs made for another driver path, a dropped second driver and the usual tampering.
 */
import { certifyChain, type ChainProof, type ChainSegment, type PlanarChain, type Pose } from "../src/geometry/chain";
import { fourBar } from "../src/geometry/chain-templates";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { chainTravel, checkWitness, composeAnswer } from "../src/geometry/moves-answer";

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
type Iv = readonly [number, number];
const has = (x: Iv, v: number) => x[0] <= v && v <= x[1];
const lerp = (a: number, b: number, t: number) => a + t * (b - a);
/** Sample points of a segment's t interval: both ends and three inside. */
const samples = (s: ChainSegment) => [0, 0.25, 0.5, 0.75, 1].map((f) => lerp(s.from, s.to, f));

// A two-link arm: shoulder at the origin, elbow L1 along link 1, tip L2 along link 2.
const L1 = 1.2, L2 = 0.8;
const arm = (to2 = -50): PlanarChain => ({
  ground: "ground",
  links: [{ id: "ground" }, { id: "upper" }, { id: "fore", corners: [[L2, 0]] }],
  joints: [
    { id: "shoulder", kind: "R", a: "ground", b: "upper", at: { a: [0, 0], b: [0, 0] } },
    { id: "elbow", kind: "R", a: "upper", b: "fore", at: { a: [L1, 0], b: [0, 0] } },
  ],
  driver: "shoulder",
  drivers: [{ joint: "shoulder", from: 10, to: 75 }, { joint: "elbow", from: 30, to: to2 }],
});
const armTip = (q1: number, q2: number): [number, number] =>
  [L1 * Math.cos(q1 * RAD) + L2 * Math.cos((q1 + q2) * RAD), L1 * Math.sin(q1 * RAD) + L2 * Math.sin((q1 + q2) * RAD)];
const armStart: Record<string, Pose> = { upper: { x: 0, y: 0, deg: 10 }, fore: { x: L1 * Math.cos(10 * RAD), y: L1 * Math.sin(10 * RAD), deg: 40 } };

// A five-bar: cranks at A = (0, 0) and B = (d, 0), coupler bars c and e meeting at P (upper branch).
const d5 = 2, a5 = 1, b5 = 1, c5 = 2, e5 = 2;
const fiveBar: PlanarChain = {
  ground: "ground",
  links: [{ id: "ground" }, { id: "left" }, { id: "right" }, { id: "barL", corners: [[c5, 0]] }, { id: "barR" }],
  joints: [
    { id: "A", kind: "R", a: "ground", b: "left", at: { a: [0, 0], b: [0, 0] } },
    { id: "B", kind: "R", a: "ground", b: "right", at: { a: [d5, 0], b: [0, 0] } },
    { id: "C", kind: "R", a: "left", b: "barL", at: { a: [a5, 0], b: [0, 0] } },
    { id: "D", kind: "R", a: "right", b: "barR", at: { a: [b5, 0], b: [0, 0] } },
    { id: "P", kind: "R", a: "barL", b: "barR", at: { a: [c5, 0], b: [e5, 0] } },
  ],
  driver: "A",
  drivers: [{ joint: "A", from: 70, to: 140 }, { joint: "B", from: 110, to: 60 }],
};
/** The coupler point: the upper intersection of circle(C, c) and circle(D, e). */
function fivePoint(q1: number, q2: number): [number, number] {
  const C = [a5 * Math.cos(q1 * RAD), a5 * Math.sin(q1 * RAD)], D = [d5 + b5 * Math.cos(q2 * RAD), b5 * Math.sin(q2 * RAD)];
  const dx = D[0]! - C[0]!, dy = D[1]! - C[1]!, L = Math.hypot(dx, dy);
  const along = (c5 * c5 - e5 * e5 + L * L) / (2 * L), h = Math.sqrt(c5 * c5 - along * along);
  const mx = C[0]! + (along * dx) / L, my = C[1]! + (along * dy) / L;
  // Left of C → D: the upper branch for D to the right of C.
  return [mx - (h * dy) / L, my + (h * dx) / L];
}
function fiveStart(q1: number, q2: number): Record<string, Pose> {
  const C = [a5 * Math.cos(q1 * RAD), a5 * Math.sin(q1 * RAD)] as const, D = [d5 + b5 * Math.cos(q2 * RAD), b5 * Math.sin(q2 * RAD)] as const;
  const P = fivePoint(q1, q2);
  return {
    left: { x: 0, y: 0, deg: q1 }, right: { x: d5, y: 0, deg: q2 },
    barL: { x: C[0], y: C[1], deg: Math.atan2(P[1] - C[1], P[0] - C[0]) * DEG },
    barR: { x: D[0], y: D[1], deg: Math.atan2(P[1] - D[1], P[0] - D[0]) * DEG },
  };
}

// A polar arm: a hinge at the origin turns a sleeve; a ram slides out along it. Tip at r(cos θ, sin θ).
const polar: PlanarChain = {
  ground: "ground",
  links: [{ id: "ground" }, { id: "sleeve" }, { id: "ram", corners: [[0, 0]] }],
  joints: [
    { id: "swing", kind: "R", a: "ground", b: "sleeve", at: { a: [0, 0], b: [0, 0] } },
    { id: "reach", kind: "P", a: "sleeve", b: "ram", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
  ],
  driver: "swing",
  drivers: [{ joint: "swing", from: -20, to: 110 }, { joint: "reach", from: 0.5, to: 1.7 }],
};

const run = { from: 0, to: 1 };
function certified(ch: PlanarChain, start: Record<string, Pose>, r = run): readonly ChainSegment[] {
  const p: ChainProof = certifyChain(ch, { ...r, start });
  if (p.state !== "certified") throw new Error(`did not certify: ${p.reason} ${p.detail}`);
  return p.segments;
}

describe("closed forms", () => {
  it("a two-link arm with both joints driven: the tip by forward kinematics", () => {
    const ch = arm(), segs = certified(ch, armStart);
    expect(segs[0]!.from).toBe(0);
    expect(segs.at(-1)!.to).toBe(1);
    let worst = 0;
    for (const s of segs) {
      for (const t of samples(s)) {
        const q1 = lerp(10, 75, t), q2 = lerp(30, -50, t), [x, y] = armTip(q1, q2), box = s.poses.fore!.box;
        expect(has(box.x, x) && has(box.y, y)).toBe(true);
        expect(has(s.joints.shoulder!, q1) && has(s.joints.elbow!, q2)).toBe(true);
      }
      worst = Math.max(worst, s.poses.fore!.box.x[1] - s.poses.fore!.box.x[0]);
    }
    expect(worst).toBeLessThan(1);
  });

  it("a five-bar with two driven cranks: the coupler point by two circles", () => {
    const ch = fiveBar, segs = certified(ch, fiveStart(70, 110));
    for (const s of segs) {
      for (const t of samples(s)) {
        const [x, y] = fivePoint(lerp(70, 140, t), lerp(110, 60, t)), box = s.poses.barL!.box;
        expect(has(box.x, x) && has(box.y, y)).toBe(true);
      }
    }
    // At t = 1 the end root is a thin enclosure around the closed form.
    const end = segs.at(-1)!, [x1, y1] = fivePoint(140, 60);
    const k = ch.links.filter((l) => l.id !== ch.ground).findIndex((l) => l.id === "barL");
    const [ex, ey, ephi] = [end.end[3 * k]!, end.end[3 * k + 1]!, end.end[3 * k + 2]!], m = (v: Iv) => (v[0] + v[1]) / 2;
    expect(Math.abs(m(ex) + c5 * Math.cos(m(ephi)) - x1)).toBeLessThan(1e-9);
    expect(Math.abs(m(ey) + c5 * Math.sin(m(ephi)) - y1)).toBeLessThan(1e-9);
    expect(Math.max(...end.end.map((v) => v[1] - v[0]))).toBeLessThan(1e-6);
  });

  it("a hinge and a slide driven together: the polar arm's tip", () => {
    const segs = certified(polar, { sleeve: { x: 0, y: 0, deg: -20 }, ram: { x: 0.5 * Math.cos(-20 * RAD), y: 0.5 * Math.sin(-20 * RAD), deg: -20 } });
    for (const s of segs) {
      for (const t of samples(s)) {
        const q = lerp(-20, 110, t) * RAD, r = lerp(0.5, 1.7, t), box = s.poses.ram!.box;
        expect(has(box.x, r * Math.cos(q)) && has(box.y, r * Math.sin(q))).toBe(true);
        expect(has(s.joints.reach!, r)).toBe(true);
      }
    }
  });

  it("a part of the path, and backwards", () => {
    const fwd = certified(arm(), armStart);
    const mid = fwd.find((s) => s.from <= 0.4 && 0.4 < s.to)!;
    const guess = Object.fromEntries(Object.entries(mid.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
    const back = certified(arm(), guess, { from: 0.4, to: 0.1 });
    expect(back.at(-1)!.to).toBe(0.1);
    expect(checkChainWitness(arm(), { from: 0.4, to: 0.1 }, back)).toMatchObject({ ok: true, to: 0.1 });
    const [x, y] = armTip(lerp(10, 75, 0.1), lerp(30, -50, 0.1)), box = back.at(-1)!.poses.fore!.box;
    expect(has(box.x, x) && has(box.y, y)).toBe(true);
  });
});

describe("the solver refuses", () => {
  it("drivers that don't square the chain, or don't start with the driver", () => {
    const fb = fourBar({ ground: 4, crank: 1, coupler: 4, rocker: 3 });
    const two: PlanarChain = { ...fb.chain, drivers: [{ joint: "input", from: 0, to: 30 }, { joint: "output", from: 0, to: 10 }] };
    expect(certifyChain(two, { from: 0, to: 1, start: fb.start })).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(certifyChain({ ...arm(), driver: "elbow" }, { ...run, start: armStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
    const dup: PlanarChain = { ...arm(), drivers: [{ joint: "shoulder", from: 0, to: 1 }, { joint: "shoulder", from: 0, to: 1 }] };
    expect(certifyChain(dup, { ...run, start: armStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
    const { drivers: _, ...one } = arm();
    expect(certifyChain(one, { from: 10, to: 20, start: armStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
  });
  it("t outside [0, 1]", () => {
    expect(certifyChain(arm(), { from: 0, to: 1.5, start: armStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
  });
  it("an elbow stop on the way halts there, and the checker agrees up to it", () => {
    const stopped: PlanarChain = { ...arm(), joints: arm().joints.map((j) => (j.id === "elbow" ? { ...j, stops: { min: -10 } } : j)) };
    const p = certifyChain(stopped, { ...run, start: armStart });
    expect(p).toMatchObject({ state: "not-proven", reason: "end-stop" });
    // elbow = 30 − 80 t reaches −10 at t = 0.5.
    expect(p.state === "not-proven" && p.certifiedTo <= 0.5 && p.certifiedTo > 0.49).toBe(true);
    if (p.state === "not-proven") expect(checkChainWitness(stopped, run, p.segments)).toMatchObject({ ok: true, to: p.certifiedTo });
  });
});

describe("the checker", () => {
  const ch = arm(), segs = certified(ch, armStart), i = Math.floor(segs.length / 2);
  const copy = () => segs.map((s) => ({ ...s }));
  it("accepts honest runs", () => {
    expect(checkChainWitness(ch, run, segs)).toEqual({ ok: true, to: 1, segments: segs.length });
    expect(checkChainWitness(fiveBar, run, certified(fiveBar, fiveStart(70, 110)))).toMatchObject({ ok: true, to: 1 });
    const ps = certified(polar, { sleeve: { x: 0, y: 0, deg: -20 }, ram: { x: 0.47, y: -0.17, deg: -20 } });
    expect(checkChainWitness(polar, run, ps)).toMatchObject({ ok: true, to: 1 });
  });
  it("refuses a proof whose second driver doesn't match", () => {
    expect(checkChainWitness(arm(-45), run, segs)).toMatchObject({ ok: false });
    const swapped: PlanarChain = { ...ch, drivers: [ch.drivers![0]!, { joint: "elbow", from: 30.001, to: -50 }] };
    expect(checkChainWitness(swapped, run, segs)).toMatchObject({ ok: false, segment: 0 });
  });
  it("refuses a dropped, repeated or reordered driver list, and t past the path", () => {
    expect(checkChainWitness({ ...ch, drivers: [ch.drivers![0]!] }, run, segs)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    const { drivers: _, ...one } = ch;
    expect(checkChainWitness(one, run, segs)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    expect(checkChainWitness({ ...ch, drivers: [ch.drivers![0]!, ch.drivers![0]!] }, run, segs)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    expect(checkChainWitness({ ...ch, drivers: [ch.drivers![1]!, ch.drivers![0]!] }, run, segs)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    expect(checkChainWitness(ch, { from: 0, to: 1.25 }, segs)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
  });
  it("as a mutiny.witness/1: driver unit t, re-checked, and refused once its second driver's path is edited", () => {
    const w = composeAnswer({ travel: chainTravel(ch, run, { state: "certified", segments: segs }) }).witness;
    expect(w.driver).toEqual({ joint: "shoulder+elbow", unit: "t", from: 0, to: 1 });
    expect(checkWitness(w)).toEqual({ status: "ok", certifiedTo: 1 });
    // Edited after sealing: the digest catches it; re-sealed, the checker's own rows do.
    const edited = composeAnswer({ travel: chainTravel(arm(-45), run, { state: "certified", segments: segs }) }).witness;
    expect(checkWitness({ ...w, params: arm(-45) })).toMatchObject({ status: "rejected", reason: "digest" });
    expect(checkWitness(edited)).toMatchObject({ status: "rejected" });
  });
  it("refuses tampered segments: a shrunk enclosure, a shrunk joint, a tiny box, a gap", () => {
    const shrink = ([lo, hi]: Iv) => [lo + 0.45 * (hi - lo), hi - 0.45 * (hi - lo)] as const;
    const s1 = copy(), widest = s1[i]!.u.reduce((b, x, k, u) => (x[1] - x[0] > u[b]![1] - u[b]![0] ? k : b), 0);
    s1[i] = { ...s1[i]!, u: s1[i]!.u.map((x, k) => (k === widest ? shrink(x) : x)) };
    expect(checkChainWitness(ch, run, s1)).toEqual({ ok: false, segment: i, reason: "enclosure" });
    const s2 = copy();
    s2[i] = { ...s2[i]!, joints: { ...s2[i]!.joints, elbow: shrink(s2[i]!.joints.elbow!) } };
    expect(checkChainWitness(ch, run, s2)).toEqual({ ok: false, segment: i, reason: "joint" });
    const s3 = copy();
    s3[i] = { ...s3[i]!, box: s3[i]!.u.map(([lo, hi]) => [(lo + hi) / 2 - 1e-9, (lo + hi) / 2 + 1e-9] as const) };
    expect(checkChainWitness(ch, run, s3)).toEqual({ ok: false, segment: i, reason: "krawczyk" });
    const s4 = copy();
    s4[i] = { ...s4[i]!, from: s4[i]!.from + 1e-6 };
    expect(checkChainWitness(ch, run, s4)).toMatchObject({ ok: false, segment: i, reason: "gap" });
  });
});
