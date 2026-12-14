/** @jest-environment node */
/**
 * Self-contact claims (Moves proofs, part two): a Clear chain run that checked self-contact carries a
 * separating axis per link-against-link piece pair per segment, and checkWitness re-derives them, so the
 * pair moves from "carried" (notCovered) to re-checked (selfCleared). A pair sharing a hinge is claimed in
 * one link's own frame about the hinge (only the turn across it is read). A paving with selfContact
 * claims the same per cell, and witnesses the arm folded into itself as a contact.
 */
import { checkChainMove } from "../src/move-chain";
import { checkPaveMove } from "../src/move-pave";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";
import type { ObstacleClaims, PaveCellClaim, PaveObstacleClaims } from "../src/geometry/obstacle-witness";
import { screenModel, screenSpec } from "./fixtures/folding-screen";
import { armSpec, barsAt, benchModel, overlaps } from "./fixtures/bench-arm";

function reseal(w: MoveWitness, obstacles: unknown): MoveWitness {
  const { digest: _d, ...body } = { ...w, obstacles };
  return { ...body, digest: witnessDigest(body) };
}
const reason = (w: MoveWitness) => { const c = checkWitness(w); return c.status === "rejected" ? c.reason : c.status; };

describe("a chain's self-contact pairs are claimed and re-derived", () => {
  // Leaf C swings towards leaf A and meets it at about 22.38° (move-chain-self.test.ts); at 20° it hasn't.
  const clear = checkChainMove(screenModel(), screenSpec(20, {}), []);
  const claims = clear.proof.witness.obstacles as ObstacleClaims;

  it("Clear short of the contact: the pair A/C is claimed, and the re-check clears it rather than carrying it", () => {
    expect(clear.state).toBe("clear");
    expect(claims.self?.pairs).toEqual([["A", "C"]]);
    expect(claims.notCovered).toEqual([]);
    expect(claims.self?.clear.every((c) => c.runs.length > 0 && c.about === undefined)).toBe(true);
    expect(checkWitness(clear.proof.witness)).toMatchObject({ status: "ok", obstacles: { selfCleared: ["self-contact:A/C"], notCovered: [] } });
  });

  it("a pair that shares a hinge is claimed about it, in one link's own frame (the bench arm driven corner to corner)", () => {
    const { kind: _k, minWidth: _m, ...rest } = armSpec();
    const a = checkChainMove(benchModel({ x: 2500, y: 2500 }, [], 60), { ...rest, kind: "chain", from: 0, to: 1, selfContact: { adjacent: true } }, []);
    const c = a.proof.witness.obstacles as ObstacleClaims;
    expect(a.state).toBe("clear");
    expect(c.self?.clear.map((x) => x.about)).toEqual(["elbow"]);
    expect(checkWitness(a.proof.witness)).toMatchObject({ status: "ok", obstacles: { selfCleared: ["self-contact:fore/upper"], notCovered: [] } });
  });

  it("a flipped self axis is refused, even with the digest recomputed", () => {
    const forged = { ...claims, self: { ...claims.self!, clear: claims.self!.clear.map((cl) => ({ ...cl, runs: cl.runs.map((r) => (r.axis ? { ...r, axis: [-r.axis[0], -r.axis[1], -r.axis[2]] as const } : r)) })) } };
    expect(reason(reseal(clear.proof.witness, forged))).toBe("obstacle-axis");
  });

  it("leaf C moved onto A inside the witness (claims kept) is refused", () => {
    const moved = { ...claims, bodies: claims.bodies.map((b) => (b.link === "C" ? { ...b, pieces: b.pieces.map((p) => p.map(([x, y, w]) => [x, y + 395, w] as const)) } : b)) };
    expect(reason(reseal(clear.proof.witness, moved))).toBe("obstacle-axis");
  });

  it("dropped self claims are not a fault: the pair goes back to carried", () => {
    const v = checkWitness(reseal(clear.proof.witness, { ...claims, self: { ...claims.self!, clear: [] } }));
    expect(v).toMatchObject({ status: "ok", obstacles: { selfCleared: [], notCovered: ["self-contact:A/C"] } });
  });

  it("a malformed pair list is refused", () => {
    expect(reason(reseal(clear.proof.witness, { ...claims, self: { ...claims.self!, pairs: [["A", "A"]] } }))).toBe("obstacle-input");
  });

  it("a Blocked run carries no self clear claims: its pairs stay listed as not covered in the witness", () => {
    const blocked = checkChainMove(screenModel(), screenSpec(40, {}), []);
    expect(blocked.state).toBe("blocked");
    const c = blocked.proof.witness.obstacles as ObstacleClaims;
    expect(c.self).toBeUndefined();
    expect(c.notCovered).toEqual(["self-contact:A/C"]);
  });
});

describe("a Blocked run's link-against-link contact is witnessed and re-derived (Moves proofs, part three)", () => {
  const blocked = checkChainMove(screenModel(), screenSpec(40, {}), []);
  const claims = blocked.proof.witness.obstacles as ObstacleClaims;
  const sc = claims.selfContact!;

  it("leaf C into leaf A: a vertex certificate on the contact's tiny segment, re-derived, and the pair no longer listed as not covered", () => {
    expect(blocked.state).toBe("blocked");
    expect(sc).toMatchObject({ link: "C", other: "A", cert: { kind: expect.any(String) } });
    expect(claims.notCovered).toEqual(["self-contact:A/C"]);
    const v = checkWitness(blocked.proof.witness);
    expect(v).toMatchObject({ status: "ok", obstacles: { contact: null, notCovered: [], selfContact: { links: ["C", "A"] } } });
    if (v.status === "ok") expect(v.obstacles!.selfContact!.at[0]).toBeGreaterThanOrEqual(blocked.firstContact!.at[0]);
  });

  it("a forged certificate (a vertex that is not inside), resealed, is refused", () => {
    const n = sc.cert.kind === "body-vertex" ? { kind: "body-vertex" as const, i: (sc.cert.i + 2) % 8 } : { kind: "obstacle-vertex" as const, j: ((sc.cert as { j: number }).j + 2) % 8 };
    expect(reason(reseal(blocked.proof.witness, { ...claims, selfContact: { ...sc, cert: n } }))).toBe("obstacle-contact");
  });

  it("a claim naming a pair the run did not check, or a segment off the branch, is refused", () => {
    expect(reason(reseal(blocked.proof.witness, { ...claims, notCovered: [] }))).toBe("obstacle-input");
    expect(reason(reseal(blocked.proof.witness, { ...claims, selfContact: { ...sc, parent: 0 } }))).toBe("obstacle-branch");
  });

  it("across a hinge the two share: the overlap is read across the hinge", () => {
    const touch = checkChainMove(screenModel(), screenSpec(20, { pairs: [["A", "B"]], adjacent: true }), []);
    expect(touch.state).toBe("blocked");
    const c = touch.proof.witness.obstacles as ObstacleClaims;
    expect(c.selfContact).toMatchObject({ about: "ab" });
    expect(checkWitness(touch.proof.witness)).toMatchObject({ status: "ok", obstacles: { notCovered: [], selfContact: { links: expect.any(Array) } } });
  });
});

describe("a paving's self-contact: the arm folded into itself", () => {
  // Each bar stops 60 mm short of the elbow; with the elbow free to 176° the forearm folds back onto the upper arm.
  const GAP = 60, base = armSpec({ minWidth: 1 / 32, selfContact: { adjacent: true } });
  const spec = { ...base, chain: { ...base.chain, drivers: [{ joint: "shoulder", from: 0, to: 90 }, { joint: "elbow", from: 0, to: 176 }] } };
  const a = checkPaveMove(benchModel({ x: 2500, y: 2500 }, [], GAP), spec, []);
  const cells = (a.proof.witness.obstacles as PaveObstacleClaims).cells;

  it("cells folded past the bars' meeting are Blocked by the arm itself, the rest Clear or Not proven, and the closed form agrees", () => {
    expect(a.selfContact).toEqual({ checked: [["fore", "upper"]], skipped: [] });
    expect(a.state).toBe("blocked");
    const folded = a.cells.filter((c) => c.verdict === "blocked");
    expect(folded.length).toBeGreaterThan(0);
    expect(folded.every((c) => c.withLinkId !== undefined)).toBe(true);
    for (const c of a.cells) {
      const corners = [[0, 0], [0, 1], [1, 0], [1, 1], [0.5, 0.5]].map(([f, g]) => barsAt(c.drivers[0]![0] + f! * (c.drivers[0]![1] - c.drivers[0]![0]), c.drivers[1]![0] + g! * (c.drivers[1]![1] - c.drivers[1]![0]), GAP));
      const meet = corners.map(([upper, fore]) => overlaps(upper!, fore!));
      if (c.verdict === "clear") expect(meet.some(Boolean)).toBe(false);
      if (c.verdict === "blocked") expect(meet.every(Boolean)).toBe(true);
    }
    expect(checkWitness(a.proof.witness)).toMatchObject({ status: "ok", paving: { selfPairs: 1, blocked: folded.length } });
  });

  it("repainting a folded cell green is refused, and so is a self axis that doesn't separate", () => {
    const iFold = cells.findIndex((c) => c.verdict === "blocked"), iClear = cells.findIndex((c) => c.verdict === "clear");
    const green = cells.map((c, i) => (i === iFold ? cells[iClear]! : c));
    expect(["obstacle-axis", "obstacle-input"]).toContain(reason(reseal(a.proof.witness, { ...(a.proof.witness.obstacles as PaveObstacleClaims), cells: green })));
    const c = cells[iClear] as Extract<PaveCellClaim, { verdict: "clear" }>;
    const flipped = { ...c, self: c.self!.map((s) => ({ ...s, axis: [-s.axis[0], -s.axis[1], -s.axis[2]] as const })) };
    expect(reason(reseal(a.proof.witness, { ...(a.proof.witness.obstacles as PaveObstacleClaims), cells: cells.map((x, i) => (i === iClear ? flipped : x)) }))).toBe("obstacle-axis");
  });

  it("a clear cell with its self axes dropped is refused: clear covers the pair too", () => {
    const iClear = cells.findIndex((c) => c.verdict === "clear"), c = cells[iClear] as Extract<PaveCellClaim, { verdict: "clear" }>;
    expect(reason(reseal(a.proof.witness, { ...(a.proof.witness.obstacles as PaveObstacleClaims), cells: cells.map((x, i) => (i === iClear ? { ...c, self: [] } : x)) }))).toBe("obstacle-input");
  });

  it("kept within 90° the arm never meets itself: every pose in the box is clear", () => {
    const b = checkPaveMove(benchModel({ x: 2500, y: 2500 }, [], GAP), base, []);
    expect(b.everyPoseClear).toBe(true);
    expect(checkWitness(b.proof.witness)).toMatchObject({ status: "ok", paving: { everyPoseClear: true, selfPairs: 1 } });
  });
});
