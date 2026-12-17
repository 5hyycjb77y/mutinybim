/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, fleetAngles, fleetZ, type ChainDrum, type PlanarChain } from "../src/geometry/chain";

// A winch (synthetic): barrel 300, rope 12, 30 turns a layer (a 360 mm barrel), 3 layers, half a turn on
// at the start. Its rope runs to a lead sheave (radius 150) `span` away in the plane, groove centred on the
// barrel (axial 180), and on to a guided hook. Over one layer the rope's centre walks flange to flange, so
// by hand the largest fleet angle is atan(((N − 1)·d/2) / run) = atan(174 / run), the run between
// span − ρmax − rs (ρmax = 156 + 2·12 = 180, so span − 330) and span.
const H = 150000, Y0 = 20000;
const drum = (span: number, limit = 1.5): ChainDrum => ({ diameter: 300, rope: 12, turnsPerLayer: 30, layers: 3, wound: 0.5, fleet: { at: [span, H], radius: 150, axial: 180, limit } });
function winch(span: number, limit = 1.5): PlanarChain {
  return {
    ground: "frame", driver: "winch",
    links: [{ id: "frame" }, { id: "drum" }, { id: "hook" }],
    joints: [
      { id: "winch", kind: "R", a: "frame", b: "drum", at: { a: [0, H], b: [0, 0] } },
      { id: "lift", kind: "P", a: "frame", b: "hook", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0, max: H - 2000 } },
    ],
    legs: [{ id: "rope", a: "frame", at: [0, H], b: "hook", to: [0, 0] }],
    couplings: [{ id: "wind", terms: [{ joint: "rope", ratio: 1 }, { joint: "winch", ratio: 1, drum: drum(span, limit) }], offset: H - Y0 + 2 * Math.PI * 0.5 * 156,
      force: { carries: "pull", on: "lift", maxAccelG: 0.1 } }],
  };
}
const start = { drum: { x: 0, y: H, deg: 0 }, hook: { x: 0, y: Y0, deg: 0 } };
const deg = (x: number) => (x * 180) / Math.PI;
const near = (z: readonly [number, number], w: [number, number]) => { expect(z[0]).toBeCloseTo(w[0], 9); expect(z[1]).toBeCloseTo(w[1], 9); };
const D = { D: [300, 300] as const, d: [12, 12] as const, N: [30, 30] as const, layers: 3 };

describe("a winch drum's fleet angle to its lead sheave", () => {
  it("the rope's place on the barrel: a helix of pitch d that reverses at the flanges", () => {
    near(fleetZ(D, [15, 15]), [174, 186]); // layer 0, 15 turns: 180 ± d/2
    near(fleetZ(D, [45, 45]), [174, 186]); // layer 1 runs back: (30 − 15)·12
    near(fleetZ(D, [29.5, 30.5]), [348, 354]); // at the far flange, both layers, kept inside d/2
    near(fleetZ(D, [0, 0.25]), [6, 9]);
  });

  it("sheave 8 m off: one full layer stays within 1.5°; the enclosure holds atan(174/run) and is met", () => {
    const ch = winch(8000), p = certifyChain(ch, { from: 0, to: 10800, start });
    expect(p.state).toBe("certified");
    const [row] = fleetAngles(ch, p.segments)!;
    expect(row).toMatchObject({ id: "wind", joint: "winch", limit: 1.5 });
    // By hand: atan(174/8000) = 1.2460°, atan(174/7670) = 1.2996°.
    expect(row!.angle[0]).toBeLessThanOrEqual(deg(Math.atan(174 / 8000)));
    expect(row!.angle[1]).toBeGreaterThanOrEqual(deg(Math.atan(174 / 7670)));
    expect(row!.angle[1]).toBeLessThan(deg(Math.atan(174 / 7670)) + 1e-9);
    expect(row!.angle[0]).toBeGreaterThan(deg(Math.atan(168 / 8000))); // the near flange's turn, within d/2
  });

  it("as a move: 8 m is met, 4 m is short (2.49°–2.72°), 6.8 m straddles 1.5° and is not proven; the limit is in the assumption", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const row = (span: number) => {
      const a = checkChainMove(model, { kind: "chain", chain: winch(span), frame: { originMm: [0, 0, 0], plane: "xz" }, links: {}, from: 0, to: 10800, start }, []);
      expect(a.state).toBe("clear");
      expect(a.proof.assumes.find((x) => x.id === "rope-fleet-angle")?.statement).toContain("1.5° for wind on winch");
      return a.proof.requirements.find((r) => r.id === "fleet-wind")!;
    };
    expect(row(8000).status).toBe("met");
    const short = row(4000);
    expect(short.status).toBe("short");
    expect(1.5 - short.achieved[1]).toBeLessThanOrEqual(deg(Math.atan(174 / 4000)));
    expect(1.5 - short.achieved[1]).toBeGreaterThan(deg(Math.atan(168 / 4000)));
    expect(1.5 - short.achieved[0]).toBeGreaterThanOrEqual(deg(Math.atan(174 / 3670)));
    expect(row(6800).status).toBe("not_proven");
  });

  it("refuses a fleet limit of 0°", () => {
    const zero = winch(8000, 0);
    expect(certifyChain(zero, { from: 0, to: 360, start })).toMatchObject({ state: "not-proven" });
    expect(fleetAngles(zero, [])).toBeNull();
  });
});
