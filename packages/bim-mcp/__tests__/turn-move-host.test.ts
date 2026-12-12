/** @jest-environment node */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { createBimToolServer, LOCAL_SCHEMAS } from "../src";
import { createLocalHost, startInMemoryModelServer } from "../src/local";

const source = `import { checks, defineScript, units } from "@permitzip/bim-script";
export default defineScript({kind:"layout", reads:{all:true}, parameters:{},run(ctx){
  ctx.report("turn",checks.move(ctx,{kind:"turn",partId:"sleeve",localAxis:[0,0,1],from:units.deg(0),to:units.deg(90)}));
}});`;

const raw = (id: string, kind: string, data: Record<string, unknown>) =>
  ({ id, kind, version: 1, authoredRev: {}, ...data }) as unknown as BimElement;

function modelRows(withObstacle = false): BimElement[] {
  const rows: BimElement[] = [
    raw("L1", "level", { name: "Level 1", elevationMm: 0 }),
    raw("sleeve-type", "part_type", { definition: {
      familyName: "Hinged door", typeName: "Test leaf", category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [250, 0, 0], size: [500, 40, 40] }], symbol: [], connectors: [], tagFields: [],
      source: { kind: "builtin", libraryVersion: "1" },
    } }),
    raw("sleeve", "part", { typeId: "sleeve-type", levelId: "L1", position: { x: 0, y: 0 }, rotationDeg: 0,
      offsetMm: 200, mark: "D-1", values: {} }),
  ];
  if (withObstacle) {
    rows.push(
      raw("block-type", "part_type", { definition: {
        familyName: "Test obstacle", typeName: "Block", category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
        geometry: [{ kind: "box", center: [0, 0, 0], size: [100, 100, 40] }], symbol: [], connectors: [], tagFields: [],
        source: { kind: "builtin", libraryVersion: "1" },
      } }),
      raw("bed", "part", { typeId: "block-type", levelId: "L1", position: { x: 200, y: 200 }, rotationDeg: 0,
        offsetMm: 200, mark: "B-1", values: {} }),
    );
  }
  return rows;
}

type Source = { modelId: string; label: string; elements: []; revision: string; verifiedEmpty?: true };
const inventoryCases: [string, Source[], boolean, string, string[]][] = [
  ["unknown inventory", [], false, "not-proven", ["$linked-inventory"]],
  ["unloaded link with complete inventory", [{ modelId: "arch", label: "Architecture", elements: [], revision: "v7" }], true,
    "not-proven", ["arch/$unloaded"]],
  ["verified empty link without complete inventory", [
    { modelId: "arch", label: "Architecture", elements: [], revision: "v7", verifiedEmpty: true },
  ], false, "not-proven", ["$linked-inventory"]],
  ["verified empty link with complete inventory", [
    { modelId: "arch", label: "Architecture", elements: [], revision: "v7", verifiedEmpty: true },
  ], true, "clear", []],
];

async function runTurn(sources: Source[], complete: boolean, withObstacle = false) {
  const models = startInMemoryModelServer();
  await models.seed({ modelId: "bay", revision: 0 as ModelState["revision"],
    elements: Object.fromEntries(modelRows(withObstacle).map((element) => [element.id, element])),
    connections: [], settings: DEFAULT_SETTINGS });
  const base = createLocalHost({ server: models, repoRoot: process.cwd() });
  const host = { ...base, linkedSurfaces: async () => ({
    sources, note: null, ...(complete ? { moveLinkInventoryComplete: true as const } : {}),
  }) };
  const server = createBimToolServer({ host, schemas: LOCAL_SCHEMAS });
  const client = new Client({ name: "turn-move-receipt", version: "1" });
  try {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const response = await client.callTool({ name: "bim_run_script", arguments: {
      model_id: "bay", script: { source, reads: { all: true } },
    } });
    const text = (response.content as { text: string }[])[0]!.text;
    if (response.isError) throw new Error(text);
    const result = JSON.parse(text);
    const answer = result.report?.[0]?.value;
    const revision = (await models.head("bay"))?.revision;
    return { result, answer, revision };
  } finally {
    await client.close();
    await server.close();
    base.dispose();
    await models.close();
  }
}

it.each(inventoryCases)("real MCP turn receipt: %s", async (_name, sources, complete, state, unresolved) => {
  const run = await runTurn(sources, complete);
  expect(run.result).toMatchObject({ status: "reported", nothing_changed: true, report: [{ label: "turn" }] });
  expect(run.answer).toMatchObject({ kind: "turn", state, unresolved, contacts: [], firstContactDeg: null });
  // No other body, so there is no finite minimum to report.
  expect(run.answer.minimumClearance).toBeNull();
  expect(run.revision).toBe(0);
}, 120000);

it("turn geometry key records whether an empty linked inventory was attested", async () => {
  const incomplete = await runTurn([], false);
  const complete = await runTurn([], true);
  expect(incomplete.answer.state).toBe("not-proven");
  expect(complete.answer.state).toBe("clear");
  expect(incomplete.answer.basis.geometryKey).not.toBe(complete.answer.basis.geometryKey);
  expect(incomplete.revision).toBe(0);
  expect(complete.revision).toBe(0);
}, 120000);

it("real MCP returns a bracketed first-contact witness for a hinged leaf", async () => {
  const run = await runTurn([], true, true);
  expect(run.result).toMatchObject({ status: "reported", nothing_changed: true, report: [{ label: "turn" }] });
  expect(run.answer).toMatchObject({
    kind: "turn", state: "blocked", unresolved: [],
    contacts: [expect.objectContaining({ partId: "sleeve", obstacleId: "bed" })],
  });
  const { loDeg, hiDeg, widthDeg } = run.answer.firstContactDeg;
  expect(widthDeg).toBeCloseTo(hiDeg - loDeg, 10);
  expect(widthDeg).toBeLessThanOrEqual(0.001);
  expect(run.answer.contacts[0].atDeg).toBeGreaterThanOrEqual(loDeg);
  expect(run.answer.contacts[0].atDeg).toBeLessThanOrEqual(hiDeg);
  expect(run.answer.contacts[0].overlapMm).toBeGreaterThan(0);
  expect(run.revision).toBe(0);
}, 120000);
