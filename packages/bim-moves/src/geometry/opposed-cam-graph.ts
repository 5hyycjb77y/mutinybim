// SPDX-License-Identifier: Apache-2.0
/** G5 geometry companion. It proves the eccentric centre stays within the
 * finite follower face. Spring/contact state and mode changes are not encoded
 * by Reading3, so this graph alone proves neither of those. Pair exclusion is
 * explicit: these intended contacts belong to the separate contact receipt. */
import type { GraphRequest, Scalar } from "./joint-graph-witness";
import type { OpposedCamInput } from "./opposed-cam";
export function opposedCamGraph(input:OpposedCamInput):GraphRequest {
  const drive:Scalar={d:0}, square:Scalar={op:"square",a:drive};
  const denom:Scalar={op:"+",a:1,b:square};
  const cos:Scalar={op:"/",a:{op:"-",a:1,b:square},b:denom};
  const sin:Scalar={op:"/",a:{op:"*",a:2,b:drive},b:denom};
  const ecc:Scalar={op:"/",a:input.eccentricityMm,b:1000};
  const x:Scalar={op:"*",a:ecc,b:cos},y:Scalar={op:"*",a:ecc,b:sin};
  const centre:Scalar={op:"*",a:1000,b:{op:"point",frame:1,point:[0,0,0],axis:0}};
  return {
    motion:{kind:"box"},
    graph:{
      drivers:[{id:"t = tan(theta/2)",range:input.travel}],
      joints:[
        {id:"eccentric-x",parent:-1,at:[0,0,0],kind:"P",axis:0,q:[x]},
        {id:"eccentric-y",parent:0,at:[0,0,0],kind:"P",axis:1,q:[y]},
      ],
      seed:[],constraints:[],rows:[],bodies:[{id:"eccentric disk",frame:1,shape:{kind:"cylinder",center:[0,0],radius:input.radiusMm/1000}}],
      pairs:[],excludeAdjacent:false,hooks:{inflate:[],require:[
        {id:"left follower face endpoint",value:centre,relation:">",limit:-input.halfFaceMm},
        {id:"right follower face endpoint",value:{op:"-",a:0,b:centre},relation:">",limit:-input.halfFaceMm},
      ]},maxDepth:10,maxLeaves:256,
    },
  };
}
