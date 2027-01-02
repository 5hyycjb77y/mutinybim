// SPDX-License-Identifier: Apache-2.0
import { activeClassRegistry, classSolidsOf, connectorFormulaFailures, elementKindTable, flatSlabTopOffsetMm, isLiveElement, kernelKindRow, livePartType, partConnector, readableSlab, resolvedPartSolids, type BimElement, type KindSolidShape, type ModelState, type PartInstance, type Vec2 } from "@permitzip/bim-kernel";
import type { PackReadDef, PackReadScope } from "@permitzip/bim-pack/runtime";
import { z } from "zod";
import { previewShowerConfiguration, type ShowerConfigurationPreview } from "./shower-configuration";
import { traceShowerPaths, type ShowerPathBlocker, type ShowerPathReceipt, type ShowerPathSource, type ShowerVector3 } from "./shower-path-evidence";

export const SHOWER_WORKSHOP_PATH_READ_ID = "residential.shower_workshop_path_preview";
const ORIGIN_ID = "shower-sample-origin";
const BOUNDARY_ID = "shower-boundary";
const at = z.string().trim().min(1).max(160);
const request = z.strictObject({ configuration: z.unknown(), boundaryPartId: at });
const outletRefs = z.object({ outlets: z.array(z.object({id:at,nativePartId:at.optional()})).max(50) });
const EPS = 1e-6;
const AXIS_Z: ShowerVector3 = [0,0,1];
const finite = (v: readonly number[]) => v.every(Number.isFinite);
const dot = (a: ShowerVector3,b: ShowerVector3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a: ShowerVector3,b: ShowerVector3): ShowerVector3 => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function normal(v: ShowerVector3): ShowerVector3 | null {
  const l=Math.hypot(...v);
  return finite(v)&&l>EPS ? [v[0]/l,v[1]/l,v[2]/l] : null;
}
/** Only exact body records supported by the native model shape are admitted. No bounding-box substitution. */
function boxFromPrism(id:string,outline: readonly Vec2[],z0:number,z1:number): ShowerPathBlocker | null {
  if(outline.length!==4 || !finite([z0,z1,...outline.flatMap(p=>[p.x,p.y])]) || z1-z0<=EPS) return null;
  const [a,b,c,d]=outline;
  if(!a||!b||!c||!d) return null;
  const ab:ShowerVector3=[b.x-a.x,b.y-a.y,0], ad:ShowerVector3=[d.x-a.x,d.y-a.y,0];
  const u=normal(ab),v=normal(ad);
  if(!u||!v||Math.abs(dot(u,v))>1e-10||Math.hypot(c.x-b.x-d.x+a.x,c.y-b.y-d.y+a.y)>EPS) return null;
  return {id,centerMm:[(a.x+c.x)/2,(a.y+c.y)/2,(z0+z1)/2],axes:[u,v,AXIS_Z],halfSizeMm:[Math.hypot(...ab)/2,Math.hypot(...ad)/2,(z1-z0)/2]};
}
function boxesFromShape(id:string,shape:KindSolidShape): readonly ShowerPathBlocker[] | null {
  if(shape.form==="prism") { const b=boxFromPrism(id,shape.outline,shape.z0,shape.z1); return b?[b]:null; }
  if(shape.form!=="prisms"||shape.blocks.length===0) return null;
  const boxes=shape.blocks.map((b,i)=>b.tilt0||b.tilt1?null:boxFromPrism(JSON.stringify([id,i]),b.outline,b.z0,b.z1));
  return boxes.every((x):x is ShowerPathBlocker=>x!==null)?boxes:null;
}
function rigidPart(model:ModelState,el:PartInstance): ShowerPathBlocker | null {
  const t=livePartType(model.elements,el);
  const level=model.elements[el.levelId];
  if(!t||!isLiveElement(level)||level.kind!=="level"||el.planned||el.mount||el.host||el.planeId||el.straightSlider||el.positionId||el.intakes||el.curbMm||t.definition.positions||t.definition.visualAsset) return null;
  // A single authored stationary-schema rectangular extrusion; no moving bodies,
  // cut/curved shape, imported skin, intake or other extra contribution.
  const m=t.definition.model;
  if(!m||m.schema!==2||m.features.length!==1||m.features[0]?.kind!=="extrude") return null;
  const resolved=resolvedPartSolids(t.definition,el.values);
  const b=resolved.solids[0];
  if(resolved.solids.length!==1||resolved.unassessed.length||!b?.assessed||!b.centerMm||!b.sizeMm||!finite([...b.centerMm,...b.sizeMm,el.position.x,el.position.y,el.rotationDeg,el.offsetMm,level.elevationMm])||b.sizeMm.some(n=>n<=EPS)) return null;
  const r=el.rotationDeg*Math.PI/180, c=Math.cos(r),s=Math.sin(r);
  const [x,y,z]=b.centerMm;
  return {id:el.id,centerMm:[el.position.x+x*c-y*s,el.position.y+x*s+y*c,level.elevationMm+el.offsetMm+z],axes:[[c,s,0],[-s,c,0],AXIS_Z],halfSizeMm:[b.sizeMm[0]/2,b.sizeMm[1]/2,b.sizeMm[2]/2]};
}
function body(model:ModelState,el:BimElement): readonly ShowerPathBlocker[] | null {
  if(el.kind==="part") { const box=rigidPart(model,el); return box?[box]:null; }
  // Native upright wall/floor geometry only when the actual registered shape
  // is exact rectangular prism(s). No AABB, no made-up opening/finish geometry.
  if(el.kind!=="wall"&&el.kind!=="slab") return null;
  const ctx={elements:model.elements,floorMm:0,whole:true};
  const cls=classSolidsOf(el,ctx,activeClassRegistry(),"display");
  if(cls!==null) {
    if(!cls.length||cls.some(p=>p.openMotion||p.assumed)) return null;
    const groups=cls.map((p,i)=>boxesFromShape(JSON.stringify([el.id,i]),p.shape));
    return groups.every((g):g is readonly ShowerPathBlocker[]=>g!==null)?groups.flat():null;
  }
  if(el.kind==="slab") {
    // Kernel ordinary slab body: top at the authored level-relative placement,
    // plumb thickness below, no holes/slope/thickened edge or hosted cuts.
    if(el.classId!=="arch.slab"||el.placement?.kind!=="area"||el.placement.slope||el.placement.holes?.length||el.edgeThickenings?.length||!Number.isFinite(el.placement.offsetMm)||!Number.isFinite(el.thickness)||el.thickness<=EPS) return null;
    const level=model.elements[el.placement.levelId];
    const slab=readableSlab(el,"support");
    if(!slab||!isLiveElement(level)||level.kind!=="level"||Object.values(model.elements).some(x=>isLiveElement(x)&&"hostId" in x&&x.hostId===el.id)) return null;
    const top=level.elevationMm+flatSlabTopOffsetMm(slab);
    const exact=boxFromPrism(el.id,slab.outline,top-slab.thickness,top);
    return exact?[exact]:null;
  }
  const row=kernelKindRow(el.kind)??elementKindTable().row(el.kind);
  const shape=row?.solid?.(el,ctx);
  return shape?boxesFromShape(el.id,shape):null;
}
function connector(model:ModelState,id:string,name:string): {point:ShowerVector3; direction:ShowerVector3}|null {
  try {
  const el=model.elements[id];
  if(!isLiveElement(el)||el.kind!=="part"||!rigidPart(model,el)) return null;
  const type=livePartType(model.elements,el), level=model.elements[el.levelId];
  if(!type||!isLiveElement(level)||level.kind!=="level"||type.definition.connectors.filter(c=>c.id===name).length!==1) return null;
  const c=partConnector(el,type,name);
  if(!c||connectorFormulaFailures(c.connector).length) return null;
  const p:ShowerVector3=[c.position.x,c.position.y,c.position.z+level.elevationMm];
  const d=normal([c.direction.x,c.direction.y,c.direction.z]);
  return finite(p)&&d?{point:p,direction:d}:null;
  } catch { return null; }
}
/** Declared preview source geometry comes from this one actual connector, not
 * the input's claims or guessed part names. Square fan is explicitly illustrative. */
function source(model:ModelState,id:string,nativeId:string): ShowerPathSource|null {
  const c=connector(model,nativeId,ORIGIN_ID);
  if(!c) return null;
  const across=normal(cross(c.direction,Math.abs(c.direction[2])>0.9?[1,0,0]:AXIS_Z));
  const up=across?normal(cross(across,c.direction)):null;
  return across&&up?{id,originsMm:[c.point],forward:c.direction,across,up,coneDeg:15}:null;
}
// Deliberately strict fixture inventory. Any other live record (including
// referenced geometry, linked/unknown add-on bodies, unsupported openings and
// even unclassified records) withholds complete geometry. Nothing is culled
// by user selection or by an approximate volume. Native scope is not field evidence.
const INERT=new Set(["level","part_type","element_type","service_catalog","mep_system","view","view_template","sheet","sheet_set","tag","dimension","viewport","drawing_item","space","zone","determination","organization"]);
export interface WorkshopPathPreview {
  readonly status: "refused"|"incomplete"|"sampled_declared_geometry";
  readonly preview: ShowerConfigurationPreview|null;
  readonly geometryComplete: boolean;
  readonly basis:"native_model_records_only";
  readonly reason: string|null;
  readonly nativeBlockers: ReadonlyArray<{readonly nativeId:string;readonly blockerIds:readonly string[]}>;
  readonly nativeOutlets: ReadonlyArray<{readonly outletId:string;readonly nativeId:string}>;
  readonly nativeBoundaryId: string|null;
  readonly trace: ShowerPathReceipt|null;
  readonly physicalContainment:"not_proven";
}
export function workshopPathPreview(model:ModelState,raw:unknown,scope?:PackReadScope):WorkshopPathPreview {
  const result=(status:WorkshopPathPreview["status"],reason:string|null,preview:ShowerConfigurationPreview|null=null,more:Partial<WorkshopPathPreview>={}):WorkshopPathPreview=>({status,reason,preview,geometryComplete:false,basis:"native_model_records_only",nativeBlockers:[],nativeOutlets:[],nativeBoundaryId:null,trace:null,physicalContainment:"not_proven",...more});
  if(scope?.complete!==true) return result("refused","Complete native model read required.");
  const ask=request.safeParse(raw);
  if(!ask.success) return result("refused","Invalid workshop request. Supply configuration and authored boundary ID only.");
  const preview=previewShowerConfiguration(model,ask.data.configuration,scope);
  if(preview.status!=="ready"||!preview.configurationId||!preview.effective) return result(preview.status==="refused"?"refused":"incomplete","Ready current configuration required.",preview);
  const refs=outletRefs.safeParse(ask.data.configuration);
  if(!refs.success||refs.data.outlets.some(o=>!o.nativePartId)||new Set(refs.data.outlets.map(o=>o.nativePartId)).size!==refs.data.outlets.length) return result("incomplete","Every current declared outlet needs its own native source record.",preview);
  const sources:ShowerPathSource[]=[];
  const nativeOutlets:WorkshopPathPreview["nativeOutlets"][number][]=[];
  for(const ref of [...refs.data.outlets].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)) {
    const nativeId=ref.nativePartId;
    if(!nativeId) return result("incomplete","Native outlet record unavailable: "+ref.id,preview);
    const s=source(model,ref.id,nativeId);
    if(!s) return result("incomplete","Native outlet connector or supported rigid geometry unavailable: "+ref.id,preview);
    nativeOutlets.push({outletId:ref.id,nativeId}); sources.push(s);
  }
  for(const o of preview.effective.outlets) if(!nativeOutlets.some(x=>x.outletId===o.id&&x.nativeId===o.nativePartId)) return result("refused","Effective outlet binding mismatch.",preview);
  const boundary=connector(model,ask.data.boundaryPartId,BOUNDARY_ID);
  if(!boundary) return result("incomplete","Authored native boundary connector unavailable.",preview);
  const blockers:ShowerPathBlocker[]=[];
  const nativeBlockers:WorkshopPathPreview["nativeBlockers"][number][]=[];
  const unresolved:string[]=[];
  for(const el of Object.values(model.elements).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)) {
    if(!isLiveElement(el)||INERT.has(el.kind)) continue;
    let boxes:readonly ShowerPathBlocker[]|null=null;
    try { boxes=body(model,el); } catch { /* exact body failed; remain unknown */ }
    if(!boxes?.length) unresolved.push(el.id);
    else { blockers.push(...boxes);nativeBlockers.push({nativeId:el.id,blockerIds:boxes.map(b=>b.id)}); }
  }
  const geometryComplete=unresolved.length===0;
  const binding={modelId:preview.modelId,revisionId:preview.revisionId,configurationId:preview.configurationId};
  const mode=preview.effective.mode;
  const trace=traceShowerPaths({...binding,mode,requestedModeId:mode.id,sources,blockers,coverage:{binding,kind:geometryComplete?"verified_native_model_scope":"unverified_native_read",sourceId:ask.data.boundaryPartId,outletIds:sources.map(s=>s.id),blockerIds:[...blockers.map(b=>b.id),...unresolved],unresolvedBlockerIds:unresolved},exteriorPlane:{pointMm:boundary.point,outward:boundary.direction},maxDistanceMm:4000},{...binding,mode});
  if(trace.status==="refused") return result("refused",trace.reason,preview,{nativeBlockers,nativeOutlets,nativeBoundaryId:ask.data.boundaryPartId,trace});
  return result(trace.status,geometryComplete?null:"Unsupported native records: "+unresolved.sort().join(", "),preview,{geometryComplete,nativeBlockers,nativeOutlets,nativeBoundaryId:ask.data.boundaryPartId,trace});
}
export const SHOWER_WORKSHOP_PATH_READ:PackReadDef={
  id:SHOWER_WORKSHOP_PATH_READ_ID,label:"Illustrative first-hit paths through current authored shower geometry (read only)",
  run(model,raw,scope){return workshopPathPreview(model,raw,scope);},
};
