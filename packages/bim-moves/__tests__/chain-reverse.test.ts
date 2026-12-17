/** @jest-environment node */
import { certifyChain, type ChainSegment, type PlanarChain } from "../src/geometry/chain";
import { directionDependent, interruptAndReverse, interruptRun, mirrorClaims } from "../src/geometry/chain-reverse";
import type { CheckerChain, CheckerSegment } from "../src/geometry/chain-witness";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { chainTravel, checkWitness, composeAnswer } from "../src/geometry/moves-answer";
import { obstacleClaims } from "../src/geometry/obstacle-claims";
import type { ObstacleClaims, OP3 } from "../src/geometry/obstacle-witness";
import { checkReverseWitness } from "../src/geometry/reverse-witness";

// Telescopic bleachers in section (plane xy, mm). Row 5 slides out along x (extend, 0 → 1200); its folding seat,
// hinged 40 mm above the deck, swings up from flat (unfold, 0° → 100°). Row 6's kick rail is fixed: x 860…980,
// y 300…500. Driving both at once (t: 0 → 1 on the straight line in driver space) the seat's tip, at
// (1200t + 450 cos 100t°, 40 + 450 sin 100t°), enters the rail near t = 0.43 (the seat 450 × 40, so a little
// sooner). Before that, every pose is clear. Synthetic.
const C = (from: [number, number], to: [number, number]): PlanarChain => ({
  ground: "floor", driver: "extend", links: [{ id: "floor" }, { id: "tier" }, { id: "seat" }],
  joints: [
    { id: "extend", kind: "P", a: "floor", b: "tier", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0], stops: { min: -50, max: 1250 } },
    { id: "unfold", kind: "R", a: "tier", b: "seat", at: { a: [0, 40], b: [0, 0] }, stops: { min: -5, max: 105 } },
  ],
  drivers: [{ joint: "extend", from: from[0], to: to[0] }, { joint: "unfold", from: from[1], to: to[1] }],
});
const both = C([0, 0], [1200, 100]);
const start = { tier: { x: 0, y: 0, deg: 0 }, seat: { x: 0, y: 40, deg: 0 } };
const prism = (x0: number, x1: number, y0: number, y1: number): OP3[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [[x!, y!, 0], [x!, y!, 500]] as OP3[]);
const scene = { frame: { originMm: [0, 0, 0] as const, plane: "xy" as const }, notCovered: [],
  bodies: [{ link: "seat", pieces: [prism(0, 450, -20, 20)] }], obstacles: [{ id: "rail", pieces: [{ points: prism(860, 980, 300, 500), pad: 0 }] }] };
const ch = (c: PlanarChain) => c as unknown as CheckerChain;
const cs = (s: readonly ChainSegment[]) => s as unknown as CheckerSegment[];
const run = certifyChain(both, { from: 0, to: 1, start, maxStep: 1 / 16 });
const segs = run.state === "certified" ? run.segments : [];

describe("interrupt and reverse a two-driver bleacher run", () => {
  it("the whole run certifies (it is the obstacle, not the chain, that stops it)", () => {
    expect(run.state).toBe("certified");
    expect(segs.length).toBeGreaterThan(4);
  });

  it("interrupts at t = 0.3 on the run's own branch, ending exactly there", () => {
    const cut = interruptRun(both, { from: 0 }, segs, 0.3);
    expect(cut.state).toBe("certified");
    if (cut.state !== "certified") return;
    expect(cut.segments.at(-1)!.to).toBe(0.3);
    const v = checkChainWitness(ch(both), { from: 0, to: 0.3 }, cs(cut.segments));
    expect(v).toMatchObject({ ok: true, to: 0.3 });
    // An interrupt on a segment boundary keeps the run's own segments.
    const k = segs.findIndex((s) => s.to === 0.25);
    const on = interruptRun(both, { from: 0 }, segs, 0.25);
    expect(on.state === "certified" && on.segments.length).toBe(k + 1);
  });

  it("reverses to the start as the prefix's mirror: no new solve, the same enclosures, the checker agrees", () => {
    const r = interruptAndReverse(both, { from: 0 }, segs, 0.3);
    expect(r.state).toBe("certified");
    if (r.state !== "certified") return;
    expect(r.reverse.length).toBe(r.forward.length);
    expect(r.reverse[0]!.from).toBe(0.3);
    expect(r.reverse.at(-1)!.to).toBe(0);
    expect(r.reverse[0]!.u).toEqual(r.forward.at(-1)!.u);
    expect(checkChainWitness(ch(both), { from: 0.3, to: 0 }, cs(r.reverse))).toMatchObject({ ok: true, to: 0 });
    // Back on the start root: the last reversed end holds the drawn start pose.
    const e = r.reverse.at(-1)!.end;
    expect(e[0]![0] <= 0 && e[0]![1] >= 0 && e[3]![0] <= 0 && e[3]![1] >= 0).toBe(true);
    expect(checkReverseWitness(ch(both), { from: 0, at: 0.3 }, cs(segs), cs(r.forward), cs(r.reverse))).toMatchObject({ ok: true, at: 0.3, back: 0, segments: r.forward.length });
  });

  it("carries the way out's clear claims to the way back, re-indexed by the mirror, and the second reader re-derives them", () => {
    const r = interruptAndReverse(both, { from: 0 }, segs, 0.3);
    if (r.state !== "certified") throw new Error("not certified");
    const out = obstacleClaims({ ...scene, chain: both, segments: r.forward, clear: true });
    const back = mirrorClaims(out, r.forward, r.reverse.at(-1)!.end)!;
    expect(back).not.toBeNull();
    const verdict = checkReverseWitness(ch(both), { from: 0, at: 0.3 }, cs(segs), cs(r.forward), cs(r.reverse), { prefix: out, reverse: back });
    expect(verdict).toMatchObject({ ok: true, clear: true });
    const answer = composeAnswer({ travel: { ...chainTravel(both, { from: 0.3, to: 0 }, { state: "certified", segments: r.reverse }), obstacles: back } });
    expect(answer.verdict).toBe("clear");
    expect(checkWitness(answer.witness)).toMatchObject({ status: "ok", certifiedTo: 0, obstacles: { clear: true } });
  });

  it("stopped a hair before the rail, the way out needs split claims; their mirror re-checks on the way back", () => {
    const r = interruptAndReverse(both, { from: 0 }, segs, 0.4317);
    if (r.state !== "certified") throw new Error("not certified");
    const out = obstacleClaims({ ...scene, chain: both, segments: r.forward, clear: true, maxSplit: 12 });
    expect(out.clear.some((c) => c.runs.some((x) => x.split))).toBe(true);
    const back = mirrorClaims(out, r.forward, r.reverse.at(-1)!.end)!;
    expect(checkReverseWitness(ch(both), { from: 0, at: 0.4317 }, cs(segs), cs(r.forward), cs(r.reverse), { prefix: out, reverse: back })).toMatchObject({ ok: true, clear: true });
    const answer = composeAnswer({ travel: { ...chainTravel(both, { from: 0.4317, to: 0 }, { state: "certified", segments: r.reverse }), obstacles: back } });
    expect(checkWitness(answer.witness)).toMatchObject({ status: "ok", certifiedTo: 0, obstacles: { clear: true } });
  });

  it("an interrupt at the start is an empty run; past the certified end, or after a contact, there is nothing to reverse", () => {
    expect(interruptAndReverse(both, { from: 0 }, segs, 0)).toMatchObject({ state: "certified", forward: [], reverse: [] });
    expect(checkReverseWitness(ch(both), { from: 0, at: 0 }, cs(segs), [], [])).toMatchObject({ ok: true, segments: 0 });
    const halted = segs.slice(0, 4);
    expect(interruptRun(both, { from: 0 }, halted, 0.9)).toMatchObject({ state: "not-proven", reason: "past-certified" });
    // A Blocked run's claims carry a contact: mirrorClaims refuses them.
    const hit = { contact: {} } as unknown as ObstacleClaims;
    expect(mirrorClaims({ ...hit, ...scene, clear: [] } as ObstacleClaims, segs, segs[0]!.box)).toBeNull();
  });

  it("refuses a chain whose segments mean something different backwards", () => {
    const rope = { ...both, couplings: [{ id: "r", terms: [], traction: { mu: 0.2 } }] } as unknown as PlanarChain;
    expect(directionDependent(rope)).toMatch("traction");
    expect(interruptRun(rope, { from: 0 }, segs, 0.3)).toMatchObject({ state: "not-proven", reason: "direction-dependent" });
    expect(directionDependent(both)).toBeNull();
  });
});

describe("the checker catches a doctored reverse", () => {
  const r = interruptAndReverse(both, { from: 0 }, segs, 0.3);
  if (r.state !== "certified") throw new Error("not certified");
  const out = obstacleClaims({ ...scene, chain: both, segments: r.forward, clear: true });
  const back = mirrorClaims(out, r.forward, r.reverse.at(-1)!.end)!;
  const check = (fwd: readonly ChainSegment[], rev: readonly ChainSegment[], claims?: { prefix: ObstacleClaims; reverse: ObstacleClaims }) =>
    checkReverseWitness(ch(both), { from: 0, at: 0.3 }, cs(segs), cs(fwd), cs(rev), claims);

  it("a reverse that is a fresh solve, not the mirror", () => {
    const fresh = certifyChain(both, { from: 0.3, to: 0, start: { tier: { x: 360, y: 0, deg: 0 }, seat: { x: 360, y: 40, deg: 30 } }, maxStep: 1 / 16 });
    expect(fresh.state).toBe("certified");
    expect(check(r.forward, fresh.segments)).toMatchObject({ ok: false });
  });

  it("two reversed segments swapped, or one shifted", () => {
    const swapped = [...r.reverse]; [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
    expect(check(r.forward, swapped)).toMatchObject({ ok: false });
    const shifted = r.reverse.map((s, i) => (i === 1 ? { ...s, u: s.u.map((x, k) => (k === 0 ? [x[0] + 1e-3, x[1] + 1e-3] : x)) } : s)) as ChainSegment[];
    expect(check(r.forward, shifted)).toMatchObject({ ok: false });
  });

  it("a cut that left the run's branch (a piece outside the box it was cut from)", () => {
    const k = r.forward.length - 1, bad = r.forward.map((s, i) => (i === k ? { ...s, u: s.u.map((x, j) => (j === 0 ? [x[0] - 1e4, x[1]] : x)) } : s)) as ChainSegment[];
    expect(check(bad, r.reverse)).toMatchObject({ ok: false });
  });

  it("an interrupt claimed at a different point than the prefix reaches", () => {
    expect(checkReverseWitness(ch(both), { from: 0, at: 0.35 }, cs(segs), cs(r.forward), cs(r.reverse))).toMatchObject({ ok: false, reason: "prefix" });
  });

  it("the way back's claims not the way out's mirrored", () => {
    const off = { ...back, clear: back.clear.map((c) => ({ ...c, runs: [...c.runs].reverse() })) };
    if (back.clear[0]!.runs.length > 1) expect(check(r.forward, r.reverse, { prefix: out, reverse: off })).toMatchObject({ ok: false, reason: "claims" });
    const moved = { ...back, obstacles: [{ id: "rail", pieces: [{ points: prism(800, 980, 300, 500), pad: 0 }] }] };
    expect(check(r.forward, r.reverse, { prefix: out, reverse: moved })).toMatchObject({ ok: false, reason: "claims" });
  });
});

describe("a one-driver hinge, interrupted and swung back", () => {
  const door: PlanarChain = { ground: "frame", driver: "hinge", links: [{ id: "frame" }, { id: "leaf" }],
    joints: [{ id: "hinge", kind: "R", a: "frame", b: "leaf", at: { a: [0, 0], b: [0, 0] } }] };
  const p = certifyChain(door, { from: 0, to: 90, start: { leaf: { x: 0, y: 0, deg: 0 } }, maxStep: 10 });
  it("swings out to 37° and back to 0° on the mirror", () => {
    expect(p.state).toBe("certified");
    const r = interruptAndReverse(door, { from: 0 }, p.segments, 37);
    expect(r.state).toBe("certified");
    if (r.state !== "certified") return;
    expect(checkReverseWitness(ch(door), { from: 0, at: 37 }, cs(p.segments), cs(r.forward), cs(r.reverse))).toMatchObject({ ok: true, at: 37, back: 0 });
    expect(checkChainWitness(ch(door), { from: 37, to: 0 }, cs(r.reverse))).toMatchObject({ ok: true, to: 0 });
  });
});
