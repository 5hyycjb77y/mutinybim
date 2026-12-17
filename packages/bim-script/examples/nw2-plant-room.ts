import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Synthetic Plant Room cross-check. One rigid intake blade and a static bracket, no linkage or fan controls." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Plant Room — section witness", elevation: units.mm(0) });
    const box=(type: string,l: number,w: number,h: number)=>{
      const p=parts.part("Plant Room witness",{type,category:"generic"});
      p.planSymbol([{kind:"rect",center:[0,0],size:[l,w]}]);
      return p.box({length:units.mm(l),width:units.mm(w),height:units.mm(h)}).build();
    };
    // The two stock checkers receive the same section geometry. An XY
    // section proxy uses +X across the blade chord and +Y up in section.
    const x=-18000,y=-16000;
    ctx.edit({type:"place_part", partId:"nw2-louver-blade", typeId:"nw2-louver-blade-type", levelId,
      partType:box("Rigid vane proxy",250,14,50), position:{x:x+125,y},mark:"NW2-VANE"});
    ctx.edit({type:"place_part", partId:"nw2-bird-bracket", typeId:"nw2-bird-bracket-type", levelId,
      partType:box("Bird-screen bracket proxy",20,20,50), position:{x:x+155,y:y+150},mark:"NW2-BRACKET"});
    const one=(from:number,to:number)=>checks.move(ctx,{kind:"turn",partId:"nw2-louver-blade",localAxis:[0,0,1],
      localPivot:[units.mm(-125),units.mm(0),units.mm(0)],from:units.deg(from),to:units.deg(to)});
    const closed=one(0,0.002), opened=one(89.998,90), answer=one(0,90);
    ctx.label("Check one intake louver blade against a bird-screen bracket");
    ctx.report("NW2 rigid blade travel",{state:answer.state,firstContactDeg:answer.firstContactDeg,
      witness:answer.contacts[0]??null,minimumClearance:answer.minimumClearance,closed:closed.state,opened:opened.state,
      nativePeer:"Run upstream Stop at contact on this same fixed-axis blade after integration; not checked here"});
  },
});
