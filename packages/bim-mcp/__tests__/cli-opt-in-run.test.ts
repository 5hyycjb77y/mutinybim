/**
 * @jest-environment node
 *
 * #447 end to end: the local tool server started with an opt-in list, a
 * model that pins the listed add-on in its settings only, and a script sent
 * to bim_run_script. The run's slice names the add-on, the runner child loads
 * it, and the script reaches its read. The same model without the pin is
 * refused in the words a script gets for a read its model doesn't have.
 *
 * A test can't put a package on disk, so the listed name is a module mock of
 * the synthetic fixture for the host's import, and the runner child carries
 * the same fixture file (the builds' own probe and loader run as usual).
 * Everything else is the real CLI, model access, slice and runner.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { DEFAULT_SETTINGS, executeCommand, type ModelState } from "@permitzip/bim-kernel";
import { OPT_IN_ADDONS_ENV } from "@permitzip/bim-kernel/packs";
import { parseArgs, startCli, type CliOptions, type Started } from "../src/cli";
import { startInMemoryModelServer, type LocalModelServer } from "../src/local/model-server";
import * as transports from "../src/transports";

const LISTED = "bim-pack-optintest";

jest.mock("bim-pack-optintest", () => jest.requireActual("../../bim-script-runner/__tests__/fixtures/opt-in-showcase"), { virtual: true });
jest.mock("@permitzip/bim-script-runner/local", () => {
  const actual = jest.requireActual("@permitzip/bim-script-runner/local");
  class CarryingFixture extends actual.LocalScriptRunner {
    constructor(options: Record<string, unknown>) {
      super({ ...options, optInAddOns: ["./packages/bim-script-runner/__tests__/fixtures/opt-in-showcase.ts"] });
    }
  }
  return { ...actual, LocalScriptRunner: CarryingFixture };
});

const PIN = { id: "optintest", version: "0.1.0" };
const READ_SCRIPT = `import { defineScript } from "@permitzip/bim-script";
export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    ctx.report("reads", ctx.reads().map((r) => r.id).filter((id) => id.startsWith("optintest.")));
    ctx.report("answer", ctx.read("optintest.answer"));
  },
});
`;

function level(modelId: string, packs: readonly { id: string; version: string }[]): ModelState {
  const empty: ModelState = { modelId, revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: { ...DEFAULT_SETTINGS, packs: [...packs] } };
  const made = executeCommand(empty, { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  if (!made.ok) throw new Error(made.error.message);
  return { ...made.model, revision: 0 as ModelState["revision"] };
}

type RunBody = { status?: string; code?: string; message?: string; report?: { label: string; value: unknown }[] };

describe("an opt-in add-on through bim_run_script", () => {
  const client = new Client({ name: "opt-in-run", version: "1" });
  let models: LocalModelServer;
  let cli: Started;
  let listBefore: string | undefined;

  beforeAll(async () => {
    listBefore = process.env[OPT_IN_ADDONS_ENV];
    process.env[OPT_IN_ADDONS_ENV] = LISTED;
    jest.spyOn(transports, "serveStdio").mockImplementation(async (make) => {
      const mcp = make();
      const [a, b] = InMemoryTransport.createLinkedPair();
      await Promise.all([client.connect(a), mcp.connect(b)]);
      return mcp;
    });
    models = startInMemoryModelServer({ seededModelsOnly: true });
    cli = await startCli(parseArgs(["--approve", "auto"]) as CliOptions, process.cwd(), undefined, { server: models, where: "a test model server" });
    await models.seed(level("pinned", [PIN]));
    await models.seed(level("unpinned", []));
    await models.seed(level("other-version", [{ ...PIN, version: "0.2.0" }]));
  }, 60_000);

  afterAll(async () => {
    await client.close();
    await cli.close();
    if (listBefore === undefined) delete process.env[OPT_IN_ADDONS_ENV];
    else process.env[OPT_IN_ADDONS_ENV] = listBefore;
  });

  async function run(modelId: string, source = READ_SCRIPT): Promise<RunBody> {
    const result = (await client.callTool({ name: "bim_run_script", arguments: { model_id: modelId, script: { reads: { levels: true }, source } } })) as { content: { text: string }[] };
    const text = result.content[0]?.text ?? "";
    return text.trimStart().startsWith("{") ? (JSON.parse(text) as RunBody) : { message: text };
  }

  it("a model that pins the listed add-on in its settings reaches the add-on's read", async () => {
    const body = await run("pinned");
    expect(body.report).toEqual([
      { label: "reads", value: ["optintest.answer", "optintest.showcase_commands"] },
      { label: "answer", value: { name: "Opt-in level", elements: 1 } },
    ]);
  }, 120_000);

  it.each(["unpinned", "other-version"])("the %s model is refused in the existing words", async (modelId) => {
    const body = await run(modelId);
    expect(body).toMatchObject({ code: "script_error" });
    expect(body.message).toContain('No add-on read "optintest.answer" on this model. ctx.reads() lists them.');
  }, 120_000);
});
