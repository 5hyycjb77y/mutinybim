/** @jest-environment node */
import { checkEscapementWitness } from "../src/geometry/escapement-witness";
import { checkGoingTrain, goingTrainCurrent, goingTrainDigest, GOING_TRAIN_BASE, GOING_TRAIN_PRESETS, ratNumber, type GoingTrainFixture, type GoingTrainWitness } from "../src/geometry/going";
import { checkGoingTrainWitness, goingSha } from "../src/geometry/going-witness";

// "The Going Train" (toy № 68): № 63's escapement proven first, then the going train and motion work as exact rationals
// on tooth counts. Re-derived by going-witness.ts (zero imports), with escapement-witness.ts passed in as the escapement's reader.
const run = (o: Partial<GoingTrainFixture> = {}) => checkGoingTrain({ ...GOING_TRAIN_BASE, ...o });
const copy = (w: GoingTrainWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: goingTrainDigest(body) }; };
const read = (w: unknown) => checkGoingTrainWitness(w, checkEscapementWitness);
const healthy = run(), w59 = run(GOING_TRAIN_PRESETS["wheel-59"]), m11 = run(GOING_TRAIN_PRESETS["motion-11"]);
const straddle = run(GOING_TRAIN_PRESETS["period-straddles"]), jammed = run(GOING_TRAIN_PRESETS.jammed);
const statuses = (a: typeof healthy) => a.rows.map((r) => r.status);

describe("the going train and motion work: exact on tooth counts", () => {
  it("healthy: escape 60 turns an hour, 60:1 train, 12:1 motion work: exactly 1 and 1/12 turn an hour, no drift, met", () => {
    expect(healthy).toMatchObject({ verdict: "clear", stop: "certified", requested: [0, 24], verified: [0, 24], verifiedExact: "24", trainRatio: "60", motionRatio: "12", exceeds: null });
    expect(healthy.escapement).toMatchObject({ stop: "certified", teeth: 1 });
    expect(healthy.escapeTurnsPerHour).toEqual(["60", "60"]);
    expect(healthy.minuteTurnsPerHour).toEqual(["1", "1"]);
    expect(healthy.hourTurnsPerHour).toEqual(["1/12", "1/12"]);
    expect(healthy.driftPerDay).toEqual({ minute: ["0", "0"], hour: ["0", "0"] });
    expect(statuses(healthy)).toEqual(["met", "met", "met", "met", "met"]);
    expect(read(copy(healthy.witness))).toMatchObject({ ok: true, stop: "certified", verdict: "clear", verified: [0, 24], escapement: "re-read", status: ["met", "met", "met", "met", "met"] });
    expect(checkGoingTrainWitness(copy(healthy.witness))).toMatchObject({ ok: true, escapement: "digest-only" });
  });
  it("each mesh: standard centre distance m(Z + z)/2 and its depth loss, exactly; backlash opened by 2Δa·91/250; play in arcmin", () => {
    expect(healthy.meshes.map((m) => [m.id, m.standard, m.depthLoss])).toEqual([["centre-third", "18000", "40"], ["third-escape", "13600", "30"], ["cannon-minute", "7200", "30"], ["pinion-hour", "7200", "30"]]);
    expect(healthy.meshes[0]!.backlash).toEqual(["20", "1978/25"]); // 20 .. 50 + 2·40·91/250 = 79.12
    // The minute hand's play: Σ j/(r·speed), turned to minutes of arc: centre-third (20/16000 rad ≈ 4.30′) plus third-escape (15/96000 rad ≈ 0.54′).
    const lo = 20 / 16000 + 15 / 96000;
    expect(ratNumber(healthy.play.minute[0])).toBeCloseTo((lo * 10800) / Math.PI, 9);
    expect(healthy.rows[3]!.status).toBe("met");
  });
  it("a 59-tooth third wheel: the hands gain exactly 86400/59 s a day; out of ±30 s after 59/120 h: short, witnessed", () => {
    expect(w59).toMatchObject({ verdict: "not_proven", stop: "drift-exceeds", trainRatio: "59", verifiedExact: "59/120", exceeds: { hand: "minute", at: "59/120" } });
    expect(w59.minuteTurnsPerHour).toEqual(["60/59", "60/59"]);
    expect(w59.driftPerDay!.minute).toEqual(["86400/59", "86400/59"]);
    expect(ratNumber(w59.driftPerDay!.minute[0])).toBeCloseTo(1464.4068, 3);
    expect(w59.verified[1]).toBeLessThanOrEqual(59 / 120);
    expect(59 / 120 - w59.verified[1]).toBeLessThan(2 ** -29);
    expect(statuses(w59)).toEqual(["short", "short", "met", "met", "met"]);
    expect(read(copy(w59.witness))).toMatchObject({ ok: true, stop: "drift-exceeds", status: ["short", "short", "met", "met", "met"] });
  });
  it("a 61-tooth third wheel loses 86400/61 s a day", () => {
    const a = run({ train: [GOING_TRAIN_BASE.train[0]!, { ...GOING_TRAIN_BASE.train[1]!, driver: 61, centreDistanceMicro: 13_830 }] });
    expect(a.driftPerDay!.minute).toEqual(["-86400/61", "-86400/61"]);
    expect(a.rows[0]!.status).toBe("short");
    expect(read(copy(a.witness)).ok).toBe(true);
  });
  it("motion work 11:1: the minute hand is met, the hour hand gains 86400/11 s a day: short", () => {
    expect(m11).toMatchObject({ stop: "drift-exceeds", motionRatio: "11", exceeds: { hand: "hour", at: "11/120" } });
    expect(m11.hourTurnsPerHour).toEqual(["1/11", "1/11"]);
    expect(m11.driftPerDay).toEqual({ minute: ["0", "0"], hour: ["86400/11", "86400/11"] });
    expect(statuses(m11).slice(0, 2)).toEqual(["met", "short"]);
    expect(read(copy(m11.witness))).toMatchObject({ ok: true, stop: "drift-exceeds" });
  });
  it("a period of 2 s ± 2 ms: the drift band straddles ±30 s a day: not proven, verified to 333/40 h only", () => {
    expect(straddle).toMatchObject({ verdict: "not_proven", stop: "drift-unresolved", verifiedExact: "333/40", exceeds: null });
    expect(straddle.driftPerDay!.minute).toEqual(["-86400/1001", "3200/37"]);
    expect(statuses(straddle).slice(0, 2)).toEqual(["not_proven", "not_proven"]);
    expect(read(copy(straddle.witness))).toMatchObject({ ok: true, stop: "drift-unresolved", verified: [0, straddle.verified[1]] });
    // A tighter period proves it: 2 s ± 0.5 ms keeps within ±21.6 s a day.
    expect(run({ periodMicros: [1_999_500, 2_000_500] })).toMatchObject({ stop: "certified", verdict: "clear" });
  });
  it("a centre distance under standard: the teeth bottom, the train jams: Blocked, the reader accepts an empty range", () => {
    expect(jammed).toMatchObject({ verdict: "blocked", stop: "mesh-jam", verified: [0, 0] });
    expect(jammed.meshes[0]!.depthLoss).toBe("-20");
    expect(read(copy(jammed.witness))).toMatchObject({ ok: true, verdict: "blocked", verified: [0, 0] });
    const shallow = run({ train: [{ ...GOING_TRAIN_BASE.train[0]!, centreDistanceMicro: 18_200 }, GOING_TRAIN_BASE.train[1]!] });
    expect(shallow).toMatchObject({ verdict: "not_proven", stop: "mesh-shallow" });
    expect(read(copy(shallow.witness)).ok).toBe(true);
  });
  it("the escapement decides: a worn pallet (wheel runs) is not proven; a wrong span is Blocked; a fast pendulum is caught", () => {
    const worn = run({ escapement: { ...GOING_TRAIN_BASE.escapement, wear: { exit: 2.6 } } });
    expect(worn).toMatchObject({ verdict: "not_proven", stop: "escapement-not-proven", minuteTurnsPerHour: null });
    expect(read(copy(worn.witness)).ok).toBe(true);
    const wrong = run({ escapement: { ...GOING_TRAIN_BASE.escapement, span: 3 } });
    expect(wrong).toMatchObject({ verdict: "blocked", stop: "escapement-blocked" });
    expect(read(copy(wrong.witness)).ok).toBe(true);
    const fast = run({ periodMicros: 300_000 });
    expect(fast).toMatchObject({ stop: "pendulum-too-fast" });
    expect(read(copy(fast.witness)).ok).toBe(true);
  });
  it("a stale answer, and the digest's own SHA-256", () => {
    expect(goingTrainCurrent(healthy, { ...GOING_TRAIN_BASE })).toBe(true);
    expect(goingTrainCurrent(healthy, { ...GOING_TRAIN_BASE, ...GOING_TRAIN_PRESETS["wheel-59"] })).toBe(false);
    const { digest, ...body } = copy(healthy.witness);
    expect(goingSha(body)).toBe(digest);
  });
});

describe("the second reader refuses forged going-train witnesses", () => {
  const tampers: [string, () => any, string][] = [
    ["a forged tooth count (third wheel 59, claims kept)", () => { const w = copy(healthy.witness); w.fixture.train[1].driver = 59; return reseal(w); }, "ratio"],
    ["a forged ratio", () => { const w = copy(w59.witness); w.claims.trainRatio = "60"; return reseal(w); }, "ratio"],
    ["a forged motion ratio", () => { const w = copy(m11.witness); w.claims.motionRatio = "12"; return reseal(w); }, "ratio"],
    ["forged turns an hour", () => { const w = copy(w59.witness); w.claims.minuteTurnsPerHour = ["1", "1"]; return reseal(w); }, "ratio"],
    ["a false met on the 59-tooth wheel", () => { const w = copy(w59.witness); w.claims.rows[0].status = "met"; return reseal(w); }, "rows"],
    ["forged drift", () => { const w = copy(w59.witness); w.claims.driftPerDay.minute = ["86400/60", "86400/60"]; return reseal(w); }, "drift"],
    ["a forged verified range", () => { const w = copy(w59.witness); w.claims.verified = [0, 24]; w.claims.verifiedExact = "24"; return reseal(w); }, "range"],
    ["a forged verdict", () => { const w = copy(straddle.witness); w.claims.verdict = "clear"; return reseal(w); }, "verdict"],
    ["a forged stop (straddle claims certified)", () => { const w = copy(straddle.witness); w.claims.stop = "certified"; return reseal(w); }, "stop"],
    ["a forged out-of-tolerance hour", () => { const w = copy(w59.witness); w.claims.exceeds.at = "1"; return reseal(w); }, "stop"],
    ["a forged depth loss", () => { const w = copy(jammed.witness); w.claims.meshes[0].depthLoss = "20"; return reseal(w); }, "mesh"],
    ["forged hand play", () => { const w = copy(healthy.witness); w.claims.play.hour = ["0", "1"]; return reseal(w); }, "play"],
    ["a forged escapement count", () => { const w = copy(healthy.witness); w.claims.escapement.teeth = 2; return reseal(w); }, "escapement"],
    ["an escapement witness from another escapement", () => { const w = copy(healthy.witness); w.escapement = copy(run({ escapement: { ...GOING_TRAIN_BASE.escapement, recoil: 0 } }).witness).escapement; return reseal(w); }, "escapement"],
    ["an escapement witness edited and resealed (its reader refuses)", () => { const w = copy(healthy.witness); const e = w.escapement; e.claims.count = { teeth: 2, atLeast: false }; const { digest: _d, ...eb } = e; e.digest = goingSha(eb); w.claims.escapement.teeth = 2; return reseal(w); }, "escapement"],
    ["a stale digest (period edited, not resealed)", () => { const w = copy(healthy.witness); w.fixture.periodMicros = 2_000_100; return w; }, "digest"],
    ["a valid fixture claimed invalid", () => { const w = copy(healthy.witness); w.claims.stop = "fixture-invalid"; return reseal(w); }, "fixture"],
    ["an extra claim", () => { const w = copy(healthy.witness); w.claims.guarantee = "lifetime"; return reseal(w); }, "claims"],
  ];
  for (const [name, make, fault] of tampers) it(`${name}: ${fault}`, () => {
    const c = read(make());
    expect(c.ok).toBe(false);
    expect((c as { fault: string }).fault).toBe(fault);
  });
  it(`${tampers.length} tampers, every one refused`, () => expect(tampers.length).toBeGreaterThanOrEqual(12));
});
