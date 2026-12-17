"""Stock-only document lint attribution. No application code is changed on the branch."""
from collections import Counter
from contextlib import ExitStack
from pathlib import Path
import json
import math
import os
import re
import tempfile

import controls
from observe import hash_json
from score import require
from screen import COHORTS, check_base

TEST = Path(COHORTS['settings'][0])
ENGINE = Path('packages/bim-lint/src/engine.ts')
PROOF = Path('packages/bim-kernel/src/drawing/sheet-proof.ts')
VIEWS = Path('packages/bim-kernel/src/drawing/views.ts')

# Keep test declaration lines fixed. These helpers follow the original test body.
HELPERS = r"""
function __now() { return Number(process.hrtime.bigint()) / 1e6; }
function __canon(v: any): unknown {
  if (v === undefined) return ['undefined'];
  if (typeof v === 'number' && !Number.isFinite(v)) throw Error('non-finite finding');
  if (Object.is(v, -0)) return ['negative zero'];
  if (Array.isArray(v)) return ['list', v.map(__canon)];
  if (v && typeof v === 'object') {
    if (Object.prototype.toString.call(v) !== '[object Object]') throw Error('non-record');
    return ['record', Object.keys(v).sort().map(k => [k,__canon(v[k])])];
  }
  if (typeof v === 'symbol' || typeof v === 'function' || typeof v === 'bigint') throw Error('non-JSON finding');
  return ['value', v];
}
function __digest(v: any) {
  return require('node:crypto').createHash('sha256').update(JSON.stringify(__canon(v))).digest('hex');
}
function __observe(engine: LintEngine, model: ModelState, run: () => any[]) {
  const buckets = new Map<string, {calls:number, ms:number, peak:number}>();
  const draws = new Map<string,number>();
  const sheets: Array<[string,number]> = [];
  let parent = '';
  function timed(name: string, fn: () => any) {
    const start=__now();
    try { return fn(); }
    finally {
      const elapsed=__now()-start;
      const b=buckets.get(name) ?? {calls:0,ms:0,peak:0};
      b.calls++; b.ms+=elapsed; b.peak=Math.max(elapsed,b.peak);
      buckets.set(name,b);
    }
  }
  const g=globalThis as any;
  if (g.__documentProbe) throw Error('nested probe');
  g.__documentProbe={
    timed,
    rule(id: string, el: any, fn: () => any) {
      const t=__now();
      const prev=parent;
      parent=id;
      try { return timed('rule/'+id,fn); }
      finally {
        parent=prev;
        if (id==='labels-collide-on-sheet') {
          const name=typeof el.number==='string' && /^[A-Za-z]{1,5}-[0-9]{1,5}[A-Z]?$/.test(el.number)
            ? el.number : 'sheet-'+sheets.length;
          sheets.push([name,__now()-t]);
        }
      }
    },
    cache(result: string) {
      if (parent==='labels-collide-on-sheet') timed('cache/'+result,()=>0);
    },
    draw(stage: string, sheet: string, vp: string, view: any, fn: () => any) {
      if (parent!=='labels-collide-on-sheet') return fn();
      const key=JSON.stringify([sheet,vp,view.id]);
      draws.set(key,(draws.get(key)??0) | (stage==='proof'?1:2));
      return timed(stage+'/'+view.viewType,fn);
    }
  };
  try {
    const a=__now();
    engine.build(model, []);
    const b=__now();
    const rows=run();
    const c=__now();
    const facts=rows.map(f=>({ hash:__digest(f), rule:f.rule, severity:f.severity }));
    const data={ side:model.elements[LINT_SETTINGS_PROJECT_ID]?'project':'plain', build:b-a, check:c-b,
      facts, buckets:Object.fromEntries(buckets), top:sheets.sort((a,b)=>b[1]-a[1]).slice(0,10),
      sheetCount:sheets.length, dual:[...draws.values()].filter(x=>x===3).length, placements:draws.size };
    require('node:fs').appendFileSync(process.env.LINT_DIAGNOSTIC, JSON.stringify(data)+'\n');
    return rows;
  } finally { delete g.__documentProbe; }
}
"""


def replace(text, source, target):
    require(text.count(source)==1, 'Unexpected anchor '+source)
    return text.replace(source,target)


def observe_test():
    s=replace(TEST.read_text(),'    engine.build(model, []);','    // Build and check inside the observer.')
    s=replace(s,'return engine.check({ config: { ...DEFAULT_LINT_CONFIG, ruleset: "documents" } });',
              'return __observe(engine, model, () => engine.check({ config: { ...DEFAULT_LINT_CONFIG, ruleset: "documents" } }));')
    return (s+HELPERS).encode()


def instrumentation():
    # Wrap the already selected rules, leaving availability, context, order and arguments intact.
    s=ENGINE.read_text()
    anchor='    const rules = rulesFor(this.rules, opts.config).filter((r) => (!only || only.has(r.id)) && (!r.available || r.available(avail) === null));'
    s=replace(s,anchor,anchor[:-1]+"""
      .map(r => {
        const probe = (globalThis as any).__documentProbe;
        return probe ? { ...r, run: (ctx,el) => probe.rule(r.id,el,()=>r.run(ctx,el)) } : r;
      });""")
    yield ENGINE,s.encode()
    p=PROOF.read_text()
    v=VIEWS.read_text()
    # Each invocation is inside a check or passes straight through outside it.
    helper="""
function __timeDoc(name: string, f: () => any) {
  const probe=(globalThis as any).__documentProbe;
  return probe ? probe.timed(name,f) : f();
}
function __drawDoc(stage: string, sheet: string, vp: string, view: any, f: () => any) {
  const probe=(globalThis as any).__documentProbe;
  return probe ? probe.draw(stage,sheet,vp,view,f) : f();
}
"""
    for stage,view,tail in [('proof','rawView',''),('scene','view',', clipRegions')]:
        expr='drawView(prims, tags, model, '+view+', frame, opts.backgrounds?.['+view+'.id] ?? [], blocks'+tail+')'
        wrapped="__drawDoc('"+stage+"',sheetId,viewport.id,"+view+",()=>"+expr+")"
        if stage=='proof':
            p=replace(p,expr,wrapped)
        else:
            v=replace(v,expr,wrapped)
    for name,expr in [
        ('frame','frameForViewport(model, viewport, rawView)'),
        ('attribution','attribute(model, view, rawView, frame, texts, tags, index.itemsByOwner.get(view.id) ?? [], grids)'),
        ('scene','buildSheetSceneFor(model, sheetId, { ...drawOpts, includeMarkups: true })'),
        ('overlap','overlaps(labels, tol, findings)')]:
        p=replace(p,expr,"__timeDoc('sheet/"+name+"',()=>"+expr+")")
    yield PROOF,(p+helper).encode()
    for result in ('Hit','Build'):
        expr='sheetBase'+result+'Count += 1;'
        v=replace(v,expr,expr+" (globalThis as any).__documentProbe?.cache('"+result+"');")
    for name in ['drawPlan','drawPlanConnections','drawSection','drawCamera3d','drawIso','drawScheduleView']:
        expr,=re.findall(r'(?<!function )\b'+name+r'\([^\n;]+\)(?=;)',v)
        v=replace(v,expr,"__timeDoc('draw/"+name+"',()=>"+expr+")")
    yield VIEWS,(v+helper).encode()


def validate(rows, detailed, baseline):
    require([x['side'] for x in rows]==['project','plain','project'], 'Order')
    other=[]
    for i,row in enumerate(rows):
        for t in ('build','check'):
            require(math.isfinite(row[t]) and row[t]>=0,'Bad clock')
        facts=row['facts']
        require(len(facts)==96,'Finding count')
        stale=[f for f in facts if f['rule']=='linked-detail-stale']
        require(len(stale)==1 and stale[0]['severity']==('warning' if i==1 else 'error'),'Severity')
        other.append(Counter(f['hash'] for f in facts if f['rule']!='linked-detail-stale'))
        require(all(re.fullmatch('[0-9a-f]{64}',f['hash']) for f in facts),'Finding shape')
        require(all(re.fullmatch('[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+',k)
                    and b['calls']>0 and 0<=b['peak']<=b['ms'] and math.isfinite(b['ms'])
                    for k,b in row['buckets'].items()),'Invalid counters')
        if detailed:
            require('rule/labels-collide-on-sheet' in row['buckets'] and
                    'sheet/scene' in row['buckets'] and row['sheetCount']>0,'Missing instrumentation')
            require(sum(b['ms'] for k,b in row['buckets'].items() if k.startswith('rule/'))
                    <=row['check']+1,'Nested rule totals')
        else:
            require(not row['buckets'],'Unexpected instrumentation')
    require(other[0]==other[1]==other[2],'Different non-target findings or multiplicities')
    require(rows[0]['facts']==rows[2]['facts'],'Project result changed')
    ordered=[hash_json(row['facts']) for row in rows]
    require(baseline.setdefault('ordered',ordered)==ordered,'Instrumented findings drift')
    if detailed:
        work=[{k:v['calls'] for k,v in r['buckets'].items() if k.startswith('rule/')} for r in rows]
        require(baseline.setdefault('work',work)==work,'Invocation count drift')


def hot_frames(tmp):
    # Raw V8 data stays in the disposable directory. Only count samples below
    # engine.check, attributed to the deepest application frame on each stack.
    profiles=list(tmp.glob('*.cpuprofile'))
    inclusive=Counter()
    deepest=Counter()
    samples=0
    for path in profiles:
        data=json.loads(path.read_text())
        frames={n['id']:n['callFrame'] for n in data['nodes']}
        parents={child:n['id'] for n in data['nodes'] for child in n.get('children',[])}
        for leaf,count in Counter(data.get('samples',[])).items():
            stack=[]
            node=leaf
            while node in frames:
                f=frames[node]
                url=f['url'].removeprefix('file://')
                try:
                    filename=Path(url).relative_to(Path.cwd()).as_posix()
                except ValueError:
                    filename=''
                if re.fullmatch(r'packages/bim-[a-z0-9-]+/src/[A-Za-z0-9._/-]+\.tsx?',filename):
                    name=f['functionName']
                    name=name if re.fullmatch(r'[A-Za-z0-9_.$<> ]{1,75}',name) else '<anonymous>'
                    if filename==str(ENGINE) and name=='check':
                        samples+=count
                        if stack:
                            deepest[stack[0]]+=count
                            for key in set(stack):
                                inclusive[key]+=count
                        break
                    stack.append((filename,name))
                node=parents.get(node)
    controls.record('engine-samples', profiles=len(profiles), samples=samples,
                    deepest=deepest.most_common(35), inclusive=inclusive.most_common(35))


def profile():
    controls.deadline=int(os.environ['PILOT_START'])+15*60-150
    baseline={}
    probes=list(instrumentation())
    for label in ['stock','reference1','profile1','profile2','reference2']:
        check_base()
        detailed=label.startswith('profile')
        with tempfile.TemporaryDirectory() as folder, ExitStack() as changes:
            tmp=Path(folder)
            log=tmp/'findings.jsonl'
            if label!='stock':
                changes.enter_context(controls.change(TEST,observe_test()))
            if detailed:
                for path,data in probes:
                    changes.enter_context(controls.change(path,data))
            summary,text,_,cases=controls.jest(label,[str(TEST)],tmp/'cache',
                                               env={'LINT_DIAGNOSTIC':str(log)},
                                               cpu_dir=tmp if label=='profile2' else None)
            require(len(cases)==4 and sum(c['numPassingAsserts'] for c in cases)==13,'Coverage')
            require(baseline.setdefault('inventory',summary)==summary,'Suite drift')
            require('[bim-lint]' not in text,'Rule reported an error')
            if label!='stock':
                rows=[json.loads(line) for line in log.read_text().splitlines()]
                validate(rows,detailed,baseline)
                for i,row in enumerate(rows):
                    facts=row.pop('facts')
                    controls.record(label+'-'+str(i),finding_count=len(facts),
                                    digest=hash_json(facts),**row)
                totals=Counter()
                for row in rows:
                    totals.update({k:b['ms'] for k,b in row['buckets'].items() if k.startswith('rule/')})
                print(label, 'engine ms',round(sum(r['check'] for r in rows)), 'rules', totals.most_common(5))
                if label=='profile2':
                    hot_frames(tmp)
        check_base()
    controls.record('profile-complete',ordered=baseline['ordered'],work=baseline['work'])
