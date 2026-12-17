// SPDX-License-Identifier: Apache-2.0
import { checkSteerSlewWitness } from "../src/geometry/steer-slew-witness";
import { proveSteerSlew, sealSteerSlew, STEER_SLEW_PRESETS as P, type SteerSlewWitness } from "../src/geometry/steer-slew";

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const copy = (a: SteerSlewWitness): Mutable<SteerSlewWitness> => JSON.parse(JSON.stringify(a)) as Mutable<SteerSlewWitness>;

function reseal(a: Mutable<SteerSlewWitness>) {
  return sealSteerSlew({ schema: a.schema, kind: a.kind, assumes: a.assumes, travel: a.travel, obstacles: a.obstacles });
}

describe("M143 equal-span stationary-axle slew", () => {
  test("proves a continuous outbound and return program; each leg has a closed certificate", () => {
    const w = proveSteerSlew(P.met);
    expect(w.travel.requestedRange).toEqual([0, 4]);
    expect(w.travel.hinge.status).toBe("met");
    expect(w.travel.verifiedRange).toEqual({ leg: 1, toRad: 0 });
    expect(w.obstacles.cells).toEqual([
      { leg: 0, fromRad: 0, toRad: P.met.legs[0]!.toRad },
      { leg: 1, fromRad: P.met.legs[0]!.toRad, toRad: 0 },
    ]);
    expect(checkSteerSlewWitness(copy(w), { receiving: P.met })).toEqual({
      ok: true, verdict: "clear", checkedRange: { leg: 1, toRad: 0 },
    });
  });

  test("identical straight ends are clear, interior has a front-body overlap independently checked against the closed form", () => {
    const parked = proveSteerSlew({ ...P.short, legs: [{ toRad: 0, durationS: 1 }] });
    expect(parked.obstacles.verdict).toBe("clear");
    const w = proveSteerSlew(P.short), c = w.obstacles.contact!;
    expect(w.obstacles.verdict).toBe("blocked");
    expect(c.leg).toBe(0);
    expect(c.body).toBe("front");
    expect(c.obstacle).toBe("post");
    expect(c.atRad).toBeGreaterThan(0);
    expect(c.atRad).toBeLessThanOrEqual(P.short.legs[0]!.toRad);
    const θ = Math.tan(c.atRad / 2), [x, y] = c.pointMm;
    const localX = x * Math.cos(θ) + y * Math.sin(θ) + 500;
    const localY = -x * Math.sin(θ) + y * Math.cos(θ);
    expect(localX).toBeGreaterThan(0);
    expect(localX).toBeLessThan(1600);
    expect(Math.abs(localY)).toBeLessThan(50);
    const finalYaw = Math.tan(P.short.legs[0]!.toRad / 2);
    expect(1000 * Math.cos(finalYaw)).toBeCloseTo(964.316, 3);
    expect(1000 * Math.sin(finalYaw)).toBeCloseTo(264.754, 3);
    expect(w.travel.verifiedRange!.toRad).toBeLessThan(c.atRad);
    expect(checkSteerSlewWitness(w)).toMatchObject({ ok: true, verdict: "blocked" });
  });

  test("rear swings about the same hinge and negative bends mirror the witness", () => {
    const w = proveSteerSlew({ ...P.met, obstacles: [{ id: "rear-post", rect: [-1246, -1226, 55, 75] }] });
    expect(w.obstacles.contact?.body).toBe("rear");
    expect(checkSteerSlewWitness(w)).toMatchObject({ ok: true, verdict: "blocked" });
    const f = P.short.obstacles[0]!.rect;
    const reflected = proveSteerSlew({ ...P.short, legs: P.short.legs.map(l => ({ ...l, toRad: -l.toRad })),
      obstacles: [{ id: "mirror-post", rect: [f[0], f[1], -f[3], -f[2]] }] });
    expect(reflected.obstacles.contact?.atRad).toBeLessThan(0);
    expect(checkSteerSlewWitness(reflected)).toMatchObject({ ok: true, verdict: "blocked" });
  });

  test("hard stops and uncertain grazing have different reasons; nothing past either is certified", () => {
    const w = proveSteerSlew(P.stopShort);
    expect(w.travel.hinge).toMatchObject({ status: "short", firstRejectedLeg: 0 });
    expect(w.travel.verifiedRange).toEqual({ leg: 0, toRad: P.stopShort.hingeLimitRad });
    expect(w.obstacles.stop).toBe("hinge-stop");
    expect(checkSteerSlewWitness(w)).toMatchObject({ ok: true });
    const u = proveSteerSlew(P.unknown);
    expect(u.travel.verifiedRange).toBeNull();
    expect(u.obstacles).toMatchObject({ verdict: "not proven", stop: "overlap-unresolved", contact: null });
    expect(checkSteerSlewWitness(u)).toMatchObject({ ok: true, verdict: "not proven" });
    const beyond = proveSteerSlew({ ...P.met, legs: [{ toRad: 1.4, durationS: 2 }] });
    expect(beyond.obstacles.stop).toBe("unsupported-input");
    expect(checkSteerSlewWitness(beyond)).toMatchObject({ ok: true, verdict: "not proven" });
  });

  test.each([
    ["erase outbound cell", (w: Mutable<SteerSlewWitness>) => { w.obstacles.cells.shift(); }],
    ["reverse outbound", (w: Mutable<SteerSlewWitness>) => { w.obstacles.cells[0]!.toRad = -0.2; }],
    ["skip prefix", (w: Mutable<SteerSlewWitness>) => { w.obstacles.cells[0]!.fromRad = .01; }],
    ["claim unsupported full end", (w: Mutable<SteerSlewWitness>) => { w.travel.verifiedRange = { leg: 1, toRad: .2 }; }],
    ["swap clock duration", (w: Mutable<SteerSlewWitness>) => { w.travel.input.legs[0]!.durationS = 7; }],
    ["tighten hinge limit, leave accepted gate", (w: Mutable<SteerSlewWitness>) => { w.travel.input.hingeLimitRad = .35; }],
    ["hide obstacle under full cell", (w: Mutable<SteerSlewWitness>) => { w.obstacles.items.push({ id: "center", rect: [954, 975, 254, 275] }); }],
    ["verdict without contact", (w: Mutable<SteerSlewWitness>) => { w.obstacles.verdict = "blocked"; w.obstacles.stop = "contact"; }],
  ] as const)("rejects re-sealed false clear: %s", (_name, change) => {
    const w = copy(proveSteerSlew(P.met));
    change(w);
    expect(checkSteerSlewWitness(reseal(w))).toEqual({ ok: false, reason: "physics" });
  });

  test.each([
    ["outside obstacle", (w: Mutable<SteerSlewWitness>) => { w.obstacles.contact!.pointMm = [0, 0]; }],
    ["wrong chassis", (w: Mutable<SteerSlewWitness>) => { w.obstacles.contact!.body = "rear"; }],
    ["sample from clear endpoint", (w: Mutable<SteerSlewWitness>) => { w.obstacles.contact!.atRad = 0; }],
    ["outside timeline", (w: Mutable<SteerSlewWitness>) => { w.obstacles.contact!.leg = 2; }],
    ["clear after dropping contact", (w: Mutable<SteerSlewWitness>) => { w.obstacles.contact = null; w.obstacles.verdict = "clear"; w.obstacles.stop = null; }],
  ] as const)("rejects re-sealed false blocked result: %s", (_name, change) => {
    const w = copy(proveSteerSlew(P.short));
    change(w);
    expect(checkSteerSlewWitness(reseal(w))).toEqual({ ok: false, reason: "physics" });
  });

  test("a different receiving fixture cannot adopt the receipt, and mutated caller data does not change old evidence", () => {
    const x = { ...P.met, legs: P.met.legs.map(x => ({ ...x })) };
    const w = proveSteerSlew(x);
    x.legs[0]!.toRad = .55;
    expect(checkSteerSlewWitness(w)).toMatchObject({ ok: true });
    expect(checkSteerSlewWitness(w, { receiving: x })).toEqual({ ok: false, reason: "receiving" });
  });
});
