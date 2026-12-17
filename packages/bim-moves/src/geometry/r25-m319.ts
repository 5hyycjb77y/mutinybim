// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphWitness } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { readTapBinding, sameTap, tapGraph, validTap, type Tap, type TapAnswer, type TapProof, type TapStatus } from "./r25-m319-witness";
export type { Tap } from "./r25-m319-witness";

export function tapFixture(changes:Partial<Tap>={}):Tap{
  return {scale:1,pinUm:1000,grooveUm:1000,engagementUm:1400,withdrawUm:2000,
    preloadMN:[2300,2600],stiffnessMNperMM:[90,120],muMilli:[80,150],biasMN:[1000,1500],
    handMN:[7200,7500],pullMN:[0,1000],magneticHoldMN:[2000,2200],pocketLimitMN:6800,...changes};
}
export const tapPresets={
  met:tapFixture(),short:tapFixture({handMN:[5900,7500]}),unknown:tapFixture({withdrawUm:1400}),
  pocket:tapFixture({pocketLimitMN:6000}),
};
const schema="mutiny.spatial/3", model="indexed-heart/M319";
export function sealTap(fixture:Tap,answer:TapAnswer,contact:TapProof,graphs:readonly GraphWitness[]){
  const claim={schema,model,fixture,answer},proof={contact,graphs};
  return {...claim,...proof,declaredDigest:paveNdSha(claim),storedDigest:paveNdSha(proof)};
}
export type TapReceipt=ReturnType<typeof sealTap>;

/**
 * Four indexed, stopped passes of one non-rotating cylindrical pin, in mm:
 *
 * open -> (16,12) -> clockwise crown C=(19,8), R=5 -> (22,12) ->
 * (26,9) -> seated at (14,0); the second push takes the opposite
 * interior side to (26,-9), and the lower lobe returns to open.
 *
 * Each selected planar groove is the closed h-neighbourhood of that
 * directed portion. It has TWO actual flanks: parallel offsets on lines,
 * concentric arcs R±h on the bends, semicircular caps on finite ends.
 * At a weld the radial vector is (±3,4)/5 up to signs: perpendicular to
 * the line. Offsets thus meet in position and oriented tangent. On an
 * outer stroke, tangent angles vary monotonically through less than 90°.
 * For a fixed station, projection of the inner offset curve on that
 * station's inward normal is minimized there: derivative along it is
 * (1−hκ)T·n, negative before and positive after. The opposite bound is
 * support at the outer wall's own station. Thus no remote side cuts the
 * target disk; radius h is in simultaneous geometric contact, not just
 * at the sampled welds. End-cap contact follows by the endpoint tangent
 * half-plane. Straight pocket legs have the same proof with κ=0.
 *
 * The discrete selector is an ideal normal-withdrawal index, not an
 * inferred choice at a fork. During each zero-speed transfer the pin is
 * held at the common endpoint; both terminal cavities fit it. Only the
 * retained branch can act on the next stroke. Require positive unused
 * withdrawal beyond pin engagement. No index actuator, elastic contact,
 * speed, manufacturing play or magnetic field model is claimed.
 */
export function solveTap(source:Tap):TapReceipt{
  if(!validTap(source))throw Error("Expected bounded integer M319 fixture");
  const f=structuredClone(source),u=1000*f.scale,h=f.grooveUm,r=f.pinUm;
  const contact:TapProof={offsetRadiiUm:[5*u-h,5*u+h],selectorSpareUm:f.withdrawUm-f.engagementUm,
    steps:[],pocket:null};
  const graphs:GraphWitness[]=[];
  let n=0,partial=0;
  const finish=(status:TapStatus,reason:string|null)=>sealTap(f,
    {status,reason,requested:[0,8],verified:n+partial?[0,n+partial]:null,mode:contact.steps.at(-1)?.mode??"open",
      failurePiece:status==="short"?n:null},contact,graphs);
  if(contact.offsetRadiiUm[0]<=0)return finish("not proven","folded offset");
  if(h!==r)return r>h?finish("short","pin interference"):finish("not proven","unmodelled play");
  if(contact.selectorSpareUm<=0)return finish("not proven","selector overlap");
  const cycle=[
    ["upper stop",2,26,9,1],["pocket",3,14,0,-1],["lower stop",4,26,-9,1],["open",7,0,0,-1],
  ] as const;
  for(const [mode,piece,x,y,axis] of cycle){
    while(n<=piece){
      const graph=solveGraph(tapGraph(f,n)),w=graph.summary;
      graphs.push(graph);
      if(w.verdict!=="clear")partial=(w.verified?.[0]?.[1]??0)*.5;
      if(w.verdict==="blocked")return finish("short",w.failure);
      if(w.verdict!=="clear")return finish("not proven",w.stop);
      if(n===3){
        const spring=(j:0|1)=>f.preloadMN[j]+x*f.scale*f.stiffnessMNperMM[j];
        // Axial pull applied only during the pocket dwell, ramping from zero.
        const cap=(j:0|1,side:1|-1)=>4*(spring(j)+j*f.pullMN[1])+side*3*f.biasMN[side===1?j:1-j]!;
        const p:NonNullable<TapProof["pocket"]>={incoming4MN:[cap(0,1),cap(1,1)],outgoing4MN:[cap(0,-1),cap(1,-1)],
          lowerContactsUm:[1,-1].map(k=>[x*u+k*(r/5)*3,-4*(r/5)]),magneticReserveMN:f.magneticHoldMN[0]-f.pullMN[1]};
        contact.pocket=p;
        if(p.outgoing4MN[0]<=0)return finish("not proven","cap unloads during index");
        if(p.incoming4MN[1]>4*f.pocketLimitMN)return finish("short","pocket reaction");
        if(p.magneticReserveMN<0)return finish("short","magnetic pickup");
      }
      n++;
    }
    contact.steps.push({mode,piece,axis,command:axis===1?"push":"release",endUm:[x*u,y*u],
      capPointUm:[x*u+axis*r,y*u],selectorNext:n%8});
  }
  return finish("met",null);
}

export function readTap(raw:unknown,expected?:Tap):boolean{
  try{
    const w=raw as TapReceipt,f=w.fixture;
    if(w.schema!==schema||w.model!==model||!validTap(f)||(expected&&!sameTap(expected,f)))return false;
    if(!Array.isArray(w.graphs)||w.graphs.length>8)return false;
    const summaries=[];
    for(let k=0;k<w.graphs.length;k++){
      const read=readGraph(w.graphs[k],tapGraph(f,k));
      if(read.status!=="ok")return false;
      summaries.push(read.summary);
    }
    return readTapBinding(f,w.answer,w.contact,summaries)&&sameTap(w,sealTap(f,w.answer,w.contact,w.graphs));
  }catch{return false;}
}
