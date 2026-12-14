/** @jest-environment node */
// The cached obstacle re-check (round 12, the editor's background re-check): after an obstacle edit, recheckObstacles reuses
// the last run's certified travel and re-tests only what changed. Its answer must equal a full re-run, byte for byte, on
// every fixed seed: walls moved, added, removed; Clear → Blocked, Blocked → Clear; Not proven both ways.
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, checkChainMoveCached, recheckObstacles, type ChainMove, type ChainMoveRun } from "../src";
import { fourBar, fourBarPose } from "../src/geometry/chain-templates";
import { checkWitness } from "../src/geometry/moves-answer";
import type { MoveLink } from "../src/moves";

type Dims = { ground: number; crank: number; coupler: number; rocker: number };
const D: Dims = { ground: 400, crank: 100, coupler: 400, rocker: 300 };
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });
/** A wall, column or shelf: a box at (x, y), w × h in plan, on the crank's layer (0) or the upper bars' (1000). */
interface Block { x: number; y: number; w: number; h: number; offsetMm: number }
/** The crank-rocker of move-chain.test.ts: crank low, coupler and rocker 1000 mm up, 20 mm wide bars. */
function model(blocks: Record<string, Block>, d: Dims = D): ModelState {
  const at0 = fourBarPose(d, 0), elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, geometry: unknown[], position: { x: number; y: number }, rotationDeg: number, offsetMm: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Bar", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry, symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg, values: {}, mark: id }));
  };
  part("crank-bar", [box([d.crank / 2, 0, 0], [d.crank, 20, 100])], { x: 0, y: 0 }, 0, 0);
  part("coupler-bar", [box([d.coupler / 2, 0, 0], [d.coupler, 20, 100])], { x: at0.B[0], y: at0.B[1] }, at0.couplerDeg, 1000);
  part("rocker-bar", [box([d.rocker / 2, 0, 0], [d.rocker, 20, 100])], { x: d.ground, y: 0 }, at0.rockerDeg, 1000);
  for (const [id, b] of Object.entries(blocks)) part(id, [box([0, 0, 0], [b.w, b.h, 100])], { x: b.x, y: b.y }, 0, b.offsetMm);
  return { modelId: "recheck", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const spec = (d: Dims = D, more: Partial<ChainMove> = {}): ChainMove => {
  const t = fourBar(d);
  return { kind: "chain", chain: t.chain, frame: { originMm: [0, 0, 0], plane: "xy" }, links: { crank: "crank-bar", coupler: "coupler-bar", rocker: "rocker-bar" },
    from: 0, to: 360, start: t.start, ...more };
};
/** Every field, non-finite numbers spelled out: the answer's bytes. */
const bytes = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "number" && !Number.isFinite(x) ? `#${x}` : x));
// Both inside some bar's reach box (so the run tests them) and clear of every bar.
const wall: Block = { x: -300, y: -105, w: 400, h: 20, offsetMm: 0 };
const column = (x: number, y: number, offsetMm = 0): Block => ({ x, y, w: 20, h: 20, offsetMm });
const shelf: Block = { x: 300, y: 350, w: 200, h: 40, offsetMm: 1000 };
/** A linked model's box known only as an outer bound (move-chain.test.ts): possible contact, never Blocked. */
const cabinet: MoveLink[] = [{ id: "link-1", bound: { min: { x: -10, y: 70, z: -500 }, max: { x: 10, y: 90, z: 500 } } }];

/** One edit step: the cached re-check from `prev`, and a full run on the same inputs, must agree byte for byte. */
function step(prev: ChainMoveRun, blocks: Record<string, Block>, opts: { links?: MoveLink[]; d?: Dims; more?: Partial<ChainMove> } = {}) {
  const m = model(blocks, opts.d), s = spec(opts.d, opts.more), links = opts.links ?? [];
  const cached = recheckObstacles(prev.cache, m, s, links);
  const full = checkChainMove(m, s, links);
  expect(bytes(cached.answer)).toBe(bytes(full));
  // And with no cache at all, the same again.
  expect(bytes(checkChainMoveCached(m, s, links).answer)).toBe(bytes(full));
  return cached;
}

describe("the cached re-check equals a full re-run", () => {
  const base = checkChainMoveCached(model({ wall, shelf }), spec(), []);
  it("starts Clear, the wall below the crank's circle and the shelf beyond the coupler's", () => {
    expect(base.answer.state).toBe("clear");
    expect(base.reused).toBe(false);
    expect(checkWitness(base.answer.proof.witness)).toMatchObject({ status: "ok", obstacles: { clear: true } });
  });

  it("a wall moved: the travel is reused, only the wall's tests run, the travel digest is unchanged", () => {
    const r = step(base, { wall: { ...wall, y: -112 }, shelf });
    expect(r.reused).toBe(true);
    expect(r.answer.state).toBe("clear");
    expect(r.answer.proof.witness.travelDigest).toBe(base.answer.proof.witness.travelDigest);
    expect(r.answer.proof.witness.digest).not.toBe(base.answer.proof.witness.digest);
    // The shelf's top-level tests are all skipped; the moved wall's all run.
    expect(r.tests.skipped).toBeGreaterThan(0);
    expect(r.tests.run).toBeLessThan(base.tests.run);
  });

  it("an untouched scene re-runs only the top-level tests that needed a split last time", () => {
    const r = step(base, { wall, shelf });
    expect(r.tests.skipped).toBe(base.cache.cleared.size);
    expect(r.tests.run + r.tests.skipped).toBe(base.tests.run);
    expect(r.tests.run).toBeLessThan(base.tests.run / 10);
    expect(bytes(r.answer)).toBe(bytes(base.answer));
  });

  it("Clear → Blocked (a column added in the crank's sweep), then Blocked → Clear (removed)", () => {
    const hit = step(base, { wall, shelf, column: column(0, 80) });
    expect(hit.reused).toBe(true);
    expect(hit.answer.state).toBe("blocked");
    expect(hit.answer.firstContact).toMatchObject({ obstacleId: "column", linkId: "crank" });
    const back = step(hit, { wall, shelf });
    expect(back.answer.state).toBe("clear");
    // The Blocked run stopped at the contact, but what the Clear run before it proved of the wall and the shelf
    // is still true of this travel: carried forward, those tests are skipped again.
    expect(back.tests.skipped).toBeGreaterThan(back.tests.run);
  });

  it("Clear → Blocked on the upper layer: the shelf nudged into the coupler's path", () => {
    const r = step(base, { wall, shelf: { ...shelf, x: 0, y: 80 } });
    expect(r.answer.state).toBe("blocked");
    expect(r.answer.firstContact?.obstacleId).toBe("shelf");
  });

  it("Not proven both ways: an outer-bound cabinet added, then removed", () => {
    const np = step(base, { wall, shelf }, { links: cabinet });
    expect(np.answer.state).toBe("not-proven");
    expect(np.answer.proof.verdict).toBe("not_proven");
    expect(step(np, { wall, shelf }).answer.state).toBe("clear");
    // A cabinet appearing where a column is already witnessed: the witnessed contact stands (an unresolved record
    // withholds a Clear, never erases a contact), on the cached path as on the full one.
    const hit = step(base, { wall, shelf, column: column(0, 80) });
    expect(step(hit, { wall, shelf, column: column(0, 80) }, { links: cabinet }).answer.state).toBe("blocked");
  });

  it("Not proven from the travel (a four-bar that cannot turn) stays Not proven whatever the obstacles do", () => {
    const bad: Dims = { ground: 400, crank: 200, coupler: 300, rocker: 250 };
    const first = checkChainMoveCached(model({ wall }, bad), spec(bad, { to: 180 }), []);
    expect(first.answer.state).toBe("not-proven");
    const r = step(first, {}, { d: bad, more: { to: 180 } });
    expect(r.reused).toBe(true);
    expect(r.answer.state).toBe("not-proven");
  });

  it("a changed link length is another travel: a full run, with a new travel digest", () => {
    const longer = { ...D, crank: 110 };
    const r = step(base, { wall, shelf }, { d: longer });
    expect(r.reused).toBe(false);
    expect(r.answer.proof.witness.travelDigest).not.toBe(base.answer.proof.witness.travelDigest);
  });

  it("least-clearance rows and self-contact claims are reused for unchanged pairs and equal the full run's", () => {
    const more: Partial<ChainMove> = { minClearance: 30, selfContact: { adjacent: false } };
    const first = checkChainMoveCached(model({ wall, shelf }), spec(D, more), []);
    expect(first.answer.clearance?.length).toBeGreaterThan(0);
    const r = step(first, { wall: { ...wall, y: -112 }, shelf }, { more });
    expect(r.reused).toBe(true);
    expect(r.answer.proof.requirements.map((x) => x.status)).toEqual(first.answer.proof.requirements.map((x) => x.status));
    step(r, { wall: { ...wall, y: -112 }, shelf, column: column(0, 80) }, { more });
  });

  it("fixed seeds: random walls and columns moved, added and removed, step after step", () => {
    let seed = 12;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const counts = { clear: 0, blocked: 0, "not-proven": 0 };
    for (let run = 0; run < 4; run++) {
      let blocks: Record<string, Block> = { wall, shelf };
      let prev = checkChainMoveCached(model(blocks), spec(), []);
      for (let k = 0; k < 4; k++) {
        const ids = Object.keys(blocks), pick = rnd();
        blocks = { ...blocks };
        if (pick < 0.4 || ids.length < 2) blocks[`c${run}-${k}`] = column(-300 + 900 * rnd(), -450 + 900 * rnd(), rnd() < 0.3 ? 0 : 1000);
        else if (pick < 0.75) { const id = ids[Math.floor(rnd() * ids.length)]!; blocks[id] = { ...blocks[id]!, x: blocks[id]!.x + 400 * (rnd() - 0.5), y: blocks[id]!.y + 400 * (rnd() - 0.5) }; }
        else delete blocks[ids[Math.floor(rnd() * ids.length)]!];
        const links = rnd() < 0.3 ? cabinet : [];
        prev = step(prev, blocks, { links });
        counts[prev.answer.state]++;
      }
    }
    // The seeds reach every verdict.
    expect(counts.clear).toBeGreaterThan(0);
    expect(counts.blocked).toBeGreaterThan(0);
    expect(counts["not-proven"]).toBeGreaterThan(0);
  });
});
