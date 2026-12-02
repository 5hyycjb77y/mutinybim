import { building, defineScript, units } from "@permitzip/bim-script";

const mm = units.mm;
const point = (x: number, y: number) => ({ x: mm(x), y: mm(y) });
const rect = (x: number, y: number, w: number, h: number) =>
  [point(x,y), point(x+w,y), point(x+w,y+h), point(x,y+h)];

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {
    bays: { type: "number", label: "Drive-through bays", integer: true, min: 1, max: 20, default: 5 },
    rearDoors: { type: "boolean", label: "Provide rear doors", default: true },
    doorType: { type: "choice", label: "Door type", default: "four-fold bifold", choices: [
      { value: "four-fold bifold", label: "Four-fold bifold" }, { value: "overhead sectional", label: "Overhead sectional" },
    ] },
  },
  notes: { publicNote: "Design: synthetic prairie station for a cold-weather door and heating study." },
  run(ctx, v) {
    // Read · Station 0 is a synthetic hall sized like Station 9's apparatus bay
    // (a public open-data model of a real fire hall). The default has five lanes
    // at 4,880 mm centres, 17,935 mm deep, with 7,700 mm clear height and
    // square door frames 4,267 mm on each side.
    const depth = 17935, pitch = 4880, width = pitch * v.bays, storey = 3850, wing = 9000;
    let step = 0;
    const note = (id: string, purpose: string) => {
      ctx.decisions.record({ subject: { kind: "model" }, key: "station.step." + (++step),
        title: purpose, value: id, reasoning: purpose, publicNote: "Design: " + purpose, decidedBy: "Station 0 study" });
    };
    ctx.edit({ type: "set_strict_provenance", enabled: true });
    note("project", "Keep a public rationale for every station edit.");
    ctx.edit({ type: "set_site_location",
      location: { latitudeDeg: 52, longitudeDeg: -106, elevationMm: 500000, timeZoneOffsetHours: -6, label: "Synthetic prairie" },
      designConditions: [{ id: "vortex", label: "Vortex sizing", season: "winter", dryBulbC: -38, dailyRangeC: 0, month: 1, day: 1, windSpeedMPerS: 25 / 3.6, windDirectionDeg: 315, skyClearness: 0 }] });
    note("site", "Locate the synthetic site and prescribe the winter sizing event.");
    ctx.edit({ type: "set_true_north", angleDeg: 15 });
    note("site", "Rotate project north 15 degrees to exercise the export convention.");
    const lower = building.level(ctx, { name: "Station ground", elevation: mm(0) });
    note(lower, "Set the apparatus apron and ground-floor datum.");
    const upper = building.level(ctx, { name: "Station upper", elevation: mm(storey) });
    note(upper, "Set the support wing's second-storey datum.");
    const layer = (name: string) => ({ "material.layer_set": "station." + name });
    const wall = (id: string, level: string, x: number, y: number, xx: number, yy: number, height: number, exterior: boolean) => {
      const chain = building.walls(ctx, { id, level, points: [point(x,y), point(xx,yy)], height: mm(height),
        thickness: mm(exterior ? 253 : 140), values: layer(exterior ? "wall" : "partition") });
      const host = chain.element(1);
      note(host, exterior ? "Build the insulated perimeter on its design centreline." : "Separate conditioned spaces on the room grid.");
      return host;
    };
    const door = (host: string, mark: string) => {
      const id = building.door(ctx, { id: mark, wall: host, along: mm(pitch/2), width: mm(4267), height: mm(4267), mark,
        values: { "thermal.u_value": 1.4, "station.door_type": v.doorType, "station.travel_seconds": v.doorType === "four-fold bifold" ? 10 : 30 } });
      note(id, "Centre a rated vehicle door on its bay and record its travel time.");
    };
    for (let i=0; i<v.bays; i++) {
      const x=i*pitch;
      door(wall("apron-"+i, lower,x,0,x+pitch,0,7700,true),"front-"+(i+1));
      const rear=wall("back-"+i, lower,x,depth,x+pitch,depth,7700,true);
      if(v.rearDoors) door(rear,"rear-"+(i+1));
    }
    wall("bay-west",lower,0,0,0,depth,7700,true);
    const room = (level: string, id: string, name: string, number: string, x: number, y: number, w: number, d: number, h: number) => {
      const space=building.space(ctx,{id,level,number,name,outline:rect(x,y,w,d),ceilingHeight:mm(h)});
      note(space,"Bound the "+name+" thermal zone at its clear height.");
    };
    room(lower,"bay","Apparatus bay","001",0,0,width,depth,7700);
    const ground = building.floor(ctx,{id:"ground-slab",level:lower,points:rect(0,0,width+wing,depth),thickness:mm(275),
      values:{...layer("ground"),"station.edge_insulation_mm":100,"station.edge_depth_mm":1200}});
    note(ground,"Insulate under the slab and specify 100 mm vertical edge insulation to 1.2 m depth.");
    const deck=building.floor(ctx,{id:"wing-deck",level:upper,points:rect(width,0,wing,depth),thickness:mm(150),values:layer("deck")});
    note(deck,"Provide thermal mass between the two support floors.");
    const roof=building.roof(ctx,{id:"station-roof",level:upper,baseOffset:mm(storey),points:rect(0,0,width+wing,depth),
      form:"flat",thickness:mm(338),values:layer("roof")});
    note(roof,"Close the two wings with a continuous insulated roof.");
    const rooms=[["Office","Gear storage","Decon","Mechanical","Workshop","Laundry"],
                 ["Kitchen","Day room","Bunk A","Bunk B","Bunk C","Washroom"]];
    for(let f=0;f<2;f++) {
      const level=f===0?lower:upper;
      for(let j=0;j<3;j++) {
        const y=Math.round(depth*j/3), top=Math.round(depth*(j+1)/3);
        for(let i=0;i<=2;i++) wall("wing-v-"+f+"-"+j+"-"+i,level,width+i*wing/2,y,width+i*wing/2,top,storey,i===2);
        for(let i=0;i<2;i++) {
          const x=width+i*wing/2;
          wall("wing-h-"+f+"-"+j+"-"+i,level,x,y,x+wing/2,y,storey,j===0);
          if(j===2) wall("wing-end-"+f+"-"+i,level,x,depth,x+wing/2,depth,storey,true);
          const k=j*2+i;
          room(level,"support-"+f+"-"+k,rooms[f][k],String((f+1)*100+k+1),x,y,wing/2,top-y,storey);
        }
      }
    }
    ctx.label("Station 0: "+v.bays+" drive-through bays and twelve support rooms");
    ctx.report("Envelope audit", building.envelopeAudit(ctx));
  },
});
