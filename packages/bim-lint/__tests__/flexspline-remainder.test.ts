// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { proveFlexsplineRemainder } from "../src/geometry/flexspline-remainder";
import { checkFlexsplineRemainderWitness } from "../src/geometry/flexspline-remainder-witness";

const base={meanRadiusMm:20,amplitudeMm:.35,cos2:[0,0] as const,budgetMm:.01};
const sha=(x:unknown)=>`sha256:${sha256HexOf(canonicalJson(x))}`;
function seal(w:ReturnType<typeof proveFlexsplineRemainder>) {
  const {boundMm,...claims}=w.obstacles;
  const head={schema:w.schema,kind:w.kind,travelDigest:sha(w.travel),obstacleDigest:sha(claims)};
  const body={...head,travel:w.travel,obstacles:{...claims,boundMm}};
  return {...body,digest:sha(head),storedDigest:sha(body)};
}

describe("ellipse obstacle remainder, not a nonlinear flexspline equilibrium",()=>{
  it.each([[-1,-1],[-1,1],[-.8,-.7],[-.25,.25],[.99,1],[0,0],[1,1]] as const)("encloses independent polar-radius evaluations over %s..%s",(a,b)=>{
    const w=proveFlexsplineRemainder({...base,cos2:[a,b]});
    const [lo,hi]=w.obstacles.boundMm!;
    for(let j=0;j<=60;j++){
      const c=a+(b-a)*j/60, r=base.meanRadiusMm, e=base.amplitudeMm/r;
      const polar=r*(1+e*c)-r*(1-e*e)/Math.sqrt(1-2*e*c+e*e);
      expect(polar).toBeGreaterThanOrEqual(lo-2e-14);
      expect(polar).toBeLessThanOrEqual(hi+2e-14);
    }
    expect(checkFlexsplineRemainderWitness(w).ok).toBe(true);
  });
  it("separates a bound met, a concrete budget failure and unsupported eccentricity",()=>{
    expect(proveFlexsplineRemainder(base).obstacles.status).toBe("met");
    expect(proveFlexsplineRemainder({...base,budgetMm:.001}).obstacles.status).toBe("short");
    const bad=proveFlexsplineRemainder({...base,amplitudeMm:4});
    expect(bad.travel.verified).toBeNull();
    expect(checkFlexsplineRemainderWitness(bad)).toMatchObject({ok:true,status:"not proven"});
  });
  it.each([
    ["narrow correction", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.obstacles.boundMm=[0,.001];}],
    ["over-wide but declared met", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.obstacles.boundMm=[0,1];}],
    ["fake loaded equilibrium", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.obstacles.equilibrium="met";}],
    ["fake tooth closure", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.obstacles.toothContact="met";}],
    ["wrong budget", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.travel.input.budgetMm=.001;}],
    ["wrong coordinate box", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.travel.input.cos2=[-1,1];}],
    ["fake unsupported coverage", (w:ReturnType<typeof proveFlexsplineRemainder>)=>{w.travel.input.amplitudeMm=8;}],
  ] as const)("rejects re-sealed %s",(_,edit)=>{
    const w=proveFlexsplineRemainder(base);edit(w);
    expect(checkFlexsplineRemainderWitness(seal(w))).toMatchObject({ok:false});
  });
});
