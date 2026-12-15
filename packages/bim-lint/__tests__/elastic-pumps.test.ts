/** @jest-environment node */
import { foldStrain, provePeristaltic, type PumpAnswer } from "../src/geometry/elastic-pumps";
import { checkPumpWitness, pumpSha } from "../src/geometry/elastic-pumps-witness";
import { peristalticFixture } from "../src/geometry/elastic-pumps-fixtures";
import { COVERED_ON_DECLARED_DATA } from "../src/geometry/declared-curve";

// Round 20: elastic pumps. Every number in the fixtures is a made-up example (elastic-pumps-fixtures.ts).
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const status = (a: PumpAnswer, id: string) => a.rows.find((r) => r.id === id)?.status;
const row = (a: PumpAnswer, id: string) => a.rows.find((r) => r.id === id)!;
/** Recompute both digests, so a tamper is caught by the re-derivation, not the hash. */
function reseal(w: any): any {
  const { digest: _d, fixtureDigest: _f, ...body } = w;
  const withFixture = { ...body, fixtureDigest: pumpSha(body.fixture) };
  return { ...withFixture, digest: pumpSha(withFixture) };
}
const reads = (a: PumpAnswer) => checkPumpWitness(clone(a.witness));
const tampered = (a: PumpAnswer, edit: (w: any) => void, resealIt = true) => { const w: any = clone(a.witness); edit(w); return checkPumpWitness(resealIt ? reseal(w) : w); };
const RING = { kind: "ring", thinMax: { value: 0.8, source: "example" }, material: { id: "PVC (example)", E: { band: [3000, 3500], source: "x" }, nu: { band: [0.35, 0.4], source: "x" }, Sy: { band: [40, 45], source: "x" }, Sut: { band: [50, 55], source: "x" }, density: { band: [1.3e-6, 1.4e-6], source: "x" }, endurance: { kind: "knee", Se: { band: [15, 18], source: "x" } }, derating: { kind: "component", source: "x" }, reversibleLimit: { band: [25, 30], source: "x" } } } as const;

describe("M218 peristaltic hose pump", () => {
  const healthy = provePeristaltic(peristalticFixture());
  const worn = provePeristaltic(peristalticFixture({ wear: [0.5, 0.6] }));
  const long = provePeristaltic(peristalticFixture({ turns: 2_000_000 }));
  const hose = peristalticFixture().hose as any;
  const tired = provePeristaltic(peristalticFixture({ turns: 1_000_000, hose: { ...hose, life: { ...hose.life, range: { band: [0.3, 0.35], source: "example" } } } }));
  it("healthy: shut under every roller for every admissible wall, every row met, covered on declared data", () => {
    expect(healthy.verdict).toBe("clear");
    expect(healthy.rows.every((r) => r.status === "met")).toBe(true);
    expect(row(healthy, "occlusion").value![1]).toBeLessThanOrEqual(0);
    expect(healthy.verified).toEqual([0, 100_000]);
    expect(healthy.witness.label).toBe(COVERED_ON_DECLARED_DATA);
    expect(reads(healthy)).toMatchObject({ ok: true, verdict: "clear", stop: "complete" });
  });
  it("counts the roller passes by rainflow: two rollers, two cycles a turn", () => {
    const c = (healthy.witness.claims as any).count;
    expect(c.maxTurns).toBe(4);
    expect(c.cycles).toBe(2);
    expect(c.provenCycles).toBe(2);
  });
  it("a worn hose leaks back: occlusion short at the thinnest as-made wall, the volume unknown, blocked", () => {
    expect(status(worn, "occlusion")).toBe("short");
    expect(row(worn, "occlusion").value![0]).toBeGreaterThan(0);
    expect(row(worn, "displacement").value).toBeNull();
    expect(status(worn, "keeps-running")).toBe("short");
    expect(worn.verdict).toBe("blocked");
    expect(worn.verified).toBeNull();
    expect(reads(worn)).toMatchObject({ ok: true, verdict: "blocked" });
  });
  it("past the declared life: only a prefix of the turns is verified", () => {
    expect(status(long, "fold-fatigue")).toBe("not_proven");
    expect(long.stop).toBe("life-limit");
    expect(long.verified).toEqual([0, 749_999]);
    expect(reads(long)).toMatchObject({ ok: true, verified: [0, 749_999] });
  });
  it("a fold strained past its rating, run long enough, is short on Miner's sum (a lower bound)", () => {
    const r = row(tired, "fold-fatigue");
    expect(r.status).toBe("short");
    expect(r.lowerOnly).toBe(true);
    expect(r.value![0]).toBeGreaterThanOrEqual(0.5);
    expect(reads(tired)).toMatchObject({ ok: true, verdict: "blocked" });
  });
  it("outside the record's temperature: every elastomer figure unknown, nothing short", () => {
    const hot = provePeristaltic(peristalticFixture({ hose: { ...hose, temperature: [5, 80] } }));
    expect(hot.stop).toBe("outside-declared-data");
    expect(hot.rows.some((r) => r.status === "short")).toBe(false);
    expect(row(hot, "occlusion").value).toBeNull();
    expect(reads(hot).ok).toBe(true);
  });
  it("a ring wall is refused at the linear-elastic gate: a flattened ring's fold strain is at least 1 − w/(bore + w)", () => {
    const a = provePeristaltic(peristalticFixture({ hose: RING as any }));
    expect(a.stop).toBe("model-out-of-range");
    expect((a.witness.claims as any).gate).toBe("linear-elastic");
    expect((a.witness.claims as any).foldStrainAtLeast[0]).toBeGreaterThan(0.7);
    expect(a.witness.label).toBe("physics");
    expect(reads(a).ok).toBe(true);
  });
  it("fold strain: r_f = 0 gives B/(B + w) exactly enclosed", () => {
    const e = foldStrain([4, 4], [12, 12], [0, 0]);
    expect(e[0]).toBeLessThanOrEqual(6 / 10);
    expect(e[1]).toBeGreaterThanOrEqual(6 / 10);
    expect(e[1] - e[0]).toBeLessThan(1e-12);
  });
  it("refuses a malformed fixture, and the reader agrees it is a refusal", () => {
    const a = provePeristaltic(peristalticFixture({ rollers: 1 }));
    expect(a.stop).toBe("refused");
    expect(a.rows.every((r) => r.value === null)).toBe(true);
    expect(reads(a)).toMatchObject({ ok: true, stop: "refused" });
  });

  describe("the reader refuses tampers", () => {
    const T: [string, PumpAnswer, (w: any) => void, string, boolean?][] = [
      ["an edited fixture without resealing", healthy, (w) => { w.fixture.rollers = 3; }, "digest", false],
      ["a wrong schema", healthy, (w) => { w.schema = "mutiny.elastic-pumps/0"; }, "schema"],
      ["a dropped assumption", healthy, (w) => { w.assumes = w.assumes.filter((a: any) => a.id !== "peri-tensile-fatigue"); }, "assumes"],
      ["a declared answer relabelled physics", healthy, (w) => { w.label = "physics"; }, "label"],
      ["a dropped defeater", healthy, (w) => { w.defeaters = w.defeaters.slice(1); }, "label"],
      ["leak-back claimed met", worn, (w) => { w.rows[0].status = "met"; }, "rows"],
      ["a narrowed closed gap", healthy, (w) => { w.rows[0].value = [-0.5, -0.3]; }, "rows"],
      ["a looser squeeze rating", healthy, (w) => { w.rows[1].limit = 0.3; }, "rows"],
      ["thinner walls with the old rows", healthy, (w) => { w.fixture.wear = [0.5, 0.6]; }, "rows"],
      ["one roller pass a turn", healthy, (w) => { w.claims.count.cycles = 1; }, "claims"],
      ["a different occlusion specimen", worn, (w) => { w.claims.occlusionSpecimen = 4.8; }, "claims"],
      ["a longer life", long, (w) => { w.claims.lifeTurns = 2_000_000; }, "claims"],
      ["a widened verified prefix", long, (w) => { w.verified = [0, 2_000_000]; }, "verified"],
      ["blocked claimed clear", worn, (w) => { w.verdict = "clear"; }, "verdict"],
      ["a life-limit stop called complete", long, (w) => { w.stop = "complete"; }, "verdict"],
      ["a volume claimed past leak-back", worn, (w) => { w.rows[3] = { ...healthy.witness.rows[3] }; }, "rows"],
      ["a Miner lower bound shown as a whole band", tired, (w) => { delete w.rows[4].lowerOnly; }, "rows"],
      ["a smaller requested range", healthy, (w) => { w.requested = [0, 10]; }, "verified"],
      ["a well-formed fixture claimed refused", healthy, (w) => { w.stop = "refused"; }, "problem"],
    ];
    for (const [name, a, edit, fault, rs] of T) it(name, () => expect(tampered(a, edit, rs ?? true)).toMatchObject({ ok: false, fault }));
    it("a refusal that claims a row", () => {
      const a = provePeristaltic(peristalticFixture({ rollers: 1 }));
      expect(tampered(a, (w) => { w.rows[0].status = "met"; })).toMatchObject({ ok: false, fault: "problem" });
    });
    it("a ring gate renamed", () => {
      const a = provePeristaltic(peristalticFixture({ hose: RING as any }));
      expect(tampered(a, (w) => { w.claims.gate = "ring-model-not-built"; })).toMatchObject({ ok: false, fault: "claims" });
    });
  });
});
