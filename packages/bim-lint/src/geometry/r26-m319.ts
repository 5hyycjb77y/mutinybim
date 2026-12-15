// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphWitness } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { heartGraph, readHeartBinding, sameHeart, validHeart, type Heart, type HeartAnswer,
  type HeartProof, type HeartStatus, type Row, type Cell, type Vertex } from "./r26-m319-witness";
export type { Heart } from "./r26-m319-witness";

export function heartFixture(changes:Partial<Heart>={}):Heart{
  return {stepUm:700,playUm:0,pushUm:26000,preloadMN:[2300,2600],stiffnessMNperMM:[90,120],
    muMilli:[80,150],biasMN:[1000,1500],handMN:[9500,10000],downMN:[400,600],
    pullMN:[0,1000],magneticHoldMN:[2000,2200],pocketLimitMN:6800,...changes};
}
export const heartPresets={
  met:heartFixture(),zero:heartFixture({stepUm:0}),weak:heartFixture({biasMN:[50,1500]}),
  short:heartFixture({pushUm:24000}),unknown:heartFixture({playUm:50}),
};
// Independent of the reader's survey. Each piece in the die is listed
// from its low end (axial cuts start with a ramp; cross cuts are flat).
// Even a flat cut can be drawn either way: orient by the lower of the two
// floors incident on the current point. No incoming-piece or mode input.
type XY=readonly [number,number];
const die:readonly XY[][]=[
  [[14,0],[14,3]],[[14,0],[16,0],[24,-5],[26,-5]],
  [[26,8],[26,11]],[[0,-1],[0,2]],[[26,8],[24,8],[16,3],[14,3]],
  [[26,-8],[24,-8],[14,-8],[2,-1],[0,-1]],[[26,-5],[26,-8]],
  [[0,2],[2,2],[14,11],[24,11],[26,11]],
];
function traceDie(step:number){
  let position:XY=[0,2];
  const route:XY[][]=[];
  const same=([x,y]:XY)=>x===position[0]&&y===position[1];
  for(let k=0;k<die.length;k++){
    const sockets=die.flatMap(p=>{
      const flat=p[0]![0]===p.at(-1)![0];
      if(same(p[0]!))return [{height:flat?step:0,path:p}];
      if(same(p.at(-1)!))return [{height:flat?step:2*step,path:p.slice().reverse()}];
      return [];
    });
    if(sockets.length!==2)return null;
    const [a,b]=sockets;
    if(a!.height===b!.height)return null;
    const chosen=a!.height<b!.height?a!.path:b!.path;
    route.push(chosen);
    position=chosen.at(-1)!;
  }
  return same([0,2])?route:null;
}
// Display trace for the nominal, positively stepped drawing only.
export const heartPath=structuredClone(traceDie(1)!) as [XY,...XY[]][];
const schema="mutiny.spatial/3",model="passive-stepped-heart/M319";
export function sealHeart(fixture:Heart,answer:HeartAnswer,proofs:HeartProof,graphs:readonly GraphWitness[]){
  const claim={schema,model,fixture,answer},proof={proofs,graphs};
  return {...claim,...proof,declaredDigest:paveNdSha(claim),storedDigest:paveNdSha(proof)};
}
export type HeartReceipt=ReturnType<typeof sealHeart>;

/**
 * One groove, not a sequence of replaceable faces. Its upper channel is
 * the Minkowski sum of the polygonal loop and the 0.8 mm square carriage.
 * On a monotone graph y(x), the two opposite limits at x±0.4 fix y exactly
 * (also through slope changes). At a right angle the missing inner quadrant
 * precludes cutting the corner; the outer walls cap overshoot. Nonadjacent
 * pieces cannot both touch the carriage (reader checks all 135 pairs).
 *
 * The coaxial point stylus rides a separate lower floor. On each axial leg
 * the first 2 mm climb from 0 to 2h, then run level. Each transverse slot is
 * level at h. At a shared endpoint the floor is the LOWER ledge; a vertical
 * riser faces the incoming branch. This is a sharp, frictionless unilateral
 * step in pin-centre coordinates. At the cap there is no upward restraint:
 * positive down preload forces the plunge. Coming back would require lift
 * before ANY horizontal advance; no horizontal load does work through that
 * vertical rise. The XY guide doesn't slide in z. Zero speed at corners,
 * passive damping, no hop/impact or apex stiction, no wedged preload.
 * Quasistatic protocol: press to stop, hold through settling, release to
 * the spring, settle. At a lip the loaded toe takes the lower value of the
 * floor before the next in-plane motion. This is the same follower contact
 * law everywhere, not an instruction selecting a branch. No impact or
 * press-reversal race before seating is covered.
 *
 * The lateral spring has potential U(y+x/2−3) with derivative B·clamp(t/1mm,
 * −1,1). Consequently Fy=−U', Fx=Fy/2: steering isn't a free actuator.
 * Along a moving flank write s for transverse slope opposed by the spring.
 * Coulomb balance N=|Fy|sqrt(1+s²)/(1−mu*s). Rail cost ≤ Bmax(|s|+mu)/
 * (1−mu|s|); add Bmax/2 and the floor cost D dz/d|x|. Use both signs,
 * zero preload permitted at neutral: the opposite wall then takes over.
 * On a transverse slot the spring saturates with the correct sign over
 * the whole closed segment, checked again in G5. Include axial spring,
 * bias reaction and the full press-to-release hand band in side friction.
 * No instantaneous swapping under load or clocked index input.
 */
export function solveHeart(source:Heart):HeartReceipt{
  if(!validHeart(source))throw Error("invalid heart fixture");
  const f=structuredClone(source),h=f.stepUm,[lo,hi]=f.biasMN,mu=f.muMilli[1];
  const rows:Row[]=[],graphs:GraphWitness[]=[];
  const proofs:HeartProof={rail:[],turns:[],clearancePairs:0,failure:null};
  let n=0;
  const finish=(status:HeartStatus,reason:string|null)=>sealHeart(f,
    {status,reason,requested:[0,8],verified:n?[0,n]:null,mode:n>=4&&n<8?"latched":"open",rows},structuredClone(proofs),graphs);
  function check(name:string,value:number,relation:Row["relation"],limit:number,unit:string,fail:HeartStatus="short"){
    const ok=relation===">"?value>limit:relation===">="?value>=limit:value<=limit;
    rows.push({name,relation,value,limit,unit,status:ok?"met":fail});
    return ok;
  }
  if(!check("Guide play",f.playUm,"<=",0,"µm","not proven"))return finish("not proven","positive play: branch not enclosed");
  const count=die.reduce((s,p)=>s+p.length-1,0);
  proofs.clearancePairs=count*(count-3)/2;
  if(!check("Riser height",h,">",0,"µm")){
    proofs.failure={at:[26,11],fact:"reverse corridor open to (24,11)",values:[2*h,h]};
    return finish("short","no riser: reverse branch open at upper crown");
  }
  if(!check("Down preload",f.downMN[0],">",0,"mN","not proven"))return finish("not proven","plunge not forced");
  if(!check("Press reach",f.pushUm,">=",26000,"µm")){
    proofs.failure={at:[26,11],fact:"unreachable stop",values:[f.pushUm,26000]};
    return finish("short","short push: upper crown out of reach");
  }
  const route=traceDie(h);
  if(!route)throw Error("invalid stepped drawing");
  const S=(x:number,j:0|1)=>f.preloadMN[j]+f.stiffnessMNperMM[j]*x;
  for(const path of route){
    const [x,y]=path[0]!,last=path.at(-1)!,axial=x!==last[0],press=x<last[0];
    const cells:Cell[]=[];
    let reserve=Infinity;
    let point:Vertex=[x,y,axial?0:h];
    for(const [u,v] of path.slice(1)){
      const to:Vertex=[u,v,axial?2*h:h];
      cells.push({from:point,to});
      if(axial){
        const L=Math.abs(u-point[0]),V=Math.abs(v-point[1]);
        const drive=press?f.handMN[0]-S(u,1):S(u,0);
        const rail=Math.ceil(hi*(V*1000+mu*L)/(1000*L-mu*V));
        const ramp=Math.ceil(f.downMN[1]*(to[2]-point[2])/(1000*L));
        reserve=Math.min(reserve,drive-Math.ceil(hi/2)-rail-ramp);
      }else{
        const released=S(x,1)+(x===0?-lo:hi)/2,held=x===26?f.handMN[1]-S(x,0)-lo/2:0;
        reserve=lo-Math.ceil(Math.max(released,held)*mu/1000);
      }
      point=to;
    }
    if(axial){
      if(!check("Leg "+(n+1)+" drive reserve bound",reserve,">",0,"mN","not proven"))
        return finish("not proven","axial drive bound inconclusive");
    }else if(reserve<=0){
      // Concrete admissible specimen. At a far stop, hold the hand on
      // the cap. At the near stops the released spring supplies compression.
      const wall=x===26?f.handMN[1]-S(x,0)-lo/2:S(x,1)+(x===0?-lo:lo)/2;
      if(lo*1000<=mu*wall){
        proofs.failure={at:[x,y],fact:"static friction can hold",values:[lo,wall,mu]};
        check("Leg "+(n+1)+" bias vs static drag",lo*1000,">",mu*wall,"µN");
        return finish("short","weak float: cap stiction can hold the pin");
      }
      check("Leg "+(n+1)+" float reserve bound",reserve,">",0,"mN","not proven");
      return finish("not proven","float reserve inconclusive");
    }else check("Leg "+(n+1)+" float reserve bound",reserve,">",0,"mN");
    const foot:Vertex=[last[0],last[1],axial?h:0];
    cells.push({from:point,to:foot});
    for(const cell of cells){
      const graph=solveGraph(heartGraph(f,cell));
      proofs.rail.push(cell);
      graphs.push(graph);
      if(graph.summary.verdict!=="clear")return finish("not proven","graph did not certify cell");
    }
    const prev=path.at(-2)!,next=route[(n+1)%8]![1]!;
    proofs.turns.push({at:last,wrong:prev,exit:next,floorUm:foot[2],lipUm:point[2],
      command:!axial?"float":press?"press":"spring",reserveMN:reserve});
    if(n===3){
      const reaction=S(14,1)+hi/2+f.pullMN[1];
      if(!check("Pocket reaction",reaction,"<=",f.pocketLimitMN,"mN")){
        proofs.failure={at:last,fact:"pocket overloaded",values:[S(14,1),hi/2,f.pullMN[1]]};
        return finish("short","pocket reaction");
      }
      if(!check("Magnetic hold",f.magneticHoldMN[0],">=",f.pullMN[1],"mN")){
        proofs.failure={at:last,fact:"pull exceeds hold",values:[f.pullMN[1],f.magneticHoldMN[0]]};
        return finish("short","magnetic pickup");
      }
    }
    n++;
  }
  return finish("met",null);
}

/** Supply the expected fixture to bind replay to the caller's actual job. */
export function readHeart(raw:unknown,expected?:Heart):boolean{
  try{
    const w=raw as HeartReceipt,f=w.fixture;
    if(w.schema!==schema||w.model!==model||!validHeart(f)||(expected&&!sameHeart(f,expected)))return false;
    if(!Array.isArray(w.graphs)||w.graphs.length>26||w.proofs.rail.length!==w.graphs.length)return false;
    const summaries=[];
    for(const [i,g] of w.graphs.entries()){
      const result=readGraph(g,heartGraph(f,w.proofs.rail[i]!));
      if(result.status!=="ok")return false;
      summaries.push(result.summary);
    }
    return readHeartBinding(f,w.answer,w.proofs,summaries)&&sameHeart(w,sealHeart(f,w.answer,w.proofs,w.graphs));
  }catch{return false;}
}
