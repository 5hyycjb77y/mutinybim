/** @jest-environment node */
import { asRevision, DEFAULT_SETTINGS, ELEMENTS_CREATE_FEATURE, GEOMETRY_SOLID_PROGRAM_2_FEATURE,
  PARTS_DATUM_FRAMES_FEATURE, PARTS_SAVED_SLIDER_FEATURE, type ModelState, type PartInstance, type StraightSliderAttachment } from "@permitzip/bim-kernel";
import { defineScript, isSliderCheckCurrent, runScript, sliceModel, workcells, type SavedSliderRead } from "@permitzip/bim-script";
import { modelFileText, parseModelFile } from "../../packages/bim-cli/src/model-file";
import { Log } from "../../packages/bim-kernel/__tests__/a13a-fixtures";
import fixture, { transfer } from "./workcell";
import installer from "./persist-slider";
import genericReader from "./read-saved-slider";

const FEATURES = [ELEMENTS_CREATE_FEATURE, GEOMETRY_SOLID_PROGRAM_2_FEATURE, PARTS_DATUM_FRAMES_FEATURE, PARTS_SAVED_SLIDER_FEATURE];
const attachment: StraightSliderAttachment = {format:transfer.format,parent:transfer.parent,childFrame:transfer.child.frame,
  from:transfer.from,to:transfer.to,parked:"Home"};
const reopen = (m: ModelState)=>new Log(parseModelFile(modelFileText(m),"saved-slider.model.json"));
const direct = (log:Log)=>log.ok({type:"set_straight_slider",childId:"shuttle",attachment});
async function author(angle=0) {
  const m = new Log({modelId:"persisted-slider",revision:asRevision(0),settings:DEFAULT_SETTINGS,elements:{},connections:[]});
  const out = await runScript(fixture,{slice:sliceModel(m.head,{all:true},[],FEATURES,{}, {moveLinkInventoryComplete:true}),scriptHash:"sha256:author",values:{action:"author",angle}});
  if(out.kind!=="edits")throw Error("Expected layout");
  for(const b of out.batches)m.ok(b);
  return m;
}
async function read(m:Log, inventory=true, child="shuttle"):Promise<SavedSliderRead> {
  const out=await runScript(genericReader,{slice:sliceModel(m.head,{all:true},[],FEATURES,{},inventory?{moveLinkInventoryComplete:true}:{}),scriptHash:"sha256:generic",values:{child}});
  if(out.kind!=="edits")throw Error("Expected layout report");
  expect(out.steps).toBe(0);
  return out.report?.[0]?.value as SavedSliderRead;
}
async function edit(m:Log,action:string,angle=0) {
  const out=await runScript(installer,{slice:sliceModel(m.head,{all:true},[],FEATURES,{}, {moveLinkInventoryComplete:true}),scriptHash:"sha256:install",values:{action,angle}});
  if(out.kind!=="edits")throw Error("Expected layout");
  for(const b of out.batches)m.ok(b);
}
const proof = (r:SavedSliderRead) => {
  const c=r.check;
  if (!c || c.state!=="checked") throw Error(JSON.stringify(r));
  return c;
};
function part(m:Log,id="shuttle"):PartInstance {
  const p=m.head.elements[id];
  if(p?.kind!=="part")throw Error("Expected part");
  return p;
}
function incident(r:SavedSliderRead,a:number,b:number){
  const x=proof(r).answer;
  expect(x.state).toBe("blocked");
  expect(x.unresolved).toEqual([]);
  expect(x.contacts).toHaveLength(1);
  expect(x.contacts[0]?.obstacleId).toBe("post");
  expect(x.contacts[0]?.enterMm).toBeCloseTo(a,2);
  expect(x.contacts[0]?.exitMm).toBeCloseTo(b,2);
  expect(x.prefix.includesLimit).toBe(false);
}
it.each([0,37])("old reopen has no relation; new %i° reopen needs only the child ID",async angle=>{
  const authored=await author(angle);
  const old=reopen(authored.head);
  const baseline=await read(old);
  expect(baseline).toMatchObject({status:{state:"absent"},check:null});
  expect(part(old).straightSlider).toBeUndefined();
  await edit(authored,"install",angle);
  const saved=reopen(authored.head);
  const attached=await read(saved);
  expect(saved.head).toEqual(authored.head);
  expect(part(saved).straightSlider).toEqual(attachment);
  expect(attached.status.state).toBe("aligned");
  expect(attached.basis.revision).toBe(saved.head.revision);
  expect(proof(attached).answer.state).toBe("clear");
  await edit(saved,"post-in",angle);
  const blocked=await read(reopen(saved.head));incident(blocked,1140,1660);
  expect(isSliderCheckCurrent(proof(attached),proof(blocked))).toBe(false);

  // Parking selects an authored layout pose, not a claim to have followed a
  // physical trajectory; the same saved relation is checked from Home.
  await edit(saved,"transfer",angle);
  const atTransfer=reopen(saved.head);
  expect(part(atTransfer).straightSlider?.parked).toBe("Transfer");
  const transferRead=await read(atTransfer);
  expect(transferRead.status.state).toBe("aligned");
  incident(transferRead,1140,1660);
  expect(isSliderCheckCurrent(proof(blocked),proof(transferRead))).toBe(false);
});
it.each([0,37])("a normal %i° width/axis change reports its mismatch; only explicit parking realigns",async angle=>{
  const m=await author(angle);
  direct(m);
  await edit(m,"post-in",angle);
  const first=await read(m);
  const oldPark=part(m).position;
  await edit(m,"width",angle);
  const afterWidth=await read(m);
  expect(afterWidth.status.state).toBe("needs-realignment");
  expect(afterWidth.check).toBeNull();
  expect(part(m).position).toEqual(oldPark);
  await edit(m,"park",angle);
  const afterPark=await read(reopen(m.head));
  incident(afterPark,940,1660);
  expect(isSliderCheckCurrent(proof(first),proof(afterPark))).toBe(false);
  await edit(m,"parent",angle);
  const movedParent=await read(reopen(m.head));
  expect(movedParent.status.state).toBe("needs-realignment");
  expect(movedParent.check).toBeNull();
  await edit(m,"park",angle);
  const realigned=await read(m);
  incident(realigned,1140,1860);
  expect(m.head.revision).toBe(realigned.basis.revision);
  expect(isSliderCheckCurrent(proof(afterPark),proof(realigned))).toBe(false);
  await edit(m,"remove-frame",angle);
  expect(await read(reopen(m.head))).toMatchObject({status:{state:"unresolved",problem:{reason:"missing-frame",endpoint:"child",frame:"Shoe"}},check:null});
  expect(m.refused({type:"park_straight_slider",childId:"shuttle"})).toContain("missing-frame");
});
it("protects old peers, does not copy the relation, and refuses ordinary orphaning", async()=>{
  const m=await author();
  const oldPeer=(f:string)=>f!==PARTS_SAVED_SLIDER_FEATURE;
  expect(m.refused({type:"set_straight_slider",childId:"shuttle",attachment},oldPeer)).toContain("cannot store");
  direct(m);
  expect(m.refused({type:"set_straight_slider",childId:"shuttle",attachment:null},oldPeer)).toContain("cannot store");
  expect(m.refused({type:"park_straight_slider",childId:"shuttle",at:"Transfer"},oldPeer)).toContain("cannot park");
  m.ok({type:"move_elements",ids:["shuttle"],delta:{x:0,y:0}},oldPeer);
  expect(part(m).straightSlider).toEqual(attachment);
  m.ok({type:"copy_elements",ids:["shuttle"],newIds:["copy"],delta:{x:0,y:600}});
  expect(part(m,"copy").straightSlider).toBeUndefined();
  expect(m.refused({type:"delete_elements",ids:["guide"],policy:"cascade"})).toContain("before deleting its parent");
  const deleted = {...m.head.elements};delete deleted.guide;
  expect(await read(reopen({...m.head,elements:deleted}))).toMatchObject({
    status:{state:"unresolved",problem:{reason:"part-unavailable",endpoint:"parent",partId:"guide"}},check:null});
  m.ok({type:"set_straight_slider",childId:"shuttle",attachment:null});
  m.ok({type:"delete_elements",ids:["guide"],policy:"disconnect"});
  expect((await read(m)).status.state).toBe("absent");
});
it("refuses duplicate occupancy, self/cyclic references, and ambiguous names; restored bad topology cannot prove a path",async()=>{
  const m=await author();
  direct(m);
  m.ok({type:"copy_elements",ids:["shuttle"],newIds:["copy"],delta:{x:0,y:600}});
  expect(m.refused({type:"set_straight_slider",childId:"copy",attachment})).toContain("occupied-parent-frame");
  expect(m.refused({type:"set_straight_slider",childId:"guide",attachment})).toContain("cyclic-relation");
  const reverse={...attachment,parent:{partId:"shuttle",frame:"Shoe"},childFrame:"Rail"};
  expect(m.refused({type:"set_straight_slider",childId:"guide",attachment:reverse})).toContain("cyclic-relation");
  expect(m.refused({type:"set_straight_slider",childId:"copy",attachment:{...attachment,to:{name:"Home",travelMm:500}}})).toContain("distinct");
  const duplicate=reopen({...m.head,elements:{...m.head.elements,copy:{...part(m,"copy"),straightSlider:attachment}}});
  for(const id of ["shuttle","copy"])expect(await read(duplicate,true,id)).toMatchObject({status:{state:"unresolved",problem:{reason:"occupied-parent-frame"}},check:null});
  const cycle=reopen({...m.head,elements:{...m.head.elements,guide:{...part(m,"guide"),straightSlider:reverse}}});
  expect(await read(cycle)).toMatchObject({status:{state:"unresolved",problem:{reason:"cyclic-relation"}},check:null});
  const malformed = reopen({...m.head,elements:{...m.head.elements,shuttle:{...part(m),straightSlider:{...attachment,parked:"Nowhere"}}}});
  expect(await read(malformed)).toMatchObject({status:{state:"unresolved",problem:{reason:"invalid-attachment"}},check:null});
});
it("old receipts never become current; unknown linked inventory and partial reads cannot claim clearance",async()=>{
  const m=await author();direct(m);
  const trusted=await read(m);
  const unattested=proof(await read(m,false)).answer;
  expect(unattested.state).toBe("not-proven");
  expect(unattested.unresolved).toContain("$linked-inventory");
  await edit(m,"post-in");
  const seen=proof(await read(m,false)).answer;
  expect(seen.state).toBe("blocked");
  expect(seen.firstContactMm).toBeNull();
  expect(isSliderCheckCurrent(proof(trusted),proof(await read(m)))).toBe(false);
  const partial=defineScript({kind:"layout",parameters:{},reads:{levels:true},run(ctx){ctx.report("proof",workcells.checkSavedSlide(ctx,"shuttle"));}});
  await expect(runScript(partial,{slice:sliceModel(m.head,{levels:true},[],FEATURES,{}, {moveLinkInventoryComplete:true}),
    scriptHash:"sha256:partial",values:{}})).rejects.toThrow("complete working model");
});

it("saved frame yaw edit changes the world slide axis, and never auto-moves its child",async()=>{
  const m=await author(); direct(m);
  const before=part(m);
  const a=await read(m);
  const gt=m.head.elements["guide-type"];
  if(gt?.kind!=="part_type")throw Error("Guide definition missing");
  m.ok({type:"save_part_types",types:[{typeId:gt.id,definition:{...gt.definition,
    datumFrames:gt.definition.datumFrames?.map(f=>({...f,yawDeg:0}))}}]});
  const drift=await read(reopen(m.head));
  expect(drift.status).toMatchObject({state:"needs-realignment",expected:{position:{x:1800,y:2100},rotationDeg:180}});
  expect(drift.check).toBeNull();
  expect(part(m).position).toEqual(before.position);
  await edit(m,"park");
  const aligned=await read(reopen(m.head));
  const b=proof(aligned);
  expect(aligned.status.state).toBe("aligned");
  expect(b.resolution.from.frameOriginMm).toEqual([1800,2300,400]);
  expect(b.resolution.to.frameOriginMm[1]).toBeCloseTo(300,8);
  expect(b.resolution.to.frameOriginMm[0]).toBeCloseTo(1800,8);
  expect(b.answer.state).toBe("clear");
  expect(isSliderCheckCurrent(proof(a),b)).toBe(false);
});
