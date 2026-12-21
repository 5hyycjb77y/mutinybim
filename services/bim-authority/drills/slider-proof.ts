import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalJson, DEFAULT_SETTINGS, savedSliderStatus, type Command } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { showcaseSavedSliderSheet } from "../../../packages/bim-first-party/src/seed/showcase-saved-slider";
import { Sequencer } from "@permitzip/bim-sync";
import { PostgresCommitStore, connect } from "../src/pg-store";

async function main() {
  assert.equal(process.env.GITHUB_REPOSITORY,"5hyycjb77y/mutinybim");
  assert.equal(process.env.GITHUB_REF,"refs/heads/codex/1719-pg-proof");
  installFirstPartyAddOns();
  const phase = process.argv[2];
  const modelId = "proof-slider";
  const childId = "showcase-slider-shuttle";
  const proof = process.env.RUNNER_TEMP + "/expected-slider-head.json";
  const sql = connect("postgresql://postgres@127.0.0.1:54895/postgres", 4);
  try {
    if (phase === "seed") {
      const project = randomUUID();
      await sql`insert into public.projects (id, project_number, name) values (${project}, ${modelId}, 'Slider fixture')`;
      await sql`insert into bim.models (id, project_id, revision, lease_generation, settings) values (${modelId}, ${project}, 0, 0, ${sql.json(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)))})`;
    }
    const store = new PostgresCommitStore(sql, { modelId, owner: "proof/" + randomUUID(), ownerMachine:null, leaseTtlMs:30000 });
    const seq = await Sequencer.start(store);
    seq.setUpgradePolicy(() => true);
    async function submit(command: Command) {
      const baseRevision = (await store.head()).revision;
      const result = await seq.submit({command, baseRevision, idempotencyKey:randomUUID(), actor:{kind:"human",name:"Drill",id:"drill-person"},clientSessionId:"drill"});
      if (result.status !== "committed") throw Error(JSON.stringify(result));
      assert.equal(result.revision,baseRevision+1);
    }
    if (phase === "seed") {
      await submit({type:"create_level",levelId:"L1",name:"Level 1",elevationMm:0});
      for (const cmd of showcaseSavedSliderSheet()) if (cmd.type==="place_part" || cmd.type==="set_straight_slider") await submit(cmd);
    } else {
      const current = await store.head();
      assert.equal(canonicalJson(current),readFileSync(proof,"utf8"), "durable head mismatch");
      if (phase === "park") await submit({type:"park_straight_slider",childId,at:"Transfer"});
      else if (phase === "undo") await submit({type:"undo",revision:current.revision});
      else assert.equal(phase,"read");
    }
    const head = await store.head();
    const status=savedSliderStatus(head,childId);
    assert.equal(status.state,"aligned");
    assert.equal(status.attachment.parked,phase==="park"?"Transfer":"Home");
    writeFileSync(proof,canonicalJson(head));
    console.log("Verified",phase,head.revision,status.attachment.parked,process.pid);
    await store.releaseLease();
  } finally { await sql.end(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
