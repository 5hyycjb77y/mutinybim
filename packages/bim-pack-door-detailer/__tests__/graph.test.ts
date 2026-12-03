/**
 * @jest-environment node
 *
 * The TypeScript port of STR-1 is trusted only because its complete reachable graph equals TLC's, for the design
 * configuration and for every fault configuration. Counts first (from cases.json), then, once TLC's graphs are
 * committed, byte-identical canonical JSON and a receipt bound to the current TLA+ bytes.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalFromExploration, explore, serializeGraph, STR1_DESIGN, str1Spec, type Str1Constants } from "../src";
import { FORMAL, graphFile, graphFilesPresent, loadCases, loadReceipt, pendingFile, STR1_DIR } from "./helpers/formal";

const CASES = loadCases();
const KEYS = Object.keys(STR1_DESIGN).sort();
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

function constantsOf(cfg: { readonly constants: Readonly<Record<string, boolean | number>> }): Str1Constants {
  expect(Object.keys(cfg.constants).sort()).toEqual(KEYS);
  return cfg.constants as unknown as Str1Constants;
}

/** The complete graph, no checks: what TLC dumps with INIT Init / NEXT Next. */
const completeGraph = (c: Str1Constants) => explore(str1Spec(c, { invariants: [], properties: [] }));

describe("STR-1 complete graphs: TypeScript explorer", () => {
  it("design: 969 states generated, 188 distinct, 968 labelled edges, depth 11", () => {
    const x = completeGraph(constantsOf(CASES.find((c) => c.short === "design")!.cfg));
    expect([x.complete, x.generated, x.distinct, canonicalFromExploration(x).graph.edges.length, x.depth]).toEqual([true, 969, 188, 968, 11]);
  });

  it.each(CASES.map((c) => [c.short, c] as const))("%s: generated, distinct and labelled edges match cases.json", (_, c) => {
    const x = completeGraph(constantsOf(c.cfg));
    const { graph, occurrences } = canonicalFromExploration(x);
    expect({ generated: x.generated, states: x.distinct, edges: graph.edges.length }).toEqual(c.completeGraph);
    // TLC's "generated" counts the initial state plus every successor produced, as the explorer does.
    expect(occurrences + 1).toBe(x.generated);
  });
});

describe("STR-1 complete graphs: TLC's committed graphs", () => {
  const present = graphFilesPresent();
  const pending = existsSync(pendingFile());

  it("either the TLC graphs are committed or PENDING-TLC.md says they aren't; never both, never neither", () => {
    expect([pending, present.length > 0]).toEqual(pending ? [true, false] : [false, true]);
  });

  if (pending) {
    it("PENDING: TLC has not run for this commit, so graph equality is checked against cases.json counts only", () => {
      expect(readFileSync(pendingFile(), "utf8")).toContain("TLC graphs pending");
    });
    return;
  }

  it("there is one graph per case", () => {
    expect(present).toEqual(CASES.map((c) => `${c.short}.graph.json`).sort());
  });

  it.each(CASES.map((c) => [c.short, c] as const))("%s: the explorer's canonical graph is byte-identical to TLC's", (_, c) => {
    const ours = serializeGraph(canonicalFromExploration(completeGraph(constantsOf(c.cfg))).graph);
    expect(sha(ours)).toBe(sha(readFileSync(graphFile(c.short))));
  });

  it("the receipt is TLC 2.19 from the pinned jar, bound to today's TLA+ modules, cases and configs, every result matched", () => {
    const r = loadReceipt();
    expect(r).not.toBeNull();
    expect(r!.tool).toMatch(/^2\.19 of 08 August 2024 \(rev: 5a47802\)/);
    expect(r!.jarSha256).toBe("936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88");
    const parts = join(FORMAL, "parts");
    const modules = Object.fromEntries(readdirSync(parts).filter((f) => f.endsWith(".tla")).sort().map((f) => [f, sha(readFileSync(join(parts, f)))]));
    expect(r!.moduleSha256).toEqual(modules);
    expect(r!.casesSha256).toBe(sha(readFileSync(join(STR1_DIR, "cases.json"))));
    for (const c of CASES) expect([c.short, r!.cases.find((k) => k.id === c.short)?.configSha256]).toEqual([c.short, sha(readFileSync(join(STR1_DIR, c.config)))]);
    expect([r!.allExpectedResultsMatched, r!.allGraphsAgree]).toEqual([true, true]);
    for (const g of r!.graphs) expect([g.id, g.sha256]).toEqual([g.id, sha(readFileSync(join(STR1_DIR, g.file)))]);
  });

  it("TLC's depth for the design graph equals the explorer's", () => {
    const r = loadReceipt()!;
    const x = completeGraph(STR1_DESIGN);
    expect(r.graphs.find((g) => g.id === "design")?.depth).toBe(x.depth);
  });
});
