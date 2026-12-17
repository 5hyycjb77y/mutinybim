/** @jest-environment node */
// Self-contact through IFC (Moves proofs, part two): a Clear folding screen that checked leaf against leaf
// carries a separating axis per pair and segment, so the receiving office re-derives that clearance too
// instead of carrying it on the sender's word.
import { exportIfc, readMoveProofs } from "@permitzip/bim-ifc";
import { moveProofRecord, recheckImportedProof } from "../../bim-moves/src/moves-ifc";
import { checkChainMove } from "../../bim-moves/src/move-chain";
import { screenModel, screenSpec } from "../../bim-moves/__tests__/fixtures/folding-screen";

it("a Clear run's self-contact pair is re-derived on import, not carried", () => {
  const model = screenModel(), answer = checkChainMove(model, screenSpec(20, {}), []).proof;
  const out = exportIfc({ model, project: { id: "screen", name: "Folding screen (synthetic)" }, timeStamp: "2026-12-14T00:00:00", moveProofs: [moveProofRecord("leaf-a", answer)] });
  const p = readMoveProofs(out.text)[0];
  if (!p) throw new Error("no proof read back");
  const r = recheckImportedProof(p);
  expect(r).toMatchObject({ status: "rechecked", verdict: "clear" });
  if (r.status !== "rechecked") return;
  expect(r.covers.some((c) => c.startsWith("self-contact clearance: A/C"))).toBe(true);
  expect(r.carried.some((c) => c.includes("self-contact"))).toBe(false);
});

it("a Blocked self-fold arrives with its contact re-derived, not carried", () => {
  const model = screenModel(), answer = checkChainMove(model, screenSpec(40, {}), []).proof;
  const out = exportIfc({ model, project: { id: "screen", name: "Folding screen (synthetic)" }, timeStamp: "2026-12-14T00:00:00", moveProofs: [moveProofRecord("leaf-a", answer)] });
  const p = readMoveProofs(out.text)[0];
  if (!p) throw new Error("no proof read back");
  const r = recheckImportedProof(p);
  expect(r).toMatchObject({ status: "rechecked", verdict: "blocked" });
  if (r.status !== "rechecked") return;
  expect(r.covers.some((c) => c.startsWith("the self-contact of C with A over ["))).toBe(true);
  expect(r.carried.some((c) => c.startsWith("the contact") || c.includes("self-contact"))).toBe(false);
  const relabelled = readMoveProofs(out.text.replace("IFCLABEL('Blocked')", "IFCLABEL('Clear')"))[0]!;
  expect(recheckImportedProof(relabelled)).toMatchObject({ status: "refused", refusal: "verdict-unsupported" });
});
