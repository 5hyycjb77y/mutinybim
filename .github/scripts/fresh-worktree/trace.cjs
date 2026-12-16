/* Diagnostic twin only. No imports of application code; no writes into the checkout. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const Module = require('node:module');

if (require('node:worker_threads').isMainThread && process.argv[1] === path.resolve('node_modules/jest/bin/jest.js')) {
  const root = fs.realpathSync('.');
  const cache = process.env.FRESH_TRACE_CACHE;
  const log = fs.openSync(process.env.FRESH_TRACE_FILE, 'wx', 0o600);
  const now = () => process.hrtime.bigint();
  const emit = (event, extra) => {
    const line = Buffer.from(JSON.stringify({ event, ns: String(now()), ...extra }) + '\n');
    let n = 0;
    while (n < line.length) n += fs.writeSync(log, line, n, line.length - n);
  };
  emit('start', { root, cache, pid: process.pid });
  // Capture the process-visible calls in the stock synchronous transform path.
  // File sizes below are logical payloads, not block-device I/O or async reads.
  const read = fs.readFileSync;
  const exists = fs.existsSync;
  fs.existsSync = function(name, ...args) {
    const ok = exists.call(this, name, ...args);
    if (typeof name === 'string' && name.startsWith(cache + '/')) {
      emit('lookup', { file: path.relative(cache, name), ok });
    }
    return ok;
  };
  fs.readFileSync = function(name, ...args) {
    const bytes = read.call(this, name, ...args);
    if (typeof name === 'string' && (name.startsWith(cache + '/') || name.startsWith(root + '/'))) {
      const cached = name.startsWith(cache + '/');
      emit(cached ? 'read-cache' : 'read-root', {
        file: path.relative(cached ? cache : root, name), bytes: Buffer.byteLength(bytes),
      });
    }
    return bytes;
  };
  const load = Module._load;
  const target = path.join(root, 'tools/jest/esbuild-transform.cjs');
  const wrapped = new WeakSet();
  Module._load = function(request, ...args) {
    const t = load.call(this, request, ...args);
    if (request !== target || wrapped.has(t)) return t;
    wrapped.add(t);
    const get = t.getCacheKey;
    const compile = t.process;
    t.getCacheKey = function(source, filename, options) {
      const key = get.call(this, source, filename, options);
      const flags = {
        supportsDynamicImport: options.supportsDynamicImport,
        supportsExportNamespaceFrom: options.supportsExportNamespaceFrom,
        supportsStaticESM: options.supportsStaticESM,
        supportsTopLevelAwait: options.supportsTopLevelAwait,
      };
      emit('key', {
        file: path.relative(root, filename), key, flags: JSON.stringify(flags),
        sha: createHash('sha256').update(source).digest('hex'), instrument: !!options.instrument,
        id: options.config.id, rootDir: options.config.rootDir, cache: options.config.cacheDirectory,
      });
      return key;
    };
    t.process = function(source, filename, options) {
      const start = now();
      const before = process.cpuUsage();
      const result = compile.call(this, source, filename, options);
      const delta = process.cpuUsage(before);
      const finish = now();
      emit('compile', {
        file: path.relative(root, filename), start: String(start), end: String(finish),
        cpu_us: delta.user + delta.system, bytes: Buffer.byteLength(result.code),
        sha: createHash('sha256').update(result.code).digest('hex'),
      });
      return result;
    };
    return t;
  };
}
