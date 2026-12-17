// SPDX-License-Identifier: Apache-2.0
// №181: a model and replay envelope, not a new solver. Graph units m, degrees;
// scissor inputs mm. Each call binds the independently replayed native receipt
// to the exact question the receiving build reconstructs from the sliders.
import { solveGraph } from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import { readGraph } from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";
import { paveNd } from "../../packages/bim-lint/src/geometry/pave-nd.ts";
import { paveNdFixture } from "../../packages/bim-lint/src/geometry/pave-nd-templates.ts";
import { checkPaveNdWitness, paveNdSha } from "../../packages/bim-lint/src/geometry/pave-nd-witness.ts";
import { checkScissor } from "../../packages/bim-lint/src/geometry/scissor.ts";
import { checkScissorWitness } from "../../packages/bim-lint/src/geometry/scissor-witness.ts";

export const presets = {
  standard: { height: 1450, lift: 180 },
  rack: { height: 2050, lift: 180 },
  graze: { height: 1920, lift: 180 },
};
export const deckPitch = 2.55;
export const ends = [0, 1];
export const cars = [
  [0,1,2], [0,2,3], [0,2,3],
].flatMap((cols, floor) => cols.map(col => ({
  id: "Car " + "ABC"[floor] + (col + 1), x: (col * 2600 - 3900) / 1000, z: deckPitch * floor,
  moving: floor === 2 && col >= 2, target: floor === 2 && col === 3,
})));
export const beams = [0,1,2].flatMap(level => [-1,1].map((s, i) => ({
  id: level === 2 ? "B" + (i + 1) : "L" + (level+1) + "-B" + (i+1),
  x: 2.6*s, z: deckPitch * level + 2.1,
})));
const station = (id, range) => ({id, range});
const joint = (id, parent, axis, value, kind = "P") => ({ id, parent, kind, at:[0,0,0], axis, q:[value] });
const solid = (id, frame, center, half) => ({ id, frame, shape:{kind:"box", center, half} });
const base = (drivers, joints) => ({
  graph:{drivers, joints, seed:[], constraints:[], rows:[], bodies:[], pairs:[],
    excludeAdjacent:false, maxDepth:8, maxLeaves:256}, motion:{kind:"box"},
});
const assert = (v, msg) => { if (!v) throw Error(msg); };
function valid(f) {
  assert(f && Object.keys(f).length === 2 && Number.isInteger(f.height) && f.height >= 1450 && f.height <= 2050
    && Number.isInteger(f.lift) && f.lift >= 40 && f.lift <= 260, "Outside the declared car or lift range");
}
export const pathPose = (f, t) => ({ dx:-2.6*t, dz:4*t*(1-t)*f.lift/1000 });

/** C3 and C4 share both actuator frames. All 9 exact synthetic vehicle boxes
 * and all 9 pallets are checked at both parked ends. The sweep omits only
 * pairs that cannot have changed and each payload's own deck interface. */
function grid(f, parked) {
  const p = base([station("shift",[-2.6,0]), station("rise",[0,2*f.lift/1000])],
    [joint("transfer",-1,0,{d:0}),joint("pickup",0,2,{d:1})]);
  const { bodies:b, pairs } = p.graph;
  if (parked === undefined) {
    p.motion = { kind:"path", tube:[0,0], segments:[[[0,0],[-1.3,2*f.lift/1000],[-2.6,0]]] };
  } else {
    const {dx,dz} = pathPose(f,parked);
    p.graph.drivers = [station("shift",[dx,dx]),station("rise",[dz,dz])];
  }
  const add = body => b.push(body)-1;
  const members = beams.flatMap(({id,x,z}) => [
    add(solid(id,-1,[x,0,z+.008],[2.6,.14,.008])),
    add(solid(id+" web",-1,[x,0,z+.096],[2.6,.025,.08])),
    add(solid(id+" cap",-1,[x,0,z+.184],[2.6,.14,.008])),
  ]);
  const carried = [];
  for (const c of cars) {
    const h = c.target ? f.height/1000 : 1.45;
    const frame = c.moving ? 1 : -1;
    const group = [
      add(solid(c.id,frame,[c.x,0,c.z+h/2],[.95,2.4,h/2])),
      add(solid(c.id+" pallet",frame,[c.x,0,c.z-.06],[1.08,2.50,.06])),
    ];
    for (const i of group) {
      if (parked !== undefined || c.moving) for (const j of members) pairs.push([j,i]);
      for (const j of carried) if (parked !== undefined || c.moving || b[j].frame !== -1) pairs.push([i,j]);
    }
    carried.push(...group);
  }
  return p;
}
function turntable(f) {
  const p = base([station("heading",[0,360])],[joint("motor",-1,2,{d:0},"R")]);
  p.graph.bodies = [
    solid("long car",0,[0,0,f.height/2000],[2.4,.95,f.height/2000]),
    solid("east",-1,[3.55,0,1],[.05,3.6,1.2]),solid("west",-1,[-3.55,0,1],[.05,3.6,1.2]),
    solid("north",-1,[0,3.55,1],[3.6,.05,1.2]),solid("south",-1,[0,-3.55,1],[3.6,.05,1.2]),
  ];
  p.graph.pairs = [[1,0],[2,0],[3,0],[4,0]];
  return p;
}
function stacker() {
  const p = base([station("deck",[0,1.9])],[joint("ram",-1,2,{d:0})]);
  p.graph.rows = [
    {id:"lower stop",value:{d:0},relation:">=",limit:0},
    {id:"upper stop",value:{d:0},relation:"<=",limit:1.9},
  ];
  return p;
}
// Four taut cables on a common stroke d. Declared differential take-up,
// not a cable stretch calculation. Cancel the common motion symbolically.
export const trim = [0, .001, .003, .002];
function fourPosts() {
  const mul = (a,b) => ({op:"*",a,b});
  const p = base([station("stroke fraction",[0,1])],trim.map((e,i) =>
    joint("post "+(i+1),-1,2,mul({op:"+",a:1.9,b:e},{d:0}))));
  for (let i=0; i<4; ++i) for (let j=i+1; j<4; ++j) {
    const value = mul({op:"-",a:trim[i],b:trim[j]},{d:0});
    for (const relation of [">=","<="]) p.graph.rows.push({
      id:"level "+(i+1)+"-"+(j+1)+" "+relation, value, relation, limit:relation === "<=" ? .004 : -.004,
    });
  }
  return p;
}
function robot(f) {
  const q = paveNdFixture("M128");
  const rect = (a,b) => [[-a,-b],[a,-b],[a,b],[-a,b]];
  // Keep four independent ranges. Adapt the tray and cross-beam for the
  // 4.8 m vehicle plus 50 mm tray at the 6 m upper stop.
  q.pieces[2] = {...q.pieces[2],points:rect(2.4,.95),w:[.25,.30+f.height/1000]};
  q.obstacles[0] = {...q.obstacles[0],points:[[-3,-3],[7,-3],[7,3.3],[-3,3.3]],w:[8.6,8.8]};
  q.maxLevel=6; q.maxLeaves=512;
  return q;
}
export function scissor(f) {
  // Heights 1250 and 4250 mm above the pit datum, tolerance ±0.5 mm.
  return {
    stages:2, armLength:2500, armDepth:90, baseHeight:100, deckOffset:150, at:-1250,
    drive:{kind:"ram",base:[1800,-40],arm:{along:1100,off:0},closed:600,stroke:1000},
    raised:53.13010235415598,stop:11.53695903281549,stowMax:1250.5,resolution:2,
    deck:[{id:"deck",x:[-1250,3750],z:[-150,0]},{id:"load",x:[-1150,3650],z:[0,f.height]}],
    obstacles:[{id:"south wall",x:[-2800,-2600],z:[0,6600]},{id:"north wall",x:[2600,2800],z:[0,6600]}],
  };
}
function flush(pit) {
  const q = base([station("datum",[0,0])],[]);
  for (const [end,deg,target] of [["upper",pit.raised,4.25], ["lower",pit.stop,1.25]]) {
    const value = {op:"+",a:(pit.baseHeight + pit.deckOffset)/1000,
      b:{op:"*",a:pit.stages*pit.armLength/1000,b:{op:"sin",a:deg}}};
    q.graph.rows.push({id:end+" min",value,relation:">=",limit:target-.0005},
      {id:end+" max",value,relation:"<=",limit:target+.0005});
  }
  return q;
}
export function questions(f) {
  valid(f);
  return { M127:grid(f), start:grid(f,0), finish:grid(f,1), M130:turntable(f),
    M125:stacker(), M126:fourPosts(), M128:robot(f), M129:scissor(f), flush:flush(scissor(f)) };
}
const graphIds = ["M127","start","finish","M130","M125","M126","flush"];
const schema = "tideglass.car-tower/1";
const digest = w => paveNdSha({ schema:w.schema, fixture:w.fixture,
  graphs:graphIds.map(i => {
    const {verdict,stop,failure,verified}=w[i].summary;
    return [i,w[i].request,{verdict,stop,failure,verified}];
  }),
  M128:w.M128.digest, M129:[w.M129.fixture,w.M129.claims.verdict,w.M129.claims.stop,w.M129.claims.rows.map(x => x.status)],
});
export function run(f) {
  const q = questions(f);
  const w = { schema,fixture:{...f} };
  for(const i of graphIds) w[i]=solveGraph(q[i]);
  w.M128 = paveNd(q.M128,q.M128.joints.map(j => j.range)).witness;
  w.M129 = checkScissor(q.M129).witness;
  return {...w, digest:digest(w), storedDigest:paveNdSha(w)};
}
function cut(node,a=0,b=1) {
  if ("split" in node) {
    // Prefer a certified cell at maximum pickup. This is not "first contact".
    const left=cut(node.left,a,node.cut), right=cut(node.right,node.cut,b);
    return [left,right].find(hit=>hit && hit.start<=.5 && .5<=hit.end) || left || right;
  }
  return node.contact ? { start:a, end:b, ...node.contact } : null;
}
export function replay(w,receiving) {
  try {
    const q = questions(receiving);
    assert(w?.schema === schema && paveNdSha(w.fixture) === paveNdSha(receiving), "Stale or wrong fixture");
    const rows={};
    for (const id of graphIds) {
      const r=readGraph(w[id],q[id]);
      assert(r.status === "ok",id+": "+r.reason);
      rows[id]=r.summary.verdict;
    }
    const tower=checkPaveNdWitness(w.M128,{receiving:q.M128,request:q.M128.joints.map(j=>j.range)});
    assert(tower.status === "ok","M128: "+tower.reason);
    rows.M128=tower.verdict;
    assert(tower.row === ({clear:"met",blocked:"short",not_proven:"not_proven"})[tower.verdict], "M128 scope");
    assert(paveNdSha(w.M129.fixture) === paveNdSha(q.M129), "M129: wrong question");
    const lift=checkScissorWitness(w.M129);
    assert(lift.ok, "M129: "+lift.fault);
    const top = w.M129.cells[0]?.height[1], low = w.M129.claims.verified?.low.height;
    // The scissor reader proves each edge is inside the cell, but a hull
    // does not bound the upper endpoint from below. Independently check
    // the raised pose with a pinned interval graph (see flush receipt).
    rows.M129=rows.flush === "clear" && lift.stop === "certified" && lift.status.every(x => x === "met")
      && top <= 4250.5 && low?.[0] >= 1249.5 && low?.[1] <= 1250.5 ? "clear" : "not_proven";
    const {digest:d,storedDigest:s,...body}=w;
    assert(digest(body)===d && paveNdSha(body)===s,"Changed receipt seal");
    const g = w.M127.summary;
    const verdict = Object.values(rows).includes("blocked") ? "blocked"
      : Object.values(rows).every(v=>v==="clear") ? "clear" : "not_proven";
    return {ok:true,verdict,rows,grid:g,contact:cut(w.M127.proof[0]),tower:tower.verified,
      pit:{low,top},stop: g.stop || (verdict==="clear" ? null : "Another check stopped")};
  } catch(e) {
    return {ok:false,error:String(e)};
  }
}
