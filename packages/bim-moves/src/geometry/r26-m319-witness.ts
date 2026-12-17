// SPDX-License-Identifier: Apache-2.0
/** Independent zero-import binding for the stepped heart groove.
 * Use readHeart for the conjunction with native /3 replay and the two seals.
 * mm on the drawing, integer µm heights and integer mN loads (MN suffix).
 * No angle arithmetic. Integer products below 2^53; divisions of bounded
 * integers are rounded out to whole mN (smallest fractional step > 1/30000).
 */
type Pair = readonly [number, number];
export interface Heart {
  stepUm:number; playUm:number; pushUm:number;
  preloadMN:Pair; stiffnessMNperMM:Pair; muMilli:Pair; biasMN:Pair;
  handMN:Pair; downMN:Pair; pullMN:Pair; magneticHoldMN:Pair; pocketLimitMN:number;
}
export type HeartStatus = "met"|"short"|"not proven";
export type Row = {name:string;relation:">"|">="|"<=";value:number|null;limit:number;unit:string;status:HeartStatus};
export type HeartAnswer = {
  status:HeartStatus;reason:string|null;requested:Pair;verified:Pair|null;
  mode:"open"|"latched";rows:Row[];
};
export type Vertex = readonly [number, number, number]; // mm, mm, µm
export type Cell = {from:Vertex;to:Vertex};
export type Seat = {
  at:Pair; floorUm:number; lipUm:number; wrong:Pair; exit:Pair;
  command:"press"|"spring"|"float"; reserveMN:number;
};
export type HeartProof = {
  rail:Cell[]; turns:Seat[]; clearancePairs:number;
  failure:null|{at:Pair; fact:string; values:number[]};
};
type Summary = {verdict:string;stop:string|null;failure:string|null;verified:readonly Pair[]|null};
const integer=(x:number,l:number,h:number)=>Number.isInteger(x)&&l<=x&&x<=h;
const band=(p:Pair,l=0,h=20000)=>Array.isArray(p)&&p.length===2&&integer(p[0],l,h)&&integer(p[1],p[0],h);
export function validHeart(f:Heart){
  return !!f&&Object.keys(f).length===12&&integer(f.stepUm,0,1100)&&integer(f.playUm,0,400)
    &&integer(f.pushUm,0,30000)&&band(f.preloadMN,1)&&band(f.stiffnessMNperMM,1,500)
    &&band(f.muMilli,0,600)&&band(f.biasMN,0,4000)&&band(f.handMN)&&band(f.downMN,0,2000)
    &&band(f.pullMN)&&band(f.magneticHoldMN)&&integer(f.pocketLimitMN,0,50000);
}
export function sameHeart(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  if(Array.isArray(a)&&Array.isArray(b)&&a.length!==b.length)return false;
  const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
  return Object.keys(x).length===Object.keys(y).length&&Object.keys(y).every(k=>Object.hasOwn(x,k)&&sameHeart(x[k],y[k]));
}
// Surveyed polygons in plan, not an ordered instruction list. The pin sees all
// flanks at all times. The nonrotating shoe is 0.8 mm square at zero lash.
const drawing:Pair[][]=[
  [[26,8],[24,8],[16,3],[14,3]], [[0,-1],[0,2]],
  [[14,0],[16,0],[24,-5],[26,-5]], [[26,11],[26,8]],
  [[26,-8],[24,-8],[14,-8],[2,-1],[0,-1]], [[14,3],[14,0]],
  [[0,2],[2,2],[14,11],[24,11],[26,11]], [[26,-5],[26,-8]],
];
/** Check disjointness even after adding a full moving square to each
 * side's already-dilated channel. Any candidate shoe can therefore see at
 * most ONE elbow or weld. SAT: square axes plus both segment normals.
 */
function separationCount(){
  const walls=drawing.flatMap(p=>p.slice(1).map((b,i)=>[p[i]!,b] as const));
  let pairs=0;
  for(const [i,[a,b]] of walls.entries())for(const [c,d] of walls.slice(i+1)){
    if([a,b].some(p=>sameHeart(p,c)||sameHeart(p,d)))continue;
    const axes:Pair[]=[[1,0],[0,1],[a[1]-b[1],b[0]-a[0]],[c[1]-d[1],d[0]-c[0]]];
    if(!axes.some(([u,v])=>{
      const dot=([x,y]:Pair)=>x*u+y*v;
      return [a,b].flatMap(p=>[c,d].map(q=>5*(dot(p)-dot(q))))
        .every(t=>t>8*(Math.abs(u)+Math.abs(v)))||
        [c,d].flatMap(p=>[a,b].map(q=>5*(dot(p)-dot(q))))
          .every(t=>t>8*(Math.abs(u)+Math.abs(v)));
    }))throw Error("heart rail crossing");
    pairs++;
  }
  return pairs;
}
type S = number|{d:0}|{op:"+"|"-"|"*"|"/";a:S;b:S};
const add=(a:S,b:S):S=>({op:"+",a,b}),sub=(a:S,b:S):S=>({op:"-",a,b});
const mul=(a:S,b:S):S=>({op:"*",a,b}),div=(a:S,b:S):S=>({op:"/",a,b});
/** Native /3 per cell. A fixed-height square carriage guides a concentric
 * spring stylus. Its sleeve (moving with the stylus) stays below the keeper.
 * q follows one finite track edge or one vertical plunge, no selector joint.
 * G5 checks preload throughout, the traction inequality along every incline
 * and the saturation direction throughout every passive crossover.
 */
export function heartGraph(f:Heart,c:Cell){
  const [x0,y0,z0]=c.from,[x1,y1,z1]=c.to;
  const interp=(a:number,b:number)=>add(a,mul(b-a,{d:0}));
  const x=interp(x0,x1),y=interp(y0,y1),z=interp(z0,z1);
  const dx=x1-x0,dy=y1-y0,L=Math.abs(dx),v=Math.abs(dy),m=f.muMilli[1];
  const spring=(i:0|1)=>add(f.preloadMN[i],mul(f.stiffnessMNperMM[i],x));
  const require:{id:string;value:S;relation:">"|">=";limit:number}[]=[
    {id:"plunger preload",value:f.downMN[0],relation:">",limit:0},
  ];
  if(dx){
    const base=1000*L-m*v, upper=f.biasMN[1];
    const drive=dx>0?sub(f.handMN[0],spring(1)):spring(0);
    const cost=add(upper/2,add(div(upper*(1000*v+m*L),base),div(f.downMN[1]*(z1-z0),1000*L)));
    require.push({id:"rail normal denominator",value:base,relation:">",limit:0},
      {id:"drive exceeds slide + ramp",value:sub(drive,cost),relation:">",limit:0});
  }else if(dy){
    const cap=add(spring(1),dy>0?-f.biasMN[0]/2:f.biasMN[1]/2);
    const drag=(axial:S)=>sub(f.biasMN[0],mul(div(m,1000),axial));
    require.push({id:"spring datum: saturation",value:mul(Math.sign(dy),sub(3,add(y,div(x,2)))),relation:">",limit:.99},
      {id:"float after release",value:drag(cap),relation:">",limit:0});
    if(x0===26)require.push({id:"float under hand",value:drag(sub(sub(f.handMN[1],spring(0)),f.biasMN[0]/2)),relation:">",limit:0});
  }else require.push({id:"backstop",value:z0-z1,relation:">",limit:0});
  return {
    motion:{kind:"path",segments:[[[0],[1]]],tube:[0]},
    graph:{drivers:[{id:"station",range:[0,1]}],seed:[],constraints:[],
      joints:[
        {id:"plunger slide",parent:-1,kind:"P",axis:0,at:[0,0,0],q:[div(x,1000)]},
        {id:"oblique float",parent:0,kind:"P",axis:1,at:[0,0,0],q:[div(y,1000)]},
        {id:"floor feeler",parent:1,kind:"P",axis:2,at:[0,0,0],q:[div(z,1000000)]},
      ],
      bodies:[
        {id:"guide",frame:1,shape:{kind:"box",center:[0,0,.0032],half:[.0004,.0004,.0005]}},
        {id:"sleeve",frame:2,shape:{kind:"box",center:[0,0,.0044],half:[.0003,.0003,.0004]}},
        {id:"keeper",frame:-1,shape:{kind:"box",center:[.013,0,.0076],half:[.02,.02,.0005]}},
      ],
      rows:[],pairs:[[0,2],[1,2],[0,1]],excludeAdjacent:false,maxDepth:4,maxLeaves:24,
      hooks:{inflate:[],require},
    },
  } as const;
}

/** Starting at the rest coordinate, visit the unique incident low floor
 * at each fork. This does not read any chosen-face index, operation sequence
 * or answer to choose an edge. Compare the submitted /3 cells with that
 * reconstruction, including the eight vertical paths. Require closure
 * exactly once with each finite piece visited. */
export function readHeartBinding(f:Heart,a:HeartAnswer,p:HeartProof,g:readonly Summary[]):boolean{
  if(!validHeart(f))return false;
  const rows:Row[]=[],rail:Cell[]=[],turns:Seat[]=[];
  let clearancePairs=0,n=0,pocket=false;
  const finish=(status:HeartStatus,reason:string|null,failure:HeartProof["failure"]=null)=>
    g.length===rail.length&&sameHeart(p,{rail,turns,failure,clearancePairs})
      &&sameHeart(a,{rows,status,reason,mode:pocket?"latched":"open",requested:[0,8],verified:n?[0,n]:null});
  const row=(name:string,value:number,relation:Row["relation"],limit:number,unit:string,status:HeartStatus="met")=>
    rows.push({name,value,relation,limit,unit,status});
  row("Guide play",f.playUm,"<=",0,"µm",f.playUm?"not proven":"met");
  if(f.playUm)return finish("not proven","positive play: branch not enclosed");
  clearancePairs=separationCount();
  const h=f.stepUm;
  row("Riser height",h,">",0,"µm",h?"met":"short");
  if(!h)return finish("short","no riser: reverse branch open at upper crown",
    {at:[26,11],fact:"reverse corridor open to (24,11)",values:[0,0]});
  row("Down preload",f.downMN[0],">",0,"mN",f.downMN[0]?"met":"not proven");
  if(!f.downMN[0])return finish("not proven","plunge not forced");
  row("Press reach",f.pushUm,">=",26000,"µm",f.pushUm<26000?"short":"met");
  if(f.pushUm<26000)return finish("short","short push: upper crown out of reach",
    {at:[26,11],fact:"unreachable stop",values:[f.pushUm,26000]});

  const planar=(v:Vertex):Pair=>[v[0],v[1]];
  const floors=drawing.map(path=>path.map(([x,y],i):Vertex=>[x,y,path.length===2?h:i?2*h:0]));
  const branches=(at:Pair)=>floors.flatMap(path=>[path,path.slice().reverse()])
    .filter(path=>sameHeart(planar(path[0]!),at)).sort((l,r)=>l[0]![2]-r[0]![2]);
  const unique=(paths:Vertex[][])=>paths.length===2&&paths[0]![0]![2]+h===paths[1]![0]![2];
  const visited=new Set<string>();
  let position:Pair=[0,2];
  // Positive integral ceiling by quotient/remainder, not the producer's
  // floating-point rounding path. All products fit the integer lattice.
  const upper=(x:number,y:number)=>((x+y-1)-(x+y-1)%y)/y;
  const [b,B]=f.biasMN,m=f.muMilli[1];
  const low=(x:number)=>f.preloadMN[0]+x*f.stiffnessMNperMM[0];
  const high=(x:number)=>f.preloadMN[1]+x*f.stiffnessMNperMM[1];
  while(n<floors.length){
    const options=branches(position);
    if(!unique(options)||visited.has(position.join()))return false;
    visited.add(position.join());
    const path=options[0]!,end=path.at(-1)!,at=planar(end),fork=branches(at);
    if(!unique(fork)||!sameHeart(path,fork[1]!.slice().reverse()))return false;
    const next=fork[0]!,foot=next[0]!,x=position[0],command=x===at[0]?"float":x<at[0]?"press":"spring";
    const cells:Cell[]=path.slice(1).map((to,k)=>({from:path[k]!,to}));
    const leg="Leg "+(n+1);
    let reserveMN:number;
    if(command==="float"){
      // t=y+x/2−3 is affine. Its value at BOTH ends is outside
      // the linear range and the bias points to the exit throughout.
      const sign=Math.sign(at[1]-position[1]);
      if(!sign||!path.every(([u,v])=>u===x&&sign*(6-u-2*v)>=2))return false;
      const normal2=sign>0?2*high(x)-b:2*high(x)+B;
      const max2=x===26?Math.max(normal2,2*(f.handMN[1]-low(x))-b):normal2;
      reserveMN=b-upper(m*max2,2000);
      if(reserveMN<=0){
        const adverse=x===26?f.handMN[1]-low(x)-b/2:high(x)-sign*b/2;
        if(m*adverse>=b*1000){
          row(leg+" bias vs static drag",1000*b,">",m*adverse,"µN","short");
          return finish("short","weak float: cap stiction can hold the pin",
            {at:position,fact:"static friction can hold",values:[b,adverse,m]});
        }
        row(leg+" float reserve bound",reserveMN,">",0,"mN","not proven");
        return finish("not proven","float reserve inconclusive");
      }
      row(leg+" float reserve bound",reserveMN,">",0,"mN");
    }else{
      const sense=command==="press"?1:-1;
      const margins:number[]=[];
      for(const {from:[u,v,z],to:[r,s,w]} of cells){
        const L=sense*(r-u),V=Math.abs(s-v),den=1000*L-m*V;
        if(L<=0||den<=0||w<z||V*(w-z))return false;
        const rail=upper(B*(m*L+1000*V),den),lift=upper(f.downMN[1]*(w-z),1000*L);
        for(const pin of [u,r]){
          const budget=sense===1?f.handMN[0]-high(pin):low(pin);
          margins.push(budget-upper(B,2)-rail-lift);
        }
      }
      reserveMN=Math.min(...margins);
      row(leg+" drive reserve bound",reserveMN,">",0,"mN",reserveMN>0?"met":"not proven");
      if(reserveMN<=0)return finish("not proven","axial drive bound inconclusive");
    }
    cells.push({from:end,to:foot});
    for(const cell of cells){
      const summary=g[rail.length];
      if(!summary)return false;
      rail.push(cell);
      if(summary.verdict!=="clear")return finish("not proven","graph did not certify cell");
      if(!sameHeart(summary.verified,[[0,1]]))return false;
    }
    turns.push({command,at,wrong:planar(fork[1]![1]!),exit:planar(next[1]!),
      floorUm:foot[2],lipUm:end[2],reserveMN});
    if(sameHeart(at,[14,0])){
      const reaction2=2*(high(at[0])+f.pullMN[1])+B,over=reaction2>2*f.pocketLimitMN;
      row("Pocket reaction",reaction2/2,"<=",f.pocketLimitMN,"mN",over?"short":"met");
      if(over)return finish("short","pocket reaction",{at,fact:"pocket overloaded",values:[high(at[0]),B/2,f.pullMN[1]]});
      const loss=f.pullMN[1]>f.magneticHoldMN[0];
      row("Magnetic hold",f.magneticHoldMN[0],">=",f.pullMN[1],"mN",loss?"short":"met");
      if(loss)return finish("short","magnetic pickup",
        {at,fact:"pull exceeds hold",values:[f.pullMN[1],f.magneticHoldMN[0]]});
      pocket=true;
    }
    if(sameHeart(at,[0,2]))pocket=false;
    position=at;
    n++;
  }
  return sameHeart(position,[0,2])&&finish("met",null);
}
