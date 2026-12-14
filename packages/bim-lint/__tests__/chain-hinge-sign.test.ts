/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// M057, synthetic: a uniform skylight leaf (length L 1200 mm, hinged at H = (0, 0), centre at L/2, radius
// of gyration about the hinge k = L/√3) is lifted by a rope from its tip to a winch (pitch radius 100) at
// A = (ax, h). The rope's tension comes from moments about the hinge: λ·Gφ = −m·g·(L/2·cos φ + k²·φ̈/g),
// so it pulls while L/2·cos φ > k²·α/g, i.e. cos φ > 2·L·α/(3·g), with g taken as 9780 mm/s².
const L = 1200, h = 1500, PR = 100, K = L / Math.sqrt(3);
const ropeLen = (phiDeg: number, ax: number) => { const p = (phiDeg * Math.PI) / 180; return Math.hypot(L * Math.cos(p) - ax, L * Math.sin(p) - h); };
const PHI0 = 10;
/** The winch angle (degrees) that lifts the leaf from PHI0 to φ: rope wound = 100·π·θ/180. */
const thetaAt = (phiDeg: number, ax = 0) => ((ropeLen(PHI0, ax) - ropeLen(phiDeg, ax)) * 180) / (Math.PI * PR);
/** By hand, for the rope to a point straight above the hinge: φ from the rope length. */
const phiAt = (theta: number) => { const l = ropeLen(PHI0, 0) - (PR * Math.PI * theta) / 180; return (Math.asin((L * L + h * h - l * l) / (2 * L * h)) * 180) / Math.PI; };
type Carry = "pull" | "push";
function skylight(carries: Carry = "pull", o: { ax?: number; alpha?: number; on?: string; gyration?: number; stops?: boolean } = {}): PlanarChain {
  const ax = o.ax ?? 0;
  return {
    ground: "curb", driver: "winch",
    links: [{ id: "curb" }, { id: "drum" }, { id: "leaf", corners: [[0, 0], [L, 0], [L, 60], [0, 60]] }],
    joints: [
      { id: "winch", kind: "R", a: "curb", b: "drum", at: { a: [ax, h], b: [0, 0] } },
      { id: "hinge", kind: "R", a: "curb", b: "leaf", at: { a: [0, 0], b: [0, 0] }, ...(o.stops === false ? {} : { stops: { min: 0, max: 135 } }) },
    ],
    legs: [{ id: "rope", a: "curb", at: [ax, h], b: "leaf", to: [L, 0] }],
    couplings: [{
      id: "lift", terms: [{ joint: "rope", ratio: 1 }, { joint: "winch", ratio: PR * Math.PI / 180 }], offset: ropeLen(PHI0, ax),
      force: { carries, on: o.on ?? "hinge", centre: [L / 2, 0], gyration: o.gyration ?? K, maxAngAccel: o.alpha ?? 2 },
    }],
  };
}
const start = (ax = 0) => ({ drum: { x: ax, y: h, deg: 0 }, leaf: { x: 0, y: 0, deg: PHI0 } });
const phiCut = (alpha: number) => (Math.acos((2 * L * alpha) / (3 * 9780)) * 180) / Math.PI;

describe("a skylight leaf on a rope: the rope's sign from moments about the hinge", () => {
  it("pulls from 10° to 70°: certified, the angle matches the closed form, the checker agrees", () => {
    const ch = skylight(), to = thetaAt(70), p = certifyChain(ch, { from: 0, to, start: start() });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!.end[5]!; // u: drum (0..2), leaf (3..5), φ in radians
    expect(phiAt(to)).toBeCloseTo(70, 9);
    expect(end[0] * 180 / Math.PI).toBeCloseTo(70, 6);
    expect(end[1] - end[0]).toBeLessThan(1e-6);
    expect(checkChainWitness(ch, { from: 0, to }, p.segments)).toMatchObject({ ok: true, to });
  });

  it("opened on toward vertical it halts just short of cos φ = 2Lα/(3g) (80.58° at α = 2 rad/s²), never past", () => {
    expect(phiCut(2)).toBeCloseTo(80.584, 3);
    const p = certifyChain(skylight(), { from: 0, to: thetaAt(88), start: start() });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
    if (p.state !== "not-proven") return;
    expect(p.detail).toContain("lift may not pull");
    const reached = phiAt(p.certifiedTo);
    expect(reached).toBeLessThan(phiCut(2));
    expect(reached).toBeGreaterThan(phiCut(2) - 0.01); // ran: 80.5834° against 80.5841°
    // A leaf that may turn faster (α = 6) loses the sign sooner: cos φ > 0.4908, φ < 60.6°.
    const fast = certifyChain(skylight("pull", { alpha: 6 }), { from: 0, to: thetaAt(70), start: start() });
    expect(fast.state === "not-proven" && fast.reason).toBe("wrap-sign-unproven");
    expect(fast.state === "not-proven" && phiAt(fast.certifiedTo)).toBeLessThan(phiCut(6));
    expect(fast.state === "not-proven" && phiAt(fast.certifiedTo)).toBeGreaterThan(phiCut(6) - 0.01);
  });

  it("a drawbridge whose winch sits behind the hinge: past vertical its weight goes over the hinge and the chain would go slack", () => {
    // Winch at (−800, 1500): the rope still shortens past 90° (to 118.1°), but there the leaf's weight
    // pulls it over the hinge away from the rope: λ < 0. With α = 0 the sign holds right up to 90°.
    const ax = -800, to = thetaAt(110, ax);
    const p = certifyChain(skylight("pull", { ax, alpha: 0 }), { from: 0, to, start: start(ax) });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
    if (p.state !== "not-proven") return;
    expect(p.detail).toContain("weight");
    const phi = p.segments.at(-1)!.end[5]![1] * 180 / Math.PI;
    expect(phi).toBeLessThan(90);
    expect(phi).toBeGreaterThan(89.99); // ran: 89.9989°
    const near = certifyChain(skylight("pull", { ax, alpha: 0 }), { from: 0, to: thetaAt(85, ax), start: start(ax) });
    expect(near.state).toBe("certified");
    expect(checkChainWitness(skylight("pull", { ax, alpha: 0 }), { from: 0, to: thetaAt(85, ax) }, near.segments)).toMatchObject({ ok: true });
  });

  it("declared a push chain, the same rig is Not proven at the start; the checker refuses the pull proof as a push", () => {
    expect(certifyChain(skylight("push"), { from: 0, to: thetaAt(70), start: start() })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven", certifiedTo: 0 });
    const p = certifyChain(skylight(), { from: 0, to: thetaAt(70), start: start() });
    expect(checkChainWitness(skylight("push"), { from: 0, to: thetaAt(70) }, p.segments)).toMatchObject({ ok: false, reason: "sign" });
    // The checker restates the moment from its own enclosure: a faster leaf fails the same segments.
    expect(checkChainWitness(skylight("pull", { alpha: 6 }), { from: 0, to: thetaAt(70) }, p.segments)).toMatchObject({ ok: false, reason: "sign" });
  });

  it("refuses a hinge it cannot load by gravity: driven, without a stop, a negative gyration", () => {
    const refused = (ch: PlanarChain) => {
      expect(certifyChain(ch, { from: 0, to: thetaAt(70), start: start() })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
      expect(checkChainWitness(ch, { from: 0, to: thetaAt(70) }, [])).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    };
    refused(skylight("pull", { on: "winch" }));
    refused(skylight("pull", { stops: false }));
    refused(skylight("pull", { gyration: -1 }));
  });

  it("as a move: an xz section lists the hinge-moment assumption, not the slide one", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const spec = { kind: "chain" as const, chain: skylight(), frame: { originMm: [0, 0, 0] as [number, number, number], plane: "xz" as const }, links: {}, from: 0, to: thetaAt(70), start: start() };
    const a = checkChainMove(model, spec, []);
    expect(a.state).toBe("clear");
    const ids = a.proof.assumes.map((x) => x.id);
    expect(ids).toContain("rope-force-sign-hinge-moment");
    expect(ids).not.toContain("rope-force-sign-gravity");
  });
});
