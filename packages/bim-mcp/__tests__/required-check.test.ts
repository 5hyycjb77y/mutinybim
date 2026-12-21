/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { savedSliderStatus } from "@permitzip/bim-kernel";
import { createBimToolServer, LOCAL_SCHEMAS, type BimToolHost } from "@permitzip/bim-mcp";
import { LOCAL_RUNS_WHERE, createLocalHost, startInMemoryModelServer, starterModel } from "@permitzip/bim-mcp/local";
import { units } from "@permitzip/bim-script";

const repoRoot = resolve(__dirname, "../../..");
const road = readFileSync(resolve(repoRoot, "packages/bim-script/examples/road-show.ts"), "utf8");
const source = `
import { checks, defineScript, units } from "@permitzip/bim-script";
export default defineScript({
  kind: "layout", reads: { all: true },
  async run(ctx) {
    ctx.edit({ type: "park_straight_slider", childId: "tour-brace", at: "Backstage" });
    const report = await checks.moveReport(ctx, { partId: "tour-bar", kind: "slide", localAxis: [0,0,1],
      from: units.mm(0), to: units.mm(4020) });
    ctx.report("Travel and clashes", report);
    ctx.label("Park the brace");
  },
});`;

type Args = Record<string, unknown>;
async function connect(host: BimToolHost) {
  const server = createBimToolServer({ host, schemas: LOCAL_SCHEMAS, runsWhere: LOCAL_RUNS_WHERE });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "required-check", version: "1" });
  await client.connect(a);
  async function call(name: string, args: Args) {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { text: string }[])[0]!.text;
    if (!text.trimStart().startsWith("{")) throw new Error(text);
    return JSON.parse(text) as { status: string; message?: string; apply_with?: { args: Args } };
  }
  return { call, close: () => client.close() };
}

test("host replays the proposed stage, pins the head and checks inventory at write time", async () => {
  installFirstPartyAddOns();
  const models = startInMemoryModelServer();
  const local = createLocalHost({ server: models, repoRoot, approve: "auto" });
  const setup = await connect(local);
  try {
    expect(JSON.stringify(await setup.call("bim_script_reference", { search: "checks.moveReport" }))).toContain("checks.moveReport");
    for (const id of ["original", "short"]) {
      await models.seed(starterModel(id));
      // Synthetic positive control only. Leave the actual road-show fixture intact.
      const build = id === "original" ? road : road.replace("70, 1900, 100", "70, 1600, 100");
      const kit = await setup.call("bim_run_script", { model_id: id, script: { source: build, reads: { all: true } }, values: { step: "build" } });
      expect(kit).toMatchObject({ status: "previewed" });
      expect(await setup.call("bim_apply_output", kit.apply_with!.args)).toMatchObject({ status: "saved" });
      const before = await models.head(id);
      let available = true;
      let withdraw = false;
      const checked = await connect({
        ...local,
        requiredScriptCheck: { projectId: "local", modelId: id, nativeOnly: () => available,
          move: { partId: "tour-bar", kind: "slide", localAxis: [0, 0, 1], from: units.mm(0), to: units.mm(4020) } },
        edit(...args) {
          if (withdraw) available = false;
          return local.edit(...args);
        },
      });
      try {
        const preview = (code = source) => checked.call("bim_run_script", { model_id: id, script: { source: code, reads: { all: true } } });
        const p = await preview();
        if (id === "original") {
          expect(p).toMatchObject({ status: "has_issues", message: expect.stringMatching(/clash error/) });
          expect(p.apply_with).toBeUndefined();
          expect(await models.head(id)).toEqual(before);
          continue;
        }
        expect(p).toMatchObject({ status: "previewed", host_check: expect.stringContaining("verified") });
        expect(await checked.call("bim_check_output", { model_id: id, script: { source, reads: { all: true } } })).toMatchObject({ status: "ok" });
        const blocked = await preview(source.replace('at: "Backstage"', 'at: "Transport"'));
        expect(blocked).toMatchObject({ status: "has_issues", message: expect.stringMatching(/travel is blocked/) });
        expect(blocked.apply_with).toBeUndefined();
        for (const code of [source.replace(/ctx.report.*;/, ""), source.replace(", report);", ", { ...report, fabricated: true });"),
          source.replace(", report);", ", report); ctx.report('duplicate', report);"),
          source.replace(", report);", ", { ...report, move: { ...report.move, basis: { ...report.move.basis, geometryKey: 'swapped' } } });"),
          source.replace("4020", "4021")]) {
          expect(await preview(code)).toMatchObject({ status: "has_issues", message: expect.stringMatching(/report/) });
        }
        const apply = () => checked.call("bim_apply_output", p.apply_with!.args);
        available = false;
        expect(await apply()).toMatchObject({ status: "refused" });
        available = true;
        withdraw = true;
        expect(await apply()).toMatchObject({ status: "refused", message: expect.stringMatching(/inputs changed/) });
        expect(available).toBe(false);
        expect(await models.head(id)).toEqual(before);
        available = true;
        withdraw = false;
        expect(await apply()).toMatchObject({ status: "saved" });
        const saved = (await models.head(id))!;
        expect(saved.revision).toBe(before!.revision + 1);
        expect(savedSliderStatus(saved, "tour-brace")).toMatchObject({ state: "aligned", attachment: { parked: "Backstage" } });
        expect(await apply()).toMatchObject({ status: "stale_preview" });
        const reader = await connect(local);
        try {
          const read = await reader.call("bim_run_script", { model_id: id, script: { source: road, reads: { all: true } }, values: { step: "check" } });
          expect(read).toMatchObject({ report: [{ value: { parked: "Backstage", alignment: "aligned" } }] });
        } finally { await reader.close(); }
        expect(await models.head(id)).toEqual(saved);
      } finally { await checked.close(); }
    }
  } finally {
    await setup.close();
    local.dispose();
    await models.close();
  }
}, 120_000);
