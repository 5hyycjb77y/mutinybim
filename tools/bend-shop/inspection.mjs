// SPDX-License-Identifier: Apache-2.0
import {add,cross,design,dot,mul,norm,rotate,sub} from './geometry.mjs';

export const TOLERANCE=.10, CONTROL_FEED=.25;
export const ROUTES={forward:'As drawn',reverse:'Reverse order',long:'Long roll'};
const snap=(route,v)=>route==='reverse'?v.toReversed():v;
const cache=new Map();
export function inspectTube(f,route=f.orientation,feedControl=false){
 // Only drawing dimensions affect registration. No spatial fit or nearest-neighbour matching.
 const key=[f.radius,f.middle,route,feedControl].join(':');
 if(cache.has(key))return cache.get(key);
 const baseline=design({...f,orientation:'forward'});
 const run=design({...f,orientation:route},feedControl?rows=>rows[1].Y+=CONTROL_FEED:null);
 const exact=baseline.part.corners.flatMap(c=>[c.a,c.b]);
 const axis=baseline.part.corners.flatMap(c=>[c.u,c.v]);
 const rebuilt=snap(route,run.rebuilt.tangencies.flat());
 const marks=exact.map((drawing,i)=>{
  const measured=rebuilt[i],delta=sub(measured,drawing),residual=norm(delta);
  return {id:'T'+(i+1),bend:Math.floor(i/2)+1,edge:i%2?'exit':'entry',drawing,measured,axis:axis[i],delta,residual};
 });
 const endpoints={
  drawing:baseline.part.ends,
  measured:snap(route,[run.part.ends[0],run.rebuilt.end]),
 };
 const maximum=Math.max(...marks.map(t=>t.residual));
 const result={route,feedControl,tolerance:TOLERANCE,marks,maximum,pass:maximum<=TOLERANCE,endpoints,
  drawingPath:baseline.part.samples,measuredPath:snap(route,run.rebuilt.path),
  vertices:baseline.drawing.vertices,radii:baseline.drawing.radii,rows:run.rows,
  programMarks:snap(route,marks.map(t=>t.id))};
 // C at the final nominal angle after the illustrative overbend has relaxed.
 // This is a rigid coordinate transform for the transfer shot, not a path receipt.
 const c=run.part.corners.at(-1),u=c.u,n=c.n,y=cross(n,u),a=[0,0,1],pivot=[0,c.r,1000];
 const frame=p=>{const q=sub(p,c.a);return [dot(q,u),dot(q,y),1000+dot(q,n)];};
 const released=p=>add(pivot,rotate(sub(frame(p),pivot),a,-c.angle));
 result.release={origin:released([0,0,0]),axes:[[1,0,0],[0,1,0],[0,0,1]].map(p=>sub(released(p),released([0,0,0])))};
 cache.set(key,result);if(cache.size>32)cache.delete(cache.keys().next().value);
 return result;
}
