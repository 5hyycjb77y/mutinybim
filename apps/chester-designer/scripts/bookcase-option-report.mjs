// Run from the repo root, with the bookcases revision fetched locally.
// Extract only the pure report inputs: never boot a house or load a model.
// The twin branch's script includes unrelated scene construction and file IO.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transformSync } from "esbuild";

const revision = "a09cdf16b99654ea980d42e5e21612bd71cb2b76";
const app = "apps/chester-designer";
const read = path => execFileSync("git", ["show", revision + ":" + app + "/" + path], { encoding: "utf8" });
const twin = read("scripts/bookcases-twin.mts");
const start = twin.indexOf("interface V3Layout "), end = twin.indexOf("function v3Option(");
if (start < 0 || end <= start) throw new Error("Missing v3 layout source");

const scratch = mkdtempSync(join(tmpdir(), "options-"));
try {
  async function compile(name, ts) {
    const file = join(scratch, name + ".mjs");
    writeFileSync(file, transformSync(ts, { loader: "ts", format: "esm" }).code);
    return import(pathToFileURL(file).href);
  }
  const { bookFeet, optionAv2, TAPED } = await compile("leaves", read("src/bookcases.ts"));
  const { mechanics } = await compile("mechanics", read("scripts/bookcases-mechanics.mts"));
  // Use the documented rounded model run. The taped width refers to the opening
  // in both studies; the wall returns, not the opening, differ between them.
  const opening = 56.5, modelRun = 163.95, tapeRun = opening + 2 * TAPED.cornerToJamb.inches;
  const { v3Layouts } = await compile("layouts", [
    'import { optionAv2, mm, IN } from "./leaves.mjs";',
    'const door = { width: mm(' + opening + ') };',
    twin.slice(start, end),
    "export { v3Layouts };",
  ].join("\n"));
  function project(s) {
    const { weightLb, guide, stops, softCloseCheck } = mechanics(s);
    const forces = (state) => {
      const m = guide[state];
      return { lb: weightLb[state].lb, restoreInLb: m.restoreInLb,
        shelfMinLb: m.minGuide50AtTopShelfLb, capMinLb: m.minGuide50AtCapLb, childMinLb: m.minGuideChildLb };
    };
    return { width: s.width, tvOffset: s.tvOffset ?? 0, shelfFt: bookFeet(s), empty: forces("empty"), full: forces("full"),
      fullLiftG: stops.uniform.full.firstRow, oneBayLiftG: softCloseCheck.oneBayLiftG,
      worstLiftG: softCloseCheck.worstLiftG, targetG: softCloseCheck.targetG };
  }
  const old = optionAv2({ openingWidth: 52 });
  const archive = { opening: 52, run: old.corner * 2, tv: project(old.tvLeaf), book: project(old.bookLeaf),
    tvGap: -old.tvParked - (old.tvLeaf.width + 52) / 2, bookGap: old.bookParked - (old.bookLeaf.width + 52) / 2,
    tvTravel: old.tvClosed - old.tvParked, bookTravel: 0 };
  function options(run) {
    return Object.fromEntries(v3Layouts(run).map(l => [l.key.toLowerCase(), {
      opening, run, tv: project(l.tv), book: project(l.bk),
      tvGap: -l.tvParked - (l.tv.width + opening) / 2, bookGap: l.bkParked - (l.bk.width + opening) / 2,
      tvTravel: l.tvClosed - l.tvParked, bookTravel: l.bkAnimate ? l.bkParked - l.bkClosed : 0,
    }]));
  }
  const report = { revision, leafDefaults: { tv: old.tvLeaf, book: old.bookLeaf }, v2b: archive, model: options(modelRun), tape: options(tapeRun) };
  writeFileSync(app + "/src/bookcase-option-report.json", JSON.stringify(report, null, 2) + "\n");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
