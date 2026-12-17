// SPDX-License-Identifier: Apache-2.0
import {
  BLIND051_PRESETS as presets, blind051Fixture, solveBlind051, readBlind051, sealBlind051, type Blind051Receipt,
} from "../src/geometry/r25-m051";
import { blind051Stages } from "../src/geometry/r25-m051-witness";
import { evaluateGraph, type Band } from "../src/geometry/joint-graph-witness";
import { routeTensionQuestion } from "../src/geometry/routed-tension-witness";

const fresh = <T>(v:T):T=>JSON.parse(JSON.stringify(v));
const good = solveBlind051(presets.met), short = solveBlind051(presets.short);
const stop = solveBlind051(presets.unknown), partial = solveBlind051(presets.partial);
const inside = (v:number,[lo,hi]:Band) => expect(lo<=v && v<=hi).toBe(true);

describe("M051 · Venetian blind over closed pickup slabs",()=>{
  test.each([good,short,stop,partial])("native JSON replay %#", w=>{
    expect(readBlind051(fresh(w),w.input)).toEqual({status:"ok",answer:w.answer});
  });
  test("one clear domain; every pad bears and every tape runs between matching eyes",()=>{
    expect(good.answer).toMatchObject({verdict:"met",verifiedM:[0,.105],verifiedEndIncluded:true});
    const stages=blind051Stages(presets.met);
    expect(stages).toHaveLength(5);
    for (const {fixture,bounds,count} of stages) {
      const slab=good.answer.slabs[count]!, {graph}=fixture;
      expect(slab.summary.verified).toEqual([bounds,[-28,28]]);
      expect(graph.pairs).toHaveLength(6);
      expect(graph.bodies.filter(b=>b.id.includes("detent"))).toHaveLength(10);
      const pads=graph.bodies.filter(b=>/(front|back)/.test(b.id));
      expect(pads).toHaveLength(16);
      for (const b of pads) {
        const {center,half}=b.shape;
        expect(center[2]+half[2]).toBe(-1/1024);
        expect(Math.abs(center[0])+half[0]).toBeLessThan(9/32);
        expect(Math.abs(center[1])+half[1]).toBeLessThan(1/64);
      }
      const {eyes,spans}=slab.contacts!;
      for (let i=0;i<4;i++) {
        const j=i+1;
        expect(eyes[i]!.map(a=>a.point)).toEqual(eyes[j]!.map(a=>a.point));
        expect(spans[i]!.support).toBe(j>count?"taut ladder":"detents");
        inside(Math.max(j-count,0)/4,spans[i]!.tensionN);
        if(j<=count) expect(spans[i]!.tensionN).toEqual([0,0]);
      }
    }
  });
  test("closed forms: every exchange is position-continuous, support transfers, lift tension stays 3–4.2 N",()=>{
    // Use dyadic heights so subtracting two independently rounded centres is exact.
    for (const stage of blind051Stages(blind051Fixture({liftM:27/256}))) {
      const {request,measurements}=routeTensionQuestion(stage.fixture);
      for (const lift of stage.bounds) for(const tilt of [-28,0,28]) {
        const {expr}=evaluateGraph(request.graph,[[lift,lift],[tilt,tilt]],[]);
        for (const m of measurements) {
          inside(1-lift,expr(m.length).v);
          inside(3,expr(m.signedN).v); inside(4.2,expr(m.signedN).v);
        }
        for (let j=1;j<=4;j++) {
          const z=.25+Math.max(j/32,lift+j/128);
          inside(z,expr({op:"point",frame:2*j+1,point:[0,0,0],axis:2}).v);
          const zNext=.25+Math.max((j+1)/32,lift+(j+1)/128);
          inside(zNext-z,expr(stage.attachments[j-1]!.gapM).v);
        }
        // 4 tape legs at the header plus 2 bearing stacks share all 4 N.
        const head=expr(stage.attachments[3]!.loadN).v;
        inside((4-stage.count)/4,head);
        const seat=request.graph.hooks.require.find(r=>r.id==="Seat 1 per detent N");
        if(seat) inside(stage.count/2,expr(seat.value).v);
      }
    }
  });
  test("last pickup: each detent takes two nominal newtons even at the terminal face",()=>{
    expect(short.answer).toMatchObject({verdict:"short",verifiedM:[0,.09375],verifiedEndIncluded:false,
      failure:{id:"Seat 1 per detent N",at:[[.09375,.105],[-28,28]],relation:"<=",limit:1.6}});
    inside(2,short.answer.failure!.measured);
    expect(short.answer.failure!.measured[0]).toBeGreaterThan(1.6);
    expect(solveBlind051({...presets.short,liftM:.09375}).answer.verdict).toBe("short");
    expect(solveBlind051({...presets.short,liftM:.09374}).answer.verdict).toBe("met");
  });
  test("missing clearance, unresolved grip and unsupported slack never become a blocked slat",()=>{
    expect(stop.answer).toMatchObject({verdict:"not proven",verifiedM:null,failure:null});
    expect(partial.answer).toMatchObject({verdict:"not proven",verifiedM:[0,.0234375],verifiedEndIncluded:false});
    expect(partial.answer.stop).toContain("Fold 1");
    expect(partial.answer.slabs.at(-1)!.contacts).toBeNull();
    expect(solveBlind051(blind051Fixture({tiltDeg:35})).answer.verdict).toBe("not proven");
    expect(solveBlind051(blind051Fixture({cordFreeM:[1.1,1.2]})).answer.stop).toContain("slack support");
  });
  test("slip on a real subcell and tensile overload both give signed witnesses",()=>{
    const slip=solveBlind051(blind051Fixture({padMu:[.1,.15]}));
    expect(slip.answer.verdict).toBe("short");
    expect(slip.answer.failure!.measured[1]).toBeLessThan(0);
    expect(slip.answer.failure!.id).toContain("grip");
    expect(solveBlind051(blind051Fixture({tapeN:[0,.8]})).answer.failure!.id).toBe("Span 4 per tape N");
  });
  test("invalid declarations held; a proof is detached and optionally pinned",()=>{
    expect(()=>solveBlind051(blind051Fixture({tiltDeg:Infinity}))).toThrow();
    expect(()=>solveBlind051(blind051Fixture({padMu:[.8,.5]}))).toThrow();
    expect(readBlind051(good,presets.short).status).toBe("rejected");
    const f=blind051Fixture(),w=solveBlind051(f);
    f.tiltDeg=50;
    expect(readBlind051(w,presets.met).status).toBe("ok");
  });
});

// All edits are re-sealed on both surfaces. The checker must rebuild
// geometry, branch coverage and loads, not rely on a stale digest or pin.
const changes: [string, (w:Blind051Receipt)=>void][]=[
  ["excess tilt",w=>{w.input.tiltDeg=54;}],
  ["missed fourth pickup",w=>{w.input.liftM=.09;}],
  ["slack lift cord",w=>{w.input.cordFreeM=[1.1,1.2];}],
  ["weak detents",w=>{w.input.detentCapN=1;}],
  ["missing pocket",w=>{w.input.pocketM=.004;}],
  ["slippery pad",w=>{w.input.padMu=[.1,.15];}],
  ["broken ribbon",w=>{w.input.tapeN=[0,.01];}],
  ["underpowered hold",w=>{w.input.holdCapN=.5;}],
  ["light spring",w=>{w.input.cordRateNPerM=[1,2];}],
  ["overweight stack",w=>{w.input.slatWeightN=[3,4];}],
  ["glass intrusion",w=>{w.input.glassYM=.011;}],
  ["unwitnessed last layer",w=>{w.entries.pop();}],
  ["removed bearing evidence",w=>{w.answer.slabs[1]!.contacts!.spans.pop();}],
  ["moved eye",w=>{w.answer.slabs[0]!.contacts!.eyes[0]![1]!.point=[0,0,0];}],
  ["lost vertical reaction",w=>{w.answer.slabs[0]!.contacts!.spans[3]!.tensionN=[0,0];}],
  ["invented tension on gathered tape",w=>{w.answer.slabs[4]!.contacts!.spans[3]!.tensionN=[1,2];}],
  ["unloaded supporting pad",w=>{w.answer.slabs[1]!.contacts!.reaction.find(r=>r.id.includes("Front pad"))!.bandN=[0,0];}],
  ["wrong gap",w=>{w.answer.slabs[2]!.contacts!.spans[2]!.gapM=[0,0];}],
  ["shift pickup cut",w=>{w.answer.slabs[2]!.bounds=[0,.05];}],
  ["hang after transfer",w=>{w.answer.slabs[4]!.contacts!.spans[0]!.support="taut ladder";}],
  ["wrong G2 separator",w=>{Object.assign(w.entries[0]!.tree,{planes:Array(6).fill([1,0,0])});}],
  ["invented prefix",w=>{w.entries[0]!.summary.prefix=4;}],
];
test.each(changes)("reject re-sealed physical tamper: %s",(_,edit)=>{
  const w=fresh(good);
  edit(w);
  expect(readBlind051(sealBlind051(w)).status).toBe("rejected");
});
