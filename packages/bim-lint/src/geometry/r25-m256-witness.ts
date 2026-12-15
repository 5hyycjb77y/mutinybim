// SPDX-License-Identifier: Apache-2.0
/** Zero-import M256 mechanism reader. The public entry point ALSO requires
 * native zero-import /3 replay; a valid graph alone is not the right machine.
 * Units: m, deg, N. Products for hold reactions are exact bounded dyadics. */
type Band = readonly [number, number];
type Triple = readonly [number, number, number];
export interface ExchangeInput {
  toolN: Band;
  gripNperMm: Band;
  gripMu1024: Band;
  travelMm: number; // after first contact, applied to each spring
  dockKPa: Band;
  brakeNperMm: Band;
  brakeMu1024: Band;
  brakeMm: number;
  yawDisturbanceNmm: Band;
  guardBottom64: number | null; // multiples of 1/64 m; absent geometry => no proof
}
export interface ExchangeForces {
  padNormalN: Band;
  gripN: Band;
  seatN: Band;
  thrustN: Band;
  yawNmm: Band;
  verticalN: Band;
}
export interface ExchangeAnswer {
  verdict: "met" | "short" | "not proven";
  reason: string | null;
  verified: Band | null;
  stoppedCell: Band | null;
}
const bounded = (v: number, hi: number, lo = 0) => Number.isSafeInteger(v) && lo <= v && v <= hi;
const band = (v: Band, hi: number, lo = 0) => Array.isArray(v) && v.length === 2 &&
  bounded(v[0], hi, lo) && bounded(v[1], hi, v[0]);
const keys = (obj: unknown, names: string) => !!obj && typeof obj === "object" &&
  !Array.isArray(obj) && Object.keys(obj).sort().join() === names;
export function validExchange(f: ExchangeInput) {
  return keys(f, "brakeMm,brakeMu1024,brakeNperMm,dockKPa,gripMu1024,gripNperMm,guardBottom64,toolN,travelMm,yawDisturbanceNmm") &&
    band(f.toolN, 500, 1) && band(f.gripNperMm, 500, 1) && band(f.gripMu1024, 1024) &&
    bounded(f.travelMm, 12) && band(f.dockKPa, 100) && band(f.brakeNperMm, 500, 1) &&
    band(f.brakeMu1024, 1024) && bounded(f.brakeMm, 12) && band(f.yawDisturbanceNmm, 100000) &&
    (f.guardBottom64 === null || bounded(f.guardBottom64, 0, -16));
}
function same(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b) return true;
  if (depth > 80 || !a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const l = a as Record<string, unknown>, r = b as Record<string, unknown>;
  return Object.keys(l).length === Object.keys(r).length && (!Array.isArray(a) || a.length === (b as unknown[]).length) &&
    Object.keys(l).every(k => Object.hasOwn(r, k) && same(l[k], r[k], depth + 1));
}
export const exchangeTimes = [0,1,2,3,4,8,9,10,11,12] as const;
type Signal = {op:"cam"; driver:0; knots:Triple[]};
const cam = (...data: [number, number][]): Signal => ({
  op:"cam", driver:0, knots:data.map(([t,y]) => [t,y,0]),
});
type Expr = number | Signal | {lash:number} | {op:"*"|"+"|"-"; a:Expr; b:Expr};
const mul = (a:Expr,b:Expr): Expr => ({op:"*",a,b});
const sub = (a:Expr,b:Expr): Expr => ({op:"-",a,b});

/** Split at changes of custody. In every cell use the same global clock,
 * frames and zero-slope cubic law: each segment stays between its endpoints.
 * Holder qualification uses ONLY the loaded plateau, never the ramp. */
export function exchangeGraph(f: ExchangeInput, ticks: Band) {
  if (f.guardBottom64 === null) throw Error("Missing spindle guard");
  const [a,b] = ticks;
  const angle = cam([0,0],[4,0],[8,180],[12,180]);
  const z = cam([0,0],[3,0],[4,-1/8],[8,-1/8],[9,0],[12,0]);
  const opening = cam([0,1/128],[.5,0],[11.5,0],[12,1/128]);
  const stroke = cam([0,0],[.5,0],[1,f.travelMm],[11,f.travelMm],[11.5,0],[12,0]);
  const vacuum = cam([0,1],[2,1],[3,0],[9,0],[10,1],[12,1]);
  const seat = b <= 2 || a >= 10, hold = a >= 1 && b <= 11;
  const brake = mul(mul(2 * f.brakeMm, {lash:4}),mul(1/1024,{lash:5}));
  const load = {lash:0};
  const demand:Expr = {op:"+", a:32, b:mul(2,load)};
  const requireRows: {id:string; value:Expr; relation:">="; limit:number}[] = [];
  const need = (id:string, x:Expr, y:Expr) => requireRows.push({id,value:sub(x,y),relation:">=",limit:0});
  if (seat) need("dock traction N",mul(mul(vacuum,1000/256),{lash:3}),load);
  if (hold) need("grip traction N",mul(mul(stroke,{lash:1}),mul(2/1024,{lash:2})),load);
  if (b <= 4 || a >= 8) need("shaft dwell Nmm",mul(125,brake),{lash:6});
  if (b <= 3 || a >= 9 || (a === 4 && b === 8)) need("slide dwell N",brake,demand);
  const box = (id:string,frame:number,center:Triple,half:Triple) => ({id,frame,shape:{kind:"box" as const,center,half}});
  // The four sliding pads are integral guide interfaces with the arm bar.
  // Each pad runs on its own side; its y gap at the tool is opening >= 0.
  // Pad contact covers the tool centreline. Each square seat covers the
  // full top face at z=0. Its opening is -z during straight pull or return.
  const bodies = [
    box("arm",1,[0,0,-1/16],[7/16,1/16,1/32]),
    box("tool A",1,[.5,0,-1/16],[1/32,1/32,1/16]),
    box("tool B",1,[-.5,0,-1/16],[1/32,1/32,1/16]),
    box("spindle", -1,[.5,0,1/16],[1/32,1/32,1/16]),
    box("magazine",-1,[-.5,0,1/16],[1/32,1/32,1/16]),
    box("spindle guard",-1,[0,.5,f.guardBottom64/64 + 1/8],[1/16,1/16,1/8]),
    ...[1,-1].flatMap((x,i) => [1,-1].map((y,j) =>
      box("pad "+(i ? "B" : "A")+(j ? "-" : "+"),2+j,[x*15/32,y*5/128,-1/16],[1/16,1/128,1/64]))),
  ];
  const pairs:[number,number][] = [], interfaces:[number,number][] = [];
  for (let i=0;i<bodies.length;i++) for (let j=i+1;j<bodies.length;j++) {
    const padTool = j>=6 && i===1+Math.floor((j-6)/2);
    const dockTool = (i===1 || i===2) && ((b<=4 && j===i+2) || (a>=8 && j===5-i));
    if ((i===0 && j>=6) || padTool || dockTool) interfaces.push([i,j]);
    else pairs.push([i,j]);
  }
  const request = {motion:{kind:"box"},graph:{
    drivers:[{id:"exchange ticks",range:ticks}],
    joints:[
      {id:"arm yaw",parent:-1,kind:"R",at:[0,0,0],axis:2,q:[angle]},
      {id:"withdraw",parent:0,kind:"P",at:[0,0,0],axis:2,q:[z]},
      {id:"near slide",parent:1,kind:"P",at:[0,0,0],axis:1,q:[opening]},
      {id:"far slide",parent:1,kind:"P",at:[0,0,0],axis:1,q:[mul(-1,opening)]},
    ],
    lash:[f.toolN,f.gripNperMm,f.gripMu1024,f.dockKPa,f.brakeNperMm,f.brakeMu1024,f.yawDisturbanceNmm],
    seed:[],constraints:[],bodies,pairs,excludeAdjacent:false,
    rows:[
      {id:"preload stroke mm",value:stroke,relation:"<=",limit:12.000001},
      {id:"seat pressure fraction",value:vacuum,relation:"<=",limit:1.000001},
    ],
    hooks:{inflate:[],require:requireRows},maxDepth:8,maxLeaves:48,
  }} as const;
  return {interfaces,request};
}

interface Cell {
  ticks:Band; interfaces:[number,number][]; support:unknown;
  witness:{ request:unknown; summary:{verdict:string;stop:string|null;failure:string|null} };
}
interface Receipt {
  fixture:ExchangeInput; forces:ExchangeForces|null; cells:Cell[];
  answer:ExchangeAnswer; kind:string;
}
/** Independently recover the equilibria from the two opposing pad reactions,
 * effective area, brake contact radius and the full load on the slide.
 * A receiver never trusts a reduced demand or sums independent holders. */
function loads(f:ExchangeInput,z:ExchangeForces) {
  if (!keys(z,"gripN,padNormalN,seatN,thrustN,verticalN,yawNmm") ||
      !Object.values(z).every(v=>Array.isArray(v) && v.length===2 && v.every(Number.isFinite))) return false;
  return ([0,1] as const).every(i => {
    const normal = f.gripNperMm[i]*f.travelMm, shoe = f.brakeNperMm[i]*f.brakeMm;
    return z.padNormalN[i]===normal && z.gripN[i]*512===normal*f.gripMu1024[i] &&
      z.seatN[i]*16*16===f.dockKPa[i]*1000 &&
      z.thrustN[i]*512===shoe*f.brakeMu1024[i] && z.yawNmm[i]===125*z.thrustN[i] &&
      z.verticalN[i]===32+2*f.toolN[i];
  });
}

/** Receiver builds its own phase schedule and independently grades capacities.
 * Any non-clear graph ends the certified whole-phase prefix. */
export function bindExchange(value:unknown,expected?:ExchangeInput): boolean {
  try {
    const r=value as Receipt;
    if (!keys(r,"answer,cells,fixture,forces,kind") || r.kind!=="r25-m256/v1" ||
        !validExchange(r.fixture) || (expected!==undefined && !same(r.fixture,expected)) || !Array.isArray(r.cells)) return false;
    const f=r.fixture, z=r.forces;
    if (f.guardBottom64===null) return z===null && r.cells.length===0 &&
      same(r.answer,{verdict:"not proven",reason:"missing spindle guard geometry",verified:null,stoppedCell:null});
    if (!z || !loads(f,z)) return false;
    let t=0;
    for (const [i,c] of r.cells.entries()) {
      const end=t===4?8:t+1;
      if (t>=12 || !keys(c,"interfaces,support,ticks,witness") || !same(c.ticks,[t,end])) return false;
      const target=exchangeGraph(f,[t,end]);
      if (!same(c.interfaces,target.interfaces) || !same(c.witness.request,target.request)) return false;
      const ids:string[]=[], capacities:Band[]=[];
      if (t<2) {ids.push("source"); capacities.push(z.seatN);}
      if (t>=1 && t<11) {ids.push("pads"); capacities.push(z.gripN);}
      if (t>=10) {ids.push("destination"); capacities.push(z.seatN);}
      const lo=Math.max(...capacities.map(b=>b[0])),hi=Math.max(...capacities.map(b=>b[1]));
      const status=lo>=f.toolN[1]?"met":hi<f.toolN[0]?"short":"not_proven";
      if (!same(c.support,{range:c.ticks,guaranteed:ids,possible:ids,supportN:[lo,hi],status})) return false;
      const s=c.witness.summary;
      const checks:Record<string,[Band,Band]>={};
      if (t<2 || t>=10) checks["dock traction N"]=[z.seatN,f.toolN];
      if (t>=1 && t<11) checks["grip traction N"]=[z.gripN,f.toolN];
      if (t!==4) checks["shaft dwell Nmm"]=[z.yawNmm,f.yawDisturbanceNmm];
      if (t!==3 && t!==8) checks["slide dwell N"]=[z.thrustN,z.verticalN];
      if (s.verdict==="clear") {
        if (!Object.values(checks).every(([avail,need])=>avail[0]>=need[1])) return false;
        t=end;
        continue;
      }
      const fail=s.verdict==="blocked";
      if (fail && s.stop!=="contact") {
        const row=s.failure && checks[s.failure];
        if (!row || s.stop!=="limit" || row[0][1]>=row[1][0]) return false;
      }
      return i===r.cells.length-1 && same(r.answer,{verdict:fail?"short":"not proven",
        reason:fail?s.failure:s.stop,verified:t?[0,t]:null,stoppedCell:[t,end]});
    }
    return t===12 && same(r.answer,{verdict:"met",reason:null,verified:[0,12],stoppedCell:null});
  } catch {return false;}
}
