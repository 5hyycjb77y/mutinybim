"""Offline tests of profile accounting and failure behavior using synthetic inputs."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import lint_profile as p


def sample(timed):
    facts=[{'hash':f'{i:064x}','rule':'example','severity':'info'} for i in range(95)]
    rows=[]
    for side in ('project','plain','project'):
        stale={'hash':'f'*64,'rule':'linked-detail-stale','severity':'warning' if side=='plain' else 'error'}
        bucket={'ms':20,'peak':15,'calls':2}
        buckets={k:bucket for k in ('rule/labels-collide-on-sheet','sheet/scene')} if timed else {}
        rows.append(dict(facts=[stale]+copy.deepcopy(facts),side=side,check=25,build=1,
                         buckets=buckets,sheetCount=2))
    return rows


class ProfileChecks(unittest.TestCase):
    def test_anchor_and_scope(self):
        probes=dict(p.instrumentation())
        self.assertEqual(set(probes),{p.ENGINE,p.PROOF,p.VIEWS})
        self.assertEqual(p.observe_test().count(b'  it("'),4)
        self.assertEqual(probes[p.VIEWS].count(b'__drawDoc('),2)
        self.assertEqual(probes[p.PROOF].count(b'__drawDoc('),2)

    def test_preserve_results(self):
        ref={}
        p.validate(sample(False),False,ref)
        p.validate(sample(True),True,ref)
        for mode in ('duplicate','late','reorder','dropped','no-probe','nested','same-count'):
            rows=sample(True)
            a=rows[2]['facts']
            if mode=='duplicate': a.append(a[-1])
            if mode=='same-count': a[-1]=a[-2]
            if mode=='late': a[0]['severity']='warning'
            if mode=='reorder': a.reverse()
            if mode=='dropped': a.pop()
            if mode=='no-probe': rows[2]['buckets']={}
            if mode=='nested': rows[2]['check']=2
            with self.assertRaises(ValueError):
                p.validate(rows,True,ref)

    def test_project_is_not_its_own_oracle(self):
        rows=sample(False)
        for r in rows[::2]:
            r['facts'][-1]=r['facts'][-2]
        with self.assertRaisesRegex(ValueError,'multiplicities'):
            p.validate(rows,False,{})

    def test_profile_privacy_and_nesting(self):
        def node(i,path,name,children):
            return dict(id=i,callFrame=dict(url=path.as_uri(),functionName=name),children=children)
        engine=p.ENGINE.resolve()
        view=p.VIEWS.resolve()
        raw=dict(nodes=[node(1,engine,'check',[2]),node(2,view,'drawPlan',[3]),
                        node(3,Path('/outside/private.ts'),'exclude',[])],samples=[1,2,3,3])
        with tempfile.TemporaryDirectory() as folder,patch.object(p.controls,'record') as record:
            tmp=Path(folder)
            (tmp/'demo.cpuprofile').write_text(json.dumps(raw))
            p.hot_frames(tmp)
            facts=record.call_args.kwargs
            self.assertEqual(facts['samples'],4)
            self.assertEqual(facts['deepest'],[((str(p.VIEWS),'drawPlan'),3)])
            self.assertNotIn('private',json.dumps(facts))


if __name__=='__main__':
    unittest.main()
