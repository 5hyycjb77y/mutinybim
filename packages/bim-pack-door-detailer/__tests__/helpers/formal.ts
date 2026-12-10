/** Readers for the package's formal/ folder: the cases, their configs, and (once TLC has run) its graphs and receipt. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseConfig, type TlcConfig } from "../../scripts/tlc-graph.mjs";

export const ROOT = join(__dirname, "..", "..");
export const FORMAL = join(ROOT, "formal");
export const STR1_DIR = join(FORMAL, "openings", "STR-1");

export interface CaseRow {
  readonly id: string;
  readonly short: string;
  readonly module: string;
  readonly config: string;
  readonly expected: { readonly kind: "pass" | "invariant" | "action"; readonly name?: string; readonly witnessStates?: number };
  readonly completeGraph: { readonly generated: number; readonly states: number; readonly edges: number };
  readonly description: string;
  readonly cfg: TlcConfig;
}

export function loadCases(dir = STR1_DIR): CaseRow[] {
  const rows = JSON.parse(readFileSync(join(dir, "cases.json"), "utf8")) as Omit<CaseRow, "cfg" | "short">[];
  return rows.map((r) => ({ ...r, short: r.id.replace(/^[^/]+\//, ""), cfg: parseConfig(readFileSync(join(dir, r.config), "utf8")) }));
}

export const graphFile = (short: string, dir = STR1_DIR) => join(dir, "graph", `${short}.graph.json`);
export const pendingFile = (dir = STR1_DIR) => join(dir, "graph", "PENDING-TLC.md");
export const resultsFile = (dir = STR1_DIR) => join(dir, "results.json");

export function graphFilesPresent(dir = STR1_DIR): string[] {
  const g = join(dir, "graph");
  return existsSync(g) ? readdirSync(g).filter((f) => f.endsWith(".graph.json")).sort() : [];
}

export interface TlcReceipt {
  readonly tool: string;
  readonly jarSha256: string;
  readonly moduleSha256: Readonly<Record<string, string>>;
  readonly casesSha256: string;
  readonly allExpectedResultsMatched: boolean;
  readonly allGraphsAgree: boolean;
  readonly cases: readonly {
    readonly id: string;
    readonly configSha256: string;
    readonly matched: boolean;
    readonly actual: { readonly kind: string; readonly name?: string };
    readonly generated: number | null;
    readonly distinct: number | null;
    readonly traceStates: number;
    readonly trace: readonly { readonly action: string | null; readonly state: Readonly<Record<string, boolean | number | string>> }[];
  }[];
  readonly graphs: readonly { readonly id: string; readonly file: string; readonly sha256: string; readonly generated: number; readonly states: number; readonly edges: number; readonly depth: number | null }[];
}

export function loadReceipt(dir = STR1_DIR): TlcReceipt | null {
  return existsSync(resultsFile(dir)) ? (JSON.parse(readFileSync(resultsFile(dir), "utf8")) as TlcReceipt) : null;
}
