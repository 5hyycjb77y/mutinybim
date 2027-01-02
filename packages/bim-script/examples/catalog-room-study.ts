// SPDX-License-Identifier: Apache-2.0
/**
 * Catalogue cut to native furniture placement, with two reversible layout studies.
 * All products, dimensions and prices (unknown) are synthetic. No image analysis,
 * real vendor claim, accessibility compliance or delivery route proof.
 * Run: npm run example -- catalog-room-study
 */
import { building, defineScript, documents, units, type LayoutItemSpec, type LayoutProposalResult } from "@permitzip/bim-script";

const { mm } = units;
const at = (x: number, y: number) => ({ x: mm(x), y: mm(y) });
const rect = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
type Cut = {
  key: string; name: string; vendor: string; code: string; finish: string;
  source: string; revision: string;
  size: { width?: number; depth?: number; height?: number; unit?: "mm" | "in" };
  disposition: "wall" | "open"; frontMm: number;
};
const catalogue: readonly Cut[] = [
  { key: "compact-sofa", name: "Compact sofa", vendor: "Synthetic Seating", code: "S-180", finish: "Ochre", source: "Synthetic cut S-180 p.1", revision: "A", size: { width: 1800, depth: 800, height: 850, unit: "mm" }, disposition: "wall", frontMm: 600 },
  { key: "wide-sofa", name: "Wide sofa", vendor: "Synthetic Seating", code: "S-240", finish: "Forest", source: "Synthetic cut S-240 p.1", revision: "A", size: { width: 2400, depth: 900, height: 850, unit: "mm" }, disposition: "wall", frontMm: 600 },
  { key: "chair", name: "Reading chair", vendor: "Synthetic Seating", code: "C-30", finish: "Cream", source: "Synthetic cut C-30 p.1", revision: "B", size: { width: 30, depth: 30, height: 34, unit: "in" }, disposition: "wall", frontMm: 500 },
  { key: "table", name: "Coffee table", vendor: "Synthetic Tables", code: "T-100", finish: "Oak", source: "Synthetic cut T-100 p.1", revision: "A", size: { width: 1000, depth: 500, height: 420, unit: "mm" }, disposition: "open", frontMm: 250 },
];

function dims(cut: Cut) {
  const s = cut.size;
  if (s.unit !== "mm" && s.unit !== "in") throw new Error("Missing or unsupported dimension unit: " + cut.code);
  const scale = s.unit === "in" ? 25.4 : 1;
  const length = (n: number | undefined, field: string) => {
    if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n * scale > 20000) throw new Error("Missing or invalid " + field + ": " + cut.code);
    return s.unit === "in" ? units.in(n) : mm(n);
  };
  return { width: length(s.width, "width"), depth: length(s.depth, "depth"), height: length(s.height, "height") };
}
function item(cut: Cut): LayoutItemSpec {
  return { key: cut.key, label: cut.name, count: 1, ...dims(cut), place: cut.disposition, clearFront: mm(cut.frontMm) };
}
const cutsFor = (wide: boolean) => [catalogue[wide ? 1 : 0]!, catalogue[2]!, catalogue[3]!];
const room = "DESIGN-1";
const sku = (c: Cut) => "catalogue-" + c.key;
const summarise = (p: LayoutProposalResult) => ({ status: p.status, pieces: p.pieces.map(x => ({ sku: x.item, atMm: { x: units.in_(x.place.at.x,"mm"), y: units.in_(x.place.at.y,"mm") }, rotationDeg: x.place.rotationDeg })), tried: p.items.map(x => ({ item:x.item, tried:x.tried, fits:x.fits })) });

export default defineScript({
  kind: "layout", reads: { all: true },
  parameters: { scheme: { type: "choice", label: "Choose a study to place", choices: [{ value: "reading", label: "Reading nook" }, { value:"hosting", label: "Hosting room" }], default: "reading" } },
  run(ctx, values) {
    ctx.note({ publicNote: "Compare two synthetic furnishing schemes in one editable room, place the chosen clear arrangement, and retain the catalogue cuts in FF&E." });
    // Checks happen before native edits. Keep missing/untyped sizes out of any layout.
    for (const invalid of [
      { ...catalogue[0]!, code:"MISSING-WIDTH", size:{ ...catalogue[0]!.size, width:undefined } },
      { ...catalogue[0]!, code:"MISSING-DEPTH", size:{ ...catalogue[0]!.size, depth:undefined } },
      { ...catalogue[0]!, code:"MISSING-UNIT", size:{ ...catalogue[0]!.size, unit:undefined } },
    ]) {
      let refused = false;
      try { dims(invalid); } catch (err) { refused = true; ctx.report("Refused "+invalid.code, String(err)); }
      if (!refused) throw new Error("Bad cut passed parsing");
    }
    const level = building.level(ctx, { name: "Catalogue study level", elevation: mm(0) });
    const walls = building.walls(ctx, { level, points: rect(0,0,5200,4200), closed:true, thickness:mm(200), height:mm(2700) });
    building.floor(ctx, { level, points: rect(0,0,5200,4200), thickness:mm(150) });
    building.door(ctx, { wall:walls.element(1), along:mm(1000), width:mm(900), height:mm(2100), mark:"D-1", swing:"inward" });
    const space = building.space(ctx, { level, number:room, name:"Synthetic living room", outline:rect(100,100,5100,4100) });
    const constraints = building.roomConstraints(ctx, { space });
    if (!constraints.complete || constraints.unread.length || constraints.doors.length !== 1) throw new Error("Incomplete synthetic room constraint read");
    ctx.report("Room before", { area:units.in_(constraints.area,"m2"), doors:constraints.doors.length, keepOut:constraints.keepOut.map(x=>x.source), complete:constraints.complete });
    const blocked = building.checkLayout(ctx, { space, pieces:[{ label:"Chair in doorway", at:at(1000,600), ...dims(catalogue[2]!) }] });
    if (blocked.pieces[0]?.status !== "clash" || !blocked.pieces[0].clashes.some(x=> x.kind==="door_swing" || x.kind==="door_path")) throw new Error("Door control did not clash");
    ctx.report("Doorway candidate", blocked.pieces.map(x=>({ status:x.status, against:x.clashes.map(y=>y.kind) })));

    const proposals = [false,true].map(wide => {
      const name = wide ? "hosting" : "reading";
      const p = building.proposeLayout(ctx, { space, name, items:cutsFor(wide).map(item), step:mm(200) });
      if (p.status!=="found" || p.pieces.length!==3) throw new Error(name+" had no complete candidate");
      const check = building.checkLayout(ctx,{ space, pieces:p.pieces.map(({place:x})=>({label:x.label,at:x.at,width:x.width,depth:x.depth,height:x.height,baseOffset:x.baseOffset,rotationDeg:x.rotationDeg})) });
      if(check.unread.length || check.pieces.some(x=>x.status!=="clear")) throw new Error(name+" preview was not all clear");
      ctx.report(name, { ...summarise(p), clear:check.pieces.length, price:"unknown", fitBasis:"first bounded proposal; static model geometry only" });
      return p;
    });
    const wide = values.scheme === "hosting";
    const chosenKey = wide ? "hosting" : "reading";
    const chosen = proposals[wide?1:0]!;
    for (const c of cutsFor(wide)) {
      ctx.edit({ type:"create_element_type", typeId:sku(c), name:c.name, forKinds:["component"], values:building.ffeValues({ tag:c.code, vendor:c.vendor, itemCode:c.code, finish:c.finish, vendorSize:dims(c), source:c.source, sourceRevision:c.revision }) });
    }
    for(const p of chosen.pieces) {
      const cut = cutsFor(wide).find(c=>c.key===p.item);
      if(!cut || p.state!=="new") throw new Error("Expected a new piece with a cut");
      building.furniture(ctx, { ...p.place, typeId:sku(cut) });
    }
    const placed = building.checkLayout(ctx,{space});
    const after = building.roomConstraints(ctx,{space});
    if(placed.pieces.length!==3 || placed.unread.length || placed.pieces.some(p=>p.status!=="clear") || !after.complete || after.keepOut.some(k=>k.standing.length)) throw new Error("Placed candidate failed its fresh check");
    const ffe = building.ffeSchedule(ctx,{rooms:[space]});
    if(ffe.quantity!==3 || ffe.rows.length!==3 || ffe.rows.some(r=> !r.vendor || !r.itemCode || !r.procurement.source || !r.procurement.sourceRevision || !r.modelledSize || !r.vendorSize.width || !r.vendorSize.depth || !r.vendorSize.height || r.inNoRoom!==0)) throw new Error("Catalogue evidence incomplete");
    ctx.report("Selected", { scheme:chosenKey, pieces:placed.pieces.map(x=>({id:x.id,status:x.status})), doorKeepOuts:after.keepOut.map(x=>({source:x.source,standing:x.standing.length})), price:"unknown" });
    ctx.report("Catalogue receipt", ffe.rows.map(r=>({ item:r.itemCode, vendor:r.vendor, source:r.procurement.source, revision:r.procurement.sourceRevision, catalogue:r.vendorSize, modelled:r.modelledSize, quantity:r.quantity, price:"unknown" })));
    // Put the room number in the view title so a centred room label cannot cover the table.
    const plan = documents.planView(ctx, {
      level, name: room + (wide ? " • Hosting room" : " • Reading nook"), scale: 10,
      discipline: "architecture", hideDrafting: ["space_labels"], crop: { from: at(-300, -300), to: at(5500, 4500) },
    });
    const schedule = documents.ffeSchedule(ctx, { name: "Catalogue provenance", rooms: [space], procurement: true });
    const sheet = documents.sheet(ctx, { number: "A-9000", name: "CATALOGUE STUDY — SYNTHETIC", discipline: "architecture" });
    documents.place(ctx, sheet, plan, { x: mm(405), y: mm(265) });
    documents.place(ctx, sheet, schedule, { x: mm(405), y: mm(560) });
    ctx.label("Two catalogue room schemes; selected " + chosenKey);
  }
});
