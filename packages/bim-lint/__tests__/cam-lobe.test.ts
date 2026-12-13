/** @jest-environment node */
import { camLobeSegments, checkCamLobe, checkCamLobeAt, type CamLobeSpec } from "../src/geometry/cam-lobe";
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { compilePath, type PathPiece } from "../src/geometry/path";

// A two-lobe ("peanut") cam's pitch curve, counter-clockwise, all arcs, every joint tangent.
// Lobes: radius R about (±A, 0). Waist: concave arcs of radius RW about (0, ±K), tangent to both
// lobes, so A² + K² = (R + RW)². The pitch curve's waist is 2H across, H = K − RW. Synthetic, mm.
const A = 10, R = 12, RW = 6, K = Math.sqrt((R + RW) ** 2 - A * A), H = K - RW;
const B1 = (Math.atan2(K, -A) * 180) / Math.PI; // the lobe-to-waist joint, seen from the right lobe's centre
const peanut: PathPiece[] = [
  { kind: "arc", center: [A, 0], radius: R, startDeg: -B1, sweepDeg: 2 * B1 },
  { kind: "arc", center: [0, K], radius: RW, startDeg: B1 - 180, sweepDeg: 180 - 2 * B1 },
  { kind: "arc", center: [-A, 0], radius: R, startDeg: 180 - B1, sweepDeg: 2 * B1 },
  { kind: "arc", center: [0, -K], radius: RW, startDeg: B1, sweepDeg: 180 - 2 * B1 },
];
const P = compilePath(peanut, true)!;
const sTop = (P.starts[1]![0] + P.starts[2]![0]) / 2, half = P.total[0] / 2;
const spec = (roller: number): CamLobeSpec => ({ path: peanut, closed: true, roller, side: "left" });

// The body is the inside of the pitch curve offset by ρ. At the waist the roller centre (0, H) sees
// the far waist's profile, a concave arc of radius RW + ρ about (0, −K), at distance
// (H + K) − (RW + ρ) = 2H − ρ. So the roller reaches the other lobe exactly when ρ = H, and cuts
// into it when ρ > H. With the roller centre on the top waist arc at angle ψ from its lowest
// point, c = (0, K) + RW(sin ψ, −cos ψ), it overlaps while |c − (0, −K)| < RW + 2ρ:
//   cos ψ* = (RW² + 4K² − (RW + 2ρ)²) / (4·K·RW),  and the follower ray meets c at cam angle
//   θ* = atan2(RW sin ψ*, K − RW cos ψ*) from the waist.
const thetaStar = (rho: number) => {
  const psi = Math.acos((RW * RW + 4 * K * K - (RW + 2 * rho) ** 2) / (4 * K * RW));
  return (Math.atan2(RW * Math.sin(psi), K - RW * Math.cos(psi)) * 180) / Math.PI;
};

// The cam turns about the origin; a radial roller follower slides on the +y ray (as B3 in chain-path).
// At cam angle θ the ray sits at 90° − θ in the cam's frame, so the bottom waist meets it at θ = 180°.
const camChain = (pitch: PathPiece[]): PlanarChain => ({
  ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "cam" }, { id: "follower" }],
  joints: [
    { id: "spin", kind: "R", a: "frame", b: "cam", at: { a: [0, 0], b: [0, 0] } },
    { id: "guide", kind: "P", a: "frame", b: "follower", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0] },
    { id: "roll", kind: "C", a: "cam", b: "follower", closed: true, closure: "form", point: [0, 0], path: pitch },
  ],
});
const run = (maxStep: number) => {
  const ch = camChain(peanut);
  const p = certifyChain(ch, { from: 30, to: 390, start: { cam: { x: 0, y: 0, deg: 30 }, follower: { x: 0, y: 10, deg: 0 } }, maxStep });
  return { ch, p, segs: camLobeSegments(ch, "roll", p.segments)! };
};

describe("cam second lobe: the roller touches the cam only at its declared contact", () => {
  it("peanut waist, closed form: clear below ρ = H, a possible touch at H, an overlap of the far lobe above", () => {
    expect(checkCamLobeAt(spec(H - 0.01), [sTop, sTop])).toMatchObject({ state: "clear" });
    expect(checkCamLobeAt(spec(H), [sTop, sTop])).toMatchObject({ state: "unresolved", reason: "second-touch-possible" });
    const over = checkCamLobeAt(spec(H + 0.01), [sTop, sTop]);
    expect(over).toMatchObject({ state: "overlap", wall: 0 });
    if (typeof over === "string" || over.state !== "overlap") throw new Error();
    // The lobe it cuts is the bottom waist, half a turn round the curve (it touches there first).
    expect(Math.abs((over.t[0] + over.t[1]) / 2 - (sTop + half))).toBeLessThan(0.5);
  });

  it("a small roller (ρ = 5) runs a whole turn clear, on a proof the witness checker accepts", () => {
    const { ch, p, segs } = run(2);
    expect(p.state).toBe("certified");
    expect(checkChainWitness(ch, { from: 30, to: 390 }, p.segments)).toMatchObject({ ok: true, to: 390 });
    expect(checkCamLobe(spec(5), segs)).toMatchObject({ state: "clear", from: 30, to: 390, segments: p.segments.length });
  });

  it("a big roller (ρ = 9.2 > H) is Blocked, and the bracket holds the closed-form first touch 180° − θ*", () => {
    const { p, segs } = run(0.25);
    expect(p.state).toBe("certified");
    const first = 180 - thetaStar(9.2); // 167.3748…
    const v = checkCamLobe(spec(9.2), segs);
    expect(v.state).toBe("blocked");
    if (v.state !== "blocked") throw new Error();
    expect(v.bracket[0]).toBeLessThanOrEqual(first);
    expect(v.bracket[1]).toBeGreaterThanOrEqual(first);
    expect(v.bracket[1] - v.bracket[0]).toBeLessThanOrEqual(0.25 + 1e-9);
    // The lobe it cuts is the top waist's profile.
    expect(v.lobe[0]).toBeGreaterThanOrEqual(P.starts[1]![0]);
    expect(v.lobe[1]).toBeLessThanOrEqual(P.starts[2]![1]);
  });

  it("a roller exactly H is Not proven where it grazes the far lobe (θ = 180°), never Blocked", () => {
    const { segs } = run(1);
    const v = checkCamLobe(spec(H), segs);
    expect(v).toMatchObject({ state: "not-proven", reason: "second-touch-possible" });
    if (v.state !== "not-proven") throw new Error();
    expect(v.at![0]).toBeLessThanOrEqual(180);
    expect(v.at![1]).toBeGreaterThanOrEqual(180);
  });

  it("undercut: on a pitch circle of radius 15 a roller over 15 folds the profile back on itself", () => {
    // Inside profile: a circle of radius 15 − ρ. Roller at angle 0, profile at angle Δ:
    // h − ρ² = 2·15·(15 − ρ)(1 − cos Δ), positive for ρ < 15, zero at 15, negative above.
    const circle: PathPiece[] = [{ kind: "arc", center: [0, 4], radius: 15, startDeg: -90, sweepDeg: 360 }];
    const at = (roller: number) => checkCamLobeAt({ path: circle, closed: true, roller, side: "left" }, [10, 10.2]);
    expect(at(14)).toMatchObject({ state: "clear" });
    expect(at(15)).toMatchObject({ state: "unresolved" });
    expect(at(16)).toMatchObject({ state: "overlap" });
    // A groove (both walls) of a 5 mm roller on the same circle: radii 10 and 20, clear.
    expect(checkCamLobeAt({ path: circle, closed: true, roller: 5, side: "both" }, [0, 30])).toMatchObject({ state: "clear" });
  });

  it("refuses bad input: a kinked pitch curve, a non-positive roller, a joint with play", () => {
    const kinked: PathPiece[] = [{ kind: "line", from: [0, 0], to: [10, 0] }, { kind: "line", from: [10, 0], to: [10, 10] }];
    expect(checkCamLobe({ path: kinked, roller: 1, side: "left" }, [{ from: 0, to: 1, s: [1, 2] }])).toMatchObject({ state: "not-proven", reason: "bad-input" });
    expect(checkCamLobe({ ...spec(0), roller: 0 }, [{ from: 0, to: 1, s: [1, 2] }])).toMatchObject({ state: "not-proven", reason: "bad-input" });
    const ch = camChain(peanut), loose: PlanarChain = { ...ch, joints: ch.joints.map((j) => (j.kind === "C" ? { ...j, play: 0.1 } : j)) };
    expect(camLobeSegments(loose, "roll", [])).toBeNull();
  });
});
