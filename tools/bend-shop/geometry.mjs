// SPDX-License-Identifier: Apache-2.0
// Synthetic drawn-part conventions. All dimensional math here is millimetres.
export const OD=42, WALL=2, TUBE_Z=1000, CLAMP=100, MARGIN=25, RAD=Math.PI/180;
export const MATERIAL={label:'Illustrative alloy A',overbendPerDegree:2.5/90,angleTolerance:.5};
export const CHART={minimumRtoD:2,maxDtoT:25,mandrelAtDtoT:18};
export const add=(a,b)=>a.map((x,k)=>x+b[k]), sub=(a,b)=>a.map((x,k)=>x-b[k]), mul=(a,s)=>a.map(x=>x*s);
export const dot=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0), cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
export const norm=a=>Math.hypot(...a), unit=a=>mul(a,1/norm(a)), eps=x=>Math.abs(x)<1e-10?0:x;
export const rotate=(p,a,degrees)=>{
 const t=degrees*RAD,c=Math.cos(t),s=Math.sin(t);
 return add(add(mul(p,c),mul(cross(a,p),s)),mul(a,dot(a,p)*(1-c))).map(eps);
};
const X=[1,0,0], Z=[0,0,1], P=[0,0,TUBE_Z];
export const lerp=(a,b,u)=>add(a,mul(sub(b,a),u));
const clamp=n=>Math.min(1,Math.max(-1,n));
const around=(a,b,axis)=>eps(Math.atan2(dot(cross(a,b),axis),dot(a,b))/RAD);
export const presets={
 catch:{orientation:'forward',radius:84,middle:740,obstacle:0,exact:true},
 reverse:{orientation:'reverse',radius:84,middle:740,obstacle:0,exact:true},
 long:{orientation:'long',radius:84,middle:740,obstacle:0,exact:true},
 moved:{orientation:'forward',radius:84,middle:740,obstacle:700,exact:true},
 tight:{orientation:'forward',radius:68,middle:740,obstacle:0,exact:true},
 short:{orientation:'forward',radius:84,middle:90,obstacle:0,exact:true},
 missing:{orientation:'forward',radius:84,middle:740,obstacle:0,exact:false},
};
export function drawnFixture(f){
 // Five sharp vertices, four legs, three constrained-radius corners. CAD
 // drawing is the source; program extraction does not use the fixture numbers.
 const r=f.radius, v0=[0,0,0],v1=[640+r,0,0],v2=[v1[0],f.middle+r+r/Math.sqrt(3),0],v3=add(v2,mul([0,.5,Math.sqrt(3)/2],560+r+r/Math.sqrt(3)));
 return {vertices:[v0,v1,v2,v3,[v3[0]-470-r,v3[1],v3[2]]],radii:[r,r,r]};
}
export function trimPart(drawing){
 const v=drawing.vertices, corners=[], segments=[];
 for(let i=1;i<v.length-1;i++){
  const u=unit(sub(v[i],v[i-1])),vout=unit(sub(v[i+1],v[i])), n=unit(cross(u,vout));
  const angle=Math.acos(clamp(dot(u,vout)))/RAD, r=drawing.radii[i-1], setback=r*Math.tan(angle*RAD/2);
  const a=sub(v[i],mul(u,setback)), b=add(v[i],mul(vout,setback));
  const side=cross(n,u);
  const points=Array.from({length:7},(_,k)=>{const t=(k/6)*angle*RAD;return add(a,add(mul(u,r*Math.sin(t)),mul(side,r*(1-Math.cos(t)))))});
  points[6]=b;
  corners.push({u,v:vout,n,a,b,angle,r,points});
 }
 for(let i=0;i<v.length-1;i++){
  const a=i===0?v[0]:corners[i-1].b,b=i===corners.length?v.at(-1):corners[i].a;
  const u=unit(sub(v[i+1],v[i])), signed=dot(sub(b,a),u);
  if(signed<0)throw Error('Tangent setbacks overlap');
  segments.push({a,b,signed,u,label:'Leg '+(i+1)});
 }
 const samples=[segments[0].a,...corners.flatMap(c=>c.points),v.at(-1)];
 return {corners,segments,samples,ends:[v[0],v.at(-1)]};
}
export function program(part,orientation){
 return part.corners.map((c,i)=>{
  let B=i?around(c.n,part.corners[i-1].n,c.u):0;
  if(orientation==='long'&&i===1&&B!==0)B-=Math.sign(B)*360;
  const springback=c.angle*MATERIAL.overbendPerDegree;
  return {step:i+1,Y:part.segments[i].signed,B,C:c.angle+springback,springback,r:c.r};
 });
}
export function rebuild(rows,part){
 // Signed roll updates the bend plane around the present feed tangent.
 let p=part.ends[0],u=part.corners[0].u,n=part.corners[0].n;
 const tangencies=[],formed=[],path=[p];
 for(const s of rows){
  n=rotate(n,u,-s.B);
  const side=cross(n,u), theta=(s.C-s.springback)*RAD;
  const a=add(p,mul(u,s.Y));
  const b=add(a,add(mul(u,s.r*Math.sin(theta)),mul(side,s.r*(1-Math.cos(theta)))));
  formed.push((s.C-s.springback));tangencies.push([a,b]);
  for(let k=0;k<=6;k++){const t=k*theta/6;path.push(add(a,add(mul(u,s.r*Math.sin(t)),mul(side,s.r*(1-Math.cos(t))))));}
  p=b;u=rotate(u,n,s.C-s.springback);
 }
 const end=add(p,mul(u,part.segments.at(-1).signed));return {tangencies,formed,end,path:[...path,end]};
}
export function design(f,change=null){
 const d=drawnFixture(f), drawing=f.orientation==='reverse'?{vertices:d.vertices.toReversed(),radii:d.radii.toReversed()}:d;
 const part=trimPart(drawing),rows=program(part,f.orientation);
 if(change)change(rows);
 const rebuilt=rebuild(rows,part),errors=part.corners.flatMap((c,i)=>[norm(sub(c.a,rebuilt.tangencies[i][0])),norm(sub(c.b,rebuilt.tangencies[i][1]))]);
 const maxError=Math.max(...errors),grip=Math.min(...part.segments.slice(1,-1).map(x=>x.signed));
 const dto=OD/WALL,rto=f.radius/OD,chartOkay=rto>=CHART.minimumRtoD&&dto<=CHART.maxDtoT;
 const angleError=Math.max(...rebuilt.formed.map((p,i)=>Math.abs(p-part.corners[i].angle)));
 return {drawing,part,rows,rebuilt,errors,maxError,grip,rto,dto,chartOkay,angleError,mandrel:dto>=CHART.mandrelAtDtoT};
}
const frame=(origin,t,n)=>(p)=>{
 const v=sub(p,origin);return [dot(v,t),dot(v,cross(n,t)),dot(v,n)+TUBE_Z].map(eps);
};
function pieces(part,i,arcN=6){
 const out=[];
 for(let k=0;k<=i;k++){
  const {a,b,label}=part.segments[k];out.push({a,b,label,err:0});
  if(k===i)break;
  const c=part.corners[k];
  for(let j=0;j<arcN;j++)out.push({a:c.points[j],b:c.points[j+1],label:'Bend '+(k+1),err:c.r*(1-Math.cos(c.angle*RAD/(2*arcN)))});
 }
 return out;
}
export const moved=(stage,p,value)=>{
 const t=stage.amount*value;
 if(stage.kind==='P')return add(p,[-t,0,0]);
 return add(stage.pivot,rotate(sub(p,stage.pivot),stage.axis===0?X:Z,t));
};
export function stages(d){
 return d.rows.flatMap((s,i)=>{
  const c=d.part.corners[i],prior=i?d.part.corners[i-1]:null;
  // Y begins before the feed move. B starts in the preceding plane; C
  // starts after reorienting to the current bend plane.
  const ps=pieces(d.part,i), map=t=>ps.map(p=>({...p,a:t(p.a),b:t(p.b)}));
  const inPrev=frame(c.a,c.u,prior?.n??c.n);
  const ax=(axis,name,kind,amount,pivot,pieces)=>({id:String(i+1)+name,axis,name,kind,amount,pivot,pieces,row:i});
  return [
   ax(0,'Y','P',s.Y,P,map(q=>add(inPrev(q),[s.Y,0,0]))),
   ax(0,'B','R',s.B,P,map(inPrev)),
   ax(2,'C','R',-s.C,[0,c.r,TUBE_Z],map(frame(c.a,c.u,c.n))),
  ];
 });
}
export function stageArc(stage,d,u=1){
 if(stage.name!=='C')return [];
 const c=d.part.corners[stage.row],b=Math.abs(stage.amount)*RAD*u;
 return Array.from({length:13},(_,k)=>{const a=b*(1-k/12);return [-c.r*Math.sin(a),c.r-c.r*Math.cos(a),TUBE_Z]});
}
