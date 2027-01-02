// SPDX-License-Identifier: Apache-2.0
/**
 * One synthetic shower alcove, two fixed-screen options and a membrane evidence control.
 * Geometry and wet-area results come from the existing native readers; no flow or compliance claim.
 */
import { building, defineScript, documents, equipment, parts, rendering, units } from "@permitzip/bim-script";
const {mm}=units;
const at=(x:number,y:number)=>({x:mm(x),y:mm(y)});
const HEIGHT=1900; // Declared synthetic study extent, not a code requirement.
export default defineScript({
  kind:"layout",
  reads:{all:true},
  parameters:{},
  run(ctx){
    ctx.note({publicNote:"A synthetic 1500 x 900 mm alcove; compare fixed-screen sizes and inspect modeled membrane evidence."});
    const level=building.level(ctx,{id:"alcove-level",name:"Alcove study",elevation:mm(0)});
    const board=rendering.defineMaterial(ctx,{id:"project.alcove_board",name:"Sample board",color:"#bbbbbb"});
    const frame=rendering.defineMaterial(ctx,{id:"project.alcove_frame",name:"Sample studs",color:"#d8c1a0"});
    const tile=rendering.defineMaterial(ctx,{id:"project.alcove_tile",name:"Sample tile",color:"#ddd8cd"});
    const membrane=rendering.defineMaterial(ctx,{id:"project.alcove_membrane",name:"Sample membrane",color:"#48749d"});
    const glass=rendering.defineMaterial(ctx,{id:"project.alcove_screen",name:"Illustrative screen",color:"#a9c9ce",opacity:0.35});
    const common=[{material:board,thickness:mm(12),function:"substrate" as const},{material:frame,thickness:mm(90),function:"structure" as const},{material:board,thickness:mm(12),function:"substrate" as const}];
    const wet=rendering.defineLayerSet(ctx,{id:"project.alcove_wet",name:"Sample wall with modeled membrane",layers:[...common,{material:membrane,thickness:mm(1),function:"membrane"},{material:tile,thickness:mm(10),function:"finish"}]});
    const tileOnly=rendering.defineLayerSet(ctx,{id:"project.alcove_tile_only",name:"Sample tiled wall, membrane not modeled",layers:[...common,{material:tile,thickness:mm(11),function:"finish"}]});
    const floorWet=rendering.defineLayerSet(ctx,{id:"project.alcove_floor",name:"Sample floor layers",layers:[{material:tile,thickness:mm(10),function:"finish"},{material:membrane,thickness:mm(1),function:"membrane"},{material:board,thickness:mm(89),function:"structure"}]});
    const back=building.wall(ctx,{id:"alcove-back",level,from:at(-125,962.5),to:at(1625,962.5),thickness:mm(125),height:mm(2300)});
    const left=building.wall(ctx,{id:"alcove-left",level,from:at(-62.5,-125),to:at(-62.5,900),thickness:mm(125),height:mm(2300)});
    const right=building.wall(ctx,{id:"alcove-right",level,from:at(1562.5,900),to:at(1562.5,-125),thickness:mm(125),height:mm(2300)});
    rendering.setFaceMaterials(ctx,[back,left,right],{exteriorSide:"left"});
    rendering.setLayerSet(ctx,[back,right],wet);
    rendering.setLayerSet(ctx,left,tileOnly);
    const floor=building.floor(ctx,{id:"alcove-floor",level,points:[at(0,0),at(1500,0),at(1500,900),at(0,900)],thickness:mm(100)});
    rendering.setLayerSet(ctx,floor,floorWet);
    ctx.edit({type:"create_zone",zoneId:"alcove-wet",name:"Synthetic alcove",purpose:"code_clearance",outline:{levelId:level,outline:[{x:0,y:0},{x:1500,y:0},{x:1500,y:900},{x:0,y:900}]}});
    function screen(length:number){
      const p=parts.part("Fixed screen",{type:length+" mm",category:"generic"});
      p.box({length:mm(length),width:mm(10),height:mm(1900)},{x:mm(length/2),material:glass});
      return p.build();
    }
    ctx.edit({type:"save_part_types",types:[{typeId:"example.alcove-screen-900",definition:screen(900)},{typeId:"example.alcove-screen-800",definition:screen(800)}]});
    const screenId=equipment.place(ctx,{id:"alcove-screen",level,type:"example.alcove-screen-900",at:at(0,0),mark:"SCREEN-1"}).id;
    const study=()=>building.wetAreas(ctx,{areas:[{id:"alcove-wet",height:mm(HEIGHT),source:"Synthetic study height; not a code requirement"}]});
    const geometry=()=>{
      const body=parts.solids(ctx,screenId).solids[0];
      if(!body?.assessed || !body.size || !body.center) throw Error("Screen geometry not supported");
      const width=units.in_(body.size.x,"mm"), centre=units.in_(body.center.x,"mm");
      return {screenId,widthMm:width,minXmm:centre-width/2,maxXmm:centre+width/2,nominalEntryMm:1500-(centre+width/2)};
    };
    ctx.report("Initial geometry",geometry());
    ctx.report("Missing membrane evidence",study());
    equipment.changeType(ctx,{parts:screenId,type:"example.alcove-screen-800"});
    ctx.report("Changed geometry",geometry());
    ctx.report("After screen edit: membrane evidence unchanged",study());
    rendering.setLayerSet(ctx,left,null);
    ctx.report("Unknown wall assembly",study());
    rendering.setLayerSet(ctx,left,wet);
    ctx.report("After modeled membrane added",study());
    const iso=documents.view3d(ctx,{name:"Synthetic shower options",id:"alcove-3d",lookFrom:"south_east",projection:"orthographic",fitElements:[back,left,right,floor,screenId],showCropBox:false});
    documents.setView(ctx,iso,{visualStyle:"shaded_edges",surfaceColors:"material"});
    const sheet=documents.sheet(ctx,{number:"A-1900",name:"Synthetic alcove membrane review",discipline:"architecture"});
    documents.placeCalcBlock(ctx,sheet,"architecture.wet_areas",at(20,20),{title:"MODELLED MEMBRANE — REVIEW ONLY",options:{areas:"alcove-wet",heightMm:HEIGHT,source:"Synthetic study height; not a code requirement"}});
  }
});
