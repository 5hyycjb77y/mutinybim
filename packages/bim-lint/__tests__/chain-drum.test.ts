/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, type ChainDrum, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// A construction hoist (synthetic): a winch drum at the mast head (0, H) winds the rope, which hangs
// straight down to a guided hook on a vertical slide. Barrel 400, rope 20, 8 turns a layer, flanges for
// 4 layers (32 turns), 2 turns on the drum at the start. The rope leaves the drum straight down, so the hanging
// length is H − y whatever the layer, and the hook rises by the rope wound on:
//   L(n) = 2π·(N·(k·(D + d)/2 + d·k(k − 1)/2) + (n − k·N)·((D + d)/2 + k·d)),  k = ⌊n/N⌋.
const H = 150000, Y0 = 20000;
const DRUM: ChainDrum = { diameter: 400, rope: 20, turnsPerLayer: 8, layers: 4, wound: 2 };
function wound(n: number, N = 8, D = 400, d = 20): number {
  const k = Math.floor(n / N);
  return 2 * Math.PI * (N * (k * (D + d) / 2 + d * k * (k - 1) / 2) + (n - k * N) * ((D + d) / 2 + k * d));
}
const hookAt = (deg: number, N = 8) => Y0 + wound(2 + deg / 360, N) - wound(2, N);

function hoist(drum: ChainDrum = DRUM): PlanarChain {
  return {
    ground: "mast", driver: "winch",
    links: [{ id: "mast" }, { id: "drum" }, { id: "hook" }],
    joints: [
      { id: "winch", kind: "R", a: "mast", b: "drum", at: { a: [0, H], b: [0, 0] } },
      { id: "lift", kind: "P", a: "mast", b: "hook", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0, max: H - 2000 } },
    ],
    legs: [{ id: "rope", a: "mast", at: [0, H], b: "hook", to: [0, 0] }],
    couplings: [{ id: "wind", terms: [{ joint: "rope", ratio: 1 }, { joint: "winch", ratio: 1, drum }], offset: H - Y0 + wound(2),
      force: { carries: "pull", on: "lift", maxAccelG: 0.1 } }],
  };
}
const start = { drum: { x: 0, y: H, deg: 0 }, hook: { x: 0, y: Y0, deg: 0 } };
// u: drum (0..2), hook (3..5).
const hookY = (seg: { end: readonly (readonly [number, number])[] }) => seg.end[4]!;

describe("a hoist drum that fills layer by layer: rope wound is one arc per layer", () => {
  it("20 turns (2 → 22, through layers 0, 1 and 2): every segment's end holds the closed form; the checker agrees", () => {
    const ch = hoist(), p = certifyChain(ch, { from: 0, to: 7200, start });
    expect(p.state).toBe("certified");
    for (const seg of p.segments) {
      const y = hookY(seg), want = hookAt(seg.to);
      expect(y[0]).toBeLessThanOrEqual(want);
      expect(y[1]).toBeGreaterThanOrEqual(want);
      expect(y[1] - y[0]).toBeLessThan(1e-5);
    }
    // By hand: 2π·(8·210 + 8·230 + 6·250) − 2π·2·210 = 2π·4600 = 28902.7 mm up.
    expect(hookAt(7200) - Y0).toBeCloseTo(2 * Math.PI * 4600, 6);
    expect(checkChainWitness(ch, { from: 0, to: 7200 }, p.segments)).toMatchObject({ ok: true, to: 7200 });
  });

  it("the hook speeds up as the layers stack: 250/210 = 1.19 times faster on layer 2 than on layer 0", () => {
    const p = certifyChain(hoist(), { from: 0, to: 7200, start, maxStep: 360 });
    expect(p.state).toBe("certified");
    const rise = (a: number) => {
      const s0 = p.segments.find((s) => s.to === a)!, s1 = p.segments.find((s) => s.to === a + 360)!;
      return [hookY(s1)[0] - hookY(s0)[1], hookY(s1)[1] - hookY(s0)[0]] as const;
    };
    const layer0 = rise(360), layer2 = rise(6840);
    expect(layer0[0]).toBeLessThanOrEqual(2 * Math.PI * 210);
    expect(layer0[1]).toBeGreaterThanOrEqual(2 * Math.PI * 210);
    expect(layer2[0]).toBeLessThanOrEqual(2 * Math.PI * 250);
    expect(layer2[1]).toBeGreaterThanOrEqual(2 * Math.PI * 250);
    expect(layer2[0] / layer0[1]).toBeGreaterThan(1.19);
  });

  it("winding on past 4 full layers (n would reach 35) is Not proven wrap-drum-overfull, stopping just short of n = 32", () => {
    const p = certifyChain(hoist(), { from: 0, to: 12000, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-drum-overfull" });
    if (p.state !== "not-proven") return;
    // n = 32 at θ = 30·360 = 10800.
    expect(p.certifiedTo).toBeLessThanOrEqual(10800);
    expect(p.certifiedTo).toBeGreaterThan(10700);
    expect(p.detail).toContain("over-full");
  });

  it("paying out past the anchor (2 turns, then 1000° back) is Not proven wrap-drum-empty, short of −720", () => {
    const p = certifyChain(hoist(), { from: 0, to: -1000, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-drum-empty" });
    if (p.state !== "not-proven") return;
    expect(p.certifiedTo).toBeGreaterThanOrEqual(-720);
    expect(p.certifiedTo).toBeLessThan(-710);
  });

  it("turns per layer declared as [7.5, 8]: the hook's end band holds both closed forms, and no wider than their gap", () => {
    const ch = hoist({ ...DRUM, turnsPerLayer: [7.5, 8] }), p = certifyChain(ch, { from: 0, to: 7200, start });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(ch, { from: 0, to: 7200 }, p.segments)).toMatchObject({ ok: true });
    // The exact 8-turn proof can't stand for the band: its thin enclosures part once 7.5 turns a layer climbs sooner.
    expect(checkChainWitness(ch, { from: 0, to: 7200 }, certifyChain(hoist(), { from: 0, to: 7200, start }).segments)).toMatchObject({ ok: false });
    const y = hookY(p.segments.at(-1)!), lo = hookAt(7200, 8), hi = hookAt(7200, 7.5);
    // Fewer turns a layer climb sooner: 2π·(7.5·210 + 7.5·230 + 7·250) = 2π·5050 wound against 2π·5020.
    expect(hi - lo).toBeCloseTo(2 * Math.PI * 30, 6);
    expect(y[0]).toBeLessThanOrEqual(lo);
    expect(y[1]).toBeGreaterThanOrEqual(hi);
    expect(y[1] - y[0]).toBeLessThan(hi - lo + 1);
  });

  it("the checker restates the drum: a proof replayed on a 2-layer drum is 'drum', on a 401 barrel or a plain gear it fails", () => {
    const p = certifyChain(hoist(), { from: 0, to: 7200, start });
    expect(checkChainWitness(hoist({ ...DRUM, layers: 2 }), { from: 0, to: 7200 }, p.segments)).toMatchObject({ ok: false, reason: "drum" });
    expect(checkChainWitness(hoist({ ...DRUM, diameter: 401 }), { from: 0, to: 7200 }, p.segments)).toMatchObject({ ok: false });
    const geared: PlanarChain = { ...hoist(), couplings: [{ ...hoist().couplings![0]!, terms: [{ joint: "rope", ratio: 1 }, { joint: "winch", ratio: (210 * Math.PI) / 180 }] }] };
    expect(checkChainWitness(geared, { from: 0, to: 7200 }, p.segments)).toMatchObject({ ok: false });
  });

  it("refuses a drum it cannot read: on a slide, no layers, a zero rope, wound below 0", () => {
    const refused = (ch: PlanarChain) => {
      expect(certifyChain(ch, { from: 0, to: 360, start })).toMatchObject({ state: "not-proven", certifiedTo: 0, segments: [] });
      expect(checkChainWitness(ch, { from: 0, to: 360 }, [])).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    };
    refused(hoist({ ...DRUM, layers: 0 }));
    refused(hoist({ ...DRUM, layers: 2.5 }));
    refused(hoist({ ...DRUM, rope: 0 }));
    refused(hoist({ ...DRUM, wound: -1 }));
    const base = hoist();
    refused({ ...base, couplings: [{ ...base.couplings![0]!, terms: [{ joint: "lift", ratio: 1, drum: DRUM }, { joint: "rope", ratio: 1 }] }] });
  });

  it("as a move: the drum's layering is a listed assumption, and an over-full drum is the move's reason", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const spec = (to: number) => ({ kind: "chain" as const, chain: hoist(), frame: { originMm: [0, 0, 0] as [number, number, number], plane: "xz" as const }, links: {}, from: 0, to, start });
    const ok = checkChainMove(model, spec(7200), []);
    expect(ok.state).toBe("clear");
    expect(ok.proof.assumes.map((a) => a.id)).toContain("rope-drum-neat-layers");
    const full = checkChainMove(model, spec(12000), []);
    expect(full.state).toBe("not-proven");
    expect(full.proof.reasons.map((r) => r.reason)).toContain("wrap-drum-overfull");
  });
});
