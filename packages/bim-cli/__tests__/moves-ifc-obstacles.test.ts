/** @jest-environment node */
// A chain proof's obstacle verdict through IFC (Moves proofs that travel): the receiving office re-derives
// the folding door's clearance (or its contact) from the imported witness, refuses a forged separating
// axis, and, given its own model, refuses a proof whose column is not where its model has it.
import type { ModelState } from "@permitzip/bim-kernel";
import { exportIfc, readMoveProofs } from "@permitzip/bim-ifc";
import { moveProofRecord, recheckImportedProof, type ReceivingModel } from "../../bim-moves/src/moves-ifc";
import { checkChainMove } from "../../bim-moves/src/move-chain";
import { chainMoveScene } from "../../bim-moves/src/moves";
import { witnessDigest, type MoveWitness } from "../../bim-moves/src/geometry/moves-answer";
import type { ObstacleClaims } from "../../bim-moves/src/geometry/obstacle-witness";
import { BLOCKED_AT, CLEAR_AT, doorModel, doorSpec } from "../../bim-moves/__tests__/fixtures/folding-door-column";
import { stepString } from "../../bim-ifc/src/step";

const sent = doorModel(CLEAR_AT);
const clear = checkChainMove(sent, doorSpec(), []).proof;
const blocked = checkChainMove(doorModel(BLOCKED_AT), doorSpec(), []).proof;

/** Export the answer on the jamb leaf, read it back, and re-check it (optionally against a receiving model). */
function roundTrip(model: ModelState, answer: typeof clear, edit = (t: string) => t, receiving?: ReceivingModel) {
  const out = exportIfc({ model, project: { id: "door", name: "Folding door (synthetic)" }, timeStamp: "2026-12-13T00:00:00", moveProofs: [moveProofRecord("jamb-leaf", answer)] });
  const p = readMoveProofs(edit(out.text))[0];
  if (!p) throw new Error("no proof read back");
  return recheckImportedProof(p, receiving);
}
/** The receiving office's solids for an element id, world mm (its own model's obstacle bodies). */
function receivingOf(model: ModelState, toleranceMm = 0.5): ReceivingModel {
  const { obstacleBodies } = chainMoveScene(model, { partId: "jamb-leaf" }, [], ["jamb-leaf", "far-leaf"]);
  const by = new Map(obstacleBodies.map(([id, b]) => [id, b.pieces.map((c) => c.points)] as const));
  return { solids: (id) => by.get(id) ?? null, toleranceMm };
}

describe("a chain proof's obstacle verdict is re-derived on import", () => {
  it("Clear: the clearance is re-derived from the witness, not carried", () => {
    const r = roundTrip(sent, clear);
    expect(r).toMatchObject({ status: "rechecked", verdict: "clear" });
    if (r.status !== "rechecked") return;
    expect(r.covers.some((c) => c.startsWith("obstacle clearance: 2 body/obstacle piece pairs"))).toBe(true);
    expect(r.carried.some((c) => c.startsWith("obstacle clearance"))).toBe(false);
    expect(r.carried.some((c) => c.includes("not compared"))).toBe(true);
  });

  it("Blocked: the contact is re-derived from the witness", () => {
    const r = roundTrip(doorModel(BLOCKED_AT), blocked);
    expect(r).toMatchObject({ status: "rechecked", verdict: "blocked" });
    if (r.status === "rechecked") expect(r.covers.some((c) => c.startsWith("the contact with column"))).toBe(true);
  });

  it("a forged separating axis, resealed, is refused", () => {
    const w = clear.witness, c = w.obstacles as ObstacleClaims;
    const forged = { ...c, clear: c.clear.map((cl) => ({ ...cl, runs: cl.runs.map((x) => x.axis ? { ...x, axis: [0, 0, 1] as const } : x) })) };
    const { digest: _d, ...body } = { ...w, obstacles: forged };
    const f: MoveWitness = { ...body, digest: witnessDigest(body) };
    const swap = (t: string) => t.replace(stepString(JSON.stringify(w)), stepString(JSON.stringify(f))).replace(stepString(w.digest), stepString(f.digest));
    const r = roundTrip(sent, clear, swap);
    expect(r).toMatchObject({ status: "refused", verdict: "not_proven", refusal: "witness-rejected" });
    if (r.status === "refused") expect(r.detail).toContain("obstacle-axis");
  });

  it("Blocked relabelled Clear is refused: the witness holds a contact", () => {
    const r = roundTrip(doorModel(BLOCKED_AT), blocked, (t) => t.replace("IFCLABEL('Blocked')", "IFCLABEL('Clear')"));
    expect(r).toMatchObject({ status: "refused", refusal: "verdict-unsupported" });
  });

  it("against the receiving model: the same column matches; one moved 30 mm is refused", () => {
    const same = roundTrip(sent, clear, undefined, receivingOf(sent));
    expect(same).toMatchObject({ status: "rechecked", verdict: "clear" });
    if (same.status === "rechecked") {
      expect(same.covers).toContain("the witness's obstacles are the receiving model's solids (within 0.5 mm)");
      expect(same.carried.some((c) => c.includes("not compared"))).toBe(false);
    }
    const moved = roundTrip(sent, clear, undefined, receivingOf(doorModel({ x: CLEAR_AT.x - 30, y: CLEAR_AT.y })));
    expect(moved).toMatchObject({ status: "refused", verdict: "not_proven", refusal: "model-mismatch" });
    const gone = roundTrip(sent, clear, undefined, { solids: () => null, toleranceMm: 0.5 });
    expect(gone).toMatchObject({ status: "refused", refusal: "model-mismatch" });
  });
});
