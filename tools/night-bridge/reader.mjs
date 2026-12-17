// SPDX-License-Identifier: Apache-2.0
// Plain, import-free manifest binding. This is not a collision solver.
// The three verifier callbacks are the pinned, zero-import readGraph and
// readSpanBinding, and the kernel's canonical SHA-256. No solver is called.
const check=(ok,why)=>{if(!ok) throw Error(why)};
const keys=obj=>Object.keys(obj).sort().join('|');
const grades={clear:'met',blocked:'short',not_proven:'not proven'};
const fold=values=>values.includes('blocked')?'blocked':values.includes('not_proven')?'not_proven':'clear';
// Display only. readGraph, not this nominal integer, decides the strict relation.
function leadFromGate(graph){
  const v=graph.rows[0].value;
  return v.a-(graph.drivers[0].range[0]-v.b.a.b)*v.b.b;
}
function until(graph){
  const range=graph.summary.verified;
  if(!range)return null;
  const q=range[0][1], route=graph.route;
  if(q>=route.length) return route.at(-1).at(-1)[0];
  const k=Math.floor(q), [a,b]=route[k];
  // Each segment is linear. Its binary subdivision and integer seconds
  // convert without rounding at the graph's depth limit.
  return a[0]+(q-k)*(b[0]-a[0]);
}
export function summarize(graphs,coupon,sites,end){
  const rows=sites.map(s=>{
    const get=name=>graphs[s.id+'.'+name];
    const passage=get('passage'), mechanism=get('mechanism');
    const gate=get('gate'), pin=get('pin'), width=get('width');
    const pair=fold([passage,pin,get('closed'),get('open')].filter(Boolean).map(w=>w.summary.verdict));
    const device=fold([mechanism,width].filter(Boolean).map(w=>w.summary.verdict));
    const timing=gate.summary.verdict;
    const failed=[pin,passage,mechanism,width,gate,get('closed'),get('open')].filter(Boolean)
      .find(w=>w.summary.verdict===fold([pair,device,timing])&&w.summary.verdict!=='clear');
    const passageTo=until(passage);
    // The drive-domain prefix is reported separately from the timed
    // transit and instantaneous gates. Do not round up to the stop.
    return {id:s.id, passage:pair, timing:grades[timing], mechanism:grades[device],
      closed:get('closed').summary.verdict,open:get('open').summary.verdict,
      bowLeadMm:leadFromGate(gate.request.graph), passageTo,
      driveTo:mechanism.summary.verified?.[0][1]??null,
      stop:failed?failed.summary.failure??failed.summary.stop:null};
  });
  const passage=fold(rows.map(r=>r.passage));
  const all=Object.values(graphs).map(g=>g.summary.verdict);
  const verdict=fold(all);
  const first=rows.find(r=>r.passage===verdict&&verdict!=='clear')??
    rows.find(r=>[r.mechanism,r.timing].includes(grades[verdict])&&verdict!=='clear');
  const min=rows.some(r=>r.passageTo===null)?null:Math.min(...rows.map(r=>r.passageTo));
  const pin=graphs['M174.pin'];
  return {requested:[0,end],passage,passagePrefix:min===null?null:[0,min],verdict,status:grades[verdict],
    stop:first?first.id+' · '+first.stop:null,rows,
    contactPin:pin.summary.stop==='contact'?{time:60,angle:30,pair:pin.summary.failure}:null,
    parked:graphs['M174.parked'].summary.verdict,
    calibration:{radiusM:1,deg:coupon.answer.verifiedDeg,status:coupon.answer.status},
    fullSizeFlanks:'not proven'};
}

// Keep /3 graphs and /2-style declared-vs-stored seals distinct. No
// graph split, contact coordinate, render sample or time spent is declared.
export function seal(core,hash){
  const {schema,input,graphs,coupon,answer}=core;
  const travelDigest=hash({input,questions:Object.fromEntries(Object.entries(graphs).map(([k,w])=>[k,w.request])),coupon:coupon.fixture});
  const obstacleDigest=hash(answer);
  const body={...core,travelDigest,obstacleDigest};
  return {...body,digest:hash({schema,travelDigest,obstacleDigest}),storedDigest:hash(body)};
}
export function inspect(packet,contract,readGraph,readSpanBinding,hash){
  try{
    const {schema, input, graphs, coupon, answer}=packet;
    const core={schema,input,graphs,coupon,answer};
    check(schema==='tideglass.night-bridge/1','wrong manifest');
    check(hash(input)===hash(contract.input),'stale sailing card');
    check(keys(graphs)===keys(contract.questions),'incomplete scene');
    // Prove every native question. This deliberately precedes the seals:
    // a fully re-sealed but false witness must still be rejected.
    for(const [key,w] of Object.entries(graphs)){
      const read=readGraph(w,contract.questions[key]);
      check(read.status==='ok',key+': '+read.reason);
    }
    check(readSpanBinding(coupon,contract.toothCoupon),'uncertified coupon');
    for(const c of coupon.cells){
      check(readGraph(c.graph).status==='ok','false coupon cell');
      if(c.end)check(readGraph(c.end).status==='ok','false endpoint');
    }
    const verified=summarize(graphs,coupon,contract.sites,contract.end);
    check(hash(answer)===hash(verified),'changed scene answer');
    const expected=seal(core,hash);
    check(keys(packet)===keys(expected),'unexpected field');
    for(const key of ['digest','storedDigest','travelDigest','obstacleDigest']){
      check(packet[key]===expected[key],'invalid '+key);
    }
    return {ok:true,answer:verified,graphs:Object.keys(graphs).length,cells:coupon.cells.length};
  }catch(e){return {ok:false,reason:String(e.message??e)}}
}
