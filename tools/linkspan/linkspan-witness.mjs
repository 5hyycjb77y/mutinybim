// SPDX-License-Identifier: Apache-2.0
// Toy 179 | Tideglass Ferry Terminal. This file binds synthetic fixtures to
// Moves graph requests. It does not solve, test contact or use drawing math.
export const station={kind:"linkspan/179/1",schema:"mutiny.spatial/2"};
export const PRESETS={
  met:{tideMm:600,knuckleMm:500,bedMm:1200},
  catch:{tideMm:600,knuckleMm:320,bedMm:1200},
  graze:{tideMm:600,knuckleMm:420,bedMm:1200}
};
export const tides=[-2000,-1000,0,600,1000,2000,3000];
export const beds=[1000,1100,1200,1300,1400];
export const bays=[
  {row:"M132",L:1.25,lip:.375,edge:1.40,grade:5,min:.18},
  {row:"M134",L:2.40,lip:.300,edge:2.52,grade:8,min:.15},
  {row:"M135",L:2.00,lip:.400,edge:2.18,grade:8,min:.18}
];
export function requireFixture(f) {
  const allow=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
  if (!f||Array.isArray(f)||Object.keys(f).length!==3||
      !allow(f.tideMm,-2000,3000)||!allow(f.bedMm,1000,1400)||
      !allow(f.knuckleMm,280,540)) throw Error("Unsupported terminal dimensions");
}
const op=k=>(a,b)=>({op:k,a,b});
const mul=op("*"),add=op("+"),sub=op("-"),div=op("/");
const square=a=>({op:"square",a}),root=a=>({op:"sqrt",a});
const run=(length,rise)=>root(sub(square(length),square(rise)));
const row=(id,value,relation,limit)=>({id,value,relation,limit});
const grade=(id,rise,run,den)=>row(id,div(square(mul(den,rise)),square(run)),"<=",1);
const box=(id,frame,center,half)=>({id,frame,shape:{kind:"box",center,half}});
const joint=(id,parent,kind,axis,at,arg)=>({id,parent,kind,axis,at,q:[arg]});
const O=[0,0,0];
function ask(drivers,rows,extra={}){
  return {motion:{kind:"box"},graph:{
    drivers,seed:[],constraints:[],joints:[],bodies:[],pairs:[],excludeAdjacent:false,
    maxDepth:12,maxLeaves:96,rows,...extra
  }};
}
const d={d:0},driver=(id,range)=>({id,range});
const pin=n=>[n,n];
/** Lip hinge follows the forward root of a rigid 20 m ramp. Work in the
 * ferry frame: pitch is world-relative, and heave cancels exactly. The first
 * body is fixed so its witnessed contact point is in ferry coordinates.
 * Same 72° fall at each tide. Width matters: one outboard knuckle, not a
 * silhouette across the whole lane. No spring/force or other-pair inference. */
export function swing(f,tide,fall=[0,72]){
  const table=Array.isArray(tide);
  const h=table?{d:1}:tide;
  return ask([driver("fallDeg",fall),...(table?[driver("tideM",tide)]:[])],[],{
    joints:[
      joint("shore pivot projection",-1,"P",0,O,run(20,sub(h,.6))),
      joint("M136 flip lip",0,"R",1,O,sub(d,72))
    ],
    bodies:[
      box("ferry knuckle",-1,[21+f.knuckleMm/1000,1.95,.64],[.04,.12,.04]),
      // A strict interior plug lets native center probes find shallow hits.
      // Main pair still tests the entire 80 × 240 × 80 mm boss.
      box("ferry knuckle core",-1,[21+f.knuckleMm/1000-.0398,1.95,.6002],[.00015,.10,.00015]),
      box("linkspan lip",1,[.75,0,.06],[.75,2.1,.06])
    ],pairs:[[0,2],[1,2]],maxDepth:table?12:15,maxLeaves:table?96:72
  });
}
/** The rotunda rides a declared shore carriage and lift. Rigid floor length
 * is the chord to the fixed ship door. Test rise² * 144 / run² directly:
 * 1:12 need not be rounded to a binary approximation. */
export function tideRows(range) {
  const dh=sub(d,.6),hinge=run(20,dh),x=sub(15.6,mul(.65,dh)),z=mul(.4,dh);
  const plan=root(add(square(x),36)),floor=root(add(square(plan),square(z)));
  const yaw={x:0},tilt={x:1};
  const sin=a=>({op:"sin",a}),cos=a=>({op:"cos",a});
  const normal=(span,rise,q)=>sub(mul(cos(q),rise),mul(sin(q),span));
  return ask([driver("tideM",range)],[
    row("M136 bearing m if seated",sub(add(hinge,1.5),21),">=",.30),
    grade("M146 squared grade utilization",z,plan,12),
    row("M146 short stop m",floor,">=",12),
    row("M146 long stop m",floor,"<=",20),
    row("M146 longitudinal reach m",x,">",0),
    row("M146 slew ° min",yaw,">=",10),row("M146 slew ° max",yaw,"<=",30),
    row("M146 tilt ° min",tilt,">=",-6),row("M146 tilt ° max",tilt,"<=",6)
  ],{
    seed:[[12,29],[-6,6]],
    constraints:[
      {kind:"zero",value:normal(x,6,yaw)},
      {kind:"zero",value:normal(plan,z,tilt)}
    ],
    joints:[
      joint("terminal travel",-1,"P",0,[6,-11.5,4.7],mul(.65,dh)),
      joint("rotunda lift",0,"P",2,O,mul(.6,dh)),
      joint("slew",1,"R",2,O,yaw),
      joint("tilt",2,"R",1,O,mul(-1,tilt)),
      joint("rigid cabin",3,"P",0,O,floor)
    ]
  });
}
/** Each trailer is independently placed at the same selected height.
 * Bed sweep checks target reach, NOT an unverified dynamics/retention claim.
 * A level landing lip is commanded at the deck end. M135 extends 400 mm.
 * M137 aligned ICC throat rotates to horizontal on its vertical carriage;
 * M138's vertical 320 mm arm rises from an 80 mm shoe at the wheel tangent.
 * Wheel station translates with bed choice, not wheel radius. */
export function bedRows(range){
  const rise=sub(d,1.2),rows=bays.flatMap(b=>{
    const x=run(b.L,rise);
    return [grade(b.row+" squared grade utilization",rise,x,b.grade),
      row(b.row+" bearing m",sub(add(x,b.lip),b.edge),">=",b.min)];
  });
  const hook=sub(sub(d,.57),.36),wheel=sub(add(4,mul(.30,rise)),3.80);
  const point=(frame,axis)=>({op:"point",frame,point:O,axis});
  const hookStroke=sub(point(0,2),.36),wheelStroke=sub(point(2,0),3.8);
  return ask([driver("bedM",range)],[...rows,
    row("M137 hook engagement min m",hookStroke,">=",.02),row("M137 hook engagement max m",hookStroke,"<=",.52),
    row("M138 barrier engagement min m",wheelStroke,">=",.08),row("M138 barrier engagement max m",wheelStroke,"<=",.38),
    row("M137 throat x error squared",square(sub({op:"point",frame:1,point:[.3,0,0],axis:0},1.42)),"<=",1e-6),
    row("M138 toe z error squared",square(sub({op:"point",frame:3,point:[.32,0,0],axis:2},.40)),"<=",1e-6)
  ],{
    seed:bays.map(()=>[-14,14]),
    constraints:bays.map((b,i)=>({kind:"zero",value:sub(mul(b.L,{op:"sin",a:{x:i}}),rise)})),
    joints:[
    joint("M137 carriage",-1,"P",2,[1.12,0,.36],hook),
    joint("M137 engaged hook",0,"R",1,O,0),
    joint("M138 carriage",-1,"P",0,[3.8,5,.08],wheel),
    joint("M138 upright",2,"R",1,O,-90),
    ...bays.flatMap((b,i)=>[
      joint(b.row+" deck",-1,"R",1,[0,i*5,1.2],mul(-1,{x:i})),
      joint(b.row+" level lip",4+i*2,"R",1,[b.L,0,0],{x:i})
    ]),
    joint("M135 lip out",9,"P",0,O,.4)
  ]});
}
/** Vertical storage and aligned restraint deployment. Only end geometry
 * and commanded travel are checked, not actuator pressures or hold loads. */
export function movements(range) {
  const h={d:1},rise=sub(h,1.2);
  const angle={x:0},deck=add(mul(90,sub(1,d)),mul(angle,d));
  const arm=mul(-90,d),rail=mul(d,sub(add(4,mul(.30,rise)),3.8));
  const extension=mul(.40,d),lift=mul(d,sub(sub(h,.57),.36));
  return ask([driver("deployment",[0,1]),driver("bedM",range)],[
    row("M135 storage minima °",deck,">=",-8),row("M135 storage maxima °",deck,"<=",91),
    row("M135 extension m",extension,"<=",.42),
    row("M137 lift m",lift,"<=",.52),row("M138 rail m",rail,"<=",.38)
  ],{seed:[[-8,8]],constraints:[{kind:"zero",value:sub(mul(2,{op:"sin",a:angle}),rise)}],
    joints:[
      joint("M135 folding deck",-1,"R",1,[0,10,1.2],mul(-1,deck)),
      joint("M135 pivot",0,"R",1,[2,0,0],deck),
      joint("M135 telescoping lip",1,"P",0,O,extension),
      joint("M137 jack",-1,"P",2,[1.12,0,.36],lift),
      joint("M137 swing",3,"R",1,O,mul(90,sub(1,d))),
      joint("M138 shoe",-1,"P",0,[3.8,5,.08],rail),
      joint("M138 arm",5,"R",1,O,arm)
    ]});
}
export function questions(f) {
  requireFixture(f);
  const h=f.tideMm/1000;
  const t=[...new Set([...tides,f.tideMm])].sort((a,b)=>a-b);
  const b=[...new Set([...beds,f.bedMm])].sort((a,b)=>a-b);
  return {
    allTides:tideRows([-2,3]),allBeds:bedRows([1,1.4]),deployment:movements([1,1.4]),
    wholeSwing:swing(f,[-2,3]),raised:swing(f,h,pin(0)),seated:swing(f,h,pin(72)),
    ...Object.fromEntries(t.flatMap(mm=>[["swing:"+mm,swing(f,mm/1000)],["tide:"+mm,tideRows(pin(mm/1000))]])),
    ...Object.fromEntries(b.map(mm=>["bed:"+mm,bedRows(pin(mm/1000))]))
  };
}

// No imports. Native graph and accessory readers supplied by the trusted
// entry point, never by the packet. No search or rendering in this reader.
export const fixtures = {
  torsion:{liftDeg:12,springNmRad:[1100,1130],pivotMu:[.1,.2],lipWeightN:[400,404],
    camThroughDeg:16,anchorChartEnd:2,footLimitN:700,deckSeatLimitN:910,lipSeatLimitN:230,camLimitN:550,depth:6},
  bellows:{liftDeg:5,deckStopDeg:16,hingeHeightM:.34,deckLengthM:2.4,deckWidthM:1.8,
    deckWeightN:2500,deckCogM:1.2,lipDeg:[-5,0],lipLengthM:.3,lipCogM:.15,lipWeightN:400,
    patchXM:[1.3,1.9],patchWidthM:1.2,rimTravelM:[.2,.8],bulgeAllowanceM:.03,
    chartHeightM:[.2,.9],lowAtEndsPa:[900,1400],highAtEndsPa:[5200,3800],
    maxHingeShearN:650,maxHingeBearingN:1250,maxDepth:7}
};
function check(assertion,reason="Receipt mismatch"){if(!assertion)throw Error(reason)}
function same(a,b){
  if(typeof a==="number")return a===b&&Number.isFinite(a);
  if(!a||!b||typeof a!=="object"||typeof b!=="object")return a===b;
  const keys=Object.keys(a);
  return Array.isArray(a)===Array.isArray(b)&&keys.length===Object.keys(b).length&&
    (!Array.isArray(a)||(a.length===keys.length&&a.length===b.length))&&
    keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
export function declareSummary(s) {
  const {verdict,stop,failure,verified}=s; return {verdict,stop,failure,verified};
}
export function readEnvelope(w,expected,{readGraph,readM132,readM134,hash}){
  try{
    requireFixture(expected);
    check(w&&Object.keys(w).length===7&&w.schema===station.schema&&w.kind===station.kind,"Wrong envelope");
    check(same(w.fixture,expected),"Different fixture");
    const {graphs,torsion,bellows}=w.proof;
    const q=questions(expected);
    check(Object.keys(w.proof).length===3&&Object.keys(q).length===Object.keys(graphs).length,"Proof inventory mismatch");
    const summary={};
    for(const [key,request] of Object.entries(q)){
      const r=readGraph(graphs[key],request);
      check(r.status==="ok",key+": "+r.reason);
      summary[key]=declareSummary(r.summary);
    }
    const a=readM132(torsion,fixtures.torsion),b=readM134(bellows,fixtures.bellows);
    check(a.status==="ok"&&b.status==="ok","Invalid mechanism evidence");
    const answer={summary,walkDown:a.answer.verdict,bellows:b.answer.summary.verdict};
    check(same(answer,w.answer),"Changed answer or range");
    check(hash({...station,fixture:expected,answer})===w.declaredDigest,"Different declaration seal");
    check(hash(w.proof)===w.storedDigest,"Different proof seal");
    return {status:"ok",answer};
  }catch(e){return {status:"rejected",reason:String(e)}}
}
