/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove } from "../src";
import { checkHandoff, handoffDigest, handoffVehicleTravel, HANDOFF_STAGES, type HandoffWitness } from "../src/geometry/conveyor";
import { checkHandoffWitness, handoffSha } from "../src/geometry/conveyor-witness";
import { SUITCASE_BASE, suitcaseScene, type SuitcaseSetup } from "../src/geometry/conveyor-templates";

// Millisecond ceilings hold on calibrated machines; shared CI runners set MUTINYBIM_PERF_BUDGETS=relative.
const ABSOLUTE_BUDGETS = process.env.MUTINYBIM_PERF_BUDGETS !== "relative";

// "The Last Suitcase" (toy № 59): № 48's baggage train stops, its second cart's end band hands a suitcase to a roller
// bed (M238), and a pivot arm (M274) sweeps it into a chute. Does it land there? met / short / not proven, re-derived
// by conveyor-witness.ts, which imports nothing.
const run = (over: Partial<SuitcaseSetup> = {}) => {
  const { path, fixture } = suitcaseScene({ ...SUITCASE_BASE, ...over });
  const result = checkSweptPath(path);
  return { path, result, answer: checkHandoff(path, result, fixture) };
};
const copy = (w: HandoffWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: handoffDigest(body) }; };
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };

const inside = run(), straddle = run({ resolution: 1000 }), jam = run({ stop: 14600 }), narrow = run({ chuteWidth: 600 }), past = run({ armLength: 800 });

describe("the baggage handoff: cart band → bag → rollers → arm → chute", () => {
  it("a good stop: the bag lands wholly in the chute (met), every stage re-derived by the second reader", () => {
    const a = inside.answer;
    expect(a.verdict).toBe("clear");
    expect(a.stop).toBe("pushed-to-arm");
    expect(a.row.status).toBe("met");
    expect(a.verified).toEqual([...HANDOFF_STAGES]);
    const c = checkHandoffWitness(copy(a.witness));
    expect(c).toMatchObject({ ok: true, accepted: [...HANDOFF_STAGES], status: "met" });
  });
  it("the vehicle band is carried through every stage: the cart band's width reaches the final footprint", () => {
    const w = (x: readonly [number, number]) => x[1] - x[0];
    const fine = inside.answer.claims, coarse = straddle.answer.claims;
    // At the proof's own 5 mm the cart band is the pad (2 mm, 6e-4 rad) and little more; at 1000 mm it is wide.
    expect(w(fine.cart!.y)).toBeLessThan(4.01);
    expect(w(coarse.cart!.y)).toBeGreaterThan(100);
    // The bag's start along the bed, on the rollers, and along the arm all inherit it.
    expect(w(coarse.bagStart!.u)).toBeGreaterThan(100);
    expect(w(coarse.rollers!.u)).toBeCloseTo(w(coarse.bagStart!.u), 3);
    expect(w(coarse.diverter!.s!)).toBeCloseTo(w(coarse.rollers!.u), 3);
    expect(w(coarse.diverter!.corners![0]!.u)).toBeGreaterThan(w(fine.diverter!.corners![0]!.u) * 10);
  });
  it("the handoff names the vehicle answer it consumed: its travel digest is checkVehicleMove's", () => {
    const { path } = suitcaseScene(SUITCASE_BASE);
    const v = checkVehicleMove(empty, { kind: "vehicle", vehicle: path.vehicle, start: path.start, segments: path.segments, obstacles: path.obstacles }, []);
    expect(handoffSha(handoffVehicleTravel(path, inside.result))).toBe(v.proof.witness.travelDigest);
    expect(inside.answer.claims.vehicleDigest).toBe(v.proof.witness.travelDigest);
  });
  it("a loose vehicle band straddles the chute's edge (not proven); tightening the resolution resolves it either way", () => {
    expect(straddle.answer.row.status).toBe("not_proven");
    expect(straddle.answer.verified).toEqual(["cart", "bag-start", "rollers", "diverter"]);
    expect(checkHandoffWitness(copy(straddle.answer.witness))).toMatchObject({ ok: true, accepted: ["cart", "bag-start", "rollers", "diverter"], status: "not_proven" });
    expect(run({ resolution: 5 }).answer.row.status).toBe("met");
    // The chute's edge moved 40 mm in: coarse still straddles, fine resolves the other way, a witnessed miss.
    expect(run({ chuteFrom: 1140, resolution: 1000 }).answer.row.status).toBe("not_proven");
    const other = run({ chuteFrom: 1140 }).answer;
    expect(other.row.status).toBe("short");
    expect(other.row.witness!.outside).toEqual({ index: 3, edge: "u0" });
    expect(checkHandoffWitness(copy(other.witness))).toMatchObject({ ok: true, status: "short" });
  });
  it("the train stops 0.4 m short: the bag meets a guide rail's end and jams at the mouth (short, witnessed)", () => {
    const a = jam.answer;
    expect(a.claims.bagStart!.entry).toBe("jams");
    expect(a.stop).toBe("jammed-at-mouth");
    expect(a.row.status).toBe("short");
    expect(a.verified).toEqual(["cart", "bag-start", "row"]);
    expect(checkHandoffWitness(copy(a.witness))).toMatchObject({ ok: true, accepted: ["cart", "bag-start", "row"], status: "short" });
  });
  it("a short arm never reaches the bag: it rides on down the guided channel (short); a narrow chute leaves a corner out (short)", () => {
    expect(past.answer.stop).toBe("rides-past-arm");
    expect(past.answer.row).toMatchObject({ status: "short", witness: { kind: "channel", outside: { edge: "v1" } } });
    expect(checkHandoffWitness(copy(past.answer.witness))).toMatchObject({ ok: true, status: "short" });
    expect(narrow.answer.row).toMatchObject({ status: "short", witness: { outside: { edge: "u1" } } });
    expect(checkHandoffWitness(copy(narrow.answer.witness))).toMatchObject({ ok: true, status: "short" });
  });
  it("an arm that meets the bag only at its tip is not modelled: not proven, the reader accepts the prefix to the rollers", () => {
    const a = run({ armLength: 1800 }).answer;
    expect(a.stop).toBe("arm-contact-unmodelled");
    expect(checkHandoffWitness(copy(a.witness))).toMatchObject({ ok: true, accepted: ["cart", "bag-start", "rollers"], status: "not_proven" });
  });
  it("a train that hits the pillar hands over nothing: not proven, and the reader accepts an EMPTY prefix", () => {
    const { path, fixture } = suitcaseScene(SUITCASE_BASE);
    const hit = { ...path, obstacles: [...path.obstacles, { id: "trolley", kind: "post" as const, at: [-3000, 6000] as const, radius: 300, z: [0, 2000] as const }] };
    const r = checkSweptPath(hit), a = checkHandoff(hit, r, fixture);
    expect(r.state).toBe("blocked");
    expect(a.stop).toBe("vehicle-not-proven");
    expect(a.verified).toEqual([]);
    expect(checkHandoffWitness(copy(a.witness))).toMatchObject({ ok: true, accepted: [], status: "not_proven" });
  });
  it("the second reader re-derives a handoff in well under 5 s", () => {
    const t0 = performance.now();
    for (const x of [inside, straddle, jam, narrow, past]) expect(checkHandoffWitness(copy(x.answer.witness)).ok).toBe(true);
    if (ABSOLUTE_BUDGETS) expect(performance.now() - t0).toBeLessThan(5000);
  });
});

describe("handoff witnesses: tampered ones are refused (each re-sealed, so it is the claim that fails)", () => {
  const refused = (w: any, stage?: string) => {
    const c = checkHandoffWitness(w);
    expect(c.ok).toBe(false);
    if (stage && !c.ok) expect(c.fault).toBe(stage);
    return c;
  };
  it("1. a forged vehicle end pose (the cart band moved 5 mm)", () => {
    const w = copy(inside.answer.witness); w.claims.cart.x = w.claims.cart.x.map((v: number) => v + 5);
    expect(refused(reseal(w), "cart").accepted).toEqual([]);
  });
  it("2. a forged bag offset on the deck", () => {
    const w = copy(inside.answer.witness); w.fixture.onDeck.x += 30;
    expect(refused(reseal(w), "bag-start").accepted).toEqual(["cart"]);
  });
  it("3. a forged guide gap", () => {
    const w = copy(inside.answer.witness); w.fixture.bed.guideGap = 600;
    refused(reseal(w));
  });
  it("4. a false met on a band that straddles the chute's edge", () => {
    const w = copy(straddle.answer.witness); w.claims.row.status = "met"; w.claims.verified = [...HANDOFF_STAGES];
    expect(refused(reseal(w), "row").accepted).toEqual(["cart", "bag-start", "rollers", "diverter"]);
  });
  it("5. a false short on a bag that lands", () => {
    const w = copy(inside.answer.witness); w.claims.row.status = "short"; w.claims.row.witness.outside = { index: 0, edge: "u0" };
    refused(reseal(w), "row");
  });
  it("6. a stale vehicle digest: the handoff replayed against another run of the train (stopped short)", () => {
    const w = copy(inside.answer.witness); w.vehicle.travel = copy(jam.answer.witness).vehicle.travel;
    refused(reseal(w), "stale");
  });
  it("7. an edit not re-sealed", () => {
    const w = copy(inside.answer.witness); w.fixture.chute.u[1] += 1;
    refused(w, "digest");
  });
  it("8. a forged arm sweep", () => {
    const w = copy(inside.answer.witness); w.fixture.arm.sweepDeg = 55;
    refused(reseal(w), "diverter");
  });
  it("9. the chute narrowed under a kept met", () => {
    const w = copy(inside.answer.witness); w.fixture.chute.u[0] = 1200;
    refused(reseal(w), "row");
  });
  it("10. a pushed bag stated untouched", () => {
    const w = copy(inside.answer.witness); w.claims.diverter = { contact: "untouched" }; w.claims.stop = "rides-past-arm";
    refused(reseal(w), "diverter");
  });
  it("11. a final footprint narrowed to a point", () => {
    const w = copy(inside.answer.witness); const c = w.claims.diverter.corners[0]; const m = (c.u[0] + c.u[1]) / 2; c.u = [m, m];
    refused(reseal(w), "diverter");
  });
  it("12. the vehicle's verdict forged (blocked under a full chain)", () => {
    const w = copy(inside.answer.witness); w.vehicle.verdict = "blocked";
    refused(reseal(w), "vehicle");
  });
  it("13. a jam stated as a clean entry", () => {
    const w = copy(jam.answer.witness); w.claims.bagStart.entry = "fits";
    refused(reseal(w), "bag-start");
  });
  it("14. a false met on the jammed bag", () => {
    const w = copy(jam.answer.witness); w.claims.row.status = "met";
    refused(reseal(w), "row");
  });
  it("15. a short whose witness corner is not beyond the edge named", () => {
    const w = copy(narrow.answer.witness); w.claims.row.witness.outside = { index: 0, edge: "u0" };
    refused(reseal(w), "row");
  });
  it("16. a forged bag size", () => {
    const w = copy(inside.answer.witness); w.fixture.bag.length = 800;
    refused(reseal(w), "bag-start");
  });
  it("17. the cart heading narrowed to a point", () => {
    const w = copy(inside.answer.witness); const m = (w.claims.cart.h[0] + w.claims.cart.h[1]) / 2; w.claims.cart.h = [m, m];
    refused(reseal(w), "cart");
  });
  it("18. a not-proven straddle claiming the row as verified", () => {
    const w = copy(straddle.answer.witness); w.claims.verified = [...HANDOFF_STAGES];
    refused(reseal(w), "row");
  });
  it("19. the vehicle route edited inside the travel (its digest no longer the one sealed)", () => {
    const w = copy(inside.answer.witness); w.vehicle.travel.params.segments[2].length = 15100;
    refused(reseal(w), "stale");
  });
  it("20. the travel's distance along the bed forged", () => {
    const w = copy(inside.answer.witness); w.fixture.bed.travel = 3300;
    refused(reseal(w), "rollers");
  });
});
