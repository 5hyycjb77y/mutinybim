// SPDX-License-Identifier: Apache-2.0
/** Zero-import M005 binding reader. Reconstructs the trammel constraints,
 * the path, the collision pair and both torque laws. Does NOT validate
 * native GraphTree or roller evidence: use verifyEntrance for all three. */
type Band=readonly [number,number];
interface DoorWire {
  schema:string;kind:string;input:{track:{rxMm:number;ryMm:number};springNm:Band;springRateNmPerRad:Band;mu:Band;
    shoeLoadN:Band;maxEffortNm:number;postXMetres:number};
  track:{chart:unknown;status:string;stop:string|null;failure:{row:string}|null};
  graph:null|{request:unknown;summary:{verdict:string;stop:string|null;failure:string|null;verified:readonly Band[]|null}};
  requestedRange:unknown;verifiedRange:unknown;status:string;stop:string|null;failed:string|null;
}
function eq(a:unknown,b:unknown):boolean {
  if(a===b)return true;
  if(!a || !b || typeof a!=="object" || typeof b!=="object")return false;
  if(Array.isArray(a)!==Array.isArray(b) || (Array.isArray(a)&&Array.isArray(b)&&a.length!==b.length))return false;
  const aa=a as Record<string,unknown>,bb=b as Record<string,unknown>;
  return Object.keys(aa).length===Object.keys(bb).length && Object.keys(bb).every(k=>Object.hasOwn(aa,k)&&eq(aa[k],bb[k]));
}
export function readDoorBinding(receipt:unknown):boolean {
  try {
    const w=receipt as DoorWire, p=w.input, c=p.track;
    if(w.schema!=="mutiny.spatial/3"||w.kind!=="M005-entrance"||!eq(c,w.track.chart)||!eq(w.requestedRange,[0,90]))return false;
    if(!eq(Object.keys(p).sort(),["maxEffortNm","mu","postXMetres","shoeLoadN","springNm","springRateNmPerRad","track"]))return false;
    const valid=(v:Band)=>Array.isArray(v)&&v.length===2&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&0<=v[0]&&v[0]<=v[1]&&v[1]<=100000;
    const good=[c.rxMm,c.ryMm].every(n=>n>=125&&n<=2000&&Number.isInteger(n/125))&&c.rxMm!==c.ryMm&&
      valid(p.springNm)&&valid(p.mu)&&valid(p.shoeLoadN)&&valid(p.springRateNmPerRad)&&Number.isFinite(p.postXMetres)
      &&Math.abs(p.postXMetres)<=10&&Number.isFinite(p.maxEffortNm)&&p.maxEffortNm>0&&p.maxEffortNm<=100000;
    if(!good)return w.graph===null&&w.status==="not proven"&&w.stop==="unsupported-door"&&w.failed===null&&w.verifiedRange===null;
    if(w.track.status!=="met")return w.graph===null&&w.status===w.track.status&&w.stop===w.track.stop
      &&w.failed===(w.track.failure?.row??null)&&w.verifiedRange===null;
    if(!w.graph)return false;
    // P heel, R yaw and the perpendicular toe guide close the one-input loop.
    // Width W from the rail semi-axes, follower at station W-a. Verify this
    // structural identity on the actual frame, not just on sampled points.
    const width=(c.rxMm+c.ryMm)/1000,a=c.rxMm/1000,b=width-a;
    const angle={d:0},zero=[0,0,0];
    const joints=[
      {id:"shoe",kind:"P",parent:-1,axis:0,at:zero,q:[{x:0}]},
      {id:"leaf",kind:"R",parent:0,axis:2,at:zero,q:[angle]},
      {id:"retained roller",kind:"fixed",parent:1,axis:2,at:[b,0,0],q:[]}];
    const constraints=[{kind:"zero",value:{op:"-",a:{op:"point",frame:1,axis:0,point:[width,0,0]},b:a}}];
    const bodies=[
      {id:"panel",frame:1,shape:{kind:"box",center:[width*.5,0,1],half:[width*.5,.015625,1]}},
      {id:"post",frame:-1,shape:{kind:"box",center:[p.postXMetres,.25,1],half:[.03125,.03125,1]}}];
    const requireRows=[0,1].map(i=>{
      const restore={op:"+",a:p.springNm[i],b:{op:"*",a:p.springRateNmPerRad[i],b:{op:"rad",a:angle}}};
      const resistance={op:"*",a:{op:"*",a:p.mu[1],b:p.shoeLoadN[1]},b:{op:"*",a:width,b:{op:"sin",a:angle}}};
      return {id:i?"opening effort":"closing reserve",relation:i?"<=":">",limit:i?p.maxEffortNm:0,
        value:{op:i?"+":"-",a:restore,b:resistance}};
    });
    if(!eq(w.graph.request,{graph:{drivers:[{id:"leaf degrees",range:[0,90]}],joints,constraints,seed:[[-5,5]],bodies,
      pairs:[[0,1]],excludeAdjacent:false,rows:[],hooks:{inflate:[],require:requireRows},maxDepth:11,maxLeaves:320},
      motion:{kind:"path",segments:[[[0],[45]],[[45],[90]]],tube:[0]}}))return false;
    const result=w.graph.summary;
    const status=result.verdict==="clear"?"met":result.verdict==="blocked"?"short":"not proven";
    const range=result.verified?[0,45*result.verified[0]![1]]:null;
    return w.status===status&&w.stop===result.stop&&w.failed===result.failure&&eq(w.verifiedRange,range)
      &&(status!=="met"||eq(range,[0,90]));
  }catch{return false;}
}
