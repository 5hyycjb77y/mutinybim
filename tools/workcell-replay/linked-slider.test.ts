/** @jest-environment node */
import { mkdirSync,writeFileSync } from "node:fs";
import { join } from "node:path";
import { asRevision, DEFAULT_SETTINGS, ELEMENTS_CREATE_FEATURE, GEOMETRY_SOLID_PROGRAM_2_FEATURE,
  PARTS_DATUM_FRAMES_FEATURE, type ModelState } from "@permitzip/bim-kernel";
import { LintEngine, blockFinding, lintEdit, DEFAULT_LINT_CONFIG } from "@permitzip/bim-lint";
import { defineScript, isSliderCheckCurrent, runScript, sliceModel, workcells, type SavedSliderRead } from "@permitzip/bim-script";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { IfcText } from "../../packages/bim-ifc/__tests__/i9-fixtures";
import { modelFileText,parseModelFile } from "../../packages/bim-cli/src/model-file";
import { Log } from "../../packages/bim-kernel/__tests__/a13a-fixtures";
import { LINK_ID, POST_ID, placement, readPost } from "./linked-slider-fixture";
import fixture,{transfer} from "./workcell";

installFirstPartyAddOns();
const features=[ELEMENTS_CREATE_FEATURE, GEOMETRY_SOLID_PROGRAM_2_FEATURE, PARTS_DATUM_FRAMES_FEATURE];
const check = defineScript({kind:"layout", reads:{all:true}, parameters:{},run(ctx){
  ctx.report("Travel", workcells.checkSavedSlide(ctx,"shuttle"));
}});
function column(x:number,missing=false) {
  const file=IfcText.start("mm");
  file.storey("Deck",0);
  file.product("Deck","IFCCOLUMN","POST-L",[x,-1700,0],missing?null:
    file.body([file.extrude(file.rect(80,120),200)]),".COLUMN.");
  return file.text();
}
const A=column(700), B=column(0), missing=column(0,true);
async function author(){
  const log = new Log({modelId:"linked-cell",revision:asRevision(0),settings:DEFAULT_SETTINGS,elements:{},connections:[]});
  const out=await runScript(fixture,{slice:sliceModel(log.head,{all:true},[],features),
    scriptHash:"sha256:linked-slide",values:{action:"author",angle:0}});
  if (out.kind!=="edits") throw Error("Could not author cell");
  for(const b of out.batches) log.ok(b);
  log.ok({type:"set_straight_slider",childId:"shuttle",attachment:{format:transfer.format,
    parent:transfer.parent,childFrame:transfer.child.frame,from:transfer.from,to:transfer.to,parked:"Home"}});
  log.ok({type:"set_part_clearances",id:"shuttle",scope:"type",zones:[
    {id:"service",purpose:"service_access",name:"Service lane",face:"left",depth:2000}]});
  return modelFileText(log.head);
}
async function read(model:ModelState, row:ReturnType<typeof readPost>){
  const out=await runScript(check,{slice:sliceModel(model,{all:true},[],features,{},{
    linkedSources:[{modelId:LINK_ID,revision:row.index.modelId,label:row.index.label,elements:row.index.elements}],
    ...(row.complete?{moveLinkInventoryComplete:true as const}:{})}),scriptHash:"sha256:linked-read",values:{}});
  const result=out.report?.[0]?.value as SavedSliderRead;
  if(result?.check?.state!=="checked") throw Error(JSON.stringify(result));
  return result.check;
}
it("IFC replacement: compare native cold and incremental service-zone findings at fixed host revision",async()=>{
  const body=await author();
  const model=parseModelFile(body,"cell.model.json");
  const engine=new LintEngine();
  engine.build(model);
  const options={config:DEFAULT_LINT_CONFIG};
  const full=(e:LintEngine)=>e.check(options).filter(f=>f.rule==="clearance-intrusion");
  let previous=full(engine);
  expect(previous).toHaveLength(0);
  const report:unknown[]=[];
  let last: Awaited<ReturnType<typeof read>> | null = null;
  const events=[
    ["A",A,0],["B",B,1],["missing",missing,null],["identical B",B,1],["unloaded","",null],
    ["bad","not IFC",null],["A again",A,0],["B in",B,1],["placement only",B,0],["B restored",B,1],
  ] as const;
  for(const [i,[label,text,expected]] of events.entries()){
    const row=readPost(text,i+1,label==="placement only"?{...placement,dy:3000}:placement);
    expect(row.complete).toBe(expected!==null);
    engine.setLinked([row.index],{coverage:row.complete?"complete":"incomplete"});
    const cold=new LintEngine(); cold.build(model,[row.index]);
    const current=full(cold);
    expect(full(engine)).toEqual(current);
    const diff=lintEdit(engine,{before:model,after:model,changedIds:[],options});
    if(expected===null) expect(diff).toMatchObject({status:"deferred",new:[],resolved:[]});
    else {
      expect(current).toHaveLength(expected);
      expect(diff.status).toBe("ok");
      expect(diff.new).toEqual(current.filter(f=>!previous.some(p=>p.id===f.id)).map(blockFinding));
      expect(diff.resolved).toEqual(previous.filter(f=>!current.some(p=>p.id===f.id)).map(f=>f.id));
      previous=current;
    }
    const r=await read(model,row);
    if(last) expect(isSliderCheckCurrent(last,r)).toBe(false);
    last=r;
    expect(r.answer.state).toBe(expected===0?"clear":"not-proven");
    if(expected===1) {
      expect(r.answer.unresolvedEvidence).toMatchObject([{obstacleId:LINK_ID+"/"+POST_ID,possibleSpanMm:[1140,1660]}]);
      expect(r.answer.firstContactMm).toBeNull();
    }
    if (expected===null) {
      expect(r.answer.unresolved).toContain("$linked-inventory");
      const reopened=await read(parseModelFile(body,"reopened.model.json"),readPost(text,i+1));
      expect(reopened.answer.state).toBe("not-proven");
    }
    report.push({label,revision:model.revision,row,fullKnownFindings:current,delta:diff,answer:r.answer});
  }
  const dest=process.env.STAGE2_EVIDENCE;
  if(dest){
    mkdirSync(dest,{recursive:true});
    for (const [name,data] of Object.entries({"A.ifc":A,"B.ifc":B,"missing.ifc":missing,"cell.model.json":body,
      "ledger.json":JSON.stringify({placement,report},null,2)})) writeFileSync(join(dest,name),data);
  }
});
it("does not revive a checked B across missing → byte-identical B without an intervening check",async()=>{
  const body=await author();
  const model=parseModelFile(body,"cell.model.json");
  let epoch=0;
  const replace=(text:string)=>readPost(text,++epoch);
  const first=replace(B);
  const prior=await read(model,first);
  const lost=replace(missing);
  expect(lost.complete).toBe(false); // no check or issue in this generation
  const restored=replace(B);
  expect(restored.digest).toEqual(first.digest);
  expect(restored.index.elements).toEqual(first.index.elements);
  const fresh=await read(model,restored);
  expect(fresh.answer.state).toBe(prior.answer.state);
  expect(isSliderCheckCurrent(prior,fresh)).toBe(false);
  const unchanged=await read(model,restored);
  expect(isSliderCheckCurrent(fresh,unchanged)).toBe(true);
  const dest=process.env.STAGE2_EVIDENCE;
  if(dest){
    mkdirSync(dest,{recursive:true});
    writeFileSync(join(dest,"same-bytes.json"),JSON.stringify({revision:model.revision,first,lost,restored,
      oldBasis:prior.answer.basis,newBasis:fresh.answer.basis,oldStillCurrent:isSliderCheckCurrent(prior,fresh),
      identicalReadCurrent:isSliderCheckCurrent(fresh,unchanged)},null,2));
  }
});
