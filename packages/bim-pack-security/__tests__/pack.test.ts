/** @jest-environment node */
import { AGENT_TOOL_POINT, PACK_CONTRACT_VERSION, PackSet, activePackSet, installedFirstPartyPacks, runPackConformance, withPackSet } from "@permitzip/bim-pack";
import { SECURITY_PACK } from "@permitzip/bim-pack-security";

test("the published entry conforms to the pinned contract", () => {
  expect(PACK_CONTRACT_VERSION).toBe("1.14.0");
  expect(SECURITY_PACK.manifest).toMatchObject({ id: "security", version: "0.1.0", kernel: "^1.14.0" });
  expect(runPackConformance(SECURITY_PACK)).toEqual({ ok: true, problems: [] });
});

test("enabling security in one scope leaves the ambient and empty sets alone", () => {
  const baseline = activePackSet();
  const empty = PackSet.create([]);
  const enabled = PackSet.create([SECURITY_PACK]);
  expect(baseline.has("security")).toBe(false);
  expect(empty.has("security")).toBe(false);
  expect(installedFirstPartyPacks().some(p => p.manifest.id === "security")).toBe(false);
  withPackSet(enabled, () => {
    expect(activePackSet().has("security")).toBe(true);
    expect(withPackSet(empty, () => activePackSet().has("security"))).toBe(false);
    expect(activePackSet().items(AGENT_TOOL_POINT)).toEqual(empty.items(AGENT_TOOL_POINT));
  });
  expect(activePackSet()).toBe(baseline);
});
