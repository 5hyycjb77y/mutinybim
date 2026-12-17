/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, type ChainMove } from "../src";
import { checkWitness } from "../src/geometry/moves-answer";

// A three-leaf folding screen in plan, in mm. Leaf A (1000 long) turns on a floor pivot at the
// origin (the driver, θ). Leaf B (400) is held square to A at A's far end. Leaf C (1000) hangs
// on B's far end and turns with the driver: C's angle to B is 90° + θ. Every leaf is 20 mm thick.
// At θ = 0 leaf C lies parallel to A, 400 mm above it, pointing back; as θ grows C swings down.
const L = 1000, H = 400, T = 10;
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

function model(cOffsetMm = 0): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, len: number, position: { x: number; y: number }, rotationDeg: number, offsetMm: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Leaf", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [box([len / 2, 0, 0], [len, 2 * T, 100])], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg, values: {}, mark: id }));
  };
  part("leaf-a", L, { x: 0, y: 0 }, 0, 0);
  part("leaf-b", H, { x: L, y: 0 }, 90, 0);
  part("leaf-c", L, { x: L, y: H }, 180, cOffsetMm);
  return { modelId: "screen", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const spec = (to: number, selfContact?: ChainMove["selfContact"]): ChainMove => ({
  kind: "chain", frame: { originMm: [0, 0, 0], plane: "xy" },
  chain: {
    ground: "floor", driver: "pivot", links: [{ id: "floor" }, { id: "A" }, { id: "B" }, { id: "C" }],
    joints: [
      { id: "pivot", kind: "R", a: "floor", b: "A", at: { a: [0, 0], b: [0, 0] } },
      { id: "ab", kind: "R", a: "A", b: "B", at: { a: [L, 0], b: [0, 0] } },
      { id: "bc", kind: "R", a: "B", b: "C", at: { a: [H, 0], b: [0, 0] } },
    ],
    couplings: [
      { id: "square", terms: [{ joint: "ab", ratio: 1 }], offset: 90 },
      { id: "swing", terms: [{ joint: "bc", ratio: 1 }, { joint: "pivot", ratio: -1 }], offset: 90 },
    ],
  },
  links: { A: "leaf-a", B: "leaf-b", C: "leaf-c" },
  start: { A: { x: 0, y: 0, deg: 0 }, B: { x: L, y: 0, deg: 90 }, C: { x: L, y: H, deg: 180 } },
  from: 0, to, ...(selfContact ? { selfContact } : {}),
});

// In A's frame C points along 180° + θ from (L, H). Its lowest corner is the far one on its
// +y face, at height H − L sin θ − T cos θ; it meets A's top face (y = T) when
// L sin θ + T cos θ = H − T, at x = L − L cos θ + T sin θ, inside A's length.
const contactDeg = (Math.asin((H - T) / Math.hypot(L, T)) - Math.atan2(T, L)) * 180 / Math.PI;

it("closed form: C first meets A at about 22.38°", () => {
  expect(contactDeg).toBeCloseTo(22.38, 2);
  const th = contactDeg * Math.PI / 180, x = L - L * Math.cos(th) + T * Math.sin(th);
  expect(x).toBeGreaterThan(0);
  expect(x).toBeLessThan(L);
});

it("without selfContact the screen is Clear: links never test one another", () => {
  const a = checkChainMove(model(), spec(40), []);
  expect(a.state).toBe("clear");
  expect(a.selfContact).toBeNull();
});

it("leaf C swinging into leaf A is Blocked, bracketing the closed-form contact, with the pair named", () => {
  const a = checkChainMove(model(), spec(40, {}), []);
  expect(a.state).toBe("blocked");
  expect(a.firstContact).toMatchObject({ linkId: "C", partId: "leaf-c", withLinkId: "A", obstacleId: "leaf-a" });
  const [lo, hi] = a.firstContact!.at;
  expect(lo).toBeLessThanOrEqual(contactDeg);
  expect(hi).toBeGreaterThanOrEqual(contactDeg);
  expect(hi - lo).toBeLessThan(0.1);
  expect(a.firstContact!.overlapMm).toBeGreaterThan(0);
  expect(a.prefix.travel).toBeLessThanOrEqual(contactDeg);
  expect(a.prefix.limits).toEqual([{ kind: "witness", obstacleId: "leaf-a" }]);
  expect(a.proof.verdict).toBe("blocked");
});

it("by default only non-adjacent pairs are checked; the skip is an assumption", () => {
  const a = checkChainMove(model(), spec(40, {}), []);
  expect(a.selfContact).toEqual({ checked: [["A", "C"]], skipped: [{ pair: ["A", "B"], reason: "adjacent" }, { pair: ["B", "C"], reason: "adjacent" }] });
  expect(a.proof.assumes.map((x) => x.id)).toEqual(["parts-drawn-at-from", "adjacent-links-touch-by-design"]);
});

it("stopping short of the contact is Clear, with a re-checkable chain witness", () => {
  const a = checkChainMove(model(), spec(20, {}), []);
  expect(a.state).toBe("clear");
  expect(a.prefix.travel).toBe(20);
  // The leaf-against-leaf check is claimed too (a separating axis per segment) and re-derived, not carried.
  expect(checkWitness(a.proof.witness)).toMatchObject({ status: "ok", certifiedTo: 20, obstacles: { clear: true, notCovered: [], selfCleared: ["self-contact:A/C"] } });
});

it("a pair that never meets is Clear: C on a higher layer passes over A", () => {
  const a = checkChainMove(model(1000), spec(60, { pairs: [["A", "C"]] }), []);
  expect(a.state).toBe("clear");
  expect(a.selfContact).toEqual({ checked: [["A", "C"]], skipped: [] });
});

it("an adjacent pair named without `adjacent` is skipped; with it, the hinge overlap is Blocked at once", () => {
  const skip = checkChainMove(model(), spec(20, { pairs: [["A", "B"]] }), []);
  expect(skip.state).toBe("clear");
  expect(skip.selfContact!.skipped).toEqual([{ pair: ["A", "B"], reason: "adjacent" }]);
  // A and B overlap in the 10 × 10 mm corner at the hinge by construction.
  const touch = checkChainMove(model(), spec(20, { pairs: [["A", "B"]], adjacent: true }), []);
  expect(touch.state).toBe("blocked");
  expect(touch.firstContact).toMatchObject({ withLinkId: "A", linkId: "B" });
  expect(touch.firstContact!.at[0]).toBe(0);
});

it("a pair naming an unmapped link is Not proven from the start", () => {
  const a = checkChainMove(model(), spec(20, { pairs: [["A", "D"]] }), []);
  expect(a.state).toBe("not-proven");
  expect(a.prefix.travel).toBe(0);
});
