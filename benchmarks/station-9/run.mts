/**
 * SPDX-License-Identifier: Apache-2.0
 *
 * Station 9 benchmark runner. Checks MutinyBIM's outputs against the input model and against printed
 * schedule values (answers.json), and reports per check.
 *
 *   node node_modules/tsx/dist/cli.mjs benchmarks/station-9/run.mts [--tier fast|all] [--json <out.json>] [--ci]
 *   node node_modules/tsx/dist/cli.mjs benchmarks/station-9/run.mts --output <envelope.json>
 *   node node_modules/tsx/dist/cli.mjs benchmarks/station-9/run.mts --write-output <envelope.json>
 *
 * --output checks an envelope result someone else produced (kinds, boundaries.spaces, audit.openingGeometryIssues)
 * against the model, instead of running the engine. The file must carry all three sections with the engine's
 * types and surface categories, or the run fails before any check. --write-output saves the engine's own result
 * in that format. --ci prints check ids, outcomes and totals only (no marks or values).
 *
 * Exit codes: 0 every check passed or failed as recorded; 1 a check failed that should pass, or an --output file
 * is malformed; 2 a recorded known gap now passes (close it in answers.json); 3 setup error (export missing, sha
 * mismatch, unknown tier, no check executed, engine threw).
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { SITE_LOCATION_FEATURE, type ModelState } from "@permitzip/bim-kernel";
import { PackSet, bindModelPacks } from "@permitzip/bim-pack";
import { MECHANICAL_PACK } from "@permitzip/bim-pack-mechanical";
import { building, defineScript, mechanical, runScript, sliceModel } from "@permitzip/bim-script";

const HERE = dirname(fileURLToPath(import.meta.url));
type Outcome = "PASS" | "FAIL" | "XFAIL" | "XPASS" | "SKIP" | "TODO";
interface Check {
  id: string;
  tier: "fast" | "heavy";
  title: string;
  expected?: "fail";
  status?: "planned" | "documented" | "runnable";
  path?: string;
  basis?: string;
  knownGap?: { issue: string | null; related?: string };
  note?: string;
}
interface Result { id: string; outcome: Outcome; detail: string; ms?: number }

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function fail(msg: string): never {
  console.error(`SETUP ERROR: ${msg}`);
  process.exit(3);
}

const answersDoc = JSON.parse(readFileSync(join(HERE, "answers.json"), "utf8"));
const A = answersDoc.answers;
const tol = answersDoc.tolerances;
const tier = arg("--tier") ?? "fast";
const outputFile = arg("--output");
const jsonOut = arg("--json");
const writeOutput = arg("--write-output");
const ci = process.argv.includes("--ci");
if (!["fast", "heavy", "all"].includes(tier)) fail(`unknown --tier "${tier}" (fast, heavy or all)`);
const t0 = performance.now();

// --- Load and verify the export -------------------------------------------------------------------------------
const gz = (() => {
  try {
    return readFileSync(join(HERE, answersDoc.export.file));
  } catch {
    return fail(`export not found: ${answersDoc.export.file}`);
  }
})();
const sha = createHash("sha256").update(gz).digest("hex");
if (sha !== answersDoc.export.sha256) fail(`export sha256 ${sha.slice(0, 12)} is not the one answers.json was written for (${String(answersDoc.export.sha256).slice(0, 12)})`);
const model = JSON.parse(gunzipSync(gz).toString("utf8")) as ModelState;
const els = Object.values(model.elements) as any[];
const byId = model.elements as Record<string, any>;
const kinds: Record<string, number> = {};
for (const e of els) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;

// --- Produce (or read) the envelope result and the ERV ops ------------------------------------------------------
const ervParts = (["ERV-1", "ERV-2"] as const).map((mark) => ({
  mark,
  el: els.find((e) => e.kind === "part" && e.mark === mark),
  ans: A[`erv.${mark}`].value,
}));

async function runEngine() {
  const packs = PackSet.create([MECHANICAL_PACK]);
  bindModelPacks(model.modelId, packs);
  // Results leave the script through this closure: ctx.report drops large values.
  const got: Record<string, any> = {};
  const script = defineScript({
    kind: "layout",
    reads: { levels: true, kinds: Object.keys(kinds) as any, calc: ["mech.psychrometric_erv"] },
    parameters: {},
    run(ctx) {
      got.boundaries = building.spaceBoundaries(ctx);
      got.audit = building.envelopeAudit(ctx);
      ctx.report("spaces", (got.boundaries?.spaces ?? []).length);
      for (const p of ervParts) {
        // Only once the answers carry the schedule's effectiveness and temperatures (pending a read of M7.1).
        if (![p.ans.outdoorC, p.ans.sensiblePct, p.ans.latentPct].every((x) => Number.isFinite(x))) continue;
        const r = mechanical.psychrometrics(ctx, {
          op: "erv",
          // Outdoor at the schedule's -40 C; RH does not move the sensible leaving dry bulb.
          outdoor: { dryBulb: p.ans.outdoorC, relativeHumidityPct: 70 },
          // Exhaust: a 21 C / 30 % RH room. Design input, not from the schedule.
          exhaust: { dryBulb: 21, relativeHumidityPct: 30 },
          airflow: Number(p.el?.values?.outdoor_cfm ?? p.ans.outdoorCfm),
          sensibleEffectiveness: p.ans.sensiblePct / 100,
          latentEffectiveness: p.ans.latentPct / 100,
        });
        got[`erv:${p.mark}`] = { ok: r.ok, values: r.values, issues: r.issues };
      }
    },
  });
  const out: any = await runScript(script, {
    slice: sliceModel(model, script.manifest.reads, [], [SITE_LOCATION_FEATURE]),
    values: {},
    scriptHash: "station-9-benchmark",
    packs,
  });
  if (out.kind !== "edits") fail(`engine script did not run: ${out.kind} ${JSON.stringify(out.issues ?? out.error ?? "").slice(0, 300)}`);
  return {
    envelope: { kinds, boundaries: got.boundaries, audit: got.audit },
    erv: Object.fromEntries(ervParts.map((p) => [p.mark, got[`erv:${p.mark}`]])),
  };
}

// --- Evidence the checks rely on: complete before any coverage is reported --------------------------------------
const doorCount: number = A["bay.doors"].count;
const doorRows: any[] = A["bay.doors"].value ?? [];
const doorProblems = [
  ...(Number.isInteger(doorCount) && doorCount > 0 ? [] : ["answers.json bay.doors has no count"]),
  ...(doorRows.length === doorCount ? [] : [`${doorRows.length} door rows for ${doorCount} doors`]),
  ...(new Set(doorRows.map((d) => d.mark)).size === doorRows.length ? [] : ["door marks repeat"]),
  ...(doorRows.every((d) => Number(d.widthMm) > 0 && Number(d.heightMm) > 0) ? [] : ["a door row has no size"]),
];
const grossAnchor: number = A["bay.exteriorWallGross"]?.value?.m2;

// --- An --output file must be a whole result of the engine's shape --------------------------------------------
const CATEGORIES = new Set(["exterior_wall", "interior_wall", "air_wall", "floor_ground", "floor_interior", "floor_exterior", "roof", "ceiling", "shading"]);
function outputProblems(env: any): string[] {
  const p: string[] = [];
  const isStr = (x: unknown) => typeof x === "string" && x.length > 0;
  if (!env || typeof env !== "object") return ["not a JSON object"];
  if (!env.kinds || typeof env.kinds !== "object" || !Object.values(env.kinds).every((n) => Number.isInteger(n))) p.push("kinds missing or not counts");
  const spaces = env.boundaries?.spaces;
  if (!Array.isArray(spaces) || spaces.length === 0) p.push("boundaries.spaces missing or empty");
  if (!Array.isArray(env.audit?.openingGeometryIssues)) p.push("audit.openingGeometryIssues missing");
  let badSpace = 0, badCat = 0, badSub = 0, badIssue = 0;
  for (const s of Array.isArray(spaces) ? spaces : []) {
    if (!isStr(s?.spaceId) || !Array.isArray(s?.surfaces)) { badSpace++; continue; }
    for (const su of s.surfaces) {
      if (!CATEGORIES.has(su?.category)) badCat++;
      for (const x of su?.subSurfaces ?? []) if (!isStr(x?.elementId)) badSub++;
    }
  }
  for (const x of Array.isArray(env.audit?.openingGeometryIssues) ? env.audit.openingGeometryIssues : []) if (!isStr(x?.elementId)) badIssue++;
  if (badSpace) p.push(`${badSpace} spaces without an id or surfaces`);
  if (badCat) p.push(`${badCat} surfaces with a category the engine doesn't emit`);
  if (badSub) p.push(`${badSub} sub-surfaces without an element id`);
  if (badIssue) p.push(`${badIssue} issues without an element id`);
  return p;
}

// --- Checks ----------------------------------------------------------------------------------------------------
// [ok, detail, invalid]: invalid means the evidence is incomplete, which fails even a check recorded as a known gap.
type Verdict = [boolean, string] | [boolean, string, true];
const near = (a: number, b: number, t: number) => Math.abs(a - b) <= t;

function bay(env: any) {
  const n = A["bay.space"].value.number;
  return (env.boundaries?.spaces ?? []).find((s: any) => String(s.spaceNumber) === n);
}
function bayDoorIdsInExterior(env: any): Map<string, string> {
  const doorsByMark = new Map<string, string>(); // element id -> mark
  for (const d of doorRows) {
    const el = els.find((e) => e.kind === "opening" && e.mark === d.mark);
    if (el) doorsByMark.set(el.id, d.mark);
  }
  const found = new Map<string, string>();
  for (const su of bay(env)?.surfaces ?? []) {
    if (su.category !== "exterior_wall") continue;
    for (const x of su.subSurfaces ?? []) if (doorsByMark.has(x.elementId)) found.set(x.elementId, doorsByMark.get(x.elementId)!);
  }
  return found;
}

function makeChecks(env: any, erv: any): Record<string, () => Verdict> {
  const spaces: any[] = env.boundaries?.spaces ?? [];
  return {
    "export.integrity": () => {
      const bad = Object.keys({ ...kinds, ...answersDoc.export.kinds }).filter((k) => kinds[k] !== answersDoc.export.kinds[k]);
      const okSha = sha === answersDoc.export.sha256; // a mismatch already stopped the run (exit 3)
      const okN = els.length === answersDoc.export.elements;
      return [okSha && okN && bad.length === 0,
        `sha ${okSha ? "ok" : "differs"}; ${els.length} elements; ${bad.length} kinds differ`];
    },
    "cross.spaces": () => {
      const modelSpaces = els.filter((e) => e.kind === "space").map((e) => e.id).sort();
      const outSpaces = spaces.map((s) => s.spaceId).sort();
      const kindsDiffer = env.kinds ? Object.keys({ ...kinds, ...env.kinds }).filter((k) => kinds[k] !== env.kinds[k]).length : 0;
      const same = JSON.stringify(modelSpaces) === JSON.stringify(outSpaces);
      return [same && kindsDiffer === 0, `${outSpaces.length} boundary records for ${modelSpaces.length} model spaces; ${kindsDiffer} kind counts differ`];
    },
    "cross.floors": () => {
      const FLOORS = new Set(["floor_ground", "floor_interior", "floor_exterior"]);
      const noFloor = spaces.filter((s) => !(s.surfaces ?? []).some((su: any) => FLOORS.has(su.category)));
      return [spaces.length > 0 && noFloor.length === 0, `${noFloor.length} of ${spaces.length} spaces have no floor`];
    },
    "cross.openings": () => {
      const subs = spaces.flatMap((s) => (s.surfaces ?? []).flatMap((su: any) => (su.subSurfaces ?? []).map((x: any) => x.elementId)));
      const unknown = subs.filter((i: string) => byId[i]?.kind !== "opening");
      return [subs.length > 0 && unknown.length === 0, `${unknown.length} of ${subs.length} sub-surface ids are not openings in the model`];
    },
    "cross.issues": () => {
      const issues = (env.audit?.openingGeometryIssues ?? []).map((x: any) => x.elementId);
      const unknown = issues.filter((i: string) => byId[i]?.kind !== "opening");
      return [spaces.length > 0 && unknown.length === 0, `${unknown.length} of ${issues.length} opening issue ids are not openings in the model`];
    },
    "bay.watertight": () => {
      const b = bay(env);
      if (!b) return [false, "bay space not in the result"];
      const cats = new Set<string>((b.surfaces ?? []).map((s: any) => String(s.category)));
      const floor = ["floor_ground", "floor_interior", "floor_exterior"].some((c) => cats.has(c));
      const top = cats.has("roof") || cats.has("ceiling");
      const ok = b.watertight === true && Math.abs(b.closureFluxM2 ?? 1) <= tol.closureFluxM2 && floor && top;
      return [ok, `watertight ${b.watertight}, closure ${Number(b.closureFluxM2).toExponential(1)} m2, floor ${floor}, roof ${top}, floor area ${Number(b.floorAreaM2).toFixed(1)} m2`];
    },
    "bay.door-sizes": () => {
      if (doorProblems.length) return [false, `answers incomplete: ${doorProblems.join("; ")}`, true];
      const bad: string[] = [];
      for (const d of doorRows) {
        const found = els.filter((e) => e.kind === "opening" && e.mark === d.mark);
        if (found.length !== 1 || found[0].width !== d.widthMm || found[0].height !== d.heightMm) bad.push(d.mark);
      }
      const ok = doorCount - bad.length;
      return [bad.length === 0, bad.length ? `${ok} of ${doorCount}; wrong, missing or repeated: ${bad.join(", ")}` : `${ok} of ${doorCount} distinct marks at their scheduled size`];
    },
    "bay.doors-in-envelope": () => {
      if (doorProblems.length) return [false, `answers incomplete: ${doorProblems.join("; ")}`, true];
      const f = bayDoorIdsInExterior(env);
      return [f.size === doorCount, `${f.size} of ${doorCount} bay doors on the bay's exterior wall faces (${[...f.values()].sort().join(", ") || "none"})`];
    },
    "bay.net-wall-area": () => {
      if (doorProblems.length) return [false, `answers incomplete: ${doorProblems.join("; ")}`, true];
      if (!Number.isFinite(grossAnchor)) return [false, "answers.json has no bay.exteriorWallGross anchor", true];
      const b = bay(env);
      if (!b) return [false, "bay space not in the result"];
      const gross = Number(b.exteriorWallGrossAreaM2);
      if (!near(gross, grossAnchor, tol.areaM2)) return [false, `gross ${gross.toFixed(2)} m2 is not the anchored ${grossAnchor.toFixed(2)} m2`, true];
      const doorM2 = doorRows.reduce((s: number, d: any) => s + (d.widthMm * d.heightMm) / 1e6, 0);
      const want = grossAnchor - doorM2;
      return [near(b.exteriorWallNetAreaM2, want, tol.areaM2),
        `net ${Number(b.exteriorWallNetAreaM2).toFixed(2)} m2; anchored gross ${grossAnchor.toFixed(2)} less ${doorCount} doors ${doorM2.toFixed(2)} = ${want.toFixed(2)} m2`];
    },
    "m7.erv-airflow": () => {
      const bad = ervParts.filter((p) => Number(p.el?.values?.outdoor_cfm) !== p.ans.outdoorCfm).map((p) => p.mark);
      return [bad.length === 0, ervParts.map((p) => `${p.mark} ${p.el?.values?.outdoor_cfm ?? "missing"} cfm (M7.1 ${p.ans.outdoorCfm})`).join("; ")];
    },
    "m7.erv-leaving-air": () => {
      if (!erv) return [false, "no ERV result from the engine"];
      const parts = ervParts.map((p) => {
        const v = erv[p.mark]?.values ?? {};
        const t = Number(v.supply_leaving_dry_bulb_c);
        return { mark: p.mark, t, ok: Number.isFinite(t) && near(t, p.ans.leavingC, tol.ervLeavingC), want: p.ans.leavingC };
      });
      return [parts.every((p) => p.ok), parts.map((p) => `${p.mark} ${Number.isFinite(p.t) ? p.t.toFixed(2) : "none"} C (M7.1 ${p.want} C)`).join("; ")];
    },
  };
}

async function main() {
  const checks: Check[] = answersDoc.checks;
  const wanted = checks.filter((c) => tier === "all" || c.tier === tier || (outputFile && c.tier === "fast"));
  let env: any;
  let erv: any;
  const tE = performance.now();
  if (outputFile) {
    try {
      env = JSON.parse(readFileSync(outputFile, "utf8"));
    } catch (e) {
      fail(`cannot read --output: ${(e as Error).message}`);
    }
    const bad = outputProblems(env);
    if (bad.length) {
      console.log(`\nOUTPUT INVALID (${outputFile}): ${bad.join("; ")}\n`);
      process.exit(1);
    }
  } else if (wanted.some((c) => c.tier === "fast")) {
    try {
      ({ envelope: env, erv } = await runEngine());
      if (writeOutput) writeFileSync(writeOutput, JSON.stringify(env) + "\n");
    } catch (e) {
      fail(`engine threw: ${(e as Error).stack ?? e}`);
    }
  }
  const engineMs = Math.round(performance.now() - tE);
  const impl = env ? makeChecks(env, erv) : {};
  const results: Result[] = [];
  for (const c of wanted) {
    if (c.status === "planned") { results.push({ id: c.id, outcome: "TODO", detail: c.note ?? "planned" }); continue; }
    if (c.tier === "heavy" || c.status === "documented") { results.push({ id: c.id, outcome: "SKIP", detail: `heavy tier, not run here${c.path ? `; run ${c.path}` : ""}. ${c.note ?? ""}`.trim() }); continue; }
    if (outputFile && c.id === "m7.erv-leaving-air") { results.push({ id: c.id, outcome: "SKIP", detail: "needs the engine; --output checks a file" }); continue; }
    const fn = (impl as any)[c.id];
    if (!fn) { results.push({ id: c.id, outcome: "FAIL", detail: "no implementation for this check id" }); continue; }
    const s = performance.now();
    let ok: boolean, detail: string, invalid = false;
    try { [ok, detail, invalid = false] = fn(); } catch (e) { ok = false; detail = `threw: ${(e as Error).message}`; invalid = true; }
    const outcome: Outcome = invalid ? "FAIL" : c.expected === "fail" ? (ok ? "XPASS" : "XFAIL") : ok ? "PASS" : "FAIL";
    if (c.expected === "fail") detail += ` | known gap: ${c.knownGap?.issue ?? "issue not filed yet"}${c.knownGap?.related ? `, see ${c.knownGap.related}` : ""}`;
    results.push({ id: c.id, outcome, detail, ms: Math.round(performance.now() - s) });
  }

  const color = process.stdout.isTTY;
  const paint = (o: Outcome) => !color ? o : o === "PASS" || o === "XFAIL" ? `\x1b[32m${o}\x1b[0m` : o === "FAIL" || o === "XPASS" ? `\x1b[31m${o}\x1b[0m` : `\x1b[33m${o}\x1b[0m`;
  const count = (o: Outcome) => results.filter((r) => r.outcome === o).length;
  const executed = results.filter((r) => ["PASS", "FAIL", "XFAIL", "XPASS"].includes(r.outcome)).length;
  const totalMs = Math.round(performance.now() - t0);
  const totals = `${executed} executed: ${count("PASS")} pass, ${count("XFAIL")} known gaps, ${count("FAIL")} fail, ${count("XPASS")} gaps now passing; ${count("SKIP")} skipped, ${count("TODO")} planned`;
  if (ci) {
    for (const r of results) console.log(`${r.id} ${r.outcome}`);
    console.log(totals);
  } else {
    console.log(`\nStation 9 benchmark, tier ${outputFile ? `fast (checking ${outputFile})` : tier}; export ${sha.slice(0, 12)}, ${els.length} elements\n`);
    for (const r of results) console.log(`  ${paint(r.outcome).padEnd(color ? 14 : 5)} ${r.id.padEnd(24)} ${r.detail}`);
    // The runner's clock starts after Node and its modules have loaded: process start and npm ci are not in "total".
    console.log(`\n  ${totals}; engine ${engineMs} ms, total ${totalMs} ms (after module load)\n`);
  }
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ export: sha, tier, outputFile: outputFile ?? null, engineMs, totalMs, executed,
    results: ci ? results.map(({ id, outcome }) => ({ id, outcome })) : results }, null, 2));
  if (executed === 0) fail(`no check executed for tier ${tier}${tier === "heavy" ? ": the heavy jobs run from heavy/chain and heavy/energyplus" : ""}`);
  process.exit(count("FAIL") ? 1 : count("XPASS") ? 2 : 0);
}

main().catch((e) => fail(String((e as Error).stack ?? e)));
