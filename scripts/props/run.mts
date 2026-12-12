import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { BASE } from "./base";
import { names, scenario } from "./cases";
import { registry } from "./generate";
import { add, session, type Counts } from "./session";
import { reduceFailure } from "./shrink";

const { values: args }=parseArgs({options:{
  seeds:{type:"string",default:"1..3"}, steps:{type:"string",default:"200"}, every:{type:"string",default:"5"},
  budget:{type:"string",default:"20m"}, out:{type:"string",default:"props-out"}, case:{type:"string",default:"random"},
  shrink:{type:"boolean"}, quiet:{type:"boolean"},
}});
const match=/^(\d+)(?:\.\.(\d+))?$/.exec(args.seeds);
const seconds=/^(\d+)(s|m|h)$/.exec(args.budget);
const a=Number(match?.[1]),b=Number(match?.[2]??a), steps=Number(args.steps), every=Number(args.every);
if (!match || !seconds || ![a,b,steps,every].every(Number.isSafeInteger) || b<a || b>4294967295 || steps<1 || steps>200 || every<1 || !Number(seconds[1])) {
  throw Error("Use --seeds A..B --steps 1..200 --every K --budget 20m --out DIR");
}
const start=Date.now(), deadline=start+Number(seconds[1])*({s:1000,m:60000,h:3600000}[seconds[2]!]!);
const dir=args.out;
mkdirSync(dir,{recursive:true});
const meta={base:BASE,revision:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),node:process.version,
  mode:args.case,steps,every,liveMCP:"not run"};
const save=(path:string,data:unknown)=>{
  writeFileSync(path+".part",JSON.stringify(data)+"\n");
  renameSync(path+".part",path);
};
const sums={commands:{} as Counts,accepted:{} as Counts,checks:{} as Counts,refused:{} as Counts,misses:{} as Counts};
const seen = new Map<string,{seed:number;count:number;step:number;message:string}>();
let completed=0,resumed=0,generated=0,committed=0,elapsedMs=0,peakRSS=0;
const totals=()=>({completed,resumed,generated,committed,elapsedMs,peakRSS,distinct:seen.size});
for (let seed=a;seed<=b;seed++) {
  const path=join(dir,"seed-"+seed+".json");
  const shape=args.case==="corpus"?names[seed%names.length]!:args.case;
  const options={seed,steps,every:shape==="random"||shape==="showcase"?every:1,shape,showcase:shape==="showcase",ifc:shape==="ifc"};
  type RecordFile=Awaited<ReturnType<typeof session>> & {meta:typeof meta;ms:number;rss:number;shape:string};
  let result:RecordFile;
  if (existsSync(path)) {
    result=JSON.parse(readFileSync(path,"utf8"));
    if (result.seed!==seed || JSON.stringify(result.meta)!==JSON.stringify(meta)) throw Error("Incompatible checkpoint "+path);
    resumed++;
  } else {
    if (Date.now()>=deadline) break;
    const t=Date.now();
    const trace=shape==="random"||shape==="showcase"?undefined:scenario(shape,seed);
    const r=await session({...options,trace});
    result={meta,shape,...r,ms:Date.now()-t,rss:process.memoryUsage().rss};
    save(path,result);
  }
  completed++; generated+=result.steps; committed+=result.committed; elapsedMs+=result.ms;peakRSS=Math.max(peakRSS,result.rss);
  for (const k of Object.keys(sums) as (keyof typeof sums)[]) {
    for (const [key,n] of Object.entries(result[k])) add(sums[k],key,n);
  }
  for (const f of result.failures) {
    const existing=seen.get(f.key);
    if (existing) { existing.count++; continue; }
    seen.set(f.key,{seed,count:1,step:f.step,message:f.message});
    if (args.shrink && Date.now()<deadline) {
      const id=f.key.split(":").slice(0,2).join("-").replace(/[^a-z0-9-]/gi,"_");
      const dst=join(dir,id+".json");
      if (existsSync(dst)) continue;
      const minimal=await reduceFailure(options,result.trace.slice(0,f.step),f,deadline);
      save(dst,{meta,seed,shape,f,...minimal});
      if (minimal.reproduced) writeFileSync(join(dir,id+".test.ts"),minimal.jest);
    }
  }
  if (completed%10===0) console.log(JSON.stringify(totals()));
}
const untried=registry.map(r=>r.type).filter(t=>!sums.commands[t]);
const summary={meta,range:[a,b],...totals(),...sums,failures:Object.fromEntries(seen),registered:registry.length,untried,
  wallMs:Date.now()-start,last:completed?a+completed-1:null};
save(join(dir,"summary.json"),summary);
console.log(JSON.stringify({...totals(),last:summary.last,wallMs:summary.wallMs,deferred:sums.checks["lint.deferred"]??0}));
if (!args.quiet && completed>resumed) appendFileSync("PROPS-PROGRESS.md","\n- **Ran** · "+meta.revision.slice(0,9)+" "+args.case+" "+a+".."+summary.last+
  ", "+completed+" seeds ("+resumed+" resumed), "+generated+" steps, "+committed+" commits, "+elapsedMs+" ms seed time, "+
  (sums.checks["lint.deferred"]??0)+" deferred, "+seen.size+" signatures before triage.\n");
if (seen.size) process.exitCode=1;
