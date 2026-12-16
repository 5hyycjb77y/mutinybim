"""Paired stock Jest comparison for a disposable GitHub-hosted checkout only."""
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess as sp
import tempfile
import time
from pathlib import Path
from statistics import median

ROOT = Path.cwd()
HERE = Path(__file__).resolve().parent
LOCK = json.loads((HERE / 'olive-cohort.json').read_text())
ASSET = Path('packages/bim-first-party/src/seed/showcase-visual-assets.ts')
HASH = {'A': '8982a527321d43efa2b0054a80963dc8e639dce527555a15454728fa79965f0b',
        'H': '7c3a52c4eb4651a3627af54705a274c69244ab8141fbddaeb33bd1388f700166'}
JEST = ['node', 'node_modules/jest/bin/jest.js', '--runInBand']
GROUPS = LOCK['pods']


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def cli(*args):
    return sp.check_output(args, text=True).strip()


def save(file, data):
    file.write_text(json.dumps(data, indent=2, sort_keys=True) + '\n')


def sha(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()


def compare(rows):
    a, h = rows['A'], rows['H']
    result = {}
    for k in ('wall_ms', 'first_ms', 'cpu_s', 'rss_kb'):
        result[k] = a[k] - h[k]
        result[k + '_pct'] = 100 * result[k] / a[k] if a[k] else None
    result['tail'] = any(result[k] < -max(50, a[k]*.02) for k in ('wall_ms','first_ms'))
    return result


def run():
    check(os.getenv('GITHUB_ACTIONS') == 'true' and os.getenv('RUNNER_ENVIRONMENT') == 'github-hosted'
          and os.getenv('GITHUB_REPOSITORY') == '5hyycjb77y/mutinybim'
          and os.getenv('GITHUB_REF') == 'refs/heads/codex/olive-h-acceptance-1216'
          and os.getenv('GITHUB_EVENT_NAME') == 'workflow_dispatch', 'Unexpected host or ref')
    out = Path(os.environ['RUNNER_TEMP']) / 'olive-evidence'
    out.mkdir()
    scratch = Path(tempfile.mkdtemp(dir=out.parent, prefix='olive-'))
    cache = scratch / 'cache'
    baseline = ASSET.read_bytes()
    check(sha(ASSET) == HASH['A'], 'Wrong A source')
    check(cli('git','rev-parse','HEAD') == os.environ['GITHUB_SHA'], 'Unexpected HEAD')
    check(cli('git','rev-parse','HEAD^') == LOCK['base'], 'Unexpected parent')
    check(not cli('git','status','--porcelain'), 'Checkout was not clean after install')
    for path, digest in LOCK['sha256'].items():
        check(sha(path) == digest, 'Input drift ' + path)
    for group, paths in GROUPS.items():
        for path in paths:
            source = Path(path).read_text()
            node = bool(re.match(r'^\s*/\*\*[^/]*@jest-environment\s+node\b',source))
            check(('node' if node else 'jsdom') == LOCK['environment'][path], 'Environment drift '+path)
            check(('@mutinybim-bare-kernel' in source) == (group=='bare'), 'Setup drift '+path)
    check(cli('node','-v').startswith('v22.'), 'Use CI Node 22')
    save(out/'environment.json',dict(head=os.environ['GITHUB_SHA'],node=cli('node','-v'),
        npm=cli('npm','-v'),os=platform.platform(),machine=platform.machine(),cpu=cli('lscpu'),
        jest=cli(*JEST,'--version'),dependencies=sha('node_modules/.package-lock.json'),
        config=json.loads(cli(*JEST,'--showConfig','--cacheDirectory',str(scratch/'config')))))
    inventory = json.loads(cli(*JEST, '--listTests','--json','--cacheDirectory',str(scratch/'list')))
    paths = [str(Path(x).relative_to(ROOT)) for x in inventory]
    check(all(paths.count(p)==1 for group in GROUPS.values() for p in group),'Missing or duplicate suite')
    save(out/'discovery.json',sorted(paths))
    sp.run(['git','apply','--check',str(HERE/'olive-h.patch')],check=True)
    try:
        sp.run(['git','apply',str(HERE/'olive-h.patch')],check=True)
        check(sha(ASSET)==HASH['H'], 'Wrong intervention')
        variants={'A':baseline,'H':ASSET.read_bytes()}
    finally:
        ASSET.write_bytes(baseline)
    expected = {}
    pairs = []
    receipts = []
    seeds = {}

    def invoke(group, arm, kind, label):
        dest = out/label
        dest.mkdir()
        ASSET.write_bytes(variants[arm])
        check(sha(ASSET)==HASH[arm], 'Variant mismatch')
        if cache.exists():
            shutil.rmtree(cache)
        if kind=='prefilled':
            shutil.copytree(seeds[group,arm],cache)
        else:
            cache.mkdir()
        command = JEST+['--cacheDirectory',str(cache),'--json','--testLocationInResults',
                        '--outputFile',str(dest/'report.json'),'--runTestsByPath',*GROUPS[group]]
        entry = dict(group=group,arm=arm,kind=kind,label=label,command=command,
                     source=sha(ASSET),start_utc=time.time())
        save(dest/'invocation.json',entry)
        start = time.monotonic_ns()
        first = None
        with (dest/'console.log').open('wb') as log:
            with sp.Popen(['/usr/bin/time','-f','%U %S %M','-o',str(dest/'usage.txt'),*command],
                          stdout=sp.PIPE,stderr=sp.STDOUT) as proc:
                for line in proc.stdout:
                    now = time.monotonic_ns()
                    log.write(line)
                    clean = re.sub(r'\x1b\[[0-9;]*m','',line.decode(errors='replace')).strip()
                    if first is None and re.match(r'^(PASS|FAIL)\s+',clean):
                        first = (now-start)/1e6
                        entry['first_result'] = clean
                code = proc.wait()
                wall = (time.monotonic_ns()-start)/1e6
        entry.update(exit=code,wall_ms=wall,first_ms=first)
        save(dest/'invocation.json',entry)
        if code:
            print((dest/'console.log').read_text(errors='replace')[-2200:])
        check(code==0 and first is not None,'Failed or missing reporter event '+label)
        user,sys,rss = map(float,(dest/'usage.txt').read_text().split())
        entry.update(user_s=user,system_s=sys,cpu_s=user+sys,rss_kb=rss)
        report = json.loads((dest/'report.json').read_text())
        check(report['success'] and not report['numFailedTests'] and not report['numFailedTestSuites'],label)
        order = [str(Path(t['name']).relative_to(ROOT)) for t in report['testResults']]
        check(sorted(order)==sorted(GROUPS[group]),'Suite mismatch '+label)
        ids = sorted([str(Path(t['name']).relative_to(ROOT)),a['fullName'],a['status'],a.get('numPassingAsserts')]
                     for t in report['testResults'] for a in t['assertionResults'])
        check(ids and report['numTotalTests']==len(ids),'Incomplete identities '+label)
        if group not in expected:
            check(arm=='A' and kind=='seed','Missing baseline')
            expected[group]=ids
        check(ids==expected[group], 'Test outcome or assertion count drift '+label)
        check(sha(ASSET)==HASH[arm] and not cli('git','status','--porcelain','--','.',':!'+str(ASSET)),
              'Checkout drift '+label)
        entry.update(tests=len(ids),order=order)
        receipts.append(entry)
        save(dest/'invocation.json',entry)
        print(label, len(ids), 'tests',round(wall), 'ms, first',round(first),'ms')
        if kind=='seed':
            seed=scratch/('seed-'+group+arm)
            cache.rename(seed)
            seeds[group,arm]=seed
            save(dest/'seed.json',{str(p.relative_to(seed)):sha(p) for p in seed.rglob('*') if p.is_file()})
        return entry

    try:
        for group in GROUPS:
            invoke(group,'A','seed','preflight-'+group+'-A')
        save(out/'cohort.lock.json',dict(LOCK,identities=expected,baseline_commands=receipts[:]))
        for group in GROUPS:
            invoke(group,'H','seed','preflight-'+group+'-H')
        for i in range(6):
            for kind in (['empty','prefilled'] if i%2==0 else ['prefilled','empty']):
                order=LOCK['orders'][kind][i]
                for group in GROUPS:
                    tag=f'{i+1}-{kind}-{group}'
                    row={arm:invoke(group,arm,kind,tag+'-'+arm) for arm in order}
                    pairs.append(dict(group=group,kind=kind,order=order,round=i+1,
                                      arms=row,saved=compare(row)))
                    save(out/'pairs.json',pairs)
    finally:
        ASSET.write_bytes(baseline)
        check(sha(ASSET)==HASH['A'],'Baseline restore failed')
    check(len(pairs)==36 and not cli('git','status','--porcelain'),'Incomplete or dirty run')
    print('POSITIVE = SAVING. No rollout decision from timings alone.')
    results={}
    for group in GROUPS:
        for kind in LOCK['orders']:
            block=[p for p in pairs if p['group']==group and p['kind']==kind]
            ds=[p['saved'] for p in block]
            summary={k:median(x[k] for x in ds) for k in
                     ('wall_ms','wall_ms_pct','first_ms','cpu_s_pct','rss_kb_pct')}
            summary.update(wins=sum(x['wall_ms']>0 for x in ds),worst=min(x['wall_ms'] for x in ds),
                           tails=sum(x['tail'] for x in ds))
            for order in ('AH','HA'):
                summary[order]=median(x['saved']['wall_ms'] for x in block if x['order']==order)
            results[group+'-'+kind]=summary
            print(group,kind,json.dumps(summary))
    save(out/'summary.json',results)


if __name__=='__main__':
    run()
