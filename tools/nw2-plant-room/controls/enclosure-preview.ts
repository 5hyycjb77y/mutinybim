// SPDX-License-Identifier: Apache-2.0
import { building,defineScript,equipment,parts,units } from "@permitzip/bim-script";

export default defineScript({
  kind:"layout",reads:{levels:true},parameters:{},
  notes:{publicNote:"Synthetic gross enclosure proxy. No board fit or hardware claim."},
  run(ctx){
    const level=building.level(ctx,{name:"Virtual card fit datum",elevation:units.mm(0)});
    // A native space with this footprint is below the kernel's room-size floor.
    // This solid is a dimension carrier, not an obstacle or usable interior.
    const type="nw2-virtual-card-gross-envelope";
    const body=parts.part("Virtual controls enclosure",{type:"Gross envelope",category:"generic"});
    body.box({length:units.mm(85),width:units.mm(60),height:units.mm(32)});
    ctx.edit({type:"save_part_types",types:[{typeId:type,definition:body.build()}]});
    const p=equipment.place(ctx,{level,type,mark:"NW2-GROSS",at:{x:units.mm(0),y:units.mm(0)}});
    ctx.report("Enclosure declaration",{partId:p.id,unit:"mm",footprint:[85,60],lidHeight:32,connectorFace:"+Y",fitState:"not checked",
      spaceLimitation:"Native space creation refused the gross outline: below 1 sq ft. Gross reference solid only."});
  }
});
