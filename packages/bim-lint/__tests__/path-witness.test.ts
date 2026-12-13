/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkVehicleMove } from "../src/move-vehicle";
import type { PathObstacle, PathSegment, Vehicle } from "../src/geometry/swept-path";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// The vehicles and cases of move-vehicle.test.ts and move-vehicle-turned.test.ts, as declared obstacles. Synthetic.
const truck: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "body", x: [-2400, 7500], y: [-1300, 1300], z: [300, 2200] }] };
const car: Vehicle = { wheelbase: 2700, track: 1550, maxSteerDeg: 35, layers: [{ id: "body", x: [-900, 3700], y: [-900, 900], z: [150, 1500] }] };
const post = (id: string, x: number, y: number, radius = 0, clearance = 0, z: [number, number] = [0, 1000]): PathObstacle => ({ id, kind: "post", at: [x, y], radius, z, clearance });
const left = (deg: number, radius = 9000): PathSegment => ({ kind: "arc", radius, side: "left", deg });
const straight = (length: number): PathSegment => ({ kind: "straight", length });
const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
  elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
const go = (segments: PathSegment[], obstacles: PathObstacle[], start = { x: 0, y: 0, headingDeg: 0 }, vehicle = truck) =>
  checkVehicleMove(empty, { kind: "vehicle", vehicle, start, segments, obstacles }, []);
const SQ2 = Math.SQRT2, A = 1500, B = 100, KX = 3700 + 5000;
function kerb(g: number): PathObstacle {
  const lc = { x: KX, y: 900 + g * SQ2 }, k = { x: lc.x + (A + B) / SQ2, y: lc.y + (A - B) / SQ2 };
  return { id: "kerb", kind: "box", x: [k.x - A, k.x + A], y: [k.y - B, k.y + B], z: [0, 300], rotDeg: 45, clearance: 20 };
}
const jambs: PathObstacle[] = [
  { id: "jambL", kind: "box", x: [6000, 6300], y: [1800, 2400], z: [0, 4000], clearance: 300 },
  { id: "jambR", kind: "box", x: [6000, 6300], y: [-2400, -1800], z: [0, 4000], clearance: 300 },
];
const bollards = [post("b1", 8000, 2200, 150, 100), post("b2", 8000, -2200, 150, 100), post("b3", 20000, 4000, 150, 100)];
const exit = (L: number) => go([straight(L), left(90)], [...jambs, ...bollards], { x: -8000, y: 0, headingDeg: 0 });

type Pair = { layer: string; obstacle: string; lower: number; upper: number; upperAt: number; contactAt: number | null };
type Body = { params: { segments: PathSegment[]; obstacles: PathObstacle[] }; driver: { to: number }; certifiedTo: number; segments: { to: number; pairs: Pair[] }[] };
function forge(w: MoveWitness, f: (w: Body) => void): MoveWitness {
  const { digest: _d, ...body } = JSON.parse(JSON.stringify(w)) as MoveWitness;
  f(body as unknown as Body);
  return { ...body, digest: witnessDigest(body) };
}
const reason = (w: MoveWitness) => { const c = checkWitness(w); return c.status === "rejected" ? c.reason : c.status; };
const pairOf = (w: Body, seg: number, id: string) => w.segments[seg]!.pairs.find((p) => p.obstacle === id)!;

describe("path witnesses: the honest ones check", () => {
  it("Clear, Blocked and halted paths, posts, boxes and turned boxes all check ok (no longer unchecked)", () => {
    const answers = [
      go([left(90)], [post("p", 4500, 3000)]), go([left(45)], [post("p", 12000, 9000)]), go([left(200)], [post("p", 0, 22000)]),
      go([left(90)], [post("p", 12000, 9000)]), go([left(90, 5700)], []),
      go([straight(5000)], [kerb(25)], undefined, car), go([straight(5050)], [kerb(25)], undefined, car),
      exit(10000), exit(13000), exit(16000),
      go([straight(1000)], [{ id: "bar", kind: "box", x: [-3000, 5000], y: [1300, 1500], z: [0, 1000], rotDeg: 20 }], undefined, car),
      go([straight(2000), { kind: "arc", radius: 6000, side: "left", deg: 60 }], [{ id: "b", kind: "box", x: [5700, 6700], y: [1500, 1900], z: [0, 1000], rotDeg: 90 }], undefined, car),
    ];
    for (const a of answers) {
      expect(a.proof.witness.kind).toBe("path");
      expect(checkWitness(a.proof.witness)).toEqual({ status: "ok", certifiedTo: a.proof.witness.certifiedTo });
    }
  });
});

describe("path witnesses: tampered ones are refused (mutants, re-digested)", () => {
  const t1 = go([left(90)], [post("p", 4500, 3000)]).proof.witness, t2 = go([left(90)], [post("p", 12000, 9000)]).proof.witness;
  const e13 = exit(13000).proof.witness, kerb25 = go([straight(5000)], [kerb(25)], undefined, car).proof.witness;
  const hit = go([straight(5050)], [kerb(25)], undefined, car).proof.witness;
  it("a touch claimed clear", () => {
    expect(reason(forge(t2, (w) => { const p = pairOf(w, 0, "p"); p.lower = 5; p.contactAt = null; }))).toBe("lower");
  });
  it("a clearance stretched past its requirement (270 → 310 mm against 300), or by 5 mm", () => {
    expect(reason(forge(e13, (w) => { pairOf(w, 1, "jambR").lower = 310; }))).toBe("lower");
    expect(reason(forge(t1, (w) => { pairOf(w, 0, "p").lower = 205; }))).toBe("lower");
  });
  it("a reached distance understated, or a contact claimed where there is none", () => {
    expect(reason(forge(e13, (w) => { pairOf(w, 1, "jambR").upper = 200; }))).toBe("upper");
    expect(reason(forge(t2, (w) => { pairOf(w, 0, "p").contactAt = 1; }))).toBe("contact");
  });
  it("an obstacle's pair dropped, or a segment dropped", () => {
    expect(reason(forge(e13, (w) => { w.segments[1]!.pairs = w.segments[1]!.pairs.filter((p) => p.obstacle !== "b1"); }))).toBe("pairs");
    expect(reason(forge(e13, (w) => { w.segments.pop(); }))).toBe("segments");
  });
  it("the scene moved under the claims: a post nearer, the kerb turned 40° instead of 45°", () => {
    expect(reason(forge(t1, (w) => { const o = w.params.obstacles[0] as unknown as { at: [number, number] }; o.at = [4500, 2900]; }))).toBe("lower");
    // Turned to 40° the kerb stands further off: the 25 mm lower bound still holds, the reached 25 mm does not.
    expect(reason(forge(kerb25, (w) => { (w.params.obstacles[0] as { rotDeg: number }).rotDeg = 40; }))).toBe("upper");
    expect(reason(forge(hit, (w) => { (w.params.obstacles[0] as { rotDeg: number }).rotDeg = 0; }))).toBe("upper");
  });
  it("a tighter turn than the lock allows, claimed drivable", () => {
    // R 5 m against the 5.8 m the 45° lock allows: the path halts at 0, so no segment may be listed.
    expect(reason(forge(t1, (w) => {
      (w.params.segments[0] as { radius: number }).radius = 5000;
      w.driver.to = w.certifiedTo = w.segments[0]!.to = 5000 * 90 * Math.PI / 180;
    }))).toBe("segments");
  });
});
