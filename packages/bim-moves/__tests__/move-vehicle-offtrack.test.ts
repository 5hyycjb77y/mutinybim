/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkVehicleMove, routeOfftrack, type PathSegment, type Vehicle } from "../src";

// The whole route's offtracking in the vehicle answer (spec.offtrack). Synthetic truck: wheelbase 5.8 m.
const truck: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "body", x: [-2400, 7500], y: [-1300, 1300], z: [300, 2200] }] };
const start = { x: 0, y: 0, headingDeg: 0 };
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], offtrack?: boolean | number) => checkVehicleMove(empty, { kind: "vehicle", vehicle: truck, start, segments, ...(offtrack !== undefined ? { offtrack } : {}) }, []);

describe("route offtracking in the answer", () => {
  const R = 9000, turn: PathSegment[] = [{ kind: "straight", length: 15000 }, { kind: "arc", radius: R, side: "left", deg: 180 }, { kind: "straight", length: 15000 }];
  it("a long arc reaches the steady offtrack √(R² + W²) − R: the certified upper bound sits just above it", () => {
    const closed = Math.hypot(R, truck.wheelbase) - R, a = go(turn, true);
    expect(a.offtrack!.upper).toBeGreaterThanOrEqual(closed);
    expect(a.offtrack!.upper).toBeLessThan(closed + 10);
    expect(a.offtrack).toEqual(routeOfftrack({ vehicle: truck, start, segments: turn }, 10));
  });
  it("a finer step tightens it; not asked, the answer carries nothing new", () => {
    const closed = Math.hypot(R, truck.wheelbase) - R;
    expect(go(turn, 5).offtrack!.upper - closed).toBeLessThan(go(turn, true).offtrack!.upper - closed + 1e-9);
    expect("offtrack" in go(turn)).toBe(false);
  });
  it("a path that halts (under the steering lock) has none", () => {
    expect(go([{ kind: "arc", radius: 4000, side: "left", deg: 90 }], true).offtrack).toBeNull();
  });
});
