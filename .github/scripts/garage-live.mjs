// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "garage-live", version: "1.0.0" });
const model = { model_id: "showcase-demo" };
const ref = "bim_script_reference";
async function call(name, args = {}) {
  const reply = await client.callTool({ name, arguments: args }, undefined, { timeout: 120000 });
  const text = reply.content[0]?.text ?? "";
  assert(!reply.isError, name + " " + text.slice(0, 600));
  return JSON.parse(text);
}

try {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ["packages/bim-mcp/bin/mutinybim-mcp.mjs", "--model-server", "ws://127.0.0.1:3197/sync",
      "--model", model.model_id, "--read-only", "--approve", "ask"],
    stderr: "inherit",
  }));
  const { tools } = await client.listTools();
  for (const name of [ref, "bim_model_summary", "bim_check_output", "bim_run_script"])
    assert(tools.some(tool => tool.name === name), name);
  const guide = await call(ref);
  assert.equal(guide.script_machine.ready, true);
  const before = await call("bim_model_summary", model);
  assert.equal(before.modelId, model.model_id);
  assert(Number.isInteger(before.revision));
  console.log("Connected", before.modelId, before.revision, before.current_branch);
  const misses = [];
  for (const search of ["checkSectionalDuct", "sectional door", "The Garage", "OH-1", "A-109", "high lift", "panel travel", "duct collision"]) {
    const found = JSON.stringify(await call(ref, { search })).includes("workcells.checkSectionalDuct");
    console.log("Discovery", search, found);
    if (!found) misses.push(search);
  }
  const { source } = await call(ref, { example: "the-garage" });
  assert.equal(source, await readFile("packages/bim-script/examples/the-garage.ts", "utf8"));
  const args = { ...model, script: { source, reads: { all: true } } };
  const checked = await call("bim_check_output", args);
  console.log("Check", checked.status, checked.findings);
  assert.equal(checked.status, "ok");
  const result = await call("bim_run_script", args);
  console.log("Preview", JSON.stringify(result).slice(0, 3800));
  assert.equal(result.status, "reported");
  assert(!result.apply_with);
  const [original, raised] = result.report.map(r => r.value);
  assert.equal(original.state, "blocked");
  assert.equal(original.contact.panel, "S6 panel");
  assert.equal(original.hypotheticalRaiseMm, 0);
  assert.equal(raised.state, "separated");
  assert.equal(raised.hypotheticalRaiseMm, 300);
  assert.equal(raised.envelope.continuous, true);
  assert.equal(raised.envelope.verticalGapLowerBoundMm, 86);
  assert.equal(raised.phasesChecked, 14);
  assert.deepEqual(raised.unresolvedPhases, []);
  for (const r of [original, raised]) {
    assert.equal(r.doorId, "showcase-ohdoor-door");
    assert.equal(r.ductId, "showcase-ohdoor-duct-s1");
    assert.equal(r.revision, before.revision);
  }
  const after = await call("bim_model_summary", model);
  assert.equal(after.modelId, before.modelId);
  assert.equal(after.revision, before.revision);
  assert.deepEqual(after.current_branch, before.current_branch);
  console.log("Unchanged after report", after.modelId, after.revision);
  assert.deepEqual(misses, []);
} finally {
  await client.close();
}
