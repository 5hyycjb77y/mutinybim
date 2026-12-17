/** @jest-environment node */
import { checkPaddle, paddleAt, BEYOND_MODEL, PADDLE_BASE as B, type PaddleFixture, type PaddleWitness } from "../src/geometry/paddle";
import { checkPaddleWitness, softSha } from "../src/geometry/elastic-soft-witness";

// M235: the vane paddle under a follower drag, bracketed for every equilibrium; the zero-import reader re-derives it.
const copy = (w: PaddleWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => {
  const { digest: _d, fixtureDigest: _f, ...body } = w;
  const b = { ...body, fixtureDigest: softSha(body.fixture) };
  return { ...b, digest: softSha(b) };
};
const faultOf = (w: any) => { const r = checkPaddleWitness(reseal(w)); return r.ok ? "accepted" : r.fault; };
const withStem = (o: Partial<PaddleFixture["stem"]>, f: PaddleFixture = B): PaddleFixture => ({ ...f, stem: { ...f.stem, ...o } });
const preload = (lo: number, hi: number) => ({ band: [lo, hi] as const, source: "test" });
const RUNS = {
  healthy: B,
  falseAlarm: withStem({ preload: preload(0, 0) }),
  noAlarm: withStem({ preload: preload(8, 8.4) }),
  beyond: { ...B, flows: { ...B.flows, alarm: 250 } },
};
const A = Object.fromEntries(Object.entries(RUNS).map(([k, f]) => [k, checkPaddle(f)])) as Record<keyof typeof RUNS, ReturnType<typeof checkPaddle>>;
const st = (a: ReturnType<typeof checkPaddle>) => [...a.rows, ...a.material].map((r) => r.status);

describe("the paddle's rows", () => {
  it("healthy: trips at the alarm flow, quiet below the no-alarm flow, every material row met", () => {
    expect(st(A.healthy)).toEqual(["met", "met", "met", "met", "met", "met"]);
    expect(A.healthy.rows[0]!.relation).toBe("≥");
    expect(A.healthy.rows[1]!.relation).toBe("<");
  });
  it("false alarm: no preload, the stem reaches the trip angle at the quiet flow (witnessed short)", () => {
    expect(A.falseAlarm.rows[1]!.status).toBe("short");
    expect(A.falseAlarm.rows[1]!.why).toMatch("false alarm");
  });
  it("no alarm: a stiff preload keeps the stem below the trip angle at the alarm flow (witnessed short)", () => {
    expect(A.noAlarm.rows[0]!.status).toBe("short");
    expect(A.noAlarm.rows[0]!.why).toMatch("no alarm");
  });
  it("beyond the model: at 250 L/min the vane may feather past the drag data; not proven, never short", () => {
    expect(A.beyond.rows[0]!.status).toBe("not_proven");
    expect(A.beyond.rows[0]!.why).toMatch(BEYOND_MODEL);
    expect(st(A.beyond)).not.toContain("short");
  });
  it("the upper bracket grows with the flow (so quiet at the no-alarm flow is quiet below it)", () => {
    let prev = -1;
    for (const Q of [0, 5, 10, 15, 20, 30]) { const x = paddleAt(B, Q); expect(x.stemHi).toBeGreaterThanOrEqual(prev); expect(x.MHi).toBeGreaterThanOrEqual(0); prev = x.stemHi; }
  });
  it("the bracket encloses the dead-load answer: a straight vane under q gives M = q(L² − s0²)/2, inside [MLo, MHi]", () => {
    const x = paddleAt(B, B.flows.alarm), mid = (x.qLo! + x.qHi) / 2;
    expect(x.MLo!).toBeLessThanOrEqual(mid * (80 * 80 - 20 * 20) / 2);
    expect(x.MHi).toBeGreaterThanOrEqual(mid * (80 * 80 - 20 * 20) / 2);
  });
  it("refuses a malformed fixture and stops on a stubby vane", () => {
    expect(checkPaddle(withStem({ tripDeg: 30 })).stop).toBe("refused");
    expect(checkPaddle({ ...B, vane: { ...B.vane, t: [5, 5] } }).stop).toBe("model-out-of-range");
  });
});

describe("the reader", () => {
  it("accepts every honest run, read back from JSON", () => {
    for (const a of Object.values(A)) {
      const r = checkPaddleWitness(copy(a.witness));
      expect(r.ok).toBe(true);
      if (r.ok) expect([r.status["trips-at-alarm"], r.status["quiet-below-no-alarm"]]).toEqual(a.rows.map((x) => x.status));
    }
    expect(checkPaddleWitness(copy(checkPaddle(withStem({ tripDeg: 30 })).witness)).ok).toBe(true);
  });
  it("rejects tampers", () => {
    const h = () => copy(A.healthy.witness);
    const t: [string, (w: any) => void, string][] = [
      ["digest", (w) => { w.fixture.flows.alarm = 30; }, "digest"],
      ["alarm flow (resealed)", (w) => { w.fixture.flows.alarm = 30; }, "bounds"],
      ["drag band widened", (w) => { w.fixture.drag.CN.band = [8, 20]; }, "bounds"],
      ["upper moment shaved", (w) => { w.at.alarm.MHi *= 0.9; }, "bounds"],
      ["incidence claimed in", (w) => { w.fixture.flows.alarm = 250; Object.assign(w.at.alarm, paddleAt(B, 37.85)); }, "bounds"],
      ["trip flipped to short", (w) => { w.rows[0].status = "short"; }, "rows"],
      ["quiet relation", (w) => { w.rows[1].relation = "≤"; }, "rows"],
      ["validity flipped short", (w) => { w.material[0].status = "short"; }, "material"],
      ["history amplitude", (w) => { w.history.samples[1] = [0.1, 0.2]; }, "material"],
      ["flutter assumption dropped", (w) => { w.assumes = w.assumes.filter((a: any) => a.id !== "quasi-static-no-flutter"); }, "assumes"],
      ["refusal of a good fixture", (w) => { w.stop = "refused"; }, "stop"],
    ];
    for (const [name, f, want] of t) {
      const w = h(); f(w);
      const got = name === "digest" ? (() => { const r = checkPaddleWitness(w); return r.ok ? "accepted" : r.fault; })() : faultOf(w);
      expect(`${name}: ${got}`).toBe(`${name}: ${want}`);
    }
    // the false alarm's short, relabelled met
    const fa = copy(A.falseAlarm.witness); fa.rows[1].status = "met";
    expect(faultOf(fa)).toBe("rows");
  });
});
