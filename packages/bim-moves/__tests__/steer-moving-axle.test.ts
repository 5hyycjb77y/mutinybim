// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { movingAxleFixture, proveMovingAxleSlew } from "../src/geometry/steer-moving-axle";
import { checkMovingAxleSlewWitness } from "../src/geometry/steer-moving-axle-witness";

const pass=proveMovingAxleSlew(movingAxleFixture);
const block=proveMovingAxleSlew({...movingAxleFixture,obstacles:[{id:"post",rect:[650,680,110,145]}]});
const refused=proveMovingAxleSlew({...movingAxleFixture,hingeLimitRad:.2});
const touch=proveMovingAxleSlew({...movingAxleFixture,obstacles:[{id:"edge",rect:[-150,-145,130,131]}]});
const back=proveMovingAxleSlew({...movingAxleFixture,frontTravelMm:-460,toRad:-.22,obstacles:[]});
const hash=(v:unknown)=>`sha256:${sha256HexOf(canonicalJson(v))}`;
function seal(w:ReturnType<typeof proveMovingAxleSlew>){
  const {digest:_d,storedDigest:_s,travel,obstacles,...header}=w;
  const head={...header,travelDigest:hash(travel),obstacleDigest:hash(obstacles)};
  return {...head,travel,obstacles,digest:hash(head),storedDigest:hash({...head,travel,obstacles})};
}
describe("unequal articulated axle spans with a moving front axle",()=>{
  it("certifies the full program or a clear prefix, a strict collision, or neither",()=>{
    expect(pass.travel.verifiedRange).toEqual([0,1]);
    expect(pass.obstacles.verdict).toBe("clear");
    expect(block.obstacles.contact).toMatchObject({time:.328125,body:"front",obstacle:"post"});
    expect(block.travel.verifiedRange).toEqual([0,.2890625]);
    expect(refused.travel.hinge.status).toBe("short");
    expect(refused.travel.verifiedRange).toBeNull();
    expect(touch.obstacles.verdict).toBe("not proven");
    expect(touch.obstacles.contact).toBeNull();
    expect(back.obstacles.verdict).toBe("clear");
    for(const w of [pass,block,refused,touch,back])expect(checkMovingAxleSlewWitness(JSON.parse(JSON.stringify(w))).ok).toBe(true);
  });
  it("numerically cross-checks the witnessed point under the rear rolling constraint",()=>{
    const witness=block.obstacles.contact!;
    const i=movingAxleFixture, a=i.spanFrontMm,b=i.spanRearMm,v=i.frontTravelMm,w=i.toRad-i.fromRad;
    let th=0,x=0,y=0;const n=2048,dt=witness.time/n;
    const turn=(t:number)=>{
      const g=i.fromRad+t*w;
      return (v*Math.sin(g)+b*w)/(b+a*Math.cos(g));
    };
    for(let k=0;k<n;k++){
      const t=k*dt, m=turn(t+dt/2), mid=th+dt/2*m;
      x+=dt*v*Math.cos(mid);y+=dt*v*Math.sin(mid);th+=dt*m;
    }
    const [wx,wy]=witness.point, dx=wx-(x-a*Math.cos(th)),dy=wy-(y-a*Math.sin(th));
    const u=dx*Math.cos(th)+dy*Math.sin(th), z=-dx*Math.sin(th)+dy*Math.cos(th);
    expect(u).toBeGreaterThan(i.frontBody[0]);
    expect(u).toBeLessThan(i.frontBody[1]);
    expect(z).toBeGreaterThan(i.frontBody[2]);
    expect(z).toBeLessThan(i.frontBody[3]);
    const g=i.fromRad+w*witness.time, yawRate=turn(witness.time);
    expect(v*Math.sin(g)-a*Math.cos(g)*yawRate-b*(yawRate-w)).toBeCloseTo(0,10);
    expect(v*Math.cos(g)+a*yawRate*Math.sin(g)).toBeGreaterThan(0);
  });
  const cases=[
    {...pass,travel:{...pass.travel,verifiedRange:null}},
    {...pass,travel:{...pass.travel,requestedRange:[0,.5]}},
    {...pass,travel:{...pass.travel,verifiedRange:[0,.123]}},
    {...pass,travel:{...pass.travel,input:{...pass.travel.input,steps:50}}},
    {...pass,travel:{...pass.travel,input:{...pass.travel.input,spanRearMm:movingAxleFixture.spanFrontMm}}},
    {...pass,travel:{...pass.travel,input:{...pass.travel.input,frontTravelMm:0}}},
    {...pass,travel:{...pass.travel,input:{...pass.travel.input,hingeLimitRad:0}}},
    {...pass,obstacles:{...pass.obstacles,items:block.obstacles.items}},
    {...pass,obstacles:{...pass.obstacles,verdict:"blocked"}},
    {...pass,assumptions:[]},
    {...block,obstacles:{...block.obstacles,contact:{...block.obstacles.contact,time:.25}}},
    {...block,obstacles:{...block.obstacles,contact:{...block.obstacles.contact,point:[666,128]}}},
    {...block,obstacles:{...block.obstacles,contact:{...block.obstacles.contact,body:"rear"}}},
    {...block,obstacles:{...block.obstacles,contact:{...block.obstacles.contact,obstacle:"missing"}}},
    {...block,travel:{...block.travel,verifiedRange:[0,.5]}},
  ];
  test.each(cases)("rejects re-sealed tamper %#",(w)=>{
    expect(checkMovingAxleSlewWitness(seal(w as ReturnType<typeof proveMovingAxleSlew>)).ok).toBe(false);
  });
});
