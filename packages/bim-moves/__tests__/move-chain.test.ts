/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, isMoveAnswerCurrent, type ChainMove } from "../src";
import { fourBar, fourBarPose } from "../src/geometry/chain-templates";
import { checkWitness } from "../src/geometry/moves-answer";

// A crank-rocker in plan, in mm: ground pivots (0,0) and (400,0); crank 100, coupler 400, rocker 300.
// Each bar is a 20 mm wide box drawn at the chain's pose at 0°. The crank sits on its own layer
// (offset 0); coupler and rocker sit 1000 mm higher, so only the crank can reach a low post.
const D = { ground: 400, crank: 100, coupler: 400, rocker: 300 };
const t = fourBar(D);
const at0 = fourBarPose(D, 0);
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

function model(posts: Record<string, { x: number; y: number; offsetMm?: number }>, crankLen = D.crank): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, geometry: unknown[], position: { x: number; y: number }, rotationDeg: number, offsetMm: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Bar", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry, symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg, values: {}, mark: id }));
  };
  part("crank-bar", [box([crankLen / 2, 0, 0], [crankLen, 20, 100])], { x: 0, y: 0 }, 0, 0);
  part("coupler-bar", [box([D.coupler / 2, 0, 0], [D.coupler, 20, 100])], { x: at0.B[0], y: at0.B[1] }, at0.couplerDeg, 1000);
  part("rocker-bar", [box([D.rocker / 2, 0, 0], [D.rocker, 20, 100])], { x: D.ground, y: 0 }, at0.rockerDeg, 1000);
  for (const [id, p] of Object.entries(posts)) part(id, [box([0, 0, 0], [20, 20, 100])], { x: p.x, y: p.y }, 0, p.offsetMm ?? 0);
  return { modelId: "chain", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const spec = (to = 360): ChainMove => ({ kind: "chain", chain: t.chain, frame: { originMm: [0, 0, 0], plane: "xy" },
  links: { crank: "crank-bar", coupler: "coupler-bar", rocker: "rocker-bar" }, from: 0, to, start: t.start });

/** Float oracle: the first crank angle (0.001° steps) at which a bar on the post's layer
 * meets the 20 mm post, by 2D SAT on the rectangles. Layer "low" is the crank; "high" the others. */
function oracle(post: { x: number; y: number }, layer: "low" | "high"): { deg: number; link: string } | null {
  type R = [number, number][];
  const rect = (o: readonly [number, number], deg: number, len: number): R => {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
    return ([[0, -10], [len, -10], [len, 10], [0, 10]] as const).map(([x, y]) => [o[0] + c * x - s * y, o[1] + s * x + c * y]);
  };
  const sq: R = [[post.x - 10, post.y - 10], [post.x + 10, post.y - 10], [post.x + 10, post.y + 10], [post.x - 10, post.y + 10]];
  const meets = (a: R, b: R) => [a, b].every((poly) => poly.every((p, i) => {
    const q = poly[(i + 1) % 4]!, n = [q[1] - p[1], p[0] - q[0]];
    const pa = a.map((v) => v[0] * n[0]! + v[1] * n[1]!), pb = b.map((v) => v[0] * n[0]! + v[1] * n[1]!);
    return Math.max(...pa) >= Math.min(...pb) && Math.max(...pb) >= Math.min(...pa);
  }));
  for (let k = 0; k <= 360_000; k++) {
    const deg = k / 1000, p = fourBarPose(D, deg);
    const bars: [string, R][] = layer === "low" ? [["crank", rect([0, 0], deg, D.crank)]]
      : [["coupler", rect(p.B, p.couplerDeg, D.coupler)], ["rocker", rect(p.D, p.rockerDeg, D.rocker)]];
    for (const [link, r] of bars) if (meets(r, sq)) return { deg, link };
  }
  return null;
}

// The post's corner (10, 70) meets the crank's leading face when 70 cos θ − 10 sin θ = 10.
const firstDeg = (Math.acos(10 / Math.hypot(70, 10)) - Math.atan2(10, 70)) * 180 / Math.PI;

it("a full crank turn past a far post is Clear, with a re-checkable chain witness", () => {
  const a = checkChainMove(model({ post: { x: 2000, y: 2000 } }), spec(), []);
  expect(a.state).toBe("clear");
  expect(a.prefix).toEqual({ travel: 360, includesLimit: true, limits: [] });
  expect(a.proof.verdict).toBe("clear");
  expect(a.proof.assumes.map((x) => x.id)).toEqual(["parts-drawn-at-from"]);
  expect(checkWitness(a.proof.witness)).toEqual({ status: "ok", certifiedTo: 360, obstacles: { clear: true, contact: null, pairs: 3, notCovered: [] } });
  expect(a.coverage.filter((c) => c.grade === "exact").map((c) => c.id).sort()).toEqual(["coupler-bar", "crank-bar", "post", "rocker-bar"]);
});

it("a post inside the crank's sweep is Blocked, bracketing its closed-form first contact", () => {
  expect(firstDeg).toBeCloseTo(73.74, 2);
  expect(oracle({ x: 0, y: 80 }, "low")).toEqual({ deg: expect.closeTo(firstDeg, 2), link: "crank" });
  const a = checkChainMove(model({ post: { x: 0, y: 80 } }), spec(), []);
  expect(a.state).toBe("blocked");
  expect(a.firstContact).toMatchObject({ linkId: "crank", partId: "crank-bar", obstacleId: "post" });
  const [lo, hi] = a.firstContact!.at;
  expect(lo).toBeLessThanOrEqual(firstDeg);
  expect(hi).toBeGreaterThanOrEqual(firstDeg);
  expect(hi - lo).toBeLessThan(0.1);
  expect(a.firstContact!.overlapMm).toBeGreaterThan(0);
  expect(a.prefix.travel).toBeLessThanOrEqual(firstDeg);
  expect(a.prefix.limits).toEqual([{ kind: "witness", obstacleId: "post" }]);
  expect(a.proof.verdict).toBe("blocked");
  expect(a.proof.reasons[0]!.reason).toBe("contact");
});

it("on the upper layer the crank passes under the post; the coupler meets it where the oracle says", () => {
  const truth = oracle({ x: 0, y: 80 }, "high")!;
  expect(truth.link).toBe("coupler");
  const a = checkChainMove(model({ post: { x: 0, y: 80, offsetMm: 1000 } }), spec(), []);
  expect(a.state).toBe("blocked");
  expect(a.firstContact).toMatchObject({ linkId: "coupler", partId: "coupler-bar", obstacleId: "post" });
  const [lo, hi] = a.firstContact!.at;
  expect(lo).toBeLessThanOrEqual(truth.deg);
  expect(hi).toBeGreaterThanOrEqual(truth.deg - 0.001);
});

it("a post the bars never reach on either layer is Clear", () => {
  expect(oracle({ x: 200, y: -300 }, "low")).toBeNull();
  expect(oracle({ x: 200, y: -300 }, "high")).toBeNull();
  for (const offsetMm of [0, 1000]) expect(checkChainMove(model({ post: { x: 200, y: -300, offsetMm } }), spec(), []).state).toBe("clear");
});

it("stopping before the contact is Clear; a host outer bound there is only possible contact", () => {
  expect(checkChainMove(model({ post: { x: 0, y: 80 } }), spec(60), []).state).toBe("clear");
  const outer = checkChainMove(model({}), spec(), [{ id: "link-1", bound: { min: { x: -10, y: 70, z: -500 }, max: { x: 10, y: 90, z: 500 } } }]);
  expect(outer.state).toBe("not-proven");
  expect(outer.unresolvedEvidence[0]).toMatchObject({ obstacleId: "link-1", reason: "obstacle-is-outer" });
  expect(outer.prefix.travel).toBeLessThanOrEqual(firstDeg);
  expect(outer.proof.verdict).toBe("not_proven");
  expect(outer.proof.reasons[0]!.reason).toBe("contact-possible");
});

it("a solver halt caps the travel: a four-bar that cannot turn fully is Not proven past its dead centre", () => {
  const bad = { ground: 400, crank: 200, coupler: 300, rocker: 250 }, b = fourBar(bad);
  const a = checkChainMove(model({}), { ...spec(180), chain: b.chain, start: b.start }, []);
  expect(a.state).toBe("not-proven");
  expect(a.prefix.travel).toBeLessThan(180);
  // The dead centre is a fold of the crank: driven through by another joint, its furthest angle is
  // proven where crank and coupler line up with the rocker, |O4 − A| = coupler + rocker.
  expect(a.proof.reasons[0]!.reason).toBe("driver-turns-back");
  const reach = (Math.acos((400 ** 2 + 200 ** 2 - 550 ** 2) / (2 * 400 * 200)) * 180) / Math.PI; // 129.83°
  expect(a.fold).toMatchObject({ kind: "peak" });
  expect(a.fold!.limit[0]).toBeLessThanOrEqual(reach + 1e-9);
  expect(a.fold!.limit[1]).toBeGreaterThanOrEqual(reach - 1e-9);
  expect(a.fold!.limit[1] - a.fold!.limit[0]).toBeLessThan(1e-4);
});

it("the basis moves with the obstacles and the spec", () => {
  const a = checkChainMove(model({ post: { x: 2000, y: 2000 } }), spec(), []);
  expect(isMoveAnswerCurrent(a, checkChainMove(model({ post: { x: 2000, y: 2000 } }), spec(), []))).toBe(true);
  expect(isMoveAnswerCurrent(a, checkChainMove(model({ post: { x: 2000, y: 2100 } }), spec(), []))).toBe(false);
  expect(isMoveAnswerCurrent(a, checkChainMove(model({ post: { x: 2000, y: 2000 } }), spec(300), []))).toBe(false);
  expect(isMoveAnswerCurrent(a, checkChainMove(model({ post: { x: 2000, y: 2000 } }, 101), spec(), []))).toBe(false);
});

it("a link mapped to a missing part, or not in the chain, is Not proven from the start", () => {
  const missing = checkChainMove(model({}), { ...spec(), links: { ...spec().links, crank: "nope" } }, []);
  expect(missing.state).toBe("not-proven");
  expect(missing.prefix.travel).toBe(0);
  const stray = checkChainMove(model({}), { ...spec(), links: { ...spec().links, ground: "crank-bar" } }, []);
  expect(stray.state).toBe("not-proven");
});
