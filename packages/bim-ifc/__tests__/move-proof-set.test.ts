/** @jest-environment node */
import { MOVE_PROOF_SET, exportIfc, moveProofProperties, readIfcSource, readMoveProofs, readStep, type MoveProofRecord } from "../src";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";

// bim-ifc can't import bim-lint, so the witness here is an opaque stand-in with a schema and a digest:
// these tests are about carriage. The re-check is bim-cli's moves-ifc-round-trip test.
const witness = {
  schema: "mutiny.witness/1", kind: "chain", driver: { joint: "input", unit: "deg", from: 0, to: 90 },
  // Doubles a 15-digit STEP real would not keep, and text a STEP string must escape.
  segments: [{ from: 0, to: 0.1 + 0.2, X: [[0.3333333333333333, 0.33333333333333337]] }],
  arithmetic: "Rump outward rounding for + − × ÷; it's \\ quoted",
  digest: "sha256:" + "ab".repeat(32),
};
const record = (elementId: string, over: Partial<MoveProofRecord> = {}): MoveProofRecord => ({
  elementId, verdict: "clear", kind: "chain",
  driver: { joint: "input", kind: "R", unit: "deg", from: 0, to: 90 }, certifiedTo: 90,
  reasons: [{ reason: "certified" }],
  assumes: [{ id: "parts-drawn-at-from", statement: "Each mapped part is drawn at the chain's pose at the start of the range." }],
  requirements: [{ id: "chain:clearance:post", requirement: "clearance to post", unit: "mm", required: 25, achieved: [31.5, Infinity], status: "met" }],
  witness, producer: "test", ...over,
});

function walls() {
  const m = twoLevels("move-proof-set");
  m.ok({ type: "create_elements", idPrefix: "wall", kind: "wall", levelId: "L1",
    size: { thicknessMm: 200, heightMm: 3000 }, points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }] });
  return m;
}
const exportWith = (m: ReturnType<typeof walls>, moveProofs: readonly MoveProofRecord[], extra: Partial<Parameters<typeof exportIfc>[0]> = {}) =>
  exportIfc({ model: m.head, project: { id: "move-proof-set", name: "Synthetic walls standing in for moving parts" }, timeStamp: "2026-12-13T00:00:00", moveProofs, ...extra });

describe("MutinyBIM_MoveProof: export and import (Moves roadmap step 10)", () => {
  it("writes one set on the named element, and reads it back as Not proven with every field intact", () => {
    const out = exportWith(walls(), [record("wall-1")]);
    const proofs = readMoveProofs(out.text);
    expect(proofs).toHaveLength(1);
    const p = proofs[0]!;
    expect(p.element.globalId).toBe(out.report.globalIds["wall-1"]);
    expect(p.verdict).toBe("not_proven");
    expect(p.reason).toBe("imported-not-rechecked");
    expect(p.problems).toEqual([]);
    expect(p.reported.verdict).toBe("Clear");
    expect(p.reported.driver).toEqual({ joint: "input", kind: "R", unit: "deg", from: 0, to: 90 });
    expect(p.reported.requirements).toEqual(record("x").requirements);
    // The witness comes back exactly: every double and every escaped character.
    expect(JSON.parse(p.witnessText!)).toEqual(witness);
    expect(p.reported.witnessDigest).toBe(witness.digest);
  });

  it("carries any driver (contradiction 12): a route length, a screw's turns", () => {
    const m = walls();
    const out = exportWith(m, [
      record("wall-1", { kind: "path", driver: { joint: "route", kind: "route", unit: "len", from: 0, to: 14137.2 } }),
      record("wall-2", { driver: { joint: "lead", kind: "H", unit: "deg", from: 0, to: 3600 } }),
    ]);
    const kinds = readMoveProofs(out.text).map((p) => p.reported.driver.kind);
    expect(kinds).toEqual(["route", "H"]);
  });

  it("writes no Pset_ElementKinematics (its bSDD status is open, contradiction 11) and no reserved name", () => {
    const out = exportWith(walls(), [record("wall-1")]);
    expect(out.text).not.toContain("Pset_ElementKinematics");
    expect(out.text).toContain(`'${MOVE_PROOF_SET}'`);
    expect(moveProofProperties(record("x")).map((p) => p.name)).toContain("Witness");
  });

  it("a model value homed in the proof set is never exported as a claim (only a proof record writes it)", () => {
    const m = walls();
    m.ok({ type: "set_element_values", elementIds: ["wall-1"], values: { "stale.verdict": "Clear" } });
    const out = exportWith(m, [], { parameterHomes: [{ key: "stale.verdict", ifc: { pset: MOVE_PROOF_SET, property: "Verdict" } }] });
    expect(out.text).not.toContain(MOVE_PROOF_SET);
    expect(readMoveProofs(out.text)).toEqual([]);
  });

  it("warns about a proof whose element is not in the file", () => {
    const out = exportWith(walls(), [record("door-404")]);
    expect(out.report.warnings.some((w) => w.includes("door-404"))).toBe(true);
    expect(readMoveProofs(out.text)).toEqual([]);
  });

  it("a model with no proofs exports the same bytes with the option absent or empty", () => {
    const m = walls();
    expect(exportWith(m, []).text).toBe(exportIfc({ model: m.head, project: { id: "move-proof-set", name: "Synthetic walls standing in for moving parts" }, timeStamp: "2026-12-13T00:00:00" }).text);
  });

  it("the product reader keeps the proof out of the imported element's values", () => {
    const out = exportWith(walls(), [record("wall-1")]);
    const source = readIfcSource(out.text, { sourceId: "s", label: "s", disciplines: [] });
    const products = source.products.filter((p) => p.properties && Object.keys(p.properties).includes(MOVE_PROOF_SET));
    expect(products).toEqual([]);
  });

  it("a hand-edited set that can't be read lists its problems instead of throwing", () => {
    const out = exportWith(walls(), [record("wall-1")]);
    const edited = out.text.replace("IFCLABEL('Clear')", "IFCLABEL('Proven')").replace(`('[{"id":"parts-drawn`, "('[{oops");
    const [p] = readMoveProofs(readStep(edited));
    expect(p!.verdict).toBe("not_proven");
    expect(p!.problems.some((s) => s.startsWith("Verdict"))).toBe(true);
    expect(p!.problems).toContain("Assumptions is not JSON");
  });
  it("Elements: each named element gets the GlobalId this file gave it; a set without Elements has none, and one not in the file is warned of", () => {
    const m = walls();
    const out = exportWith(m, [record("wall-1", { elements: [{ id: "wall-1", role: "body", link: "A", drawn: { x: 0, y: 0, deg: 0 } }, { id: "wall-2", role: "obstacle" }, { id: "ghost", role: "obstacle" }] }), record("wall-2")]);
    const [a, b] = readMoveProofs(out.text);
    expect(a!.reported.elements).toEqual([
      { id: "wall-1", role: "body", link: "A", drawn: { x: 0, y: 0, deg: 0 }, globalId: out.report.globalIds["wall-1"] },
      { id: "wall-2", role: "obstacle", globalId: out.report.globalIds["wall-2"] },
      { id: "ghost", role: "obstacle" },
    ]);
    expect(b!.reported.elements).toBeNull();
    expect(moveProofProperties(record("wall-2")).some((p) => p.name === "Elements")).toBe(false);
    expect(out.report.warnings.filter((w) => w.includes("names ghost"))).toEqual([]);
  });
});
