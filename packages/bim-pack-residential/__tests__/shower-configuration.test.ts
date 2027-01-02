// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { asElementId, asRevision, DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { WHOLE_MODEL_READ_SCOPE } from "@permitzip/bim-pack/runtime";
import { previewShowerConfiguration, SHOWER_CONFIGURATION_READ, type ShowerConfigurationInput } from "../src/shower-configuration";
const model: ModelState = { modelId: "synthetic-alcove", revision: asRevision(4), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
const document = { kind: "manufacturer_document", reference: "Synthetic fixture document: declared only" } as const;
const product = (id: string, kind: "base" | "drain" | "valve" | "outlet" | "finish") => ({ id, kind, label: "Synthetic " + id, source: document });
function sample(): ShowerConfigurationInput {
  return {
    requestedModeId: "combined", sourceCoverage: "complete",
    base: { kind: "cast", lengthMm: 1500, widthMm: 900, wetAssembly: true, productId: "base-choice" },
    drain: { id: "drain", kind: "linear", productId: "channel-choice", linear: { axis: "x", offsetMm: 450, startMm: 400, endMm: 1100 }, point: { xMm: 750, yMm: 450 } },
    valve: { id: "valve", productId: "valve-choice", routing: { source: document, allowedGroupSets: [["rain"], ["rain", "pair"]] } },
    groups: [{ id: "rain", outletIds: ["rain"] }, { id: "pair", outletIds: ["low", "high"] }],
    outlets: [{ id: "rain", groupId: "rain", productId: "rain-choice" }, { id: "low", groupId: "pair", productId: "spray-choice" }, { id: "high", groupId: "pair", productId: "spray-choice" }],
    modes: [{id:"rain-only",groupIds:["rain"]},{id:"combined",groupIds:["rain","pair"]}],
    finishes: [{id:"custom-finish",surfaceId:"wet-floor",form:"solid",productId:"finish-user-product"}],
    products: [
      { ...product("base-choice","base"), dimensionsMm:{length:1500,width:900}, compatibility:{baseKinds:["cast"],drainKinds:["linear"],wetArea:true} },
      { ...product("channel-choice","drain"), dimensionsMm:{length:700,width:40}, compatibility:{drainKinds:["linear"],wetArea:true} },
      { ...product("valve-choice","valve"), dimensionsMm:{width:100,height:100}, compatibility:{valvePorts:2,simultaneousGroups:2} },
      { ...product("rain-choice","outlet"), dimensionsMm:{width:250,height:100} },
      { ...product("spray-choice","outlet"), dimensionsMm:{width:40,height:40} },
      { ...product("finish-user-product","finish"), dimensionsMm:{length:900,width:1500}, compatibility:{wetArea:true}, vendor:"Arbitrary supplied label",sku:"CUSTOM" },
    ],
  };
}
const preview = (m:ModelState, raw:unknown) => previewShowerConfiguration(m,raw,WHOLE_MODEL_READ_SCOPE);
describe("residential shower configuration preview",()=>{
  it("ignores even malformed stale point values for a selected linear drain; never edits the model",()=>{
    const before=JSON.stringify(model);
    const p=sample();
    const a=preview(model,p);
    const b=preview(model,{...p,drain:{...p.drain,point:{xMm:"stale garbage",yMm:-100}}});
    expect(a.status).toBe("ready");expect(a).toEqual(b);
    expect(a.effective?.drain).toEqual({id:"drain",kind:"linear",productId:"channel-choice",linear:{axis:"x",offsetMm:450,startMm:400,endMm:1100}});
    expect(a.effective?.mode.outletIds).toEqual(["high","low","rain"]);
    expect(a.commands).toEqual([]);expect(a.externalSourcesVerified).toBe(false);expect(a.engineeringApproval).toBe(false);
    expect(JSON.stringify(model)).toBe(before);
  });
  it("accepts a documented point option, ignores stale linear state and normalizes effective ordering",()=>{
    const p=sample();
    const pointChoice: ShowerConfigurationInput = {...p,
      drain:{...p.drain,kind:"point",productId:"point-choice",point:{xMm:750,yMm:450}},
      products:p.products.map(x=>x.kind==="base"?{...x,compatibility:{...x.compatibility,drainKinds:["point"]}}:x.kind==="drain"?{...x,id:"point-choice",dimensionsMm:{diameter:50},compatibility:{drainKinds:["point"],wetArea:true}}:x),
    };
    const a=preview(model,pointChoice);
    const b=preview(model,{...pointChoice,drain:{...pointChoice.drain,linear:"not part of this choice"},
      products:[...pointChoice.products].reverse(),groups:[...pointChoice.groups].reverse(),outlets:[...pointChoice.outlets].reverse()});
    expect(a.status).toBe("ready");expect(a).toEqual(b);
    expect(a.effective?.drain).toEqual({id:"drain",kind:"point",productId:"point-choice",point:{xMm:750,yMm:450}});
  });
  it("refuses active malformed point or linear, out-of-base lines, documented incompatible cast/drain or mismatched fixed dimensions",()=>{
    const p=sample();
    for(const bad of [
      {...p,drain:{...p.drain,kind:"point",point:{xMm:0,yMm:50}}},
      {...p,drain:{...p.drain,linear:{axis:"x",offsetMm:450,startMm:1100,endMm:400}}},
      {...p,drain:{...p.drain,linear:{axis:"x",offsetMm:901,startMm:400,endMm:1100}}},
      {...p,base:{...p.base,kind:"prefabricated"}},
      {...p,base:{...p.base,lengthMm:1450}},
    ]){
      const r=preview(model,bad);
      expect(r).toMatchObject({status:"refused",effective:null,configurationId:null,commands:[]});
    }
  });
  it("casts and wet finishes stay unknown with absent/unverified product sources or missing dimensions, incomplete coverage never ready",()=>{
    const p=sample();
    const noEvidence={...p,products:p.products.map(x=>x.kind==="base"?{...x,source:{kind:"agent" as const},dimensionsMm:undefined}:x)};
    const r=preview(model,noEvidence);
    expect(r.status).toBe("unknown");expect(r.effective?.base.kind).toBe("cast");
    expect(r.declaredSourceCoverage).toBe("complete");expect(r.sourceCoverage).toBe("incomplete");
    expect(r.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({field:"base.wetAssembly",status:"unknown"}),
      expect.objectContaining({field:"base.dimensionsMm.length",status:"unknown"}),
      expect.objectContaining({field:"base.source",status:"unknown"}),
    ]));
    const incomplete=preview(model,{...p,sourceCoverage:"not_checked"});
    expect(incomplete.status).toBe("unknown");
    const missing=preview(model,{...p,finishes:[{...p.finishes[0]!,productId:"unprovided-sku"}]});
    expect(missing.status).toBe("unknown");expect(missing.commands).toEqual([]);
  });
  it("retains both or neither of a paired group, refuses ambiguous membership and incompatible documented selector routing",()=>{
    const p=sample(); const rain=preview(model,{...p,requestedModeId:"rain-only"});
    expect(rain.effective?.mode.outletIds).toEqual(["rain"]);
    expect(rain.effective?.products.some(x=>x.id==="spray-choice")).toBe(false);
    const bad={...p,groups:[p.groups[0]!,{id:"pair",outletIds:["low"]}]};
    expect(preview(model,bad).status).toBe("refused");
    const routing={...p.valve,routing:{source:document,allowedGroupSets:[["rain"]]}};
    expect(preview(model,{...p,valve:routing}).status).toBe("refused");
    const unknownRouting={...p.valve,routing:undefined};
    expect(preview(model,{...p,valve:unknownRouting}).status).toBe("unknown");
  });
  it("binds preview to the exact native snapshot, survives JSON round trip and refuses stale expected IDs without edits",()=>{
    const p=sample(), a=preview(model,p);
    const reopened=JSON.parse(JSON.stringify(model)) as ModelState;
    expect(preview(reopened,p)).toEqual(a);
    expect(preview(model,{...p,expectedRevisionId:a.revisionId,expectedConfigurationId:a.configurationId})).toEqual(a);
    expect(preview({...model,revision:asRevision(5)},{...p,expectedRevisionId:a.revisionId})).toMatchObject({status:"refused",effective:null,commands:[]});
    expect(preview(model,{...p,requestedModeId:"rain-only",expectedConfigurationId:a.configurationId})).toMatchObject({status:"refused",effective:null,commands:[]});
    expect(previewShowerConfiguration(model,p)).toMatchObject({status:"refused",effective:null,commands:[],revisionId:"unproven",savedRevisionEvidence:false});
    expect(previewShowerConfiguration(model,p,{complete:false,holdsAll:()=>false})).toMatchObject({status:"refused",effective:null,commands:[]});
    expect(SHOWER_CONFIGURATION_READ.run(model,p)).toMatchObject({status:"refused",effective:null,savedRevisionEvidence:false});
    expect(SHOWER_CONFIGURATION_READ.run(model,p,WHOLE_MODEL_READ_SCOPE)).toEqual(a);
    expect(a.savedRevisionEvidence).toBe(true);
    // A working model can have deletes even when no current record is reported changed.
    const working = previewShowerConfiguration(model,p,{...WHOLE_MODEL_READ_SCOPE,unsaved:()=>false});
    expect(working).toMatchObject({revisionBasis:"working_snapshot",savedRevisionEvidence:false,unsavedRecordIds:[]});
    const withLevel:ModelState = {...model,elements:{level:{id:asElementId("level"),kind:"level",version:1,authoredRev:{},name:"Example level",elevationMm:0}}};
    const unsaved=previewShowerConfiguration(withLevel,p,{...WHOLE_MODEL_READ_SCOPE,unsaved:id=>id==="level"});
    expect(unsaved).toMatchObject({revisionBasis:"working_snapshot",savedRevisionEvidence:false,unsavedRecordIds:["level"]});
    expect(unsaved.revisionId).not.toEqual(a.revisionId);
  });
});
