/** @jest-environment node */
// A travel check answers "clear" only when the host has read its list of linked models and it is empty.
// The whole path runs: the host's reader, the script tool, the local runner and checks.move.
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import type { IfcReference } from "@permitzip/bim-script/model-files";
import { LOCAL_SCHEMAS, createBimToolServer, type BimToolHost } from "../src";
import { hostedSurfaces } from "../src/linked-ifc";
import { cliLinkedSurfaces, createLocalHost, parseArgs, startInMemoryModelServer, type CliOptions } from "../src/local";

type LinkedSurfaces = BimToolHost["linkedSurfaces"];
const SOURCE = `import { checks, defineScript, units } from "@permitzip/bim-script";
export default defineScript({ kind: "layout", reads: { all: true }, parameters: {}, async run(ctx) {
  const answer = await checks.move(ctx, { partId: "cart", kind: "slide", localAxis: [1, 0, 0], from: units.mm(0), to: units.mm(4000) });
  ctx.report("cart", { state: answer.state, unresolved: answer.unresolved, clearBeforeMm: answer.clearBeforeMm });
} });`;

const rec = (id: string, kind: string, data: Record<string, unknown>) => ({ id, kind, version: 1, authoredRev: {}, ...data }) as unknown as BimElement;
/** A cart with 4 m of open floor and a post beside it, and records that say nothing about where they are. */
const room = (modelId: string, level: Record<string, unknown> = {}, more: readonly BimElement[] = []): ModelState => {
  const box = (id: string, x: number, y: number) => [
    rec(`${id}-type`, "part_type", { definition: { familyName: id, typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [0, 0, 500], size: [600, 600, 1000] }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    rec(id, "part", { typeId: `${id}-type`, levelId: "L1", position: { x, y }, offsetMm: 0, rotationDeg: 0, mark: id, values: {} }),
  ];
  const all = [rec("L1", "level", { name: "Level 1", elevationMm: 0, ...level }), ...box("cart", 0, 0), ...box("post", 2000, 2000),
    rec("point", "mechanical.control_point", {}), rec("result", "analysis_result", {}), ...more];
  return { modelId, revision: 0 as ModelState["revision"], elements: Object.fromEntries(all.map(e => [e.id, e])), connections: [], settings: DEFAULT_SETTINGS };
};

/** One tool server over these models. `linked` is asked each time a script runs. */
async function session(models: readonly ModelState[], linked: LinkedSurfaces) {
  const store = startInMemoryModelServer();
  for (const model of models) await store.seed(model);
  const host = createLocalHost({ server: store, repoRoot: resolve(__dirname, "../../.."), ...(linked ? { linkedSurfaces: linked } : {}) });
  const server = createBimToolServer({ host, schemas: LOCAL_SCHEMAS });
  const client = new Client({ name: "no-linked-models", version: "1" });
  const [there, here] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(there), client.connect(here)]);
  return {
    async cart(modelId: string): Promise<unknown> {
      const answer = await client.callTool({ name: "bim_run_script", arguments: { model_id: modelId, script: { source: SOURCE, reads: { all: true } } } });
      const text = (answer.content as { text: string }[])[0]?.text ?? "";
      if (answer.isError) throw new Error(text);
      return (JSON.parse(text) as { report?: { value: unknown }[] }).report?.[0]?.value;
    },
    async close() {
      await client.close();
      await server.close();
      host.dispose();
      await store.close();
    },
  };
}

const link: IfcReference = { id: "arch", label: "Architecture", currentVersionId: "v1", disciplines: ["architecture"], contributor: null,
  adjustment: { x: 0, y: 0, z: 0, rotationDeg: 0 }, adjustedAt: null,
  versions: [{ id: "v1", number: 1, bytes: 1, fragBytes: 2, fileId: "f", originalFileName: "a.ifc", createdAt: "now", suppliedBy: { name: "T", organization: null } }] };
/** The reader the hosted app and the dev server use, over a list of links. */
const reader = (list: () => Promise<readonly IfcReference[]>, elements: "none" | "unread" = "none"): LinkedSurfaces => {
  const load = hostedSurfaces(list, async () => { if (elements === "unread") throw new Error("still loading"); return { elements: [], skipped: 0 }; });
  return (_extra, _project, modelId) => load(modelId ?? "", async () => true);
};
const inMemory = cliLinkedSurfaces(parseArgs([]) as CliOptions);
const view = rec("plan", "view", { name: "Plan", viewType: "floor_plan", props: { references: { arch: { visible: true } } } });

const CLEAR = { state: "clear", unresolved: [], clearBeforeMm: 4000 };
const UNPROVEN = { state: "not-proven", unresolved: ["$linked-inventory"], clearBeforeMm: 0 };
let linked: NonNullable<LinkedSurfaces>;
let open: Awaited<ReturnType<typeof session>>;

beforeAll(async () => {
  installFirstPartyAddOns();
  open = await session([room("room"), room("level-names-a-link", { linkedStoreys: { arch: "Ground" } }), room("view-names-a-link", {}, [view])],
    (...args) => linked(...args));
}, 60_000);
afterAll(() => open.close());

it.each<[string, LinkedSurfaces]>([
  ["the command line's in-memory server", inMemory],
  ["a hosted or dev server list with no link in it", reader(async () => [])],
])("clear: %s", async (_name, host) => {
  if (!host) throw new Error("This host reads no links.");
  linked = host;
  expect(await open.cart("room")).toEqual(CLEAR);
}, 60_000);

it.each<[string, LinkedSurfaces, string?]>([
  ["a host that doesn't say its list is empty", async () => ({ sources: [], note: null })],
  ["a list that can't be read", reader(async () => { throw new Error("offline"); })],
  ["a link that can't be read yet", reader(async () => [link], "unread")],
  ["a link that was read and has nothing in it", reader(async () => [link])],
  ["a read that fails outright", async () => { throw new Error("offline"); }],
  ["an empty list with a warning beside it", async () => ({ sources: [], note: "Some links were skipped.", registrationEmpty: true })],
  ["a level that still names a linked model", inMemory, "level-names-a-link"],
  ["a view that still names a linked model", inMemory, "view-names-a-link"],
])("not proven: %s", async (_name, host, model = "room") => {
  if (!host) throw new Error("This host reads no links.");
  linked = host;
  expect(await open.cart(model)).toEqual(UNPROVEN);
}, 60_000);

it("not proven: a host that reads no links", async () => {
  const none = await session([room("room")], undefined);
  try {
    expect(await none.cart("room")).toEqual(UNPROVEN);
  } finally {
    await none.close();
  }
}, 60_000);
