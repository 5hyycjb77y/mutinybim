/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { proveToolExchange, readToolExchange, TOOL_EXCHANGE_PRESETS, type ToolExchangeWitness } from "../src/geometry/tool-exchange";
import { bindsToolExchangeWitness } from "../src/geometry/tool-exchange-witness";

const fixture = TOOL_EXCHANGE_PRESETS.met;
const replay = (w: ToolExchangeWitness) => JSON.parse(JSON.stringify(w)) as ToolExchangeWitness;
const json = (w: ToolExchangeWitness) => JSON.parse(JSON.stringify(w)) as Record<string, any>; // tamper wire, not TS model

it.each([["met", "clear"], ["short", "blocked"], ["unknown", "not_proven"]] as const)(
  "%s replays from serialized data as %s", (preset, verdict) => {
    const w = replay(proveToolExchange(TOOL_EXCHANGE_PRESETS[preset]));
    const a = readToolExchange(w);
    expect(a.status).toBe("ok");
    expect(w.native.summary.verdict).toBe(verdict);
  });
it("proves the full path only for unconditionally overlapped grips", () => {
  const w = proveToolExchange(fixture);
  expect(w.native.summary.verified).toEqual([[0, 12]]);
  expect(fixture.release[0] - fixture.acquire[1]).toBe(2);
  expect(TOOL_EXCHANGE_PRESETS.short.acquire[0] - TOOL_EXCHANGE_PRESETS.short.release[1]).toBe(2);
  const gap = proveToolExchange(TOOL_EXCHANGE_PRESETS.short);
  expect(gap.native.summary.failure).toBe("positive grip overlap");
  expect(gap.native.summary.verified).toBeNull();
});
it("never upgrades a zero guaranteed overlap to clear", () => {
  const w = proveToolExchange({...fixture, acquire:[4, 7], release:[7, 8]});
  expect(w.native.summary.verdict).not.toBe("clear");
});
it("never adds independent holder capacities to clear an individually short gripper", () => {
  const w = proveToolExchange({...fixture, receivingN:[14, 16], retainedN:[100, 120]});
  expect(w.native.summary).toMatchObject({verdict:"blocked",failure:"incoming gripper can hold alone"});
});
it("supports equality for a capacity lower bound, not for strict overlap", () => {
  expect(proveToolExchange({...fixture, retainedN:[30, 40]}).native.summary.verdict).toBe("clear");
});
it("reads declared overlap of exact 2 ticks and binds uncertainty to the actual graph", () => {
  const w = proveToolExchange(fixture);
  expect(w.native.request.graph.lash).toEqual([[4,5],[7,8],[50,70],[45,65]]);
  expect(w.native.request.graph.hooks?.require).toHaveLength(3);
});
it("rejects handover outside dock, reversed timings, and zero load", () => {
  expect(()=>proveToolExchange({...fixture, acquire:[3, 4]})).toThrow(/dwell/);
  expect(()=>proveToolExchange({...fixture, acquire:[7, 6]})).toThrow(/dwell/);
  expect(()=>proveToolExchange({...fixture, loadN:0})).toThrow(/positive/);
});
it("detaches recorded question from later fixture edits", () => {
  const x = { ...fixture, acquire: [4, 5] as [number, number] };
  const w = proveToolExchange(x);
  x.acquire[0]=8;
  expect(readToolExchange(w).status).toBe("ok");
  expect(w.input.acquire[0]).toBe(4);
});
const tamper: ReadonlyArray<readonly [string,(x:Record<string,any>)=>void]> = [
  ["actual load", x=>{x.input.loadN=70;}],
  ["acquisition time",x=>{x.input.acquire=[7,8];}],
  ["release time",x=>{x.input.release=[4,4];}],
  ["capacity",x=>{x.input.receivingN=[1,2];}],
  ["undeclared attribute",x=>{x.input.thirdHolder=true;}],
  ["request motion",x=>{x.native.request.motion={kind:"reach"};}],
  ["cam dwell",x=>{x.native.request.graph.joints[0].q[0].knots[3][0]=8;}],
  ["kinematic frame",x=>{x.native.request.graph.joints[1].at[0]=0;}],
  ["incorrect plunge stroke",x=>{x.native.request.graph.joints[1].q[0].knots[3][1]=.2;}],
  ["hook deletion",x=>{x.native.request.graph.hooks.require.pop();}],
  ["strictness",x=>{x.native.request.graph.hooks.require[0].relation=">=";}],
  ["force limit",x=>{x.native.request.graph.hooks.require[1].limit=0;}],
  ["range shrink",x=>{x.native.request.graph.drivers[0].range[1]=3;}],
  ["summary forged",x=>{x.native.summary.verdict="blocked";}],
  ["range forged",x=>{x.native.summary.verified=[[0,11]];}],
  ["partition removed",x=>{x.native.proof=[];}],
];
it.each(tamper)("refuses %s tamper without relying on a checksum", (_label, edit) => {
  const y = json(proveToolExchange(fixture));
  edit(y);
  expect(readToolExchange(y).status).toBe("rejected");
});
it("does not mistake a fixture bind for a completed independent replay", () => {
  const y = json(proveToolExchange(fixture));
  y.native.proof=[];
  expect(bindsToolExchangeWitness(y)).toBe(true);
  expect(readToolExchange(y).status).toBe("rejected");
});
