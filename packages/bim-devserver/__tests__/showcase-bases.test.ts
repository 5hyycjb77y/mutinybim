/**
 * @jest-environment node
 *
 * Every showcase base builds, and every proof on it says what it should: `holds` proofs pass, `gap` proofs still
 * fail (when one starts passing, the engine closed its issue: promote it to `holds`).
 */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import type { ModelState } from "@permitzip/bim-kernel";
import { SHOWCASE_BASES, showcaseBase } from "../src/showcase-bases";

installFirstPartyAddOns();

describe("showcase bases", () => {
  it("have unique ids and model ids, and say what they show", () => {
    const ids = SHOWCASE_BASES.map((b) => b.id);
    const modelIds = SHOWCASE_BASES.map((b) => b.modelId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(modelIds).size).toBe(modelIds.length);
    for (const b of SHOWCASE_BASES) {
      expect(b.shows.length).toBeGreaterThan(0);
      expect(b.privacy.length).toBeGreaterThan(0);
      const proofIds = b.proofs.map((p) => p.id);
      expect(new Set(proofIds).size).toBe(proofIds.length);
      for (const p of b.proofs) if (p.status === "gap") expect(p.issue).toBeDefined();
    }
  });

  it("finds a base by id, and nothing for an unknown one", () => {
    expect(showcaseBase("chester")?.title).toBe("519 Chester");
    expect(showcaseBase("no-such-base")).toBeUndefined();
    expect(showcaseBase(undefined)).toBeUndefined();
  });

  const withProofs = SHOWCASE_BASES.filter((b) => b.proofs.length > 0);
  describe.each(withProofs.map((b) => [b.id, b] as const))("%s", (_id, base) => {
    let model: ModelState;
    beforeAll(async () => {
      model = await base.build();
    });

    it("builds", () => {
      expect(model.modelId).toBe(base.modelId);
      expect(Object.keys(model.elements).length).toBeGreaterThan(0);
    });

    it.each(base.proofs.filter((p) => p.status === "holds").map((p) => [p.id, p] as const))("%s holds", (_pid, proof) => {
      const r = proof.check(model);
      if (!r.ok) throw new Error(`${proof.id}: ${proof.concept}\n${r.words}`);
    });

    it.each(base.proofs.filter((p) => p.status === "gap").map((p) => [p.id, p] as const))("%s is still a gap", (_pid, proof) => {
      const r = proof.check(model);
      if (r.ok) throw new Error(`${proof.id} passes now (#${proof.issue}): mark it "holds". ${r.words}`);
    });
  });
});
