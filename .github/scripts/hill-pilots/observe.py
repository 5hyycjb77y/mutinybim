"""Capture elapsed clocks from process output, then verify Jest's structured result."""
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import subprocess
import tempfile
import time

from score import require


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
    os.chmod(f.name, 0o644)
    os.replace(f.name, path)


def emit(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    with file.open('a', encoding='utf-8') as stream:
        print(json.dumps(data, sort_keys=True, allow_nan=False), file=stream)


def hash_json(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def inventory(data, paths):
    """Keep multiplicity. Only execution order and incidental durations are omitted."""
    suites = {}
    for suite in data['testResults']:
        name = str(Path(suite['name']).resolve().relative_to(Path.cwd().resolve()))
        require(name not in suites, 'Duplicate suite')
        cases = []
        for case in suite['assertionResults']:
            cases.append([hash_json([case['ancestorTitles'],case['title'],case['fullName']]),
                          case['status'], case['invocations'], case['numPassingAsserts'], case['location']])
        suites[name] = [suite['status'], sorted(cases, key=json.dumps)]
    require(sorted(suites) == sorted(paths) and data['numTotalTestSuites'] == len(paths), 'Suite mismatch')
    require(sum(len(s[1]) for s in suites.values()) == data['numTotalTests'] > 0, 'Count mismatch')
    require(not data['wasInterrupted'] and not data['numRuntimeErrorTestSuites'], 'Invalid completion')
    totals = {k:v for k,v in data.items() if k.startswith('num') and isinstance(v,int)}
    snapshots = {k:v for k,v in data['snapshot'].items() if isinstance(v,(int,bool))}
    return dict(suites=suites, totals=totals, snapshots=snapshots)


def red_frame(text, column, root):
    """Only a real frame for this checkout qualifies. Reject a basename-only match."""
    path = 'packages/bim-grid/src/virtual.ts'
    frames = re.findall(r'^\s*at (?:.*? \()?([^()\n]*' + re.escape(path) +
                        r'):(\d+):(\d+)\)?\s*$', text, re.MULTILINE)
    return bool('GRID_EMPTY_7DC1' in text and 'is empty for no rows' in text and frames and
                all(file in (path, str(root/path)) and line=='15' and col==str(column)
                    for file,line,col in frames))


def equivalent(summary, state, reference):
    # Per-arm oracle hashes still bind locations, including mapped line shifts.
    # Also compare every original case across both arms and both cache states.
    key = 'red' if state == 'red' else 'green'
    cases = {name: [status, sorted((r[:4] for r in rows), key=json.dumps)]
             for name,(status,rows) in summary['suites'].items()}
    digest = hash_json(dict(summary, suites=cases))
    require(reference.setdefault(key, digest) == digest, 'Cross-arm outcome drift')


def measure(ctx, paths, cache, state, oracle, evidence, reference, start=None):
    red = state == 'red'
    out = cache.parent/(state+'.json')
    args = ['node', 'node_modules/jest/bin/jest.js', '--runInBand','--runTestsByPath', *paths,
            '--cacheDirectory='+str(cache), '--json','--testLocationInResults','--outputFile='+str(out)]
    if state in ('cold','red'):
        require(not cache.exists(), 'Cache not empty')
    else:
        require(cache.is_dir() and any(cache.iterdir()), 'No matching warm cache')
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    first_pass, correct_red = None, None
    stream_hash = hashlib.sha256()
    tail = ''
    launch = time.monotonic_ns()
    if start is None:
        start = launch
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, bufsize=0) as process:
        while True:
            block = os.read(process.stdout.fileno(), 65536)
            if not block:
                break
            now = (time.monotonic_ns()-start)/1e6
            stream_hash.update(block)
            tail = (tail+block.decode('utf-8', 'replace'))[-131072:]
            if first_pass is None and re.search(r'^PASS\s+\S+', tail, re.MULTILINE):
                first_pass = now
            if red and correct_red is None and red_frame(tail, oracle['column'], Path.cwd()):
                correct_red = now
        code = process.wait()
        elapsed = (time.monotonic_ns()-start)/1e6
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    result = dict(ctx, state=state, launch_ms=(launch-start)/1e6, exit_ms=elapsed,
                  returncode=code, red_ms=correct_red, pass_ms=first_pass,
                  output_sha256=stream_hash.hexdigest(), command=args[:4+len(paths)]+[
                      '--cacheDirectory=<cache>', '--json', '--testLocationInResults','--outputFile=<result>'],
                  child_cpu_s=after.ru_utime+after.ru_stime-before.ru_utime-before.ru_stime,
                  children_peak_kib_to_date=after.ru_maxrss,
                  cache_bytes=sum(p.stat().st_size for p in cache.rglob('*') if p.is_file()))
    result['valid'] = False
    try:
        data = json.loads(out.read_text())
        summary = inventory(data, paths)
        result.update(fingerprint=hash_json(summary), cases=summary,
                      order=list(summary['suites']))
        require(data['success'] == (not red) and code == int(red), 'Exit mismatch')
        require(data['numFailedTests'] == data['numFailedTestSuites'] == int(red), 'Wrong failure count')
        if red:
            failed = [c for s in data['testResults'] for c in s['assertionResults'] if c['status']=='failed']
            require(len(failed) == 1 and failed[0]['fullName'] == 'rowWindow is empty for no rows'
                    and 'GRID_EMPTY_7DC1' in str(failed[0]['failureMessages']) and correct_red is not None
                    and red_frame(tail, oracle['column'], Path.cwd()),
                    'Expected visible grid diagnosis missing')
        require(result['fingerprint'] == oracle['red' if red else 'green'][ctx['arm']], 'Case drift')
        equivalent(summary, state, reference)
        result['valid'] = True
        return result
    finally:
        emit(evidence/'observations.jsonl', result)
