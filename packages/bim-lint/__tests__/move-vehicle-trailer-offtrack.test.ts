/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkVehicleMove, routeOfftrack, steadyTillerHitch, trailerOfftrack, type PathSegment, type Vehicle } from "../src";

// The trailer's axle offtracking over the route, from the tractor's front-axle path. Synthetic rig:
// wheelbase W = 5.8 m, pin e = 500 mm behind the rear axle, trailer L_t = 8 m. On a long arc of radius
// R the front axle runs √(R² + W²) and the trailer's axle settles on √(R² + e² − L_t²), so the rig's
// offtrack is their difference: 16082.3 − 12698.4 = 3383.9 mm at R = 15 m.
const W = 5800, e = 500, Lt = 8000, R = 15000;
const rig = (tiller?: number, hitch = e): Vehicle => ({ wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }],
  trailer: { hitch, wheelbase: Lt, maxHitchDeg: 80, ...(tiller ? { tiller: { gain: tiller } } : {}), layers: [{ id: "box", x: [-1500, 9000], y: [-1250, 1250], z: [300, 4000] }] } });
const start = { x: 0, y: 0, headingDeg: 0 };
const turn: PathSegment[] = [{ kind: "straight", length: 20000 }, { kind: "arc", radius: R, side: "left", deg: 270 }];
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };

describe("trailer-axle offtracking over the route", () => {
  it("a long arc settles at √(R² + W²) − √(R² + e² − L_t²): the certified upper bound sits just above it", () => {
    const closed = Math.hypot(R, W) - Math.sqrt(R * R + e * e - Lt * Lt), t = trailerOfftrack({ vehicle: rig(), start, segments: turn }, 10)!;
    expect(t.upper).toBeGreaterThan(closed - 1);
    expect(t.upper).toBeLessThan(closed + 15);
    // The trailer cuts in three times as far as the tractor's own rear axle (√(R² + W²) − R = 1082.3).
    expect(t.upper - routeOfftrack({ vehicle: rig(), start, segments: turn }, 10)!.upper).toBeGreaterThan(2000);
  });
  it("a tillered trailer (gain 1, pin on the axle) rides the tractor's rear circle: the same offtrack as the tractor", () => {
    const tow = rig(1, 0), closed = Math.hypot(R, W) - R;
    const t = trailerOfftrack({ vehicle: tow, start, segments: turn }, 10)!;
    expect(t.upper).toBeGreaterThan(closed - 1);
    expect(t.upper).toBeLessThan(closed + 15);
  });
  it("gain 0.5 with an offset pin: the steady tiller angle's axle radius gives the closed form", () => {
    const tow = rig(0.5), k = 1 / R, star = steadyTillerHitch({ length: Lt, offset: e, tiller: 0.5 }, k)!;
    const rA = Math.hypot(e + Lt * Math.cos(star), R - Lt * Math.sin(star)), closed = Math.hypot(R, W) - rA;
    const t = trailerOfftrack({ vehicle: tow, start, segments: turn }, 10)!;
    expect(t.upper).toBeGreaterThan(closed - 1);
    expect(t.upper).toBeLessThan(closed + 15);
  });
  it("in the answer only when asked as { trailer: true }; null without a trailer or when the path halts", () => {
    const go = (offtrack: VehicleOfftrack) => checkVehicleMove(empty, { kind: "vehicle", vehicle: rig(), start, segments: turn, offtrack }, []);
    expect("trailerOfftrack" in go(true)).toBe(false);
    const a = go({ trailer: true });
    expect(a.offtrack).toEqual(routeOfftrack({ vehicle: rig(), start, segments: turn }, 10));
    expect(a.trailerOfftrack).toEqual(trailerOfftrack({ vehicle: rig(), start, segments: turn }, 10));
    const { trailer: _t, ...solo } = rig();
    expect(trailerOfftrack({ vehicle: solo, start, segments: turn })).toBeNull();
    expect(trailerOfftrack({ vehicle: rig(), start, segments: [{ kind: "arc", radius: 4000, side: "left", deg: 90 }] })).toBeNull();
  });
});
type VehicleOfftrack = boolean | number | { step?: number; trailer?: boolean };
