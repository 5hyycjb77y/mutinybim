// SPDX-License-Identifier: Apache-2.0
/**
 * A fixture compiler, not a new solver. Feed all arithmetic to the existing
 * mutiny.spatial/3 graph engine. Lengths in metres, degrees for R/H joints.
 * Each release is at a held speed. u orders the set-points; it is not time.
 */
export const SETUP = Object.freeze({
  leg: 30, head: 0.5, boot: 0.4, bucket: 0.3, tangentialHalf: 0.175, rise: 0.215,
  pitchCount: 157, headCase: 0.79, bootCase: 0.69, caseWidth: 0.38,
  drop: 0.7848, g: 9.81, baseSpeed: 1.75, screwRadius: 0.2, screwPitch: 0.4,
  screwRun: 6, apron: 4.2, apronRadius: 0.24, slats: 40, plate: 0.23,
  gallery: 40, rollRadius: 0.28, troughDeg: 35, side: 0.24, flat: 0.4,
  hatch: [6, 16, -5, 5], spoutRadius: 0.4, reach: [8, 14],
});
export const PRESETS = Object.freeze({
  design: { speed: 1.8, lip: 805, hood: 925, slew: 14, radial: 15 },
  carry: { speed: 2, lip: 805, hood: 925, slew: 14, radial: 15 },
  fallback: { speed: 1.25, lip: 805, hood: 925, slew: 14, radial: 15 },
  graze: { speed: 1.875, lip: 805, hood: 925, slew: 14, radial: 15 },
});
export function validate(f) {
  const between = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
  if (!f || Object.keys(f).sort().join() !== "hood,lip,radial,slew,speed" ||
    !between(f.speed, 0.5, 2) || !between(f.lip, 780, 865) || !between(f.hood, 880, 980) ||
    !between(f.slew, 0, 28) || !between(f.radial, 6, 25)) throw Error("Outside the declared grain terminal");
}

// Literal constants here are synthetic dimensions. Non-trivial operations
// are expressions (including outward sqrt, trig, radians and sheave wrap).
const add = (a, b) => ({op:"+", a, b}), sub = (a, b) => ({op:"-", a, b});
const mul = (a, b) => ({op:"*", a, b}), div = (a, b) => ({op:"/", a, b});
const sq = a => ({op:"square", a}), sqrt = a => ({op:"sqrt", a});
const sin = a => ({op:"sin", a}), cos = a => ({op:"cos", a});
const row = (id, value, relation, limit) => ({id, value, relation, limit});
const d = {d:0};
const point = (frame, axis) => ({op:"point", frame, axis, point:[0,0,0]});
const joint = (id, kind, axis, a, extra = {}) => ({
  id, kind, axis, parent:-1, at:[0,0,0], q:[a], ...extra,
});
const wrap = (span, radius, secondRadius = radius) => ({
  op:"sheaves", span, radius, secondRadius, tension:[100,130],
});
function graph(id, range, joints, rows, extra = {}) {
  return {
    graph: {
      drivers:[{id,range}], joints, seed:[], constraints:[], rows, bodies:[], pairs:[],
      excludeAdjacent:false, maxDepth:11, maxLeaves:128, ...extra,
    },
    motion:{kind:"box"},
  };
}
export function stageSpecs(stockFixture) {
  // The native M276 template supports <=4 m of travel. Two independent
  // tandem 3 m modules, translated together in the deck frame, not one
  // extrapolated 6 m mechanism. Each has its own stock and four roller lands.
  return [0,1].map(i => ({
    ...stockFixture(), widthM:4, depthM:3.6, travelM:3, takeUpStopM:3,
    stockM:[15.09,15.12], addedDragNPerM:[3,4], sideNPerM:[1,2],
    resistanceN:i ? [11,15] : [12,16],
  }));
}
export function questions(f) {
  validate(f);
  const a = SETUP;
  const speed = add(a.baseSpeed, mul(sub(f.speed, a.baseSpeed), sub(1, sq(sub(mul(2,d),1)))));
  const fallTime = sqrt(div(mul(2, a.drop), a.g));
  const hit = add(a.tangentialHalf, mul(speed, fallTime));
  const crossTime = div(sub(div(f.hood,1000),a.tangentialHalf),speed);
  const clearanceAtHood = sub(mul(mul(0.5,a.g),sq(crossTime)),a.drop);
  const discharge = (lo, hi) => graph("set-point u",[lo,hi],
    [joint("release travel","P",0,hit)], [
      row("past lip · mm", mul(1000,point(0,0)), ">", f.lip),
      row("inside hood · mm", sub(f.hood,mul(1000,point(0,0))), ">", 0),
      row("drop below hood crest · mm", mul(1000,clearanceAtHood), ">", 0),
    ]);
  const bucketEdge = r => sqrt(add(sq(add(r,a.rise)),sq(a.tangentialHalf)));
  const pitch = div(wrap(a.leg,a.head,a.boot),a.pitchCount);
  const slatPitch = div(wrap(a.apron,a.apronRadius),a.slats);
  const fold = div(slatPitch,mul(2,a.apronRadius));
  const chord = mul(mul(2,a.apronRadius), sin(div(fold,{op:"rad",a:1})));
  const galleryWidth = add(a.flat,mul(mul(2,a.side),cos(a.troughDeg)));
  const r = a.spoutRadius;
  // World X is down the quay-to-hatch axis. Half of the carriage travel
  // goes to each nose. Check the whole product of reach and slew.
  const nose = (axis) => point(2,axis);
  return {
    sweep:discharge(0,1), start:discharge(0,0), middle:discharge(0.5,0.5), end:discharge(1,1),
    M245:graph("pulley turn °",[0,360],[
      joint("head","R",2,d),
      joint("boot","R",2,div(mul(a.head,d),a.boot),{at:[0,-a.leg,0]}),
    ],[
      row("head radial gap · m",sub(a.headCase,bucketEdge(a.head)),">",0),
      row("boot radial gap · m",sub(a.bootCase,bucketEdge(a.boot)),">",0),
      row("each cheek gap · m",div(sub(a.caseWidth,a.bucket),2),">",0),
      row("pitch lower · m",pitch,">=",0.4),row("pitch upper · m",pitch,"<=",0.40025),
    ]),
    M242:graph("drive turn °",[0,360],[
      joint("pit sprocket","R",2,d),
      joint("mate 1:1","R",2,d,{at:[a.apron,0,0]}),
    ],[
      row("slat pitch on straight · m",slatPitch,">",a.plate),
      row("slat hinge chord on wrap · m",chord,">",a.plate),
    ]),
    M243:graph("screw turn °",[0,360],[
      joint("rotor","R",0,d),joint("one-pitch helix datum","H",0,d,{lead:a.screwPitch}),
    ],[
      row("radial gap · mm",mul(1000,sub(add(a.screwRadius,div(f.radial,1000)),a.screwRadius)),">=",12),
      row("pitch datum in trough · m",point(1,0),"<=",a.screwRun),
    ]),
    M237:graph("gallery turn °",[0,360],[
      joint("tail","R",2,d),joint("drive","R",2,d,{at:[a.gallery,0,0]}),
    ],[
      row("taut route · m",wrap(a.gallery,a.rollRadius),"<=",81.8),
      row("trough rise · m",mul(a.side,sin(a.troughDeg)),">",0.1),
      row("projected width · m",galleryWidth,"<=",0.85),
    ]),
    hatch:graph("each slide · m",[0,3],[
      joint("slew","R",2,{d:1}),
      joint("inboard nose","P",0,d,{at:[4,0,0],parent:0}),
      joint("outboard nose","P",0,d,{at:[4,0,0],parent:1}),
    ],[
      row("near coaming gap · m",sub(sub(nose(0),r),a.hatch[0]),">",0),
      row("far coaming gap · m",sub(a.hatch[1],add(nose(0),r)),">",0),
      row("port coaming gap · m",sub(sub(nose(1),r),a.hatch[2]),">",0),
      row("starboard coaming gap · m",sub(a.hatch[3],add(nose(1),r)),">",0),
    ],{drivers:[{id:"each slide · m",range:[0,3]},{id:"slew °",range:[-f.slew,f.slew]}]}),
  };
}
