/** @jest-environment node */
import { scenario } from "./cases";
import { registry } from "./generate";
import { session } from "./session";
import { ddmin } from "./shrink";

const settings = { seed:17, steps:12, every:3 };
describe("editing properties",()=>{
  it.each([17,23,101])("fixed seed %i",async seed=>{
    const r=await session({...settings,seed});
    expect(r.failures).toEqual([]);
    expect(r.checks["merge.same"]).toBe(1);
    expect(r.committed).toBeGreaterThanOrEqual(9);
    expect(r.checks.unwind).toBe(1);
    expect(r.checks.reads).toBeGreaterThan(0);
  });
  it("replays the same session",async()=>{
    const a=await session(settings),b=await session(settings);
    expect(a.trace).toEqual(b.trace);
    expect(a.modelHash).toBe(b.modelHash);
    expect(registry.some(r=>r.from==="add-on")).toBe(true);
  });
  it("detects a planted fault at each boundary",async()=>{
    for (const plant of ["command","undo","save","lint","geometry","reads","merge"]) {
      const r=await session({...settings,trace:scenario(plant==="merge"?"same":"room",0),every:1,plant});
      expect(r.failures.map(f=>f.oracle)).toContain(plant);
    }
  });
  it("keeps an intervening obstacle move ahead of the stale Set",async()=>{
    const r=await session({...settings,every:1,trace:scenario("stale",0)});
    expect(r.failures).toEqual([]);
    expect(r.checks.stale).toBe(1);
    expect(r.committed).toBe(5);
  });
  it("reduces to essential steps and terminates for all or no matches", async()=>{
    const items=[1,2,3,4,5,6];
    expect(await ddmin(items,async xs=>xs.includes(2)&&xs.includes(5))).toEqual([2,5]);
    expect(await ddmin(items,async()=>false)).toEqual(items);
    expect(await ddmin(items,async()=>true)).toEqual([]);
  });
});
