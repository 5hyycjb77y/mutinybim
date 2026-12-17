/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, secondTrailerOfftrack, steadySecondBehind, type ConverterDolly, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { checkPathWitness } from "../src/geometry/path-witness";
import { checkWitness, type MoveWitness } from "../src/geometry/moves-answer";

// A converter dolly (an A-dolly): the second trailer's front rests on a dolly whose drawbar hangs on the pin e₂
// behind the first trailer's axle. One more follower in the cascade, with its own limit. Synthetic road train, not a
// design vehicle: W = 5.8 m; first e₁ = 0.5 m, L₁ = 8 m; drawbar pin e₂ = 1.5 m, drawbar d = 3.5 m, fifth wheel over
// the dolly axle (f = 0); second kingpin to axle L₂ = 9 m. The B-double compared puts the same second trailer's
// kingpin straight on the pin e₂ + d = 5 m behind the first axle (no joint between).
const W = 5800, e1 = 500, L1 = 8000, e2 = 1500, d = 3500, L2 = 9000;
const deg = (r: number) => r * 180 / Math.PI;
const box2 = [{ id: "box2", x: [-1200, 10500] as const, y: [-1250, 1250] as const, z: [300, 3500] as const }];
const rig = (dolly: Partial<ConverterDolly> | null, over: { tiller?: number; starts?: [number, number, number]; against?: boolean } = {}): Vehicle => ({
  wheelbase: W, track: 2500, maxSteerDeg: 45, layers: [{ id: "cab", x: [-1000, 7000], y: [-1250, 1250], z: [300, 3500] }],
  trailer: { hitch: e1, wheelbase: L1, maxHitchDeg: 80, ...(over.tiller ? { tiller: { gain: over.tiller } } : {}), ...(over.starts ? { startHitchDeg: over.starts[0] } : {}), layers: [{ id: "box", x: [-1200, 8500], y: [-1250, 1250], z: [300, 3500] }],
    trailer: dolly ? { hitch: e2, wheelbase: L2, maxHitchDeg: 80, ...(over.starts ? { startHitchDeg: over.starts[2] } : {}), ...(over.against ? { againstTrailer: true, againstTractor: true } : {}), dolly: { drawbar: d, maxHitchDeg: 60, ...(over.starts ? { startHitchDeg: over.starts[1] } : {}), ...dolly }, layers: box2 }
      : { hitch: e2 + d, wheelbase: L2, maxHitchDeg: 80, layers: box2 } } });
const start = { x: 0, y: 0, headingDeg: 0 };
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], obstacles: PathObstacle[], vehicle: Vehicle) => checkVehicleMove(empty, { kind: "vehicle", vehicle, start, segments, obstacles }, []);
const corner = (R: number): PathSegment[] => [{ kind: "straight", length: 20000 }, { kind: "arc", radius: R, side: "left", deg: 90 }, { kind: "straight", length: 25000 }];
const held = (R: number, tiller?: number) => {
  const st = steadySecondBehind(R, rig({}, { tiller }).trailer!, rig({}).trailer!.trailer!)!;
  return { st, vehicle: rig({}, { tiller, starts: [deg(st.psi1), deg(st.psiD!), deg(st.psi2)] }) };
};

describe("a converter dolly: closed forms", () => {
  it("each axle runs its own circle: R_D = √(R₁² + e₂² − d²), R₂ = √(R_D² + f² − L₂²); held there, every enclosure stays put", () => {
    const R = 20000, { st, vehicle } = held(R), R1 = Math.sqrt(R * R + e1 * e1 - L1 * L1), RD = Math.sqrt(R1 * R1 + e2 * e2 - d * d);
    expect(st.rD!).toBeCloseTo(RD, 6);
    expect(st.r2).toBeCloseTo(Math.sqrt(RD * RD - L2 * L2), 6);
    const hub: PathObstacle = { id: "hub", kind: "post", at: [0, R], radius: 0, z: [0, 1000] };
    const a = checkSweptPath({ vehicle, start, segments: [{ kind: "arc", radius: R, side: "left", deg: 90 }], obstacles: [hub] }), s = a.segments[0]!;
    expect(Math.abs(s.hitchDolly!.maxAbsDeg - deg(st.psiD!))).toBeLessThan(1e-6);
    expect(Math.abs(s.hitch2!.maxAbsDeg - deg(st.psi2))).toBeLessThan(1e-6);
    expect(s.dollySteady!.axleRadius).toBeCloseTo(RD, 6);
    expect(s.trailer2Steady!.axleRadius).toBeCloseTo(st.r2, 6);
    expect(Math.abs(s.pairs.find((p) => p.layer === "box2")!.lower - (st.r2 - 1250))).toBeLessThan(1);
    expect(a.state).toBe("clear");
  });
  it("behind a tillered first trailer the dolly leads on a sideways-moving axle; held at the geometric steady angles it stays there", () => {
    const R = 20000, { st, vehicle } = held(R, 0.4), s = checkSweptPath({ vehicle, start, segments: [{ kind: "arc", radius: R, side: "left", deg: 60 }], obstacles: [] }).segments[0]!;
    expect(Math.abs(s.hitchDolly!.maxAbsDeg - deg(st.psiD!))).toBeLessThan(1e-6);
    expect(Math.abs(s.hitch2!.maxAbsDeg - deg(st.psi2))).toBeLessThan(1e-6);
  });
});

describe("a converter dolly against a B-double", () => {
  it("round the same corner the A-double's rear trailer cuts in further: the dolly's joint adds offtracking", () => {
    const route = { start, segments: corner(16000) };
    const a = secondTrailerOfftrack({ ...route, vehicle: rig({}) })!, b = secondTrailerOfftrack({ ...route, vehicle: rig(null) })!;
    expect(a.upper - b.upper).toBeGreaterThan(500);
  });
  it("every unit against the others, and the world, is re-checked through the dolly (the second posed by two angles in the first's frame)", () => {
    const post: PathObstacle = { id: "lamp", kind: "post", at: [26000, 9000], radius: 200, z: [0, 1000] };
    const vehicle = rig({}, { against: true }), segments = corner(16000), obstacles = [post], r = checkSweptPath({ vehicle, start, segments, obstacles });
    expect(r.state).toBe("clear");
    expect(r.clearance[0]!.lower).toBeGreaterThan(0);
    expect(r.segments[1]!.coupling!.map((c) => c.obstacle).sort()).toEqual(["box", "cab"]);
    const w = checkPathWitness({ vehicle, start, segments, obstacles }, { from: 0, to: r.length }, r.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs, ...(s.coupling ? { coupling: s.coupling } : {}) })));
    expect(w).toEqual({ ok: true, to: r.length });
  });
  it("a jackknife named at the dolly: a tight corner takes the drawbar past its limit, and the checker stops there too", () => {
    const a = go(corner(11000), [], rig({ maxHitchDeg: 15 }));
    expect(a.path.halt).toMatchObject({ reason: "hitch-limit-exceeded", segment: 1, hitch: "dolly" });
    expect(a.path.halt!.detail).toContain("dolly drawbar");
    expect(a.path.validTo).toBe(20000);
    expect(checkWitness(a.proof.witness as MoveWitness).status).toBe("ok");
  });
  it("a malformed dolly is path-invalid at the start", () => {
    for (const bad of [{ drawbar: 0 }, { maxHitchDeg: 180 }, { fifthWheel: Infinity }])
      expect(checkSweptPath({ vehicle: rig(bad), start, segments: corner(16000), obstacles: [] }).halt).toMatchObject({ reason: "path-invalid", segment: 0 });
  });
});
