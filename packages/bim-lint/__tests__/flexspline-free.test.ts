/** @jest-environment node */
import { solveFlexsplineFree, freeArc, FIRST_ORDER_FREE, FREE_BASE as B, type FlexsplineFreeFixture, type FreeWitness } from "../src/geometry/flexspline-free";
import { checkFlexsplineFreeWitness, softSha } from "../src/geometry/elastic-soft-witness";

// M356: the flexspline rim's free shape on its wave generator, unilateral contact, first-order ring theory.
const copy = (w: FreeWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: softSha(body) }; };
const faultOf = (w: any) => { const r = checkFlexsplineFreeWitness(reseal(w)); return r.ok ? "accepted" : r.fault; };
const fit = (delta: number): FlexsplineFreeFixture => ({ ...B, fit: { ...B.fit, delta } });
const exact = solveFlexsplineFree(B), loose = solveFlexsplineFree(fit(-0.05)), tight = solveFlexsplineFree(fit(0.001)), far = solveFlexsplineFree(fit(-0.25));
const deg = (a: typeof exact) => a.witness.claims!.phi.map((x) => (x * 180) / Math.PI);

describe("the free shape", () => {
  it("an exact fit: the ring touches on |θ| ≤ 57.5° and lifts off about 0.8 µm at the minor axis (not round 18's 45°)", () => {
    expect(exact.stop).toBe("solved");
    expect(exact.witness.regime).toBe("lift-off");
    expect(deg(exact)[0]).toBeCloseTo(57.4959, 3);
    expect(exact.witness.claims!.liftoff[0] * 1000).toBeCloseTo(0.801, 2);
    expect(exact.rows[0]!.status).toBe("met");
  });
  it("the contact edge's equation holds at the bracket and its pressure and edge force are positive", () => {
    const c = exact.witness.claims!;
    expect(c.phi[1] - c.phi[0]).toBeLessThan(1e-9);
    expect(c.pEdge[0]).toBeGreaterThan(0);
    expect(c.edgeForce![0]).toBeGreaterThan(0);
    const f = freeArc(c.phi as [number, number], c.Delta as [number, number], c.k as [number, number]).f;
    expect(f[0]).toBeLessThanOrEqual(0);
    expect(f[1]).toBeGreaterThanOrEqual(0);
  });
  it("an interference above 9·w0/k (0.15 µm) holds full contact; a 50 µm clearance shrinks the arc to 11.7°", () => {
    expect(tight.witness.regime).toBe("full-contact");
    expect(deg(tight)[0]).toBeCloseTo(90, 6);
    expect(deg(loose)[0]).toBeCloseTo(11.6713, 3);
  });
  it("fatigue gets a real verdict on the free shape, labelled first order", () => {
    expect(exact.material.map((r) => r.status)).toEqual(["met", "met", "met", "met"]);
    expect(exact.material[3]!.why).toMatch(FIRST_ORDER_FREE);
    expect(exact.witness.assumes.map((a) => a.id)).toContain("flex-first-order-free");
  });
  it("lift-off eats tooth clearance: a 50 µm clearance fit leaves the minor-axis tip gap short (witnessed)", () => {
    expect(loose.rows[1]!.status).toBe("short");
    expect(exact.rows[1]!.status).toBe("met");
  });
  it("point contact (large clearance) is not built: not proven, never short", () => {
    expect(far.stop).toBe("not-proven");
    expect([...far.rows, ...far.material].every((r) => r.status === "not_proven")).toBe(true);
  });
});

describe("the reader", () => {
  it("accepts the honest witnesses", () => {
    for (const a of [exact, loose, tight, far]) {
      const r = checkFlexsplineFreeWitness(copy(a.witness));
      expect(r.ok ? r.stop : r.detail).toBe(a.stop);
    }
  });
  it("rejects tampers", () => {
    const t: [string, (w: any) => void, string][] = [
      ["fit edited", (w) => { w.fixture.fit.delta = -0.01; }, "root"],
      ["bracket moved off the root", (w) => { w.claims.phi = [w.claims.phi[0] + 0.01, w.claims.phi[1] + 0.01]; }, "root"],
      ["edge zone too wide", (w) => { w.claims.h1 = 0.9; }, "complementarity"],
      ["far cells start late", (w) => { w.claims.cells[0] += 0.05; }, "complementarity"],
      ["far cells stop short", (w) => { w.claims.cells.pop(); }, "complementarity"],
      ["stress history scaled", (w) => { w.history.samples = w.history.samples.map((s: number[]) => [s[0]! * 0.8, s[1]! * 0.8]); }, "stress"],
      ["cycles per turn halved", (w) => { w.history.cyclesPerUnit /= 2; }, "stress"],
      ["peak shaved", (w) => { w.peak = [w.peak[0] * 0.5, w.peak[1] * 0.5]; }, "stress"],
      ["fatigue flipped", (w) => { w.material[3].status = "short"; }, "material"],
      ["first-order label dropped", (w) => { w.rows[0].basis = "physics"; }, "rows"],
      ["first-order assumption dropped", (w) => { w.assumes = w.assumes.filter((a: any) => a.id !== "flex-first-order-free"); }, "assumes"],
      ["solved relabelled refused", (w) => { w.stop = "refused"; }, "stop"],
    ];
    for (const [name, f, want] of t) { const w = copy(exact.witness); f(w); expect(`${name}: ${faultOf(w)}`).toBe(`${name}: ${want}`); }
    const l = copy(loose.witness); l.rows[1].status = "met";
    expect(`loose clearance relabelled met: ${faultOf(l)}`).toBe("loose clearance relabelled met: rows");
    const g = copy(tight.witness); g.regime = "lift-off";
    expect(`full contact relabelled lift-off: ${faultOf(g)}`).toBe("full contact relabelled lift-off: stop");
  });
});
