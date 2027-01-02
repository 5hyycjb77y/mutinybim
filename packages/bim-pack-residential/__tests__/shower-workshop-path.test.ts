// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { DEFAULT_SETTINGS, asRevision, executeCommand, withUpgradePolicy, type ModelState } from "@permitzip/bim-kernel";
import { PackSet, WHOLE_MODEL_READ_SCOPE, installedFirstPartyPacks, withPackSet } from "@permitzip/bim-pack/runtime";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { resolveValues, runScript, sliceModel } from "@permitzip/bim-script";
import { serverProtocol } from "@permitzip/bim-sync";
import example from "../../bim-script/examples/opt-in/residential-shower-workshop-path-preview";
import { RESIDENTIAL_PACK, RESIDENTIAL_MANIFEST } from "../src/index";
import { SHOWER_WORKSHOP_PATH_READ_ID, workshopPathPreview } from "../src/shower-workshop-path";
import { PACK_READ_POINT } from "@permitzip/bim-pack/runtime";

beforeAll(()=>installFirstPartyAddOns());
const blank:ModelState={modelId:"synthetic-shower-workshop",revision:asRevision(0),elements:{},connections:[],settings:DEFAULT_SETTINGS};
it("is not a default read and refuses unproven scope",()=>{
  const builtin=PackSet.create([...installedFirstPartyPacks()]);
  expect(builtin.items(PACK_READ_POINT).some(r=>r.id===SHOWER_WORKSHOP_PATH_READ_ID)).toBe(false);
  expect(workshopPathPreview(blank,{},undefined)).toMatchObject({status:"refused",geometryComplete:false,trace:null});
});
it("reads the actual model and selected connectors, follows the changed native door pose, never self-attests or implies saved working evidence",async()=>{
  const opted=PackSet.create([...installedFirstPartyPacks(),RESIDENTIAL_PACK]);
  const m={...blank,settings:{...blank.settings,packs:[{id:RESIDENTIAL_MANIFEST.id,version:RESIDENTIAL_MANIFEST.version}]}};
  const out=await withUpgradePolicy(()=>true,()=>runScript(example,{slice:withPackSet(opted,()=>sliceModel(m,example.manifest.reads,[],serverProtocol().features)),values:resolveValues(example.manifest,{}),scriptHash:"native-workshop",packs:opted}));
  expect(out.kind).toBe("edits");
  if(out.kind!=="edits")throw Error("Expected native layout edits");
  const r=Object.fromEntries((out.report??[]).map(x=>[x.label,x.value]));
  expect(r["Closed authored pose"]).toMatchObject({status:"sampled_declared_geometry",geometryComplete:true,savedRevisionEvidence:false,counts:{samples:49,hits:49,exteriorBeforeHit:0}});
  expect(r["Open authored pose"]).toMatchObject({status:"incomplete",geometryComplete:true,counts:{samples:49,hits:35,noHit:14,exteriorBeforeHit:49}});
  expect(r["Combined authored mode"]).toMatchObject({geometryComplete:true,counts:{samples:98,hits:69,noHit:29,exteriorBeforeHit:98}});
  expect(r["Stale pose rejected"]).toMatchObject({status:"refused",geometryComplete:false});
  expect(r["Same-label stale source rejected"]).toMatchObject({status:"refused",geometryComplete:false});
  expect(r["Missing authored source"]).toMatchObject({status:"incomplete",geometryComplete:false,counts:null});
  expect(r["Unsupported body withheld"]).toMatchObject({status:"incomplete",geometryComplete:false,counts:{exteriorUnresolved:49}});
  const saved=withUpgradePolicy(()=>true,()=>withPackSet(opted,()=>out.batches.flatMap(b=>b.commands).reduce((model,command)=>{
    const next=executeCommand(model,command);
    if(!next.ok)throw Error(next.error.message);
    return next.model;
  },m as ModelState)));
  const read=()=>withPackSet(opted,()=>workshopPathPreview(saved,r["Synthetic replay inputs"],WHOLE_MODEL_READ_SCOPE));
  const result=read();
  expect(result).toMatchObject({geometryComplete:true,preview:{revisionBasis:"saved_snapshot",savedRevisionEvidence:true},trace:{counts:{exteriorBeforeHit:49}}});
  expect(read()).toEqual(result);
  expect(result.physicalContainment).toBe("not_proven");
},120000);
