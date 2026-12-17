// SPDX-License-Identifier: Apache-2.0
// Planar readings (geometry/readings.ts) of two spatial-looking corpus rows: a ball check valve (a slide against a
// spring) and a faucet disc cartridge (a turn of two ceramic discs). Synthetic. The checker is readings-witness.ts.
// Each row against its closed form; met, short and not proven on each; tampers re-derived by the reader.
import {
  checkReadingMove, checkValve, faucetArea, faucetCartridge, faucetEdgePlay, FAUCET_DEFAULTS, lensArea, readingValue, VALVE_DEFAULTS, valveLift,
  valveThresholdPreload, type ReadingAnswer, type ReadingWitness,
} from "../src/geometry/readings";
import { checkReadingWitness, sealReading, type ReadingWitnessIn } from "../src/geometry/readings-witness";

const F = FAUCET_DEFAULTS, V = VALVE_DEFAULTS;
const read = (w: ReadingWitness) => checkReadingWitness(w as unknown as ReadingWitnessIn);
const row = (a: ReadingAnswer, id: string) => a.rows.find((r) => r.id === id)!;
const inside = (x: number, v: readonly [number, number] | null, slop = 0) => !!v && v[0] - slop <= x && x <= v[1] + slop;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** A tamper on a copy (through a flat view of its two parts), every digest re-sealed: only the content check can refuse it. */
function tamper(base: ReadingWitness, f: (w: any) => void, seal = true): ReadingWitness {
  const w = clone(base) as any;
  f({ get rows() { return w.obstacles.rows; }, get readings() { return w.obstacles.readings; }, get segments() { return w.travel.segments; }, obstacles: w.obstacles, travel: w.travel });
  return seal ? sealReading(w) : w;
}
/** The same witness as round 14 wrote it: flat, no schema, no digests. */
const round14 = (w: ReadingWitness) => { const c = clone(w); return { kind: "reading", ...c.travel, readings: c.obstacles.readings, rows: c.obstacles.rows, arithmetic: c.arithmetic }; };

describe("closed forms", () => {
  it("the lens of two equal circles: the ends, and a half-overlap against a direct segment sum", () => {
    expect(lensArea(0, 5)).toBeCloseTo(Math.PI * 25, 12);
    expect(lensArea(10, 5)).toBe(0);
    // d = r: each segment has half-angle 60° about its own centre: r²(θ − sin θ)/2 with θ = 120°, twice.
    const th = (2 * Math.PI) / 3;
    expect(lensArea(5, 5)).toBeCloseTo(25 * (th - Math.sin(th)), 12);
  });
  it("faucet: the open-area enclosure holds the closed form at the open stop, across stops", () => {
    for (const openStop of [0, 10, 20, 30, 50, 70]) {
      const a = checkReadingMove(faucetCartridge({ ...F, openStop })), r = row(a, "open-area");
      expect(r.pieces.length).toBe(1);
      expect(inside(faucetArea(F, openStop), r.least)).toBe(true);
      expect(r.least![1] - r.least![0]).toBeLessThan(1e-6);
      expect(read(a.witness).ok).toBe(true);
    }
  });
  it("faucet: off is fully closed down to the edge play 180° − 2·asin(hole/pitch) − stop, and leaks past it", () => {
    const edge = faucetEdgePlay(F);
    expect(edge).toBeCloseTo(90 - (2 * Math.asin(5.5 / 9) * 180) / Math.PI, 12);
    const met = checkReadingMove(faucetCartridge({ ...F, play: edge - 0.01 }));
    expect(row(met, "off-closed").status).toBe("met");
    const np = checkReadingMove(faucetCartridge({ ...F, play: edge }));
    expect(row(np, "off-closed").status).toBe("not_proven");
    expect(inside(0, row(np, "off-closed").least)).toBe(true);
    const worn = checkReadingMove(faucetCartridge({ ...F, play: 25 })), r = row(worn, "off-closed");
    expect(r.status).toBe("short");
    // The witnessed leak lies past the edge, and the reader sees it too.
    expect(r.at![0]).toBeGreaterThanOrEqual(F.offStop + edge);
    expect(r.at![0] - (F.offStop + edge)).toBeLessThan(1e-5);
    const v = read(worn.witness);
    expect(v.ok && v.rows.find((x) => x.id === "off-closed")!.status).toBe("short");
  });
  it("valve: full lift is met exactly while the threshold preload p·π·seat² − k·stop is not passed", () => {
    const thr = valveThresholdPreload({ pressure: 0.05, seat: 4, rate: 0.4, stop: 3 });
    expect(thr).toBeCloseTo(0.05 * Math.PI * 16 - 1.2, 12);
    expect(valveLift(0.05, 4, 0.4, thr - 0.01, 3)).toBe(3);
    expect(row(checkReadingMove(checkValve({ ...V, preload: thr - 0.01 })), "full-lift").status).toBe("met");
    expect(row(checkReadingMove(checkValve({ ...V, preload: thr })), "full-lift").status).toBe("not_proven");
    expect(row(checkReadingMove(checkValve({ ...V, preload: thr + 0.01 })), "full-lift").status).toBe("short");
  });
  it("valve: a stiff spring stops short where (p·A − F0)/k says, and the surplus encloses the closed form", () => {
    const a = checkReadingMove(checkValve({ ...V, rate: 1 })), r = row(a, "full-lift");
    const x = valveLift(0.05, 4, 1, 0.8, 3);
    expect(x).toBeLessThan(3);
    expect(r.status).toBe("short");
    expect(r.at![0]).toBeGreaterThanOrEqual(x);
    expect(r.at![0] - x).toBeLessThan(1e-5);
    for (const p of r.pieces) for (const q of [p.from, (p.from + p.to) / 2, p.to]) expect(inside(0.05 * Math.PI * 16 - 0.8 - q, p.value, 1e-12)).toBe(true);
    // Seated: the spring returns the ball with F0 + k·q ≥ F0 at every lift.
    expect(row(a, "seated").status).toBe("met");
    expect(inside(0.8, row(a, "seated").least)).toBe(true);
  });
  it("valve: a tolerance band on the preload straddling the threshold is not proven, and the seat load short when it is too low", () => {
    const a = checkReadingMove(checkValve({ ...V, preload: [1.2, 1.4] }));
    expect(row(a, "full-lift").status).toBe("not_proven");
    expect(row(a, "full-lift").pieces.length).toBeLessThan(64);
    const weak = checkReadingMove(checkValve({ ...V, preload: 0.3 }));
    expect(row(weak, "seated").status).toBe("short");
    expect(row(weak, "seated").at![0]).toBe(0);
  });
  it("solver and reader agree on every preset", () => {
    for (const m of [faucetCartridge(F), faucetCartridge({ ...F, play: 25 }), faucetCartridge({ ...F, play: faucetEdgePlay(F) }), checkValve(V), checkValve({ ...V, rate: 1 }),
      checkValve({ ...V, preload: valveThresholdPreload({ pressure: 0.05, seat: 4, rate: 0.4, stop: 3 }) })]) {
      const a = checkReadingMove(m), v = read(a.witness);
      expect(v.ok).toBe(true);
      if (v.ok) { expect(v.verdict).toBe(a.verdict); expect(v.rows.map((r) => r.status)).toEqual(a.rows.map((r) => r.status)); }
    }
  });
  it("readingValue is the solver's enclosure the pieces widen", () => {
    const m = faucetCartridge(F), g = readingValue(m.chain, m.readings[0]!, [90, 90]);
    // At 90° each slot is 90° from each port: |S − P| = 9·√2, less 11.
    expect(inside(9 * Math.SQRT2 - 11, g)).toBe(true);
  });
});

describe("tampers, each re-read", () => {
  const met = checkReadingMove(faucetCartridge(F)).witness;
  const worn = checkReadingMove(faucetCartridge({ ...F, play: 25 })).witness;
  const edge = checkReadingMove(faucetCartridge({ ...F, play: faucetEdgePlay(F) })).witness;
  const valve = checkReadingMove(checkValve(V)).witness;
  const stiff = checkReadingMove(checkValve({ ...V, rate: 1 })).witness;
  type T = [string, ReadingWitness, (w: any) => void, string];
  const cases: T[] = [
    ["a false met on a leaking off stop", worn, (w) => { w.rows[0].status = "met"; w.rows[0].at = null; }, "reading-status"],
    ["a false met at the edge", edge, (w) => { w.rows[0].status = "met"; }, "reading-status"],
    ["a false short on a closed off stop", met, (w) => { w.rows[0].status = "short"; w.rows[0].at = [w.rows[0].pieces[0].from, w.rows[0].pieces[0].to]; }, "reading-status"],
    ["a widened port (the claims kept)", met, (w) => { w.readings[0].quantity.ports[0].r = 7; }, "reading-enclosure"],
    ["a lowered declared area", checkReadingMove(faucetCartridge({ ...F, openStop: 30 })).witness, (w) => { w.readings[1].required = 50; }, "reading-input"],
    ["a narrowed area enclosure", met, (w) => { const v = w.rows[1].pieces[0].value; w.rows[1].pieces[0].value = [v[0] + 1, v[1]]; }, "reading-enclosure"],
    ["a dropped piece (a gap)", worn, (w) => { w.rows[0].pieces.splice(3, 1); }, "reading-tiling"],
    ["a stroke shortened under the row", worn, (w) => { w.readings[0].stroke = { from: 90, to: 104 }; w.rows[0].stroke = { from: 90, to: 104 }; }, "reading-range"],
    ["a softer spring under the claims", stiff, (w) => { w.readings[1].quantity.rate = 0.4; }, "reading-enclosure"],
    ["a false met on a stiff spring", stiff, (w) => { w.rows[1].status = "met"; w.rows[1].at = null; }, "reading-status"],
    ["a raised preload under a met seat", valve, (w) => { w.readings[0].quantity.preload = 0.2; }, "reading-enclosure"],
    ["the travel cut short but still 'certified'", valve, (w) => { w.segments.pop(); }, "travel-state"],
    ["a moved segment", met, (w) => { w.segments[0].u[2] = [w.segments[0].u[2][0] + 0.1, w.segments[0].u[2][1] + 0.1]; }, "krawczyk"],
    ["a row dropped", valve, (w) => { w.rows.pop(); }, "reading-missing"],
    ["a spring row on a turn", met, (w) => { w.readings[0].quantity = { kind: "spring-return", rate: 1, preload: 1 }; }, "reading-input"],
    ["a short naming a piece that is not below", stiff, (w) => { const p = w.rows[1].pieces[0]; w.rows[1].at = [p.from, p.to]; }, "reading-status"],
  ];
  for (const [name, base, mutate, reason] of cases) it(`rejects ${name}`, () => {
    expect(read(base).ok).toBe(true);
    const raw = read(tamper(base, mutate, false));
    expect(!raw.ok && raw.reason).toMatch("digest");
    const v = read(tamper(base, mutate));
    expect(v.ok).toBe(false);
    if (!v.ok && reason !== "krawczyk") expect(v.reason).toBe(reason);
    // The same tamper on the round-14 form (no digests) is refused by the content check alone.
    const old = round14(base) as any;
    mutate({ get rows() { return old.rows; }, get readings() { return old.readings; }, get segments() { return old.segments; } });
    expect(read(old).ok).toBe(false);
  });
  it("rejects a false Clear on a halted travel", () => {
    const mv = faucetCartridge(F), j = mv.chain.joints[0]!;
    // A stop at 30° on the spindle: the travel from the off stop halts there.
    const halted = checkReadingMove({ ...mv, chain: { ...mv.chain, joints: [{ ...j, stops: { min: 30, max: 200 } } as typeof j] } });
    expect(halted.witness.travel.state).toBe("halted");
    const v = read(tamper(halted.witness, (w) => { w.obstacles.verdict = "clear"; w.obstacles.stop = null; }));
    expect(!v.ok && v.reason).toBe("verdict");
  });
  it("counts at least 12 tampers", () => { expect(cases.length).toBeGreaterThanOrEqual(12); });
  it("an under-claim stands: not_proven on a met row is accepted", () => {
    const w = tamper(met, (x) => { x.rows[0].status = "not_proven"; });
    const v = read(w);
    expect(v.ok && v.rows[0]!.status).toBe("met");
  });
  it("refuses a spatial witness (another kind)", () => {
    const v = read(sealReading({ ...clone(met), kind: "lift" }) as any);
    expect(!v.ok && v.reason).toBe("kind");
  });
});

describe("the spatial envelope (spatial-schema.ts)", () => {
  const met = checkReadingMove(faucetCartridge(F)).witness;
  it("writes mutiny.spatial/2, kind reading, with the four digests", () => {
    expect(met.schema).toBe("mutiny.spatial/2");
    expect(met.kind).toBe("reading");
    for (const k of ["travel", "travelDigest", "obstacles", "obstacleDigest", "storedDigest", "digest"]) expect(k in met).toBe(true);
    expect(read(met)).toMatchObject({ ok: true, verdict: "clear" });
    expect((read(met) as { legacy?: string }).legacy).toBeUndefined();
  });
  it("editing a requirement leaves travelDigest alone; a stored number edited unsealed fails its seal only", () => {
    const a = checkReadingMove(faucetCartridge(F)).witness, b = checkReadingMove(faucetCartridge({ ...F, area: 120 })).witness;
    expect(b.travelDigest).toBe(a.travelDigest);
    expect(b.obstacleDigest).not.toBe(a.obstacleDigest);
    const x = tamper(a, (w) => { const v = w.rows[1].pieces[0].value; w.rows[1].pieces[0].value = [v[0] - 1, v[1]]; }, false);
    expect(x.obstacleDigest).toBe(a.obstacleDigest);
    const v = read(x);
    expect(!v.ok && v.reason).toBe("stored-digest");
  });
  it("reads a round-14 witness and says legacy", () => {
    const v = read(round14(met) as any);
    expect(v.ok && v.verdict).toBe("clear");
    expect(v.ok && v.legacy).toMatch("round-14");
    expect(read({ ...round14(met), schema: "mutiny.spatial/9" } as any).ok).toBe(false);
  });
});

describe("speed", () => {
  it("a Set (solve and re-read) runs under 250 ms", () => {
    for (const m of [faucetCartridge({ ...F, play: 25 }), checkValve({ ...V, rate: 1 }), checkValve({ ...V, preload: [1.2, 1.4] })]) {
      const t = performance.now();
      read(checkReadingMove(m).witness);
      expect(performance.now() - t).toBeLessThan(250);
    }
  });
});
