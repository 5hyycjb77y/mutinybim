import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Check the entire rotation of a folding studio bed, not just the parked endpoints." },
  run(ctx) {
    const mm = units.mm;
    const l = building.level(ctx, { name: "NW2 Studio Flat datum", elevation: mm(0) });
    const make = (type: string, x: number, y: number, z: number) =>
      parts.part("Studio Flat cross-check", { type, category: "generic" }).box({ length: mm(x), width: mm(y), height: mm(z) }).build();
    // Model origin is far from the demo building. Down pose frame bottom is z=250,
    // its plane centre is z=400; pivot at its rear edge and mid-thickness.
    const ox = -18000, oy = -16000;
    ctx.edit({ type: "place_part", partId: "nw2-bed", typeId: "nw2-bed-type", levelId: l,
      partType: make("Bed frame", 2000, 1600, 300), position: { x: ox+1000, y: oy }, offsetMm: 250, mark: "NW2-185-BED" });
    ctx.edit({ type: "place_part", partId: "nw2-shade", typeId: "nw2-shade-type", levelId: l,
      partType: make("Square pendant shade", 400, 400, 240), position: { x: ox+1300, y: oy }, offsetMm: 1800, mark: "NW2-185-SHADE" });
    const check = (from:number,to:number) => {
      const answer = checks.move(ctx, { partId:"nw2-bed", kind:"turn", localAxis:[0,-1,0],
        localPivot:[mm(-1000),mm(0),mm(150)], from:units.deg(from), to:units.deg(to) });
      return { state:answer.state, firstContactDeg:answer.firstContactDeg, witness:answer.contacts[0] ?? null,
        minimumClearance:answer.minimumClearance, unresolved:answer.unresolved };
    };
    ctx.label("Studio Flat: bed frame and pendant, one rigid axis");
    ctx.report("Studio Flat full rotation",check(0,90));
    ctx.report("Studio Flat parked down",check(0,0));
    ctx.report("Studio Flat parked up",check(90,90));
  }
});
