// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Synthetic fixed-axis roof hatch and square conduit core. No counterbalance, smoke movement, or life-safety claim." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "NW2 Hatchway control", elevation: units.mm(0) });
    const box = (type: string, length: number, width: number, height: number) => {
      const part = parts.part("NW2 Hatchway", { type, category: "generic" });
      part.planSymbol([{ kind: "rect", center: [0, 0], size: [length, width] }]);
      return part.box({ length: units.mm(length), width: units.mm(width), height: units.mm(height) }).build();
    };
    const x = -17000, y = -14000;
    ctx.edit({ type: "place_part", partId: "nw2-hatch-lid", typeId: "nw2-hatch-lid-type", levelId,
      partType: box("Roof access lid", 900, 900, 40), position: { x: x + 450, y }, mark: "NW2 HATCH" });
    const conduit = parts.part("NW2 Hatchway", {type:"Conduit witness core",category:"generic"});
    conduit.planSymbol([{kind:"rect",center:[0,0],size:[35,1200]}]);
    conduit.box({length:units.mm(35),width:units.mm(1200),height:units.mm(35)},{base:units.mm(582.5)});
    ctx.edit({ type:"place_part",partId:"nw2-hatch-conduit-core",typeId:"nw2-hatch-core-type",levelId,
      partType:conduit.build(),position:{x:x+450,y},mark:"NW2 CORE"});
    ctx.label("Night Works II: fixed-axis hatch cross-check");
    const result = (from: number, to: number) => checks.move(ctx,{partId:"nw2-hatch-lid",kind:"turn",localAxis:[0,-1,0],
      localPivot:[units.mm(-450),units.mm(0),units.mm(0)],from:units.deg(from),to:units.deg(to)});
    for(const [label,from,to] of [["closed end",0,0],["open end",90,90],["whole travel",0,90]] as const){
      const a=result(from,to);
      ctx.report(label,{state:a.state,firstContactDeg:a.firstContactDeg,witness:a.contacts[0]??null,minimumClearance:a.minimumClearance,unresolved:a.unresolvedEvidence.slice(0,3)});
    }
  },
});
