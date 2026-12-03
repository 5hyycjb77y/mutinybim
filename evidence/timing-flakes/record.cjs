const fs = require("node:fs");
const { performance } = require("node:perf_hooks");

function emit(record) {
  fs.appendFileSync(process.env.FLAKES_OBSERVATIONS, `${JSON.stringify(record)}\n`);
}

function value(metric, ms) {
  emit({ type: "timing", metric, ms });
}

let trace;
let previous;
let pid;
let started;

function startProcess(name) {
  trace = { type: "process", name, events: [] };
  previous = "";
  pid = undefined;
  started = performance.now();
}

function event(fields) {
  trace.events.push({ at_ms: performance.now() - started, ...fields });
}

function probe(child, signal_zero) {
  pid = child;
  let identity;
  try {
    const stat = fs.readFileSync(`/proc/${child}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).trim().split(" ");
    identity = { state: fields[0], ppid: +fields[1], pgid: +fields[2], sid: +fields[3], start_ticks: +fields[19] };
  } catch (err) {
    identity = { proc_error: err.code };
  }
  const fields = { kind: "pid", pid, signal_zero, ...identity };
  const key = JSON.stringify(fields);
  if (key !== previous) event(fields);
  previous = key;
}

function wait(limit_ms, elapsed_ms, result) {
  event({ kind: "wait", limit_ms, elapsed_ms, result });
}

function agentExit(code, signal, timed_out, wall_ms) {
  event({ kind: "agent_exit", code, signal, timed_out, wall_ms });
}

function runnerExit(code, signal) {
  event({ kind: "runner_exit", code, signal });
}

function finishProcess() {
  if (pid !== undefined) probe(pid, "afterEach snapshot");
  emit(trace);
}

module.exports = { value, startProcess, finishProcess, probe, wait, agentExit, runnerExit };
