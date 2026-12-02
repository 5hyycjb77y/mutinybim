import fs from "node:fs";
import { parts, units } from "@permitzip/bim-script";
import { executeCommand, partSweep, setPartMeshProvider, withUpgradePolicy, type Command, type ModelState, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { MeshCache } from "@permitzip/bim-geometry";
import { LintEngine, DEFAULT_LINT_CONFIG } from "@permitzip/bim-lint";
import { nodeManifoldEngine } from "../../packages/bim-geometry/testing/node-manifold";
import { apply, boxCorners } from "../../packages/bim-kernel/src/part-model/resolve-2";
const W = 4267, H = 4267, mm = units.mm;
type Mechanism = Parameters<ReturnType<typeof parts.part>["mechanism"]>[0];
type Joint = Mechanism["joints"][number];
type Body = Mechanism["bodies"][number];
const base = (name:string) => {
  const b=parts.part(name,{type:"Station vehicle opening", category:"generic"});
  b.instanceParam("travel",{label:"Opening fraction",kind:"number",min:0,max:1,default:0});
  for(const [id,name,role,q] of [["closed","Closed","closed",0],["half","Half","open",0.5],["open","Open","open",1]] as const)
    b.position({id,name,role,values:{travel:q}});
  b.position({id:"event",name:"Opening travel",role:"travel",sweep:{param:"travel",from:0,to:1,steps:60}});
  return b;
};
function bifold() {
  const b=base("Four-fold bifold"), L=W/4;
  const bodies:Body[]=[], joints:Joint[]=[], closures:Mechanism["closures"][number][]=[];
  for(const [side,x,sign] of [["left",0,1],["right",W,-1]] as const) {
    for(let i=0;i<2;i++) {
      const id=side+i;
      b.box({length:mm(L),width:mm(40),height:mm(H)},{id,x:mm(x+sign*(i+0.5)*L),y:mm(20)});
      bodies.push({id,name:id,features:[id]});
    }
    joints.push({kind:"revolute",id:side+"pivot",name:"Jamb hinge",parent:"ground",child:side+"0",
      axis:{at:{x,y:0,z:0},along:"z"},value:{formula:sign+" * 90 * travel"}});
    joints.push({kind:"revolute",id:side+"hinge",name:"Leaf hinge",parent:side+"0",child:side+"1",
      axis:{at:{x:x+sign*L,y:0,z:0},along:"z"}});
    closures.push({kind:"on_line",id:side+"track",name:"Fixed head track",point:{body:side+"1",at:{x:x+2*sign*L,y:0,z:H}},
      line:{body:"ground",at:{x,y:0,z:H},along:"x"},solve:{joints:[side+"hinge"],branch:sign}});
  }
  b.mechanism({bodies,joints,closures});
  return b.build();
}
function sectional() {
  const b=base("Overhead sectional"), count=6, h=H/count;
  const bodies:Body[]=[],joints:Joint[]=[];
  b.box({length:mm(16),width:mm(16),height:mm(16)},{id:"shoe",x:mm(-40)});
  bodies.push({id:"carriage",name:"Guide shoe",features:["shoe"]});
  joints.push({kind:"prismatic",id:"lift",name:"Bottom roller rise",parent:"ground",child:"carriage",axis:{at:{x:0,y:0,z:0},along:"z"},value:{formula:H+" * travel"}});
  // Each successive hinge turns as its panel enters a one-panel transition at the head.
  const angle=(i:number)=>"(-90 * min(1, max(0, 6 * travel - "+(count-i-1)+")))";
  for(let i=0;i<count;i++) {
    const id="panel"+i;
    b.box({length:mm(W),width:mm(40),height:mm(h)},{id,x:mm(W/2),y:mm(20),base:mm(i*h)});
    bodies.push({id,name:"Panel "+(i+1),features:[id]});
    joints.push({kind:"revolute",id:"hinge"+i,name:"Panel hinge "+(i+1),parent:i===0?"carriage":"panel"+(i-1),child:id,
      axis:{at:{x:0,y:0,z:i*h},along:"x"},value:{formula:i===0?angle(i):angle(i)+" - "+angle(i-1)}});
  }
  b.mechanism({bodies,joints,closures:[]});
  return b.build();
}
function table(def:PartTypeDefinition, kind:string, duration:number) {
  const travel=def.positions!.find(p=>p.sweep)!.sweep!;
  const sweep=partSweep(def,{},travel);
  if("refusedAt" in sweep) throw Error(JSON.stringify(sweep));
  let sampledGapMm=Infinity;
  // Truck envelope relative to the first front jamb. It overlaps the door footprint in x.
  const truckMin=[(4267-2600)/2,2100,0], truckMax=[(4267+2600)/2,10300,3350];
  const rows=sweep.states.map(state=>{
    const leaves=state.bodies.filter(b=>b.id!=="ground" && b.id!=="carriage");
    const corners=(body:typeof leaves[number])=>body.drawnBounds.flatMap(box=>boxCorners(box).map(c=>apply(body.transform,c)));
    for(const leaf of leaves) {
      const vertices=corners(leaf);
      const gaps=truckMin.map((lo,k)=>Math.max(0,lo-Math.max(...vertices.map(v=>v[k])),Math.min(...vertices.map(v=>v[k]))-truckMax[k]));
      sampledGapMm=Math.min(sampledGapMm,Math.hypot(...gaps));
    }
    // Clear central vehicle corridor (bifold) or the lintel-to-floor opening below the lowest panel.
    const width=kind==="bifold"?Math.max(0,Math.min(W,...leaves.filter(b=>b.id.startsWith("right")).flatMap(b=>corners(b).map(c=>c[0])))
      -Math.max(0,...leaves.filter(b=>b.id.startsWith("left")).flatMap(b=>corners(b).map(c=>c[0])))):W;
    const height=kind==="sectional"?Math.min(H,Math.max(0,Math.min(...leaves.flatMap(b=>corners(b).map(c=>c[2]))))):width>1e-6?H:0;
    const row = {seconds:state.value*duration, fraction:state.value, areaM2:width*height/1e6, freeHeightM:height/1000};
    if (kind !== "bifold") return row;
    const yaw = (id: string) => {
      const transform = leaves.find(body => body.id === id)!.transform;
      const origin = apply(transform, [0, 0, 0]);
      const end = apply(transform, [1000, 0, 0]);
      return Math.atan2(end[1] - origin[1], end[0] - origin[0]) * 180 / Math.PI;
    };
    return {...row, leftJambYawDeg: yaw("left0"), rightJambYawDeg: yaw("right0")};
  });
  if(rows[0].areaM2>0.001 || rows.at(-1)!.areaM2<16 || rows.some((r,i)=>i>0&&r.areaM2+1e-5<rows[i-1].areaM2)) throw Error("Invalid clear-area curve: "+JSON.stringify([rows[0],rows.at(-1)]));
  // Each 1/6 of the sectional stroke contains one moving absolute panel angle. Bound the
  // change from the nearest sample by lift + arc length, including panel thickness.
  const halfStep=0.5/(rows.length-1);
  const allowance=kind==="sectional" ? halfStep*(H+(H/6+40)*3*Math.PI) : sweep.bounds.missedMm;
  return {rows,missedMm:sweep.bounds.missedMm,sampledGapMm,clearanceLowerBoundMm:sampledGapMm-allowance,allowanceMm:allowance};
}
function add(model:ModelState,command:Command):ModelState {
  const result=withUpgradePolicy(()=>true,()=>executeCommand(model,command));
  if(!result.ok) throw Error(JSON.stringify(result.error));
  return result.model;
}
async function main() {
  installFirstPartyAddOns();
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
  const source:ModelState=JSON.parse(fs.readFileSync(".maxx/station-0.model.json","utf8"));
  const engine=parts.part("Parked apparatus envelope",{type:"Generic occupied volume",category:"generic"});
  engine.box({length:mm(2600),width:mm(8200),height:mm(3350)});
  const result:Record<string,unknown>={};
  for(const [kind,def,seconds] of [["bifold",bifold(),10],["sectional",sectional(),30]] as const) {
    const area=table(def,kind,seconds);
    let model=source,sequence=0;
    const write=(cmd:Command,id:string,note:string)=>{
      model=add(model,cmd);
      model=add(model,{type:"record_determination",determinationId:"motion-note-"+(++sequence),subject:{kind:"model"},key:"station.motion."+sequence,
        value:id,title:note,reasoning:note,publicNote:"Design: "+note,decidedBy:"Station 0 study",inputs:[],decidedAt:"2026-01-01",status:"recorded"} as Command);
    };
    const bay=source.elements.bay;
    if(bay.kind!=="space") throw Error("Bay is missing");
    const levelId=bay.levelId!;
    const types=[{typeId:"station."+kind,definition:def},{typeId:"station.vehicle",definition:engine.build()}];
    write({type:"save_part_types",types} as Command,"mechanisms","Define the door travel and generic parked vehicle.");
    const openings=Object.values(source.elements).filter(e=>e.kind==="opening");
    if(kind==="sectional") write({type:"set_element_values",elementIds:openings.map(e=>e.id),values:{"station.door_type":"overhead sectional","station.travel_seconds":30}} as Command,
      "openings","Match every hosted opening to the sectional comparison mechanism.");
    for(const opening of openings) {
      const front=opening.id.startsWith("front-"), i=Number(opening.id.split("-")[1])-1, id="motion-"+opening.id;
      const centre=(i+0.5)*4880;
      write({type:"place_part",partId:id,typeId:"station."+kind,levelId,position:{x:centre+(front?-W/2:W/2),y:front?0:17935},
        rotationDeg:front?0:180,mark:id} as Command,id,"Place the vehicle door on its fixed jamb.");
    }
    write({type:"place_part",partId:"apparatus",typeId:"station.vehicle",levelId,position:{x:2440,y:6200},mark:"Parked apparatus"} as Command,"apparatus","Park the apparatus 2.1 m inside the first apron door.");
    const lint=new LintEngine(); lint.build(model,[]);
    const config={...DEFAULT_LINT_CONFIG,ruleset:"coordination" as const};
    const unavailable=lint.availability(config).filter(r=>r.rule.startsWith("clash-motion")&&!r.available);
    if(unavailable.length) throw Error(JSON.stringify(unavailable));
    const findings=lint.check({config,ids:["motion-front-1","apparatus"]});
    const vehicle=findings.filter(f=>f.rule.startsWith("clash-motion")&&f.elementIds.includes("apparatus"));
    const untested=findings.filter(f=>f.rule==="clash-motion-untested"&&f.elementIds.includes("motion-front-1"));
    result[kind]={...area,vehicleFindings:[...new Set(vehicle.map(f=>f.rule+" — "+f.message))],untested:[...new Set(untested.map(f=>f.message))],doorCount:Object.keys(model.elements).filter(id=>id.startsWith("motion-")&&!id.startsWith("motion-note-")).length};
    fs.writeFileSync(".maxx/"+kind+".model.json",JSON.stringify(model));
  }
  const csv=["door,seconds,opening_fraction,clear_area_m2,effective_free_height_m"];
  for(const [door,data] of Object.entries(result)) {
    for(const row of (data as ReturnType<typeof table>).rows)
      csv.push([door,row.seconds,row.fraction,row.areaM2,row.freeHeightM].join(","));
  }
  fs.writeFileSync("maxx-out/door-travel.csv",csv.join("\n")+"\n");
  fs.writeFileSync("maxx-out/doors.json",JSON.stringify(result,null,2)+"\n");
}
main().catch(err=>{console.error(err);process.exitCode=1;});
