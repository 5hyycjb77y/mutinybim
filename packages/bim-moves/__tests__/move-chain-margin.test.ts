/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, type ChainMove } from "../src";
import { checkWitness } from "../src/geometry/moves-answer";
import { distanceHi, heldPlane, sweptAxisGapLo, trigRange } from "../src/geometry/chain-margin";
import { boxConvex, p3 } from "../../bim-lint/src/geometry/convex";

// A pub sign's arm in plan, in mm: 1000 long, 20 thick (local y ∈ [−10, 10]), 100 tall, turning on
// a pivot at the origin from 0° to 120°. A square lamp post (100 × 100) stands with its near face
// on y = GAP_Y, x ∈ [−50, 50]. The arm's farthest points are its outer corners, at radius
// R = hypot(1000, 10) from the pivot, and the post's nearest point to the pivot is (0, GAP_Y) on
// that face. So the least distance is GAP_Y − R, reached when a corner points straight at the post
// (θ = 90° + atan(10/1000), inside the run): 1100 − 1000.04999875 = 99.95000125 mm.
const L = 1000, T = 10, GAP_Y = 1100;
const R = Math.hypot(L, T);
const LEAST = GAP_Y - R;
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

function model(postY = GAP_Y): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, geometry: object[], position: { x: number; y: number }) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Sign", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry, symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  };
  part("arm", [box([L / 2, 0, 0], [L, 2 * T, 100])], { x: 0, y: 0 });
  part("post", [box([0, 0, 0], [100, 100, 400])], { x: 0, y: postY + 50 });
  return { modelId: "pub", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const spec = (minClearance?: ChainMove["minClearance"], to = 120): ChainMove => ({
  kind: "chain", frame: { originMm: [0, 0, 0], plane: "xy" },
  chain: { ground: "floor", driver: "pivot", links: [{ id: "floor" }, { id: "arm" }],
    joints: [{ id: "pivot", kind: "R", a: "floor", b: "arm", at: { a: [0, 0], b: [0, 0] } }] },
  links: { arm: "arm" }, start: { arm: { x: 0, y: 0, deg: 0 } }, from: 0, to,
  ...(minClearance !== undefined ? { minClearance } : {}),
});

it("closed form: the corner passes the post at 99.95000125 mm", () => {
  expect(LEAST).toBeCloseTo(99.95000125, 7);
  const th = Math.PI / 2 + Math.atan2(T, L);
  // The corner (L, −T) in the arm's frame points straight at the post there: x = 0, y = R.
  expect(L * Math.cos(th) + T * Math.sin(th)).toBeCloseTo(0, 9);
  expect(L * Math.sin(th) - T * Math.cos(th)).toBeCloseTo(R, 9);
});

it("trigRange holds the peak and trough inside the interval, not just the ends", () => {
  const [lo, hi] = trigRange([1, 1], [0, 0], [-0.1, 0.1]);
  expect(hi).toBeGreaterThanOrEqual(1);
  expect(lo).toBeLessThanOrEqual(Math.cos(0.1));
  expect(lo).toBeGreaterThan(Math.cos(0.1) - 1e-12);
  expect(trigRange([1, 1], [0, 0], [3, 3.3])[0]).toBeLessThanOrEqual(-1);
});

it("distanceHi and a swept axis bracket two boxes' gap", () => {
  const a = boxConvex({ min: p3(0, 0, 0), max: p3(1, 1, 1) }), b = boxConvex({ min: p3(3, 4, 0), max: p3(5, 6, 1) });
  const d = distanceHi(a, b), want = Math.hypot(2, 3);
  expect(d.hi).toBeGreaterThanOrEqual(want);
  expect(d.hi - want).toBeLessThan(1e-5);
  // Box a as a moving piece in the xy plane at a fixed pose (the origin, 0 rad), along GJK's axis.
  const local = a.points.map((q) => [q.x, q.y] as const);
  const lo = sweptAxisGapLo({ local, w: [0, 1], slack: 0 }, { x: [0, 0], y: [0, 0], phi: [0, 0] }, heldPlane(b.points.map((q) => [q.x, q.y, q.z])), [d.v.x, d.v.y, d.v.z]);
  expect(lo).toBeLessThanOrEqual(want);
  expect(want - lo).toBeLessThan(1e-5);
});

it("without minClearance there are no rows", () => {
  const a = checkChainMove(model(), spec(), []);
  expect(a.state).toBe("clear");
  expect(a.clearance).toBeNull();
  expect(a.proof.requirements).toEqual([]);
});

it("encloses the closed-form least clearance, to a couple of microns", () => {
  // Named, so it gets a row even though the swept boxes alone keep the post 50 mm away.
  const a = checkChainMove(model(), spec({ by: { post: 50 } }), []);
  expect(a.state).toBe("clear");
  const [c] = a.clearance!;
  expect(c).toMatchObject({ id: "chain:clearance:post", obstacleId: "post", required: 50 });
  const [lo, hi] = c!.achieved;
  expect(lo).toBeLessThanOrEqual(LEAST);
  expect(hi).toBeGreaterThanOrEqual(LEAST);
  expect(hi - lo).toBeLessThan(2e-3);
  // The upper bound came from near one of the two closed-form poses, 90° ± atan(T/L) (either
  // outer corner can point at the post).
  const off = Math.atan2(T, L) * 180 / Math.PI, mid = (c!.at![0] + c!.at![1]) / 2;
  expect(Math.abs(Math.abs(mid - 90) - off)).toBeLessThan(0.1);
  expect(a.proof.requirements).toEqual([expect.objectContaining({ id: "chain:clearance:post", unit: "mm", required: 50, status: "met" })]);
  expect(checkWitness(a.proof.witness).status).toBe("ok");
});

it("below the least it is met; above it is short, and still Clear (D3)", () => {
  const met = checkChainMove(model(), spec(99.9), []);
  expect(met.state).toBe("clear");
  expect(met.proof.verdict).toBe("clear");
  expect(met.proof.requirements[0]!.status).toBe("met");
  const short = checkChainMove(model(), spec(100), []);
  expect(short.state).toBe("clear");
  expect(short.proof.verdict).toBe("clear");
  expect(short.proof.requirements[0]!.status).toBe("short");
});

it("a requirement inside the enclosure is not proven either way", () => {
  const [lo, hi] = checkChainMove(model(), spec({ by: { post: 50 } }), []).clearance![0]!.achieved;
  const a = checkChainMove(model(), spec({ by: { post: (lo + hi) / 2 } }), []);
  expect(a.state).toBe("clear");
  expect(a.proof.requirements[0]!.status).toBe("not_proven");
});

it("a per-obstacle override wins, and with no mm only named obstacles get rows", () => {
  const a = checkChainMove(model(), spec({ by: { post: 150 } }), []);
  expect(a.clearance).toHaveLength(1);
  expect(a.proof.requirements[0]).toMatchObject({ id: "chain:clearance:post", required: 150, status: "short" });
  const none = checkChainMove(model(), spec({ by: { "no-such": 10 } }), []);
  expect(none.clearance).toEqual([]);
});

it("an obstacle the boxes already keep far enough away gets no row", () => {
  // The post 400 mm farther off: every swept box stays far more than 1 mm from the post's box.
  const a = checkChainMove(model(GAP_Y + 400), spec(1), []);
  expect(a.state).toBe("clear");
  expect(a.clearance).toEqual([]);
});

it("a post in the swing is Blocked, never short: rows are not proven", () => {
  const a = checkChainMove(model(950), spec(50), []);
  expect(a.state).toBe("blocked");
  expect(a.proof.verdict).toBe("blocked");
  expect(a.clearance![0]!.achieved).toEqual([0, Infinity]);
  expect(a.proof.requirements[0]!.status).toBe("not_proven");
});

it("a run that stops short of the corner's closest pose has a larger least", () => {
  // To 60°: the post's corner (50, GAP_Y) is nearest the arm's +y face at 60°. It projects onto
  // the arm's axis at 50 cos 60° + GAP_Y sin 60° ≈ 977.6 mm, inside the arm's length, so the gap
  // is its distance to the axis less the half thickness: GAP_Y cos 60° − 50 sin 60° − T ≈ 496.70.
  const a = checkChainMove(model(), spec({ by: { post: 50 } }, 60), []);
  const th = 60 * Math.PI / 180;
  expect(50 * Math.cos(th) + GAP_Y * Math.sin(th)).toBeLessThan(L);
  const want = GAP_Y * Math.cos(th) - 50 * Math.sin(th) - T;
  const [lo, hi] = a.clearance![0]!.achieved;
  expect(lo).toBeLessThanOrEqual(want);
  expect(hi).toBeGreaterThanOrEqual(want);
  expect(hi - lo).toBeLessThan(2e-3);
});

// Self-contact: the folding screen of move-chain-self.test.ts. Leaf C (1000) swings down towards
// leaf A (1000) as the driver θ grows; 20 thick each. Before contact (about 22.38°) the least gap
// is from C's lowest corner to A's top face: H − T − L sin θ − T cos θ, smallest at the end of the
// run. At 20°: 400 − 10 − 342.020 − 9.397 = 38.583 mm.
function screen(): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const leaf = (id: string, len: number, position: { x: number; y: number }, rotationDeg: number) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Leaf", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [box([len / 2, 0, 0], [len, 2 * T, 100])], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm: 0, rotationDeg, values: {}, mark: id }));
  leaf("leaf-a", L, { x: 0, y: 0 }, 0);
  leaf("leaf-b", 400, { x: L, y: 0 }, 90);
  leaf("leaf-c", L, { x: L, y: 400 }, 180);
  return { modelId: "screen", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const screenSpec = (minClearance: ChainMove["minClearance"]): ChainMove => ({
  kind: "chain", frame: { originMm: [0, 0, 0], plane: "xy" },
  chain: {
    ground: "floor", driver: "pivot", links: [{ id: "floor" }, { id: "A" }, { id: "B" }, { id: "C" }],
    joints: [
      { id: "pivot", kind: "R", a: "floor", b: "A", at: { a: [0, 0], b: [0, 0] } },
      { id: "ab", kind: "R", a: "A", b: "B", at: { a: [L, 0], b: [0, 0] } },
      { id: "bc", kind: "R", a: "B", b: "C", at: { a: [400, 0], b: [0, 0] } },
    ],
    couplings: [
      { id: "square", terms: [{ joint: "ab", ratio: 1 }], offset: 90 },
      { id: "swing", terms: [{ joint: "bc", ratio: 1 }, { joint: "pivot", ratio: -1 }], offset: 90 },
    ],
  },
  links: { A: "leaf-a", B: "leaf-b", C: "leaf-c" },
  start: { A: { x: 0, y: 0, deg: 0 }, B: { x: L, y: 0, deg: 90 }, C: { x: L, y: 400, deg: 180 } },
  from: 0, to: 20, selfContact: {}, minClearance,
});

it("self-contact pairs get rows too: leaf C over leaf A, closed form 38.583 mm", () => {
  const th = 20 * Math.PI / 180, want = 400 - T - L * Math.sin(th) - T * Math.cos(th);
  const a = checkChainMove(screen(), screenSpec({ by: { "C/A": 30 } }), []);
  expect(a.state).toBe("clear");
  const self = a.clearance!.find((c) => c.links)!;
  expect(self).toMatchObject({ id: "chain:clearance:A/C", links: ["A", "C"], required: 30 });
  expect(self.achieved[0]).toBeLessThanOrEqual(want);
  expect(self.achieved[1]).toBeGreaterThanOrEqual(want);
  expect(self.achieved[1] - self.achieved[0]).toBeLessThan(2e-3);
  expect(a.proof.requirements.find((r) => r.id === "chain:clearance:A/C")!.status).toBe("met");
  const short = checkChainMove(screen(), screenSpec({ by: { "A/C": 40 } }), []);
  expect(short.state).toBe("clear");
  expect(short.proof.requirements.find((r) => r.id === "chain:clearance:A/C")!.status).toBe("short");
});
