/** @jest-environment node */
// Tier "M", cam couplings on crossed axes (crossed-cam.ts): barrel cams (M352, M272's transfer), a crossed-pivot
// rocker held by its spring (M272's pick lever, toy № 66's valve rocker), a globoidal indexer's turret over one
// roller's engagement (M271). Closed forms accepted, lift-off and housing contact witnessed, a graze Not proven,
// ≥ 12 tampers refused by the zero-import checker (crossed-cam-witness.ts), all in plain node in well under 5 s.
import { camCurrent, camLawAt, checkCamMove, recheckCam, sealCam, type CamAnswer, type CamWitness } from "../src/geometry/crossed-cam";
import { checkCamWitness } from "../src/geometry/crossed-cam-witness";
import { BARREL_DEFAULTS, barrelCam, crossedValve, GLOBOIDAL_DEFAULTS, globoidalIndexer, PICK_DEFAULTS, pickAndPlace, VALVE_BASE, VALVE_PRESETS, type CrossedValve } from "../src/geometry/crossed-cam-templates";
import { checkCrossedMove } from "../src/geometry/crossed";
import { checkCrossedWitness } from "../src/geometry/crossed-witness";
import { cardanDrive, CARDAN_DEFAULTS } from "../src/geometry/crossed-templates";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const reseal = (w: CamWitness): CamWitness => sealCam(w);
const valve = (o: Partial<CrossedValve> = {}) => crossedValve({ ...VALVE_BASE, ...o });
const t0 = performance.now();
const healthy = checkCamMove(valve(VALVE_PRESETS.healthy)), weak = checkCamMove(valve(VALVE_PRESETS["weak-spring"]));
const clash = checkCamMove(valve(VALVE_PRESETS["cover-clash"])), edge = checkCamMove(valve(VALVE_PRESETS.edge));
const barrel = checkCamMove(barrelCam(BARREL_DEFAULTS)), barrelStop = checkCamMove(barrelCam({ ...BARREL_DEFAULTS, endStop: 25 }));
const pick = checkCamMove(pickAndPlace(PICK_DEFAULTS)), globoid = checkCamMove(globoidalIndexer(GLOBOIDAL_DEFAULTS));
const row = (a: CamAnswer, id: string) => a.rows.find((r) => r.id === id)!;
/** The test's own float oracle for the valve rocker: φ, and the seat function S, at a cam angle. */
function valveFloat(d: CrossedValve, th: number): { phi: number; S: number; lift: number; c: number } {
  const [c, c1, c2] = camLawAt(crossedValve(d).tracks[0]!, th), L = d.arm, Lv = d.valveArm;
  const phi = -Math.acos(c / L), s = Math.sin(phi), co = Math.cos(phi), w = d.rpm * 6;
  const ft = -c1 / (L * s), ftt = -(c2 + L * co * ft * ft) / (L * s);
  const inertia = (d.inertia * ftt * w * w) / 1000, F = d.preload + d.rate * Lv * co, Q = F * Lv * s;
  return { phi: (phi * 180) / Math.PI, S: (inertia - Q) * (-L * s), lift: Lv * co, c };
}

describe("closed forms", () => {
  it("a barrel cam's groove (M352): every slide box holds c(θ); the stroke 30 mm met; the reader agrees", () => {
    expect(barrel).toMatchObject({ verdict: "clear", stop: "certified", verified: [0, 360] });
    for (const s of barrel.witness.travel.segments) for (const th of [s.from, (s.from + s.to) / 2, s.to]) {
      const q = camLawAt(barrelCam(BARREL_DEFAULTS).tracks[0]!, th)[0], b = s.followers[0]!.box;
      expect(b[0] <= q + 1e-12 && q - 1e-12 <= b[1]).toBe(true);
    }
    expect(row(barrel, "stroke").status).toBe("met");
    expect(recheckCam(clone(barrel.witness))).toMatchObject({ ok: true, verdict: "clear", verified: [0, 360] });
  });
  it("the crossed rocker: every box holds φ = −acos(c/L); the valve lifts Lv·lift/L = 10 mm at the nose", () => {
    for (const s of healthy.witness.travel.segments) for (const th of [s.from, s.to]) {
      const { phi } = valveFloat(VALVE_BASE, th), b = s.followers[0]!.box;
      expect(b[0] <= phi + 1e-9 && phi - 1e-9 <= b[1]).toBe(true);
    }
    const lift = row(healthy, "valve-lift");
    expect(lift.status).toBe("met");
    expect(lift.enclosure![1]).toBeGreaterThanOrEqual(10); expect(lift.enclosure![1]).toBeLessThan(10.01);
  });
  it("a globoidal indexer (M271, one roller): the turret swings one pitch, 45° for 8 rollers; met", () => {
    expect(globoid).toMatchObject({ verdict: "clear", stop: "certified" });
    const r = row(globoid, "index");
    expect(r.status).toBe("met");
    expect(r.enclosure![1]).toBeGreaterThanOrEqual(45); expect(r.enclosure![1]).toBeLessThan(45.01);
    expect(checkCamWitness(clone(globoid.witness))).toMatchObject({ ok: true, verdict: "clear" });
  });
  it("a pick-and-place (M272): the groove's transfer slide and the face-held pick lever on a crossed pivot, all met", () => {
    expect(pick).toMatchObject({ verdict: "clear", stop: "certified" });
    expect(pick.rows.map((r) => [r.id, r.status])).toEqual([["transfer", "met"], ["pick-depth", "met"], ["pick-seated", "met"]]);
    expect(checkCamWitness(clone(pick.witness))).toMatchObject({ ok: true, rows: [{ status: "met" }, { status: "met" }, { status: "met" }] });
  });
});

describe("toy № 66 presets and witnessed failures", () => {
  it("healthy: Clear over the whole turn, valve lift and seat met", () => {
    expect(healthy).toMatchObject({ verdict: "clear", stop: "certified", verified: [0, 360] });
    expect(healthy.rows.map((r) => r.status)).toEqual(["met", "met"]);
    expect(checkCamWitness(clone(healthy.witness))).toMatchObject({ ok: true, verdict: "clear", rows: [{ status: "met" }, { status: "met" }] });
  });
  it("a weak spring at 3000 rpm: a proven lift-off past mid-rise, the seated row short and named; the float oracle's S turns negative in the bracket", () => {
    expect(weak).toMatchObject({ verdict: "not_proven", stop: "lift-off", liftOff: { follower: "rocker" } });
    const at = weak.liftOff!.at, d = { ...VALVE_BASE, ...VALVE_PRESETS["weak-spring"] };
    expect(row(weak, "seated")).toMatchObject({ status: "short", at });
    let first = NaN;
    for (let th = 120; th < 220; th += 0.001) if (valveFloat(d, th).S < 0) { first = th; break; }
    expect(first).toBeGreaterThanOrEqual(weak.verified[1] - 1e-9); expect(first).toBeLessThanOrEqual(at[0]);
    for (const th of [at[0], at[1]]) expect(valveFloat(d, th).S).toBeLessThan(0);
    expect(checkCamWitness(clone(weak.witness))).toMatchObject({ ok: true, verdict: "not_proven", liftOff: { follower: "rocker", at } });
    // The same spring at quasi-static speed holds: the lift-off is the speed's.
    expect(checkCamMove(valve({ ...VALVE_PRESETS["weak-spring"], rpm: 0 }))).toMatchObject({ verdict: "clear" });
  });
  it("the cover boss too close: the valve pad proven inside it, Blocked; first touch where −53·c/40 crosses the cover", () => {
    expect(clash).toMatchObject({ verdict: "blocked", stop: "contact", contact: { piece: "valve-pad", housing: "cover-boss" } });
    let first = NaN;
    for (let th = 120; th < 220; th += 0.0005) if ((53 * valveFloat(VALVE_BASE, th).c) / 40 > 9) { first = th; break; }
    expect(first).toBeGreaterThanOrEqual(clash.verified[1] - 1e-9); expect(first).toBeLessThanOrEqual(clash.contact!.at[0]);
    expect(checkCamWitness(clone(clash.witness))).toMatchObject({ ok: true, verdict: "blocked", contact: { piece: "valve-pad" } });
    // A barrel slide's carriage on an end stop: Blocked as well.
    expect(barrelStop).toMatchObject({ verdict: "blocked", contact: { housing: "end-stop" } });
    expect(checkCamWitness(clone(barrelStop.witness)).ok).toBe(true);
  });
  it("the cover face exactly at the pad's peak (10.6 mm): a graze at the resolution, Not proven; the travel goes on past it", () => {
    expect(edge).toMatchObject({ verdict: "not_proven", stop: "contact-possible" });
    expect(edge.verified[1]).toBeGreaterThan(219); expect(edge.verified[1]).toBeLessThan(220);
    expect(edge.travelTo).toBe(360);
    expect(checkCamWitness(clone(edge.witness))).toMatchObject({ ok: true, verdict: "not_proven", verified: edge.verified });
  });
  it("a stale answer: change the fixture after the check and the old answer is no longer current", () => {
    expect(camCurrent(healthy, valve())).toBe(true);
    expect(camCurrent(healthy, valve({ preload: 249 }))).toBe(false);
    expect(camCurrent(healthy, valve({ cover: 12 }))).toBe(false);
  });
  it("the plain crossed checker refuses a cam witness and the cam checker a plain crossed one (kind)", () => {
    expect(checkCrossedWitness(clone(healthy.witness) as never)).toMatchObject({ ok: false, reason: "kind" });
    const cd = checkCrossedMove(cardanDrive(CARDAN_DEFAULTS));
    expect(checkCamWitness(clone(cd.witness) as never)).toMatchObject({ ok: false, reason: "kind" });
    expect(checkCrossedWitness(clone(cd.witness)).ok).toBe(true);
  });
});

describe("the second reader refuses forged cam witnesses", () => {
  const lastIdx = (w: CamWitness) => w.travel.segments.length - 1;
  const tampers: [string, () => CamWitness, string][] = [
    ["a narrowed slide box", () => { const w = clone(barrel.witness) as any; const b = w.travel.segments[40].followers[0].box; w.travel.segments[40].followers[0].box = [b[0] + 1e-3, b[1]]; return reseal(w); }, "box"],
    ["a shifted rocker box", () => { const w = clone(healthy.witness) as any; const b = w.travel.segments[60].followers[0].box; w.travel.segments[60].followers[0].box = [b[0] + 0.5, b[1] + 0.5]; return reseal(w); }, "krawczyk"],
    ["a zero preconditioner", () => { const w = clone(healthy.witness) as any; w.travel.segments[60].followers[0].y = 0; return reseal(w); }, "krawczyk"],
    ["the weak spring's lift-off claimed held", () => { const w = clone(weak.witness) as any; w.obstacles.claims[lastIdx(w)].seats[0] = "held"; return reseal(w); }, "seat"],
    ["a lift-off forged on the healthy valve", () => { const w = clone(healthy.witness) as any; w.obstacles.claims[90].seats[0] = "off"; return reseal(w); }, "seat"],
    ["the weak preload forged up to healthy's", () => { const w = clone(weak.witness) as any; w.travel.spec.followers[0].hold.spring.preload = 250; return reseal(w); }, "seat"],
    ["a forged contact vertex", () => { const w = clone(clash.witness) as any; w.obstacles.claims[lastIdx(w)].obstacle.vertex = 2; return reseal(w); }, "obstacle-contact"],
    ["a contact claimed mid-travel", () => { const w = clone(healthy.witness) as any; w.obstacles.claims[30].obstacle = { status: "contact", piece: "valve-pad", housing: "cover-boss", vertex: 0 }; return reseal(w); }, "obstacle-contact"],
    ["the graze's possible segment claimed clear", () => { const w = clone(edge.witness) as any; const i = w.travel.segments.findIndex((g: any) => g.from <= 220 && 220 <= g.to); w.obstacles.claims[i].obstacle = { status: "clear", forms: [0] }; return reseal(w); }, "obstacle-clear"],
    ["Blocked claimed clear", () => { const w = clone(clash.witness) as any; w.obstacles.verdict = "clear"; return reseal(w); }, "verdict"],
    ["the graze's verified range stretched", () => { const w = clone(edge.witness) as any; w.obstacles.verified = [0, 360]; return reseal(w); }, "verified"],
    ["the weak valve's lift claimed met", () => { const w = clone(weak.witness) as any; w.travel.rows[0].status = "met"; return reseal(w); }, "row-status"],
    ["a narrowed row piece", () => { const w = clone(healthy.witness) as any; const p = w.travel.rows[0].pieces[50]; p.value = [p.value[0] + 0.01, p.value[1]]; return reseal(w); }, "row-enclosure"],
    ["a seated row short with no lift-off", () => { const w = clone(healthy.witness) as any; w.travel.rows[1].status = "short"; w.travel.rows[1].at = [0, 2]; return reseal(w); }, "row-status"],
    ["a contact on a follower that may have left its cam", () => { const w = clone(clash.witness) as any; w.obstacles.claims[10].seats[0] = "possible"; w.obstacles.verified = [0, w.travel.segments[10].from]; return reseal(w); }, "premise"],
    ["a lift-off after a possible housing contact", () => { const w = clone(weak.witness) as any; w.obstacles.claims[10].obstacle = { status: "possible" }; w.obstacles.verified = [0, w.travel.segments[10].from]; return reseal(w); }, "premise"],
    ["a segment deleted", () => { const w = clone(healthy.witness) as any; w.travel.segments.splice(40, 1); w.obstacles.claims.splice(40, 1); return reseal(w); }, "segment-range"],
    ["a lift-off segment dropped, the stop still lift-off", () => { const w = clone(weak.witness) as any; w.travel.segments.pop(); w.obstacles.claims.pop(); w.travel.certifiedTo = w.travel.segments.at(-1).to; return reseal(w); }, "verdict"],
    ["the variant stripped", () => { const w = clone(healthy.witness) as any; delete w.variant; return w; }, "kind"],
    ["a spec edited, not resealed", () => { const w = clone(healthy.witness) as any; w.travel.spec.followers[0].arm = 41; return w; }, "travel-digest"],
    ["a stored number edited, not resealed", () => { const w = clone(healthy.witness) as any; w.travel.segments[3].followers[0].y *= 1.5; return w; }, "stored-digest"],
  ];
  for (const [name, make, fault] of tampers) it(`${name}: ${fault}`, () => {
    const c = checkCamWitness(make());
    expect(c.ok).toBe(false);
    expect((c as { reason: string }).reason).toBe(fault);
  });
  it(`${tampers.length} tampers, every one refused`, () => expect(tampers.length).toBeGreaterThanOrEqual(12));
  it("the whole file's proofs run in well under 5 s", () => expect(performance.now() - t0).toBeLessThan(5000));
});
