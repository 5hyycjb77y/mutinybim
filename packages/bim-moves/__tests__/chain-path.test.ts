/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import type { PathPiece } from "../src/geometry/path";

// Cases from WORKSHOP-DESIGN/cam-and-curved-tracks.md §7, in mm. Synthetic.
// A: a sectional door panel with two rollers in one track: a 2000 vertical leg, a 381 quarter arc, a 3000 horizontal leg.
const L = 2000, R = 381, B = 533;
const doorTrack: PathPiece[] = [
  { kind: "line", from: [0, 0], to: [0, L] },
  { kind: "arc", center: [R, L], radius: R, startDeg: 180, sweepDeg: -90 },
  { kind: "line", from: [R, L + R], to: [R + 3000, L + R] },
];
const TOTAL = L + R * Math.PI / 2 + 3000;
const panel = (track: readonly PathPiece[], closure: "form" | "force" = "form"): PlanarChain => ({
  ground: "track", driver: "lower", links: [{ id: "track" }, { id: "panel" }],
  joints: [
    { id: "lower", kind: "C", a: "track", b: "panel", path: track, point: [0, 0], closure },
    { id: "upper", kind: "C", a: "track", b: "panel", path: track, point: [0, B], closure },
  ],
});
const doorStart = { panel: { x: 0, y: 1000, deg: 0 } };

// B: a cam turning about the origin, a radial roller follower sliding on the +y ray. The pitch
// curve is a circle of radius 15 about (0, ε) in the cam frame: an eccentric. Pressure angle α
// satisfies sin α = ε sin θ / 15, so with ε = 10 it reaches 30° at θ = asin(0.75).
const RHO = 15;
const cam = (eps: number, maxDeg: number): PlanarChain => ({
  ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "cam" }, { id: "follower" }],
  joints: [
    { id: "spin", kind: "R", a: "frame", b: "cam", at: { a: [0, 0], b: [0, 0] } },
    { id: "guide", kind: "P", a: "frame", b: "follower", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0] },
    { id: "roll", kind: "C", a: "cam", b: "follower", closed: true, closure: "form", point: [0, 0],
      path: [{ kind: "arc", center: [0, eps], radius: RHO, startDeg: -90, sweepDeg: 360 }], pressure: { maxDeg, along: [0, 1] } },
  ],
});
const camStart = (eps: number) => ({ cam: { x: 0, y: 0, deg: 0 }, follower: { x: 0, y: eps + RHO, deg: 0 } });
const hull = (segs: readonly { readonly joints: Readonly<Record<string, readonly [number, number]>> }[], id: string) =>
  [Math.min(...segs.map((s) => s.joints[id]![0])), Math.max(...segs.map((s) => s.joints[id]![1]))];

describe("path joints: rollers in tracks, followers on cams", () => {
  it("A1: the door panel runs round the curve to the horizontal: certified, and the checker agrees", () => {
    const ch = panel(doorTrack), to = L + R * Math.PI / 2 + 500;
    const p = certifyChain(ch, { from: 1000, to, start: doorStart, maxStep: 5 });
    expect(p.state).toBe("certified");
    // The panel's box is a hull over each 5 mm step while it turns on the arc (about 0.013 rad,
    // swinging a 533 mm arm), so its top holds the true L + R and overshoots by under 10 mm.
    const top = Math.max(...p.segments.map((s) => s.poses.panel!.box.y[1]));
    expect(top).toBeGreaterThanOrEqual(L + R);
    expect(top).toBeLessThan(L + R + 10);
    expect(checkChainWitness(ch, { from: 1000, to }, p.segments)).toMatchObject({ ok: true, to });
  });

  it("A2: a track that turns a corner without an arc is refused: track-kink", () => {
    const kinked: PathPiece[] = [{ kind: "line", from: [0, 0], to: [0, L] }, { kind: "line", from: [0, L], to: [3000, L] }];
    expect(certifyChain(panel(kinked), { from: 1000, to: 2500, start: doorStart })).toMatchObject({ state: "not-proven", reason: "track-kink" });
  });

  it("A3: a chord as long as a half-circle's diameter binds where it lies across the curve", () => {
    const half: PathPiece[] = [{ kind: "line", from: [0, 0], to: [0, L] }, { kind: "arc", center: [250, L], radius: 250, startDeg: 180, sweepDeg: -180 }];
    const ch: PlanarChain = { ...panel(half), joints: panel(half).joints.map((j) => (j.id === "upper" ? { ...j, point: [0, 500] as const } : j)) };
    const p = certifyChain(ch, { from: 1000, to: 2100, start: doorStart, maxStep: 5 });
    expect(p).toMatchObject({ state: "not-proven", reason: "bind-or-unresolved" });
    if (p.state !== "not-proven") throw new Error();
    // Sound but not tight: the n-unknown boxes stop proving about 5 mm short of the analytic bind
    // (the spec's 1-D elimination got within 0.001).
    expect(p.certifiedTo).toBeLessThan(L);
    expect(p.certifiedTo).toBeGreaterThan(L - 10);
  });

  it("A3 tight: a finer step floor brackets the same bind within 0.005 mm, and the checker agrees", () => {
    const half: PathPiece[] = [{ kind: "line", from: [0, 0], to: [0, L] }, { kind: "arc", center: [250, L], radius: 250, startDeg: 180, sweepDeg: -180 }];
    const ch: PlanarChain = { ...panel(half), joints: panel(half).joints.map((j) => (j.id === "upper" ? { ...j, point: [0, 500] as const } : j)) };
    // Start 0.01 mm before the bind to keep the run short (the default floor stopped 5 mm short).
    const from = L - 0.01, p = certifyChain(ch, { from, to: 2100, start: { panel: { x: 0, y: from, deg: -89 } }, maxStep: 0.5, minStep: 1e-5 });
    expect(p).toMatchObject({ state: "not-proven", reason: "bind-or-unresolved" });
    if (p.state !== "not-proven") throw new Error();
    expect(p.certifiedTo).toBeLessThan(L);
    expect(p.certifiedTo).toBeGreaterThan(L - 0.005);
    expect(checkChainWitness(ch, { from, to: p.certifiedTo }, p.segments)).toMatchObject({ ok: true });
  });

  it("A4: driven too far, the upper roller would run off the end: off-track, before total − chord", () => {
    const p = certifyChain(panel(doorTrack), { from: 1000, to: TOTAL - 200, start: doorStart });
    expect(p).toMatchObject({ state: "not-proven", reason: "off-track" });
    if (p.state !== "not-proven") throw new Error();
    expect(p.certifiedTo).toBeLessThanOrEqual(TOTAL - B);
    expect(p.certifiedTo).toBeGreaterThan(TOTAL - B - 0.1);
  });

  it("B3: an eccentric of 4 turns a full revolution: lift encloses [11, 19], checker agrees", () => {
    const ch = cam(4, 30), p = certifyChain(ch, { from: 0, to: 360, start: camStart(4), maxStep: 2 });
    expect(p.state).toBe("certified");
    const [lo, hi] = hull(p.segments, "guide");
    expect(lo).toBeLessThanOrEqual(11); expect(lo).toBeGreaterThan(10.9);
    expect(hi).toBeGreaterThanOrEqual(19); expect(hi).toBeLessThan(19.1);
    expect(checkChainWitness(ch, { from: 0, to: 360 }, p.segments)).toMatchObject({ ok: true, to: 360 });
  });

  it("B4/B5: an eccentric of 10 passes a 30° pressure limit at asin(0.75), and clears a 45° one", () => {
    const at = Math.asin(0.75) * 180 / Math.PI;
    const p = certifyChain(cam(10, 30), { from: 0, to: 360, start: camStart(10), maxStep: 2 });
    expect(p).toMatchObject({ state: "not-proven", reason: "pressure-angle" });
    if (p.state !== "not-proven") throw new Error();
    expect(p.certifiedTo).toBeLessThanOrEqual(at);
    expect(p.certifiedTo).toBeGreaterThan(at - 0.02);
    expect(certifyChain(cam(10, 45), { from: 0, to: 360, start: camStart(10) }).state).toBe("certified");
  });

  it("a spring-held follower is never certified, and the checker refuses a proof replayed on another cam", () => {
    expect(certifyChain(panel(doorTrack, "force"), { from: 1000, to: 1500, start: doorStart })).toMatchObject({ reason: "force-closed-contact" });
    const p = certifyChain(cam(4, 30), { from: 0, to: 90, start: camStart(4) });
    expect(checkChainWitness(cam(4.01, 30), { from: 0, to: 90 }, p.segments)).toMatchObject({ ok: false });
    expect(checkChainWitness(panel(doorTrack, "force"), { from: 1000, to: 1500 }, [])).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    // A proof made without a pressure limit does not pass the checker once the limit is declared.
    const loose = certifyChain(cam(10, 89), { from: 0, to: 90, start: camStart(10) });
    expect(checkChainWitness(cam(10, 30), { from: 0, to: 90 }, loose.segments)).toMatchObject({ ok: false, reason: "pressure" });
  });
});
