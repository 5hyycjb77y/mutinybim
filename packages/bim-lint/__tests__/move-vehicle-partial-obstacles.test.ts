/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// The world's obstacles inside a partial segment (a fold into the cab before the jackknife limit, in a
// segment that passes the limit later): sought up to the first fold contact. The fold test's rig on a
// long 9 m arc (fold at ψc ≈ 41.29°, ≈ 12251 mm; limit 45°, ≈ 14240 mm). The rear axle circles the hub
// (0, 9000), so the cab's nearest corner (900, 1250) stays √(900² + (R − 1250)²) = 7802.08 mm from a post there.
const Lt = 8000, R = 9000;
const rig: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45,
  layers: [{ id: "cab", x: [900, 7300], y: [-1250, 1250], z: [1200, 3800] }],
  trailer: { hitch: 0, wheelbase: Lt, maxHitchDeg: 45, againstTractor: true, layers: [{ id: "box", x: [-1800, Lt + 100], y: [-1250, 1250], z: [1200, 4000] }] } };
const start = { x: 0, y: 0, headingDeg: 0 };
const turn: PathSegment[] = [{ kind: "arc", radius: R, side: "left", deg: 120 }];
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
type Seg = { to: number; sought?: number; pairs: { lower: number; obstacle: string; layer: string }[] };
const forge = (w0: MoveWitness, edit: (segs: Seg[]) => void) => {
  const body = JSON.parse(JSON.stringify(w0)) as MoveWitness & { segments: Seg[] };
  const { digest: _d, ...rest } = body;
  edit(rest.segments);
  return checkWitness({ ...rest, digest: witnessDigest(rest) } as MoveWitness);
};
const go = (obstacles: PathObstacle[]) => checkVehicleMove(empty, { kind: "vehicle", vehicle: rig, start, segments: turn, obstacles }, []);
// A post on the rear axle's circle at 60° (route length 9424.78 mm): the cab reaches it before the fold.
const th = 60 * Math.PI / 180, onPath: PathObstacle = { id: "bollard", kind: "post", at: [R * Math.sin(th), R - R * Math.cos(th)], radius: 100, z: [0, 2000] };
const hub: PathObstacle = { id: "hub", kind: "post", at: [0, R], radius: 0, z: [0, 2000] };

describe("obstacles inside a partial segment", () => {
  it("are sought up to the fold contact: the cab's least clearance to the hub is √(900² + 7750²) = 7802.08, certified to 0.1 mm", () => {
    const r = checkSweptPath({ vehicle: rig, start, segments: turn, obstacles: [hub] });
    expect(r.state).toBe("blocked");
    const s = r.segments[0]!;
    expect(s.partial).toBe(true);
    expect(s.sought).toBe(r.firstContact!.at);
    expect(r.firstContact!.obstacle).toBe("tractor:cab");
    const cab = s.pairs.find((p) => p.layer === "cab")!;
    const closed = Math.hypot(900, R - 1250);
    expect(cab.lower).toBeLessThanOrEqual(closed);
    expect(cab.upper).toBeGreaterThanOrEqual(closed - 1e-6);
    expect(cab.upper - cab.lower).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(s.pairs.map((p) => p.layer).sort()).toEqual(["box", "cab"]);
  });
  it("a bollard hit before the fold is the first contact; the witness re-derives it", () => {
    const ans = go([onPath]);
    expect(ans.state).toBe("blocked");
    expect(ans.path.firstContact).toMatchObject({ obstacle: "bollard", layer: "cab" });
    expect(ans.path.firstContact!.at).toBeLessThan(ans.path.segments[0]!.sought!);
    expect(checkWitness(ans.proof.witness)).toMatchObject({ status: "ok", certifiedTo: ans.path.validTo });
  });
  it("the checker refuses a stretched clearance, a sought short of the fold, and dropped pairs", () => {
    const ans = go([hub]);
    expect(checkWitness(ans.proof.witness)).toMatchObject({ status: "ok" });
    expect(forge(ans.proof.witness, (s) => { s[0]!.pairs.find((p) => p.layer === "cab")!.lower += 50; })).toMatchObject({ status: "rejected", reason: "lower" });
    expect(forge(ans.proof.witness, (s) => { s[0]!.sought = s[0]!.sought! - 500; })).toMatchObject({ status: "rejected", reason: "route" });
    expect(forge(ans.proof.witness, (s) => { s[0]!.pairs = []; })).toMatchObject({ status: "rejected", reason: "pairs" });
    expect(forge(ans.proof.witness, (s) => { delete s[0]!.sought; })).toMatchObject({ status: "rejected", reason: "route" });
  });
});
