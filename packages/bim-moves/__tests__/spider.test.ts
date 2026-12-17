/** @jest-environment node */
import { checkSpider, windup, SPIDER_RECORD as R, SPIDER_USE as U, type SpiderUse, type SpiderWitness } from "../src/geometry/spider";
import { checkSpiderWitness, softSha } from "../src/geometry/elastic-soft-witness";

// M349 on declared data: the spider's torque–wind-up band, misalignment and the jaws' metal contact.
const copy = (w: SpiderWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: softSha(body) }; };
const faultOf = (w: any) => { const r = checkSpiderWitness(reseal(w)); return r.ok ? "accepted" : r.fault; };
const use = (o: Partial<SpiderUse>): SpiderUse => ({ ...U, ...o });
const base = checkSpider(R, U), contact = checkSpider(R, use({ torque: { rated: U.torque.rated, max: [28, 30] } })), straddle = checkSpider(R, use({ torque: { rated: U.torque.rated, max: [19, 20] } }));
const st = (a: ReturnType<typeof checkSpider>) => a.rows.map((r) => r.status);

describe("the spider on declared data", () => {
  it("the base use: every row met, every row labelled covered on declared data", () => {
    expect(st(base)).toEqual(["met", "met", "met", "met", "met"]);
    expect(base.rows.every((r) => r.label === "covered on declared data")).toBe(true);
    expect(base.witness.defeaters.map((d) => d.id)).toContain("creep-relaxation");
  });
  it("30 N·m: the record shows the spider cannot carry it before the jaws meet: witnessed contact", () => {
    expect(contact.rows[4]!.status).toBe("short");
    expect(contact.rows[4]!.why).toMatch("witnessed contact");
  });
  it("20 N·m: the wind-up straddles the metal contact: not proven", () => {
    expect(straddle.rows[4]!.status).toBe("not_proven");
  });
  it("past the measured torque the wind-up has no upper end, and nothing is extrapolated", () => {
    const [lo, hi] = windup(R, [24, 25]);
    expect(hi).toBeNull();
    expect(lo).toBeGreaterThan(7);
  });
  it("misalignment past the tested limit is not proven, never short", () => {
    expect(checkSpider(R, use({ misalignment: { ...U.misalignment, angularDeg: 2 } })).rows[2]!.status).toBe("not_proven");
  });
  it("a too-small allowance is a witnessed short on the measured band", () => {
    expect(checkSpider(R, use({ windupAllowDeg: 2 })).rows[3]!.status).toBe("short");
  });
  it("a loading-only record with an unloading curve is refused", () => {
    const a = checkSpider({ ...R, loadingDirection: { value: "loading", source: "test" } }, U);
    expect(a.witness.problem).toMatch("unloading curve");
    expect(checkSpiderWitness(copy(a.witness)).ok).toBe(true);
  });
});

describe("the reader", () => {
  it("accepts the honest witnesses", () => {
    for (const a of [base, contact, straddle]) {
      const r = checkSpiderWitness(copy(a.witness));
      expect(r.ok).toBe(true);
      if (r.ok) expect(Object.values(r.status)).toEqual(st(a));
    }
  });
  it("rejects tampers", () => {
    const t: [string, (w: any) => void, string][] = [
      ["curve band edited (resealed)", (w) => { w.record.curves[0].points[10].y = [0, 0.5]; }, "record"],
      ["max torque edited", (w) => { w.use.torque.max = [28, 30]; }, "bounds"],
      ["wind-up shaved", (w) => { w.windup.max = [4.5, 5]; }, "bounds"],
      ["physics label", (w) => { w.rows[3].label = "physics"; }, "rows"],
      ["defeater dropped", (w) => { w.defeaters = w.defeaters.slice(1); }, "assumes"],
      ["metal angle moved", (w) => { w.record.jaws.metalDeg.band = [9, 9.5]; }, "rows"],
    ];
    for (const [name, f, want] of t) { const w = copy(base.witness); f(w); expect(`${name}: ${faultOf(w)}`).toBe(`${name}: ${want}`); }
    const c = copy(contact.witness); c.rows[4].status = "met";
    expect(`contact relabelled met: ${faultOf(c)}`).toBe("contact relabelled met: rows");
    const raw = copy(base.witness); raw.use.fluid = "brake fluid";
    expect(checkSpiderWitness(raw).ok).toBe(false);
  });
});
