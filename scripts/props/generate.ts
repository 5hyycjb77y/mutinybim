import { commandSchema, elementValues, unitSystemOf, type ModelState } from "@permitzip/bim-kernel";
import { scriptCommands } from "@permitzip/bim-script";
import { z } from "zod";
import { drop, level, random, thickness, wall, type Raw, type Step } from "./base";
import { box, ceiling, changeType, loop, move, part, placed, room, route, set, slab, slide } from "./cases";

export const registry = [...scriptCommands()].sort((a,b)=>a.type < b.type ? -1 : a.type > b.type ? 1 : 0);
const schemas = new Map<string,z.core.JSONSchema.JSONSchema>();
type Shape = z.core.JSONSchema.JSONSchema;
type Pick = ReturnType<typeof random>;

// Fallback for newly registered edits. Synthesize a bounded candidate from
// required fields. Arbitrary refinements still have to pass the real parser.
function value(s:Shape, key:string, rng:Pick, ids:string[], id:string, depth=0): unknown {
  if (!s || typeof s!=="object" || depth>7 || s.$ref) return undefined;
  if ("const" in s) return s.const;
  if (s.enum) return s.enum[rng(s.enum.length)];
  const union = s.anyOf ?? s.oneOf;
  if (union?.length) return value(union[rng(union.length)] as Shape,key,rng,ids,id,depth+1);
  if (s.type==="object") return Object.fromEntries((s.required??[]).map(k=>[k,value((s.properties?.[k]??{}) as Shape,k,rng,ids,id,depth+1)]));
  if (s.type==="array") return Array.from({length:Math.min(6,Math.max(1,s.minItems??0))},()=>value(s.items as Shape ?? {},key,rng,ids,id,depth+1));
  if (s.type==="boolean") return !!rng(2);
  if (s.type==="number" || s.type==="integer") {
    const lo = s.minimum ?? (typeof s.exclusiveMinimum==="number" ? s.exclusiveMinimum+1 : -1000);
    return Math.min(s.maximum ?? Infinity,Math.max(lo,[1,100,500,1000][rng(4)]!));
  }
  if (key==="levelId") return "L";
  if (/ids?$/i.test(key) && ids.length && rng(4)) return ids[rng(ids.length)];
  return id.padEnd(Math.min(120,s.minLength??1),"x").slice(0,s.maxLength??120);
}
export function generator(seed: number, misses: Record<string,number>) {
  const rng = random(seed);
  const rates = [0,1,2,3,4,5];
  const pick = <T>(items:readonly T[]):T => items[rng(items.length)]!;
  const prefix:Step[] = [level,{...loop,points:box(0,0,6000+rng(5)*100,4000)},room,slab(),ceiling(),part(),placed(slide()),
    route("duct","duct",1000+rng(4)*250),route("pipe","pipe",700+rng(4)*250)].map(cmd=>({cmd}));
  prefix.push({merge:"same",n:rng(40)});
  return (m: ModelState, i:number, showcase=false):Step => {
    if (!showcase && prefix[i]) return prefix[i]!;
    const all = elementValues(m.elements);
    const ids = all.map(e=>String(e.id));
    const id = "g" + i;
    const live = all.filter(e=>e.kind==="wall" || e.kind==="part" || e.kind==="run_segment" || e.kind==="ceiling" || e.kind==="slab");
    const walls = live.filter(e=>e.kind==="wall");
    const w = walls.length ? pick(walls).id : "w";
    const target = live.length ? pick(live).id : w;
    const x = (rng(12)-3)*750, y = rng(11)*500;
    const units = unitSystemOf(m);
    const formulas:Record<string,()=>Raw> = {
      create_level:()=>({...level,name:"Level "+i,levelId:id,elevationMm:3000*(i+1)}),
      create_element:()=>rng(2) ? slab(box(x,y),id) : {...wall,elementId:id,placement:{kind:"line",start:{x,y},end:{x:x+4000,y}}},
      create_elements:()=>({...loop,idPrefix:id,points:box(x,y)}),
      create_hosted:()=>({type:"create_hosted",elementId:id,kind:"opening",hostId:w,s:750+rng(7)*500,side:1,openingType:pick(["window","door","opening"]),size:{widthMm:850,heightMm:1900}}),
      place_space_in_walls:()=>({...room,spaceId:id,number:id,seed:{x,y}}),
      create_ceiling:()=>ceiling(box(x,y),rng(3)?[]:[box(x+500,y+500,800,800)],id),
      edit_ceiling:()=>({type:"edit_ceiling",ceilingId:"c",heightMm:2000+100*rng(12)}),
      place_part:()=>({...part(),partId:id,mark:id,position:{x,y}}),
      set_parameters:()=>set(rng(101)/100),set_part_type:changeType,
      set_part_position:()=>({type:"set_part_position",ids:["p"],position:"parked"}),
      create_phase:()=>({type:"create_phase",phaseId:id,name:"Phase "+i}),
      set_element_phases:()=>({type:"set_element_phases",ids:[target],phaseCreated:pick(["phase-existing","phase-new"])}),
      set_active_phase:()=>({type:"set_active_phase",phaseId:pick(["phase-existing","phase-new"])}),
      move_elements:()=>move(target,(rng(20)-10)*100),
      set_element_thickness:()=>thickness(100+rng(6)*50,w),
      route_run:()=>route(rng(2)?"pipe":"duct",id,y),
      set_stack_checks:()=>({type:"set_stack_checks",baseClearanceDiameters:1+rng(5)}),
      set_run_insulation:()=>({type:"set_run_insulation",elementId:"duct-s1",scope:"piece",insulation:{kind:"wrap",thicknessMm:10+rng(25)}}),
      set_model_unit_system:()=>({type:"set_model_unit_system",expected:units,unitSystem:units==="metric"?"imperial":"metric"}),
      delete_elements:()=>drop(target),
      undo:()=>({type:"undo",revision:m.revision}),
    };
    if (showcase) {
      const el = pick(walls);
      return {cmd:el?.kind==="wall" ? thickness(el.thickness+1+rng(20),el.id) : formulas.set_model_unit_system!()};
    }
    const targeted = registry.filter(r=>formulas[r.type]);
    for (let j=0;j<50;j++) {
      const row = pick(pick(rates) < 2 ? registry : targeted);
      let cmd = formulas[row.type]?.();
      if (!cmd) {
        let schema = schemas.get(row.type);
        if (!schema) {
          schema = z.toJSONSchema(row.schema,{io:"input",unrepresentable:"any"});
          schemas.set(row.type,schema);
        }
        cmd = {...value(schema,"",rng,ids,id) as object,type:row.type};
      }
      if (commandSchema.safeParse(cmd).success) return {cmd};
      misses[row.type] = (misses[row.type]??0)+1;
    }
    throw Error("generator exhausted");
  };
}
