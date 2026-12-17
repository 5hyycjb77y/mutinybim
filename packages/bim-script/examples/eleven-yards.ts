// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout", reads: { all: true }, parameters: {},
  notes: { publicNote: "Check a synthetic mixer booster against a fixed chute. No vehicle or controls certification." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Eleven Yards", elevation: units.mm(0) });
    const moving = {length:2800, width:2400, height:350, position:{x:-98300,y:-100000},offsetMm:725,rotationDeg:0};
    const localPivot = [-1400,0,175] as const, localAxis = [0,-1,0] as const;
    const from = -8, to = 100;
    const obstacle = {length:1800,width:600,height:300,position:{x:-98600,y:-100000},offsetMm:1800,rotationDeg:0};
    const repair = {length:1750,width:600,height:300,position:{x:-101125,y:-100000},offsetMm:1800,rotationDeg:0};
    const type = parts.part("Eleven Yards cross-check",{type:"Booster envelope",category:"generic"});
    type.planSymbol([{kind:"rect",center:[0,0],size:[moving.length,moving.width]}]);
    ctx.edit({type:"place_part",partId:"ey-booster",typeId:"ey-booster-type",levelId,
      partType:type.box({length:units.mm(moving.length),width:units.mm(moving.width),height:units.mm(moving.height)}).build(),
      position:moving.position,offsetMm:moving.offsetMm,rotationDeg:0,mark:"EY-BOOSTER"});
    const {length:l,width:w,height:h}=obstacle;
    const chuteType = (length:number) => ({
        familyName:"Eleven Yards cross-check",typeName:"Chute envelope",category:"generic" as const,
        typeParams:[],typeValues:{},instanceParams:[],connectors:[],
        geometry:[{kind:"box" as const,center:[0,0,h/2] as const,size:[length,w,h] as const}],
        symbol:[{kind:"rect" as const,center:[0,0] as const,size:[length,w] as const}],
        tagFields:["mark"],source:{kind:"builtin" as const,libraryVersion:"ey192"},
    });
    ctx.edit({type:"place_part",partId:"ey-chute",typeId:"ey-chute-type",levelId,partType:chuteType(l),
      position:obstacle.position,offsetMm:obstacle.offsetMm,rotationDeg:0,mark:"EY-CHUTE"});
    ctx.label("Check the deployed chute while the booster flips");
    const run = (a:number,b:number) => checks.move(ctx,{partId:"ey-booster",kind:"turn",localAxis,
      localPivot:[units.mm(localPivot[0]),units.mm(localPivot[1]),units.mm(localPivot[2])],from:units.deg(a),to:units.deg(b)});
    const summarize = (a:ReturnType<typeof run>) => ({state:a.state,firstContactDeg:a.firstContactDeg,
      witness:a.contacts[0]??null,minimumClearance:a.minimumClearance,unresolved:a.unresolvedEvidence.slice(0,3)});
    ctx.report("Booster catch",{...summarize(run(from,to)),deployed:summarize(run(from,from)),stowed:summarize(run(to,to))});
    ctx.edit({type:"place_part",partId:"ey-repair",typeId:"ey-repair-type",levelId,partType:chuteType(repair.length),
      position:{x:repair.position.x,y:-102800},offsetMm:repair.offsetMm,rotationDeg:0,mark:"EY-STOW-CONTROL"});
    // Independent parallel replay: translate moving fixture 2.8 m across y
    // together with its repaired chute; retain the original catch for xcheck.
    ctx.edit({type:"place_part",partId:"ey-booster-repair",typeId:"ey-booster-repair-type",levelId,
      partType:type.box({length:units.mm(moving.length),width:units.mm(moving.width),height:units.mm(moving.height)}).build(),
      position:{x:moving.position.x,y:-102800},offsetMm:moving.offsetMm,rotationDeg:0,mark:"EY-BOOSTER-REPAIR"});
    ctx.report("Booster repair",summarize(checks.move(ctx,{partId:"ey-booster-repair",kind:"turn",localAxis,
      localPivot:[units.mm(localPivot[0]),units.mm(localPivot[1]),units.mm(localPivot[2])],from:units.deg(from),to:units.deg(to)})));
    ctx.report("xcheck",{units:{length:"mm",angle:"deg"},moving,motion:{kind:"turn",localPivot,localAxis,from,to},obstacles:[obstacle]});
    // Director's cut: repeat with the same full-length chute box as the deployed and slide proofs.
    // Separate lane preserves the original 1.75 m stowed fixture and its native answer.
    const packed = {...repair,length:1800,position:{x:-101150,y:-105600}};
    ctx.edit({type:"place_part",partId:"ey-packed-chute",typeId:"ey-packed-chute-type",levelId,partType:chuteType(packed.length),
      position:packed.position,offsetMm:packed.offsetMm,rotationDeg:0,mark:"EY-PACKED-STOW"});
    const packedMover = {...moving,position:{x:moving.position.x,y:packed.position.y}};
    ctx.edit({type:"place_part",partId:"ey-packed-booster",typeId:"ey-packed-booster-type",levelId,
      partType:type.box({length:units.mm(moving.length),width:units.mm(moving.width),height:units.mm(moving.height)}).build(),
      position:packedMover.position,offsetMm:moving.offsetMm,rotationDeg:0,mark:"EY-PACKED-BOOSTER"});
    ctx.report("Booster repair with full-length chute",summarize(checks.move(ctx,{partId:"ey-packed-booster",kind:"turn",localAxis,
      localPivot:[units.mm(localPivot[0]),units.mm(localPivot[1]),units.mm(localPivot[2])],from:units.deg(from),to:units.deg(to)})));
    ctx.report("xcheck packed",{units:{length:"mm",angle:"deg"},moving:packedMover,motion:{kind:"turn",localPivot,localAxis,from,to},obstacles:[packed]});
  },
});
