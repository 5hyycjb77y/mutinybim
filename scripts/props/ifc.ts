import { withUpgradePolicy, elementValues, landImport, measuredValue, type ModelState } from "@permitzip/bim-kernel";
import { exportIfc, importIfc } from "@permitzip/bim-ifc";
import { empty } from "./base";

export function checkIfc(model:ModelState) {
  const src=elementValues(model.elements).filter(e=>e.kind==="room" || (e.kind==="space" && "outline" in e.bounds));
  if (!src.length) throw Error("no-space");
  const file=exportIfc({model,project:{id:"55555555-1111-4111-8111-111111111111",name:"Test"},timeStamp:"2026-12-12T00:00:00"});
  const dest=empty();
  const back=importIfc(file.text,{model:dest,referenceId:"ref",sourceKey:"rt",sourceId:"rt",label:"Test",disciplines:["architecture"]});
  const rooms=elementValues(withUpgradePolicy(()=>true,()=>landImport(dest,back.records)).model.elements).filter(e=>e.kind==="room");
  if (rooms.length!==src.length) throw Error("space-count "+rooms.length);
  for (const s of src) {
    if (s.kind!=="space" && s.kind!=="room") continue;
    const room=rooms.find(r=>r.number===s.number && r.name===s.name);
    const area=measuredValue(model.elements,s.id,"qto.area");
    if (!room || area===null || !Number.isFinite(room.areaSqM) || Math.abs(area-room.areaSqM)>.005001) throw Error("space-area "+JSON.stringify({area,got:room?.areaSqM}));
  }
  return rooms.length;
}
