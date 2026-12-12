import { session, type Options, type Failure } from "./session";
import type { Step } from "./base";

// All transitions strictly decrease either list length or structural/number
// complexity. Never accept a different failure, a malformed input or a timeout.
export async function ddmin<T>(xs:T[],keeps:(xs:T[])=>Promise<boolean>) {
  let n=2;
  while (xs.length) {
    const width=Math.ceil(xs.length/n);
    let reduced=false;
    for (let i=0;i<xs.length;i+=width) {
      const sub=xs.slice(0,i).concat(xs.slice(i+width));
      if (await keeps(sub)) { xs=sub; n=Math.max(2,n-1); reduced=true; break; }
    }
    if (!reduced) {
      if (n>=xs.length) break;
      n=Math.min(xs.length,n*2);
    }
  }
  return xs;
}

function* simpler(x:unknown):Generator<unknown> {
  // Shrinking just one survey coordinate towards zero can turn a one-metre
  // fixture into a continent-sized polygon. Keep the world origin pinned.
  if (typeof x==="number" && Math.abs(x)<=100000 && x!==0) {
    yield 0;
    if (Math.abs(x)>1) yield Math.sign(x);
    if (Math.abs(x)>2) yield Math.trunc(x/2);
  } else if (typeof x==="string" && x.length>1) yield "x";
  else if (Array.isArray(x)) {
    for (let i=0;i<x.length;i++) {
      yield x.slice(0,i).concat(x.slice(i+1));
      for (const v of simpler(x[i])) yield x.map((o,j)=>j===i?v:o);
    }
  } else if (x && typeof x==="object") {
    for (const [k,v] of Object.entries(x)) {
      if (["type","require","session","stale","merge","cmd"].includes(k)) continue;
      const copy:Record<string,unknown>={...x};
      delete copy[k];
      yield copy;
      for (const smaller of simpler(v)) yield {...x,[k]:smaller};
    }
    if ("cmd" in x) for (const cmd of simpler(x.cmd)) yield {...x,cmd};
  }
}

export async function reduceFailure(o:Options,trace:Step[],f:Failure,deadline=Infinity) {
  let attempts=0,complete=true;
  const opts={seed:o.seed,steps:o.steps,shape:o.shape,showcase:o.showcase,ifc:o.ifc,every:o.every,only:f.oracle};
  const keeps=async (candidate:Step[])=>{
    if (Date.now()>=deadline || attempts>=1500) { complete=false; return false; }
    attempts++;
    try {
      const r=await session({...opts,trace:candidate});
      return !r.failures.some(e=>e.oracle==="setup" && f.oracle!=="setup") && r.failures.some(e=>e.key===f.key);
    } catch { return false; }
  };
  const reproduced=await keeps(trace);
  if (reproduced) {
    let changed=true;
    while (changed && complete) {
      trace=await ddmin(trace,keeps);
      changed=false;
      outer: for (let i=0;i<trace.length;i++) for (const v of simpler(trace[i])) {
        if (!complete) break outer;
        if (!("cmd" in (v as Step)) && !Number.isFinite((v as {n:number}).n)) continue;
        const sub=trace.slice(); sub[i]=v as Step;
        if (await keeps(sub)) { trace=sub; changed=true; break outer; }
      }
    }
  }
  const jest='/** @jest-environment node */\nimport { session } from "./session";\nit('+JSON.stringify(f.key)+', async () => {\n  const r = await session('+JSON.stringify({...opts,trace},null,2)+');\n  expect(r.failures).toEqual([]);\n});\n';
  return {reproduced,complete,attempts,trace,jest};
}
