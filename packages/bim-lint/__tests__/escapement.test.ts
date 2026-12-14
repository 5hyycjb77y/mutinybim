/** @jest-environment node */
import { checkEscapement, escapementCurrent, escapementDigest, ESCAPEMENT_BASE, ESCAPEMENT_PRESETS, type EscapementFixture, type EscapementWitness } from "../src/geometry/escapement";

// "The Escapement" (toy № 63, corpus row M358): a pendulum-driven anchor over one double swing. The phase sequence
// lock → unlock → impulse → drop → lock and its mirror, one tooth per double swing (met / short / not proven), the
const run = (o: Partial<EscapementFixture> = {}) => checkEscapement({ ...ESCAPEMENT_BASE, ...o });
const copy = (w: EscapementWitness): any => JSON.parse(JSON.stringify(w));
const healthy = run(ESCAPEMENT_PRESETS.healthy), worn = run(ESCAPEMENT_PRESETS.worn), short = run(ESCAPEMENT_PRESETS["short-arc"]);
const edge = run(ESCAPEMENT_PRESETS.edge), deadbeat = run(ESCAPEMENT_PRESETS.deadbeat), trip = run({ wear: { exit: 2 } });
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
  });
  it("deadbeat: no recoil, the wheel stands still while locked", () => {
    expect(deadbeat).toMatchObject({ verdict: "clear", cycle: true, count: { teeth: 1 } });
    const lockX = deadbeat.cells.filter((c) => c.leg === "forward" && c.pallet === "exit" && c.phase === "lock");
    expect(lockX.at(-1)!.psi[1] - lockX[0]!.psi[0]).toBeLessThan(1e-8);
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
  });
  it("too small an arc: the pallet never unlocks; the swing is proven whole (Clear) and the count is 0: short, not a stop", () => {
    expect(short.verified[1]).toBeCloseTo(1.6, 12);
    expect(short).toMatchObject({ verdict: "clear", stop: "certified", count: { teeth: 0, atLeast: false }, cycle: false });
    expect(short.sequence.map((s) => s.phase)).toEqual(["lock", "lock"]);
    expect(short.rows.map((r) => [r.status, r.achieved])).toEqual([["short", [0, 0]]]);
  });
  it("a drop lock at the proof's edge: lock or impulse face undecided at 0.02°: not proven, the verified range a prefix; finer resolves it", () => {
    expect(edge).toMatchObject({ verdict: "not_proven", stop: "lock-margin-unresolved", count: { teeth: null } });
    const l = edge.stopCell!.drop!.landLam;
    expect(l[0]).toBeLessThan(0); expect(l[1]).toBeGreaterThan(0);
    expect(edge.verified[1]).toBeGreaterThan(0); expect(edge.verified[1]).toBeLessThan(16);
    expect(edge.rows.map((r) => r.status)).toEqual(["not_proven", "not_proven"]);
    const fine = run({ ...ESCAPEMENT_PRESETS.edge, resolution: 0.0005 });
    expect(fine).toMatchObject({ verdict: "clear", count: { teeth: 1 } });
    expect(fine.rows[1]!.status).toBe("met");
  });
  it("a trip: the drop lands on the impulse face (short) and is pushed back to the lock; the count still holds", () => {
    expect(trip).toMatchObject({ verdict: "clear", cycle: false, count: { teeth: 1 } });
    expect(trip.rows.map((r) => r.status)).toEqual(["met", "short"]);
    expect(phases(trip, "forward")).toContain("push-back exit");
  });
  it("no torque to hold the wheel: cam-lift-off at the first cell; the reader accepts 0° of swing", () => {
    const slack = run({ torque: [-0.1, 1] });
    expect(slack).toMatchObject({ verdict: "not_proven", stop: "cam-lift-off", verified: [0, 0] });
  });
  it("a stale answer: change the fixture after the check and the old answer is no longer current", () => {
    expect(escapementCurrent(healthy, { ...ESCAPEMENT_BASE })).toBe(true);
    expect(escapementCurrent(healthy, { ...ESCAPEMENT_BASE, arc: 3.9 })).toBe(false);
  });
  it("the digest hashes the declared fixture and the stored numbers only (2^-30 grid), as bim-kernel's canonical JSON", () => {
    const { digest, ...body } = copy(healthy.witness);
    expect(escapementDigest(body)).toBe(digest);
    const G = 2 ** 30;
    for (const c of healthy.cells.slice(0, 50)) for (const x of [...c.lamE, ...c.lamX, ...c.psi]) expect(Number.isInteger(x * G)).toBe(true);
  });
});

