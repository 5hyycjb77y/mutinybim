"""Independent, untimed control runs in the disposable hosted checkout."""
from collections import Counter
from contextlib import contextmanager
from copy import deepcopy
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import tempfile
import time

from observe import checksum, emit, hash_json, inventory, red_frame, save
from screen import COHORTS, GRID, HERE, PIN, TRANSFORM, candidate, check_base, fault_bytes
from score import require

DATA = json.loads((HERE/'controls.json').read_text())
WYE = 'brings a 45° wye back'
STALE = 'a check with default settings reports the stale detail'
EVIDENCE = Path(os.environ.get('RUNNER_TEMP', '.'))/'evidence/observations.jsonl'


def record(name, **facts):
    print('Control', name, facts.get('ms',''), flush=True)
    emit(EVIDENCE, dict(control=name, **facts))


@contextmanager
def change(path, data):
    old = path.read_bytes()
    try:
        save(path, data)
        yield
        require(path.read_bytes() == data, 'Control input changed')
    finally:
        save(path, old)


def overlay(path, key):
    diff = DATA[key]
    require([s for s in diff.splitlines() if s.startswith(('--- ','+++ '))] ==
            ['--- a/'+str(path), '+++ b/'+str(path)], 'Overlay scope')
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp)/path
        dst.parent.mkdir(parents=True)
        dst.write_bytes(path.read_bytes())
        subprocess.run(['git','apply','--whitespace=error-all','-'], cwd=tmp,
                       input=diff.encode(), check=True)
        return change(path, dst.read_bytes())


def execute(name, args, env=None):
    remaining = deadline-time.time()
    require(remaining > 10, 'Control budget exhausted')
    start = time.monotonic()
    proc = subprocess.run(args, env=dict(os.environ, **(env or {})), text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=remaining)
    ms = round(1000*(time.monotonic()-start))
    record(name, ms=ms, code=proc.returncode, log=hash_json(proc.stdout))
    return proc


def jest(name, paths, cache, *, focus=None, fail=None, env=None, cpu_dir=None):
    out = cache.parent/(name+'.json')
    require(not out.exists(), 'Duplicate result')
    args = ['node','node_modules/jest/bin/jest.js','--runInBand','--runTestsByPath',*paths,
            '--cacheDirectory='+str(cache),'--json','--testLocationInResults','--outputFile='+str(out)]
    if cpu_dir is not None:
        args[1:1]=['--cpu-prof','--cpu-prof-dir='+str(cpu_dir)]
    if focus:
        args.append('--testNamePattern='+focus)
    p = execute(name, args, env)
    require(out.exists(), name+' missing JSON')
    data = json.loads(out.read_text())
    summary = inventory(data, paths)
    cases = [c for t in data['testResults'] for c in t['assertionResults']]
    ran = [c for c in cases if c['status'] != 'pending']
    failed = [c for c in ran if c['status']=='failed']
    msg = '\n'.join(m for c in failed for m in c['failureMessages'])
    record(name+'-inventory', digest=hash_json(summary), total=len(cases), executed=len(ran),
           failures=len(failed), failure=hash_json(msg), assertions=sum(c['numPassingAsserts'] for c in ran))
    if failed:
        # Report only approved classifications, source coordinates and assertion counts.
        # Do not retain exception bodies, surrounding code or raw model values.
        files = {str(Path(p).resolve()):p for p in paths}
        files.update({p:p for p in paths})
        for group in ('lift','babel-b1'):
            for leaf in DATA[group]:
                rel = 'packages/bim-grid/__tests__/'+group+'/'+leaf
                files[rel] = files[str(Path(rel).resolve())] = rel
        for case in failed:
            detail = '\n'.join(case['failureMessages'])
            frames = [[files[file],int(line),int(col)] for file,line,col in re.findall(
                r'^\s*at (?:.*? \()?([^()\n]+):(\d+):(\d+)\)?\s*$',detail,re.M) if file in files]
            tags = [t for t in ('IFC_LOOKUP_MUTATED','IFC_TWIN_PROVENANCE','IFC_NO_SQUARE',
                    'IFC_RAW_PLAN_DRIFT','IFC_INVALID_CLOCK','IFC_FACT_DRIFT',
                    'IFC_WRONG_NEIGHBOUR','IFC_UNSTABLE_ROUNDTRIP' ,'IFC_UNHASHABLE',
                    'S_B_WRONG_LANDING','GRID_EMPTY_7DC1','ReferenceError','SyntaxError','TypeError',
                    'Cannot find module','Exceeded timeout','toBe(','toEqual(','toContain(') if t in detail]
            record(name+'-failure', case=hash_json(case['fullName']), frames=frames[:5],
                   classes=tags, assertions=case['numPassingAsserts'])
            print('Sanitized failure', tags, frames[:5], flush=True)
    require(len(ran) == (1 if focus else len(cases)) and
            all(c['invocations']==1 and c['location'] and c['status'] in ('passed','failed') for c in ran),
            name+' execution mismatch')
    require(p.returncode == len(failed) == data['numFailedTestSuites'] == int(bool(fail))
            and data['success'] == (not fail), name+' unexpected outcome')
    if fail:
        require(fail in msg and (not focus or focus in failed[0]['fullName']), name+' wrong failure')
    return summary, p.stdout, msg, ran


def shifted(summary, lane):
    result = deepcopy(summary)
    if lane != 'B':
        for _, rows in result['suites'].values():
            for row in rows:
                loc = row[4]
                if loc['line'] > (69 if lane == 'I' else 44):
                    loc['line'] += 1 if lane == 'I' else 2
            rows.sort(key=json.dumps)
    return result


def position(msg, file, line):
    frames = [m for m in re.finditer(r'^\s*at (?:.*? \()?([^()\n]+):(\d+):(\d+)\)?\s*$',
                                      msg, re.M) if m[1].endswith(file)]
    require(frames and all(m[1] in (file,str(Path(file).resolve())) and int(m[2])==line and int(m[3])>0
                           for m in frames), 'Wrong frame for '+file)
    return int(frames[0][3])


def ifc(arm, path, tmp, ref, normal):
    prefix = 'I'+arm
    cache = tmp/'isolated'
    only = lambda label, fail=None: jest(prefix+label, [str(path)], cache, focus=WYE, fail=fail)
    one = only('first')[3][0]
    require(one['numPassingAsserts']==9, 'Wye assertion count')
    for mode, failure in [('profile',None),('trace',None),('alias','IFC_TWIN_PROVENANCE'),
                          ('neighbour','IFC_TWIN_PROVENANCE'),('dropped-assert',None),('red','Expected: 45')]:
        with overlay(path, 'I/diagnostics/I1/'+arm+'.'+mode+'.patch'):
            _, text, msg, rows = only(mode, failure)
            if mode == 'profile':
                phases, = [json.loads(v)['ns'] for v in re.findall(r'IFC_PHASE (\{.*\})',text)]
                require([k for k,v in phases].count('exportIfc') == [k for k,v in phases].count('importIfc')
                        == (2 if arm=='A' else 1), 'Trip count')
                record(prefix+'-phases', ns=phases)
            elif mode=='trace':
                x,y,pair = [json.loads(v) for v in re.findall(r'IFC_PROBE (\{.*\})',text)]
                require(pair['trips']==(2 if arm=='A' else 1) and pair['angle']==45 and
                        pair['squareAngleUndefined'] and all(x[k]!=y[k] for k in ('id','gid','mapped'))
                        and x['before']==x['after']==y['before']==y['after'], 'IFC mapping')
                clocks = [json.loads(v) for v in re.findall(r'IFC_CLOCK (\{.*\})',text)]
                require([c['ordinal'] for c in clocks]==([1,2] if arm=='A' else [1,1]),'Clock evidence')
                require(all(set(c)=={'ordinal','readMs','planMs','rawPlan'} and
                            re.fullmatch('[0-9a-f]{64}',c['rawPlan']) for c in clocks),'Clock fields')
                record(prefix+'-telemetry', clocks=clocks)
                witness = hash_json([{k:v for k,v in r.items() if k not in ('ordinal','trips')}
                                     for r in (x,y,pair)])
                require(ref.setdefault('witness',witness)==witness, 'Changed model or projection')
                record(prefix+'-distinct', witness=witness, trips=pair['trips'])
            elif mode=='dropped-assert':
                require(rows[0]['numPassingAsserts']==one['numPassingAsserts']-1, 'Missing assertion undetected')
            elif mode=='red':
                line = next(i for i,s in enumerate(path.read_text().splitlines(),1) if 'expect(got.host?.angleDeg)' in s)
                require('Received: 90' in msg and position(msg,str(path),line), 'Wrong angle failure')
        if mode=='red':
            require(jest(prefix+'repair',[str(path)],cache)[0]==normal, 'IFC repair')
    require(only('last')[3][0]['numPassingAsserts']==9, 'Isolation drift')


def settings(arm, path, tmp, ref, normal):
    prefix = 'S'+arm
    paths = [str(path)]
    jest(prefix+'isolated',paths,tmp/'solo',focus=STALE)
    def probe(mode, label, fail=None, **env):
        receipt = tmp/(label+'.receipt')
        with overlay(path,'S/probes/'+mode+'.patch'):
            _, _, msg, rows = jest(prefix+label,paths,tmp/label,env=dict(env,S_RECEIPT=str(receipt)),fail=fail)
            if fail:
                require(any(c['status']=='failed' and STALE in c['title'] for c in rows), 'Wrong settings failure')
        return json.loads(receipt.read_text())
    t = probe('trace-'+('stock' if arm=='A' else 'S1'), 'trace')
    record(prefix+'-work', **t)
    counts = [r['findings'] for r in t['lint']]
    require([r['model'] for r in t['lint']]==['project','plain','project'] and t['builds']==3 and
            counts==[t['projectN'],t['plainN'],t['projectN']]==ref.setdefault('counts',counts) and
            t['sets']==(t['projectN'] if arm=='A' else 1), 'Unexpected lint trajectory')
    if arm=='A' and (t['projectN']<=1 or not t['plainN'] or t['membershipMs']<500):
        record('low-yield-hold', membership_ms=t['membershipMs'])
        raise SystemExit(42)
    for order in ['PQP','QPQ']:
        for lock in ['0','1']:
            state = probe('state',order+lock,S_LOCK=lock,S_ORDER=order)
            stamps = state['states']
            require(len(stamps)==5 and all(s==stamps[0] for s in stamps) and
                    all(stamps[0][k] for k in ('sharedRefs','installedRefs','ruleRefs','outerRef')), 'State drift')
            retained = []
            require(''.join(e['side'] for e in state['events'])==order, 'Order drift')
            for e in state['events']:
                rows=e['rows']
                require(e['retained']==retained and ref.setdefault(e['side'],rows)==rows, 'Retained findings drift')
                retained.append(rows)
            record(prefix+order+lock+'-identity', stamp=hash_json(stamps), findings=hash_json(retained))
    for mode in ('first','unrelated','late','duplicate'):
        events=probe('fault',mode,None if mode=='duplicate' else 'expect(received)',S_FAULT=mode)['events']
        require(any(e['changed'] for e in events) and all(e['before']==ref[e['side']] for e in events), 'Fault drift')
        if mode=='duplicate':
            before, after = [Counter(map(hash_json,events[-1][key]['raw'])) for key in ('before','rows')]
            require(sum((after-before).values())==1 and not before-after and set(after)==set(before), 'Multiplicity control')
        else:
            require(events[-1]['changed'] and events[-1]['before']!=events[-1]['rows'], 'Missing fault')
        require(jest(prefix+mode+'repair',paths,tmp/mode)[0]==normal, 'Settings repair')


def compare(ref, key, data):
    require(ref.setdefault(key,data)==data, key+' stock mismatch')


def babel(arm, path, tmp, ref, normal):
    prefix='B'+arm
    if arm=='B':
        script = """
        const tx = require('./tools/jest/esbuild-transform.cjs')
        const key = (file='a.ts',src='let a = 1',opts={}) => tx.getCacheKey(src,file,opts)
        const k = [key(),key('b.ts'),key('a.ts','let a = 2'),
                   key(undefined,undefined,{configString:'x'}),
                   key(undefined,undefined,{instrument:true})]
        if (key() !== k[0] || new Set(k).size !== k.length) process.exit(1)
        """
        require(execute('keys',['node','-e',script]).returncode==0,'Cache collision')
    guards = sum((COHORTS[k] for k in ('bare','showcase','mock')),[])
    checks = jest(prefix+'guards',guards,tmp/'guards')[0]
    for file,(_,rows) in checks['suites'].items():
        require(len(rows)==DATA['counts'][file], 'Guard case count '+file)
    compare(ref,'guards',checks)
    for group in ('lift','babel-b1'):
        root=Path('packages/bim-grid/__tests__')/group
        root.mkdir()
        files=DATA[group]
        try:
            for f,body in files.items():
                require(Path(f).name==f,'Invalid fixture')
                (root/f).write_text(body)
            tests=[str(root/f) for f in files if '.test.' in f]
            clean, log, _, cases = jest(prefix+group,tests,tmp/group)
            compare(ref,group,clean)
            if group=='lift':
                require(sorted(c['numPassingAsserts'] for c in cases)==[5,9], 'Mixed registry inventory')
                src=root/'mixed.test.ts'
                for label,old,new,fail in [('landing','expected: 9','expected: 10','S_B_WRONG_LANDING'),
                                           ('hoist','jest.mock("./leaf"','jest.doMock("./leaf"','Received: "real"')]:
                    with change(src,src.read_bytes().replace(old.encode(),new.encode(),1)):
                        _,_,msg,_=jest(prefix+label,[str(src)],tmp/group,fail=fail)
                        if label=='landing':
                            compare(ref,'landing', [position(msg,str(root/'landing.ts'),6),position(msg,str(src),24)])
                    require(jest(prefix+label+'repair',tests,tmp/group)[0]==clean, 'Probe recovery')
            else:
                for token in ['B1_GRAPH','B1_COLLISION','B1_DYNAMIC','B1_JSX_FRAME','B1_CACHE']:
                    value, = re.findall(token+r' ([^\n]+)',log)
                    compare(ref,token,json.loads(value))
                leaf=root/'leaf.ts'
                with change(leaf,b'\n'+leaf.read_bytes().replace(b'B1_REEXPORT',b'B1_EDITED')):
                    jest(prefix+'edited',[str(root/'cache.test.ts')],tmp/group,
                         env={'B1_EXPECTED_MESSAGE':'B1_EDITED','B1_EXPECTED_LINE':'6'})
                require(jest(prefix+'restored',tests,tmp/group)[0]==clean, 'Stale module cache')
                if arm=='B':
                    with overlay(path,'B/negative-on-B1.patch'):
                        probes = [
                            ('reexport','map.test.tsx','checks re-exported throw',5,2),
                            ('jsx','map.test.tsx','checks JSX automatic runtime',6,4),
                            ('cache','cache.test.ts','reads the independent current source',5,2),
                        ]
                        for key,title,focus,line,passed in probes:
                            diag=tmp/('maploss-'+key)
                            _,_,msg,rows=jest(prefix+'maploss'+key,[str(root/title)],diag,
                                              focus=focus,fail='Expected: '+str(line))
                            require('frame.ts' in msg and 'Received:' in msg and
                                    rows[0]['numPassingAsserts']==passed,'Unexpected negative map failure')
                    for key,title,focus,line,passed in probes:
                        _,_,_,rows=jest(prefix+'maprepair'+key,[str(root/title)],tmp/('maploss-'+key),
                                        focus=focus)
                        require(rows[0]['numPassingAsserts']==passed+2,'Lost frame or column assertion')
                    require(jest(prefix+'maprepair',tests,tmp/group)[0]==clean,'Map repair')
            if arm=='B':
                hook=b'const sourcemap = mapMode(source, filename);'
                require(path.read_bytes().count(hook)==1,'Route probe unavailable')
                with change(path,path.read_bytes().replace(hook,hook+b'\n    process.stderr.write("PILOT_ROUTE "+JSON.stringify([filename,sourcemap])+"\\n");')):
                    _,text,_,_=jest(prefix+group+'routes',tests,tmp/(group+'routes'))
                    routes=dict(json.loads(v) for v in re.findall(r'PILOT_ROUTE (\[.*?\])',text))
                    for f in files:
                        mode='external' if f.endswith(('.ts','.tsx')) and f!='meta.ts' else 'inline'
                        require(routes.get(str((root/f).resolve()))==mode,'Unexpected route '+f)
                    record(group+'-routes', counts=dict(Counter(routes.values())))
        finally:
            for f in files:
                (root/f).unlink(missing_ok=True)
            root.rmdir()
    grid=Path(GRID)
    cache=tmp/'fault'
    with change(grid,fault_bytes(grid.read_bytes())):
        red,log,msg,rows=jest(prefix+'red',COHORTS['ordinary'],cache,fail='GRID_EMPTY_7DC1')
        column=position(msg,GRID,15)
        require(red_frame(log,column,Path.cwd()) and
                [c['fullName'] for c in rows if c['status']=='failed']==['rowWindow is empty for no rows'],
                'Grid failure invisible or wrong')
        compare(ref,'column',column)
        compare(ref,'red',red)
    require(jest(prefix+'repair',COHORTS['ordinary'],cache)[0]==normal,'Grid repair drift')


def run(lane):
    global deadline
    deadline=int(os.environ['PILOT_START'])+(45 if lane=='I' else 30)*60-210
    patch,out=map(Path,sys.argv[1:])
    work={'B':'ordinary','I':'fittings','S':'settings'}[lane]
    paths=COHORTS[work]
    path=Path(TRANSFORM if lane=='B' else paths[0])
    stock=path.read_bytes()
    treatment=candidate(patch,str(path))
    ref={}
    greens={}
    for arm,active in [('A',stock),('B',treatment)]:
        check_base()
        with change(path,active), tempfile.TemporaryDirectory() as folder:
            tmp=Path(folder)
            normal=jest(lane+arm+'clean',paths,tmp/'normal')[0]
            for file,(_,rows) in normal['suites'].items():
                require(len(rows)==(DATA['counts'][file] if lane=='B' else 9 if lane=='I' else 4),
                        'Stock inventory drift '+file)
            if arm=='A':
                ref['normal']=shifted(normal,lane)
            else:
                compare(ref,'normal',normal)
            greens[arm]=hash_json(normal)
            {'I':ifc,'S':settings,'B':babel}[lane](arm,path,tmp,ref,normal)
            if arm=='B':
                require(execute('lint',['node','node_modules/eslint/bin/eslint.js',str(path)]).returncode==0,
                        'Touched-file lint failed')
                require(execute('typecheck',['npm','run','typecheck']).returncode==0,'Typecheck failed')
        check_base()
    checks={'I':'independent_cases negative_control fresh_targets',
            'B':'mixed_modules cache_isolation source_frames bare showcase mocks',
            'S':'state_isolation negative_control finding_multiset'}[lane]
    oracles={work:dict(green=greens)}
    if lane=='B':
        oracles['fault']=dict(green=greens,column=ref['column'],red=dict.fromkeys('AB',hash_json(ref['red'])))
    out.write_text(json.dumps(dict(pin=PIN,patch=checksum(patch),passed=True,
                                   checks=dict.fromkeys(checks.split(),True),oracles=oracles)))
