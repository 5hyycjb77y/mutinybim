/** @jest-environment node */
import { certifyChain, screwSelfLocking, type ChainJoint, type ChainProof, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// The H joint: a lead screw. The nut slides along the screw's axis (a line in the plane) and its
// travel is lead·ψ/360 + lash, ψ the screw's angle in degrees, one more unknown. Synthetic
// mechanisms; every expected value is a closed form.

const done = (p: ChainProof) => { if (p.state !== "certified") throw new Error(`${p.state}: ${"detail" in p ? p.detail : ""}`); return p; };
const last = (p: ChainProof) => p.segments.at(-1)!;
const contains = (iv: readonly [number, number], x: number, tol = 1e-9) => iv[0] - tol <= x && x <= iv[1] + tol;

/** A bench vice: the jaw rides a screw of lead `lead` fixed in the body. */
const vice = (lead: number | [number, number], lash?: number | [number, number], stops?: { min?: number; max?: number }): PlanarChain => ({
  ground: "body", driver: "screw",
  links: [{ id: "body" }, { id: "jaw", corners: [[0, 0], [0, 80], [20, 80], [20, 0]] }],
  joints: [{ id: "screw", kind: "H", a: "body", b: "jaw", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0], lead,
    ...(lash !== undefined ? { lash } : {}), ...(stops ? { stops } : {}) }],
});
const viceStart = { jaw: { x: 0, y: 0, deg: 0 } };

/**
 * A one-stage scissor lift wound by a screw. Arm A pins to the ground at the origin and its top
 * rolls under the platform; arm B pins to a foot that the screw drives along the ground, and its
 * top pins to the platform. Arms of length ℓ cross at their middles. With the foot at d,
 * the platform rides at h = √(ℓ² − d²). The screw starts the foot at d0 and pulls it in by
 * lead·ψ/360: h(ψ) = √(ℓ² − (d0 − lead·ψ/360)²).
 */
const ELL = 1000, D0 = 900, LEAD = 5;
const height = (psi: number, lead = LEAD, e = 0) => Math.sqrt(ELL * ELL - (D0 - (lead * psi) / 360 - e) ** 2);
function lift(screw: Partial<Extract<ChainJoint, { kind: "H" }>> = {}, driver = "screw"): PlanarChain {
  return {
    ground: "ground", driver,
    links: [{ id: "ground" }, { id: "armA" }, { id: "armB" }, { id: "foot" }, { id: "platform", corners: [[-100, 0], [1100, 0], [1100, 40], [-100, 40]] }, { id: "roller" }],
    joints: [
      { id: "base", kind: "R", a: "ground", b: "armA", at: { a: [0, 0], b: [0, 0] } },
      { id: "screw", kind: "H", a: "ground", b: "foot", line: { at: [D0, 0], dir: [-1, 0] }, point: [0, 0], lead: LEAD, ...screw },
      { id: "heel", kind: "R", a: "foot", b: "armB", at: { a: [0, 0], b: [0, 0] } },
      { id: "mid", kind: "R", a: "armA", b: "armB", at: { a: [ELL / 2, 0], b: [ELL / 2, 0] } },
      { id: "top", kind: "R", a: "armB", b: "platform", at: { a: [ELL, 0], b: [0, 0] } },
      { id: "toe", kind: "R", a: "armA", b: "roller", at: { a: [ELL, 0], b: [0, 0] } },
      { id: "track", kind: "P", a: "platform", b: "roller", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
    ],
  };
}
function liftStart(psi = 0) {
  const d = D0 - (LEAD * psi) / 360, h = Math.sqrt(ELL * ELL - d * d), a = (Math.atan2(h, d) * 180) / Math.PI;
  return { armA: { x: 0, y: 0, deg: a }, foot: { x: d, y: 0, deg: 0 }, armB: { x: d, y: 0, deg: 180 - a }, platform: { x: 0, y: h, deg: 0 }, roller: { x: d, y: h, deg: 0 } };
}

describe("H, the screw joint", () => {
  it("a vice: ten turns of a 2 mm lead move the jaw 20 mm, and the checker agrees", () => {
    const ch = vice(2), p = done(certifyChain(ch, { from: 0, to: 3600, start: viceStart }));
    expect(contains(last(p).joints.screw!, 3600)).toBe(true);
    expect(contains(last(p).poses.jaw!.x, 20)).toBe(true);
    for (const s of p.segments) expect(contains(s.poses.jaw!.x, (2 * s.to) / 360, 1e-6)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 3600 }, p.segments)).toMatchObject({ ok: true, to: 3600 });
  });

  it("lash is a band: with 0.1 mm of lash every enclosure holds the jaw anywhere within ±0.05 mm", () => {
    const ch = vice(2, 0.1), p = done(certifyChain(ch, { from: 0, to: 720, start: viceStart }));
    const x = last(p).poses.jaw!.x;
    expect(contains(x, 4 - 0.05, 0)).toBe(true);
    expect(contains(x, 4 + 0.05, 0)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 720 }, p.segments)).toMatchObject({ ok: true });
  });

  it("the checker refuses a proof made with another lead, or without the declared lash", () => {
    const p = done(certifyChain(vice(2), { from: 0, to: 3600, start: viceStart }));
    expect(checkChainWitness(vice(2.01), { from: 0, to: 3600 }, p.segments)).toMatchObject({ ok: false });
    expect(checkChainWitness(vice(2, 0.1), { from: 0, to: 3600 }, p.segments)).toMatchObject({ ok: false });
    expect(checkChainWitness(vice([1.99, 2.01]), { from: 0, to: 3600 }, p.segments)).toMatchObject({ ok: false });
  });

  it("a lead tolerance: [1.98, 2.02] mm over ten turns holds the jaw anywhere in [19.8, 20.2]", () => {
    const ch = vice([1.98, 2.02]), p = done(certifyChain(ch, { from: 0, to: 3600, start: viceStart }));
    const x = last(p).poses.jaw!.x;
    expect(contains(x, 19.8, 0) && contains(x, 20.2, 0)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 3600 }, p.segments)).toMatchObject({ ok: true });
  });

  it("stops in turns: a screw stopped at 7.5 turns halts there, and the checker accepts the prefix", () => {
    const ch = vice(2, undefined, { max: 2700 }), p = certifyChain(ch, { from: 0, to: 3600, start: viceStart });
    expect(p).toMatchObject({ state: "not-proven", reason: "end-stop" });
    if (p.state !== "not-proven") throw new Error();
    expect(p.certifiedTo).toBeLessThanOrEqual(2700);
    expect(p.certifiedTo).toBeGreaterThan(2699);
    expect(checkChainWitness(ch, { from: 0, to: 3600 }, p.segments)).toMatchObject({ ok: true });
  });

  it("a scissor lift: 120 turns of a 5 mm lead raise the platform to √(ℓ² − 300²)", () => {
    const ch = lift(), p = done(certifyChain(ch, { from: 0, to: 43200, start: liftStart(), maxStep: 3600 }));
    expect(contains(last(p).poses.platform!.y, height(43200), 1e-6)).toBe(true);
    for (const s of p.segments) expect(contains(s.poses.platform!.y, height(s.to), 1e-6)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 43200 }, p.segments)).toMatchObject({ ok: true, to: 43200 });
  });

  it("the lift with 0.4 mm of lash: the platform's enclosure holds both ends of the lash", () => {
    const ch = lift({ lash: 0.4 }), p = done(certifyChain(ch, { from: 0, to: 7200, start: liftStart(), maxStep: 1800 }));
    const y = last(p).poses.platform!.y;
    expect(contains(y, height(7200, LEAD, -0.2), 0) && contains(y, height(7200, LEAD, 0.2), 0)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 7200 }, p.segments)).toMatchObject({ ok: true });
  });

  it("how many turns to raise the arms to 60°? Driven by the arm, ψ reads 360·(d0 − ℓ·cos 60°)/lead = 80 turns", () => {
    const a0 = (Math.atan2(height(0), D0) * 180) / Math.PI;
    const ch = lift({}, "base"), p = done(certifyChain(ch, { from: a0, to: 60, start: liftStart() }));
    expect(contains(last(p).joints.screw!, (360 * (D0 - ELL * 0.5)) / LEAD, 1e-6)).toBe(true);
    expect(checkChainWitness(ch, { from: a0, to: 60 }, p.segments)).toMatchObject({ ok: true });
  });

  it("the same lift written the old way, a spinning screw link and a coupling, agrees with H in far fewer segments", () => {
    // The old link's in-plane angle sweeps 2π a turn, so its boxes need ~7° steps; ψ is a plain unknown.
    // A quarter turn is enough to show it (the whole turn took most of this suite's time).
    const h = lift();
    const old: PlanarChain = { ...h, driver: "spin",
      links: [...h.links, { id: "screwLink" }],
      joints: [...h.joints.map((j) => (j.id === "screw" ? { id: "nut", kind: "P" as const, a: "ground", b: "foot", line: { at: [D0, 0] as const, dir: [-1, 0] as const }, point: [0, 0] as const } : j)),
        { id: "spin", kind: "R", a: "ground", b: "screwLink", at: { a: [D0 + 200, -100], b: [0, 0] } }],
      couplings: [{ id: "thread", terms: [{ joint: "nut", ratio: 1 }, { joint: "spin", ratio: -LEAD / 360 }] }] };
    const a = done(certifyChain(h, { from: 0, to: 90, start: liftStart() }));
    const b = done(certifyChain(old, { from: 0, to: 90, start: { ...liftStart(), screwLink: { x: D0 + 200, y: -100, deg: 0 } } }));
    expect(contains(last(a).poses.platform!.y, height(90), 1e-6) && contains(last(b).poses.platform!.y, height(90), 1e-6)).toBe(true);
    expect(a.segments.length * 10).toBeLessThan(b.segments.length);
    expect(checkChainWitness(old, { from: 0, to: 90 }, b.segments)).toMatchObject({ ok: true });
  });

  it("self-locking is a declared assumption from lead, friction and flank, never a proof", () => {
    const acme = { id: "s", kind: "H" as const, a: "g", b: "n", line: { at: [0, 0] as const, dir: [1, 0] as const }, point: [0, 0] as const };
    // Acme, mean diameter 20, lead 4, μ 0.15, flank 14.5°: tan λ = 4/(20π) = 0.0637 < 0.15/cos 14.5° → μ needed 0.0617.
    const lock = screwSelfLocking({ ...acme, lead: 4, thread: { meanDia: 20, mu: 0.15, flankDeg: 14.5 } })!;
    expect(lock.verdict).toBe("locks");
    expect(Math.abs(lock.muNeeded[1] - (4 / (20 * Math.PI)) * Math.cos((14.5 * Math.PI) / 180))).toBeLessThan(1e-12);
    // A ball screw, lead 10 on 20, μ 0.005: backdrives.
    expect(screwSelfLocking({ ...acme, lead: 10, thread: { meanDia: 20, mu: 0.005 } })!.verdict).toBe("backdrives");
    // Friction declared as a band straddling the need: depends.
    expect(screwSelfLocking({ ...acme, lead: 4, thread: { meanDia: 20, mu: [0.03, 0.1], flankDeg: 14.5 } })!.verdict).toBe("depends");
    expect(screwSelfLocking({ ...acme, lead: 4 })).toBeNull();
  });

  it("malformed screws are refused: a zero lead, a negative lash", () => {
    expect(certifyChain(vice(0), { from: 0, to: 360, start: viceStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(certifyChain(vice(2, -1), { from: 0, to: 360, start: viceStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(checkChainWitness(vice(0), { from: 0, to: 360 }, [])).toMatchObject({ ok: false, reason: "bad-input" });
  });
});
