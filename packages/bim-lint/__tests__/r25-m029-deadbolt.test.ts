// SPDX-License-Identifier: Apache-2.0
import { lockKit } from "../src/geometry/r25-m029-case";
import { readLockDeadbolt, solveLockDeadbolt } from "../src/geometry/r25-m029-deadbolt";
import { proveLockLatch, latchInput } from "../src/geometry/r25-m029-latch";
import { checkLockLatch } from "../src/geometry/r25-m029-latch-witness";

const kit = lockKit();
const withLink = solveLockDeadbolt(kit);

test("12 mm throw, two positive end flats and a 3:2 slope, not a free slider", () => {
  expect(readLockDeadbolt(JSON.parse(JSON.stringify(withLink)), kit)).toBe(true);
  expect(withLink).toMatchObject({verdict:"met",holds:"met",coupled:"met",travelMm:12,insidePullMm:12});
  const c = withLink.proof!.cells;
  expect(c.map(r => r.withdrawalMm)).toEqual([[0,0],[0,12],[12,12]]);
  expect(c.map(r => r.holder?.guaranteed ?? [])).toEqual([["thrown"],[],["parked"]]);
  // Ramp: opposing 3 N plus dog <=1 N, pad at 24/4 N. Virtual
  // work gives 12 N, and the force triangle gives 4²+6²=52 N².
  expect(c[1]!.effortN).toEqual([.5 - 1/64, 12 + 1/64]);
  expect(c[1]!.normalPeakSquaredN2).toEqual([52 - 1/64, 52 + 1/64]);
  expect(c[1]!.takeoffNmm[1]).toBeLessThan(240);
});

test("one inside hub stroke: with link observed x=12; without link latch still pulls 10 but bolt stays out", () => {
  for (const link of [true,false]) {
    const k = lockKit({link}), r = solveLockDeadbolt(k);
    const latch = proveLockLatch(latchInput(k));
    expect(checkLockLatch(latch,latchInput(k))).toBe(true);
    expect(latch.capabilities.insideRetracts).toBe("met");
    expect(latch.requestedRange.insideT).toEqual(r.proof!.fixture.hubT);
    expect(latch.geometry!.stages[1]!.latch).toEqual([0,10]);
    expect(readLockDeadbolt(r,k)).toBe(true);
    expect(r.verdict).toBe(link ? "met" : "short");
    expect(r.holds).toBe("met");
    expect(r.proof!.arms!.map(a=>a.remainingMm)).toEqual([link ? 0 : 12, 0]);
    expect(r.proof!.arms!.map(a=>a.afterReturnQ)).toEqual([link ? 12 : 0,12]);
  }
});

test("kit and declared load are caller-bound; inactive cartridge has no stroke", () => {
  const k = lockKit({deadbolt:false,link:false});
  const r = solveLockDeadbolt(k);
  expect(r).toMatchObject({holds:"absent",coupled:"absent",travelMm:null,insidePullMm:null,proof:null});
  expect(readLockDeadbolt(r,k)).toBe(true);
  expect(readLockDeadbolt(withLink,k)).toBe(false);
  expect(readLockDeadbolt(withLink,kit,[30,40])).toBe(false);
  k.link = true;
  expect(readLockDeadbolt(r,k)).toBe(false);
});

test.each([
  [[45,60],"met"], [[60,61],"not proven"], [[65,65],"not proven"],
  [[65.25,70],"short"], [[80,90],"short"], [[30,25],"not proven"], [[0,0],"not proven"],
] as const)("static load %j only, not actuation", (load, verdict) => {
  const r = solveLockDeadbolt(kit,load);
  expect(r.verdict).toBe(verdict);
  expect(readLockDeadbolt(r,kit,load)).toBe(true);
});

test("both handings, both link states and every selector agree through a JSON replay", () => {
  for (const handing of ["R","L"] as const) for (const dog of ["switch","none","fixed"] as const) {
    for (const link of [true,false]) {
      const k = lockKit({handing, dog, link});
      expect(readLockDeadbolt(JSON.parse(JSON.stringify(solveLockDeadbolt(k))), k)).toBe(true);
    }
  }
});

// No digest check here: these attacks are rejected by the component's
// independent equations even when a parent has resealed the container.
test.each([
  ["stroke",13],["dogN.1",0],["fixture.hubRadiusMm",14],["fixture.padMu.0",.1],
  ["fixture.operatingLoadN.1",1],["fixture.bearingN.1",99],["fixture.takeoffLimitNmm",999],
  ["cells.1.q.0",2.25],["cells.1.slope",1],["cells.1.withdrawalMm.1",11],
  ["cells.1.effortN.0",0],["cells.1.effortN.1",11],["cells.1.normalPeakSquaredN2.1",51],
  ["cells.1.takeoffNmm.1",150],["cells.0.holder.guaranteed.0","parked"],
  ["cells.2.holder.supportN.0",50],["cells.2.holder.range.0",10.5],
  ["arms.0.remainingMm",1],["arms.0.afterReturnQ",0],["arms.1.advanceGapMm.1",11],
  ["arms.1.returnGapMm.0",1],["arms.1.initialQ",11],
] as const)("reject altered %s", (path, value) => {
  const forged = structuredClone(withLink);
  const keys = path.split("."), last = keys.pop()!;
  let record = forged.proof as unknown as Record<string,unknown>;
  for (const k of keys) record = record[k] as Record<string,unknown>;
  expect(record[last]).not.toEqual(value);
  record[last] = value;
  expect(readLockDeadbolt(forged,kit)).toBe(false);
});

test("refuse substituted full success on missing link and unsupported load", () => {
  const k = lockKit({link:false});
  expect(readLockDeadbolt({...withLink,kit:k},k)).toBe(false);
  expect(readLockDeadbolt({...withLink,endLoadN:[60,65]},kit,[60,65])).toBe(false);
});
