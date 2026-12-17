// SPDX-License-Identifier: Apache-2.0
/** Zero-import contact reader + native /3 questions. Arithmetic on the integer
 * lattice here is exact. The zero-import graph reader checks moving cells
 * using outward intervals; use readTap to require BOTH readers and the seals.
 * Synthetic indexed grooves, not a claim about a commercial catch. */
type Pair = readonly [number,number];
export interface Tap {
  scale: number; pinUm: number; grooveUm: number;
  engagementUm: number; withdrawUm: number;
  preloadMN: Pair; stiffnessMNperMM: Pair; muMilli: Pair; biasMN: Pair;
  handMN: Pair; pullMN: Pair; magneticHoldMN: Pair; pocketLimitMN: number;
}
export type TapStatus = "met" | "short" | "not proven";
export interface TapAnswer {
  status:TapStatus; reason:string|null; requested:Pair; verified:Pair|null;
  mode:string; failurePiece:number|null;
}
export interface TapSeat {
  piece:number; mode:string; command:"push"|"release";
  endUm:Pair; capPointUm:Pair; axis:1|-1; selectorNext:number;
}
export interface TapProof {
  offsetRadiiUm:Pair; selectorSpareUm:number; steps:TapSeat[];
  pocket:null|{incoming4MN:Pair;outgoing4MN:Pair; lowerContactsUm:Pair[]; magneticReserveMN:number};
}
export interface TapSummary {
  verdict:"clear"|"blocked"|"not_proven"; failure:string|null; stop:string|null;
  verified:readonly Pair[]|null;
}
const int=(n:number,lo:number,hi:number)=>Number.isInteger(n)&&n>=lo&&n<=hi;
const band=(p:Pair,min:number,max:number)=>Array.isArray(p)&&p.length===2&&int(p[0],min,max)&&int(p[1],p[0],max);
export function validTap(f:Tap){
  return !!f&&Object.keys(f).length===13&&int(f.scale,1,4)&&int(f.pinUm,100,6000)&&f.pinUm%5===0&&int(f.grooveUm,100,6000)
    &&int(f.engagementUm,1,5000)&&int(f.withdrawUm,0,10000)&&int(f.pocketLimitMN,1,100000)
    &&band(f.preloadMN,1,100000)&&band(f.stiffnessMNperMM,1,1000)&&band(f.muMilli,0,1000)
    &&band(f.biasMN,1,100000)&&band(f.handMN,1,100000)&&band(f.pullMN,0,100000)&&band(f.magneticHoldMN,1,100000);
}
type S = number|{d:number}|{op:"+"|"-"|"*"|"/";a:S;b:S}|{op:"square";a:S};
const mul=(a:S,b:S):S=>({op:"*",a,b}), diff=(a:S,b:S):S=>({op:"-",a,b});
const plus=(a:S,b:S):S=>({op:"+",a,b}), div=(a:S,b:S):S=>({op:"/",a,b});
/** Exact authored line endpoints plus the two rational crowns:
 * q = 3 tan(theta/2), sin = 6q/(9+q²), cos = (9−q²)/(9+q²).
 * No libm or chord approximations. D,Y proportional to |x'|,y'.
 * The lower rail pushes the non-rotating pin up against bias B. For
 * s=Y/D, normal N=B sqrt(1+s²)/(1−mu*s). Required axial force in
 * the direction of travel is B(s+mu)/(1−mu*s), increasing in mu;
 * check both endpoints of B as sign may change. Residual force goes
 * to a passive speed regulator. No inertial credit or static friction
 * credit at the pocket. Moving cells cover breakaway through upper mu.
 */
export function tapGraph(f:Tap,i:number){
  if(!validTap(f)||!int(i,0,7))throw Error("tap domain");
  const q:S={d:0},sq:S={op:"square",a:q},den=plus(9,sq);
  const knots=[[0,0],[16,12],[22,12],[26,9],[14,0],[26,-9],[22,-12],[16,-12],[0,0]] as const;
  const linear=(k:0|1)=>plus(knots[i]![k],mul(knots[i+1]![k]-knots[i]![k],div(plus(q,1),2)));
  const crown=i===1||i===6, sign=i===1?1:-1;
  const x=mul(f.scale,crown?plus(19,div(mul(30*sign,q),den)):linear(0));
  const y=mul(f.scale,crown?mul(sign,plus(8,div(mul(5,diff(9,sq)),den))):linear(1));
  const d=crown?diff(9,sq):4, v=crown?mul(-6*sign,q):3*Math.sign(knots[i+1]![1]-knots[i]![1]);
  const press=i<3||i===4, j=press?1:0;
  const spring=plus(f.preloadMN[j],mul(f.stiffnessMNperMM[j],x));
  const available=press?diff(f.handMN[0],spring):spring;
  const friction=f.muMilli[1], base=diff(mul(1000,d),mul(friction,v)), slide=plus(mul(1000,v),mul(friction,d));
  return {
    motion:{kind:"path",segments:[[[-1],[0]],[[0],[1]]],tube:[0]},
    graph:{drivers:[{id:"heart-"+i,range:[-1,1]}],seed:[],constraints:[],
      joints:[{id:"axial spring slide",kind:"P",axis:0,parent:-1,at:[0,0,0],q:[div(x,1000)]},
        {id:"biased pin",kind:"P",axis:1,parent:0,at:[0,0,0],q:[div(y,1000)]}],
      rows:[],bodies:[],pairs:[],excludeAdjacent:false,maxDepth:9,maxLeaves:160,
      hooks:{inflate:[],require:[
        {id:"positive normal denominator",value:base,relation:">",limit:0},
        {id:"low bias traction",value:diff(mul(available,base),mul(f.biasMN[0],slide)),relation:">",limit:0},
        {id:"high bias traction",value:diff(mul(available,base),mul(f.biasMN[1],slide)),relation:">",limit:0},
      ]},
    },
  } as const;
}
export function sameTap(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  if(Array.isArray(a)&&Array.isArray(b)&&a.length!==b.length)return false;
  const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
  return Object.keys(x).length===Object.keys(y).length&&Object.keys(y).every(k=>Object.hasOwn(x,k)&&sameTap(x[k],y[k]));
}
/** Verify the mode transitions *from* the ordered, independently replayed
 * graph summaries. No cyclic wrap on a partial result. Each graph spans two
 * half pieces. Within a failed sweep preserve its dyadic G3 prefix. A failed dwell
 * gets no credit for its incoming piece.
 */
export function readTapBinding(f:Tap,a:TapAnswer,p:TapProof,g:readonly TapSummary[]):boolean{
  if(!validTap(f))return false;
  const r=f.pinUm,u=f.scale*1000;
  const stops:TapSeat[]=[];
  let mode="open", pocket:TapProof["pocket"]=null;
  const verified=(n:number)=>{
    const failed=g[n];
    const last=n+(failed&&failed.verdict!=="clear"&&failed.verified?failed.verified[0]![1]/2:0);
    return last?[0,last]:null;
  };
  const end=(status:TapStatus,reason:string|null,n:number,count:number,fail:number|null=null)=>
    g.length===count&&sameTap(a,{status,reason,requested:[0,8],verified:verified(n),mode,failurePiece:fail})
    &&sameTap(p,{offsetRadiiUm:[5*u-f.grooveUm,5*u+f.grooveUm],
      selectorSpareUm:f.withdrawUm-f.engagementUm,steps:stops,pocket});
  if(f.grooveUm>=5*u)return end("not proven","folded offset",0,0);
  if(r>f.grooveUm)return end("short","pin interference",0,0,0);
  if(r<f.grooveUm)return end("not proven","unmodelled play",0,0);
  if(f.withdrawUm<=f.engagementUm)return end("not proven","selector overlap",0,0);
  // Do not assign arbitrary orientation to a cap: its axial normal must
  // point out of the terminated groove. Every real reversal changes sign.
  for(let i=0;i<8;i++){
    const w=g[i]!;
    if(w.verdict!=="clear"){
      if(w.verdict==="blocked"&&w.failure)return end("short",w.failure,i,i+1,i);
      return w.verdict==="not_proven"&&end("not proven",w.stop,i,i+1);
    }
    if(!sameTap(w.verified,[[0,2]]))return false;
    if(i===2||i===3||i===4||i===7){
      const out=i===2||i===4?1:-1, x=out===1?26*u:i===3?14*u:0, y=i===2?9*u:i===4?-9*u:0;
      const name=i===2?"upper stop":i===3?"pocket":i===4?"lower stop":"open";
      if(i===3) {
        // At rest choose zero static drag. Contact directions on the incoming
        // and outgoing lower walls are (-3,4)/5 and (+3,4)/5. Equilibrium
        // along x gives cap compression S+pull ± 3B/4, not simply S.
        const low=4*(f.preloadMN[0]+14*f.scale*f.stiffnessMNperMM[0]);
        const high=4*(f.preloadMN[1]+14*f.scale*f.stiffnessMNperMM[1]+f.pullMN[1]);
        const b=f.biasMN;
        pocket={incoming4MN:[low+3*b[0],high+3*b[1]],outgoing4MN:[low-3*b[1],high-3*b[0]],
          lowerContactsUm:[[x+3*r/5,-4*r/5],[x-3*r/5,-4*r/5]],magneticReserveMN:f.magneticHoldMN[0]-f.pullMN[1]};
        if(low<=3*b[1])return end("not proven","cap unloads during index",i,i+1);
        if(high+3*b[1]>4*f.pocketLimitMN)return end("short","pocket reaction",i,i+1,i);
        if(f.pullMN[1]>f.magneticHoldMN[0])return end("short","magnetic pickup",i,i+1,i);
      }
      mode=name;
      stops.push({piece:i,mode,command:out===1?"push":"release",endUm:[x,y],capPointUm:[x+r*out,y],
        axis:out,selectorNext:(i+1)%8});
    }
  }
  return end("met",null,8,8);
}
