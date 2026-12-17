/** @jest-environment node */
import { checkEscapement, escapementCurrent, escapementDigest, ESCAPEMENT_BASE, ESCAPEMENT_PRESETS, type EscapementFixture, type EscapementWitness } from "../src/geometry/escapement";
import { checkEscapementWitness, escapementSha } from "../src/geometry/escapement-witness";

// "The Escapement" (toy № 63, corpus row M358): a pendulum-driven anchor over one double swing. The phase sequence
// lock → unlock → impulse → drop → lock and its mirror, one tooth per double swing (met / short / not proven), the
// drop against its closed form, re-derived by escapement-witness.ts, which imports nothing.
const run = (o: Partial<EscapementFixture> = {}) => checkEscapement({ ...ESCAPEMENT_BASE, ...o });
const copy = (w: EscapementWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: escapementDigest(body) }; };
const healthy = run(ESCAPEMENT_PRESETS.healthy), worn = run(ESCAPEMENT_PRESETS.worn), short = run(ESCAPEMENT_PRESETS["short-arc"]);
const edge = run(ESCAPEMENT_PRESETS.edge), deadbeat = run(ESCAPEMENT_PRESETS.deadbeat), trip = run({ wear: { exit: 2 } });
const wrong = run(ESCAPEMENT_PRESETS["wrong-span"]), grazing = run({ span: 3.28 });
const phases = (a: typeof healthy, leg: string) => a.sequence.filter((s) => s.leg === leg).map((s) => `${s.phase} ${s.pallet}`);

describe("the escapement: one double swing, proven cell by cell", () => {
  it("a healthy recoil anchor: lock, unlock, impulse, drop, lock on each leg; one tooth per double swing, met", () => {
    expect(healthy).toMatchObject({ verdict: "clear", stop: "certified", requested: [0, 16], verified: [0, 16], cycle: true, count: { teeth: 1, atLeast: false } });
    expect(phases(healthy, "forward")).toEqual(["lock entry", "unlock entry", "impulse entry", "drop entry", "lock exit"]);
    expect(phases(healthy, "return")).toEqual(["lock exit", "unlock exit", "impulse exit", "drop exit", "lock entry"]);
    expect(healthy.rows.map((r) => [r.id, r.status])).toEqual([["one-tooth-per-double-swing", "met"], ["drop-lands-on-lock", "met"]]);
    // Recoil: locked on the exit pallet as the pendulum runs on to the right extreme, the wheel is pushed back.
    const lockX = healthy.cells.filter((c) => c.leg === "forward" && c.pallet === "exit" && c.phase === "lock");
    expect(lockX.at(-1)!.psi[1]).toBeLessThan(lockX[0]!.psi[0]);
    expect(checkEscapementWitness(copy(healthy.witness))).toMatchObject({ ok: true, cells: 800, stop: "certified", verdict: "clear", teeth: 1, status: ["met", "met"] });
  });
  it("deadbeat: no recoil, the wheel stands still while locked", () => {
    expect(deadbeat).toMatchObject({ verdict: "clear", cycle: true, count: { teeth: 1 } });
    const lockX = deadbeat.cells.filter((c) => c.leg === "forward" && c.pallet === "exit" && c.phase === "lock");
    expect(lockX.at(-1)!.psi[1] - lockX[0]!.psi[0]).toBeLessThan(1e-8);
    expect(checkEscapementWitness(copy(deadbeat.witness)).ok).toBe(true);
  });
  it("the drop: each free turn's enclosure holds the closed form ((θQ − κλQ*) − (θP + w)) mod p; deadbeat p/2 − w", () => {
    for (const a of [healthy, deadbeat, trip]) for (const d of a.drops) {
      expect(d.advance![0]).toBeLessThanOrEqual(d.closedForm);
      expect(d.advance![1]).toBeGreaterThanOrEqual(d.closedForm);
      expect(d.advance![1] - d.advance![0]).toBeLessThan(0.05);
    }
    expect(deadbeat.drops.map((d) => d.closedForm)).toEqual([3, 3]);
  });
  it("a worn exit pallet: the second tooth escapes at the swing angle of the first drop: short, the wheel runs", () => {
    expect(worn).toMatchObject({ verdict: "not_proven", stop: "escape-run", count: { teeth: 2, atLeast: true } });
    expect(worn.rows.map((r) => r.status)).toEqual(["short", "short"]);
    expect(worn.rows[0]!.achieved).toEqual([2, null]);
    const at = worn.stopCell!;
    expect(at.drop).toMatchObject({ from: "entry", to: "exit", released: 0, landing: "escape", lander: null });
    expect(at.drop!.landLam[1]).toBeLessThan(-ESCAPEMENT_BASE.lift);
    // The escape is bracketed in one cell of the proof's resolution, around asin((L + H)/ρ) = 2.75°.
    expect(at.a[0]).toBeLessThan(2.76); expect(at.a[1]).toBeGreaterThan(2.74);
    expect(worn.verified[1]).toBeCloseTo(at.a[0] + 4, 9);
    expect(checkEscapementWitness(copy(worn.witness))).toMatchObject({ ok: true, stop: "escape-run", teeth: 2, status: ["short", "short"] });
  });
  it("too small an arc: the pallet never unlocks; the swing is proven whole (Clear) and the count is 0: short, not a stop", () => {
    expect(short.verified[1]).toBeCloseTo(1.6, 12);
    expect(short).toMatchObject({ verdict: "clear", stop: "certified", count: { teeth: 0, atLeast: false }, cycle: false });
    expect(short.sequence.map((s) => s.phase)).toEqual(["lock", "lock"]);
    expect(short.rows.map((r) => [r.status, r.achieved])).toEqual([["short", [0, 0]]]);
    expect(checkEscapementWitness(copy(short.witness))).toMatchObject({ ok: true, teeth: 0, status: ["short"] });
  });
  it("a drop lock at the proof's edge: lock or impulse face undecided at 0.02°: not proven, the verified range a prefix; finer resolves it", () => {
    expect(edge).toMatchObject({ verdict: "not_proven", stop: "lock-margin-unresolved", count: { teeth: null } });
    const l = edge.stopCell!.drop!.landLam;
    expect(l[0]).toBeLessThan(0); expect(l[1]).toBeGreaterThan(0);
    expect(edge.verified[1]).toBeGreaterThan(0); expect(edge.verified[1]).toBeLessThan(16);
    expect(edge.rows.map((r) => r.status)).toEqual(["not_proven", "not_proven"]);
    expect(checkEscapementWitness(copy(edge.witness))).toMatchObject({ ok: true, stop: "lock-margin-unresolved", status: ["not_proven", "not_proven"] });
    const fine = run({ ...ESCAPEMENT_PRESETS.edge, resolution: 0.0005 });
    expect(fine).toMatchObject({ verdict: "clear", count: { teeth: 1 } });
    expect(fine.rows[1]!.status).toBe("met");
  });
  it("a trip: the drop lands on the impulse face (short) and is pushed back to the lock; the count still holds", () => {
    expect(trip).toMatchObject({ verdict: "clear", cycle: false, count: { teeth: 1 } });
    expect(trip.rows.map((r) => r.status)).toEqual(["met", "short"]);
    expect(phases(trip, "forward")).toContain("push-back exit");
    expect(checkEscapementWitness(copy(trip.witness)).ok).toBe(true);
  });
  it("no torque to hold the wheel: cam-lift-off at the first cell; the reader accepts 0° of swing", () => {
    const slack = run({ torque: [-0.1, 1] });
    expect(slack).toMatchObject({ verdict: "not_proven", stop: "cam-lift-off", verified: [0, 0] });
    expect(checkEscapementWitness(copy(slack.witness))).toMatchObject({ ok: true, verified: [0, 0], cells: 0 });
  });
  it("a wrong pallet span (3 pitches, not 3½): the look-ahead proves a tooth inside the exit pallet: Blocked, with its swing angle", () => {
    expect(wrong).toMatchObject({ verdict: "blocked", stop: "contact", count: { teeth: null } });
    // The verified range ends where the tooth may first touch (α = 0, λE = λX); the proven pose is a cell or two on.
    expect(wrong.verified[1]).toBeCloseTo(3.98, 9);
    expect(wrong.lookahead!.length).toBeGreaterThanOrEqual(1);
    expect(wrong.lookahead![0]!.clash).toEqual({ pallet: "exit", tooth: 3 });
    expect(wrong.stopCell).toMatchObject({ leg: "forward", phase: "lock", clash: { pallet: "exit", tooth: 3 } });
    expect(wrong.stopCell!.a[0]).toBeGreaterThanOrEqual(wrong.lookahead![0]!.a[1]);
    expect(wrong.stopCell!.a[1]).toBeLessThan(0.1);
    expect(checkEscapementWitness(copy(wrong.witness))).toMatchObject({ ok: true, stop: "contact", verdict: "blocked", verified: [0, wrong.verified[1]] });
    // Other wrong spans: Blocked too, the reader agreeing.
    for (const span of [3.1, 3.2, 3.8, 4]) {
      const a = run({ span });
      expect([span, a.verdict, a.stop]).toEqual([span, "blocked", "contact"]);
      expect(checkEscapementWitness(copy(a.witness)).ok).toBe(true);
    }
  });
  it("a tooth grazing a pallet at the resolution: no cell proves the contact; Not proven, as before the look-ahead", () => {
    expect(grazing).toMatchObject({ verdict: "not_proven", stop: "contact-possible" });
    expect(grazing.lookahead).toBeUndefined();
    expect(checkEscapementWitness(copy(grazing.witness))).toMatchObject({ ok: true, stop: "contact-possible", verdict: "not_proven" });
  });
  it("a stale answer: change the fixture after the check and the old answer is no longer current", () => {
    expect(escapementCurrent(healthy, { ...ESCAPEMENT_BASE })).toBe(true);
    expect(escapementCurrent(healthy, { ...ESCAPEMENT_BASE, arc: 3.9 })).toBe(false);
  });
  it("the digest hashes the declared fixture and the stored numbers only (2^-30 grid), with the checker's own SHA-256", () => {
    const { digest, ...body } = copy(healthy.witness);
    expect(escapementSha(body)).toBe(digest);
    const G = 2 ** 30;
    for (const c of healthy.cells.slice(0, 50)) for (const x of [...c.lamE, ...c.lamX, ...c.psi]) expect(Number.isInteger(x * G)).toBe(true);
  });
});

describe("the second reader refuses forged escapement witnesses", () => {
  const firstOf = (w: any, phase: string) => w.cells.findIndex((c: any) => c.phase === phase);
  const tampers: [string, () => any, string][] = [
    ["a forged tooth count", () => { const w = copy(healthy.witness); w.fixture.teeth = 29; return reseal(w); }, "wheel"],
    ["a forged lock depth", () => { const w = copy(healthy.witness); w.fixture.lockDepth = 0.3; return reseal(w); }, "enclosure"],
    ["a false met on the worn pallet", () => { const w = copy(worn.witness); w.claims.rows[0].status = "met"; return reseal(w); }, "rows"],
    ["a skipped phase (impulse relabelled lock)", () => { const w = copy(healthy.witness); for (const c of w.cells) if (c.phase === "impulse") c.phase = "lock"; return reseal(w); }, "phase"],
    ["a skipped cell (the unlock deleted)", () => { const w = copy(healthy.witness); w.cells.splice(firstOf(w, "unlock"), 1); return reseal(w); }, "tiling"],
    ["a forged drop (the free turn moved a degree)", () => { const w = copy(healthy.witness); const d = w.cells[firstOf(w, "drop")].drop; d.advance = [d.advance[0] + 1, d.advance[1] + 1]; return reseal(w); }, "drop"],
    ["a forged landing tooth", () => { const w = copy(healthy.witness); w.cells[firstOf(w, "drop")].drop.lander += 1; return reseal(w); }, "drop"],
    ["a forged count (worn claims one tooth)", () => { const w = copy(worn.witness); w.claims.count = { teeth: 1, atLeast: false }; return reseal(w); }, "count"],
    ["a narrowed λ enclosure", () => { const w = copy(healthy.witness); const l = w.cells[10].lamE, m = (l[0] + l[1]) / 2; w.cells[10].lamE = [m, m]; return reseal(w); }, "enclosure"],
    ["a forged verdict (worn claims clear)", () => { const w = copy(worn.witness); w.claims.verdict = "clear"; return reseal(w); }, "verdict"],
    ["a forged verified range", () => { const w = copy(worn.witness); w.claims.verified = [0, 16]; return reseal(w); }, "range"],
    ["a forged wheel band", () => { const w = copy(healthy.witness); w.cells[5].psi = [w.cells[5].psi[0] + 0.5, w.cells[5].psi[1] + 0.5]; return reseal(w); }, "wheel"],
    ["a forged stop (the edge claims an escape)", () => { const w = copy(edge.witness); w.claims.stop = "escape-run"; return reseal(w); }, "stop"],
    ["a forged landing (the worn escape claims a lock)", () => { const w = copy(worn.witness); w.claims.stopCell.drop.landing = "lock"; return reseal(w); }, "drop"],
    ["a slack torque claimed certified", () => { const w = copy(healthy.witness); w.fixture.torque = [-1, 1]; return reseal(w); }, "stop"],
    ["a truncated swing still claiming certified", () => { const w = copy(healthy.witness); w.cells.splice(700); return reseal(w); }, "stop"],
    ["a forged cycle", () => { const w = copy(short.witness); w.claims.cycle = true; return reseal(w); }, "sequence"],
    ["a forged drop-lock row", () => { const w = copy(edge.witness); w.claims.rows[1].achieved = [0.001, 0.006]; w.claims.rows[1].status = "met"; return reseal(w); }, "rows"],
    ["a stale digest (lock depth edited, not resealed)", () => { const w = copy(healthy.witness); w.fixture.lockDepth = 0.25; return w; }, "digest"],
    // The look-ahead's Blocked witness (wrong pallet span).
    ["a Blocked contact with its look-ahead deleted", () => { const w = copy(wrong.witness); delete w.claims.lookahead; return reseal(w); }, "stop"],
    ["a look-ahead on a stop that is not a contact", () => { const w = copy(grazing.witness); w.claims.lookahead = copy(wrong.witness).claims.lookahead; return reseal(w); }, "stop"],
    ["a forged look-ahead wheel band", () => { const w = copy(wrong.witness); const c = w.claims.lookahead[0]; c.psi = [c.psi[0] + 0.3, c.psi[1] + 0.3]; return reseal(w); }, "wheel"],
    ["a look-ahead cell out of the swing's order", () => { const w = copy(wrong.witness); const c = w.claims.lookahead[0]; c.a = [c.a[0] + 0.02, c.a[1] + 0.02]; return reseal(w); }, "tiling"],
    ["a first look-ahead cell with its clash removed", () => { const w = copy(wrong.witness); delete w.claims.lookahead[0].clash; return reseal(w); }, "clash"],
    ["a forged clash tooth on the look-ahead", () => { const w = copy(wrong.witness); w.claims.lookahead[0].clash.tooth = 7; return reseal(w); }, "clash"],
    ["a forged contact tooth on the stop cell", () => { const w = copy(wrong.witness); w.claims.stopCell.clash.tooth = 7; return reseal(w); }, "clash"],
    ["a proven contact moved a cell earlier (the look-ahead's last cell dropped)", () => { const w = copy(wrong.witness); const la = w.claims.lookahead; if (la.length > 1) la.pop(); else { w.claims.stopCell = la[0]; w.claims.lookahead = undefined; } return reseal(w); }, "stop"],
    ["the Blocked look-ahead claimed clear", () => { const w = copy(wrong.witness); w.claims.verdict = "clear"; return reseal(w); }, "verdict"],
    ["a look-ahead whose engaged tooth is forged", () => { const w = copy(wrong.witness); w.claims.lookahead[0].tooth = 1; return reseal(w); }, "phase"],
  ];
  for (const [name, make, fault] of tampers) it(`${name}: ${fault}`, () => {
    const c = checkEscapementWitness(make());
    expect(c.ok).toBe(false);
    expect((c as { fault: string }).fault).toBe(fault);
  });
  it(`${tampers.length} tampers, every one refused`, () => expect(tampers.length).toBeGreaterThanOrEqual(12));
});
