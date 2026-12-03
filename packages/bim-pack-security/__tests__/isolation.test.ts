/**
 * @jest-environment node
 * @mutinybim-bare-kernel
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";
import { asRevision, DEFAULT_SETTINGS } from "@permitzip/bim-kernel";
import { AGENT_TOOL_POINT, PACK_READ_POINT, PackSet, installedFirstPartyPacks, runPackConformance, withPackSet } from "@permitzip/bim-pack";
import { SECURITY_PACK } from "@permitzip/bim-pack-security";

test("a host with no installed first-party packs can load and run the abstract read in one set", () => {
  expect(installedFirstPartyPacks()).toEqual([]);
  expect(runPackConformance(SECURITY_PACK)).toEqual({ ok: true, problems: [] });
  const set = PackSet.create([SECURITY_PACK]);
  const empty = PackSet.create([]);
  expect(empty.items(PACK_READ_POINT).some(r => r.id.startsWith("security."))).toBe(false);
  expect(set.contributors(AGENT_TOOL_POINT)).toEqual([]);
  const model = { modelId: "fixture", revision: asRevision(0), elements: {}, settings: DEFAULT_SETTINGS, connections: [] };
  const result = withPackSet(set, () => set.items(PACK_READ_POINT).find(r => r.id === "security.abstract_egress")?.run(model, {}));
  expect(result).toMatchObject({ complete: true, states: 4, labelledEdges: 13, review: "licensed_review_required" });
});

test("runtime sources use only public package entries and their own modules", () => {
  const src = resolve(__dirname, "../src");
  const allowed = new Set(["@permitzip/bim-pack/runtime", "@permitzip/bim-kernel", "@permitzip/bim-units", "zod"]);
  const problems: string[] = [];
  for (const name of readdirSync(src, { recursive: true, encoding: "utf8" }).filter(name => name.endsWith(".ts"))) {
    const path = resolve(src, name);
    const file = ts.preProcessFile(readFileSync(path, "utf8"), true, true);
    for (const { fileName } of file.importedFiles) {
      if (allowed.has(fileName)) continue;
      if (fileName.startsWith(".") && !relative(src, resolve(dirname(path), fileName)).startsWith("..")) continue;
      problems.push(name + " imports " + fileName);
    }
  }
  expect(problems).toEqual([]);
});
