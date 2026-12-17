/** @jest-environment node */
/**
 * checks.move kind "pave" (move-pave.ts): a two-joint arm's whole reach as one answer. Every cell of the
 * shoulder × elbow box is Clear, Blocked or Not proven against the bench's post; the closed form (two
 * rectangles and a square) agrees at each cell's corners and centre. The witness re-checks with
 * checkChainPaving and obstacle-witness.ts checkPaveClaims, and refuses a repainted cell, a moved post,
 * a dropped cell and a claim on a cell the paving could not certify.
 */
import { checkPaveMove, type PaveMoveAnswer } from "../src/move-pave";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";
import type { PaveCellClaim, PaveObstacleClaims } from "../src/geometry/obstacle-witness";
import { armSpec, barsAt, benchModel, ELBOW, overlaps, postAt, SHOULDER } from "./fixtures/bench-arm";

const FAR = { x: 2500, y: 2500 }, NEAR = { x: 300, y: 1250 };
const far = checkPaveMove(benchModel(FAR), armSpec(), []);
const near = checkPaveMove(benchModel(NEAR), armSpec({ minWidth: 1 / 32 }), []);

/** A forger's edit: change the witness, then recompute its digest (a digest is not a signature). */
function reseal(w: MoveWitness, edit: Partial<MoveWitness>): MoveWitness {
  const { digest: _d, ...body } = { ...w, ...edit };
  return { ...body, digest: witnessDigest(body) };
}
const claimsOf = (a: PaveMoveAnswer) => a.proof.witness.obstacles as PaveObstacleClaims;
const withCells = (a: PaveMoveAnswer, cells: PaveCellClaim[]) => reseal(a.proof.witness, { obstacles: { ...claimsOf(a), cells } });
const reason = (w: MoveWitness) => { const c = checkWitness(w); return c.status === "rejected" ? c.reason : c.status; };
const lerp = (a: readonly [number, number], f: number) => a[0] + f * (a[1] - a[0]);
/** Driver settings at a cell's corners and centre. */
const probes = (c: PaveMoveAnswer["cells"][number]) => [[0, 0], [0, 1], [1, 0], [1, 1], [0.5, 0.5]].map(([f, g]) => [lerp(c.drivers[0]!, f!), lerp(c.drivers[1]!, g!)] as const);

describe("a two-joint arm's whole reach, one move() answer", () => {
  it("with the post out of reach every pose in the box is clear, and the second reader agrees cell by cell", () => {
    expect(far).toMatchObject({ kind: "pave", state: "clear", everyPoseClear: true, axes: ["shoulder", "elbow"] });
    expect(far.count.blocked + far.count.notProven).toBe(0);
    expect(far.summary).toMatch(/^every pose in the box is clear/);
    expect(far.proof.verdict).toBe("clear");
    expect(far.proof.assumes.map((a) => a.id)).toEqual(["parts-drawn-at-start"]);
    const v = checkWitness(far.proof.witness);
    expect(v).toMatchObject({ status: "ok", certifiedTo: 1, paving: { everyPoseClear: true, clear: far.cells.length, blocked: 0, notProven: 0, pairs: 2, notCovered: [] } });
  });

  it("the cells tile the box in driver units", () => {
    for (const a of [far, near]) {
      let area = 0;
      for (const c of a.cells) area += (c.drivers[0]![1] - c.drivers[0]![0]) * (c.drivers[1]![1] - c.drivers[1]![0]);
      expect(area).toBeCloseTo((SHOULDER[1] - SHOULDER[0]) * (ELBOW[1] - ELBOW[0]), 6);
    }
  });

  it("with the post in reach the box is Blocked, cells both ways, and the closed form agrees at every cell's corners and centre", () => {
    expect(near.state).toBe("blocked");
    expect(near.proof.verdict).toBe("blocked");
    expect(near.everyPoseClear).toBe(false);
    expect(near.count.clear).toBeGreaterThan(0);
    expect(near.count.blocked).toBeGreaterThan(0);
    expect(near.proof.reasons[0]).toMatchObject({ reason: "contact" });
    expect(near.proof.reasons[0]!.detail).toMatch(/^post in the cell shoulder \[/);
    const post = postAt(NEAR);
    for (const c of near.cells) {
      const hits = probes(c).map(([q1, q2]) => barsAt(q1, q2).some((bar) => overlaps(bar, post)));
      if (c.verdict === "clear") expect(hits.some(Boolean)).toBe(false);
      if (c.verdict === "blocked") {
        expect(hits.every(Boolean)).toBe(true);
        expect(c.obstacleId).toBe("post");
      }
    }
  });

  it("the second reader re-derives exactly the answer's verdict for every cell", () => {
    const v = checkWitness(near.proof.witness);
    expect(v.status).toBe("ok");
    if (v.status !== "ok" || !v.paving) return;
    expect(v.paving.cells).toEqual(near.cells.map((c) => c.verdict));
    expect(v.paving).toMatchObject({ everyPoseClear: false, clear: near.count.clear, blocked: near.count.blocked, notProven: near.count.notProven });
  });
});

describe("a forged paving witness is refused, even with its digest recomputed", () => {
  const cells = claimsOf(near).cells;
  const iBlocked = cells.findIndex((c) => c.verdict === "blocked"), iClear = cells.findIndex((c) => c.verdict === "clear");

  it("repainting a blocked cell green (a clear cell's axes copied onto it) is refused", () => {
    const forged = cells.map((c, i) => (i === iBlocked ? cells[iClear]! : c));
    expect(["obstacle-axis", "obstacle-input"]).toContain(reason(withCells(near, forged)));
  });

  it("a clear claim that skips a pair is refused: clear means every piece against every obstacle", () => {
    const c = cells[iClear] as Extract<PaveCellClaim, { verdict: "clear" }>;
    expect(reason(withCells(near, cells.map((x, i) => (i === iClear ? { ...c, axes: c.axes.slice(1) } : x))))).toBe("obstacle-input");
  });

  it("a blocked claim on a clear cell is refused: no overlap there", () => {
    expect(reason(withCells(near, cells.map((x, i) => (i === iClear ? cells[iBlocked]! : x))))).toBe("obstacle-contact");
  });

  it("the post moved inside the witness (claims kept) is refused", () => {
    const c = claimsOf(near);
    const moved = { ...c, obstacles: c.obstacles.map((o) => ({ ...o, pieces: o.pieces.map((p) => ({ ...p, points: p.points.map(([u, v, w]) => [u - 400, v - 400, w] as const) })) })) };
    expect(["obstacle-axis", "obstacle-contact"]).toContain(reason(reseal(near.proof.witness, { obstacles: moved })));
  });

  it("a dropped cell (with its claim) breaks the tiling", () => {
    const w = near.proof.witness;
    expect(reason(reseal(w, { segments: w.segments.slice(1), obstacles: { ...claimsOf(near), cells: cells.slice(1) } }))).toBe("tiling");
  });

  it("one claim too few, a claim on an uncertified cell, or another box is refused", () => {
    expect(reason(withCells(near, cells.slice(1)))).toBe("obstacle-input");
    const w = near.proof.witness;
    const open = w.segments.findIndex((s) => (s as { state: string }).state !== "certified");
    if (open >= 0) expect(reason(withCells(near, cells.map((x, i) => (i === open ? cells[iClear]! : x))))).toBe("obstacle-input");
    expect(reason(reseal(w, { driver: { ...w.driver, to: 2 } }))).toBe("range");
    expect(reason(reseal(w, { obstacles: undefined }))).toBe("range");
  });

  it("an edit without a new digest is caught by the digest", () => {
    expect(reason({ ...near.proof.witness, obstacles: { ...claimsOf(near), cells: cells.map(() => ({ verdict: "not_proven" as const })) } })).toBe("digest");
  });
});

describe("what a paving can't do", () => {
  it("a chain without drivers has no box: Not proven, nothing claimed", () => {
    const spec = armSpec(), { drivers: _drivers, ...chain } = spec.chain;
    const a = checkPaveMove(benchModel(FAR), { ...spec, chain }, []);
    expect(a.state).toBe("not-proven");
    expect(a.cells).toHaveLength(0);
    expect(a.everyPoseClear).toBe(false);
    expect(a.proof.reasons[0]).toMatchObject({ reason: "not-square" });
  });
});
