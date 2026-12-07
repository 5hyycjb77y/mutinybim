/**
 * SPDX-License-Identifier: Apache-2.0
 *
 * Capture Station 9's d03 / d01 case from the real heavy chain, with whatever engine this checkout has.
 *
 *   node --no-warnings node_modules/tsx/dist/cli.mjs packages/bim-kernel/__tests__/versioning-fixtures/station9-d03/capture.mts \
 *     <model.json> <chain.json> (--write-branch <branch.json> | --try-branch <branch.json>)
 *
 * 1. Runs chain steps 01-08 (benchmarks/station-9/heavy/chain/steps, first pass only, as run-chain.mts does), then
 *    step 09 as one script run, and keeps the commands step 09 emitted for the runs d15, d03 and d01 (verbatim).
 * 2. Writes <model.json>, the minimal model: the chain's five level records (an element's partition names the storey
 *    it is on), then the d15 and d03 commands replayed here in the chain's order. d15 is d03's trunk (d03 is a branch
 *    of d15-s1); nothing else is in it.
 * 3. --write-branch: writes this engine's d01 route_run to <branch.json>, as a one-command list.
 *    --try-branch: reads that list. Either way the commands are run on the minimal model and the result recorded.
 * 4. Writes <chain.json>: the checkout's commit, the chain's counts, the commands kept, step 09's own refusal of d01
 *    (if any), the branch result on the minimal model, and the chain's records for the levels, the system, d15, d03
 *    and d01 after step 09, to check the minimal model against.
 *
 * The chain folder must be at benchmarks/station-9/heavy/chain. On an engine older than the benchmark (43d4e911),
 * copy benchmarks/station-9/heavy and benchmarks/station-9/model in from a newer checkout first; see README.md.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, executeCommand, withUpgradePolicy } from "@permitzip/bim-kernel";
import { checkScriptOutput, resolveValues, runScript, sliceModel } from "@permitzip/bim-script";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");
const CHAIN = join(ROOT, "benchmarks", "station-9", "heavy", "chain");
const { serverProtocol } = await import(join(ROOT, "packages", "bim-sync", "src", "protocol-version.ts"));
const [modelFile, chainFile, mode, branchFile] = process.argv.slice(2);
if (!modelFile || !chainFile || !branchFile || (mode !== "--write-branch" && mode !== "--try-branch")) {
  console.error("usage: capture.mts <model.json> <chain.json> (--write-branch | --try-branch) <branch.json>");
  process.exit(3);
}

const RUN = "s9mx-duct-m31-v1-";
const D15 = `${RUN}d15`, D03 = `${RUN}d03`, D01 = `${RUN}d01`;
const STEPS = ["01-station9b.ts", "02-opening-hosts-b.ts", "03-structure.ts", "04-electrical.ts", "05-neon-mep-stageb.ts", "06-civil-b.ts", "07-sprinklers-b.ts", "08-plumbing-b.ts"];

installFirstPartyAddOns();
// As run-chain.mts: load each step as ESM with its kit import pointed at this runner's own copy of the kit.
const KIT_URL = JSON.stringify(import.meta.resolve("@permitzip/bim-script"));
async function load(source: string): Promise<any> {
  const js = stripTypeScriptTypes(source).replace(/(["'])@permitzip\/bim-script\1/g, KIT_URL);
  return (await import("data:text/javascript;base64," + Buffer.from(js, "utf8").toString("base64"))).default;
}
const FEATURES: readonly string[] = serverProtocol().features;
const features = new Set(FEATURES);
// The context checkScriptOutput gives a script's edits (bim-script check.ts).
const CTX = { actorId: "script-runner", actor: { id: "script-runner", name: "Script", kind: "human" as const } };
const underPolicy = <T>(work: () => T): T => withUpgradePolicy((f: string) => features.has(f), work);

async function runStep(model: any, file: string): Promise<{ output: any; after: any }> {
  const source = readFileSync(join(CHAIN, "steps", file), "utf8");
  const def = await load(source);
  const slice = sliceModel(model, def.manifest.reads, [], FEATURES);
  const output: any = await runScript(def, { slice, values: resolveValues(def.manifest, {}), scriptHash: createHash("sha256").update(source).digest("hex") });
  let after = model;
  const check: any = checkScriptOutput(model, output, { features: FEATURES, pictures: false, onAfterEdits: (m: any) => { after = m; } });
  if (!check.ok) throw new Error(`${file} refused: ${JSON.stringify(check).slice(0, 300)}`);
  return { output, after };
}

let model: any = { modelId: "station9", revision: 0, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
for (const file of STEPS) model = (await runStep(model, file)).after;
const after08 = model;
const { output: out09, after: after09 } = await runStep(after08, "09-mep-systems-b.ts");

const commands: any[] = out09.batches.flatMap((b: any) => b.commands);
const ofRun = (run: string) => (c: any) =>
  (c.type === "route_run" && (c.idPrefix === run || String(c.idPrefix).startsWith(`${run}-L`))) ||
  (c.type === "set_element_values" && c.elementIds.length > 0 && c.elementIds.every((id: string) => id.startsWith(`${run}-`)));
const kept = { d15: commands.filter(ofRun(D15)), d03: commands.filter(ofRun(D03)), d01: commands.filter(ofRun(D01)) };
const firstIndex = { d15: commands.findIndex(ofRun(D15)), d03: commands.findIndex(ofRun(D03)), d01: commands.findIndex(ofRun(D01)) };
const d03Route = kept.d03.find((c: any) => c.type === "route_run");
const levels = Object.fromEntries(Object.entries(after08.elements).filter(([, e]: [string, any]) => e.kind === "level"));
if (!d03Route || !levels[d03Route.levelId]) throw new Error("step 09 routed no d03, or its level is missing");

// The minimal model: the levels, then the d15 and d03 commands, replayed in the chain's order.
const minimal = underPolicy(() => {
  let m: any = { modelId: "station9-d03", revision: 0, elements: levels, connections: [], settings: DEFAULT_SETTINGS };
  for (const c of [...kept.d15, ...kept.d03]) {
    const r = executeCommand(m, c, CTX);
    if (!r.ok) throw new Error(`replay ${c.type} ${c.idPrefix ?? ""}: ${r.error.message}`);
    m = r.model;
  }
  return m;
});

if (mode === "--write-branch") writeFileSync(branchFile, JSON.stringify(kept.d01.filter((c: any) => c.type === "route_run"), null, 1) + "\n");
const branch: any[] = JSON.parse(readFileSync(branchFile, "utf8"));
const tried = underPolicy(() => {
  let m = minimal;
  for (const c of branch) {
    const r = executeCommand(m, c, CTX);
    if (!r.ok) return { ok: false, code: r.error.code, message: r.error.message };
    m = r.model;
  }
  const tap: any = Object.values(m.elements).find((e: any) => e.kind === "run_fitting" && e.host && String(e.id).startsWith(`${D01}-`));
  return { ok: true, tap: tap ? { id: tap.id, host: tap.host, position: tap.position } : null };
});

const systemId = d03Route.system.id;
const records = (m: any) => Object.fromEntries(Object.entries(m.elements)
  .filter(([id]) => id === systemId || id in levels || [D15, D03, D01].some((r) => id.startsWith(`${r}-`)))
  .sort(([a], [b]) => (a < b ? -1 : 1)));
const report = (out09.report ?? []).find((r: any) => String(r.label).startsWith("Station 9 B mechanical"))?.value;

writeFileSync(modelFile, JSON.stringify(minimal, null, 1) + "\n");
writeFileSync(chainFile, JSON.stringify({
  checkout: execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(),
  chain: {
    steps: [...STEPS, "09-mep-systems-b.ts"],
    elementsAfter08: Object.keys(after08.elements).length,
    elementsAfter09: Object.keys(after09.elements).length,
    step09Commands: commands.length,
    firstCommandIndex: firstIndex,
    step09HeldNamingD01: (report?.held ?? []).filter((h: any) => String(h.id).startsWith(D01)),
  },
  commands: kept,
  branchOnMinimal: tried,
  chainAfter09: records(after09),
}, null, 1) + "\n");
console.log(`after 08: ${Object.keys(after08.elements).length} elements; after 09: ${Object.keys(after09.elements).length}; step 09 commands: ${commands.length}`);
console.log(`kept d15 ${kept.d15.length}, d03 ${kept.d03.length}, d01 ${kept.d01.length}; minimal model ${Object.keys(minimal.elements).length} elements`);
console.log(`branch on the minimal model: ${tried.ok ? "ok" : `${tried.code}: ${tried.message}`}`);
