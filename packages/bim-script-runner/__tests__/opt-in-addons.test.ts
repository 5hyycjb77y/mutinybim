/**
 * @jest-environment node
 *
 * The opt-in add-on list (#447): the runner's build reads it, the child
 * carries those add-ons beside the first-party ones, and a run still
 * installs only the add-ons its slice pins. Carrying isn't switching on.
 */
import { resolve } from "node:path";
import { FIRST_PARTY_ADDONS, installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, executeCommand, type ModelState } from "@permitzip/bim-kernel";
import { sliceModel, type ModelSlice, type ScriptRunResult } from "@permitzip/bim-script";
import { LocalScriptRunner } from "@permitzip/bim-script-runner/local";
import { carriedAddOns } from "../src/addons";
import { OPT_IN_ADDONS_ENV, optInAddOnNames } from "../src/opt-in";
import { OPT_IN_ANSWER, OPT_IN_READ_ID, addOnPack } from "./fixtures/opt-in-addon";

const REPO_ROOT = resolve(__dirname, "../../..");
const FIXTURE = "./packages/bim-script-runner/__tests__/fixtures/opt-in-addon.ts";
const LIMITS = { memoryMb: 512, wallMs: 20_000, outputBytes: 2 * 1024 * 1024 };
const PIN = { id: addOnPack.manifest.id, version: addOnPack.manifest.version };

describe("optInAddOnNames", () => {
  it("is empty when the variable is unset or blank", () => {
    expect(optInAddOnNames({})).toEqual([]);
    expect(optInAddOnNames({ [OPT_IN_ADDONS_ENV]: " , ," })).toEqual([]);
  });

  it("trims spaces and drops repeats, keeping the order", () => {
    expect(optInAddOnNames({ [OPT_IN_ADDONS_ENV]: " @acme/bim-pack-garden , bim-pack-fence,@acme/bim-pack-garden " })).toEqual(["@acme/bim-pack-garden", "bim-pack-fence"]);
  });

  it("refuses an entry that isn't a package name, in words", () => {
    expect(() => optInAddOnNames({ [OPT_IN_ADDONS_ENV]: "bim-pack-fence, ../escape" })).toThrow(`${OPT_IN_ADDONS_ENV} lists add-on packages by name, separated by commas. Not a package name: ../escape.`);
  });
});

describe("carriedAddOns", () => {
  it("adds the opt-in add-ons after the first-party ones", () => {
    expect(carriedAddOns(FIRST_PARTY_ADDONS, [addOnPack]).map((p) => p.manifest.id)).toEqual([...FIRST_PARTY_ADDONS.map((p) => p.manifest.id), "optintest"]);
  });

  it("refuses a module whose addOnPack isn't an add-on", () => {
    expect(() => carriedAddOns(FIRST_PARTY_ADDONS, [undefined as never])).toThrow("entry 1 isn't an add-on (its package needs an addOnPack export)");
  });

  it("refuses a first-party add-on", () => {
    const first = FIRST_PARTY_ADDONS[0]!;
    expect(() => carriedAddOns(FIRST_PARTY_ADDONS, [first])).toThrow(`${first.manifest.id} is first-party, and the runner already carries it`);
  });

  it("refuses an id listed twice", () => {
    expect(() => carriedAddOns(FIRST_PARTY_ADDONS, [addOnPack, addOnPack])).toThrow("optintest is listed twice");
  });
});

const script = [
  'import { defineScript } from "@permitzip/bim-script";',
  "export default defineScript({",
  '  kind: "layout",',
  "  reads: { levels: true },",
  "  parameters: {},",
  "  run(ctx) {",
  `    const answer = ctx.read(${JSON.stringify(OPT_IN_READ_ID)});`,
  '    ctx.edit({ type: "create_level", levelId: "L2", name: answer.name, elevationMm: 3000 });',
  "  },",
  "});",
  "",
].join("\n");

function oneLevel(): ModelState {
  const empty: ModelState = { modelId: "runner-opt-in", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const made = executeCommand(empty, { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  if (!made.ok) throw new Error(made.error.message);
  return made.model;
}

/** The model's slice; `pinned` adds the fixture to the add-ons it pins (the first-party ones are always there). */
function slice(pinned: boolean): ModelSlice {
  const base = sliceModel(oneLevel(), { levels: true });
  return { ...base, addOns: [...(base.addOns ?? []), ...(pinned ? [PIN] : [])] };
}

describe("opt-in add-ons through the runner", () => {
  beforeAll(() => installFirstPartyAddOns());
  const carrying = new LocalScriptRunner({ repoRoot: REPO_ROOT, limits: LIMITS, optInAddOns: [FIXTURE] });
  const plain = new LocalScriptRunner({ repoRoot: REPO_ROOT, limits: LIMITS, optInAddOns: [] });
  const run = (runner: LocalScriptRunner, pinned: boolean): Promise<ScriptRunResult> => runner.run({ source: script, scriptHash: "sha256:runner-opt-in", values: {}, slice: slice(pinned) });

  it("a model that pins the carried add-on reads from it", async () => {
    const result = await run(carrying, true);
    expect(result).toMatchObject({ ok: true, output: { kind: "edits", steps: 1 } });
    const made = result.ok ? (result.output as { batches: { commands: { name: string }[] }[] }).batches[0]?.commands[0]?.name : "";
    expect(made).toBe(OPT_IN_ANSWER);
  }, 120_000);

  it("a model that doesn't pin it doesn't get it, though the runner carries it", async () => {
    const result = await run(carrying, false);
    expect(result).toMatchObject({ ok: false, code: "script_error" });
    expect(!result.ok && result.message).toContain(`No add-on read "${OPT_IN_READ_ID}"`);
  }, 120_000);

  it("a runner built without the list refuses a model that pins it", async () => {
    const result = await run(plain, true);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain("optintest 0.1.0 (this script machine doesn't carry it)");
  }, 120_000);
});
