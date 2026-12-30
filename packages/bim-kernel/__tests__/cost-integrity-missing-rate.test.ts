/** @jest-environment node */
import { auditPricingIntegrity, capturePricingBaseline, priceTakeoff, type CostRate, type CostSourceDef } from "../src";
import { commit, threeOffices } from "./q7-fixtures";

const reader = "org-reader";
const system = "firm:test_bid_codes";
const usd = (minor: number) => ({ minor, currency: "USD" });
const rate = (code: string, minor: number): CostRate => ({
  classification: { system, code }, measure: "qto.count", per: "ea", unitRate: usd(minor),
  provenance: { ownedBy: { party: reader }, source: "synthetic", date: "2026-12-01" },
});
const book = (...rates: CostRate[]): CostSourceDef => ({
  id: "book", party: { kind: "gc", id: reader, label: "Book" }, basis: "contract", basisLevel: "contractor_bid",
  currency: "USD", effectiveDate: "2026-12-01", visibility: { kind: "party_only" }, rates: () => rates,
});

/** Two walls coded A and three coded B. Three doors carry no code, so no book here prices them. */
function model() {
  const m = commit(threeOffices(), { type: "set_classification", elementIds: ["W-11", "W-12"], system, code: "A" });
  return commit(m, { type: "set_classification", elementIds: ["W-13", "W-14", "W-15"], system, code: "B" });
}
const both = book(rate("A", 10_000), rate("B", 20_000));
const onlyA = book(rate("A", 10_000));
const baselineOf = (m: ReturnType<typeof model>, source: CostSourceDef) => capturePricingBaseline(m, priceTakeoff(m, "book", reader, { sources: [source] }));
const audit = (m: ReturnType<typeof model>, baseline: ReturnType<typeof baselineOf>, source: CostSourceDef) => auditPricingIntegrity(m, baseline, { sources: [source], reader }).repriced;

describe("the cost change when the two prices don't cover the same work", () => {
  it("is not given when a rate has gone missing", () => {
    const m = model();
    const repriced = audit(m, baselineOf(m, both), onlyA);
    expect(repriced).toMatchObject({ previousTotal: usd(80_000), currentTotal: usd(20_000) });
    expect(repriced?.costDelta).toBeUndefined();
    expect(repriced?.notCompared).toEqual([expect.objectContaining({ code: "B", reason: "no_price_now" })]);
  });

  it("is not given when a missing rate has arrived", () => {
    const m = model();
    const repriced = audit(m, baselineOf(m, onlyA), both);
    expect(repriced?.costDelta).toBeUndefined();
    expect(repriced?.notCompared).toEqual([expect.objectContaining({ code: "B", reason: "no_price_then" })]);
  });

  it("is not given when more work falls in a group with no rate", () => {
    const m = model();
    const baseline = baselineOf(m, onlyA);
    const moved = commit(m, { type: "set_classification", elementIds: ["W-12"], system, code: "B" });
    const repriced = audit(moved, baseline, onlyA);
    expect(repriced?.costDelta).toBeUndefined();
    expect(repriced?.notCompared).toEqual([expect.objectContaining({ code: "B", reason: "no_price_either" })]);
  });

  it("is given when the same work is priced, even beside work no rate covers", () => {
    const m = model();
    expect(audit(m, baselineOf(m, both), both)?.costDelta).toEqual(usd(0));
    expect(audit(m, baselineOf(m, onlyA), onlyA)?.costDelta).toEqual(usd(0));
    const less = commit(m, { type: "delete_elements", ids: ["W-15"], policy: "cascade" });
    expect(audit(less, baselineOf(m, both), both)?.costDelta).toEqual(usd(-20_000));
    expect(audit(m, baselineOf(m, both), book(rate("A", 15_000), rate("B", 20_000)))?.costDelta).toEqual(usd(10_000));
  });

  it("is not given when a wall leaves the group with no rate and a priced one takes its place", () => {
    const m = model();
    const baseline = baselineOf(m, onlyA);
    const fewer = commit(m, { type: "delete_elements", ids: ["W-15"], policy: "cascade" });
    const swapped = commit(fewer, { type: "set_classification", elementIds: ["W-12"], system, code: "B" });
    expect(audit(swapped, baseline, onlyA)?.costDelta).toBeUndefined();
  });

  it("is not given when work with no rate is taken out, since what that saves isn't known", () => {
    const m = model();
    const baseline = baselineOf(m, onlyA);
    expect(audit(commit(m, { type: "delete_elements", ids: ["W-15"], policy: "cascade" }), baseline, onlyA)?.costDelta).toBeUndefined();
    expect(audit(commit(m, { type: "delete_elements", ids: ["W-13", "W-14", "W-15"], policy: "cascade" }), baseline, onlyA)?.costDelta).toBeUndefined();
  });

  it("is still given when only priced work changes beside work with no rate", () => {
    // Its door goes first: a door has no rate here, so deleting it with the wall would leave no change to give.
    const m = commit(model(), { type: "delete_elements", ids: ["D-12"], policy: "cascade" });
    const less = commit(m, { type: "delete_elements", ids: ["W-12"], policy: "cascade" });
    expect(audit(less, baselineOf(m, onlyA), onlyA)?.costDelta).toEqual(usd(-10_000));
  });

  it("is never given from an older baseline that didn't record what it left out", () => {
    const m = commit(model(), { type: "delete_elements", ids: ["D-12", "D-13", "D-14"], policy: "cascade" });
    const { unpriced: _unpriced, ...older } = baselineOf(m, onlyA);
    for (const source of [onlyA, both]) {
      const repriced = audit(m, older, source);
      expect(repriced?.costDelta).toBeUndefined();
      expect(repriced?.notRecorded).toBe(true);
    }
  });
});
