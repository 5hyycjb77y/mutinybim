/** @jest-environment node */
// Obstacles in the chain witness (Moves proofs that travel): a Clear or Blocked chain answer carries its
// obstacle claims, and checkWitness re-derives them with obstacle-witness.ts instead of carrying them.
import { checkChainMove } from "../src/move-chain";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";
import { checkObstacleClaims, type ObstacleClaims } from "../src/geometry/obstacle-witness";
import type { CheckerChain, CheckerSegment } from "../src/geometry/chain-witness";
import { BLOCKED_AT, CLEAR_AT, doorModel, doorSpec } from "./fixtures/folding-door-column";

const clear = checkChainMove(doorModel(CLEAR_AT), doorSpec(), []);
const blocked = checkChainMove(doorModel(BLOCKED_AT), doorSpec(), []);
/** A forger's edit: change the witness, then recompute its digest (a digest is not a signature). */
function reseal(w: MoveWitness, obstacles: ObstacleClaims): MoveWitness {
  const { digest: _d, ...body } = { ...w, obstacles };
  return { ...body, digest: witnessDigest(body) };
}
const claimsOf = (w: MoveWitness) => w.obstacles as ObstacleClaims;
const reason = (w: MoveWitness) => { const c = checkWitness(w); return c.status === "rejected" ? c.reason : c.status; };

describe("a chain witness carries its obstacle claims, and the checker re-derives them", () => {
  it("the fixtures are what they say: the door folds Clear past one column and is Blocked by the other", () => {
    expect(clear.proof.verdict).toBe("clear");
    expect(blocked.proof.verdict).toBe("blocked");
    expect(blocked.contacts[0]?.obstacleId).toBe("column");
  });

  it("Clear: every leaf piece is cleared from the column by a separating axis over every segment", () => {
    const c = claimsOf(clear.proof.witness);
    expect(c.bodies.map((b) => b.link)).toEqual(["farLeaf", "jambLeaf"]);
    expect(c.obstacles.map((o) => o.id)).toEqual(["column"]);
    expect(c.clear).toHaveLength(2);
    expect(c.contact).toBeNull();
    expect(checkWitness(clear.proof.witness)).toMatchObject({ status: "ok", certifiedTo: 85, obstacles: { clear: true, contact: null, pairs: 2, notCovered: [] } });
  });

  it("Blocked: the contact is re-derived from a certified pose on the witness's branch", () => {
    const c = claimsOf(blocked.proof.witness);
    expect(c.contact).not.toBeNull();
    expect(c.clear).toHaveLength(0);
    const v = checkWitness(blocked.proof.witness);
    expect(v).toMatchObject({ status: "ok", obstacles: { clear: false, contact: { obstacle: "column" } } });
    if (v.status !== "ok" || !v.obstacles?.contact) return;
    // The re-derived contact lies inside the solver's first-contact bracket's reach (within the certified travel).
    expect(v.obstacles.contact.at[0]).toBeGreaterThanOrEqual(blocked.contacts[0]!.at[0]);
    expect(v.obstacles.contact.at[1]).toBeLessThanOrEqual(85);
  });

  it("a forged separating axis is caught, even with the digest recomputed", () => {
    const c = claimsOf(clear.proof.witness);
    const forged = { ...c, clear: c.clear.map((cl, k) => k === 0 ? { ...cl, runs: cl.runs.map((r) => r.axis ? { ...r, axis: [-r.axis[0], -r.axis[1], -r.axis[2]] as const } : r) } : cl) };
    expect(reason(reseal(clear.proof.witness, forged))).toBe("obstacle-axis");
  });

  it("a column moved inside the witness (claims kept) no longer separates: refused", () => {
    const c = claimsOf(clear.proof.witness);
    const moved = { ...c, obstacles: c.obstacles.map((o) => ({ ...o, pieces: o.pieces.map((p) => ({ ...p, points: p.points.map(([u, v, w]) => [u - 200, v, w] as const) })) })) };
    expect(reason(reseal(clear.proof.witness, moved))).toBe("obstacle-axis");
  });

  it("a dropped claim is not a fault, but the run is no longer cleared by claims", () => {
    const c = claimsOf(clear.proof.witness);
    const v = checkWitness(reseal(clear.proof.witness, { ...c, clear: c.clear.slice(1) }));
    expect(v).toMatchObject({ status: "ok", obstacles: { clear: false } });
  });

  it("a forged contact is caught: the column moved away, or the overlap certificate pointed elsewhere", () => {
    const c = claimsOf(blocked.proof.witness);
    const away = { ...c, obstacles: c.obstacles.map((o) => ({ ...o, pieces: o.pieces.map((p) => ({ ...p, points: p.points.map(([u, v, w]) => [u + 3000, v, w] as const) })) })) };
    expect(reason(reseal(blocked.proof.witness, away))).toBe("obstacle-contact");
    const elsewhere = { ...c, contact: { ...c.contact!, cert: { kind: "edges-cross" as const, a: [0, 1] as const, b: [0, 1] as const } } };
    expect(reason(reseal(blocked.proof.witness, elsewhere))).toBe("obstacle-contact");
  });

  it("a contact segment off the witness's branch is refused", () => {
    const c = claimsOf(blocked.proof.witness);
    const off = { ...c, contact: { ...c.contact!, parent: (c.contact!.parent + 5) % blocked.proof.witness.segments.length } };
    expect(["obstacle-branch", "obstacle-input"]).toContain(reason(reseal(blocked.proof.witness, off)));
  });

  it("obstacle claims on a witness of another kind are refused", () => {
    const w = clear.proof.witness;
    const { digest: _d, ...body } = { ...w, kind: "fold" as const };
    expect(reason({ ...body, digest: witnessDigest(body) })).toBe("schema");
  });

  it("the checker stands alone: it re-derives the claims from the segments and the chain", () => {
    const w = clear.proof.witness;
    expect(checkObstacleClaims(w.params as CheckerChain, w.segments as readonly CheckerSegment[], claimsOf(w))).toMatchObject({ ok: true, clear: true });
  });
});
