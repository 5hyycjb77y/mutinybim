import type { Changeset, ModelState } from "@permitzip/bim-kernel";
import { blockFinding, DEFAULT_LINT_CONFIG, LintEngine, lintEdit, type LintBlockFinding } from "@permitzip/bim-lint";
const config = { ...DEFAULT_LINT_CONFIG, ruleset: "issue" as const };
export function fresh(m: ModelState) {
  const engine = new LintEngine();
  engine.build(m);
  return engine;
}
function compare(key: string, actual: string[], expected: string[], capped: boolean) {
  // Preserve multiplicity even if a summary omits distinct subjects.
  const missing = [...expected];
  const excess = actual.filter(x => {
    const i = missing.indexOf(x);
    if (i<0) return true;
    missing.splice(i,1);
    return false;
  });
  if (excess.length || (!capped && missing.length)) {
    const first = (excess[0] ?? missing[0]!).split(/[|:]/)[0];
    throw Error(key + "-" + first + " " + JSON.stringify({ excess, missing }).slice(0,1200));
  }
}
const signature = (f: LintBlockFinding) => [f.rule,f.sev,...[...f.ids].sort()].join("|");
export function advance(engine: LintEngine, before: ModelState, after: ModelState, cs: Changeset, check: boolean, plant = false) {
  const changedIds = [...cs.elements.map(e=>e.id), ...cs.removedIds ?? []];
  if (!check) { engine.advance(after, changedIds); return "advanced"; }
  const block = lintEdit(engine, { before, after, changedIds, options: { config, editedByAgent: false } });
  if (block.status === "deferred") return "deferred";
  const old = fresh(before).check({config});
  const cold = fresh(after).check({config, previous:before});
  const prior = new Set(old.map(f=>f.id)), now = new Set(cold.map(f=>f.id));
  compare("index", engine.check({config, previous:before}).map(f=>f.id), cold.map(f=>f.id),false);
  const added = block.new.map(signature);
  if (plant) added.push("planted");
  compare("new", added, cold.filter(f=>!prior.has(f.id)).map(f=>signature(blockFinding(f))), block.truncated);
  compare("resolved", [...block.resolved], old.filter(f=>!now.has(f.id)).map(f=>f.id), block.truncated);
  return block.truncated ? "truncated" : "compared";
}
