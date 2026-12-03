/**
 * @jest-environment node
 *
 * co-motion/1 (lane-local, src/co-motion/SPEC.md): the bay door and the departing truck on one clock. Each step is
 * certified clear between its samples (the kernel's own bound, door against truck) or said not to be. Red first:
 * at the parent commit (10520bd) there is no co-motion module, and every test here fails on its own.
 *
 * Every fixture that claims "clear at the samples, clipped between them" checks that claim itself with exact gaps
 * at the samples and at a pose between them, so a test can't pass on a fixture that doesn't do what it says.
 */
import { MeshCache } from "@permitzip/bim-geometry";
import { partBodyPieces, partSweep, setPartMeshProvider, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { boxConvex, p3 } from "../src/geometry/convex";
import type * as CoMotion from "../src/co-motion";
import * as fourfold from "./fixtures/choreo/fourfold-part.mjs";
import { ff300Door, solvedProxyDoor } from "./fixtures/choreo/doors.mjs";

let cm: typeof CoMotion | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cm = require("../src/co-motion") as typeof CoMotion;
} catch {
  cm = null;
}
/** The module under test; absent at the parent commit, where each test fails here. */
function need(): typeof CoMotion {
  if (!cm) throw new Error("co-motion/1 is not built at this commit (src/co-motion)");
  return cm;
}

beforeAll(async () => {
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
});
afterAll(() => setPartMeshProvider(null));

const W = 4267;
const PROXY = fourfold.values();
const proxy = (): PartTypeDefinition => solvedProxyDoor(fourfold);

/** A two-sample clock [t0, t1] with linear profiles between the given values (door, truck). */
function oneStep(q0: number, q1: number, s0: number, s1: number, t1 = 0.1) {
  const m = need();
  const door = q0 === q1 ? m.still(q0) : m.piecewiseLinear([[0, q0], [t1, q1]], "door one step");
  const truck = s0 === s1 ? m.still(s0) : m.piecewiseLinear([[0, s0], [t1, s1]], "truck one step");
  return { door, truck, t0: 0, t1 };
}

/** A small synthetic mover made of boxes. */
function boxMover(label: string, param: string, bodies: CoMotion.BoxBody[], driver: CoMotion.Driver): CoMotion.Mover {
  const m = need();
  return { label, param, values: {}, def: m.boxPartDefinition({ id: `t_${label}`, name: label, param, paramLabel: param, bodies, driver }) };
}

/** The least exact gap over every pair at one pose (negative: overlap). */
function leastGap(scene: CoMotion.CoMotionScene, q: number, s: number): number {
  return Math.min(...need().exactGapsAt(scene, q, s).map((g) => g.gapMm));
}

/** A full departure with the door held still at fold_q `q` and the design truck's envelope (or `env`) rolling from t = 0. */
function heldDeparture(q: number, env?: CoMotion.TruckEnvelope, extraFixed: CoMotion.FixedObstacle[] = []) {
  const m = need();
  const base = m.departureScene({ door: proxy(), ...(env ? { envelope: env } : {}) });
  const scene: CoMotion.CoMotionScene = { ...base, fixed: [...base.fixed, ...extraFixed] };
  const st = m.departureStaging(m.proxyAreaM2(PROXY), env ? { envelope: env } : {});
  const door = m.still(q);
  const truck = m.truckProfile({ tGo: 0, accelMmS2: st.accelMmS2, vmaxMmS: st.vmaxMmS });
  const tEnd = m.timeAtSlide(truck, 0, st.exitSlideMm);
  const times = m.buildClock(0, tEnd, 0.05, [door, truck]);
  return { scene, result: m.certifyTimeline(scene, times, door, truck, { keepPairs: false }) };
}

/** fold_q at which the proxy's projected clear width is `width` (mm), by bisection. */
function foldForClearWidth(width: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (need().proxyClearWidth(PROXY, mid) < width) lo = mid;
    else hi = mid;
  }
  return hi;
}

describe("co-motion/1: the door and the truck on one clock", () => {
  it("certifies the design truck's envelope through the proxy door held fully open (the certificate isn't vacuous)", () => {
    const { result } = heldDeparture(1);
    expect(result.certified).toBe(true);
    expect(result.counts["sampled-only"]).toBe(0);
  });

  it("certifies a real co-motion departure: the truck enters the leaves' reach while they are still turning", () => {
    const m = need();
    const scene = m.departureScene({ door: proxy() });
    const st = m.departureStaging(m.proxyAreaM2(PROXY));
    const tl = m.timelineOf({ strokeS: 10, qPart: 1, tOpen: -8, tGo: 0, tClose: 30 }, st);
    const r = m.certifyTimeline(scene, tl.times, tl.door, tl.truck);
    expect(r.certified).toBe(true);
    const reach = Math.hypot(PROXY.opening_width / 4, PROXY.leaf_thickness); // the leaves' deepest reach into the bay
    const together = r.steps.filter((s) => s.q1 > s.q0 && s.s1 > s.s0 && m.DISPATCH.parkFront.value - s.s1 < reach + scene.clearanceMm);
    expect(together.length).toBeGreaterThan(0);
  });

  describe("too tall: the head", () => {
    it("never certifies a truck 50 mm over the clearance line under a fixed head at 4,267 mm", () => {
      const m = need();
      const tall = { ...m.DESIGN_TRUCK_ENVELOPE, height: m.DISPATCH.headZ.value - m.DISPATCH.clearance.value + 50 };
      const { result } = heldDeparture(1, tall);
      expect(result.certified).toBe(false);
      expect(result.firstFailure?.status).toBe("sampled-clash");
      expect(result.firstFailure?.worst?.a).toBe("fixed:head");
    });

    it("never certifies a truck 50 mm taller than the opening", () => {
      const m = need();
      const { result } = heldDeparture(1, { ...m.DESIGN_TRUCK_ENVELOPE, height: m.DISPATCH.headZ.value + 50 });
      expect(result.firstFailure?.status).toBe("sampled-clash");
      expect(result.firstFailure?.worst?.a).toBe("fixed:head");
    });
  });

  describe("too wide: the partial fold", () => {
    // The fold at which the mirrors fit with 10 mm to spare each side beyond the clearance (formula width; the true
    // width is the formula plus the seal gap, read: fourfold-part.mjs F.clear_width).
    const fit = () => foldForClearWidth(need().DESIGN_TRUCK.mirrorSpan.value + 2 * need().DISPATCH.clearance.value + 20);

    it("certifies the mirror span through a partial fold that just fits it", () => {
      const { result } = heldDeparture(fit());
      expect(result.certified).toBe(true);
    });

    it("never certifies the mirror span plus 50 mm through the same partial fold", () => {
      const m = need();
      const { result } = heldDeparture(fit(), { ...m.DESIGN_TRUCK_ENVELOPE, mirrorSpan: m.DESIGN_TRUCK.mirrorSpan.value + 50 });
      expect(result.certified).toBe(false);
      expect(result.firstFailure?.status).toBe("sampled-clash");
      expect(result.firstFailure?.worst?.b).toBe("mirrors");
      expect(result.firstFailure?.worst?.a).toMatch(/fold/);
    });
  });

  describe("between samples: clear at every sample, clipped between, never certified", () => {
    it("a roof feature narrower than the slide passes a head downstand between two samples", () => {
      const m = need();
      const c = m.DISPATCH.clearance.value;
      const roofTop = m.DESIGN_TRUCK.height.value + c + 20 + 20; // the light bar's top
      const downstandBottom = roofTop - 20;
      const env = { ...m.DESIGN_TRUCK_ENVELOPE, extras: [{ id: "lightbar", name: "Light bar", min: [-400, 6000, m.DESIGN_TRUCK.height.value] as const, max: [400, 6030, roofTop] as const }] };
      const downstand: CoMotion.FixedObstacle = { id: "downstand", name: "Head downstand", pieces: [boxConvex({ min: p3(W / 2 - 600, -20, downstandBottom), max: p3(W / 2 + 600, 20, m.DISPATCH.headZ.value) })] };
      const base = m.departureScene({ door: proxy(), envelope: env });
      const scene = { ...base, fixed: [...base.fixed, downstand] };
      const front = m.DISPATCH.parkFront.value;
      // The bar's front face 160 mm before the downstand at t0, its rear face 160 mm past it at t1.
      const s0 = front + 6000 - 20 - (c + 10);
      const s1 = front + 6030 + 20 + (c + 10);
      const { door, truck, t0, t1 } = oneStep(1, 1, s0, s1, 0.2);
      expect(leastGap(scene, 1, s0)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, 1, s1)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, 1, (s0 + s1) / 2)).toBeLessThan(0);
      const r = m.certifyStep(scene, 0, t0, t1, door, truck);
      expect(r.status).toBe("unproven");
      // The rule that reads samples only would have called it clear.
      expect(m.certifyStep(scene, 0, t0, t1, door, truck, { mutant: "samples-only" }).status).toBe("certified");
    });

    it("a leaf sweeping through a truck corner in one coarse step (the truck still)", () => {
      const m = need();
      const c = 50;
      // Found by scanning corners against exact gaps (choreo probe45): clear at 0 and 45 degrees, clipped by ~78 mm between.
      const truck = boxMover("corner", "slide", [{ id: "corner", name: "Truck corner", min: [1500, 180, 0], max: [1800, 480, 3000] }], { kind: "prismatic", along: "y", scale: -1 });
      const scene: CoMotion.CoMotionScene = { door: { label: "door", def: proxy(), values: {}, param: "fold_q" }, truck, fixed: [], clearanceMm: c };
      // 45 degrees of door is 90 of the solved fold hinge: the most one step may turn a joint.
      const q1 = 45 / 90;
      expect(leastGap(scene, 0, 0)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, q1, 0)).toBeGreaterThanOrEqual(c);
      expect(Math.min(...[1, 2, 3, 4, 5, 6, 7].map((j) => leastGap(scene, (q1 * j) / 8, 0)))).toBeLessThan(0);
      const { door, truck: still, t0, t1 } = oneStep(0, q1, 0, 0, 1);
      expect(m.certifyStep(scene, 0, t0, t1, door, still).status).toBe("unproven");
      // Without the door's own bound (the truck still), the step would have been called clear.
      expect(m.certifyStep(scene, 0, t0, t1, door, still, { mutant: "no-door-term" }).status).toBe("certified");
    });
  });

  it("pins >=: exact tangency with exactly representable boxes and a margin of 0 is certified, and the strict rule isn't", () => {
    const m = need();
    const c = 100;
    const door = boxMover("leaf", "fold_q", [{ id: "leaf", name: "Leaf", min: [0, 0, 0], max: [1000, 50, 3000] }], { kind: "revolute", at: [0, 0], scale: 90 });
    const truck = boxMover("box", "slide", [{ id: "box", name: "Box", min: [1100, -500, 0], max: [2100, 500, 3000] }], { kind: "prismatic", along: "y", scale: -1 });
    const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: c };
    const st = oneStep(0, 0, 0, 0);
    const r = m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck);
    expect(r.marginMm).toBe(0);
    expect(r.status).toBe("certified");
    expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "strict-gt" }).status).not.toBe("certified");
  });

  it("checks both ends: a step clear at t_k but not at t_{k+1} is never certified", () => {
    const m = need();
    const c = 100;
    // A slider leaf moving 100 mm toward a still box: 60 mm beyond the clearance at t_k, 40 mm inside it at t_{k+1}.
    const door = boxMover("slider", "x", [{ id: "leaf", name: "Slider", min: [0, 0, 0], max: [1000, 50, 3000] }], { kind: "prismatic", along: "x", scale: 1 });
    const truck = boxMover("box", "slide", [{ id: "box", name: "Box", min: [1000 + c + 60, -500, 0], max: [2000, 500, 3000] }], { kind: "prismatic", along: "y", scale: -1 });
    const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: c };
    const st = oneStep(0, 100, 0, 0);
    const r = m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck);
    expect(r.status).toBe("sampled-clash");
    // The half-step bound paired with the first end only would have certified it.
    expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "one-end" }).status).toBe("certified");
  });

  describe("the door's bound belongs to the clock in use", () => {
    it("never reuses a 901-state bound at a 10x coarser clock", () => {
      const m = need();
      // A long thin leaf (3 m) and a small post its tip sweeps through between two 1-degree samples.
      const R = 3000;
      const door = boxMover("long", "fold_q", [{ id: "leaf", name: "Long leaf", min: [0, -10, 0], max: [R, 10, 3000] }], { kind: "revolute", at: [0, 0], scale: 90 });
      const mid = (0.5 * Math.PI) / 180 + (30 * Math.PI) / 180; // halfway through the step from 30 to 31 degrees
      const px = (R - 200) * Math.cos(mid);
      const py = (R - 200) * Math.sin(mid);
      const post = boxMover("post", "slide", [{ id: "post", name: "Post", min: [px - 1, py - 1, 0], max: [px + 1, py + 1, 3000] }], { kind: "prismatic", along: "y", scale: -1 });
      const c = 5;
      const scene: CoMotion.CoMotionScene = { door, truck: post, fixed: [], clearanceMm: c };
      const q0 = 30 / 90;
      const q1 = 31 / 90;
      expect(leastGap(scene, q0, 0)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, q1, 0)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, (q0 + q1) / 2, 0)).toBeLessThan(0);
      // The bound a 901-state sweep of this leaf gives.
      const fine = partSweep(door.def, {}, { param: "fold_q", from: 0, to: 1, steps: 900 }, "medium");
      if ("refusedAt" in fine) throw new Error(fine.why);
      const reused = fine.bounds.missedByBody.leaf!;
      expect(reused).toBeGreaterThan(0);
      const { door: dp, truck: tp, t0, t1 } = oneStep(q0, q1, 0, 0, 0.1);
      const own = m.certifyStep(scene, 0, t0, t1, dp, tp, { keepPairs: true });
      expect(own.status).toBe("unproven");
      expect(own.boundMm.door).toBeGreaterThan(9 * reused);
      expect(m.certifyStep(scene, 0, t0, t1, dp, tp, { mutant: `reuse-bound:${reused}` }).status).toBe("certified");
    });

    it("charges the proxy door about ten times its 901-state bound at a 90-step clock", () => {
      const m = need();
      const fine = partSweep(proxy(), {}, { param: "fold_q", from: 0, to: 1, steps: 900 }, "medium");
      if ("refusedAt" in fine) throw new Error(fine.why);
      expect(fine.uncertified).toBeUndefined();
      expect(fine.bounds.missedMm).toBeCloseTo(3.7249, 3); // read: BD02-KERNEL/r5-slim/final-certification.json
      const scene = m.departureScene({ door: proxy() });
      const door = m.piecewiseLinear([[0, 0], [90, 1]], "one degree a step");
      const r = m.certifyTimeline(scene, m.buildClock(0, 90, 1, [door]), door, m.still(0));
      expect(r.steps).toHaveLength(90);
      expect(Math.max(...r.steps.map((s) => s.boundMm.door))).toBeGreaterThan(9 * fine.bounds.missedMm);
    });

    it("refuses to bound a step that turns a joint more than a quarter turn (60 degrees of door turns the solved fold hinge 120)", () => {
      const m = need();
      const scene = m.departureScene({ door: proxy() });
      const { door, truck, t0, t1 } = oneStep(0, 60 / 90, 0, 0, 1);
      const r = m.certifyStep(scene, 0, t0, t1, door, truck);
      expect(r.status).toBe("sampled-only");
      expect(r.reason).toMatch(/turns 120° in one step/);
    });
  });

  describe("a reversal off the clock grid", () => {
    // The door opens to fold_q 0.225 at t = 2.25 s and closes again: sampled at 2.0 and 2.5 s it reads 0.2 both times.
    const reversal = () => need().piecewiseLinear([[0, 0], [2.25, 0.225], [4.5, 0]], "open and straight back");
    // A post the leaf reaches only near the reversal: clear at fold_q 0.2, inside the jamb leaf at 0.225.
    const scene = (): CoMotion.CoMotionScene => {
      const r = 800;
      const phi = ((18 + 4.959) * Math.PI) / 180;
      const x = r * Math.cos(phi);
      const y = r * Math.sin(phi);
      return { door: { label: "door", def: proxy(), values: {}, param: "fold_q" }, truck: boxMover("post", "slide", [{ id: "post", name: "Post", min: [x - 20, y, 0], max: [x, y + 20, 3000] }], { kind: "prismatic", along: "y", scale: -1 }), fixed: [], clearanceMm: 10 };
    };

    it("is a sample when the clock is built from the profiles", () => {
      const m = need();
      const door = reversal();
      expect(m.buildClock(0, 4.5, 0.5, [door, m.still(0)])).toContain(2.25);
    });

    it("makes the step that hides it sampled-only, and the rule without that check certifies a clash", () => {
      const m = need();
      const sc = scene();
      const door = reversal();
      expect(door.at(2.0)).toBeCloseTo(door.at(2.5), 12);
      expect(leastGap(sc, door.at(2.0), 0)).toBeGreaterThanOrEqual(sc.clearanceMm);
      expect(leastGap(sc, 0.225, 0)).toBeLessThan(0);
      const times = m.buildClock(0, 4.5, 0.5, [door], false);
      expect(times).not.toContain(2.25);
      const r = m.certifyTimeline(sc, times, door, m.still(0));
      const hiding = r.steps.find((s) => s.t0 === 2 && s.t1 === 2.5);
      expect(hiding?.status).toBe("sampled-only");
      expect(hiding?.reason).toMatch(/2\.25 s falls between the samples/);
      expect(r.certified).toBe(false);
      const blind = m.certifyStep(sc, 0, 2, 2.5, door, m.still(0), { mutant: "no-breaks" });
      expect(blind.status).toBe("certified");
    });
  });

  describe("one mover still", () => {
    it("door held, truck moving: an arm crosses a fold leaf's free end between samples", () => {
      const m = need();
      const c = 30;
      const truck = boxMover("arm", "slide", [{ id: "arm", name: "Side arm", min: [1525, 110, 1000], max: [2600, 130, 1200] }], { kind: "prismatic", along: "y", scale: -1 });
      const scene: CoMotion.CoMotionScene = { door: { label: "door", def: proxy(), values: {}, param: "fold_q" }, truck, fixed: [], clearanceMm: c };
      const q = 0.5;
      const s1 = 170;
      expect(leastGap(scene, q, 0)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, q, s1)).toBeGreaterThanOrEqual(c);
      expect(leastGap(scene, q, s1 / 2)).toBeLessThan(0);
      const { door, truck: tp, t0, t1 } = oneStep(q, q, 0, s1);
      expect(m.certifyStep(scene, 0, t0, t1, door, tp).status).toBe("unproven");
      // Without the truck's own term (the truck read as parked at each sample), it would have been called clear.
      expect(m.certifyStep(scene, 0, t0, t1, door, tp, { mutant: "no-truck-term" }).status).toBe("certified");
    });
    // Truck still, door moving: "a leaf tip sweeping through a truck corner in one coarse step" above.
  });

  it("reports FF300 sampled-only on every step, with the kernel's own reason", () => {
    const m = need();
    const scene = m.departureScene({ door: ff300Door() });
    const st = m.departureStaging(() => 0);
    const tl = m.timelineOf({ strokeS: 10, qPart: 1, tOpen: -10, tGo: 0, tClose: 12 }, st);
    const r = m.certifyTimeline(scene, tl.times.slice(0, 40), tl.door, tl.truck);
    expect(r.counts["sampled-only"]).toBe(r.steps.length);
    for (const s of r.steps) expect(s.reason).toContain('closure "West trolley in its head track" solves joints at the tested states');
  });

  it("holds the truck at its exit, so a door that closes long after the truck has gone is still certified", () => {
    // Found by the earliest-roll run: a cruising truck passes the kernel's ±131072 mm pose limit about 50 s after it
    // rolls, and every later step was sampled-only. Past the exit the truck is out of the scene; it holds there.
    const m = need();
    const scene = m.departureScene({ door: proxy() });
    const st = m.departureStaging(m.proxyAreaM2(PROXY));
    const tl = m.timelineOf({ strokeS: 10, qPart: 1, tOpen: -10, tGo: 0, tClose: 60 }, st);
    expect(tl.truck.at(tl.truckExitAt + 100)).toBe(st.exitSlideMm);
    expect(tl.truck.breaks).toContain(tl.truckExitAt);
    const r = m.certifyTimeline(scene, tl.times, tl.door, tl.truck, { keepPairs: false });
    expect(r.counts["sampled-only"]).toBe(0);
    expect(r.certified).toBe(true);
  });

  describe("found by the independent review", () => {
    it("never uses the hull form for a truck that turns: the hull of two poses doesn't hold the turn between them", () => {
      const m = need();
      // A 1 m arm turning 90° in one step (the kernel's limit) past a post at radius ~885-914 on the 45° line.
      const door = boxMover("far", "fold_q", [{ id: "far", name: "Far box", min: [5000, 5000, 0], max: [5100, 5100, 3000] }], { kind: "prismatic", along: "x", scale: 1 });
      const truck = boxMover("arm", "slide", [{ id: "arm", name: "Arm", min: [0, -25, 0], max: [1000, 25, 3000] }], { kind: "revolute", at: [0, 0], scale: 90 });
      const post = { id: "post", name: "Post", pieces: [boxConvex({ min: p3(626, 626, 0), max: p3(646, 646, 3000) })] };
      const scene: CoMotion.CoMotionScene = { door, truck, fixed: [post], clearanceMm: 100 };
      const st = oneStep(0, 0, 0, 1, 1);
      // The fixture does what it says: clear by 601 mm at both samples, through the post halfway.
      for (const s of [0, 1]) expect(leastGap(scene, 0, s)).toBeGreaterThan(600);
      expect(leastGap(scene, 0, 0.5)).toBeLessThan(0);
      const r = m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck);
      expect(r.status).not.toBe("certified");
    });

    it("says sampled-only when the driving parameter also sets the drawn shapes (rest solids would be wrong)", () => {
      const m = need();
      // A leaf whose top is the driving parameter itself, barely moved by its joint: at h = 2000 it reaches a post
      // that starts at z = 1000; its rest shape (h = 0) stops at z = 0.
      const door = boxMover("grow", "h", [{ id: "leaf", name: "Leaf", min: [0, 0, -1], max: [1000, 50, 1] }], { kind: "prismatic", along: "z", scale: 1e-9 });
      const model = door.def.model as unknown as { features: Array<{ end: unknown }> };
      model.features[0]!.end = { param: "h" };
      const truck = boxMover("post", "slide", [{ id: "post", name: "Post", min: [400, -100, 1000], max: [600, 150, 3000] }], { kind: "prismatic", along: "y", scale: -1 });
      const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: 100 };
      const top = Math.max(...partBodyPieces(door.def, { h: 2000 }, "medium").flatMap((b) => b.pieces.pieces.flatMap((p) => Array.from(p.positions).filter((_, i) => i % 3 === 2))));
      expect(top).toBeGreaterThan(1000);
      const st = oneStep(2000, 2000, 0, 0);
      const r = m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck);
      expect(r.status).toBe("sampled-only");
      expect(r.reason).toMatch(/also sets the drawn shapes/);
    });

    it("refuses to look for a slide past the truck's exit instead of searching forever", () => {
      const m = need();
      const truck = m.truckProfile({ tGo: 0, accelMmS2: 1000, vmaxMmS: 2500, exitSlideMm: 1000 });
      expect(() => m.timeAtSlide(truck, 0, 2000)).toThrow(/never reaches/);
      expect(m.timeAtSlide(truck, 0, 1000)).toBeCloseTo(Math.sqrt(2), 9);
    });
  });

  describe("clocks and receipts (second independent review)", () => {
    it("RED: rejects a zero-interval clock even when its only pose collides", () => {
      const m = need();
      const door = boxMover("leaf", "x", [{ id: "leaf", name: "Leaf", min: [0, 0, 0], max: [100, 100, 100] }], { kind: "prismatic", along: "x", scale: 1 });
      const truck = boxMover("truck", "slide", [{ id: "truck", name: "Truck", min: [50, 50, 0], max: [150, 150, 100] }], { kind: "prismatic", along: "y", scale: -1 });
      const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: 150 };
      expect(leastGap(scene, 0, 0)).toBeLessThan(0);
      for (const times of [[], [0]]) {
        expect(() => m.certifyTimeline(scene, times, m.still(0), m.still(0))).toThrow();
      }
    });

    it("checks the whole clock before judging a step, and refuses a step that isn't an interval", () => {
      const m = need();
      const door = boxMover("leaf", "x", [{ id: "leaf", name: "Leaf", min: [0, 0, 0], max: [100, 100, 100] }], { kind: "prismatic", along: "x", scale: 1 });
      const truck = boxMover("truck", "slide", [{ id: "truck", name: "Truck", min: [50, 50, 0], max: [150, 150, 100] }], { kind: "prismatic", along: "y", scale: -1 });
      const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: 150 };
      // The first step clashes, so stopping at it would never reach the bad times later in the clock.
      for (const times of [[0, 0.1, NaN], [0, 0.1, Infinity], [0, 0.1, 0.1], [0, 0.1, 0.05]]) {
        expect(() => m.certifyTimeline(scene, times, m.still(0), m.still(0), { stopAtFirstFailure: true })).toThrow();
      }
      for (const [t0, t1] of [[0, 0], [0.1, 0], [NaN, 0.1], [0, Infinity]] as const) {
        expect(() => m.certifyStep(scene, 0, t0, t1, m.still(0), m.still(0))).toThrow(/t0 < t1/);
      }
    });

    it("records the rule it judged by on every result, and refuses a mutation control it can't read", () => {
      const m = need();
      const door = boxMover("leaf", "x", [{ id: "leaf", name: "Leaf", min: [0, 0, 0], max: [100, 100, 100] }], { kind: "prismatic", along: "x", scale: 1 });
      const truck = boxMover("truck", "slide", [{ id: "truck", name: "Truck", min: [5000, 0, 0], max: [5100, 100, 100] }], { kind: "prismatic", along: "y", scale: -1 });
      const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: 150 };
      const st = oneStep(0, 10, 0, 10);
      const reviewed = { id: "co-motion/1", mutant: "", boundScale: 1, from: { mutant: "option", boundScale: "option" }, reviewed: true };
      const r = m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "", boundScale: 1 });
      expect(r.status).toBe("certified");
      expect(r.rule).toEqual(reviewed);
      const tl = m.certifyTimeline(scene, [0, 0.05, 0.1], st.door, st.truck, { mutant: "", boundScale: 1 });
      expect(tl.rule).toEqual(reviewed);
      for (const step of tl.steps) expect(step.rule).toEqual(reviewed);
      expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "one-end", boundScale: 1 }).rule.reviewed).toBe(false);
      expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "", boundScale: 0.99 }).rule).toMatchObject({ boundScale: 0.99, reviewed: false });
      for (const bad of [{ mutant: "one_end" }, { mutant: "reuse-bound:abc" }, { boundScale: 0 }, { boundScale: -1 }, { boundScale: NaN }]) {
        expect(() => m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "", boundScale: 1, ...bad })).toThrow();
      }
      // From the environment: the receipt says so, and an option still wins. Restores whatever the run set.
      const saved = { mutant: process.env.CHOREO_MUTANT, scale: process.env.CHOREO_BOUND_SCALE };
      try {
        process.env.CHOREO_MUTANT = "one-end";
        process.env.CHOREO_BOUND_SCALE = "0.99";
        expect(m.ruleReceipt()).toEqual({ id: "co-motion/1", mutant: "one-end", boundScale: 0.99, from: { mutant: "env", boundScale: "env" }, reviewed: false });
        expect(m.ruleReceipt({ mutant: "" })).toMatchObject({ mutant: "", from: { mutant: "option", boundScale: "env" }, reviewed: false });
        process.env.CHOREO_BOUND_SCALE = "0.99x";
        expect(() => m.ruleReceipt({ mutant: "" })).toThrow(/bound scale/);
      } finally {
        for (const [k, v] of [["CHOREO_MUTANT", saved.mutant], ["CHOREO_BOUND_SCALE", saved.scale]] as const) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    });
  });

  // A sensitivity check, not a collision witness: this fixture is clear in fact, so certifying it under a shrunken bound
  // is not a false green. The arc test below is the collision witness (second independent review).
  it("sensitivity: sits 0.5 % of its bound short, so a 1 % shrink of the bound would certify it", () => {
    const m = need();
    // A slider leaf moving 80 mm toward a box that slides 200 mm past it sideways: both movers charged.
    const door = boxMover("slider", "x", [{ id: "leaf", name: "Slider", min: [0, 0, 0], max: [1000, 50, 3000] }], { kind: "prismatic", along: "x", scale: 1 });
    const truck = boxMover("box", "slide", [{ id: "box", name: "Box", min: [1300, -500, 0], max: [2300, 500, 3000] }], { kind: "prismatic", along: "y", scale: -1 });
    const probe: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: 0 };
    const st = oneStep(0, 80, 0, 200);
    // Calibrate with the correct rule pinned (immune to the mutation environment).
    const cal = m.certifyStep(probe, 0, st.t0, st.t1, st.door, st.truck, { keepPairs: true, mutant: "", boundScale: 1 });
    const pair = cal.pairs![0]!;
    expect(pair.missA).toBeGreaterThan(0);
    expect(pair.missB).toBeGreaterThan(0);
    const hull = pair.hullMargin >= pair.scalarMargin;
    const bound = hull ? pair.missA + pair.roundB : pair.missA + pair.missB;
    const gap = hull ? pair.hullGap : Math.min(pair.gapK, pair.gapK1);
    const scene = { ...probe, clearanceMm: gap - 0.995 * bound };
    const r = m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck);
    expect(r.marginMm).toBeCloseTo(-0.005 * bound, 6);
    expect(r.status).not.toBe("certified");
  });

  // The second independent review's physical witness: a tip on a 100 m radius swings 30 degrees in one step past a post at
  // 15 degrees. Both samples are clear by about 26 m and the tip passes through the post mid-arc, so a 1 % shrink of
  // the bound certifies a real collision. Its middle assertion reads the mutation environment and turns red under
  // CHOREO_BOUND_SCALE=0.99.
  it("a 1% bound shrink can hide a physical mid-arc collision", () => {
    const m = need();
    const R = 100000;
    const px = R * Math.cos(Math.PI / 12);
    const py = R * Math.sin(Math.PI / 12);
    const door = boxMover("arc", "fold_q", [{ id: "tip", name: "Tip", min: [R - 1, -1, 0], max: [R + 1, 1, 2] }], { kind: "revolute", at: [0, 0], scale: 30 });
    const truck = boxMover("post", "slide", [{ id: "post", name: "Post", min: [px - 1, py - 1, 0], max: [px + 1, py + 1, 2] }], { kind: "prismatic", along: "y", scale: -1 });
    const scene: CoMotion.CoMotionScene = { door, truck, fixed: [], clearanceMm: 150 };
    const st = oneStep(0, 1, 0, 0, 1);
    expect(2 * R * Math.sin(Math.PI / 24) - 2 * Math.SQRT2).toBeGreaterThan(26102);
    expect(leastGap(scene, 0, 0)).toBeGreaterThanOrEqual(scene.clearanceMm);
    expect(leastGap(scene, 1, 0)).toBeGreaterThanOrEqual(scene.clearanceMm);
    expect(leastGap(scene, 0.5, 0)).toBeLessThan(0);
    expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "", boundScale: 1 }).status).toBe("unproven");
    // This assertion is intended to turn red under CHOREO_BOUND_SCALE=0.99.
    expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "" }).status).not.toBe("certified");
    // Confirm the intentional mutant can actually accept the collision.
    expect(m.certifyStep(scene, 0, st.t0, st.t1, st.door, st.truck, { mutant: "", boundScale: 0.99 }).status).toBe("certified");
  });
});
