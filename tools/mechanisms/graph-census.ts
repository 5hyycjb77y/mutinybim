// SPDX-License-Identifier: Apache-2.0
/**
 * Replay existing hand-list fixtures through the general graph solver and its
 * independent reader, then print the comparison beside the catalog census.
 * A successful projection only counts for rows whose exact fixture and
 * existing claim are both represented. Analogs and conservative projections
 * are recorded with their limits.
 *
 * Run with `npx tsx tools/mechanisms/graph-census.ts`.
 */
import {
  CAM_CROSSED, JUDGED_3D, MECHANISMS, PAVED_CHAIN, READ_E, READ_S, SPATIAL_COVERED,
  TIER_3D, TIER_C, recount,
} from "./catalog";
import { checkSpatialLoop, spatialLoopFixture } from "../../packages/bim-moves/src/geometry/spatial-loop";
import { loopGraph } from "../../packages/bim-moves/src/geometry/joint-graph-fixtures";
import { solveGraph } from "../../packages/bim-moves/src/geometry/joint-graph";
import { readGraph, type GraphRequest } from "../../packages/bim-moves/src/geometry/joint-graph-witness";
import { paveChain } from "../../packages/bim-moves/src/geometry/pave-chain";
import { checkLiftMove, swingClamp } from "../../packages/bim-moves/src/geometry/lift";
import { checkCrossedMove } from "../../packages/bim-moves/src/geometry/crossed";
import { cardanDrive, CARDAN_DEFAULTS } from "../../packages/bim-moves/src/geometry/crossed-templates";
import { pavedExamples, survey } from "./graph-survey";
import { paveNd } from "../../packages/bim-moves/src/geometry/pave-nd";
import { checkCamMove } from "../../packages/bim-moves/src/geometry/crossed-cam";
import { BARREL_DEFAULTS, barrelCam } from "../../packages/bim-moves/src/geometry/crossed-cam-templates";
import { paveNdFixture, type PaveNdExample } from "../../packages/bim-moves/src/geometry/pave-nd-templates";
import { paveTier } from "../../packages/bim-moves/src/geometry/tier-pave";
import { TIER_MACHINES, tierFixture, type TierMachine } from "../../packages/bim-moves/src/geometry/tier-pave-templates";
import { paveChainGraph, paveNdGraph, tierProjection } from "../../packages/bim-moves/src/geometry/joint-graph-atlas";

type Verdict = "clear" | "blocked" | "not_proven";
interface Replay {
  readonly old: Verdict | "—";
  readonly graph: Verdict;
  readonly reader: "ok" | "rejected";
  readonly reason?: string;
  readonly elapsedMs: number;
  readonly legacyMs: number;
  readonly exactGeometry: boolean;
  readonly source: string;
}
const results = new Map<string, Replay>();
const records = new Map<string, ReturnType<typeof solveGraph>>();
const started = performance.now();
const handLists: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  SPATIAL_COVERED, PAVED_CHAIN, TIER_3D, TIER_C, READ_S, READ_E, JUDGED_3D, CAM_CROSSED,
};
const ids = [...new Set(Object.values(handLists).flatMap((rows) => Object.keys(rows)))]
  .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
const byId = new Map(MECHANISMS.map((m) => [m.id, m]));
const loopRows: Readonly<Record<string, "sarrus" | "origami" | "rzeppa" | "delta" | "stewart">> = {
  M184: "origami", M249: "delta", M250: "stewart", M333: "sarrus", M347: "rzeppa",
};
const planarRows: readonly PaveNdExample[] = ["M087", "M128", "M147", "M186", "M247", "M280", "M281", "M360"];
const tierRows = new Set<string>(TIER_MACHINES);

function replay(id: string, request: GraphRequest, old: Replay["old"], exactGeometry: boolean, source: string, legacyMs = 0): Replay {
  const began = performance.now();
  const witness = solveGraph(request), read = readGraph(JSON.parse(JSON.stringify(witness)), request);
  const graph = read.status === "ok" ? read.summary.verdict : "not_proven";
  if (process.argv.includes("--receipts")) records.set(id, witness);
  return {
    old, graph, reader: read.status, ...(read.status === "rejected" ? { reason: read.reason } : {}),
    elapsedMs: performance.now() - began, legacyMs, exactGeometry, source,
  };
}

function attempt(id: string, projection: { request: GraphRequest; exactGeometry: boolean; source: string }, old: Verdict, legacyMs: number) {
  try { results.set(id, replay(id, projection.request, old, projection.exactGeometry, projection.source, legacyMs)); }
  catch (e) {
    results.set(id, { old, graph: "not_proven", reader: "rejected", reason: String(e), elapsedMs: 0, legacyMs: 0,
      exactGeometry: projection.exactGeometry, source: projection.source });
  }
}

for (const id of TIER_MACHINES) {
  const f = tierFixture(id as TierMachine), oldStart = performance.now(), old = paveTier(f).verdict;
  const legacyMs = performance.now() - oldStart;
  attempt(id, { request: { graph: tierProjection(f).request.graph, motion: { kind: "box" } }, exactGeometry: true, source: "tier-pave row fixture" }, old, legacyMs);
}
for (const [id, kind] of Object.entries(loopRows)) {
  const oldStart = performance.now(), old = checkSpatialLoop(spatialLoopFixture(kind)).verdict;
  const legacyMs = performance.now() - oldStart;
  attempt(id, { request: { graph: loopGraph(kind), motion: { kind: "box" } }, exactGeometry: true, source: `spatial-loop ${kind}` }, old, legacyMs);
}
for (const id of planarRows) {
  const fixture = paveNdFixture(id), oldStart = performance.now(), old = paveNd(fixture).verdict;
  const legacyMs = performance.now() - oldStart;
  try { attempt(id, paveNdGraph(fixture), old, legacyMs); }
  catch (e) { results.set(id, { old, graph: "not_proven", reader: "rejected", reason: String(e), elapsedMs: 0, legacyMs, exactGeometry: false, source: "pave-nd projection refused" }); }
}

for (const [id, f] of Object.entries(pavedExamples)) {
  const t = performance.now(), old = paveChain(f).verdict;
  attempt(id, paveChainGraph(f), old, performance.now() - t);
}
for (const [id, [request, scope]] of Object.entries(survey)) {
  const t = performance.now();
  let old: Replay["old"] = "—";
  if (id === "M269") old = checkLiftMove(swingClamp()).verdict;
  if (id === "M352") {
    const before = checkCamMove(barrelCam(BARREL_DEFAULTS));
    old = before.rows.every(r => r.status === "met") ? before.verdict : "not_proven";
  }
  if (id === "M345" || id === "M346") {
    const before = checkCrossedMove(cardanDrive({ ...CARDAN_DEFAULTS, layout: id === "M345" ? "single" : "double" }));
    // Crossed separates clearance from requirement status. Graph verdicts
    // include both, so an independently witnessed short row blocks the question.
    old = before.rows.some(r => r.status === "short") ? "blocked" : before.verdict;
  }
  results.set(id, replay(id, request, old, old !== "—", scope, performance.now() - t));
}

function relation(r: Replay): string {
  if (r.reader !== "ok") return "reader refused witness";
  if (r.old === "—") return "new kinematic study";
  if (r.old === r.graph) return "same verdict";
  if (r.old === "clear" && r.graph !== "clear") return "conservative gap against old Clear";
  if (r.old === "blocked" && r.graph === "clear") return "conflict with old Blocked";
  if (r.old === "blocked" && r.graph === "not_proven") return "conservative gap against old Blocked";
  return "stronger graph result, inspect row basis";
}

function graphEvidence(id: string): string {
  if (tierRows.has(id)) return "individual tier fixture replay";
  if (Object.hasOwn(loopRows, id)) return "specialized loop baseline replay";
  if (planarRows.includes(id as PaveNdExample)) return "ND fixture";
  if (PAVED_CHAIN[id]) return id === "M096" || id === "M099" ? "paved chain fixture" : "synthetic chain, both engines";
  if (survey[id]) return survey[id]![1];
  return "no row-specific graph fixture";
}

const tableRows = ids.map((id) => {
  const m = byId.get(id), lists = Object.entries(handLists).filter(([, rows]) => Object.hasOwn(rows, id)).map(([name]) => name).join(", ");
  const result = results.get(id), evidence = graphEvidence(id);
  const reader = result?.reader ?? "—", old = result?.old ?? "—", graph = result?.graph ?? "—";
  const oldMilliseconds = result && result.old !== "—" ? result.legacyMs.toFixed(2) : "—";
  const milliseconds = result ? result.elapsedMs.toFixed(2) : "—";
  const relationText = result ? relation(result) : "fixture and replay pending";
  const gap = result?.reader === "ok" && result.old === result.graph && result.exactGeometry
    ? "Covered for this question" : (result?.reason ?? (result?.old === "—" ? "Old basis retained" : "Check parity"));
  const cells = [id, m?.name ?? "unknown", lists, evidence, old, graph, reader, oldMilliseconds, milliseconds, relationText, gap];
  return `| ${cells.map((x) => x.replaceAll("|", "\\|")).join(" | ")} |`;
});
const strict = recount().totals, composed = recount({ compose: true }).totals;
const equal = (Object.keys(strict) as (keyof typeof strict)[]).every((key) => strict[key] === composed[key]);
const graphReplayed = ids.filter((id) => results.get(id)?.reader === "ok").length;
const exactSame = ids.filter((id) => {
  const result = results.get(id);
  return result?.reader === "ok" && result.exactGeometry && result.old === result.graph;
}).length;

const seconds = (performance.now() - started) / 1000;
const slowest = [...results].sort((a, b) => b[1].elapsedMs - a[1].elapsedMs)[0]!;
const lines = [
  "# Joint-graph census and replay",
  "",
  "Graph time includes a solve, JSON round trip and independent replay. A dash in the old column means there is no directly comparable older question. The old basis stays in force. The ten paved chains compare the same geometry in both solvers. Eight are new synthetic settings. Cardan comparisons include the old independent speed and phase rows in the verdict.",
  "",
  `- Rows in the named hand lists: ${ids.length}`,
  `- Row fixtures replayed by the graph reader: ${graphReplayed}`,
  `- Matching comparisons on the stated questions (including synthetic settings): ${exactSame}`,
  `- Timed corpus including earlier engines and recount: ${seconds.toFixed(2)} s. Slowest graph and replay: ${slowest[0]} at ${slowest[1].elapsedMs.toFixed(2)} ms.`,
  `- Legacy strict counts: ${strict.fully} fully, ${strict.declared} declared, ${strict.partly} partly, ${strict.not} not` ,
  `- Legacy compose counts: ${composed.fully} fully, ${composed.declared} declared, ${composed.partly} partly, ${composed.not} not` ,
  `- Strict and compose totals match on the current catalog: ${equal ? "yes" : "no"}`,
  "- The catalog counts remain legacy hand-list results. They do not establish general graph coverage until the entire required row corpus is exact and reader-verified.",
  "",
  "## Row table",
  "",
  "| Row | Mechanism | Lists | Fixture source | Old verdict | Graph verdict | Reader | Old ms | Graph ms | Comparison | Remaining gap |",
  "| --- | --- | --- | --- | --- | --- | --- | ---: | ---: | --- | --- |",
  ...tableRows,
  "",
  "The solver checks only the declared parts and rows. No evidence is admitted and no hand list is retired.",
];
process.stdout.write((process.argv.includes("--receipts") ? JSON.stringify(Object.fromEntries(records)) : lines.join("\n")) + "\n");
// Make the full row exercise executable as a regression. An honest stop
// is valid evidence but signals a change from the current green fixtures.
if (!equal || ids.length !== graphReplayed || seconds >= 300 || slowest[1].elapsedMs >= 10000 || ids.some(id => {
  const r = results.get(id)!;
  return r.graph === "not_proven" || (r.old !== "—" && r.old !== r.graph);
})) process.exitCode = 1;
