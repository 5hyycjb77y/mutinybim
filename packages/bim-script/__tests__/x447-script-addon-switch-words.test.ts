/**
 * @jest-environment node
 *
 * #447: a script can't switch an add-on on. Where no host add-on list is
 * registered (the runner child), the kernel refused `set_model_addon` with
 * "isn't installed on this server", which was untrue when the host carried
 * the add-on. The run is still refused, with the kernel's code; the words now
 * say what is so. Where a host registered its list, the kernel's words stand.
 */
import { DEFAULT_SETTINGS, ORGANIZATION_SETUP_FEATURE, executeCommand, installModelSetupHost, modelSetupHostPacks, withUpgradePolicy, type ModelState } from "@permitzip/bim-kernel";
import { defineScript, runScript, scriptRefusalOf, sliceModel, type ModelSlice } from "@permitzip/bim-script";

const PIN = { id: "optintest", version: "0.1.0" };
const switchOn = defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    ctx.edit({ type: "set_model_addon", packId: PIN.id, version: PIN.version, on: true });
  },
});

function oneLevel(): ModelState {
  const empty: ModelState = { modelId: "switch-words", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const made = executeCommand(empty, { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  if (!made.ok) throw new Error(made.error.message);
  return made.model;
}

/** The slice a host sends; `pinned` adds the add-on to the ones the model uses, as the host's slice does when the model pins it. */
function slice(pinned: boolean): ModelSlice {
  const base = sliceModel(oneLevel(), { levels: true }, [], [ORGANIZATION_SETUP_FEATURE]);
  return pinned ? { ...base, addOns: [...(base.addOns ?? []), PIN] } : base;
}

async function refusal(pinned: boolean): Promise<{ message: string; code?: string }> {
  try {
    await withUpgradePolicy(() => true, () => runScript(switchOn, { slice: slice(pinned), values: {}, scriptHash: "sha256:switch-words" }));
  } catch (err) {
    return { message: (err as Error).message, ...(scriptRefusalOf(err) ? { code: scriptRefusalOf(err)?.kernel_code } : {}) };
  }
  throw new Error("the switch wasn't refused");
}

describe("a script that switches an add-on on, with no host add-on list", () => {
  it("runs where no host list is registered, as in the runner child", () => {
    expect(modelSetupHostPacks()).toBeNull();
  });

  it("is refused, saying a script can't switch it on and the model doesn't use it", async () => {
    expect(await refusal(false)).toEqual({
      code: "invalid_value",
      message: "Step 1 (set_model_addon) was refused: a script can't switch an add-on on, and optintest 0.1.0 isn't one of this model's add-ons: a script runs with only the add-ons its model already uses. Switch it on for the model outside the script (Settings › MutinyBIM library › Add-ons), then run the script again",
    });
  });

  it("is refused, saying the model already uses it, when the slice names it", async () => {
    expect(await refusal(true)).toEqual({
      code: "invalid_value",
      message: "Step 1 (set_model_addon) was refused: optintest 0.1.0 is already one of this model's add-ons, and a script can't switch add-ons on, so leave this step out",
    });
  });

  it("keeps the kernel's words where a host registered its list", async () => {
    const undo = installModelSetupHost(() => []);
    try {
      expect((await refusal(false)).message).toBe("Step 1 (set_model_addon) was refused: optintest 0.1.0 isn't installed on this server, so it can't be switched on. Settings › MutinyBIM library › Add-ons lists what is installed");
    } finally {
      undo();
    }
  });
});
