/**
 * SPDX-License-Identifier: Apache-2.0
 *
 * Station 9 benchmark runner. Checks MutinyBIM's outputs against the input model and against printed
 * schedule values (answers.json), and reports per check.
 *
 *   node node_modules/tsx/dist/cli.mjs benchmarks/station-9/run.mts [--tier fast|heavy|all] [--json <out.json>]
 *   node node_modules/tsx/dist/cli.mjs benchmarks/station-9/run.mts --output <envelope.json>
 *
 * --output checks an envelope result someone else produced (the s9-envelope format: kinds, boundaries, audit)
 * against the model, instead of running the engine. That is the gate a made-up result can't pass.
 *
 * Exit codes: 0 every check passed or failed as recorded; 1 a check failed that should pass;
 * 2 a recorded known gap now passes (close it in answers.json); 3 setup error (export missing, sha mismatch,
 * engine threw).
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

// --- Checks ----------------------------------------------------------------------------------------------------
type Verdict = [boolean, string];
const near = (a: number, b: number, t: number) => Math.abs(a - b) <= t;

function bay(env: any) {
  const n = A["bay.space"].value.number;
  return (env.boundaries?.spaces ?? []).find((s: any) => String(s.spaceNumber) === n);
}
function bayDoorIdsInExterior(env: any): Map<string, string> {
  const doorsByMark = new Map<string, string>(); // element id -> mark
  for (const d of A["bay.doors"].value) {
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
      const okSha = sha === answersDoc.export.sha256;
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
      const noFloor = spaces.filter((s) => !(s.surfaces ?? []).some((su: any) => String(su.category ?? "").startsWith("floor")));
      return [spaces.length > 0 && noFloor.length === 0, `${noFloor.length} of ${spaces.length} spaces have no floor`];
    },
    "cross.openings": () => {
      const subs = spaces.flatMap((s) => (s.surfaces ?? []).flatMap((su: any) => (su.subSurfaces ?? []).map((x: any) => x.elementId)));
      const unknown = subs.filter((i: string) => byId[i]?.kind !== "opening");
      return [subs.length > 0 && unknown.length === 0, `${unknown.length} of ${subs.length} sub-surface ids are not openings in the model`];
    },
    "cross.issues": () => {
      const issues = (env.audit?.openingGeometryIssues ?? []).map((x: any) => x.elementId);
      const unknown = issues.filter((i: string) => !byId[i]);
      return [spaces.length > 0 && unknown.length === 0, `${unknown.length} of ${issues.length} issue ids are not in the model`];
    },
    "bay.watertight": () => {
      const b = bay(env);
      if (!b) return [false, "bay space not in the result"];
      const cats = new Set<string>((b.surfaces ?? []).map((s: any) => String(s.category)));
      const floor = [...cats].some((c) => c.startsWith("floor"));
      const top = cats.has("roof") || [...cats].some((c) => c.startsWith("ceiling"));
      const ok = b.watertight === true && Math.abs(b.closureFluxM2 ?? 1) <= tol.closureFluxM2 && floor && top;
      return [ok, `watertight ${b.watertight}, closure ${Number(b.closureFluxM2).toExponential(1)} m2, floor ${floor}, roof ${top}, floor area ${Number(b.floorAreaM2).toFixed(1)} m2`];
    },
    "bay.door-sizes": () => {
      const bad: string[] = [];
      for (const d of A["bay.doors"].value) {
        const el = els.find((e) => e.kind === "opening" && e.mark === d.mark);
        if (!el || el.width !== d.widthMm || el.height !== d.heightMm) bad.push(d.mark);
      }
      return [bad.length === 0, bad.length ? `wrong or missing: ${bad.join(", ")}` : `5 of 5 at ${A["bay.doors"].value[0].widthMm} x ${A["bay.doors"].value[0].heightMm} mm`];
    },
    "bay.doors-in-envelope": () => {
      const f = bayDoorIdsInExterior(env);
      return [f.size === 5, `${f.size} of 5 bay doors on the bay's exterior wall faces (${[...f.values()].sort().join(", ") || "none"})`];
    },
    "bay.net-wall-area": () => {
      const b = bay(env);
      if (!b) return [false, "bay space not in the result"];
      const doorM2 = A["bay.doors"].value.reduce((s: number, d: any) => s + (d.widthMm * d.heightMm) / 1e6, 0);
      const want = b.exteriorWallGrossAreaM2 - doorM2;
      return [near(b.exteriorWallNetAreaM2, want, tol.areaM2),
        `net ${Number(b.exteriorWallNetAreaM2).toFixed(2)} m2; gross ${Number(b.exteriorWallGrossAreaM2).toFixed(2)} less five doors ${doorM2.toFixed(2)} = ${want.toFixed(2)} m2`];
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
    env = JSON.parse(readFileSync(outputFile, "utf8"));
  } else if (wanted.some((c) => c.tier === "fast")) {
    try {
      ({ envelope: env, erv } = await runEngine());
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
    let ok: boolean, detail: string;
    try { [ok, detail] = fn(); } catch (e) { ok = false; detail = `threw: ${(e as Error).message}`; }
    const outcome: Outcome = c.expected === "fail" ? (ok ? "XPASS" : "XFAIL") : ok ? "PASS" : "FAIL";
    if (c.expected === "fail") detail += ` | known gap: ${c.knownGap?.issue ?? "issue not filed yet"}${c.knownGap?.related ? `, see ${c.knownGap.related}` : ""}`;
    results.push({ id: c.id, outcome, detail, ms: Math.round(performance.now() - s) });
  }

  const color = process.stdout.isTTY;
  const paint = (o: Outcome) => !color ? o : o === "PASS" || o === "XFAIL" ? `\x1b[32m${o}\x1b[0m` : o === "FAIL" || o === "XPASS" ? `\x1b[31m${o}\x1b[0m` : `\x1b[33m${o}\x1b[0m`;
  console.log(`\nStation 9 benchmark, tier ${outputFile ? `fast (checking ${outputFile})` : tier}; export ${sha.slice(0, 12)}, ${els.length} elements\n`);
  for (const r of results) console.log(`  ${paint(r.outcome).padEnd(color ? 14 : 5)} ${r.id.padEnd(24)} ${r.detail}`);
  const count = (o: Outcome) => results.filter((r) => r.outcome === o).length;
  const totalMs = Math.round(performance.now() - t0);
  console.log(`\n  ${count("PASS")} pass, ${count("XFAIL")} known gaps, ${count("FAIL")} fail, ${count("XPASS")} gaps now passing, ${count("SKIP")} skipped, ${count("TODO")} planned; engine ${engineMs} ms, total ${totalMs} ms\n`);
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ export: sha, tier, outputFile: outputFile ?? null, engineMs, totalMs, results }, null, 2));
  process.exit(count("FAIL") ? 1 : count("XPASS") ? 2 : 0);
}

main().catch((e) => fail(String((e as Error).stack ?? e)));
