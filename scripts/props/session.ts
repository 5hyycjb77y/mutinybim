import { createHash } from "node:crypto";
import { applyChangeset, canonicalJson, commandSchema, elementValues, type Changeset, type ModelState } from "@permitzip/bim-kernel";
import { convert } from "@permitzip/bim-units";
import { modelFileText, parseModelFile } from "../../packages/bim-cli/src/model-file";
import { decide, empty, type Step } from "./base";
import { generator } from "./generate";
import { geometry } from "./geometry";
import { advance, fresh } from "./lint";
import { checkMerge } from "./merge";
import { checkReads } from "./reads";

export type Counts = Record<string,number>;
export function add(counts:Counts,key:string,n=1) { counts[key]=(counts[key]??0)+n; }
export const digest = (s:string) => createHash("sha256").update(s).digest("hex");
const rows = new WeakMap<object,string>();
function content(m:ModelState) {
  const elements = elementValues(m.elements).map(el=>{
    let row = rows.get(el);
    if (!row) {
      const {version,authoredRev,...body}=el;
      row = canonicalJson(body);
      rows.set(el,row);
    }
    return row;
  }).sort();
  const {revision,elements:ignored,connections,...rest}=m;
  return digest(canonicalJson(rest)+"\n"+elements.join("\n")+"\n"+connections.map(canonicalJson).sort().join("\n"));
}
function inverse(m:ModelState,h:Changeset[],revision:number) {
  const d=decide(m,h,{type:"undo",revision});
  if (!d.ok) throw Error("inverse-refused " + d.error.message);
  return d;
}
function roundTrip(m:ModelState,h:Changeset[],before:string,after:string,plant:boolean) {
  const undo = inverse(m,h,m.revision);
  const back = plant ? {...undo.model,modelId:"mutated"} : undo.model;
  if (content(back)!==before) throw Error("undo-content " + h.at(-1)?.command.type);
  const redo = inverse(undo.model,[...h,undo.changeset],undo.model.revision);
  if (content(redo.model)!==after) throw Error("redo-content " + h.at(-1)?.command.type);
}
function unwind(m:ModelState,h:Changeset[],start:string) {
  const log=h.slice();
  for (let i=h.length-1;i>=0;i--) {
    const d=inverse(m,log,h[i]!.revision);
    log.push(d.changeset);
    m=d.model;
  }
  if (content(m)!==start) throw Error("unwind-content");
}
function save(m:ModelState,plant:boolean) {
  const text = modelFileText(m);
  const parsed = parseModelFile(text,"props.model.json");
  const loaded = plant ? {...parsed,connections:[],modelId:"changed"} : parsed;
  if (modelFileText(loaded)!==text && canonicalJson(m)!==canonicalJson(loaded)) throw Error("save-drift");
}
export type Failure = { oracle:string; key:string; step:number; message:string; frame:string };
function failure(oracle:string,step:number,error:unknown):Failure {
  const err=error instanceof Error ? error : Error(String(error));
  const frame=(err.stack?.split("\n").find(l=>l.includes(" at "))??"unknown").trim().replace(/.*?(scripts\/props\/|packages\/)/,"$1").replace(/:\d+:\d+\)?$/,"");
  const code=err.message.split(/\s/)[0]!.slice(0,70);
  return {oracle,step,key:[oracle,code,frame].join(":"),message:err.message.slice(0,1500),frame};
}
export interface Options { seed:number; steps:number; every:number; trace?:Step[]; showcase?:boolean; plant?:string; only?:string; ifc?:boolean; shape?:string }
export async function session(o:Options) {
  const commands:Counts={}, accepted:Counts={}, refused:Counts={}, misses:Counts={}, checks:Counts={};
  const failures:Failure[]=[], trace:Step[]=[];
  const draw=generator(o.seed,misses);
  let m=o.showcase ? (await import("@permitzip/bim-first-party/seed")).createShowcaseDemoModel("props-showcase") : empty();
  const log:Changeset[]=[];
  const initial=content(m);
  let previous=initial;
  const engine=(!o.only || o.only==="lint") ? fresh(m) : null;
  const want=(name:string)=>!o.only || name===o.only;
  const plant=(name:string)=>o.plant===name;
  function fail(name:string,err:unknown) {
    const f=failure(name,trace.length,err);
    if (!failures.some(old=>old.key===f.key)) failures.push(f);
  }
  const test=(name:string,go:()=>void)=>{
    if (!want(name)) return;
    try { go(); add(checks,name); } catch(err) { fail(name,err); }
  };
  const total=o.trace?.length ?? o.steps;
  for (let i=0;i<total;i++) {
    const step = o.trace?.[i] ?? draw(m,i,o.showcase);
    trace.push(step);
    if ("merge" in step) {
      if (want("merge")) {
        try { await checkMerge(step.merge,step.n,plant("merge")); add(checks,"merge."+step.merge); }
        catch(err) { fail("merge",err); }
      }
      continue;
    }
    const cmd=step.cmd;
    if (!commandSchema.safeParse(cmd).success) throw Error("invalid input "+cmd.type);
    add(commands,cmd.type);
    const b=m;
    const checkpoint=(i+1)%o.every===0 || i===total-1;
    try {
      if (plant("command")) throw Error("planted-exception");
      const d=decide(b,log,cmd,step.session);
      if (!d.ok && (!d.error.code || !d.error.message || !Array.isArray(d.error.elementIds))) throw Error("untyped-refusal");
      add(checks,"command");
      if (step.stale && (d.ok || d.error.code!=="stale_base")) fail("command",Error("stale-accepted"));
      if (!d.ok) {
        add(refused,d.error.code);
        if (step.stale && d.error.code==="stale_base") add(checks,"stale");
        if (step.require && !(cmd.type==="create_ceiling" && d.error.code==="invalid_value" && ["slit","hole","nested"].includes(o.shape??""))) fail("setup",Error("required-"+cmd.type+" "+d.error.message));
        continue;
      }
      m=d.model; log.push(d.changeset); add(accepted,cmd.type);
      if (want("replay") && checkpoint) test("replay",()=>{
        if (canonicalJson(applyChangeset(b,d.changeset))!==canonicalJson(m)) throw Error("changeset-drift");
      });
    } catch(err) { fail("command",err); break; }
    const cs=log.at(-1)!;
    if (want("undo")) {
      const after=content(m);
      test("undo",()=>roundTrip(m,log,previous,after,plant("undo")));
      previous=after;
    }
    if (cmd.type==="undo") test("references",()=>{
      for (const el of elementValues(m.elements)) {
        if (el.kind!=="wall" || !el.placement) continue;
        const id=el.placement.levelId;
        if (id && b.elements[id]?.kind==="level" && !m.elements[id]) throw Error("dangling-level "+el.id+" "+id);
      }
    });
    if (engine) {
      try { add(checks,"lint."+advance(engine,b,m,cs,checkpoint,plant("lint"))); }
      catch(err) { fail("lint",err); if (engine.model!==m) engine.build(m); }
    }
    if (checkpoint) {
      test("save",()=>save(m,plant("save")));
      test("geometry",()=>add(checks,"rings",geometry(m,plant("geometry"))));
      test("units",()=>{
        const mm=elementValues(m.elements).find(e=>e.kind==="wall")?.thickness ?? 304.8;
        const ft=convert(mm,"mm","ft");
        if (!Number.isFinite(ft) || Math.abs(ft*304.8-mm)>1e-8 || Math.abs(convert(ft,"ft","mm")-mm)>1e-8) throw Error("length");
      });
      if (want("reads")) {
        try { add(checks,"handlers",await checkReads(m,plant("reads"))); add(checks,"reads"); }
        catch(err) { fail("reads",err); }
      }
    }
  }
  if (log.length) test("unwind",()=>unwind(m,log,initial));
  if (o.ifc && want("ifc")) {
    try {
      const { checkIfc } = await import("./ifc");
      add(checks,"ifc.rooms",checkIfc(m));
    } catch(err) { fail("ifc",err); }
  }
  return {seed:o.seed,steps:trace.length,committed:log.length,commands,accepted,refused,misses,checks,failures,trace,sessionHash:digest(JSON.stringify(trace)),modelHash:content(m)};
}
