/** @jest-environment node */
import { certifyChain, fleetAngles, type PlanarChain } from "../src/geometry/chain";
import { checkFleetRows } from "../src/geometry/chain-witness";

// The winch of chain-fleet.test.ts (synthetic): barrel 300, rope 12, 30 turns a layer, 3 layers, half a turn on; its lead
// sheave (r 150) `span` off in the plane, groove centred (axial 180). Half a layer from the flange: by hand the largest fleet angle lies
// between atan(168/span) and atan(174/(span − 330)) (the rope starts within d/2 of the flange).
const H = 150000, Y0 = 20000;
function winch(span: number, limit = 1.5): PlanarChain {
  return {
    ground: "frame", driver: "winch",
    links: [{ id: "frame" }, { id: "drum" }, { id: "hook" }],
    joints: [
      { id: "winch", kind: "R", a: "frame", b: "drum", at: { a: [0, H], b: [0, 0] } },
      { id: "lift", kind: "P", a: "frame", b: "hook", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0, max: H - 2000 } },
    ],
    legs: [{ id: "rope", a: "frame", at: [0, H], b: "hook", to: [0, 0] }],
    couplings: [{ id: "wind", terms: [{ joint: "rope", ratio: 1 }, { joint: "winch", ratio: 1, drum: { diameter: 300, rope: 12, turnsPerLayer: 30, layers: 3, wound: 0.5,
      fleet: { at: [span, H], radius: 150, axial: 180, limit } } }], offset: H - Y0 + 2 * Math.PI * 0.5 * 156, force: { carries: "pull", on: "lift", maxAccelG: 0.1 } }],
  };
}
const start = { drum: { x: 0, y: H, deg: 0 }, hook: { x: 0, y: Y0, deg: 0 } };
const deg = (x: number) => (x * 180) / Math.PI;

describe("the checker restates a drum's fleet-angle row", () => {
  it("accepts the solver's rows at 8 m and 4 m, its own enclosure inside theirs and holding the hand bounds", () => {
    for (const span of [8000, 4000]) {
      const ch = winch(span), p = certifyChain(ch, { from: 0, to: 5400, start }), rows = fleetAngles(ch, p.segments)!;
      const v = checkFleetRows(ch, { from: 0, to: 5400 }, p.segments, rows);
      expect(v.ok).toBe(true);
      if (!v.ok) return;
      const [own] = v.rows;
      expect(own!.angle[0]).toBeLessThanOrEqual(deg(Math.atan(174 / span)));
      expect(own!.angle[1]).toBeGreaterThanOrEqual(deg(Math.atan(174 / (span - 330))));
      expect(own!.angle[1]).toBeLessThanOrEqual(rows[0]!.angle[1]);
      expect(own!.angle[1]).toBeGreaterThan(rows[0]!.angle[1] - 1e-9);
    }
  });

  it("refuses a forged row: 4 m claimed within 1.5°, a narrower enclosure, another limit, a dropped row, a replay on a tampered drum", () => {
    const ch = winch(4000), p = certifyChain(ch, { from: 0, to: 5400, start }), [row] = fleetAngles(ch, p.segments)!;
    const run = { from: 0, to: 5400 };
    expect(checkFleetRows(ch, run, p.segments, [{ ...row!, angle: [1.2, 1.45] }])).toMatchObject({ ok: false, reason: "fleet", row: "wind" });
    expect(checkFleetRows(ch, run, p.segments, [{ ...row!, angle: [row!.angle[0], row!.angle[1] - 1e-6] }])).toMatchObject({ ok: false, reason: "fleet" });
    expect(checkFleetRows(ch, run, p.segments, [{ ...row!, angle: [row!.angle[0] + 1e-6, row!.angle[1]] }])).toMatchObject({ ok: false, reason: "fleet" });
    expect(checkFleetRows(ch, run, p.segments, [{ ...row!, limit: 3 }])).toMatchObject({ ok: false, reason: "fleet" });
    expect(checkFleetRows(ch, run, p.segments, [])).toMatchObject({ ok: false, reason: "fleet" });
    // The 4 m rows against the drum declared with its sheave at 8 m: their lower bound (2.49°) is more than 8 m allows, a false 'short'…
    expect(checkFleetRows(winch(8000), run, p.segments, [row!])).toMatchObject({ ok: false, reason: "fleet" });
    // …a claim wider on both sides still stands…
    expect(checkFleetRows(winch(8000), run, p.segments, [{ ...row!, angle: [0, row!.angle[1]] }])).toMatchObject({ ok: true });
    // …and the 8 m rows against the 4 m drum claim too little.
    const p8 = certifyChain(winch(8000), { from: 0, to: 5400, start });
    expect(checkFleetRows(ch, run, p8.segments, fleetAngles(winch(8000), p8.segments)!)).toMatchObject({ ok: false, reason: "fleet" });
    // Segments the chain checker refuses are refused first.
    expect(checkFleetRows(ch, { from: 0, to: 5400 }, p.segments.slice(1), [row!])).toMatchObject({ ok: false, reason: "start" });
  });
});
