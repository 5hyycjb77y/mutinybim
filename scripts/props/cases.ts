import { builtinPartType, exampleFoldingLeaves, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { rect } from "../../packages/bim-kernel/__tests__/part-mechanism-fixtures";
import { drop, level, random, wall, type Raw, type Step } from "./base";

export const box = (x=0,y=0,w=6000,h=4000) => [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const points = (p: number[][]) => p.map(([x,y])=>({x:x!,y:y!}));
export const ceiling = (outline=box(), holes: ReturnType<typeof box>[] = [], ceilingId="c") =>
  ({type:"create_ceiling",ceilings:[{levelId:"L",ceilingId,heightMm:2600,outline,holes}]});
export const slab = (outline=box(), elementId="floor") =>
  ({type:"create_element",elementId,kind:"slab",levelId:"L",placement:{kind:"area",outline}});
export const loop = {type:"create_elements",idPrefix:"ring",levelId:"L",kind:"wall",points:box(),closed:true,size:{thicknessMm:200,heightMm:3000}};
export const room = {type:"place_space_in_walls",spaceId:"room",levelId:"L",seed:{x:3000,y:2000},number:"101",name:"Bay"};
export const route = (domain="duct", idPrefix=domain, y=1400) => ({
  type:"route_run",idPrefix,levelId:"L",domain,points:[{x:0,y},{x:5000,y}],elevationMm:domain==="duct"?2200:914,
  system:domain==="duct"?{id:"supply",name:"Supply",kind:"supply_air"}:{id:"cold",name:"Cold",kind:"domestic_cold_water"},
  size:domain==="duct"?{shape:"rect",width:300,height:200}:{shape:"pipe",nominalMm:25.4,material:"copper"},
});
export const placed = (partType:PartTypeDefinition,partId="p",typeId="T",x=0) =>
  ({type:"place_part",partId,typeId,partType,levelId:"L",position:{x,y:0},mark:partId});
export const panel = () => builtinPartType("builtin:panelboard-225-mcb@1")!;
export const part = () => {
  const entry = builtinPartType("builtin:disconnect-fused-60-480@1")!;
  return placed(entry.definition,"unit",entry.id,2500);
};
export const changeType = () => ({type:"set_part_type",partIds:["unit"],typeId:panel().id,partType:panel().definition});
export function slide(): PartTypeDefinition {
  return {
    ...exampleFoldingLeaves(), familyName:"Slider",typeName:"Test",typeParams:[],typeValues:{},
    instanceParams:[{name:"q",label:"Travel",kind:"number",min:0,max:1,default:0}],
    positions:[{id:"parked",name:"Parked",role:"closed",values:{q:0},envelopes:[]},
      {id:"travel",name:"Travel",role:"travel",sweep:{param:"q",from:0,to:1,steps:1},envelopes:[]}],
    model:{schema:3,id:"block_model",referencePlanes:[],sketches:[rect("foot","base",0,0,100,40)],
      profiles:[{id:"outline",name:"Outline",sketch:"foot",outer:{edges:["foot_rect"]}}],
      features:[{kind:"extrude",id:"solid",name:"Solid",operation:"join",profile:"outline",start:0,end:100}],
      bodies:[{id:"block",name:"Block",features:["solid"]}],
      joints:[{kind:"prismatic",id:"slide",name:"Slide",parent:"ground",child:"block",axis:{at:{x:0,y:0,z:0},along:"y"},
        value:{param:"q",scale:4000},limits:{min:0,max:4000}}],closures:[],symbols:[],types:[],planDisplay:"model"},
  };
}
export const set = (q:number) => ({type:"set_parameters",id:"p",scope:"instance",values:{q}});
export const move = (id:string,dy:number) => ({type:"move_elements",ids:[id],delta:{x:0,y:dy}});
const commands = (...cs:Raw[]):Step[] => cs.map(cmd=>({cmd,require:true}));
const phase = {type:"set_active_phase",phaseId:"phase-existing"};
export const names = ["same","edit","delete","disjoint","sill","slit","hole","nested","offset","batch","restore","level","stale","void","remote","facts","packs","room","ifc"] as const;
export function scenario(name:string, seed:number): Step[] {
  const n = seed === 0 ? 0 : random(seed)(40);
  switch (name) {
    case "same": case "edit": case "delete": case "disjoint": case "sill": return [{merge:name,n}];
    case "slit": return commands(level,ceiling(points([[6549,10999],[9789,10999],[10763,11974],[10763,10999],[6549,10999]]).map(p=>({...p,x:p.x+n}))));
    case "hole": return commands(level,ceiling(points([[0,0],[10000,0],[10000,10000],[6000,10000],[6000,3000],[4000,3000],[4000,10000],[0,10000]]),[box(3000,6000+n,4000,1000)]));
    case "nested": return commands(level,ceiling(box(),[box(500,500,3000,2500),box(1000+n,1000,1200,1100)]));
    case "offset": return commands(level,ceiling(box(900000000+n,900000000+n,1000,1000)));
    case "batch": return commands(level,wall,{type:"batch_edits",commands:[
      {type:"create_phase",phaseId:"f",name:"Future"+n},{type:"set_element_phases",ids:["w"],phaseCreated:"f"}]});
    case "restore": return commands(level,{...wall,size:{thicknessMm:150+n,heightMm:3000}},phase,drop("w"));
    case "level": return [...commands(level,{...wall,size:{thicknessMm:150+n,heightMm:3000}}),{cmd:{type:"undo",revision:1}}];
    case "stale": {
      const batch = {type:"batch_edits",commands:[set(.1)],expectedHeadRevision:3};
      return [...commands(level,placed(slide()),{...route("duct","obstacle",9000),points:[{x:-1000,y:9000},{x:1000,y:9000}],elevationMm:50,size:{shape:"rect",width:100,height:100}},batch),
        {cmd:move("obstacle-s1",-4980+n),session:"b",require:true},
        {cmd:{...batch,commands:[set(.9)],expectedHeadRevision:4},stale:true}];
    }
    case "void": return commands(level,wall,{...route("pipe"),points:[{x:1524+n,y:-914},{x:1524+n,y:914}]},
      {type:"create_hosted",elementId:"cut",kind:"opening",openingType:"opening",hostId:"w",s:1524+n,side:1,
       size:{widthMm:152,heightMm:152},values:{"opening.sill_mm":838}});
    case "remote": {
      const r = builtinPartType("builtin:rtu-5-ton@1")!;
      return commands(level,placed(r.definition,"remote",r.id,20000+n),slab());
    }
    case "facts": return commands(level,{...placed({
      familyName:"Device",typeName:"Test",category:"generic",typeParams:[],typeValues:{},
      instanceParams:[{name:"type_id",kind:"text",label:"Type ID"}],geometry:[{kind:"box",center:[0,0,500],size:[600,600,1000]}],
      symbol:[{kind:"rect",center:[0,0],size:[600,600]}],tagFields:[],connectors:[],source:{kind:"builtin",libraryVersion:"1.0.0"},
    }),values:{type_id:"label"+n}});
    case "packs": return commands(level,loop,room,slab(),ceiling(box(),[box(500,500,500,500)]),
      {type:"create_hosted",kind:"opening",elementId:"door",openingType:"door",hostId:"ring-1",s:1500,side:1,size:{widthMm:900}},
      part(),changeType(),placed(slide()),set(.35),route(),route("pipe","water"),{...route("pipe","fire",3500),system:{id:"fp",name:"Fire",kind:"fire_protection_wet"},size:{shape:"pipe",nominalMm:38.1,material:"copper"}},
      {type:"set_run_insulation",elementId:"duct-s1",insulation:{kind:"wrap",thicknessMm:25.4},scope:"piece"},
      {type:"set_stack_checks",baseClearanceDiameters:3},
      {type:"civil.create_feature_line",id:"pad",name:"Pad",role:"building_pad",closed:true,vertices:box().map(({x,y})=>({xMm:x,yMm:y,elevationMm:50+n}))},
      {...wall,elementId:"beam",kind:"beam",classId:"struct.beam",size:undefined},phase,{type:"set_element_phases",ids:["ring-1"],phaseCreated:"phase-existing"});
    case "ifc": return commands(level,{type:"add_architecture",levelId:"L",walls:[],openings:[],casework:[],rooms:[{roomId:"r",number:"101",name:"Bay",outline:box(0,0,6000+n,4000)}]});
    case "room": return commands(level,loop,room);
    default: throw Error("unknown scenario " + name);
  }
}
