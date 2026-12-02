/** @jest-environment node */
import { asElementId, asRevision, DEFAULT_SETTINGS, executeCommand, withUpgradePolicy, type Command, type ModelState } from "@permitzip/bim-kernel";
import { compileModelToEpJson } from "../src";
import { parseEnergyPlusSummaryOutput } from "../src/solver/wasm-worker";

function fixture() {
  let model: ModelState = {modelId:"vortex-regression",revision:asRevision(0),elements:{},connections:[],settings:DEFAULT_SETTINGS};
  const edit=(cmd:Command)=>{
    const r=withUpgradePolicy(()=>true,()=>executeCommand(model,cmd));
    if (!r.ok) throw Error(r.error.message);
    model=r.model;
  };
  const level=asElementId("ground");
  edit({type:"create_level",levelId:level,name:"Ground",elevationMm:0});
  edit({type:"set_true_north",angleDeg:15});
  edit({type:"create_elements",kind:"wall",idPrefix:"shared",levelId:level,points:[{x:6000,y:0},{x:6000,y:4000}],size:{heightMm:6000,thicknessMm:150}});
  for(const [id,start,h] of [["west",0,6000],["east",6000,3000]] as const) {
    edit({type:"create_space",spaces:[{spaceId:asElementId(id),levelId:level,name:id,number:id,ceilingHeightMm:h,
      outline:[{x:start,y:0},{x:start+6000,y:0},{x:start+6000,y:4000},{x:start,y:4000}]}]});
  }
  return model;
}
type Bag=Record<string,Record<string,unknown>>;
describe("cold-station export contracts",()=>{
  it("uses the inverse site rotation in EnergyPlus",()=>{
    expect(Object.values(compileModelToEpJson(fixture()).epJson.Building as Bag)[0]?.north_axis).toBe(-15);
  });
  it("emits only sizing systems with a real air loop",()=>{
    const d=compileModelToEpJson(fixture()).epJson;
    expect(d["Sizing:System"]).toBeUndefined();
    expect(Object.values(d.SimulationControl as Bag)[0]?.do_system_sizing_calculation).toBe("No");
  });
  it("includes a full-year RunPeriod when weather simulation is requested",()=>{
    const d=compileModelToEpJson(fixture(),{runWeatherFilePeriod:true}).epJson;
    expect(Object.values((d.RunPeriod??{}) as Bag)).toContainEqual(expect.objectContaining({begin_month:1,begin_day_of_month:1,end_month:12,end_day_of_month:31}));
  });
  it("does not pair the entire tall wall to half its area",()=>{
    const d=compileModelToEpJson(fixture());
    const walls=Object.values(d.epJson["BuildingSurface:Detailed"] as Bag).filter(v=>v.surface_type==="Wall");
    expect(walls.filter(v=>v.outside_boundary_condition==="Surface")).toHaveLength(0);
    expect(d.warnings.some(w=>w.includes("reciprocal partner"))).toBe(true);
  });
  it("reports and omits a door that extends beyond the host",()=>{
    const m=fixture();
    const r=withUpgradePolicy(()=>true,()=>executeCommand(m,{type:"create_hosted",elementId:asElementId("oversized"),kind:"opening",openingType:"door",
      hostId:asElementId("shared-1"),s:2000,side:1,size:{widthMm:2000,heightMm:7000}}));
    if(!r.ok) throw Error(r.error.message);
    const d=compileModelToEpJson(r.model);
    expect(d.boundaries.spaces.flatMap(s=>s.surfaces.flatMap(f=>f.subSurfaces)).some(o=>!o.withinHostBounds)).toBe(true);
    expect(Object.keys(d.epJson["FenestrationSurface:Detailed"]??{})).toHaveLength(0);
    expect(d.warnings.some(w=>w.includes("oversized"))).toBe(true);
  });
  it("starts a flush door at the declared upper-left corner",()=>{
    const r=withUpgradePolicy(()=>true,()=>executeCommand(fixture(),{type:"create_hosted",elementId:asElementId("flush"),kind:"opening",openingType:"door",
      hostId:asElementId("shared-1"),s:2000,side:1,size:{widthMm:2000,heightMm:2100}}));
    if(!r.ok) throw Error(r.error.message);
    const openings=Object.values(compileModelToEpJson(r.model).epJson["FenestrationSurface:Detailed"] as Bag);
    expect(openings.length).toBeGreaterThan(0);
    for(const o of openings) expect(o.vertex_1_z_coordinate).toBe(2.1);
  });
  it("disambiguates zone identifiers after EnergyPlus case folding",()=>{
    const m=fixture(),west=m.elements.west;
    if(west?.kind!=="space") throw Error("space");
    const id=asElementId("WEST");
    const clone={...west,id};
    const d=compileModelToEpJson({...m,elements:{...m.elements,[id]:clone}});
    const zones=[...d.spaceToZoneName.values()].map(z=>z.toUpperCase());
    expect(new Set(zones).size).toBe(zones.length);
  });
  it("preserves a sensible-only cooling report without invented latent energy",()=>{
    const d=compileModelToEpJson(fixture()),zone=d.spaceToZoneName.get(asElementId("west"))!;
    const result=parseEnergyPlusSummaryOutput(d,{HVACSizingSummary:{ZoneSensibleCooling:{[zone]:{user_design_load_w:1000}}}});
    const space=result.spaces.find(s=>s.spaceId==="west");
    expect(space?.coolingTotalW).toBe(1000);
    expect(space?.coolingLatentW).toBe(0);
    expect(result.warnings.join(" ")).toMatch(/latent/i);
  });
});
