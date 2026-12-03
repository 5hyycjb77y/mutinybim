/**
 * SPDX-License-Identifier: Apache-2.0
 *
 * Heavy tier: rebuild Station 9 from its public chain steps, the way a person runs scripts in the editor (each
 * step sees the model the last one left), then run every step a second time on the result. A step that edits
 * its own output on the second pass is not idempotent. Compares the result with expected.json.
 *
 *   node node_modules/tsx/dist/cli.mjs benchmarks/station-9/heavy/chain/run-chain.mts <out-dir> [step.ts ...]
 *
 * With no steps given it runs STEPS.txt. Writes <out-dir>/chain-model.json and chain-steps.json.
 * Exit codes: 0 matches expected.json; 1 differs; 3 setup error or a step was refused on its first pass.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS } from "@permitzip/bim-kernel";
import { checkScriptOutput, resolveValues, runScript, sliceModel } from "@permitzip/bim-script";
import { serverProtocol } from "../../../../packages/bim-sync/src/protocol-version.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const [outDir, ...given] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: run-chain.mts <out-dir> [step.ts ...]");
  process.exit(3);
}
const steps = given.length
  ? given.map((s) => resolve(s))
  : readFileSync(join(HERE, "STEPS.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => join(HERE, l));
const expected = JSON.parse(readFileSync(join(HERE, "expected.json"), "utf8"));

installFirstPartyAddOns();
const FEATURES = serverProtocol().features;
let model: any = { modelId: "station9", revision: 0, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
const log: any[] = [];
const t0 = performance.now();

for (const [pass, file] of [...steps.map((f) => [1, f] as const), ...steps.map((f) => [2, f] as const)]) {
  const source = readFileSync(file, "utf8");
  const def = (await import(pathToFileURL(file).href)).default;
  if (!def?.manifest) {
    console.error(`SETUP ERROR: ${basename(file)} is not a defineScript(...) default export`);
    process.exit(3);
  }
  const slice = sliceModel(model, def.manifest.reads, [], FEATURES);
  const values = resolveValues(def.manifest, {});
  const output: any = await runScript(def, { slice, values, scriptHash: createHash("sha256").update(source).digest("hex") });
  let after = model;
  const check: any = checkScriptOutput(model, output, { features: FEATURES, pictures: false, onAfterEdits: (m: any) => { after = m; } });
  if (!check.ok) {
    const why = JSON.stringify(check).slice(0, 300);
    if (pass === 1) {
      console.error(`SETUP ERROR: ${basename(file)} refused on its first pass: ${why}`);
      process.exit(3);
    }
    log.push({ pass, step: basename(file), refused: why });
    console.log(`[pass 2] ${basename(file)}: REFUSED on its own output`);
    continue;
  }
  model = after;
  const edits = output.steps ?? 0;
  log.push({ pass, step: basename(file), edits });
  console.log(`${pass === 2 ? "[pass 2] " : ""}${basename(file)}: ${edits} edits, ${Object.keys(model.elements).length} elements`);
}

mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(model) + "\n";
writeFileSync(join(outDir, "chain-model.json"), text);
writeFileSync(join(outDir, "chain-steps.json"), JSON.stringify(log, null, 2) + "\n");
const kinds: Record<string, number> = {};
for (const el of Object.values(model.elements) as any[]) kinds[el.kind] = (kinds[el.kind] ?? 0) + 1;
const got = {
  elements: Object.keys(model.elements).length,
  kinds: Object.fromEntries(Object.entries(kinds).sort()),
  pass2Edits: log.filter((s) => s.pass === 2).reduce((a, s) => a + (s.edits ?? 0), 0),
  pass2Refused: log.filter((s) => s.pass === 2 && s.refused).length,
  sha256: createHash("sha256").update(text).digest("hex"),
};

// Every element the steps built must exist, with the same kind, in the public export (later steps refine them).
let missing = 0;
try {
  const { gunzipSync } = await import("node:zlib");
  const pub = JSON.parse(gunzipSync(readFileSync(join(HERE, "..", "..", "model", "station9-c44-public.json.gz"))).toString("utf8"));
  const later = new Set(Object.keys(expected.removedLater ?? {}));
  for (const [id, el] of Object.entries(model.elements) as any[]) if (!later.has(id) && pub.elements[id]?.kind !== el.kind) missing++;
} catch (e) {
  console.error(`SETUP ERROR: cannot read the public export: ${(e as Error).message}`);
  process.exit(3);
}

const want = given.length ? null : expected;
const rows: [string, boolean, string][] = want
  ? [
      ["elements", got.elements === want.elements, `${got.elements} (expected ${want.elements})`],
      ["kinds", JSON.stringify(got.kinds) === JSON.stringify(want.kinds), JSON.stringify(got.kinds)],
      ["second pass", got.pass2Edits === 0 && got.pass2Refused === 0, `${got.pass2Edits} edits, ${got.pass2Refused} refused`],
      ["in public export", missing === 0, `${missing} built elements missing or of another kind (${Object.keys(expected.removedLater ?? {}).length} removed by later steps, allowed)`],
      ["model sha256", got.sha256 === want.sha256, `${got.sha256.slice(0, 16)} (expected ${String(want.sha256).slice(0, 16)})`],
    ]
  : [["in public export", missing === 0, `${missing} built elements missing or of another kind in the export (${(expected.removedLater ? Object.keys(expected.removedLater).length : 0)} removed by later steps, allowed)`]];
console.log(`\nStation 9 heavy tier, chain rebuild (${steps.length} steps, ${Math.round(performance.now() - t0)} ms)\n`);
for (const [name, ok, detail] of rows) console.log(`  ${ok ? "PASS" : "FAIL"}  ${name.padEnd(18)} ${detail}`);
console.log("");
process.exit(rows.every((r) => r[1]) ? 0 : 1);
