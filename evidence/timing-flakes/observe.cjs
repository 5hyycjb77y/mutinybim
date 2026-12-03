// Delegate to the pinned transformer. Only the selected test inputs are changed in memory.
const path = require("node:path");
const base = require("../../tools/jest/esbuild-transform.cjs");
const scenario = process.env.FLAKES_SENTINEL || "";
const recorder = JSON.stringify(path.join(__dirname, "record.cjs"));

function once(source, anchor, replacement) {
  if (source.split(anchor).length !== 2) throw new Error(`Expected one anchor: ${anchor}`);
  return source.replace(anchor, replacement);
}

function after(source, anchor, addition) {
  return once(source, anchor, `${anchor}\n    ${addition}`);
}

function input(source, file) {
  // The pinned esbuild transformer wraps CJS exports as the ESM default.
  const emit = `require(${recorder}).default`;
  switch (path.basename(file)) {
    case "rich-text-notes.test.ts": {
      const value = "const ms = (performance.now() - started) / runs;";
      if (scenario === "note") source = once(source, value, "const ms = 17;");
      return after(source, scenario === "note" ? "const ms = 17;" : value, `${emit}.value("note_ms", ms);`);
    }
    case "photometrics.test.ts": {
      const patch = "const elapsedPatch = performance.now() - t0;";
      const cavity = "const elapsedFast = performance.now() - t1;";
      if (scenario === "patch") source = once(source, patch, "const elapsedPatch = 801;");
      if (scenario === "cavity") source = once(source, patch, "const elapsedPatch = 799;");
      if (scenario === "cavity") source = once(source, cavity, "const elapsedFast = 301;");
      source = after(source, scenario === "patch" ? "const elapsedPatch = 801;" : scenario === "cavity" ? "const elapsedPatch = 799;" : patch, `${emit}.value("patch_ms", elapsedPatch);`);
      return after(source, scenario === "cavity" ? "const elapsedFast = 301;" : cavity, `${emit}.value("cavity_ms", elapsedFast);`);
    }
    case "mutinybench-agent-process.test.ts": {
      source = after(source, 'let dir = "";', `const observer = ${emit};\n    beforeEach(() => observer.startProcess(expect.getState().currentTestName));\n    afterEach(() => observer.finishProcess());`);
      source = after(source, "process.kill(pid, 0);", 'observer.probe(pid, "ok");');
      source = after(source, "} catch (err) {", "observer.probe(pid, (err as NodeJS.ErrnoException).code);");
      source = after(source, "const end = Date.now() + ms;", "const started = performance.now();");
      source = once(source, "if (test()) return true;", "if (test()) { observer.wait(ms, performance.now() - started, true); return true; }");
      source = once(source, "return test();", "const result = test(); observer.wait(ms, performance.now() - started, result); return result;");
      source = once(source, 'return Number(readFileSync(pidFile, "utf8"));', 'const pid = Number(readFileSync(pidFile, "utf8")); observer.probe(pid, "pidfile"); return pid;');
      source = after(source, "const result = await exit;", 'observer.agentExit(result.code, result.signal, result.timed_out, result.wall_ms);');
      source = after(source, "const result = await ended;", "observer.runnerExit(result.code, result.signal);");
      return once(source, "await run(command);", "const result = await run(command); observer.agentExit(result.code, result.signal, result.timed_out, result.wall_ms);");
    }
    case "e12-perf.test.ts":
      return scenario === "e12" ? after(source, "ms.sort((a, b) => a - b);", `ms.fill(99); ${emit}.value("e12_forced_ms", ms[10]);`) : source;
    default:
      return source;
  }
}

module.exports = {
  getCacheKey(source, file) {
    return base.getCacheKey(input(source, file), file);
  },
  process(source, file, options) {
    return base.process(input(source, file), file, options);
  },
};
