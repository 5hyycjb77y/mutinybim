"""Stock-only attribution. No local benchmark entry point. Runner-private receipts."""
import argparse
import base64
from collections import Counter, defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
from statistics import median
import subprocess
import time

HERE = Path(__file__).resolve().parent
PIN = json.loads((HERE / 'stock.json').read_text())
PATHS = PIN['paths']
FIXED = [PATHS[i] for i in PIN['fixed_indices']]
BASE = PIN['base']
CELLS = ('s0', 'st', 'si', 'sw')
MASK = {'s0': '', 'st': 'tm', 'si': 'hp', 'sw': 'tmhp', 'sh': 'h', 'sp': 'p',
        'r0': '', 'r1': 'tmhp', 'n0': '', 'n1': '', 'prime': ''}
JEST = ['node', 'node_modules/jest/bin/jest.js']
CLOCKS = ('first_ms', 'wall_ms')
now = time.monotonic_ns


class Hold(Exception):
    """Static codes only; no command output in public summaries."""


def need(ok, code):
    if not ok:
        raise Hold(code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def short(data):
    return hashlib.sha1(data).hexdigest()[:32]


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False,
                      separators=(',', ':')).encode()


def put(path, value):
    data = canonical(value)
    path.write_bytes(data)
    return sha(data)


def file_sha(path):
    return sha(path.read_bytes())


def project(root):
    return short((str(root) + str(root / 'jest.config.cjs') + '0').encode())


def prefix(root):
    return 'jest-transform-cache-' + project(root) + '-' + short(b'30.5.2') + '/'


def cache_key(root, rel, source, flags):
    digest = sha(b'0.28.2/8.1.7/3\0' + str(root / rel).encode() + b'\0' + source)
    key = short(digest.encode() + b'\0' + flags.encode() + b'\0' + b'1')
    stem = re.sub(r'\W', '', Path(rel).stem, flags=re.ASCII)
    return digest, prefix(root) + key[:2] + '/' + stem + '_' + key


def inventory(cache, roots):
    """Only T+map, Haste, perf. Every manifest row is a relative path, kind, size and digest."""
    files = {}
    for p in sorted(cache.rglob('*')):
        need(not p.is_symlink(), 'linked_cache')
        if p.is_dir():
            continue
        need(p.is_file() and p.stat().st_nlink == 1, 'cache_type')
        name = p.relative_to(cache).as_posix()
        kind = None
        for root in roots:
            tag = project(root)
            if name == 'perf-cache-' + tag + '-' + short(b''):
                kind = 'p'
            if re.fullmatch('haste-map-' + tag + '-' + short(str(root).encode()) + '-[0-9a-f]{32}', name):
                kind = 'h'
            if name.startswith(prefix(root)):
                tail = name[len(prefix(root)):]
                match = re.fullmatch(r'([a-f0-9]{2})/[A-Za-z0-9_]*_([a-f0-9]{32})(\.map)?', tail)
                need(match and match[2].startswith(match[1]), 'bad_entry_name')
                kind = 'm' if match[3] else 't'
        need(kind, 'unknown_cache_file')
        data = p.read_bytes()
        if kind == 't':
            need(data[:33] == short(data[33:]).encode() + b'\n', 'code_checksum')
        files[name] = [kind, len(data), sha(data)]
    code = {n for n, v in files.items() if v[0] == 't'}
    need({n + '.map' for n in code} == {n for n, v in files.items() if v[0] == 'm'}, 'missing_pair')
    return files


def stats(files):
    return {k: [sum(v[0] == k for v in files.values()), sum(v[1] for v in files.values() if v[0] == k)]
            for k in 'tmhp'}


def restore(cache, seed, frozen, roots, cell):
    # All paths under this invocation's new private scratch directory.
    if cache.exists():
        need(cache.name == 'jest' and not cache.is_symlink(), 'cache_path')
        shutil.rmtree(cache)
    cache.mkdir()
    start = now()
    chosen = {n: v for n, v in frozen.items() if v[0] in MASK[cell]}
    if chosen:
        need(inventory(seed, roots) == frozen, 'seed_drift')
        for n in chosen:
            (cache / n).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(seed / n, cache / n)
    before = inventory(cache, roots)
    need(before == chosen, 'restore_drift')
    return before, (now() - start) / 1e6


def verify_result(report, root, log, lines, fixed):
    need(report['success'] and not report['wasInterrupted'] and not report['openHandles'], 'jest_result')
    for k in ('numFailedTestSuites', 'numFailedTests', 'numPendingTestSuites', 'numPendingTests',
              'numRuntimeErrorTestSuites', 'numTodoTests'):
        need(report[k] == 0, 'non_pass')
    need(report['numTotalTests'] == report['numPassedTests'] == 33 and
         report['numTotalTestSuites'] == report['numPassedTestSuites'] == 5, 'wrong_cohort')
    need(not any(report['snapshot'].values()), 'snapshot_drift')
    order, tests = [], []
    for suite in report['testResults']:
        path = Path(suite['name'])
        need(path.is_absolute() and path.resolve() == path and path.is_relative_to(root)
             and path.is_file() and suite['status'] == 'passed' and not suite['message'], 'foreign_result')
        rel = str(path.relative_to(root))
        order.append(rel)
        for a in suite['assertionResults']:
            need(a['status'] == 'passed' and not a['failureDetails'] and not a['failureMessages']
                 and not a['retryMessages'], 'assertion_drift')
            tests.append([rel, a['fullName'], a['status'], a['numPassingAsserts'], a['location'], a['invocations']])
    need(sorted(order) == sorted(PATHS) and sha(canonical(sorted(tests))) == PIN['identity'], 'identity_drift')
    seen, ts, pos = [], [], 0
    for at, end in lines:
        line = re.sub(rb'\x1b\[[0-9;]*m', b'', log[pos:end]).strip()
        pos = end
        if re.match(rb'^(PASS|FAIL)\s+', line):
            m = re.fullmatch(rb'PASS\s+(packages/\S+)(?:\s+\(.*\))?', line)
            need(m, 'reporter_result')
            seen.append(m[1].decode())
            ts.append(at)
    need(pos == len(log) and seen == order, 'reporter_disagreement')
    need(not fixed or order == FIXED, 'order_control')
    return order, ts[0]


def source_class(rel):
    if rel in ('tools/jest/setup.cjs', 'tools/jest/polyfills.cjs'):
        return 'setup'
    if rel in PATHS:
        return 'suite'
    if 'node_modules' in Path(rel).parts:
        return 'dependency'
    return 'application' if rel.startswith('packages/') else 'other'


def eligible(rel, data, root):
    # Optimistic source subset only. No transforms are reused by this pilot.
    return bool(re.fullmatch(r'packages/bim-[a-z0-9-]+/src/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.ts', rel)
                and '/__tests__/' not in rel and 1 <= len(data) <= 262144 and str(root).encode() not in data
                and not re.search(r'import\.meta|__dirname|__filename|\bjest\b|\bimport\s*\(|source(?:Mapping)?URL',
                                  data.decode('utf8'), flags=re.ASCII))


def trace_cost(run, root, cache, before, after, start, first, end, origin):
    events = [json.loads(line) for line in (run / 'trace.jsonl').read_bytes().splitlines()]
    need(events and events[0]['event'] == 'start' and events[0]['root'] == str(root)
         and events[0]['cache'] == str(cache), 'trace_boot')
    lookups, reads, emitted, calls, raw = defaultdict(list), Counter(), {}, defaultdict(list), {}
    by_class, prior, keys = defaultdict(Counter), start, {}
    for e in events:
        t, at, rel = e['event'], int(e['ns']), e.get('file')
        need(prior <= at <= end, 'trace_clock')
        prior = at
        if t == 'lookup':
            lookups[rel].append(e['ok'])
        elif t in ('read-cache', 'read-root'):
            if t == 'read-cache':
                reads[rel] += 1
                label = 'cache_' + after[rel][0] if rel in after else 'cache_other'
            else:
                label = source_class(rel)
            by_class[label].update(reads=1, read_bytes=e['bytes'], first_reads=int(at <= first),
                                    first_read_bytes=e['bytes'] if at <= first else 0)
        elif t == 'key':
            path = root / rel
            need(path.resolve() == path and path.is_relative_to(root) and path.is_file()
                 and e['rootDir'] == str(root) and e['id'] == project(root)
                 and e['cache'] == str(cache) and not e['instrument'], 'key_scope')
            data = path.read_bytes()
            need(sha(data) == e['sha'], 'source_bytes')
            key, name = cache_key(root, rel, data, e['flags'])
            need(e['key'] == key and name in after, 'key_mismatch')
            need(rel not in keys or keys[rel][0] == name, 'multiple_keys')
            keys[rel] = (name, e['flags'])
            raw[rel] = data
            calls[name].append(at)
        elif t == 'compile':
            need(rel in keys and rel not in emitted and start <= int(e['start']) <= int(e['end']) <= at,
                 'compile_order')
            emitted[rel] = e
        else:
            need(t == 'start' and e is events[0], 'unknown_trace')
    local = {n for n, v in after.items() if v[0] == 't' and n.startswith(prefix(root))}
    need(local and len(keys) == len(local) and set(calls) == local, 'unexplained_transform')
    reasons, ledger = Counter(), {}
    for rel, (name, flags) in sorted(keys.items()):
        # Cross-check actual lookup, process call, disk entry, paired map and output bytes.
        data = raw[rel]
        warm = name in before
        need(lookups[name] == [warm] + [True] * (len(calls[name]) - 1)
             and reads[name] == sum(lookups[name]) and (rel in emitted) != warm, 'hit_receipt')
        payload = (cache / name).read_bytes()[33:]
        # A literal "sourceMappingURL" in the input is not the trailer. Use the final one.
        trailers = re.findall(rb'(?m)^//[#@] sourceMappingURL=data:[^,\r\n]+;base64,([A-Za-z0-9+/=]+)[ \t]*\r?$', payload)
        need(trailers and json.loads(base64.b64decode(trailers[-1], validate=True)) ==
             json.loads((cache / (name + '.map')).read_bytes()), 'map_pair')
        if warm:
            need(before[name] == after[name] and before[name + '.map'] == after[name + '.map'], 'warm_rewrite')
        c = emitted.get(rel)
        if c:
            need(sha(payload) == c['sha'] and len(payload) == c['bytes'], 'different_emission')
        if origin:
            _, old = cache_key(origin, rel, data, flags)
            same_leaf = prefix(origin) + name[len(prefix(root)):]
            reason = ('no_peer' if old not in before else
                      'namespace_only' if same_leaf in before else 'namespace_and_key')
            need(project(origin) != project(root) and not lookups[old] and not reads[old], 'foreign_lookup')
        else:
            reason = 'local_hit' if warm else 'local_miss'
        reasons[reason] += 1
        wall = (int(c['end']) - int(c['start'])) / 1e6 if c else 0
        cpu = c['cpu_us'] / 1000 if c else 0
        early = bool(c and int(c['end']) <= first)
        row = dict(files=1, key_calls=len(calls[name]), compiles=int(c is not None),
                   hits=reads[name], cpu_ms=cpu, elapsed_ms=wall,
                   first_cpu_ms=cpu if early else 0, first_elapsed_ms=wall if early else 0,
                   first_compiles=int(early), code_bytes=after[name][1], map_bytes=after[name+'.map'][1])
        klass = source_class(rel)
        by_class[klass].update(row)
        by_class['overall'].update(row)
        subset = eligible(rel, data, root)
        if subset:
            by_class['source_subset'].update(row)
        ledger[rel] = dict(row, source=sha(data), flags=flags, reason=reason, subset=subset, key=name)
    top = sorted(ledger, key=lambda r: -ledger[r]['first_elapsed_ms'])[:10]
    lead = [{'path': rel, 'first_elapsed_ms': ledger[rel]['first_elapsed_ms'],
             'first_cpu_ms': ledger[rel]['first_cpu_ms']} for rel in top
            if ledger[rel]['first_elapsed_ms'] > 0 and
            re.fullmatch(r'packages/[A-Za-z0-9_.-]+/(?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_.-]+', rel)]
    return {'classes': by_class, 'miss_basis': reasons, 'leading_files': lead,
            'ledger_sha256': put(run / 'ledger.json', ledger)}


def comparison(rows):
    def diff(a, b, k):
        return rows[a][k] - rows[b][k]
    def evaluate(k):
        t, ti = diff('s0', 'st', k), diff('si', 'sw', k)
        i, it = diff('s0', 'si', k), diff('st', 'sw', k)
        return {'transform': t, 'transform_with_index': ti, 'index': i, 'index_with_transform': it,
                'interaction': t - ti, 'index_material': any(abs(v) > max(50, .02 * rows[a][k])
                                                              for a, v in [('s0', i), ('st', it)])}
    return {'order_changed': len({tuple(rows[a]['order']) for a in CELLS}) > 1,
            'first_changed': len({rows[a]['order'][0] for a in CELLS}) > 1,
            **{k: evaluate(k) for k in CLOCKS}}


def stock_noise(blocks):
    return {k: median(abs(b['n0'][k] - b['n1'][k]) / b['n0'][k] for b in blocks) for k in CLOCKS}


def run_timed(args, root, env, run, seconds):
    # Parent sees merged lines as emitted. Keep all accounting outside the child;
    # no application output, argv, source, executable cache or raw trace is published.
    cmd = ['/usr/bin/time', '-f', '%U %S %M %I %O', '-o', str(run / 'usage.txt'), *args]
    log, lines = bytearray(), []
    signal.alarm(seconds)
    try:
        start = now()
        with subprocess.Popen(cmd, cwd=root, env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, start_new_session=True) as proc:
            try:
                for line in proc.stdout:
                    stamp = now()
                    log.extend(line)
                    lines.append([stamp, len(log)])
                    need(len(log) <= 8 * 1024 * 1024, 'log_cap')
                status = proc.wait()
                end = now()
            except BaseException:
                if proc.poll() is None:
                    os.killpg(proc.pid, signal.SIGKILL)
                raise
    finally:
        signal.alarm(0)
        (run / 'console.log').write_bytes(log)
        put(run / 'lines.json', lines)
    put(run / 'process.json', {'start_ns': start, 'end_ns': end, 'exit': status, 'command': args})
    need(status == 0, 'jest_exit')
    user, system, rss, reads, writes = map(float, (run / 'usage.txt').read_text().split())
    return start, end, bytes(log), lines, {'cpu_s': user + system, 'rss_kib': rss,
                                          'io_read_blocks': reads, 'io_write_blocks': writes}


class Study:
    def __init__(self, args):
        self.source, self.scratch, self.out = args.source, args.scratch, args.out
        self.end_ns = now() + 39 * 60 * 10**9
        self.data = {'schema': 1, 'base': BASE, 'head': os.environ['EXPECTED_HEAD'],
                     'phase': 'stock', 'group': 'ordinary', 'state': 'running', 'holds': [],
                     'manifest_sha256': file_sha(HERE / 'stock.json'), 'roots': [], 'calls': [], 'pairs': []}
        self.projects, self.configs = set(), set()
        self.base_env = {'PATH': os.environ['PATH'], 'LANG': 'C.UTF-8', 'TZ': 'UTC',
                         'CI': 'true', 'NO_COLOR': '1', 'HOME': str(self.scratch / 'home')}

    def publish(self):
        data = canonical(self.data)
        need(len(data) <= 1_900_000, 'summary_cap')
        tmp = self.scratch / 'next.json'
        tmp.write_bytes(data)
        tmp.replace(self.out / 'public-summary.json')

    def budget(self, requested, gib=1):
        need(shutil.disk_usage(self.scratch).free >= gib * 2**30, 'disk_cap')
        need(self.end_ns - now() > requested * 10**9, 'time_cap')

    def check(self, cmd, cwd=None, env=None, seconds=30):
        self.budget(seconds)
        return subprocess.check_output(cmd, cwd=cwd or self.source, env=env or self.base_env,
                                       stderr=subprocess.STDOUT, timeout=seconds)

    def clean(self, root):
        need(self.check(['git', 'rev-parse', 'HEAD'], root).decode().strip() == BASE
             and not self.check(['git', 'status', '--porcelain=v1', '-uall'], root), 'source_drift')

    def tree(self, label):
        # Bound consumption before creating each independent root. No npm cache transfer.
        self.budget(270, 4)
        work = self.scratch / label
        work.mkdir()
        root, cache = work / 'app', work / 'jest'
        env = dict(self.base_env, HOME=str(work / 'home'), TMPDIR=str(work / 'tmp'),
                   npm_config_cache=str(work / 'npm'))
        for var in ['HOME', 'TMPDIR', 'npm_config_cache']:
            Path(env[var]).mkdir()
        start = now()
        self.check(['git', 'worktree', 'add', '--detach', str(root), BASE], seconds=60)
        created = now()
        need(root.resolve() == root and project(root) not in self.projects, 'duplicate_root')
        self.projects.add(project(root))
        self.clean(root)
        need(all(file_sha(root / k) == v for k, v in PIN['source'].items()), 'input_hash')
        began = now()
        install = self.check(['npm', 'ci', '--no-audit', '--no-fund'], root, env, 210)
        installed = now()
        (work / 'install.log').write_bytes(install)
        self.clean(root)
        nm = root / 'node_modules'
        need(nm.resolve() == nm and all(json.loads((nm / p / 'package.json').read_bytes())['version'] == version
             for p, version in PIN['versions'].items()), 'tool_version')
        need(all(file_sha(nm / p) == d for p, d in PIN['builds'].items()), 'tool_hash')
        lock = json.loads((root / 'package-lock.json').read_bytes())
        links = {k: v['resolved'] for k, v in lock['packages'].items() if v.get('link')}
        need(links and all((root / k).is_symlink() and (root / k).resolve(strict=True) == root / v
                           and (root / k).resolve().is_relative_to(root) for k, v in links.items()), 'workspace_links')
        # A separate showConfig process; it must leave the measured cache empty.
        shown = self.check(JEST + ['--runInBand', '--cacheDirectory', str(cache), '--showConfig'], root, env)
        raw = json.loads(shown)
        (work / 'config.json').write_bytes(shown)
        cfg, = raw['configs']
        need(cfg['id'] == project(root) and cfg['rootDir'] == str(root) and cfg['cwd'] == str(root)
             and cfg['cacheDirectory'] == str(cache) and cfg['cache'] and not cfg['collectCoverage']
             and cfg['transform'][0][1] == str(root / 'tools/jest/esbuild-transform.cjs')
             and cfg['setupFiles'] == [str(root / 'tools/jest/polyfills.cjs')]
             and cfg['setupFilesAfterEnv'] == [str(root / 'tools/jest/setup.cjs')]
             and not inventory(cache, [root]), 'effective_config')
        # Compare metadata only; never rewrite any app, map, cache or executable bytes.
        normalized = dict(cfg, id='project', cacheDirectory='cache')
        digest = sha(canonical(normalized).replace(str(root).encode(), b'<self>'))
        self.configs.add(digest)
        need(len(self.configs) == 1, 'config_drift')
        self.data['roots'].append(dict(label=label, root_sha256=sha(str(root).encode()),
            project_id=project(root), config_sha256=sha(shown), normalized_sha256=digest,
            links_sha256=put(work / 'links.json', links), links=len(links), install_sha256=sha(install),
            create_ms=(created-start)/1e6, install_ms=(installed-began)/1e6,
            free_bytes=shutil.disk_usage(self.scratch).free, download_cache='empty'))
        self.publish()
        return root, cache, env

    def release(self, tree):
        root, cache, env = tree
        self.clean(root)
        self.check(['git', 'worktree', 'remove', str(root)], seconds=60)
        for p in (cache, Path(env['HOME']), Path(env['TMPDIR']), Path(env['npm_config_cache'])):
            need(p.parent == root.parent and not p.is_symlink(), 'cleanup_scope')
            if p.is_dir():
                shutil.rmtree(p)

    def probe(self, tree, cell, seed, frozen, origin, mode='timed', twin=None):
        self.budget(155, 2)
        root, cache, env = tree
        foreign = cell == 'r1'
        roots = [root, origin] if foreign else [root]
        label = root.parent.name + '-' + mode + '-' + cell
        run = self.scratch / 'runs' / label
        run.mkdir()
        self.clean(root)
        before, restore_ms = restore(cache, seed, frozen, roots, cell)
        put(run / 'before.json', before)
        args = JEST + ['--runInBand', '--cacheDirectory', str(cache), '--json', '--testLocationInResults',
                       '--outputFile', str(run / 'report.json'), '--runTestsByPath', *PATHS]
        if mode == 'trace':
            args[1:1] = ['--require', str(HERE / 'trace.cjs')]
            env = dict(env, FRESH_TRACE_FILE=str(run / 'trace.jsonl'), FRESH_TRACE_CACHE=str(cache))
        if mode == 'fixed':
            args[2:2] = ['--testSequencer', str(HERE / 'fixed.cjs')]
        start, end, log, lines, usage = run_timed(args, root, env, run, 150)
        report = json.loads((run / 'report.json').read_bytes())
        order, first = verify_result(report, root, log, lines, mode == 'fixed')
        need(start < first <= end and usage['cpu_s'] > 0 and usage['rss_kib'] > 0, 'clock')
        after = inventory(cache, roots)
        put(run / 'after.json', after)
        if foreign:
            need(all(after.get(n) == v for n, v in before.items()), 'foreign_mutation')
        local = {n: v for n, v in after.items() if n not in before or not foreign}
        counts = stats(local)
        need(counts['t'][0] and counts['h'][0] == counts['p'][0] == 1, 'cache_layout')
        transforms = {n: v for n, v in local.items() if v[0] in 'tm'}
        if root == origin and frozen:
            need(transforms == {n: v for n, v in frozen.items() if v[0] in 'tm'}, 'seed_output_drift')
        if mode == 'trace':
            need(twin and twin['order'] == order and twin['transforms_sha256'] == sha(canonical(transforms)),
                 'twin_divergence')
        self.clean(root)
        metrics = dict(first_ms=(first - start) / 1e6, wall_ms=(end - start) / 1e6, **usage)
        invocation = dict(root=str(root), realpath=str(root.resolve()), source=BASE,
                          manifest_sha256=self.data['manifest_sha256'], group='ordinary', paths=PATHS,
                          label=label, command=args, start_ns=start, end_ns=end, first_ns=first,
                          exit=0, order=order, mode=mode, before=stats(before), after=stats(after), **metrics)
        put(run / 'invocation.json', invocation)
        result = dict(label=label, cell=cell, mode=mode, order=order, tests=33, **metrics,
                      restore_ms=restore_ms, before=stats(before), after=stats(after),
                      transforms_sha256=sha(canonical(transforms)), new_or_changed=stats(
                          {n: v for n, v in after.items() if before.get(n) != v}))
        if mode == 'trace':
            result['detail'] = trace_cost(run, root, cache, before, after, start, first, end,
                                          origin if foreign else None)
        hashes = {p.name: file_sha(p) for p in run.iterdir()}
        result['receipt_sha256'] = put(run / 'sha256.json', hashes)
        self.data['calls'].append(result)
        self.publish()
        return result


    def block(self, block):
        name = 'b' + str(block) + '-'
        def seq(labels):
            return labels if block == 1 else labels[::-1]
        stock = self.tree(name + 's')
        root, cache, _ = stock
        seed = self.scratch / (name + 'seed')
        self.probe(stock, 'prime', seed, {}, root)
        cache.rename(seed)
        frozen = inventory(seed, [root])
        seed_hash = put(self.scratch / (name + 'seed.json'), frozen)
        rows = {k: self.probe(stock, k, seed, frozen, root) for k in seq(CELLS)}
        for k in seq(CELLS):
            self.probe(stock, k, seed, frozen, root, 'trace', rows[k])
        ab = comparison(rows)
        report = {'block': block, 'seed_sha256': seed_hash, 'natural': ab}
        if ab['order_changed'] or any(ab[k]['index_material'] for k in CLOCKS):
            self.budget(360, 2)
            for k in seq(('sh', 'sp')):
                rows[k] = self.probe(stock, k, seed, frozen, root, 'split')
            fixed = {k: self.probe(stock, k, seed, frozen, root, 'fixed') for k in seq(CELLS)}
            report['fixed'] = comparison(fixed)
            report['split'] = {k: {j: rows['s0'][k] - rows[j][k] for j in ('sh', 'sp')} for k in CLOCKS}
        if ab['order_changed']:
            self.data['holds'].append('natural_order')
        self.release(stock)
        for k in seq(('r0', 'r1')):
            tree = self.tree(name + k)
            rows[k] = self.probe(tree, k, seed, frozen, root)
            self.probe(tree, k, seed, frozen, root, 'trace', rows[k])
            self.release(tree)
        report['relocation'] = {k: {'entry_ready': rows['r0'][k] - rows['r1'][k],
                                     'with_copy': rows['r0'][k] - rows['r1'][k] - rows['r1']['restore_ms']}
                                for k in CLOCKS}
        report['relocation_order_changed'] = rows['r0']['order'] != rows['r1']['order']
        if report['relocation_order_changed']:
            self.data['holds'].append('relocation_order')
        need(inventory(seed, [root]) == frozen, 'seed_drift')
        shutil.rmtree(seed)
        for k in seq(('n0', 'n1')):
            tree = self.tree(name + k)
            rows[k] = self.probe(tree, k, seed, {}, root)
            self.release(tree)
        report['noise_order_changed'] = rows['n0']['order'] != rows['n1']['order']
        if report['noise_order_changed']:
            self.data['holds'].append('noise_order')
        self.data['pairs'].append(report)
        self.publish()
        return rows

    def run(self):
        (self.scratch / 'runs').mkdir()
        (self.scratch / 'home').mkdir()
        need(self.check(['git', 'rev-parse', 'HEAD']).decode().strip() == self.data['head']
             and self.check(['git', 'rev-parse', 'HEAD^']).decode().strip() == BASE
             and not self.check(['git', 'status', '--porcelain=v1', '-uall']), 'pilot_tree')
        need(all(self.check([k, '--version']).decode().strip() == PIN[k] for k in ('node', 'npm')), 'runtime')
        self.data.update(node=PIN['node'], npm=PIN['npm'], cores=os.cpu_count(),
                         machine_sha256=sha(Path('/proc/cpuinfo').read_bytes()),
                         os_sha256=file_sha(Path('/etc/os-release')))
        blocks = [self.block(i) for i in (1, 2)]
        self.data['noise'] = stock_noise(blocks)
        if max(self.data['noise'].values()) > .05:
            self.data['holds'].append('stock_noise')
        self.data.update(state='screen_complete', confirmation=False, candidate=False)
        self.publish()


def main():
    parser = argparse.ArgumentParser()
    for key in ('source', 'scratch', 'out'):
        parser.add_argument('--' + key, type=Path, required=True)
    args = parser.parse_args()
    exact = {'GITHUB_ACTIONS': 'true', 'GITHUB_REPOSITORY': '5hyycjb77y/mutinybim',
             'GITHUB_REF': 'refs/heads/codex/fresh-worktree-1216', 'GITHUB_EVENT_NAME': 'workflow_dispatch',
             'RUNNER_OS': 'Linux', 'RUNNER_ARCH': 'X64', 'FRESH_RUNNER_CLASS': 'github-hosted'}
    need(all(os.environ.get(k) == v for k, v in exact.items()) and
         re.fullmatch(r'[a-f0-9]{40}', os.environ.get('EXPECTED_HEAD', ''))
         and os.environ['EXPECTED_HEAD'] == os.environ.get('GITHUB_SHA'), 'not_authorized_context')
    temp = Path(os.environ['RUNNER_TEMP'])
    need(args.source == Path(os.environ['GITHUB_WORKSPACE']) == HERE.parents[2]
         and args.scratch == temp / 'fresh-worktree' and args.out == temp / 'fresh-worktree-evidence'
         and all(p.is_absolute() and p == p.resolve() for p in (args.source, temp, args.scratch, args.out)),
         'wrong_paths')
    os.umask(0o077)
    for p in (args.scratch, args.out):
        p.mkdir(exist_ok=True)
        need(not any(p.iterdir()), 'dirty_output')
    def stop(*_):
        raise Hold('process_timeout')
    signal.signal(signal.SIGALRM, stop)
    study = Study(args)
    try:
        study.run()
    except Exception as exc:
        study.data.update(state='technical_hold', reason=str(exc) if isinstance(exc, Hold) else 'internal_error')
        study.publish()
        raise


if __name__ == '__main__':
    main()
