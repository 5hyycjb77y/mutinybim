import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalJson, DEFAULT_SETTINGS, savedSliderStatus, type Command, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { showcaseSavedSliderSheet } from "../../bim-first-party/src/seed/showcase-saved-slider";
import { InMemoryBranchHost } from "@permitzip/bim-sync";
import { modelFileText, parseModelFile, ModelFileError } from "./model-file";

async function main() {
  assert.equal(process.env.GITHUB_REF, "refs/heads/codex/1719-file-proof");
  installFirstPartyAddOns();
  const phase = process.argv[2];
  const file = process.env.RUNNER_TEMP + "/slider.model.json";
  const childId = "showcase-slider-shuttle";
  const empty: ModelState = { modelId: "slider", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const check = (m: ModelState, pose: string) => {
    const s = savedSliderStatus(m, childId);
    assert.equal(s.state, "aligned");
    assert.equal(s.attachment.parked, pose);
    assert.equal(s.attachment.parent.partId, "showcase-slider-guide");
    assert.equal(s.attachment.to.travelMm, 2000);
  };
  const initial = phase === "seed" ? empty : parseModelFile(readFileSync(file, "utf8"), file);
  if (phase !== "seed") {
    assert.equal(canonicalJson(initial), readFileSync(file+".canonical","utf8"));
    check(initial, phase === "park" ? "Home" : "Transfer");
    assert.throws(() => parseModelFile(readFileSync(file,"utf8").slice(0,-10), file), ModelFileError);
  }
  const host = await InMemoryBranchHost.start(initial);
  const head = () => host.main.store.head();
  assert.equal(canonicalJson(await head()), canonicalJson(initial));
  async function submit(command: Command) {
    const baseRevision = (await head()).revision;
    const result = await host.main.sequencer.submit({ command, baseRevision, idempotencyKey: phase+"-"+baseRevision, actor: { id:"fixture", name:"Fixture", kind:"human" } });
    if (result.status !== "committed") throw Error(JSON.stringify(result));
    assert.equal(result.revision, baseRevision + 1);
  }
  if (phase === "seed") {
    await submit({ type:"create_level", levelId:"L1", name:"Level 1", elevationMm:0 });
    for (const c of showcaseSavedSliderSheet()) if (c.type === "place_part" || c.type === "set_straight_slider") await submit(c);
  } else if (phase === "park") {
    await submit({ type:"park_straight_slider", childId, at:"Transfer" });
  } else {
    assert.equal(phase, "read");
    assert.equal(modelFileText(initial),readFileSync(file,"utf8"));
  }
  const final = await head();
  check(final, phase === "seed" ? "Home" : "Transfer");
  if (phase !== "read") {
    writeFileSync(file, modelFileText(final));
    writeFileSync(file+".canonical",canonicalJson(final));
  }
  console.log("Verified",phase,final.revision,process.pid);
}
main().catch(e => { console.error(e); process.exitCode = 1; });
