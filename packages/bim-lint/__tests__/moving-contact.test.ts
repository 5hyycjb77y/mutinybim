// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { checkMovingContactWitness as read } from "../src/geometry/moving-contact-witness";
import { fixedSpragConeControl, MOVING_CONTACT_PRESETS as presets, movingContactCell,
  proveMovingContact as solve } from "../src/geometry/moving-contact";

describe("moving unilateral contact",()=>{
  test.each([["met","met",null],["short","short","witnessed-limit"],["unknown","not proven","unsupported-domain"]] as const)(
    "replay %s as plain JSON",(key,verdict,stop)=>{
      const w=JSON.parse(JSON.stringify(solve(presets[key])));
      expect(w.obstacles.stop).toBe(stop);
      expect(read(w)).toEqual({ok:true,verdict});
    });
  test("analytic crossing, migrated profile points, separation, slip and force",()=>{
    const {obstacles:o}=solve(presets.met), [lo,hi]=o.transitions![0]!.driver;
    expect(lo).toBeLessThan(2-Math.sqrt(3));
    expect(hi).toBeGreaterThan(2-Math.sqrt(3));
    expect(hi-lo).toBeLessThanOrEqual(1/4096);
    const [early,,advance,ret]=o.phaseBounds;
    expect(early!.bounds.gapMm[0]).toBeGreaterThan(0);
    expect(early!.bounds.normalN[0]).toBe(0);
    expect(early!.bounds.normalN[1]).toBeLessThan(1e-300);
    expect(advance!.bounds.gapMm[1]).toBe(0);
    expect(advance!.bounds.normalN[0]).toBeGreaterThan(0);
    expect(advance!.bounds.slipDxPerRadMm[1]).toBeLessThan(0);
    expect(advance!.mode).toBe("sliding-left");
    expect(ret!.mode).toBe("sliding-right");
    expect(o.turnSlipDirection).toBe("not proven");
    expect(o.whole!.normalN[1]).toBeCloseTo(7.36,12);
    expect(o.whole!.dragN[1]).toBeCloseTo(1.84,12);
    const a=movingContactCell(presets.met,[.2,.2]),b=movingContactCell(presets.met,[.75,.75]);
    expect(a.diskLocalUnitRadius[0][1]).toBeLessThan(b.diskLocalUnitRadius[0][0]);
    expect(a.faceSupportMm[0][0]).toBeGreaterThan(b.faceSupportMm[0][1]);
    expect(()=>movingContactCell(presets.met,[.75,.8])).toThrow(RangeError);
  });
  test("grazing at endpoint does not invent engagement",()=>{
    const w=solve({...presets.met,travel:[0,.5],eccentricityMm:5,followerStopMm:14});
    expect(w.obstacles.stop).toBe("crossing-not-bracketed");
    expect(read(w)).toEqual({ok:true,verdict:"not proven"});
  });
  test("M343 cone trap: both surfaces must be checked; two passing cones still cannot prove overrun",()=>{
    const a=fixedSpragConeControl([.45,.5]);
    expect(a.insideStatus).toBe("short");
    expect(a.outsideStatus).toBe("met");
    expect(a.inside[0]).toBeLessThanOrEqual(416/745);
    expect(a.outside[1]).toBeGreaterThanOrEqual(320/791);
    const b=fixedSpragConeControl([.60,.65]);
    expect([b.insideStatus,b.outsideStatus,b.overrun]).toEqual(["met","met","not proven"]);
  });
  const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
  type Mutable=Record<string,any>; // Intentional mutation of deserialized untrusted JSON.
  const reseal=(w:Mutable)=>{
    const {phaseBounds:_,whole:__,...claims}=w.obstacles;
    w.travelDigest=sha(w.travel);w.obstacleDigest=sha(claims);
    const {digest:___,storedDigest:____,travel,obstacles,...head}=w;
    w.digest=sha(head);w.storedDigest=sha({...head,travel,obstacles});
  };
  const attacks:[string,(w:Mutable)=>void][]=[
    ["missing phase",w=>{w.obstacles.phaseBounds.pop();}],
    ["reordered phases",w=>{w.obstacles.phaseBounds.reverse();}],
    ["shortened coverage",w=>{w.obstacles.phaseBounds[0].driver[0]=.1;}],
    ["altered rotation",w=>{w.obstacles.phaseBounds[0].bounds.diskParameter[1]=.1;}],
    ["flipped normal",w=>{w.obstacles.whole.outwardNormal[1]=-1;}],
    ["static disk point",w=>{w.obstacles.whole.diskLocalUnitRadius[0]=[0,0];}],
    ["static face point",w=>{w.obstacles.whole.faceSupportMm[0]=[0,0];}],
    ["inward-rounded gap",w=>{w.obstacles.whole.gapMm[1]=1;}],
    ["force suppression",w=>{w.obstacles.whole.normalN[1]=.1;}],
    ["drag suppression",w=>{w.obstacles.whole.dragN[1]=.1;}],
    ["fabricated slip",w=>{w.obstacles.whole.slipDxPerRadMm=[0,2];}],
    ["fabricated turning mode",w=>{w.obstacles.turnSlipDirection="sticking";}],
    ["fabricated transition",w=>{w.obstacles.transitions[0].driver=[.1,.10001];}],
    ["lower cap",w=>{w.travel.input.maxDragN=.1;w.obstacles.rows[3].limit=.1;}],
    ["higher spring force",w=>{w.travel.input.stiffnessNPerMm=[25,30];}],
    ["higher friction",w=>{w.travel.input.mu=[.5,.75];}],
    ["unverified extent",w=>{w.travel.verified=[0,1];}],
    ["fabricated limit breach",w=>{w.obstacles.rows[3].status="short";w.obstacles.rows[3].at=.75;w.obstacles.verdict="short";w.obstacles.stop="witnessed-limit";w.travel.verified=null;}],
  ];
  test.each(attacks)("rejects resealed %s",(_name,mutate)=>{
    const w=JSON.parse(JSON.stringify(solve(presets.met)));mutate(w);reseal(w);
    expect(read(w).ok).toBe(false);
  });
});
