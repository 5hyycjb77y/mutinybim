/** @jest-environment node */
import { checkStrike, strikeCurrent, strikeDigest, STRIKE_BASE, STRIKE_PRESETS, type StrikeFixture, type StrikeWitness } from "../src/geometry/strike";
import { checkStrikeWitness, strikeSha } from "../src/geometry/strike-witness";

// "The Strike" (toy № 67): rack-and-snail striking at every hour 1..12. The snail's step sets how far the rack falls;
// the gathering pallet takes it back a tooth a turn while a pin lifts and drops the hammer: "strikes exactly h blows at
// hour h" per hour (met / short / not proven), re-derived by strike-witness.ts, which imports nothing.
const run = (o: Partial<StrikeFixture> = {}) => checkStrike({ ...STRIKE_BASE, ...o });
const copy = (w: StrikeWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: strikeDigest(body) }; };
const healthy = run(STRIKE_PRESETS.healthy), worn = run(STRIKE_PRESETS["worn-six"]), close = run(STRIKE_PRESETS["too-close"]);
const edge = run(STRIKE_PRESETS.edge), clash = run(STRIKE_PRESETS["tail-clash"]);
const status = (a: typeof healthy) => a.rows.filter((r) => r.id === "strikes-exactly-h").map((r) => r.status);
const counts = (a: typeof healthy) => a.rows.filter((r) => r.id === "strikes-exactly-h").map((r) => r.achieved);

describe("the strike: every hour proven, rack, snail, gathering and hammer", () => {
  it("a healthy strike: h blows at every hour h, met; the hammer rests off the bell, lifts clear, its tail clears the pin", () => {
    expect(healthy).toMatchObject({ verdict: "clear", stop: "certified", stopHour: null, requested: [0, 12], verified: [0, 12], stopCell: null });
    expect(status(healthy)).toEqual(Array(12).fill("met"));
    expect(counts(healthy)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => [h, h]));
    expect(healthy.rows.slice(12).map((r) => [r.id, r.status])).toEqual([["hammer-rest-margin", "met"], ["hammer-lift", "met"], ["tail-clears-pin", "met"]]);
    // Each hour: one blow cell a turn, the rack home at the lock.
    for (const hr of healthy.hours) {
      expect(hr.cells.filter((c) => c.phase === "blow").length).toBe(hr.hour);
      const last = hr.cells.at(-1)!;
      expect(last.phase).toBe("lock");
      expect(Math.abs(last.x[0])).toBeLessThan(1e-7); expect(Math.abs(last.x[1])).toBeLessThan(1e-7);
    }
    expect(checkStrikeWitness(copy(healthy.witness))).toMatchObject({ ok: true, cells: 78 * 24, verified: [0, 12], stop: "certified", verdict: "clear" });
  });
  it("a worn 6 o'clock step: the rack tail lands 1.6 mm further, one tooth too far: 7 blows at 6, short; the rest met", () => {
    expect(worn).toMatchObject({ verdict: "clear", stop: "certified", verified: [0, 12] });
    expect(status(worn)[5]).toBe("short");
    expect(counts(worn)[5]).toEqual([7, 7]);
    expect(status(worn).filter((s) => s === "met")).toHaveLength(11);
    const s = worn.hours[5]!.landing.steps[0]!;
    expect(s).toMatchObject({ step: 6, teeth: [7, 7] });
    expect(s.radius[0]).toBeLessThan(14.2 + 1e-8); expect(s.radius[1]).toBeGreaterThan(14.2 - 1e-8);
    expect(s.z[0]).toBeGreaterThan(7.29); expect(s.z[1]).toBeLessThan(7.31);
    expect(checkStrikeWitness(copy(worn.witness))).toMatchObject({ ok: true, verdict: "clear" });
  });
  it("a misplaced snail (phase +29°): every hour lands on the next step; 12 o'clock on step 1: every row short", () => {
    const a = run({ snailPhase: 29, warnPlay: 4 });
    expect(status(a)).toEqual(Array(12).fill("short"));
    expect(counts(a)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1].map((n) => [n, n]));
    expect(checkStrikeWitness(copy(a.witness)).ok).toBe(true);
  });
  it("the hammer set too close rests 0.2 mm into the bell: Blocked at the first cell; the reader accepts an empty prefix", () => {
    expect(close).toMatchObject({ verdict: "blocked", stop: "contact", stopHour: 1, verified: [0, 0] });
    expect(close.stopCell).toMatchObject({ turn: 1, t: [0, 15], contact: "bell" });
    expect(close.stopCell!.head[1]).toBeLessThan(0);
    expect(close.rows[12]).toMatchObject({ id: "hammer-rest-margin", status: "short" });
    expect(checkStrikeWitness(copy(close.witness))).toMatchObject({ ok: true, cells: 0, verified: [0, 0], verdict: "blocked" });
  });
  it("the hammer set too far: its tail dips 2 mm onto the releasing pin, 1.5 mm down: Blocked at the first blow", () => {
    expect(clash).toMatchObject({ verdict: "blocked", stop: "contact", stopHour: 1, verified: [0, 0] });
    expect(clash.stopCell).toMatchObject({ turn: 1, t: [255, 270], phase: "blow", contact: "pin" });
    expect(clash.hours[0]!.cells).toHaveLength(17);
    expect(clash.rows[14]).toMatchObject({ id: "tail-clears-pin", status: "short" });
    expect(checkStrikeWitness(copy(clash.witness))).toMatchObject({ ok: true, verdict: "blocked", stop: "contact" });
  });
  it("a rise at the edge of the warning's play: the tail may land on step 6 or 7: [6, 7] blows, not proven; less play resolves it", () => {
    expect(edge).toMatchObject({ verdict: "not_proven", stop: "step-edge-unresolved", stopHour: 6, verified: [0, 5] });
    expect(edge.hours[5]!.landing.steps.map((s) => s.step)).toEqual([6, 7]);
    expect(counts(edge)[5]).toEqual([6, 7]);
    expect(status(edge)[5]).toBe("not_proven");
    expect(status(edge).filter((s) => s === "met")).toHaveLength(11);
    expect(checkStrikeWitness(copy(edge.witness))).toMatchObject({ ok: true, verified: [0, 5], verdict: "not_proven" });
    expect(run({ ...STRIKE_PRESETS.edge, warnPlay: 4 })).toMatchObject({ verdict: "clear", verified: [0, 12] });
    // Both candidate steps one tooth too many (7 or 8 at 6 o'clock): proven short, not merely not proven.
    const both = run({ ...STRIKE_PRESETS.edge, stepWear: { "6": 1, "7": 0 } });
    expect(counts(both)[5]).toEqual([7, 7]);
    expect(status(both)[5]).toBe("short");
  });
  it("a step worn exactly half a step: the tail lands on a tooth tip: [6, 7], not proven", () => {
    const a = run({ stepWear: { "6": 0.5 } });
    expect(a.hours[5]!.stop).toBe("tooth-edge-unresolved");
    expect(counts(a)[5]).toEqual([6, 7]);
    expect(checkStrikeWitness(copy(a.witness)).ok).toBe(true);
  });
  it("no force to hold the rack on the snail: cam-lift-off at every hour; [0, h] blows, not proven", () => {
    const a = run({ rackForce: [-0.1, 0.4] });
    expect(a).toMatchObject({ verdict: "not_proven", stop: "cam-lift-off", stopHour: 1, verified: [0, 0] });
    expect(counts(a)[2]).toEqual([0, 3]);
    expect(checkStrikeWitness(copy(a.witness))).toMatchObject({ ok: true, cells: 0 });
  });
  it("a stale answer: change the fixture after the check and the old answer is no longer current", () => {
    expect(strikeCurrent(healthy, { ...STRIKE_BASE })).toBe(true);
    expect(strikeCurrent(healthy, { ...STRIKE_BASE, hammerGap: 0.9 })).toBe(false);
  });
  it("the digest hashes the declared fixture and the stored numbers only (2^-30 grid), with the checker's own SHA-256", () => {
    const { digest, ...body } = copy(healthy.witness);
    expect(strikeSha(body)).toBe(digest);
    const G = 2 ** 30;
    for (const hr of healthy.hours) {
      for (const s of hr.landing.steps) for (const x of [...s.from, ...s.to, ...s.radius, ...s.fall, ...s.z]) expect(Number.isInteger(x * G)).toBe(true);
      for (const c of hr.cells.slice(0, 30)) for (const x of [...c.x, ...c.lift, ...c.head]) expect(Number.isInteger(x * G)).toBe(true);
    }
  });
  it("an invalid fixture: fixture-invalid, no hour claimed, the reader agreeing", () => {
    const a = run({ hookLead: 3 });
    expect(a).toMatchObject({ verdict: "not_proven", stop: "fixture-invalid", hours: [], rows: [] });
    expect(checkStrikeWitness(copy(a.witness))).toMatchObject({ ok: true, stop: "fixture-invalid" });
  });
});

describe("the second reader refuses forged strike witnesses", () => {
  const blowAt = (w: any, h: number) => w.hours[h - 1].cells.findIndex((c: any) => c.phase === "blow");
  const tampers: [string, () => any, string][] = [
    ["a forged count (6 o'clock worn claims 6 blows)", () => { const w = copy(worn.witness); w.claims.rows[5].achieved = [6, 6]; return reseal(w); }, "rows"],
    ["a false met (6 o'clock worn claims met)", () => { const w = copy(worn.witness); w.claims.rows[5].status = "met"; return reseal(w); }, "rows"],
    ["a forged step depth (resealed)", () => { const w = copy(healthy.witness); w.fixture.stepDepth = 1.1; return reseal(w); }, "landing"],
    ["a forged step radius", () => { const w = copy(worn.witness); const s = w.hours[5].landing.steps[0]; s.radius = [s.radius[0] + 0.8, s.radius[1] + 0.8]; return reseal(w); }, "landing"],
    ["a forged teeth count on the worn step", () => { const w = copy(worn.witness); w.hours[5].landing.steps[0].teeth = [6, 6]; return reseal(w); }, "landing"],
    ["a skipped blow (a blow cell deleted)", () => { const w = copy(healthy.witness); w.hours[3].cells.splice(blowAt(w, 4), 1); return reseal(w); }, "tiling"],
    ["a skipped blow (relabelled a lift)", () => { const w = copy(healthy.witness); w.hours[3].cells[blowAt(w, 4)].phase = "lift"; return reseal(w); }, "phase"],
    ["a swapped hour (3 and 4 o'clock exchanged)", () => { const w = copy(healthy.witness); [w.hours[2], w.hours[3]] = [w.hours[3], w.hours[2]]; return reseal(w); }, "hours"],
    ["a swapped hour, relabelled", () => { const w = copy(healthy.witness); [w.hours[2], w.hours[3]] = [w.hours[3], w.hours[2]]; w.hours[2].hour = 3; w.hours[3].hour = 4; return reseal(w); }, "landing"],
    ["a forged blow count", () => { const w = copy(healthy.witness); w.hours[5].blows = 7; return reseal(w); }, "count"],
    ["a dropped turn (the last turn's cells deleted)", () => { const w = copy(healthy.witness); w.hours[2].cells.splice(-24); return reseal(w); }, "tiling"],
    ["a narrowed head band", () => { const w = copy(healthy.witness); const c = w.hours[0].cells[3], m = (c.head[0] + c.head[1]) / 2; c.head = [m, m]; return reseal(w); }, "enclosure"],
    ["a widened rack-fall band", () => { const w = copy(healthy.witness); const c = w.hours[4].cells[10]; c.x = [c.x[0] - 0.01, c.x[1] + 0.01]; return reseal(w); }, "enclosure"],
    ["the edge's second step deleted (claims decided)", () => { const w = copy(edge.witness); const L = w.hours[5].landing; L.steps.pop(); L.decided = true; return reseal(w); }, "landing"],
    ["the edge hour claimed met", () => { const w = copy(edge.witness); w.claims.rows[5].achieved = [6, 6]; w.claims.rows[5].status = "met"; return reseal(w); }, "rows"],
    ["too close claims clear", () => { const w = copy(close.witness); w.claims.verdict = "clear"; return reseal(w); }, "verdict"],
    ["too close with its contact cell deleted", () => { const w = copy(close.witness); w.hours[0].stopCell = null; w.hours[0].stop = "certified"; return reseal(w); }, "tiling"],
    ["the pin contact moved a cell earlier", () => { const w = copy(clash.witness); const h = w.hours[0]; h.stopCell = { ...h.cells.pop(), contact: "pin" }; return reseal(w); }, "stop"],
    ["the pin contact relabelled the bell", () => { const w = copy(clash.witness); w.hours[0].stopCell.contact = "bell"; return reseal(w); }, "contact"],
    ["a forged tail clearance row (the clash claims met)", () => { const w = copy(clash.witness); w.claims.rows[14].achieved = [0.5, 0.5]; w.claims.rows[14].status = "met"; return reseal(w); }, "rows"],
    ["a forged verified range", () => { const w = copy(edge.witness); w.claims.verified = [0, 12]; return reseal(w); }, "range"],
    ["a slack rack force claimed certified", () => { const w = copy(healthy.witness); w.fixture.rackForce = [-0.1, 0.4]; return reseal(w); }, "stop"],
    ["an hour dropped", () => { const w = copy(healthy.witness); w.hours.pop(); return reseal(w); }, "hours"],
    ["a stale digest (gap edited, not resealed)", () => { const w = copy(healthy.witness); w.fixture.hammerGap = 0.9; return w; }, "digest"],
  ];
  for (const [name, make, fault] of tampers) it(`${name}: ${fault}`, () => {
    const c = checkStrikeWitness(make());
    expect(c.ok).toBe(false);
    expect((c as { fault: string }).fault).toBe(fault);
  });
  it(`${tampers.length} tampers, every one refused`, () => expect(tampers.length).toBeGreaterThanOrEqual(12));
});
