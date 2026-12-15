// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { solveGraph } from "./joint-graph";
import { readGraph, type Band, type GraphRequest, type Scalar } from "./joint-graph-witness";
import { solveRollerChart, type RollerChart } from "./r25-m005-track";
import { checkRollerChart } from "./r25-m005-track-witness";
import { readDoorBinding } from "./r25-m005-witness";

export interface Entrance {
  track: RollerChart;
  springNm: Band;
  springRateNmPerRad: Band;
  mu: Band;
  shoeLoadN: Band;
  maxEffortNm:number;
  postXMetres:number;
}
export function ellipseFixture(): Entrance {
  return { track: {rxMm:625,ryMm:375,entryMm:80,exitMm:80,insideMm:13,outsideMm:14,
    rollerRadiusMm:10,registrationMm:.5,throatMm:14},
    springNm:[3,4],springRateNmPerRad:[4,5],mu:[.05,.1],shoeLoadN:[40,50],
    maxEffortNm:22,postXMetres:.75 };
}
const sha = (v:unknown) => "sha256:" + sha256HexOf(canonicalJson(v));
const nonneg = (b:Band) => Array.isArray(b) && b.length===2 && [b[0],b[1]].every(n=>Number.isFinite(n)&&n>=0&&n<=1e5) && b[0]<=b[1];
function supported(p:Entrance) {
  const {rxMm:a,ryMm:b}=p.track;
  // A dyadic metre grid ensures exact track-to-frame dimensions.
  return [a,b].every(v=>v>=125 && v<=2000 && v%125===0) && a!==b &&
    [p.springNm,p.springRateNmPerRad,p.mu,p.shoeLoadN].every(nonneg) &&
    Number.isFinite(p.maxEffortNm) && p.maxEffortNm>0 && p.maxEffortNm<=1e5 &&
    Number.isFinite(p.postXMetres) && Math.abs(p.postXMetres)<=10;
}
/**
 * In plan, a length W=a+b leaf is carried by a horizontal shoe with a yaw
 * bearing. The toe slides on x=a. Closure determines the shoe uniquely:
 * X=a-W cos(theta). Hence the roller at local distance b is exactly at
 * (a-a cos(theta), b sin(theta)). Its y velocity and x velocity never vanish
 * together. At the welds the tangent is vertical then horizontal. A positive
 * grip is not inferred from a spring: the R25 capture certificate is separate.
 *
 * The torsion spring returns the leaf against Coulomb drag at the shoe.
 * |dX/dtheta|=W sin(theta), theta in radians. The pessimistic corners
 * below are attainable and bound the entire declared independent bands.
 * No drag on the ideal transverse carriage; no impact/dynamics/rating claim.
 */
export function entranceGraph(p:Entrance):GraphRequest {
  const a=p.track.rxMm/1000,b=p.track.ryMm/1000,w=a+b;
  const q={d:0}, theta:Scalar={op:"rad",a:q};
  const times=(x:Scalar,y:Scalar):Scalar=>({op:"*",a:x,b:y});
  const spring=(k:0|1):Scalar=>({op:"+",a:p.springNm[k],b:times(p.springRateNmPerRad[k],theta)});
  const drag=times(times(p.mu[1],p.shoeLoadN[1]),times(w,{op:"sin",a:q}));
  return {motion:{kind:"path",segments:[[[0],[45]],[[45],[90]]],tube:[0]},
    graph:{
      drivers:[{id:"leaf degrees",range:[0,90]}],seed:[[-5,5]],
      joints:[
        {id:"shoe",kind:"P",parent:-1,axis:0,at:[0,0,0],q:[{x:0}]},
        {id:"leaf",kind:"R",parent:0,axis:2,at:[0,0,0],q:[q]},
        {id:"retained roller",kind:"fixed",parent:1,axis:2,at:[b,0,0],q:[]},
      ],
      constraints:[{kind:"zero",value:{op:"-",a:{op:"point",frame:1,axis:0,point:[w,0,0]},b:a}}],
      bodies:[
        {id:"panel",frame:1,shape:{kind:"box",center:[w/2,0,1],half:[w/2,1/64,1]}},
        {id:"post",frame:-1,shape:{kind:"box",center:[p.postXMetres,.25,1],half:[1/32,1/32,1]}}
      ],pairs:[[0,1]],excludeAdjacent:false,
      rows:[],hooks:{inflate:[],require:[
        {id:"closing reserve",value:{op:"-",a:spring(0),b:drag},relation:">",limit:0},
        {id:"opening effort",value:{op:"+",a:spring(1),b:drag},relation:"<=",limit:p.maxEffortNm}
      ]},maxDepth:11,maxLeaves:320
    }};
}

export function solveEntrance(source:Entrance) {
  const input=structuredClone(source), track=solveRollerChart(input.track);
  const graph=supported(input)&&track.status==="met"?solveGraph(entranceGraph(input)):null;
  const summary=graph?.summary;
  const status= !supported(input) ? "not proven" : !summary?track.status:
    summary.verdict==="clear"?"met":summary.verdict==="blocked"?"short":"not proven";
  const stop=!supported(input)?"unsupported-door":summary?summary.stop:track.stop;
  const failed=!supported(input)?null:summary?summary.failure:track.failure?.row??null;
  // Native path prefix is in segment units; a dyadic cut times 45 is exact.
  const verifiedRange=summary?.verified?[0,summary.verified[0]![1]*45]:null;
  const answer={schema:"mutiny.spatial/3",kind:"M005-entrance",input,status,stop,failed,requestedRange:[0,90],verifiedRange};
  const body={...answer,digest:sha(answer),track,graph};
  return {...body,storedDigest:sha(body)};
}
export type EntranceReceipt=ReturnType<typeof solveEntrance>;

/** Three standalone readers: section, graph and physical binding. No search. */
export function verifyEntrance(value:unknown, expected?:Entrance):boolean {
  try {
    const v=value as EntranceReceipt;
    if(expected && canonicalJson(expected)!==canonicalJson(v.input))return false;
    if(!checkRollerChart(v.track,v.input.track))return false;
    if(v.graph!==null && readGraph(v.graph).status!=="ok")return false;
    if(!readDoorBinding(v))return false;
    const {storedDigest,...body}=v;
    const {digest,graph,track,...answer}=body;
    return graph===v.graph && track===v.track && sha(answer)===digest && sha(body)===storedDigest;
  } catch{return false;}
}
