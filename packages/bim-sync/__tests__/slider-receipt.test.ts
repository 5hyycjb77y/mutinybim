/** @jest-environment node */
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalJson, PARTS_SAVED_SLIDER_FEATURE, savedSliderStatus } from "@permitzip/bim-kernel";
import { InMemoryBranchHost } from "../src";
import { clientProtocol } from "../src/protocol-version";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { showcaseSavedSliderSheet } from "../../bim-first-party/src/seed/showcase-saved-slider";
import { avery, settle } from "./support/b8-branch-host";

const childId = "showcase-slider-shuttle";
const file = process.env.RUNNER_TEMP + "/slider-host.json";
const phase = process.env.RECEIPT;
const initial = () => twoLevels("receipt-1719").head;
const fixture = showcaseSavedSliderSheet().filter(c=>c.type==="place_part" || c.type==="set_straight_slider");
const reopen = () => InMemoryBranchHost.start(initial(), {}, null, {}, JSON.parse(readFileSync(file, "utf8")));
async function send(host, command, id) {
  const head = await host.main.store.head();
  return host.main.sequencer.submit({actor:avery, command, idempotencyKey:id, baseRevision:head.revision});
}
if (phase === "save") test("persist an authored G-440 relation without the checker", async () => {
  const host = await InMemoryBranchHost.start(initial());
  for(const [i, cmd] of fixture.entries()) expect(await send(host,cmd,"fixture-write-"+i)).toMatchObject({status:"committed"});
  expect(savedSliderStatus(await host.main.store.head(),childId)).toMatchObject({state:"aligned",attachment:{parked:"Home"}});
  writeFileSync(file, JSON.stringify(await host.snapshot()));
});
if (phase === "restart") {
  test("fresh server host restores the relation and can park without the checker", async () => {
    const host=await reopen();
    const before=await host.main.store.head();
    expect(canonicalJson(before)).toEqual(canonicalJson(JSON.parse(readFileSync(file,"utf8")).main.head));
    expect(savedSliderStatus(before,childId)).toMatchObject({state:"aligned",attachment:{parked:"Home"}});
    expect(await send(host,{type:"park_straight_slider",childId,at:"Transfer"},"park-after-restart")).toMatchObject({status:"committed"});
    expect(savedSliderStatus(await host.main.store.head(),childId)).toMatchObject({state:"aligned",attachment:{parked:"Transfer"}});
  });
  test.each(["detach","undo"])("peer missing the saved-slider feature cannot erase an existing relation via %s",async mode=>{
    const host=await reopen();
    const before=await host.main.store.head();
    const hub=host.main.hub;
    const messages=[];
    const conn={id:"older",send:(s:string)=>messages.push(JSON.parse(s))};
    hub.join(conn,{actorId:avery.id,canWrite:true});
    const protocol=clientProtocol();
    await hub.handle(conn,JSON.stringify({type:"hello",actor:avery,lastRevision:-1,protocol:{...protocol,features:protocol.features.filter(f=>f!==PARTS_SAVED_SLIDER_FEATURE)}}));
    await settle();
    expect(messages.map(m=>m.type)).toContain("welcome");
    expect(hub.everyoneReads(PARTS_SAVED_SLIDER_FEATURE)).toBe(false);
    const command=mode==="detach"?{type:"set_straight_slider",childId,attachment:null}:{type:"undo",revision:before.revision};
    const idempotencyKey="older-peer-"+mode;
    await hub.handle(conn,JSON.stringify({type:"command",request:{actor:avery,baseRevision:before.revision,command,idempotencyKey}}));
    await settle();
    const result=messages.find(m=>m.type==="outcome"&&m.idempotencyKey===idempotencyKey)?.outcome;
    expect(result).toBeDefined();
    console.log("compatibility",mode,result.status,savedSliderStatus(await host.main.store.head(),childId).state);
    expect(result.status).toBe("rejected");
    if(mode==="undo") expect(result.error).toMatchObject({code:"undo_refused",elementIds:[childId]});
    expect(canonicalJson(await host.main.store.head())).toEqual(canonicalJson(before));
    const other=await send(host,{type:"create_level",levelId:"other",name:"Other",elevationMm:6000},"add-unrelated");
    expect(other.status).toBe("committed");
    expect(await send(host,{type:"undo",revision:other.revision},"undo-unrelated")).toMatchObject({status:"committed"});
    expect(savedSliderStatus(await host.main.store.head(),childId).state).toBe("aligned");
    hub.leave(conn);
    expect(await send(host,command,"current-"+mode)).toMatchObject({status:"committed"});
    expect(savedSliderStatus(await host.main.store.head(),childId).state).toBe("absent");
  });
}
if (phase==="inventory") test("only inventory attestation changes the answer for the same saved G-440 geometry",async()=>{
  const {checkResolvedSliderTravel,linkedMoveBounds}=await import("@permitzip/bim-moves");
  const host=await reopen();
  const m=await host.main.store.head();
  const status=savedSliderStatus(m,childId);
  if(status.state!=="aligned") throw Error(status.state);
  const check=(complete:boolean)=>checkResolvedSliderTravel(m,status.resolution,linkedMoveBounds([],complete));
  expect(check(true)).toMatchObject({state:"clear",contacts:[],unresolved:[]});
  expect(check(false)).toMatchObject({state:"not-proven",contacts:[],unresolved:["$linked-inventory"]});
  expect(check(true)).toMatchObject({state:"clear",contacts:[],unresolved:[]});
});
