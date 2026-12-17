// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { latchInput,latchPose,proveLockLatch,type LatchInput,type LockLatchReceipt } from "../src/geometry/r25-m029-latch";
import { checkLockLatch } from "../src/geometry/r25-m029-latch-witness";

const defaults={guard:true,insideSpring:true,outsideSpring:true,handing:"L",fitOffsetMm:0} as const;
const base=latchInput(defaults);
const run=(changes:Partial<LatchInput>={})=>{
  const input={...base,...changes},answer=proveLockLatch(input);
  expect(checkLockLatch(JSON.parse(JSON.stringify(answer)),input)).toBe(true);
  return answer;
};
const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
const reseal=(r:LockLatchReceipt)=>{
  const {digest,storedDigest,geometry,forces,...claims}=r;
  expect(digest).toBeDefined(); expect(storedDigest).toBeDefined();
  return {...r,digest:sha(claims),storedDigest:sha({...claims,geometry,forces})};
};
describe("M029 • split hubs / yoke / latch",()=>{
  it("reaches exact full throw, free and independently driven",()=>{
    const r=run();
    expect(r.status).toBe("met");
    expect(r.geometry?.yokeFaceXmm).toEqual([62,74]);
    expect(r.forces).toMatchObject({normalMaxN:22.75,strikeMaxN:18.125,stopReactionN:[30.5,40],
      insideHub:{returnMarginNmm:16,torqueMaxNmm:397.15625},
      outsideHub:{returnMarginNmm:16,torqueMaxNmm:397.15625},
      restoreN:{yoke:.5,latch:2.5,blade:1,plunger:.75},returnArmMinMm:8.125});
    expect(latchPose(base,0,0,0,4)).toMatchObject({guardOverlapMm:1,guardLiftMm:0,latchMm:0});
    expect(latchPose(base,.5,0,0,4)).toMatchObject({insidePinMm:[72,51],outsidePinMm:[60,45],
      guardOverlapMm:0,latchMm:10,insideGapMm:0,outsideGapMm:12});
    expect(latchPose(base,0,.5,0,4)).toMatchObject({latchMm:10,insideGapMm:12,outsideGapMm:0});
    expect(latchPose(base,0,0,12,4)).toMatchObject({latchMm:10,insideGapMm:12,outsideGapMm:12});
    expect(latchPose(base,0,0,2,4)).toMatchObject({guardLiftMm:2,latchMm:0,guardOverlapMm:0});
    expect(latchPose(base,0,0,0,0)).toMatchObject({guardLiftMm:2,latchMm:0,guardOverlapMm:0});
  });
  it("Bilinear independent drive grid: both pin gaps, max law, square and stroke",()=>{
    let worst=0;
    for(let u=0;u<=32;u++)for(let v=0;v<=32;v++)for(const p of [0,2,4])for(const k of [0,1,5,12]){
      const f=latchPose(base,u/64,v/64,k,p);
      const s=f.yokeMm;
      // sin(theta/2)=t/sqrt(1+t²); Pythagorean identity for the pin.
      const t=Math.max(u,v)/64, z=t/Math.sqrt(1+t*t);
      const delta=Math.abs(s-Math.max(k,30*z*Math.sqrt(1-z*z)));
      const drift=(pin:readonly number[])=>Math.abs(Math.hypot(pin[0]!-60,pin[1]!-60)-15);
      worst=Math.max(worst,delta,drift(f.insidePinMm),drift(f.outsidePinMm));
      if(Math.min(f.insideGapMm,f.outsideGapMm,s-k)!==0||f.latchMm*f.guardOverlapMm!==0||
         f.latchMm>10||s>12||f.guardLiftMm<2-p/2)throw Error("Unilateral contact violated");
    }
    expect(worst).toBeLessThan(2e-13);
  });
  it("cross-checks stroke force caps and pin/flat moments against the two piecewise maps",()=>{
    const f=run().forces!;
    let margin=Infinity;
    for(const p of [0,4])for(let k=0;k<=1024;k++){
      const t=k/2048;
      const {yokeMm:s,latchMm:b,guardLiftMm:g,insidePinMm:[x,y]}=latchPose(base,t,0,0,p);
      const N=(1.25+s*.25+.5)+(s>=2?4+b+.5:0)+(s<=2&&p===4?2+g*.5+.5:0);
      const torque=N*(60-y+.0625*(x+2-60))+24+16*t+4;
      margin=Math.min(margin,f.normalMaxN-N,f.insideHub.torqueMaxNmm-torque,
        60-y-.0625*(x+2-60)-f.returnArmMinMm);
    }
    expect(margin).toBeGreaterThanOrEqual(0);
  });
  it("mirrors the bevel and rejects a wrong-hand approach",()=>{
    const right=latchInput({...defaults,handing:"R"});
    expect(run(right).geometry?.bevelZmm).toEqual([4,-4]);
    expect(run(right).status).toBe("met");
    expect(run({bevel:"R"})).toMatchObject({status:"short",stop:"strikeCloses",
      geometry:{bevelZmm:[4,-4],strikeTraverseMm:8}});
  });
  it.each(["inside","outside"] as const)("isolates a missing %s spring",side=>{
    const r=run({[side+"Spring"]:false});
    const free=side==="inside"?r.forces?.insideHub:r.forces?.outsideHub;
    expect(free?.failure?.gapRatioMm).toEqual([84,17]);
    expect(r.status).toBe("short");
    expect(r.capabilities).toMatchObject({[side+"Returns"]:"short",
      [side==="inside"?"outsideReturns":"insideReturns"]:"met",insideRetracts:"met",outsideRetracts:"met"});
    const p=latchPose(base,.25,.5,0,4);
    expect(p.insideGapMm).toBeCloseTo(84/17,12);
  });
  it("removing guard fails static end load, not operating stroke",()=>{
    const r=run({guard:false});
    expect(r.status).toBe("short");expect(r.forces?.noGuardNetMinN).toBe(20.5);
    expect(r.capabilities).toMatchObject({guardHolds:"short",insideRetracts:"met",outsideRetracts:"met"});
    expect(run({guard:false,endLoadN:[0,1]}).status).toBe("not proven");
  });
  it("rest load outside the tooth domain is not a predicted break",()=>{
    expect(run({endLoadN:[60,60]}).status).toBe("met");
    expect(run({endLoadN:[60,60.0625]})).toMatchObject({status:"not proven",stop:"guardHolds",verifiedRange:null});
  });
  it("too little torque even to start, vs ambiguous budget",()=>{
    expect(run({leverBudgetNmm:34}).status).toBe("short");
    expect(run({leverBudgetNmm:35}).status).toBe("not proven");
    expect(run({yokeBudgetN:0}).capabilities.yokeRetracts).toBe("short");
    expect(run({yokeBudgetN:22.75}).capabilities.yokeRetracts).toBe("met");
    expect(run({yokeBudgetN:22.6875}).capabilities.yokeRetracts).toBe("not proven");
  });
  it.each([{fitOffsetMm:.5},{pinMu:[0,.6]},{latchPreloadN:[2,1]},{bearingDragNmm:[0,.01]},
    {leverBudgetNmm:-1}] as Partial<LatchInput>[])("out-of-chart input never earns a capability: %j",changes=>{
    const r=run(changes);
    expect(Object.values(r.capabilities).every(v=>v==="not proven")).toBe(true);
    expect(r.geometry).toBeNull();expect(r.forces).toBeNull();
  });
  it("no fictitious return against guide drag",()=>{
    expect(run({guideDragN:[0,1]}).capabilities.latchReturns).toBe("not proven");
    expect(run({bearingDragNmm:[0,20]}).capabilities.outsideReturns).toBe("not proven");
  });
  it("snapshot is isolated; correct receipt for another kit is not this kit's evidence",()=>{
    const preload:[number,number]=[5,10];
    const r=run({hubPreloadNmm:preload});preload[0]=0;
    expect(r.input.hubPreloadNmm).toEqual([5,10]);
    expect(checkLockLatch(r,base)).toBe(false);
    expect(checkLockLatch(r)).toBe(true);
  });
  it("finite shape and pose domains",()=>{
    expect(()=>proveLockLatch({...base,guideDragN:[0,NaN]})).toThrow();
    expect(()=>latchPose(base,.51,0,0,4)).toThrow();
    expect(()=>latchPose(base,0,0,0,Infinity)).toThrow();
    expect(checkLockLatch({})).toBe(false);
    expect(checkLockLatch(null)).toBe(false);
  });
  const changes:[string,(x:LockLatchReceipt)=>void][]=[
    ["arm",r=>{r.geometry!.pinArmMm[0]=8;}],["radius",r=>{r.geometry!.pinRadiusMm=3;}],
    ["pivot",r=>{r.geometry!.centreMm[0]=59;}],["bevel",r=>{r.geometry!.bevelZmm.reverse();}],
    ["abutment",r=>{r.geometry!.closedOverlapMm=0;}],["clearance",r=>{r.geometry!.releaseReserveMm=0;}],
    ["stroke",r=>{r.geometry!.stages[1]!.latch[1]=11;}],["face",r=>{r.geometry!.yokeFaceYmm[1]=48;}],
    ["first motion",r=>{r.geometry!.stages[0]!.closedLift=null;}],
    ["inside torque",r=>{r.forces!.insideHub.torqueMaxNmm=0;}],
    ["outside torque",r=>{r.forces!.outsideHub.torqueMaxNmm=0;}],
    ["return",r=>{r.forces!.outsideHub.returnMarginNmm=100;}],["plunger",r=>{r.forces!.plungerN=0;}],
    ["load",r=>{r.forces!.normalMaxN=0;}],["friction",r=>{r.forces!.returnArmMinMm=9;}],
    ["guide",r=>{r.forces!.restoreN.latch=0;}],["strike",r=>{r.forces!.strikeMaxN=1;}],
    ["shoulder",r=>{r.forces!.stopReactionN=null;}],["travel",r=>{r.verifiedRange!.insideT[1]=.6;}],
    ["omit witness",r=>{r.forces=null;}],["invent failure",r=>{r.capabilities.insideReturns="short";}],
    ["missing tooth",r=>{r.input.guard=false;}],["missing spring",r=>{r.input.insideSpring=false;}],
    ["overload",r=>{r.input.endLoadN=[80,90];}],["lost motion",r=>{r.geometry!.stages[0]!.s[1]=1;}]
  ];
  it.each(changes)("refuses re-sealed substitution: %s",(_,mutate)=>{
    const r=run();mutate(r);
    expect(checkLockLatch(reseal(r))).toBe(false);
  });
  it("rejects re-sealed promotion of a spring failure",()=>{
    const r=run({outsideSpring:false});
    r.status="met";r.capabilities.outsideReturns="met";r.stop=null;
    r.verifiedRange=r.requestedRange;
    expect(checkLockLatch(reseal(r))).toBe(false);
  });
});
