/**
 * @jest-environment node
 *
 * U3 from #883: a slide checked Clear, then another session moves an obstacle into
 * its travel before the checked Set lands. The apply must not land on the old answer.
 * The run's reported answer carries its revision, so it is part of the reviewed
 * output: a replay that now reads Blocked is stale_preview and nothing changes.
 * A check the script drops still counts: the output carries a digest of every
 * move answer's basis, so a replay whose checked travel changed is refused too.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { LOCAL_SCHEMAS, createBimToolServer } from "@permitzip/bim-mcp";
import { LOCAL_RUNS_WHERE, createLocalHost, startInMemoryModelServer, starterModel, type LocalModelServer } from "@permitzip/bim-mcp/local";

const REPO_ROOT = resolve(__dirname, "../../..");
const ALL = { all: true };
type Body = Record<string, unknown>;

function bodyOf(result: unknown): Body {
  const content = (result as { content?: { type: string; text?: string }[] }).content ?? [];
  const text = content[0]?.text ?? "";
  return text.trimStart().startsWith("{") ? (JSON.parse(text) as Body) : { message: text };
}

const script = (body: string) => [
  'import { defineScript, workcells } from "@permitzip/bim-script";',
  "export default defineScript({",
  '  kind: "layout",',
  "  reads: { all: true },",
  "  parameters: {},",
  "  run(ctx) {",
  body,
  "  },",
  "});",
  "",
].join("\n");

const movePost = (dy: number) => script(`    ctx.edit({ type: "move_elements", ids: ["slider-post"], delta: { x: 0, y: ${dy} } });`);

/** Check the saved slide, report the answer, and Set the far pose only when it reads Clear. */
const CHECKED_SET = script([
  '    const r = workcells.checkSavedSlide(ctx, "slider-shuttle");',
  '    const state = r.check?.state === "checked" ? r.check.answer.state : "unchecked";',
  '    ctx.report("Travel before Set", { state });',
  '    if (state === "clear") ctx.edit({ type: "park_straight_slider", childId: "slider-shuttle", at: "Transfer" });',
].join("\n"));

/** Check the saved slide, ignore the answer, and Set the far pose anyway. */
const UNREPORTED_SET = script([
  '    workcells.checkSavedSlide(ctx, "slider-shuttle");',
  '    ctx.edit({ type: "park_straight_slider", childId: "slider-shuttle", at: "Transfer" });',
].join("\n"));

describe("U3: a checked Set does not land after another session blocks the travel", () => {
  let models: LocalModelServer;
  let client: Client;
  const call = async (name: string, a: Body) => bodyOf(await client.callTool({ name, arguments: a }));
  const applied = async (source: string) => {
    const preview = await call("bim_run_script", { model_id: "demo", script: { source, reads: ALL } });
    const saved = await call("bim_apply_output", (preview.apply_with as { args: Body }).args);
    expect(saved).toMatchObject({ status: "saved" });
  };
  const parked = async () => (await models.head("demo"))?.elements["slider-shuttle"] as { straightSlider?: { parked?: string } } | undefined;

  beforeAll(async () => {
    installFirstPartyAddOns();
    // Native seed only: the local host attests there are no linked models.
    models = startInMemoryModelServer({ nativeOnlySeedSet: true });
    await models.seed(starterModel("demo"));
    const host = createLocalHost({ server: models, repoRoot: REPO_ROOT, approve: "auto" });
    const server = createBimToolServer({ host, schemas: LOCAL_SCHEMAS, runsWhere: LOCAL_RUNS_WHERE });
    client = new Client({ name: "move-stale-set", version: "1.0.0" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    // The example's post sits inside the stroke. Move it clear first.
    await applied(readFileSync(resolve(REPO_ROOT, "packages/bim-script/examples/saved-straight-slider.ts"), "utf8"));
    await applied(movePost(1000));
  }, 180_000);

  it("refuses the stale Set, changes nothing, and a fresh run reads Blocked without an edit", async () => {
    const preview = await call("bim_run_script", { model_id: "demo", script: { source: CHECKED_SET, reads: ALL } });
    expect(JSON.stringify(preview)).toContain('"state":"clear"');
    const setArgs = (preview.apply_with as { args: Body }).args;
    expect(setArgs).toBeDefined();

    // Another session moves the post back into the travel.
    await applied(movePost(-1000));

    const stale = await call("bim_apply_output", setArgs);
    expect(stale).toMatchObject({ status: "stale_preview", nothing_changed: true });
    expect((await parked())?.straightSlider?.parked).toBe("Home");

    const again = await call("bim_run_script", { model_id: "demo", script: { source: CHECKED_SET, reads: ALL } });
    expect(JSON.stringify(again)).toContain('"state":"blocked"');
    expect(again.apply_with).toBeUndefined();
  }, 180_000);

  it("refuses a Set whose travel check moved even when the script never reported or used it", async () => {
    // The post is in the travel after the first case; move it clear again.
    await applied(movePost(1000));
    const preview = await call("bim_run_script", { model_id: "demo", script: { source: UNREPORTED_SET, reads: ALL } });
    const setArgs = (preview.apply_with as { args: Body }).args;
    expect(setArgs).toBeDefined();

    await applied(movePost(-1000));

    const stale = await call("bim_apply_output", setArgs);
    expect(stale).toMatchObject({ status: "stale_preview", nothing_changed: true });
    expect((await parked())?.straightSlider?.parked).toBe("Home");
  }, 180_000);

  it("still rebases a run that checked a move when an unrelated edit lands in between", async () => {
    await applied(movePost(1000));
    const preview = await call("bim_run_script", { model_id: "demo", script: { source: UNREPORTED_SET, reads: ALL } });
    const setArgs = (preview.apply_with as { args: Body }).args;
    // A new level: a new revision, but nothing the travel can see.
    await applied(script('    ctx.edit({ type: "create_level", levelId: "level-u3", name: "U3 unrelated", elevationMm: 30000 });'));
    const saved = await call("bim_apply_output", setArgs);
    expect(saved).toMatchObject({ status: "saved" });
    expect(saved.rebased_from_revision).toBeDefined();
    expect((await parked())?.straightSlider?.parked).toBe("Transfer");
  }, 180_000);
});
