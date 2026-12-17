"""Offline controls using synthetic results. No installed project or runner is needed."""
import copy
import json
import subprocess
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import observe
import screen
from score import score


class Readiness(unittest.TestCase):
    def test_frozen_lanes(self):
        for lane in 'BIS':
            _, rows = screen.manifest(lane)
            self.assertEqual([r['id'] for r in rows], [lane+'1'])

    def test_environment(self):
        env = dict(GITHUB_REPOSITORY=screen.REPO, GITHUB_REF=screen.BRANCH,
                   GITHUB_EVENT_NAME='workflow_dispatch', GITHUB_RUN_ATTEMPT='1',
                   PILOT_RUNNER='github-hosted', RUNNER_OS='Linux',
                   MUTINYBIM_PERF_BUDGETS='relative', PILOT_LANE='I',
                   GITHUB_SHA='a'*40, EXPECTED_HEAD='a'*40)
        self.assertEqual(screen.event(env), 'I')
        self.assertEqual(screen.event(dict(env, PILOT_LANE='C')), 'C')
        for key in env:
            with self.subTest(key=key), self.assertRaises(ValueError):
                screen.event(dict(env, **{key: 'other'}))

    def test_manifest(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            qualifier = root/'qualify-I.py'
            diff = root/'I1.patch.json'
            qualifier.write_bytes(b'fixture')
            diff.write_text('["diff"]')
            variant = dict(id='I1', workloads=['fittings'], sha256=observe.hashlib.sha256(b'diff\n').hexdigest(), arm_seconds=110)
            entry = dict(qualifier=observe.checksum(qualifier), variants=[variant])
            def read():
                (root/'approved.json').write_text(json.dumps({'B':None, 'I':entry, 'S':None}))
                return screen.manifest('I', root)
            self.assertEqual(read()[1], [variant])
            with self.assertRaisesRegex(ValueError, 'restricted'):
                screen.manifest('C', root)
            variant['workloads'] = ['settings']
            with self.assertRaisesRegex(ValueError,'scope'):
                read()
            variant['workloads'] = ['fittings']
            diff.write_text('["changed"]')
            with self.assertRaisesRegex(ValueError,'Patch changed'):
                read()

    def test_patch_scope(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            subprocess.run(['git','init','--quiet',td],check=True)
            (root/'one').write_text('before\n')
            (root/'two').write_text('before\n')
            subprocess.run(['git','add','--','one','two'],cwd=root,check=True)
            tree = subprocess.check_output(['git','write-tree'],cwd=root,text=True).strip()
            diff=root/'fixture.patch'
            one='--- a/one\n+++ b/one\n@@ -1 +1 @@\n-before\n+after\n'
            diff.write_text(one)
            with patch.object(screen,'PIN',tree), patch.dict('os.environ',GIT_DIR=str(root/'.git'),GIT_WORK_TREE=td):
                self.assertEqual(screen.candidate(diff,'one'),b'after\n')
                with self.assertRaisesRegex(ValueError,'scope'):
                    screen.candidate(diff,'two')
                diff.write_text(one+one.replace('one','two'))
                with self.assertRaisesRegex(ValueError,'scope'):
                    screen.candidate(diff,'one')
            self.assertEqual((root/'one').read_text(),'before\n')

    def test_diagnostic(self):
        fault = 'rowWindow is empty for no rows\nGRID_EMPTY_7DC1\n'
        frame = '  at rowWindow (packages/bim-grid/src/virtual.ts:15:31)\n'
        root = Path('/consumer')
        self.assertTrue(observe.red_frame(fault+frame,31,root))
        self.assertTrue(observe.red_frame(fault+frame.replace('(', '(/consumer/'),31,root))
        for wrong in (frame, fault, fault+frame.replace('(', '(/producer/'),
                      fault+frame+frame.replace('(', '(/producer/'),
                      fault+frame.replace(':15:',':16:'), fault+frame.replace(':31',':32')):
            self.assertFalse(observe.red_frame(wrong,31,root))

    def test_outcomes(self):
        row = dict(ancestorTitles=['group'], title='case', fullName='group case', status='passed',
                   invocations=1, numPassingAsserts=2, location=dict(line=21,column=3))
        suite = dict(name=str(Path.cwd()/'fixture.ts'),status='passed',assertionResults=[row])
        data = dict(testResults=[suite], numTotalTestSuites=1, numTotalTests=1, wasInterrupted=False,
                    numRuntimeErrorTestSuites=0, snapshot={'matched':1})
        a=observe.inventory(data,['fixture.ts'])
        ref={}
        observe.equivalent(a,'cold',ref)
        b=copy.deepcopy(a)
        b['suites']['fixture.ts'][1][0][-1]['line']+=1
        self.assertNotEqual(observe.hash_json(a), observe.hash_json(b))
        observe.equivalent(b,'warm',ref)
        b['suites']['fixture.ts'][1][0][3]-=1
        with self.assertRaisesRegex(ValueError,'outcome drift'):
            observe.equivalent(b,'warm',ref)
        data['testResults'].append(suite)
        with self.assertRaisesRegex(ValueError,'Duplicate'):
            observe.inventory(data,['fixture.ts'])

    def test_confirmation(self):
        self.assertEqual(screen.manifest('C'), screen.manifest('I'))
        variant, = screen.manifest('C')[1]
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root/'fixture'
            target.write_bytes(b'stock')
            seen = []
            def measure(ctx, paths, cache, oracle, evidence, ref):
                self.assertEqual(ctx['phase'], 'confirm')
                self.assertFalse(cache.exists())
                self.assertEqual(target.read_bytes(), b'stock' if ctx['arm']=='A' else b'trial')
                seen.append((ctx['pair'], ctx['arm']))
                return {'warm_exit': 10000 if ctx['arm']=='A' else 8000, 'cold_exit': 12000}
            with patch.object(screen,'check_base'), patch.object(screen,'iteration',measure):
                screen.compare(variant,'fittings',target,b'trial',{},root,10**11,'job','confirm')
            self.assertEqual(seen, [(i//2+1, arm) for i,arm in enumerate('BAABBAAB')])
            self.assertEqual(target.read_bytes(), b'stock')
            self.assertEqual(len(list((root/'scores').glob('*.json'))), 2)
            path = next((root/'metrics').glob('*warm_exit*'))
            rows = [json.loads(s) for s in path.read_text().splitlines()]
            with self.assertRaisesRegex(ValueError, 'Incomplete'):
                score(rows[:-1], 'confirm', 'I1', 'fittings', 'warm_exit')

    def test_pairing(self):
        for lane, workloads in screen.LANES.items():
            for workload in workloads:
                with self.subTest(lane=lane,workload=workload), tempfile.TemporaryDirectory() as td:
                    root=Path(td)
                    target=root/'fixture'
                    target.write_bytes(b'stock')
                    seen=[]
                    def measure(ctx,paths,cache,oracle,evidence,ref):
                        seen.append((ctx['pair'],ctx['arm'],target.read_bytes()))
                        self.assertFalse(cache.exists())
                        metric={'fault':'red','ordinary':'cold_exit'}.get(workload,'warm_exit')
                        return {metric:10000 if ctx['arm']=='A' else 8000}
                    variant={'id':lane+'1','sha256':'c'*64,'arm_seconds':30}
                    with patch.object(screen,'check_base'), patch.object(screen,'iteration',measure):
                        screen.compare(variant,workload,target,b'trial',{},root,10**11,'job')
                    self.assertEqual(seen,[(1,'A',b'stock'),(1,'B',b'trial'),
                                           (2,'B',b'trial'),(2,'A',b'stock')])
                    self.assertEqual(target.read_bytes(),b'stock')
                    result=json.loads(next((root/'scores').glob('*.json')).read_text())
                    self.assertEqual(result['median_saving_ms'],2000)
                    self.assertEqual(result['timing_gate'],'met')
                    rows=[json.loads(s) for s in next((root/'metrics').glob('*')).read_text().splitlines()]
                    for invalid in (rows[:-1], [dict(rows[0],job='other')]+rows[1:]):
                        with self.assertRaises(ValueError):
                            score(invalid,'screen',variant['id'],workload,result['metric'])


if __name__ == '__main__':
    unittest.main()
