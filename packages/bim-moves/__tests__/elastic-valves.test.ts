/** @jest-environment node */
import { proveValve, ringGate, type ValveAnswer, type ValveFixture } from "../src/geometry/elastic-valves";
import { checkValveWitness } from "../src/geometry/elastic-valves-witness";
import { ACTUATOR_RECORD, DELUGE_RECORD, actuatorFixture, delugeFixture, pinchFixture, weirFixture } from "../src/geometry/elastic-valves-fixtures";
import type { ValveRecord } from "../src/geometry/elastic-valves";

// Round 20: elastomer valves on declared data. Every number in the fixtures is a made-up example, labelled as such.
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const row = (a: ValveAnswer, id: string) => a.witness.rows.find((r) => r.id === id)!;
const reread = (a: ValveAnswer) => checkValveWitness(clone(a.witness));
const loadingOnly = (r: ValveRecord): ValveRecord => ({ ...r, loadingDirection: { value: "loading", source: "example" }, curves: r.curves.filter((c) => c.direction !== "unloading") });

describe("M206 pinch valve: the sleeve squeezed shut", () => {
  it("healthy: the bars reach their stop and the gap is under the measured seal gap, so it closes; the sleeve reopens", () => {
    const a = proveValve(pinchFixture());
    expect(a.verdict).toBe("clear");
    expect(row(a, "closure")).toMatchObject({ status: "met", value: [6, 6], limit: 6.6, relation: "≤" });
    expect(row(a, "return-home").status).toBe("met");
    expect(a.witness.label).toBe("covered on declared data");
    expect(reread(a)).toMatchObject({ ok: true, verdict: "clear", verified: [0, 0.6] });
  });
  it("a stop that leaves a 10 mm gap is short: a witnessed gap, two 4.2 mm walls can't fill it", () => {
    const a = proveValve(pinchFixture({ stop: 24 }));
    expect(row(a, "closure")).toMatchObject({ status: "short", value: [10, 10] });
    expect(row(a, "closure").why).toMatch("lumen stays open by at least 1.6 mm");
    expect(a.verified).toBeNull();
    expect(reread(a)).toMatchObject({ ok: true, verdict: "blocked" });
  });
  it("a weak actuator stalls: stroke-reached short at a named pressure and cell, and the stall leaves a witnessed gap", () => {
    const a = proveValve(pinchFixture({ close: [380, 400] }));
    expect(row(a, "stroke-reached")).toMatchObject({ status: "short", witness: { pressure: 0, cell: 12 } });
    expect(row(a, "closure")).toMatchObject({ status: "short", value: [10, 34] });
    expect(reread(a).ok).toBe(true);
  });
  it("a stall short of the walls' reach leaves closure not proven, never short", () => {
    const a = proveValve(pinchFixture({ close: [600, 650] }));
    expect(row(a, "stroke-reached").status).toBe("short");
    expect(row(a, "closure").status).toBe("not_proven");
    expect(reread(a).ok).toBe(true);
  });
  it("the thin-ring gate refuses physics at closure: strain floor t/(g − t) ≥ 1 when the walls meet", () => {
    const g = ringGate(pinchFixture());
    expect(g.refused).toBe(true);
    expect(g.strainFloor!).toBeGreaterThan(1);
    // At the walls' own reach (g = 2t) the floor is exactly 1: no linear ring model survives closure.
    const t = 4, f = pinchFixture({ sleeve: { ...pinchFixture().sleeve, wall: [t, t] }, openGap: 34, stop: 34 - 2 * t });
    expect(ringGate(f).strainFloor).toBe(1);
  });
  it("a loading-only sleeve record leaves reopening not proven, value unknown (null), never 0", () => {
    const f = pinchFixture({ sleeve: { ...pinchFixture().sleeve, record: loadingOnly(pinchFixture().sleeve.record) } });
    const a = proveValve(f);
    expect(row(a, "return-home")).toMatchObject({ status: "not_proven", value: null });
    expect(a.stop).toBe("unmeasured");
    expect(reread(a).ok).toBe(true);
  });
});

describe("M205 weir diaphragm valve", () => {
  it("healthy: closes against 0–1 MPa line pressure and lifts off again", () => {
    const a = proveValve(weirFixture());
    expect(a.verdict).toBe("clear");
    expect(row(a, "closure").value![0]).toBeCloseTo(2.8, 12);
    expect(reread(a)).toMatchObject({ ok: true, verdict: "clear" });
  });
  it("past the record's stroke domain: refused before any number", () => {
    const a = proveValve(weirFixture({ stop: 13 }));
    expect(a.stop).toBe("refused");
    expect(a.witness.rows.every((r) => r.status === "not_proven" && r.value === null)).toBe(true);
    expect(reread(a)).toMatchObject({ ok: true, stop: "refused" });
  });
  it("line pressure past the measured range: refused", () => expect(proveValve(weirFixture({ line: [0, 1.2] })).stop).toBe("refused"));
  it("too little thrust: line pressure on the diaphragm's area stalls the compressor, witnessed at the top of the range", () => {
    const a = proveValve(weirFixture({ close: [500, 600] }));
    expect(row(a, "stroke-reached")).toMatchObject({ status: "short", witness: { pressure: 1 } });
    expect(row(a, "closure").status).not.toBe("met");
    expect(reread(a).ok).toBe(true);
  });
});

describe("M212 spring-return actuator: the actuator reader", () => {
  it("healthy: full stroke over the supply range, rests inside each bench-range window, returns home", () => {
    const a = proveValve(actuatorFixture());
    expect(a.verdict).toBe("clear");
    expect(row(a, "stroke-for-signal")).toMatchObject({ status: "met", relation: "within" });
    expect(reread(a)).toMatchObject({ ok: true, verdict: "clear", verified: [0.14, 0.25] });
  });
  it("supply down to 0.08 MPa: stroke-reached short, witnessed at 0.08 MPa; the verified range is a prefix from the top", () => {
    const a = proveValve(actuatorFixture({ supply: [0.08, 0.25] }));
    expect(row(a, "stroke-reached")).toMatchObject({ status: "short", witness: { pressure: 0.08 } });
    expect(a.verified).toEqual([0.1225, 0.25]);
    expect(reread(a).ok).toBe(true);
  });
  it("a stiff preload: the stem stays home at a low signal, witnessed outside its window", () => {
    const a = proveValve(actuatorFixture({ spring: { preload: [1500, 1550], rate: [105, 115], source: "example" } }));
    expect(row(a, "stroke-for-signal")).toMatchObject({ status: "short", witness: { signal: 0 } });
    expect(reread(a).ok).toBe(true);
  });
  it("stroke past the record's domain: refused", () => expect(proveValve(actuatorFixture({ stroke: 30 })).stop).toBe("refused"));
  it("a loading-only record: return and a falling signal unmeasured, so not proven with no number", () => {
    const f = actuatorFixture({ diaphragm: { ...actuatorFixture().diaphragm, record: loadingOnly(ACTUATOR_RECORD) } });
    const a = proveValve(f);
    expect(row(a, "return-home")).toMatchObject({ status: "not_proven", value: null });
    expect(row(a, "stroke-for-signal")).toMatchObject({ status: "not_proven", value: null });
    expect(row(a, "stroke-reached").status).toBe("met");
    expect(reread(a).ok).toBe(true);
  });
  it("an unmeasured fluid: declared-fluid not proven", () => {
    const a = proveValve(actuatorFixture({ diaphragm: { ...actuatorFixture().diaphragm, fluid: "hydraulic oil" } }));
    expect(row(a, "declared-fluid").status).toBe("not_proven");
    expect(reread(a).ok).toBe(true);
  });
});

describe("M231 deluge latch: differential area on rigid parts, the diaphragm on declared data", () => {
  it("healthy: holds at set primed, trips when vented, resets, over 0.14–1.2 MPa", () => {
    const a = proveValve(delugeFixture());
    expect(a.verdict).toBe("clear");
    expect(reread(a)).toMatchObject({ ok: true, verdict: "clear", verified: [0.14, 1.2] });
  });
  it("lever ratio at the edge: the diaphragm's declared area band straddles the clapper's share, so holds-set is not proven, with an EMPTY prefix", () => {
    const a = proveValve(delugeFixture({ lever: [0.145, 0.155] }));
    expect(row(a, "holds-set").status).toBe("not_proven");
    expect(row(a, "holds-set").value![0]).toBeLessThan(0);
    expect(row(a, "holds-set").value![1]).toBeGreaterThan(0);
    expect(a.verified).toBeNull();
    expect(a.stop).toBe("resolution");
    expect(reread(a)).toMatchObject({ ok: true, verified: null });
  });
  it("a lever too long: the latch can't hold at the top of the range, a witnessed false trip", () => {
    const a = proveValve(delugeFixture({ lever: [0.25, 0.26] }));
    expect(row(a, "holds-set").status).toBe("short");
    expect(row(a, "holds-set").witness!.pressure).toBeGreaterThan(0.9);
    expect(reread(a).ok).toBe(true);
  });
  it("supply down to 0.02 MPa: the clapper's load can't drive the pushrod to release, a witnessed failure to trip", () => {
    const a = proveValve(delugeFixture({ supply: [0.02, 1.2] }));
    expect(row(a, "trips")).toMatchObject({ status: "short", witness: { pressure: 0.02 } });
    expect(reread(a).ok).toBe(true);
  });
  it("a loading-only diaphragm record: holding and reset need the unloading curve, so both unmeasured", () => {
    const a = proveValve(delugeFixture({ diaphragm: { ...delugeFixture().diaphragm, record: loadingOnly(DELUGE_RECORD) } }));
    expect(row(a, "holds-set")).toMatchObject({ status: "not_proven", value: null });
    expect(row(a, "return-home")).toMatchObject({ status: "not_proven", value: null });
    expect(row(a, "trips").status).toBe("met");
    expect(reread(a).ok).toBe(true);
  });
});

describe("the second reader refuses tampers", () => {
  const base = (f: ValveFixture = pinchFixture()) => clone(proveValve(f).witness) as any;
  const cases: [string, () => unknown, string][] = [
    ["a wrong schema", () => ({ ...base(), schema: "mutiny.elastic-valve/0" }), "schema"],
    ["a physics label on rubber", () => ({ ...base(), label: "physics" }), "label"],
    ["a dropped defeater", () => { const w = base(); w.defeaters = w.defeaters.slice(1); return w; }, "label"],
    ["a stronger actuator in the fixture, answer unchanged", () => { const w = base(pinchFixture({ close: [380, 400] })); w.fixture.close = [2600, 2800]; return w; }, "pieces"],
    ["an edited cell enclosure", () => { const w = base(); w.cells[3].load = [0, 1]; return w; }, "cells"],
    ["a dropped cell", () => { const w = base(); w.cells.pop(); return w; }, "cells"],
    ["a piece status flipped", () => { const w = base(pinchFixture({ stop: 24 })); w.pieces[0].rows[1].status = "met"; return w; }, "pieces"],
    ["a moved short witness", () => { const w = base(pinchFixture({ close: [380, 400] })); w.pieces[0].rows[0].witness.cell = 3; return w; }, "pieces"],
    ["closure claimed met over a witnessed gap", () => { const w = base(pinchFixture({ stop: 24 })); w.rows[1].status = "met"; return w; }, "rows"],
    ["return home claimed on a loading-only record", () => { const w = base(pinchFixture({ sleeve: { ...pinchFixture().sleeve, record: loadingOnly(pinchFixture().sleeve.record) } })); w.rows[2].status = "met"; return w; }, "rows"],
    ["a placeholder 0 on an unknown row", () => { const w = base(actuatorFixture({ diaphragm: { ...actuatorFixture().diaphragm, record: loadingOnly(ACTUATOR_RECORD) } })); w.rows[2].value = [0, 0]; return w; }, "rows"],
    ["a widened verified range", () => { const w = base(actuatorFixture({ supply: [0.08, 0.25] })); w.verified = [0.08, 0.25]; return w; }, "rows"],
    ["a verdict upgraded to clear", () => { const w = base(delugeFixture({ lever: [0.145, 0.155] })); w.verdict = "clear"; return w; }, "rows"],
    ["a stop reason changed", () => { const w = base(delugeFixture({ lever: [0.145, 0.155] })); w.stop = "complete"; return w; }, "rows"],
    ["a limit loosened", () => { const w = base(); w.rows[1].limit = 9; return w; }, "rows"],
    ["a relation changed from > to ≥", () => { const w = base(); w.rows[0].relation = "≥"; return w; }, "rows"],
    ["a row value edited", () => { const w = base(weirFixture()); w.rows[0].value = [900, 1900]; return w; }, "rows"],
    ["a travel past the domain, unrefused", () => { const w = base(weirFixture()); w.fixture.stop = 13; return w; }, "gate"],
    ["a refusal of an answerable fixture", () => { const w = base(weirFixture({ stop: 13 })); w.fixture.stop = 11.2; return w; }, "gate"],
    ["a number on a refused row", () => { const w = base(weirFixture({ stop: 13 })); w.rows[0].value = [1, 2]; return w; }, "gate"],
    ["an operating temperature outside the record, unrefused", () => { const w = base(); w.fixture.sleeve.temperature = [5, 90]; return w; }, "gate"],
    ["the thin-ring gate claimed passed", () => { const w = base(); w.ring.refused = false; return w; }, "rows"],
    ["the requested range edited", () => { const w = base(); w.requested = [0, 1]; return w; }, "fixture"],
    ["the seal gap widened in the record", () => { const w = base(pinchFixture({ stop: 27 })); w.fixture.sleeve.record.sealGap.band = [7.2, 7.5]; return w; }, "pieces"],
    ["a signal window narrowed, answer unchanged", () => { const w = base(actuatorFixture()); w.fixture.signal[1].tol = 0.5; return w; }, "rows"],
    ["a priming ratio raised, answer unchanged", () => { const w = base(delugeFixture({ lever: [0.145, 0.155] })); w.fixture.priming = [1.2, 1.3]; return w; }, "pieces"],
  ];
  for (const [name, make, fault] of cases) it(`refuses ${name} (${fault})`, () => expect(checkValveWitness(make())).toMatchObject({ ok: false, fault }));
  it("counts at least 15 distinct tampers", () => expect(cases.length).toBeGreaterThanOrEqual(15));
  it("accepts each untampered witness", () => {
    for (const f of [pinchFixture(), pinchFixture({ stop: 24 }), weirFixture(), weirFixture({ stop: 13 }), actuatorFixture(), delugeFixture(), delugeFixture({ lever: [0.145, 0.155] })]) expect(checkValveWitness(base(f)).ok).toBe(true);
  });
});
