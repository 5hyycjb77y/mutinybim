/**
 * @jest-environment node
 *
 * The TypeScript port of STR-1 is trusted only because its complete reachable graph equals TLC's, for every
 * configuration in formal/openings/STR-1/: the design, the four faults and the unequal-timer case. Counts first (from
 * cases.json), then the gate: byte-identical canonical JSON against TLC's committed graphs and a receipt bound to the
 * current TLA+ bytes. The gate is mandatory; without TLC's graphs this file fails.
 *
 * Counts alone are not evidence: the last block shows two wrong ports whose counts all match and which only the
 * graph comparison rejects.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalFromExploration, explore, serializeGraph, STR1_DESIGN, str1Spec, type Spec, type Str1Constants, type Str1State } from "../src";
import { FORMAL, graphFile, graphFilesPresent, loadCases, loadReceipt, moduleClosure, pendingFile, STR1_DIR } from "./helpers/formal";

const CASES = loadCases();
const KEYS = Object.keys(STR1_DESIGN).sort();
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

function constantsOf(cfg: { readonly constants: Readonly<Record<string, boolean | number>> }): Str1Constants {
  expect(Object.keys(cfg.constants).sort()).toEqual(KEYS);
  return cfg.constants as unknown as Str1Constants;
}

/** The complete graph, no checks: what TLC dumps with INIT Init / NEXT Next. */
const completeGraph = (c: Str1Constants) => explore(str1Spec(c, { invariants: [], properties: [] }));
const tlcGraph = (short: string) => readFileSync(graphFile(short));
const graphSha = (spec: Spec<Str1State>) => sha(serializeGraph(canonicalFromExploration(explore(spec)).graph));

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

describe("STR-1 complete graphs: TLC's committed graphs (mandatory gate)", () => {
  const present = graphFilesPresent();

  it("requires independent TLC evidence: TLC's graphs and receipt are committed, and no PENDING-TLC.md", () => {
    expect([existsSync(pendingFile()), loadReceipt() !== null]).toEqual([false, true]);
  });

  it("there is one TLC graph per case, and no other", () => {
    expect(present).toEqual(CASES.map((c) => `${c.short}.graph.json`).sort());
  });

  it.each(CASES.map((c) => [c.short, c] as const))("%s: the explorer's canonical graph is byte-identical to TLC's", (_, c) => {
    const ours = serializeGraph(canonicalFromExploration(completeGraph(constantsOf(c.cfg))).graph);
    expect(sha(ours)).toBe(sha(tlcGraph(c.short)));
  });

  it("the receipt is TLC 2.19 from the pinned jar, bound to today's bytes of the modules STR-1 reads, its cases and configs, every result matched", () => {
    const r = loadReceipt();
    expect(r).not.toBeNull();
    expect(r!.tool).toMatch(/^2\.19 of 08 August 2024 \(rev: 5a47802\)/);
    expect(r!.jarSha256).toBe("936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88");
    // The modules STR1Opening EXTENDS or INSTANCEs, at any depth. Modules added later for other openings are not STR-1's
    // evidence, so the receipt need not name them; every module STR-1 reads must be named, with today's bytes.
    const closure = moduleClosure("STR1Opening");
    expect(closure).toEqual(["Panel.tla", "STR1Opening.tla", "Strike.tla", "Supply.tla"]);
    for (const f of closure) expect([f, r!.moduleSha256[f]]).toEqual([f, sha(readFileSync(join(FORMAL, "parts", f)))]);
    expect(r!.casesSha256).toBe(sha(readFileSync(join(STR1_DIR, "cases.json"))));
    expect(r!.cases.map((k) => k.id)).toEqual(CASES.map((c) => c.short));
    for (const c of CASES) expect([c.short, r!.cases.find((k) => k.id === c.short)?.configSha256]).toEqual([c.short, sha(readFileSync(join(STR1_DIR, c.config)))]);
    expect([r!.allExpectedResultsMatched, r!.allGraphsAgree, r!.graphs.length]).toEqual([true, true, CASES.length]);
    for (const g of r!.graphs) expect([g.id, g.sha256]).toEqual([g.id, sha(readFileSync(join(STR1_DIR, g.file)))]);
  });

  it("TLC's depth and counts for every graph equal the explorer's", () => {
    const r = loadReceipt()!;
    for (const c of CASES) {
      const x = completeGraph(constantsOf(c.cfg));
      const g = r.graphs.find((k) => k.id === c.short);
      expect([c.short, g?.depth, g?.generated, g?.states, g?.edges]).toEqual([c.short, x.depth, x.generated, x.distinct, canonicalFromExploration(x).graph.edges.length]);
    }
  });
});

describe("the gate rejects wrong ports whose counts all match", () => {
  const relabel = (spec: Spec<Str1State>, rename: Readonly<Record<string, string>>): Spec<Str1State> => ({
    ...spec,
    actions: spec.actions.map((a) => ({ name: rename[a.name] ?? a.name, next: (s: Str1State) => a.next(s) })),
  });

  it.each(CASES.map((c) => [c.short, c] as const))("%s: FireOn and FireOff named the other way round keep every count but not TLC's graph", (_, c) => {
    const k = constantsOf(c.cfg);
    const wrong = relabel(str1Spec(k, { invariants: [], properties: [] }), { FireOn: "FireOff", FireOff: "FireOn" });
    const x = explore(wrong);
    expect({ generated: x.generated, states: x.distinct, edges: canonicalFromExploration(x).graph.edges.length, depth: x.depth }).toEqual({
      ...c.completeGraph,
      depth: completeGraph(k).depth,
    });
    expect(graphSha(wrong)).not.toBe(sha(tlcGraph(c.short)));
  });

  it("HonourExit that drops a longer strike timer passes all five 4/2/4 graphs; only the unequal-timer graph rejects it", () => {
    const dropsLongerTimer = (k: Str1Constants): Spec<Str1State> => {
      const spec = str1Spec(k, { invariants: [], properties: [] });
      return {
        ...spec,
        actions: spec.actions.map((a) => (a.name === "HonourExit" ? { name: a.name, next: (s: Str1State) => a.next(s).map((t) => ({ ...t, strikeLeft: k.ExitUnlock })) } : a)),
      };
    };
    const rejectedBy = CASES.filter((c) => graphSha(dropsLongerTimer(constantsOf(c.cfg))) !== sha(tlcGraph(c.short))).map((c) => c.short);
    expect(rejectedBy).toEqual(["unequal-timers"]);
    const x = explore(dropsLongerTimer(constantsOf(CASES.find((c) => c.short === "unequal-timers")!.cfg)));
    expect([x.generated, x.distinct]).toEqual([1545, 296]);
  });
});
