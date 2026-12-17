/** @jest-environment node */
// A paving through IFC (Moves proofs, part three): the arm's whole reach travels as one proof, and the
// receiving office re-derives it cell by cell (the cells tile the box, each claim re-checks) instead of
// carrying it as "travel only"; matched by GlobalId against its own model, a missing post is refused.
import type { ModelState } from "@permitzip/bim-kernel";
import { exportIfc, readMoveProofs } from "@permitzip/bim-ifc";
import { moveProofRecord, recheckImportedProof, type ReceivingElement, type ReceivingModel } from "../../bim-moves/src/moves-ifc";
import { checkPaveMove } from "../../bim-moves/src/move-pave";
import { chainMoveScene } from "../../bim-moves/src/moves";
import { witnessDigest, type MoveWitness } from "../../bim-moves/src/geometry/moves-answer";
import type { PaveObstacleClaims } from "../../bim-moves/src/geometry/obstacle-witness";
import { armSpec, benchModel } from "../../bim-moves/__tests__/fixtures/bench-arm";
import { stepString } from "../../bim-ifc/src/step";

const FAR = { x: 2500, y: 2500 }, NEAR = { x: 300, y: 1250 };
function roundTrip(model: ModelState, spec: ReturnType<typeof armSpec>, edit = (w: MoveWitness) => w, receiving?: (g: Record<string, string>) => ReceivingModel) {
  const answer = checkPaveMove(model, spec, []).proof;
  const out = exportIfc({ model, project: { id: "bench", name: "Bench arm (synthetic)" }, timeStamp: "2026-12-14T00:00:00", moveProofs: [moveProofRecord("upper-arm", answer, undefined, spec)] });
  const f = edit(answer.witness);
  const text = f === answer.witness ? out.text
    : out.text.replace(stepString(JSON.stringify(answer.witness)), stepString(JSON.stringify(f))).replace(stepString(answer.witness.digest), stepString(f.digest));
  const p = readMoveProofs(text)[0];
  if (!p) throw new Error("no proof read back");
  return { answer, r: recheckImportedProof(p, receiving?.(out.report.globalIds)) };
}
const receivingOf = (model: ModelState) => (g: Record<string, string>): ReceivingModel => {
  const s = chainMoveScene(model, { partId: "upper-arm" }, [], ["upper-arm", "forearm"]);
  const all: ReceivingElement[] = [...s.bodies, ...s.obstacleBodies].map(([id, b]) => ({ id, globalId: g[id] ?? `added-${id}`, solids: b.pieces.map((c) => c.points) }));
  return { solids: (id) => all.find((e) => e.id === id)?.solids ?? null, toleranceMm: 0.5, byGlobalId: (x) => all.find((e) => e.globalId === x) ?? null, elements: () => all };
};

describe("a paving proof is re-derived on import, cell by cell", () => {
  it("Clear: every pose in the box is re-derived clear, not carried as travel only", () => {
    const { answer, r } = roundTrip(benchModel(FAR), armSpec());
    expect(answer.verdict).toBe("clear");
    expect(r).toMatchObject({ status: "rechecked", verdict: "clear" });
    if (r.status !== "rechecked") return;
    expect(r.covers.some((c) => c.startsWith("the paving: ") && c.includes("each claim re-derived"))).toBe(true);
    expect(r.covers.some((c) => c.startsWith("every pose in the box is clear: a separating axis for each of 2 body/obstacle piece pairs"))).toBe(true);
    expect(r.carried.some((c) => c.includes("travel only"))).toBe(false);
  });

  it("Blocked: the blocked cells' overlaps are re-derived", () => {
    const { answer, r } = roundTrip(benchModel(NEAR), armSpec({ minWidth: 1 / 32 }));
    expect(answer.verdict).toBe("blocked");
    expect(r).toMatchObject({ status: "rechecked", verdict: "blocked" });
    if (r.status === "rechecked") expect(r.covers.some((c) => /^\d+ blocked cells?, each a witnessed overlap/.test(c))).toBe(true);
  });

  it("a Clear cell repainted onto the post's cell, resealed, is refused by the checker", () => {
    const { r } = roundTrip(benchModel(NEAR), armSpec({ minWidth: 1 / 32 }), (w) => {
      const c = w.obstacles as PaveObstacleClaims, i = c.cells.findIndex((x) => x.verdict === "blocked");
      const cells = c.cells.map((x, k) => (k === i ? { verdict: "clear" as const, axes: [] } : x));
      const { digest: _d, ...body } = { ...w, obstacles: { ...c, cells } };
      return { ...body, digest: witnessDigest(body) };
    });
    expect(r).toMatchObject({ status: "refused", refusal: "witness-rejected" });
  });

  it("against the receiving model by GlobalId: the same bench matches; a deleted post is model-missing", () => {
    const same = roundTrip(benchModel({ x: 1900, y: 300 }), armSpec(), undefined, receivingOf(benchModel({ x: 1900, y: 300 }))).r;
    expect(same).toMatchObject({ status: "rechecked" });
    if (same.status === "rechecked") expect(same.covers.some((c) => c.startsWith("the witness's named elements are the receiving model's, matched by GlobalId") && c.includes("upper-arm (moving)"))).toBe(true);
    if (same.status === "rechecked") expect(same.carried.some((c) => c.includes("drawn where") || c.includes("not compared"))).toBe(false);
    const gone = roundTrip(benchModel({ x: 1900, y: 300 }), armSpec(), undefined, receivingOf(benchModel(null))).r;
    expect(gone).toMatchObject({ status: "refused", refusal: "model-missing" });
  });
});
