/** @jest-environment node */
// A chain proof's named elements through IFC, matched by GlobalId (Moves proofs, part three). The folding door's
// proof lists its moving leaves and the column with the GlobalIds the exporter gave them; the receiving office
// matches them in its own model: the same model matches, a deleted column is missing, a moved leaf is a mismatch,
// and a duct added beside the swept path is listed as carried, never as cleared.
import type { ModelState } from "@permitzip/bim-kernel";
import { exportIfc, readMoveProofs } from "@permitzip/bim-ifc";
import { moveProofRecord, recheckImportedProof, type ReceivingElement, type ReceivingModel } from "../../bim-moves/src/moves-ifc";
import { checkChainMove } from "../../bim-moves/src/move-chain";
import { chainMoveScene } from "../../bim-moves/src/moves";
import { CLEAR_AT, doorModel, doorSpec, withBox } from "../../bim-moves/__tests__/fixtures/folding-door-column";

const sent = doorModel(CLEAR_AT), spec = doorSpec();
const answer = checkChainMove(sent, spec, []).proof;
const out = exportIfc({ model: sent, project: { id: "door", name: "Folding door (synthetic)" }, timeStamp: "2026-12-14T00:00:00", moveProofs: [moveProofRecord("jamb-leaf", answer, undefined, spec)] });
const G = out.report.globalIds;
const proof = () => {
  const p = readMoveProofs(out.text)[0];
  if (!p) throw new Error("no proof read back");
  return p;
};

/** The receiving office's model: its elements keep the GlobalIds they arrived with; anything it added gets a new one. */
function receiving(model: ModelState): ReceivingModel {
  const s = chainMoveScene(model, { partId: "jamb-leaf" }, [], ["jamb-leaf", "far-leaf"]);
  const all: ReceivingElement[] = [...s.bodies, ...s.obstacleBodies].map(([id, b]) => ({ id, globalId: G[id] ?? `added-${id}`, solids: b.pieces.map((c) => c.points) }));
  return { solids: (id) => all.find((e) => e.id === id)?.solids ?? null, toleranceMm: 0.5, byGlobalId: (g) => all.find((e) => e.globalId === g) ?? null, elements: () => all };
}

describe("named elements are matched by GlobalId on import", () => {
  it("the export lists each body and obstacle with the GlobalId it wrote", () => {
    expect(out.report.warnings).toEqual([]);
    expect(proof().reported.elements).toEqual([
      { id: "far-leaf", role: "body", link: "farLeaf", drawn: spec.start["farLeaf"], globalId: G["far-leaf"] },
      { id: "jamb-leaf", role: "body", link: "jambLeaf", drawn: spec.start["jambLeaf"], globalId: G["jamb-leaf"] },
      { id: "column", role: "obstacle", globalId: G["column"] },
    ]);
  });

  it("the same model: every named element matches, and nothing else is near the swept region", () => {
    const r = recheckImportedProof(proof(), receiving(sent));
    expect(r).toMatchObject({ status: "rechecked", verdict: "clear" });
    if (r.status !== "rechecked") return;
    expect(r.covers).toContain("the witness's named elements are the receiving model's, matched by GlobalId (within 0.5 mm): column, far-leaf (moving), jamb-leaf (moving)");
    expect(r.covers).toContain("no element of the receiving model the witness doesn't name lies within 300 mm of the swept region's box");
    expect(r.carried.some((c) => c.includes("moving bodies") || c.includes("not compared"))).toBe(false);
  });

  it("someone deleted the column: model-missing", () => {
    const gone = { ...sent, elements: Object.fromEntries(Object.entries(sent.elements).filter(([k]) => k !== "column")) };
    expect(recheckImportedProof(proof(), receiving(gone))).toMatchObject({ status: "refused", verdict: "not_proven", refusal: "model-missing" });
  });

  it("someone moved the moving leaf 30 mm: model-mismatch on the body", () => {
    const leaf = sent.elements["jamb-leaf"] as unknown as { position: { x: number; y: number } };
    const moved = { ...sent, elements: { ...sent.elements, "jamb-leaf": { ...sent.elements["jamb-leaf"]!, position: { x: leaf.position.x + 30, y: leaf.position.y } } } } as ModelState;
    const r = recheckImportedProof(proof(), receiving(moved));
    expect(r).toMatchObject({ status: "refused", refusal: "model-mismatch" });
    if (r.status === "refused") expect(r.detail).toContain("moving body jamb-leaf");
  });

  it("someone added a duct beside the swept path: carried as model-extra-near, the verdict stays the sender's Clear", () => {
    const r = recheckImportedProof(proof(), receiving(withBox(sent, "duct", [300, 300, 300], { x: 200, y: 600 }, 2400)));
    expect(r).toMatchObject({ status: "rechecked", verdict: "clear" });
    if (r.status !== "rechecked") return;
    expect(r.carried).toContain("model-extra-near:added-duct");
    expect(r.covers.some((c) => c.startsWith("no element"))).toBe(false);
    // Far away, it is not listed.
    const far = recheckImportedProof(proof(), receiving(withBox(sent, "duct", [300, 300, 300], { x: 2000, y: 2000 }, 2400)));
    if (far.status === "rechecked") expect(far.carried.some((c) => c.startsWith("model-extra-near"))).toBe(false);
  });

  it("an Elements entry pointing the column at another element's GlobalId is refused", () => {
    const p = proof();
    const forged = { ...p, reported: { ...p.reported, elements: (p.reported.elements as { id: string }[]).map((e) => (e.id === "column" ? { ...e, globalId: G["far-leaf"] } : e)) } };
    expect(recheckImportedProof(forged, receiving(sent))).toMatchObject({ status: "refused", refusal: "model-mismatch" });
    const junk = { ...p, reported: { ...p.reported, elements: [{ id: 3 }] } };
    expect(recheckImportedProof(junk, receiving(sent))).toMatchObject({ status: "refused", refusal: "set-unreadable" });
  });

  it("a receiving model that can't be searched by GlobalId is compared by model id, as before", () => {
    const r = recheckImportedProof(proof(), { solids: receiving(sent).solids, toleranceMm: 0.5 });
    expect(r).toMatchObject({ status: "rechecked", verdict: "clear" });
    if (r.status === "rechecked") expect(r.carried).toContain("that the moving bodies are the receiving model's, and that it has no obstacle the witness doesn't list");
  });
});
