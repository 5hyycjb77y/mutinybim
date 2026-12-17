// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Swing one synthetic podium davit past a fixed finial. The parked poses do not establish travel clearance." },
  run(ctx) {
    const m=units.mm;
    const levelId=building.level(ctx,{name:"Level 1",elevation:m(0)});
    const make=(type:string,length:number,width:number,height:number)=>{
      const b=parts.part("NW2 podium",{type,category:"generic"});
      b.planSymbol([{kind:"rect",center:[0,0],size:[length,width]}]);
      return b.box({length:m(length),width:m(width),height:m(height)}).build();
    };
    const x=-26000,y=-26000;
    ctx.edit({type:"place_part",partId:"nw2-davit",typeId:"nw2-davit-type",levelId,
      partType:make("Rigid podium davit",1800,140,200),position:{x:x+900,y},offsetMm:50,mark:"NW2-DAVIT"});
    ctx.edit({type:"place_part",partId:"nw2-finial",typeId:"nw2-finial-type",levelId,
      partType:make("Static finial",150,150,300),position:{x:x+1025,y:y+1025},mark:"NW2-FINIAL"});
    const check=(from:number,to:number)=>{
      const a=checks.move(ctx,{partId:"nw2-davit",kind:"turn",localAxis:[0,0,1],
        localPivot:[m(-900),m(0),m(100)],from:units.deg(from),to:units.deg(to)});
      return {state:a.state,firstContactDeg:a.firstContactDeg,witness:a.contacts[0]??null,
        minimumClearance:a.minimumClearance,unresolved:a.unresolvedEvidence};
    };
    ctx.report("M105 synthetic davit / finial − complete turn",check(0,180));
    ctx.report("M105 synthetic davit / finial − park",check(0,0));
    ctx.report("M105 synthetic davit / finial − drop",check(180,180));
    const p=(x:number,y:number)=>({x:m(x),y:m(y)});
    const cabinet=building.space(ctx,{level:levelId,number:"NW2-182-C",name:"Synthetic demo card envelope",
      ceilingHeight:m(45),outline:[p(-28000,-28000),p(-27680,-28000),p(-27680,-27680),p(-28000,-27680)]});
    ctx.report("Control-card fit datums (not measured)",{spaceId:cabinet,insideMm:[320,320,45],connectorFace:"+X",lidHeightMm:45});
    ctx.label("Build a single-axis podium davit and synthetic card enclosure");
  },
});
