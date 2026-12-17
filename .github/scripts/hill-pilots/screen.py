"""One hosted screen per lane. No patch or command comes from workflow inputs."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

from score import PIN, ORDERS, require, score
from observe import measure, emit, checksum, save

HERE = Path(__file__).resolve().parent
REPO = '5hyycjb77y/mutinybim'
BRANCH = 'refs/heads/codex/hill-pilots-1216'
LOCK = '185a00c0c40edf8a860cfdb861ab39dc52241535'
COHORTS = json.loads((HERE / 'cohorts.json').read_text())
LANES = {'B': ('ordinary', 'fault'), 'I': ('fittings', 'inline'), 'S': ('settings',)}
GRID = 'packages/bim-grid/src/virtual.ts'
TRANSFORM = 'tools/jest/esbuild-transform.cjs'


def git(*args, env=None):
    return subprocess.check_output(['git', *args], env=env).decode().strip()


def event(env):
    for k, v in {'GITHUB_REPOSITORY': REPO, 'GITHUB_REF': BRANCH,
                 'GITHUB_EVENT_NAME': 'workflow_dispatch', 'GITHUB_RUN_ATTEMPT': '1',
                 'PILOT_RUNNER': 'github-hosted', 'RUNNER_OS': 'Linux',
                 'MUTINYBIM_PERF_BUDGETS': 'relative'}.items():
        require(env.get(k) == v, 'Wrong environment: ' + k)
    require(re.fullmatch('[0-9a-f]{40}', env['EXPECTED_HEAD']) and
            env['EXPECTED_HEAD'] == env['GITHUB_SHA'], 'Unexpected head')
    require(env['PILOT_LANE'] in (*LANES, 'P', 'C'), 'Unknown lane')
    return env['PILOT_LANE']


def diff_bytes(directory, name):
    lines = json.loads((directory/(name+'.patch.json')).read_text())
    require(type(lines) is list and all(type(s) is str for s in lines), 'Invalid patch lines')
    return ('\n'.join(lines)+'\n').encode()


def manifest(lane, directory=HERE):
    if lane == 'C':
        qualifier, variants = manifest('I', directory)
        require(len(variants) == 1 and variants[0]['id'] == 'I1'
                and variants[0]['workloads'] == ['fittings']
                and variants[0]['sha256'] == 'f9f544b71d4a622226a46724269744aca327b81e0a0364de189570e57d1f39da',
                'Confirmation restricted to screened I1')
        return qualifier, variants
    data = json.loads((directory / 'approved.json').read_text())
    require(set(data) == set(LANES), 'Invalid lane registry')
    entry = data[lane]
    require(isinstance(entry, dict) and set(entry) == {'qualifier', 'variants'}, 'Lane closed')
    qualifier = directory / ('qualify-' + lane + '.py')
    require(checksum(qualifier) == entry['qualifier'], 'Changed qualification')
    variants = entry['variants']
    require(0 < len(variants) <= {'B': 1, 'I': 3, 'S': 3}[lane], 'Variant budget')
    names = set()
    for row in variants:
        require(set(row) == {'id', 'workloads', 'sha256', 'arm_seconds'}, 'Invalid variant')
        name = row['id']
        require(re.fullmatch(lane + '[1-9][0-9]?', name) and name not in names, 'Invalid ID')
        names.add(name)
        work = tuple(row['workloads'])
        require(work in ([('fittings',), ('inline',)] if lane == 'I' else [LANES[lane]]), 'Wrong scope')
        require(type(row['arm_seconds']) is int and row['arm_seconds'] > 0, 'Missing estimate')
        require(hashlib.sha256(diff_bytes(directory,name)).hexdigest() == row['sha256'], 'Patch changed')
    return qualifier, variants


def preflight(lane):
    require(git('rev-parse', 'HEAD') == os.environ['EXPECTED_HEAD'], 'Checkout drift')
    git('merge-base', '--is-ancestor', PIN, 'HEAD')
    changes = git('diff', '--name-only', '--no-renames', PIN, 'HEAD').splitlines()
    require(changes and all(f == '.github/workflows/ci.yml' or
                            f.startswith('.github/scripts/hill-pilots/') for f in changes),
            'Pilot must not change the source tree')
    require(git('rev-parse', PIN + ':package-lock.json') == LOCK, 'Lockfile drift')
    require(git('rev-parse', PIN + '^{tree}') == '070e854bca5cb4116c62abcda45f3b2666d32911', 'Stock tree drift')
    if lane == 'P':
        require(checksum(HERE/'lint_profile.py') == 'ad007b4ee20a8d77cd452f98b662ea0b555fcc8d8d3a33369808dc460f83dd6a', 'Profile drift')
    else:
        manifest(lane)
    require(checksum(HERE/'controls.json') == '43a5a070bdc320c5dc691a7df653624258c42bd972ff0657e4dc63c1e4b089b5', 'Control drift')


def check_base():
    require(git('rev-parse', 'HEAD') == PIN and not git('status', '--porcelain'),
            'Expected an unmodified disposable stock checkout')
    require(git('hash-object', 'package-lock.json') == LOCK, 'Lockfile changed')


def candidate(patch, allowed):
    """Apply into an alternate index. Only the single approved file can be materialized."""
    with tempfile.TemporaryDirectory() as tmp:
        env = dict(os.environ, GIT_INDEX_FILE=str(Path(tmp) / 'index'))
        git('read-tree', PIN, env=env)
        git('apply', '--cached', '--whitespace=error-all', str(patch), env=env)
        require(git('diff', '--cached', '--name-only', '--no-renames', PIN, env=env) == allowed,
                'Wrong patch scope')
        require(git('ls-files', '-s', '--', allowed, env=env).startswith('100644 '), 'Wrong mode')
        return subprocess.check_output(['git', 'show', ':' + allowed], env=env)


def fault_bytes(clean):
    marker = b'  if (rowCount <= 0 || rowHeight <= 0)'
    require(clean.count(marker) == 1, 'Grid fixture drift')
    return clean.replace(marker, b'  if (rowCount === 0) throw new Error("GRID_EMPTY_7DC1");\n' + marker)


def qualify(qualifier, patch, variant, tmp):
    """A reviewed lane-specific script must validate controls before the clock starts."""
    result = tmp / 'qualification.json'
    try:
        subprocess.run([sys.executable, '-B', str(qualifier), str(patch), str(result)], check=True)
    except subprocess.CalledProcessError as exc:
        check_base()
        if exc.returncode == 42 and variant['id'] == 'S1':
            print('HOLD S1 — stock membership work below spend threshold, no scoring')
            raise SystemExit(0)
        raise
    check_base()
    q = json.loads(result.read_text())
    require(q['passed'] is True and q['pin'] == PIN and q['patch'] == variant['sha256'],
            'No matching qualification')
    required = {'B': {'mixed_modules','cache_isolation','source_frames','bare','showcase','mocks'},
                'I': {'independent_cases','negative_control','fresh_targets'},
                'S': {'state_isolation','negative_control','finding_multiset'}}
    require(required[variant['id'][0]] <= set(q['checks']) and
            all(re.fullmatch('[a-z0-9_-]+', x) and ok is True
                                    for x, ok in q['checks'].items()), 'Missing or failed controls')
    require(set(q['oracles']) == set(variant['workloads']), 'Missing outcome oracle')
    for work, oracle in q['oracles'].items():
        require(set(oracle) == ({'red', 'green', 'column'} if work == 'fault' else {'green'}),
                'Invalid oracle shape')
        if work == 'fault':
            require(type(oracle['column']) is int and oracle['column'] > 0, 'Expected frame column')
        for state in ('green', 'red') if work == 'fault' else ('green',):
            hashes = oracle[state]
            require(set(hashes) == {'A','B'} and all(re.fullmatch('[0-9a-f]{64}', h)
                                                     for h in hashes.values()), 'Missing fingerprints')
            if work in LANES['B']:
                require(hashes['A'] == hashes['B'], 'Transformer changed test locations or outcomes')
    return q


def iteration(ctx, paths, cache, oracle, evidence, ref):
    if ctx['workload'] == 'fault':
        grid = Path(GRID)
        original = grid.read_bytes()
        save(grid, fault_bytes(original))
        start = time.monotonic_ns()
        try:
            red = measure(ctx, paths, cache, 'red', oracle, evidence, ref, start)
        finally:
            save(grid, original)
        repaired = time.monotonic_ns()
        require(grid.read_bytes() == original, 'Repair failed')
        green = measure(ctx, paths, cache, 'repair', oracle, evidence, ref, repaired)
        return {'red': red['red_ms'], 'repaired_exit': (repaired-start)/1e6 + green['exit_ms']}
    cold = measure(ctx, paths, cache, 'cold', oracle, evidence, ref)
    warm = measure(ctx, paths, cache, 'warm', oracle, evidence, ref)
    result = {'cold_exit': cold['exit_ms'], 'warm_exit': warm['exit_ms']}
    if ctx['workload'] == 'ordinary':
        require(cold['pass_ms'] is not None, 'Missing visible PASS')
        result['first_pass'] = cold['pass_ms']
    return result


def compare(variant, work, target, change, oracle, evidence, deadline, job, phase='screen'):
    clean = target.read_bytes()
    metrics, ref = {}, {}
    estimate = variant['arm_seconds']
    for pair, order in enumerate(ORDERS[phase], 1):
        require(deadline-time.time() > 2*estimate, 'Insufficient time for a complete pair')
        for arm in order:
            check_base()
            ctx = dict(phase=phase, variant=variant['id'], workload=work, arm=arm,
                       pair=pair, job=job, pin=PIN, patch=variant['sha256'])
            start = time.monotonic()
            active = change if arm == 'B' else clean
            if arm == 'B':
                save(target, active)
            try:
                require(target.read_bytes() == active, 'Overlay drift')
                ctx['source_sha256'] = hashlib.sha256(active).hexdigest()
                with tempfile.TemporaryDirectory() as td:
                    values = iteration(ctx, COHORTS['ordinary' if work == 'fault' else work],
                                       Path(td)/'jest', oracle, evidence, ref)
                require(target.read_bytes() == active, 'Test changed source')
            finally:
                if arm == 'B':
                    save(target, clean)
            check_base()
            for metric, ms in values.items():
                row = dict(ctx, metric=metric, ms=ms, valid=True)
                metrics.setdefault(metric, []).append(row)
                emit(evidence/'metrics'/f"{variant['id']}-{work}-{metric}.jsonl", row)
            estimate = max(estimate, time.monotonic()-start)
    for key, rows in metrics.items():
        result = score(rows, phase, variant['id'], work, key)
        emit(evidence/'scores'/f"{variant['id']}-{work}-{key}.json", result)
        print(variant['id'], work, key, result['timing_gate'], result['median_saving_ms'], 'ms')


def screen(lane):
    phase = 'confirm' if lane == 'C' else 'screen'
    if lane != 'P':
        qualifier, variants = manifest(lane)
    check_base()
    evidence = Path(os.environ['RUNNER_TEMP'])/'evidence'
    evidence.mkdir(exist_ok=False)
    job = '/'.join(os.environ[k] for k in ('GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT','GITHUB_JOB'))
    versions = {name: json.loads((Path('node_modules')/name/'package.json').read_text())['version']
                for name in ('jest','esbuild','@babel/core','babel-plugin-jest-hoist',
                             '@babel/plugin-transform-modules-commonjs')}
    versions.update({n: subprocess.check_output([n, '--version'], text=True).strip() for n in ('node','npm')})
    emit(evidence/'metadata.json', dict(job=job, lane=lane, pin=PIN, head=os.environ['GITHUB_SHA'],
                                       versions=versions, lock=LOCK, orders=[] if lane == 'P' else ORDERS[phase]))
    require(versions == {'jest':'30.5.2','esbuild':'0.28.2','@babel/core':'8.1.7',
                         'babel-plugin-jest-hoist':'30.5.0','@babel/plugin-transform-modules-commonjs':'8.1.5',
                         'node':'v22.23.5','npm':'10.9.9'}, 'Toolchain drift')
    if lane == 'P':
        from lint_profile import profile
        profile()
        return
    deadline = int(os.environ['PILOT_START']) + (45 if lane in ('I', 'C') else 30)*60 - 210
    for variant in variants:
        target = Path(TRANSFORM if lane == 'B' else COHORTS[variant['workloads'][0]][0])
        with tempfile.TemporaryDirectory() as td:
            patch = Path(td)/(variant['id']+'.patch')
            patch.write_bytes(diff_bytes(HERE,variant['id']))
            require(checksum(patch)==variant['sha256'], 'Patch changed after preflight')
            change = candidate(patch, str(target))
            q = qualify(qualifier, patch, variant, Path(td))
        emit(evidence/'observations.jsonl', dict(variant=variant['id'], checks=q['checks'],
                                                qualifier=checksum(qualifier), oracles=q['oracles']))
        require(deadline-time.time() > len(variant['workloads'])*sum(map(len, ORDERS[phase]))*variant['arm_seconds'],
                'Insufficient time for complete series')
        for work in variant['workloads']:
            compare(variant, work, target, change, q['oracles'][work], evidence, deadline, job, phase)


if __name__ == '__main__':
    require(len(sys.argv) == 2 and sys.argv[1] in ('preflight', 'screen'), 'Choose a stage')
    (preflight if sys.argv[1] == 'preflight' else screen)(event(os.environ))
