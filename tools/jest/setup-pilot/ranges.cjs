// SPDX-License-Identifier: Apache-2.0
// Diagnostic only. Save the original per-suite V8 ranges before Jest merges
// coverage from unrelated VMs. Source offsets refer to identical transformed JS.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

module.exports = class PackRanges {
  onTestResult(test, result) {
    const file = path.relative(process.cwd(), test.path);
    // jest-runner omits v8Coverage entirely when its entry list is empty.
    // Only an explicitly bare source-reading suite can legitimately do that.
    const bare = JSON.parse(process.env.PILOT_BARE).includes(file);
    const entries = (result.v8Coverage ?? []).filter(c => c.result.url.endsWith("/bim-kernel/src/packs/set.ts"));
    if ((entries.length === 0) !== bare) throw new Error("Unexpected PackSet load in " + file);
    const ranges = entries.map(c => ({
      source: createHash("sha256").update(c.codeTransformResult.code).digest("hex"),
      functions: c.result.functions.filter(f => ["items", "packRows", "cached"].includes(f.functionName)
        || /this\.firstPartyItems\(point\)/.test(c.codeTransformResult.code.slice(f.ranges[0].startOffset, f.ranges[0].endOffset))
        && f.ranges[0].endOffset - f.ranges[0].startOffset < 5000)
        .map(f => ({ name: f.functionName, ranges: f.ranges.map(r => [r.startOffset, r.endOffset, r.count]) })),
    }));
    fs.writeFileSync(path.join(process.env.PILOT_RANGES, encodeURIComponent(file) + ".json"),
      JSON.stringify({ file, ranges }), { flag: "wx" });
  }
};
