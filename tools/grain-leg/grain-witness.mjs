// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-import assembly reader. Its host supplies a pinned physical question,
 * native proof readers and canonical hashing, never a verdict callback. No
 * solveGraph call here. Native spatial/3 and M276 remain the actual proofs.
 */
export function verifyPacket(packet, expected, {readGraph, readConveyor276, evaluateGraph, canonicalize, hash}) {
  try {
    const require = (condition, why) => { if (!condition) throw Error(why); };
    const same = (a,b) => canonicalize(a) === canonicalize(b);
    const {input,graphs,stages,answer,digest,storedDigest,schema} = packet;
    require(schema === "tideglass.grain-leg/1", "wrong scene");
    require(Object.keys(packet).sort().join() === "answer,digest,graphs,input,schema,stages,storedDigest","wire format");
    require(same(expected.input,input), "different fixture");
    require(same(Object.keys(graphs).sort(),Object.keys(expected.questions).sort()),"missing or extra proof");
    const statuses = {}, ranges = {}, reasons = {};
    for (const [name, q] of Object.entries(expected.questions)) {
      const w = graphs[name];
      require(Object.keys(w).sort().join() === "kind,proof,request,route,schema,summary", name + " shape");
      const r = readGraph(w,q);
      require(r.status === "ok", name + ": " + r.reason);
      const s = r.summary;
      statuses[name] = s.verdict === "clear" ? "met" : s.verdict === "blocked" ? "short" : "not proven";
      ranges[name] = s.verified;
      reasons[name] = s.failure || s.stop;
    }
    require(Array.isArray(stages) && stages.length === 2, "both belts required");
    for (const [i,f] of expected.stages.entries()) {
      require(readConveyor276(stages[i],f), "route " + (i+1));
      const a = stages[i].answer, name = "stage" + (i+1);
      statuses[name] = a.status;
      ranges[name] = a.verifiedM ? [a.verifiedM] : null;
      reasons[name] = a.reason;
    }
    const all = Object.values(statuses);
    const verdict = all.includes("short") ? "Blocked" : all.includes("not proven") ? "Not proven" : "Clear";
    // This observation comes from the independently pinned singleton, never
    // an extrapolation beyond what the continuous sweep could verify.
    let midpoint=null;
    if(statuses.middle!=="not proven"){
      const g=expected.questions.middle.graph, at=evaluateGraph(g,[[.5,.5]],[]);
      const x=at.expr(g.rows[0].value).v, {lip,hood}=expected.input.fixture;
      const drop=at.expr(g.rows[2].value).v;
      const over=at.expr(g.rows[1].value).v[1]<0;
      midpoint={u:.5,xAtSillMm:x,lipXmm:lip,hoodXmm:hood,aboveHoodAtCrossingMm:over?[-drop[1],-drop[0]]:null};
    }
    require(same(answer,{verdict,statuses,ranges,reasons,midpoint}),"answer not implied by proofs");
    require(hash({schema,input,answer}) === digest, "different declared digest");
    require(hash({schema,input,graphs,stages,answer}) === storedDigest, "different stored bytes");
    return {accepted:true,verdict};
  } catch (error) {
    return {accepted:false,reason:String(error)};
  }
}
