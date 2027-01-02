// SPDX-License-Identifier: Apache-2.0
/** Residential opt-in cost composition. Use the actual read-only configuration
 * preview; derive quantities from its selected native records, never parallel IDs.
 * Synthetic example; no real product, quote or construction approval. */
import { building, cost, defineScript, equipment, parts, units, type CostSourceDef, type ScriptContext } from "@permitzip/bim-script";

type ProductRef = { readonly id:string; readonly source?:unknown; readonly dimensionsMm?:unknown; readonly compatibility?:unknown };
type ChoiceRef = { readonly productId?:string; readonly nativePartId?:string };
/** Structural projection of the registered reader's effective, selected result.
 * It is obtained only by the ctx.read call; callers do not provide this receipt. */
interface ScopeSelection {
  readonly modelId:string;
  readonly revisionId:string;
  readonly revision:number;
  readonly revisionBasis:"saved_snapshot"|"working_snapshot"|"unproven";
  readonly savedRevisionEvidence:boolean;
  readonly configurationId:string|null;
  readonly status:"ready"|"unknown"|"refused";
  readonly sourceCoverage:"complete"|"incomplete"|"not_checked";
  readonly effective:{
    readonly base:ChoiceRef & {readonly kind:"cast"|"tiled"|"prefabricated";readonly lengthMm:number;readonly widthMm:number};
    readonly drain:ChoiceRef & {readonly kind:"point"|"linear";readonly id:string; readonly point?:unknown;readonly linear?:unknown};
    readonly finishes:readonly (ChoiceRef & {readonly id:string;readonly surfaceId:string;readonly form:string})[];
    readonly products:readonly ProductRef[];
  }|null;
}
export interface ScopePlanning { readonly coversM2:number;readonly wastePercent:number;readonly packageName:string;readonly source:string }
type Row = {
  id:string;label:string;basis:"native_face"|"authored_selection"|"unmeasured"|"excluded"|"by_others";
  quantity:number|null;unit:"m2"|"ea"|null;ids:readonly string[];note:string;
  amountMinor:null;
  /** Internal comparison key. Never included in a contractor or owner-priced report. */
  choiceKey?:string;
};
const percentage=(n:number)=>units.of("ratio",n,"%");
const squareMetres=(n:number)=>units.of("area",n,"m2");
function row(id:string,label:string,basis:Row["basis"],quantity:Row["quantity"],unit:Row["unit"],ids:readonly string[],note:string):Row{
  return {id,label,basis,quantity,unit,ids:[...ids],note,amountMinor:null};
}
const READ="residential.shower_configuration_preview";

/** Obtain the current native preview inside this read-only scope operation.
 * Configuration may be unknown, but no stale or refused receipt is costed. */
export function makeScope(ctx:ScriptContext, input:unknown, planning:Readonly<Record<string, ScopePlanning>>={}){
  const choice=ctx.read<ScopeSelection>(READ,input);
  if(choice.status==="refused" || !choice.effective || !choice.configurationId || choice.revisionBasis==="unproven" || choice.revision!==ctx.model.revision) {
    throw Error("A current non-refused configuration preview is needed before quantities can be requested.");
  }
  // The same synchronous operation has no native edit between preview and takeoff.
  // No caller-transcribed revision hash or binding is accepted.
  const {base,drain,finishes,products}=choice.effective;
  const byProduct=new Map(products.map(p=>[p.id,p]));
  const identity=(v:ChoiceRef, geometry:unknown)=>JSON.stringify([geometry,v.productId ?? null, v.productId ? byProduct.get(v.productId) ?? null:null]);
  const allowPlanning=choice.status==="ready" && choice.sourceCoverage==="complete";
  const allFinishIds=finishes.flatMap(f=>f.nativePartId?[f.nativePartId]:[]);
  if(new Set(allFinishIds).size!==allFinishIds.length) throw Error("Multiple finish selections bind one native record; this example cannot apportion a face.");
  const rows:Row[]=[];
  const recipes:Parameters<typeof cost.finishAssembly>[1]["recipes"][number][]=[];
  for(const f of finishes){
    const record=f.nativePartId?ctx.model.find(f.nativePartId):undefined;
    if(record?.kind==="slab" && base.kind!=="tiled") continue; // base already includes its finish
    // One wall/floor face per selected finish, not a duplicated inferred face list.
    if(!record || !f.nativePartId || (record.kind!=="wall" && record.kind!=="slab")){
      rows.push({...row(f.id,"Selected finish: quantity unresolved","unmeasured",null,"m2",f.nativePartId?[f.nativePartId]:[],"Native wall/floor face not bound or supported."),choiceKey:identity(f,[f.surfaceId,f.form])});continue;
    }
    // A tiled floor must be the selected base face, not an unrelated slab.
    if(record.kind==="slab" && f.nativePartId!==base.nativePartId){
      rows.push({...row(f.id,"Selected floor finish: quantity unresolved","unmeasured",null,"m2",[f.nativePartId],"Floor finish must bind the selected modeled base."),choiceKey:identity(f,[f.surfaceId,f.form])});continue;
    }
    const plan=allowPlanning?planning[f.id]:undefined;
    recipes.push({id:f.id,revision:choice.configurationId,elementIds:[f.nativePartId],lines:[{
      component:f.id,name:f.id,driver:{kind:"face" as const},waste:percentage(plan?.wastePercent??0),
      ...(plan?{covers:squareMetres(plan.coversM2),package:plan.packageName,source:plan.source}:{source:"Quantity only; no package assumptions accepted"}),
    }]});
  }
  const finish=recipes.length?cost.finishAssembly(ctx,{recipes}):{lines:[],purchases:[],notMeasured:[],basis:[]};
  for(const l of finish.lines){
    const f=finishes.find(f=>f.id===l.component);
    if(!f) throw Error("Unmatched selected finish result.");
    const missing=finish.notMeasured.filter(m=>m.recipeId===l.recipeId);
    rows.push({...row(l.component,"Selected finish material",missing.length?"unmeasured":"native_face",missing.length?null:l.installed,"m2",
      [...l.elements.map(e=>e.elementId),...missing.map(m=>m.elementId)],missing.length?"Incomplete native face; do not price partial quantity as full.":"Measured native face; installed quantity excludes waste."),choiceKey:identity(f,[f.surfaceId,f.form])});
  }
  if(!finishes.length) rows.push(row("finish-unassigned","Finish scope not selected","unmeasured",null,"m2",[],"No finish binding supplied."));
  const baseRecord=base.nativePartId?ctx.model.find(base.nativePartId):undefined;
  const drainRecord=drain.nativePartId?ctx.model.find(drain.nativePartId):undefined;
  const baseBound=baseRecord?.kind==="slab"||baseRecord?.kind==="part";
  const drainBound=drainRecord?.kind==="part";
  rows.push({...row("base-"+base.kind,base.kind==="tiled"?"Selected base preparation, excluding separately measured finish":"Selected base (finish included)",baseBound?"authored_selection":"unmeasured",baseBound?1:null,"ea",base.nativePartId?[base.nativePartId]:[],"One selected base; not installed or compatibility approval."),choiceKey:identity(base,[base.kind,base.lengthMm,base.widthMm])});
  rows.push({...row("drain-"+drain.kind,"Selected "+drain.kind+" drain",drainBound?"authored_selection":"unmeasured",drainBound?1:null,"ea",drain.nativePartId?[drain.nativePartId]:[],"One selected native drain; route, flow and installation not proven."),choiceKey:identity(drain,[drain.kind,drain.id,drain.kind==="point"?drain.point:drain.linear])});
  if(choice.status!=="ready" || choice.sourceCoverage!=="complete"){
    rows.push(row("configuration-unresolved","Configuration evidence incomplete","unmeasured",null,null,[],"Product/source scope is unresolved; quantities are partial and package counts withheld."));
  }
  rows.push(row("drain-tie-in","Waste route, fittings and connection labour","unmeasured",null,null,[],"Drain selection does not establish route length."),
    row("site-work","Waterproofing interfaces, backing and existing conditions","unmeasured",null,null,[],"Confirm details and substrate before quotation."),
    row("concealed-repair","Concealed existing-condition repair","excluded",null,null,[],"Separate approval and quote if found."),
    row("electrical","Conditional electrical work","by_others",null,null,[],"Confirm scope and request separate quote if needed."));
  return {
    modelId:choice.modelId, revisionId:choice.revisionId, configurationId:choice.configurationId,
    revisionBasis:choice.revisionBasis,savedRevisionEvidence:choice.savedRevisionEvidence,status:choice.status,sourceCoverage:choice.sourceCoverage,
    rows, priceTotalMinor:null,
    materialPlanning:allowPlanning?finish.purchases.filter(p=>!!planning[p.component]&&!finish.notMeasured.some(m=>m.component===p.component)):[],
    measurementIssues:finish.notMeasured,
  };
}
type Scope=ReturnType<typeof makeScope>;

/** Internal comparison only: unresolved scope is never zero by omission.
 * Same-kind product or source changes are detectable without exposing references. */
export function compareScope(before:Scope,after:Scope){
  if(before.modelId!==after.modelId||before.revisionId!==after.revisionId) throw Error("Compare choices from one native snapshot.");
  const aRows=new Map(before.rows.map(r=>[r.id,r])),bRows=new Map(after.rows.map(r=>[r.id,r]));
  const complete=before.status==="ready"&&after.status==="ready"&&before.sourceCoverage==="complete"&&after.sourceCoverage==="complete";
  return [...new Set([...aRows.keys(),...bRows.keys()])].flatMap((id):{id:string;unit:Row["unit"];quantityDelta:number|null;status:"changed"|"unresolved"|"selection_changed"}[]=>{
    const a=aRows.get(id),b=bRows.get(id),unit=b?.unit??a?.unit??null;
    if(a?.basis==="unmeasured"||b?.basis==="unmeasured") return [{id,unit,quantityDelta:null,status:"unresolved"}];
    if(a && b && a.quantity===null && b.quantity===null) return [];
    if(!complete && (!a||!b || a.basis!=="native_face" || b.basis!=="native_face")){
      return !a||!b||a.choiceKey!==b.choiceKey ? [{id,unit,quantityDelta:null,status:"unresolved"}] : [];
    }
    const delta=(b?.quantity??0)-(a?.quantity??0);
    return delta!==0 ? [{id,unit,quantityDelta:delta,status:"changed"}]
      : a?.choiceKey!==b?.choiceKey ? [{id,unit,quantityDelta:0,status:"selection_changed"}] : [];
  });
}

/** Allowlisted contractor quantities only. Product/source internals, price books
 * and private comparison keys are never spread from the preview or scope. */
export function contractorScope(scope:Scope){
  return {
    modelId:scope.modelId,revisionId:scope.revisionId,revisionBasis:scope.revisionBasis,savedRevisionEvidence:scope.savedRevisionEvidence,
    configurationId:scope.configurationId,status:scope.status,sourceCoverage:scope.sourceCoverage,priceTotalMinor:null,
    rows:scope.rows.map(r=>({id:r.id,label:r.label,basis:r.basis,quantity:r.quantity,unit:r.unit,ids:r.ids,note:r.note,amountMinor:null})),
    materialPlanning:scope.materialPlanning.map(p=>({component:p.component,installed:p.installed,waste:p.waste,packages:p.packages,packageName:p.packageName,coversPerPackage:p.coversPerPackage,spare:p.spare})),
    measurementIssues:scope.measurementIssues,
  };
}
export function estimatePrivately(ctx:ScriptContext,scope:Scope,source:CostSourceDef,reader:string){
  // Unknown selection quantities are not priced as complete authored options.
  const priced:Parameters<typeof cost.priceDelta>[1]=scope.rows.flatMap(r=>r.quantity!==null&&r.unit!==null&&(r.basis==="native_face"||(scope.status==="ready"&&r.basis==="authored_selection"))
    ? [{group:"scope:"+r.id,label:r.label,measure:r.unit==="m2"?"qto.area":"qto.count",delta:r.quantity,unit:r.unit}]:[]);
  const estimate=cost.priceDelta(ctx,priced,source.id,reader,{sources:[source]});
  const unresolved=scope.rows.filter(r=>r.basis==="unmeasured"||(scope.status!=="ready"&&r.basis==="authored_selection")).map(r=>r.id);
  return {pricedSubtotal:estimate.total,complete:scope.status==="ready"&&estimate.coverage.status==="complete"&&unresolved.length===0,unpriced:estimate.noRate,unmeasured:unresolved,lines:estimate.lines};
}
const sampleBook:CostSourceDef={id:"sample-private-book",party:{kind:"owner",id:"sample-owner",label:"Synthetic owner"},basis:"estimate",currency:"USD",effectiveDate:"2026-01-01",visibility:{kind:"party_only"},
  rates:()=>[{groupKey:"scope:wall-finish",measure:"qto.area",per:"m2",unitRate:{minor:2000,currency:"USD"},provenance:{ownedBy:{party:"sample-owner"},source:"Fictional material-only rate; not a quote",date:"2026-01-01"}}]};
const plan={coversM2:2,wastePercent:10,packageName:"sample pack",source:"Synthetic coverage and waste"};
/** Fixture authoring only. Both options are native geometry in one explicitly
 * synthetic working model, spatially separated to make selection unambiguous. */
export function buildScopeFixture(ctx:ScriptContext){
  const p=(x:number,y:number)=>({x:units.mm(x),y:units.mm(y)});
  const level=building.level(ctx,{name:"Synthetic scope study",elevation:units.mm(0)});
  const drainTypes=[["point",100],["linear",700]] as const;
  for(const [kind,length] of drainTypes){
    const part=parts.part("Sample drain",{type:kind,category:"generic"});
    if(kind==="point")part.cylinder({diameter:units.mm(length),length:units.mm(20)});
    else part.box({length:units.mm(length),width:units.mm(40),height:units.mm(20)});
    ctx.edit({type:"save_part_types",types:[{typeId:"example.scope-"+kind,definition:part.build()}]});
  }
  // Synthetic declared source only; not a real manufacturer's document.
  const source={kind:"manufacturer_document",reference:"Synthetic fixture evidence (illustrative only)"};
  const sharedProducts=[
    {id:"sample-valve",kind:"valve",label:"Sample selector",source,dimensionsMm:{width:100,height:100},compatibility:{valvePorts:1,simultaneousGroups:1}},
    {id:"sample-rain",kind:"outlet",label:"Sample rain",source,dimensionsMm:{width:250,height:100}},
    {id:"sample-wall",kind:"finish",label:"Sample wall finish",source,dimensionsMm:{length:1000,width:500},compatibility:{wetArea:true}},
    {id:"sample-floor",kind:"finish",label:"Sample floor finish",source,dimensionsMm:{length:500,width:500},compatibility:{wetArea:true}},
  ];
  const option=(baseKind:"cast"|"tiled",drainKind:"point"|"linear",x:number)=>{
    const wall=building.wall(ctx,{level,from:p(x,0),to:p(x+2000,0),height:units.mm(2500),thickness:units.mm(100)});
    const floor=building.floor(ctx,{level,points:[p(x,0),p(x+2000,0),p(x+2000,1000),p(x,1000)],thickness:units.mm(100)});
    const drain=equipment.place(ctx,{level,type:"example.scope-"+drainKind,at:p(x+1000,500),mark:baseKind+" drain"}).id;
    return {requestedModeId:"rain-only",sourceCoverage:"complete",
      base:{kind:baseKind,lengthMm:2000,widthMm:1000,wetAssembly:true,productId:"sample-"+baseKind,nativePartId:floor},
      drain:{kind:drainKind,id:drain,productId:"sample-"+drainKind,nativePartId:drain,point:{xMm:1000,yMm:500},linear:{axis:"x",offsetMm:500,startMm:650,endMm:1350}},
      valve:{id:"selector",productId:"sample-valve",routing:{source,allowedGroupSets:[["rain"]]}},
      groups:[{id:"rain",outletIds:["rain"]}],outlets:[{id:"rain",groupId:"rain",productId:"sample-rain"}],modes:[{id:"rain-only",groupIds:["rain"]}],
      finishes:[{id:"wall-finish",surfaceId:"wall",form:"solid",productId:"sample-wall",nativePartId:wall},{id:"floor-finish",surfaceId:"floor",form:baseKind==="tiled"?"tile":"solid",productId:"sample-floor",nativePartId:floor}],
      products:[...sharedProducts,
        {id:"sample-"+baseKind,kind:"base",label:"Sample "+baseKind+" base",source,dimensionsMm:{length:2000,width:1000},compatibility:{baseKinds:[baseKind],drainKinds:[drainKind],wetArea:true}},
        {id:"sample-"+drainKind,kind:"drain",label:"Sample "+drainKind+" drain",source,dimensionsMm:drainKind==="point"?{diameter:100}:{length:700,width:40},compatibility:{drainKinds:[drainKind],wetArea:true}},
      ]};
  };
  return {cast:option("cast","point",0),tiled:option("tiled","linear",3000)};
}

export default defineScript({
  kind:"layout",reads:{all:true},
  parameters:{
    audience:{type:"choice",label:"Output",default:"request",choices:[{value:"request",label:"Contractor quantity requests only"},{value:"owner",label:"Private owner estimate (fictional sample rate)"}]},
  },
  run(ctx,p){
    const options=buildScopeFixture(ctx);
    const planning={"wall-finish":plan,"floor-finish":plan};
    const cast=makeScope(ctx,options.cast,planning);
    const tiled=makeScope(ctx,options.tiled,planning);
    if(p.audience==="owner") ctx.report("Private fictional material subtotal (not total)",estimatePrivately(ctx,tiled,sampleBook,"sample-owner"));
    else{
      ctx.report("Cast point drain quantity request",contractorScope(cast));
      ctx.report("Tiled linear drain quantity request",contractorScope(tiled));
      ctx.report("Option quantities only (not price or savings)",compareScope(cast,tiled));
    }
  },
});
