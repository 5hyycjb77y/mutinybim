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
    const ranges = {};
    for (const {result: script,codeTransformResult: tr} of result.v8Coverage ?? []) {
      const name = path.relative(process.cwd(),script.url.replace(/^file:\/\//,""));
      if (!/^(packages|services|apps)\//.test(name) || name.includes("/node_modules/") || name.includes("/__tests__/")) continue;
      const hash = createHash("sha256").update(tr.code).digest("hex").slice(0,20);
      const hits = {};
      for (const fn of script.functions) for (const span of fn.ranges)
        if (span.count > 0) hits[span.startOffset + "-" + span.endOffset] = span.count;
      ranges[name+"@"+hash] = hits;
    }
    fs.writeFileSync(path.join(process.env.PILOT_RANGES, encodeURIComponent(file) + ".json"),
      JSON.stringify({ file, ranges }), { flag: "wx" });
  }
};
