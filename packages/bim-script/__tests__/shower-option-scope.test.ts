// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { PackSet, installedFirstPartyPacks, withPackSet } from "@permitzip/bim-pack/runtime";
import { serverProtocol } from "@permitzip/bim-sync";
import { defineScript, runScript, sliceModel, type ScriptDefinition } from "@permitzip/bim-script";
import { RESIDENTIAL_PACK, RESIDENTIAL_MANIFEST } from "../../bim-pack-residential/src";
import example,{buildScopeFixture,makeScope,compareScope,contractorScope} from "../examples/opt-in/residential-shower-option-scope";
const model:ModelState={modelId:"scope-model",revision:0 as Revision,elements:{},connections:[],settings:{...DEFAULT_SETTINGS,packs:[{id:RESIDENTIAL_MANIFEST.id,version:RESIDENTIAL_MANIFEST.version}]}};
beforeAll(()=>installFirstPartyAddOns());
async function run(script:ScriptDefinition,values={}){
  const packs=PackSet.create([...installedFirstPartyPacks(),RESIDENTIAL_PACK]);
  return withUpgradePolicy(()=>true,()=>runScript(script,{slice:withPackSet(packs,()=>sliceModel(model,script.manifest.reads,[],serverProtocol().features)),values,packs,scriptHash:"scope-native"}));
}
type Scope=ReturnType<typeof contractorScope>;
it("derives two real selected native alternatives and measured finishes without exposing private pricing or source keys",async()=>{
  const result=await run(example,{audience:"request"});
  const cast=result.report?.[0]?.value as Scope,tiled=result.report?.[1]?.value as Scope;
  expect(result.report).toHaveLength(3);
  for(const r of [cast,tiled]){
    expect(r.status).toBe("ready");expect(r.sourceCoverage).toBe("complete");expect(r.modelId).toBe(model.modelId);
    expect(r.revisionBasis).toBe("working_snapshot");expect(r.savedRevisionEvidence).toBe(false);
    expect(r.priceTotalMinor).toBeNull();expect(r.rows.every(r=>r.amountMinor===null)).toBe(true);
    expect(r.rows.find(x=>x.id==="wall-finish")).toMatchObject({quantity:5,basis:"native_face"});
    expect(r.materialPlanning.find(x=>x.component==="wall-finish")).toMatchObject({installed:5,waste:0.5,packages:3});
    expect(JSON.stringify(r)).not.toMatch(/unitRate|pricedSubtotal|sample-private-book|choiceKey|Synthetic fixture evidence|sources/);
    expect(r.rows.find(x=>x.id==="drain-tie-in")).toMatchObject({quantity:null,basis:"unmeasured"});
  }
  expect(cast.revisionId).toEqual(tiled.revisionId);expect(cast.configurationId).not.toEqual(tiled.configurationId);
  expect(cast.rows.filter(r=>r.id.startsWith("base-")).map(r=>r.id)).toEqual(["base-cast"]);
  expect(tiled.rows.filter(r=>r.id.startsWith("base-")).map(r=>r.id)).toEqual(["base-tiled"]);
  expect(cast.rows.find(r=>r.id==="floor-finish")).toBeUndefined();
  expect(tiled.rows.find(r=>r.id==="floor-finish")).toMatchObject({quantity:2,basis:"native_face"});
  expect(cast.rows.find(r=>r.id==="drain-point")?.ids).toHaveLength(1);
  expect(tiled.rows.find(r=>r.id==="drain-linear")?.ids).toHaveLength(1);
  expect(result.report?.[2]?.value).toEqual(expect.arrayContaining([{id:"floor-finish",unit:"m2",quantityDelta:2,status:"changed"},{id:"drain-tie-in",unit:null,quantityDelta:null,status:"unresolved"}]));
});
it("keeps a separate private fictional material subtotal incomplete",async()=>{
  const result=await run(example,{audience:"owner"});
  expect(result.report).toHaveLength(1);
  expect(result.report?.[0]?.value).toMatchObject({pricedSubtotal:{minor:10000,currency:"USD"},complete:false,unmeasured:expect.arrayContaining(["drain-tie-in"]),unpriced:expect.arrayContaining([expect.objectContaining({group:"scope:floor-finish"}),expect.objectContaining({group:"scope:drain-linear"})])});
});
it("withholds packages for unknown sources and unresolved bindings, rejects refusal, flags same-kind source changes",async()=>{
  const script=defineScript({kind:"layout",reads:{all:true},parameters:{},run(ctx){
    const opts=buildScopeFixture(ctx),plan={"wall-finish":{coversM2:2,wastePercent:10,packageName:"pack",source:"sample evidence"}};
    const ready=makeScope(ctx,opts.cast,plan);
    const unknown=makeScope(ctx,{...opts.tiled,sourceCoverage:"not_checked"},plan);
    expect(unknown.status).toBe("unknown");
    expect(unknown.materialPlanning).toEqual([]);
    expect(unknown.rows.find(r=>r.id==="wall-finish")).toMatchObject({quantity:5,basis:"native_face"});
    expect(unknown.rows.find(r=>r.id==="configuration-unresolved")).toMatchObject({quantity:null,basis:"unmeasured"});
    const difference=compareScope(ready,unknown);
    expect(difference).toEqual(expect.arrayContaining([
      {id:"base-cast",unit:"ea",quantityDelta:null,status:"unresolved"},
      {id:"base-tiled",unit:"ea",quantityDelta:null,status:"unresolved"},
      {id:"floor-finish",unit:"m2",quantityDelta:null,status:"unresolved"},
    ]));
    const altered={...opts.cast,products:opts.cast.products.map(x=>x.kind==="drain"?{...x,source:{kind:"manufacturer_document",reference:"New synthetic source (same dimensions)"}}:x)};
    const changed=makeScope(ctx,altered,plan);
    expect(changed.status).toBe("ready");
    expect(changed.configurationId).not.toBe(ready.configurationId);
    expect(compareScope(ready,changed)).toEqual(expect.arrayContaining([{id:"drain-point",unit:"ea",quantityDelta:0,status:"selection_changed"}]));
    expect(JSON.stringify(contractorScope(changed))).not.toContain("New synthetic source");
    const missing=makeScope(ctx,{...opts.tiled,finishes:opts.tiled.finishes.map(f=>f.id==="wall-finish"?{...f,nativePartId:"not-present"}:f)},plan);
    expect(missing.status).toBe("unknown");expect(missing.materialPlanning).toEqual([]);
    expect(missing.rows.find(r=>r.id==="wall-finish")).toMatchObject({quantity:null,basis:"unmeasured"});
    expect(()=>makeScope(ctx,{...opts.cast,expectedRevisionId:"stale"},plan)).toThrow(/non-refused/);
    expect(()=>makeScope(ctx,{...opts.tiled,drain:{...opts.tiled.drain,linear:{axis:"x",offsetMm:9999,startMm:650,endMm:1350}}},plan)).toThrow(/non-refused/);
  }});
  await run(script);
});
