// SPDX-License-Identifier: Apache-2.0
// Synthetic static basin model; no slurry viscosity, mobility or dynamic flow.
import {drum,radius,yd3,deg} from './model.mjs';
const tilt=drum.tilt*deg, s=Math.sin(tilt), c=Math.cos(tilt), tau=2*Math.PI;
const mouth=drum.knots.at(-1)[1], lip=drum.length*s-mouth*c;
function sectionBelow(r,z){
 if(z<=-r)return 0;if(z>=r)return Math.PI*r*r;
 return r*r*(Math.asin(z/r)+Math.PI/2)+z*Math.sqrt(r*r-z*z);
}
export function closedVolume(slices=12800){
 let gross=0,bare=0;
 const dx=drum.length/slices;
 for(let i=0;i<slices;i++){
  const x=(i+.5)*dx,r=radius(x);
  gross+=Math.PI*r*r*dx;bare+=sectionBelow(r,(lip-x*s)/c)*dx;
 }
 const frusta=drum.knots.slice(1).reduce((sum,[b,rb],i)=>{
  const [a,ra]=drum.knots[i];return sum+Math.PI*(b-a)*(ra*ra+ra*rb+rb*rb)/3;
 },0);
 return {gross,bare,frusta,slices,lip,mixingYd:.63*gross/yd3,agitatingYd:.8*gross/yd3};
}
// Increasing-world-height priority flood from the open mouth. Every reached
// cell gets the lowest maximum height on any six-neighbor escape path.
export function flood(grid,phase,flights=true){
 const n=Math.ceil(drum.length/grid), dx=drum.length/n,t=Math.ceil(2.3/grid),d=2.3/t,u=Array.from({length:t},(_,i)=>(i+.5)*d-1.15);
 const area=t*t,N=n*area, heights=[], rank=new Int32Array(n*t);
 const state=new Uint8Array(N), mask=new Uint8Array(N), linkV=new Int32Array(N);
 const cc=[],ss=[],rs=[];
 for(let i=0;i<n;i++){
  const x=(i+.5)*dx; rs[i]=radius(x);
  const q=phase+x/drum.length*drum.turns*tau;cc[i]=Math.cos(q);ss[i]=Math.sin(q);
  for(let k=0;k<t;k++)heights.push([x*s+u[k]*c,i*t+k]);
 }
 heights.sort((a,b)=>a[0]-b[0]);for(let k=0;k<heights.length;k++)rank[heights[k][1]]=k;
 const h2=Int32Array.from({length:heights.length},()=>-1), spill=new Int32Array(N);spill.fill(-1);
 let volume=0,removes=0,basins=0,unreached=0,bareAtLip=0,blockedEdges=0;
 const cross=(i,y,z)=>z*cc[i]-y*ss[i], aligned=(i,y,z)=>y*cc[i]+z*ss[i];
 const index=(i,j,k)=>i*area+j*t+k;
 for(let i=0;i<n;i++)for(let j=0;j<t;j++)for(let k=0;k<t;k++){
  const y=u[j],z=u[k],r=Math.hypot(y,z); if(r>rs[i])continue;
  volume++; if(heights[rank[i*t+k]][0]<=lip)bareAtLip++;
  const id=index(i,j,k);
  if(flights&&r>=rs[i]-drum.depth&&Math.abs(cross(i,y,z))<=drum.plate/2){removes++;continue;}
  state[id]=1;
 }
 // A zero-thickness plane crossing closes a lattice edge even if neither
 // endpoint happened to land in the 24 mm plate. Otherwise coarse resolution
 // would permit diagonal flight leaks. The crossing uses linear interpolation
 // between adjacent samples of the exact helical section.
 function edge(i,j,k,ii,jj,kk){
  if(!flights)return true;
  const a=cross(i,u[j],u[k]),b=cross(ii,u[jj],u[kk]);if(a*b>0)return true;
  if(a===b)return true;
  const f=a/(a-b),align=aligned(i,u[j],u[k])*(1-f)+aligned(ii,u[jj],u[kk])*f;
  return Math.abs(align)<rs[i]*(1-f)+rs[ii]*f-drum.depth;
 }
 for(let i=0;i<n;i++)for(let j=0;j<t;j++)for(let k=0;k<t;k++){
  const id=index(i,j,k);if(!state[id])continue;
  for(const [available,adj,bit,ii,jj,kk] of [[i+1<n,id+area,1,i+1,j,k],[j+1<t,id+t,2,i,j+1,k],[k+1<t,id+1,4,i,j,k+1]]){
   if(available&&state[adj]){
    if(edge(i,j,k,ii,jj,kk))mask[id]|=bit;else blockedEdges++;
   }
  }
 }
 function enqueue(id,b){if(!state[id]||spill[id]!==-1)return;spill[id]=b;linkV[id]=h2[b];h2[b]=id;}
 for(let j=0;j<t;j++)for(let k=0;k<t;k++)if(Math.hypot(u[j],u[k])<=mouth)enqueue(index(n-1,j,k),rank[(n-1)*t+k]);
 for(let b=0;b<h2.length;b++)while(h2[b]!==-1){
  const id=h2[b];h2[b]=linkV[id];
  const i=Math.floor(id/area),j=Math.floor((id%area)/t),k=id%t;
  const w=rank[i*t+k];
  if(heights[b][0]>heights[w][0]+1e-10)basins++;
  if(mask[id]&1)enqueue(id+area,Math.max(b,rank[(i+1)*t+k]));
  if(i>0&&mask[id-area]&1)enqueue(id-area,Math.max(b,rank[(i-1)*t+k]));
  if(mask[id]&2)enqueue(id+t,b);
  if(j>0&&mask[id-t]&2)enqueue(id-t,b);
  if(mask[id]&4)enqueue(id+1,Math.max(b,rank[i*t+k+1]));
  if(k>0&&mask[id-1]&4)enqueue(id-1,Math.max(b,rank[i*t+k-1]));
 }
 for(let i=0;i<N;i++)if(state[i]&&spill[i]===-1)unreached++;
 const dv=dx*d*d;
 return {grid:[dx,d,d],phaseDeg:phase/deg,capacity:basins*dv,bareAtLip:bareAtLip*dv,unreached:unreached*dv,gross:volume*dv,steel:removes*dv,blockedEdges};
}
export function computeVolume(){
 const start=performance.now();
 const evalGrid=(cell,count)=>{
  const rows=Array.from({length:count},(_,i)=>flood(cell,Math.PI*i/count));
  const peak=(f)=>[...rows].sort((a,b)=>f*(a.capacity-b.capacity))[0];
  return {extrema:[peak(1),peak(-1)],rows,bareControl:flood(cell,0,false)};
 };
 return {closed:closedVolume(),coarse:evalGrid(.080,16),medium:evalGrid(.055,16),fine:evalGrid(.039,24),elapsedMs:performance.now()-start};
}
