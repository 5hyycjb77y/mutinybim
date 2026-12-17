/** @jest-environment node */
// The split witness digest (round 12): `travelDigest` covers the kinematic proof alone, so a wall edit leaves it
// unchanged and only the obstacle claims need re-checking; `digest` keeps its bytes from before the split.
import { DEFAULT_SETTINGS, canonicalJson, sha256HexOf, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, type ChainMove } from "../src";
import { fourBar, fourBarPose } from "../src/geometry/chain-templates";
import { TRAVEL_SCHEMA, checkWitness, travelDigestOf, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

const D = { ground: 400, crank: 100, coupler: 400, rocker: 300 };
const t = fourBar(D), at0 = fourBarPose(D, 0);
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });
/** The crank-rocker of move-chain.test.ts (crank low, coupler and rocker 1000 mm up) and some 20 mm posts. */
function model(posts: Record<string, { x: number; y: number; offsetMm?: number }>): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, geometry: unknown[], position: { x: number; y: number }, rotationDeg: number, offsetMm: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Bar", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry, symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg, values: {}, mark: id }));
  };
  part("crank-bar", [box([D.crank / 2, 0, 0], [D.crank, 20, 100])], { x: 0, y: 0 }, 0, 0);
  part("coupler-bar", [box([D.coupler / 2, 0, 0], [D.coupler, 20, 100])], { x: at0.B[0], y: at0.B[1] }, at0.couplerDeg, 1000);
  part("rocker-bar", [box([D.rocker / 2, 0, 0], [D.rocker, 20, 100])], { x: D.ground, y: 0 }, at0.rockerDeg, 1000);
  for (const [id, p] of Object.entries(posts)) part(id, [box([0, 0, 0], [20, 20, 100])], { x: p.x, y: p.y }, 0, p.offsetMm ?? 0);
  return { modelId: "chain", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const spec = (to = 360): ChainMove => ({ kind: "chain", chain: t.chain, frame: { originMm: [0, 0, 0], plane: "xy" },
  links: { crank: "crank-bar", coupler: "coupler-bar", rocker: "rocker-bar" }, from: 0, to, start: t.start });
/** A forger's edit: change the witness, then recompute the whole digest (a digest is not a signature). */
const reseal = (w: MoveWitness, edit: Partial<MoveWitness>): MoveWitness => {
  const { digest: _d, ...body } = { ...w, ...edit };
  return { ...body, digest: witnessDigest(body) };
};
const obstaclesOf = (w: MoveWitness) => (w.obstacles as { obstacles: unknown }).obstacles;

const far = checkChainMove(model({ wall: { x: 2000, y: 2000 } }), spec(), []).proof.witness;
const moved = checkChainMove(model({ wall: { x: 2000, y: 2300 } }), spec(), []).proof.witness;
const hit = checkChainMove(model({ wall: { x: 0, y: 80 } }), spec(), []);

describe("the travel digest", () => {
  it("covers the kinematic proof alone, tagged with its recipe; the whole digest keeps its old bytes", () => {
    expect(far.travelDigest).toBe(travelDigestOf(far));
    const { digest, travelDigest: _t, ...old } = far;
    // The pre-split recipe: every field but the digest, with no travelDigest among them.
    expect(digest).toBe(`sha256:${sha256HexOf(canonicalJson(old))}`);
    const { travelDigest: _t2, digest: _d2, obstacles: _o, assumes: _a, arithmetic: _ar, schema: _s, ...travel } = far;
    expect(far.travelDigest).toBe(`sha256:${sha256HexOf(canonicalJson({ travel: TRAVEL_SCHEMA, ...travel }))}`);
  });

  it("moving a wall leaves the travel digest unchanged; only the whole digest and the claims change", () => {
    expect(moved.travelDigest).toBe(far.travelDigest);
    expect(moved.digest).not.toBe(far.digest);
    expect(moved.segments).toEqual(far.segments);
    expect(obstaclesOf(moved)).not.toEqual(obstaclesOf(far));
    // A Blocked run of the same chain over the same range certifies the same travel as well.
    expect(hit.state).toBe("blocked");
    expect(hit.proof.witness.travelDigest).toBe(far.travelDigest);
  });

  it("a changed range or chain is another travel", () => {
    expect(checkChainMove(model({ wall: { x: 2000, y: 2000 } }), spec(300), []).proof.witness.travelDigest).not.toBe(far.travelDigest);
    const longer = fourBar({ ...D, crank: 110 });
    expect(checkChainMove(model({ wall: { x: 2000, y: 2000 } }), { ...spec(), chain: longer.chain, start: longer.start }, []).proof.witness.travelDigest).not.toBe(far.travelDigest);
  });

  it("a witness sealed before the split (no travelDigest) still verifies, and the same with it", () => {
    const { travelDigest: _t, ...legacy } = far;
    expect(checkWitness(legacy as MoveWitness)).toEqual({ status: "ok", certifiedTo: 360, obstacles: { clear: true, contact: null, pairs: 3, notCovered: [] } });
    expect(checkWitness(far)).toEqual(checkWitness(legacy as MoveWitness));
  });
});

describe("the checker re-derives the travel digest", () => {
  it("refuses a travel digest that is not this travel's, even with the whole digest resealed", () => {
    expect(checkWitness({ ...far, travelDigest: hit.proof.witness.travelDigest!.replace(/.$/, (c) => (c === "0" ? "1" : "0")) })).toMatchObject({ status: "rejected", reason: "travel-digest" });
    expect(checkWitness({ ...far, travelDigest: 7 as unknown as string })).toMatchObject({ status: "rejected", reason: "travel-digest" });
  });

  it("refuses a travel proof reused against a changed chain", () => {
    // A stop the travel never reaches: the chain checker still accepts the segments, so only the travel digest can tell.
    const chain = { ...t.chain, joints: t.chain.joints.map((j, i) => (i === 0 ? { ...j, stops: { min: -720, max: 720 } } : j)) } as typeof t.chain;
    const forged = reseal(far, { params: chain });
    expect(forged.travelDigest).toBe(far.travelDigest);
    expect(checkWitness(forged)).toMatchObject({ status: "rejected", reason: "travel-digest" });
    // A longer crank with the old segments: refused whether or not the reader has seen the old travel.
    const longer = reseal(far, { params: fourBar({ ...D, crank: 110 }).chain });
    const seen = new Map<string, number>();
    expect(checkWitness(far, { travel: seen }).status).toBe("ok");
    expect(seen.get(far.travelDigest!)).toBe(360);
    expect(checkWitness(longer, { travel: seen }).status).toBe("rejected");
    const redigested = { ...longer, travelDigest: travelDigestOf(longer) };
    expect(checkWitness(redigested, { travel: seen })).toMatchObject({ status: "rejected", reason: "krawczyk", segment: 0 });
  });

  it("refuses a stale obstacle claim: claims about the wall where it was", () => {
    const now = obstaclesOf(moved);
    expect(checkWitness(moved, { obstacles: now })).toMatchObject({ status: "ok" });
    expect(checkWitness(far, { obstacles: now })).toMatchObject({ status: "rejected", reason: "obstacle-stale" });
    // The old claims grafted onto the new witness and resealed: still internally sound, still stale.
    const grafted = reseal(moved, { obstacles: far.obstacles });
    expect(checkWitness(grafted).status).toBe("ok");
    expect(checkWitness(grafted, { obstacles: now })).toMatchObject({ status: "rejected", reason: "obstacle-stale" });
    // Claims edited after sealing are caught by the whole digest; resealed, by the obstacle checker.
    const w = far.obstacles as { obstacles: { id: string; pieces: { points: number[][]; pad: number }[] }[] };
    const shifted = { ...w, obstacles: w.obstacles.map((o) => ({ ...o, pieces: o.pieces.map((p) => ({ ...p, points: p.points.map(([x, y, z]) => [x! - 2000, y! - 1920, z!]) })) })) };
    expect(checkWitness({ ...far, obstacles: shifted })).toMatchObject({ status: "rejected", reason: "digest" });
    expect(checkWitness(reseal(far, { obstacles: shifted })).status).toBe("rejected");
  });

  it("refuses swapped digests", () => {
    expect(checkWitness({ ...far, digest: far.travelDigest!, travelDigest: far.digest })).toMatchObject({ status: "rejected", reason: "digest" });
    expect(checkWitness({ ...far, travelDigest: far.digest })).toMatchObject({ status: "rejected", reason: "travel-digest" });
  });

  it("a reader that has re-derived a travel re-checks only the claims of the next witness on it", () => {
    const seen = new Map<string, number>();
    const full = checkWitness(far, { travel: seen });
    expect(full).not.toHaveProperty("travel");
    const again = checkWitness(moved, { travel: seen });
    expect(again).toEqual({ status: "ok", certifiedTo: 360, obstacles: { clear: true, contact: null, pairs: 3, notCovered: [] }, travel: "cached" });
    const { travel: _c, ...rest } = again as { travel?: string };
    expect(rest).toEqual(checkWitness(moved));
    // A Blocked on the same travel: the contact is re-derived from the claims, the travel taken from the cache.
    const blocked = checkWitness(hit.proof.witness, { travel: seen });
    expect(blocked).toMatchObject({ status: "ok", travel: "cached", obstacles: { clear: false, contact: { obstacle: "wall" } } });
    // The cache never makes a forged claim pass: a clear claim over the hit, resealed, is refused on the cached path too.
    const lie = reseal(hit.proof.witness, { obstacles: { ...(hit.proof.witness.obstacles as object), clear: (far.obstacles as { clear: unknown }).clear, contact: null } });
    expect(checkWitness(lie, { travel: seen }).status).toBe("rejected");
  });
});
