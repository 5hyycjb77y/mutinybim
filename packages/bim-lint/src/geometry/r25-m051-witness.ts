// SPDX-License-Identifier: Apache-2.0
/**
 * M051 · zero-import physical binding for the independent routed-tension
 * and joint-graph readers. SI, degrees. No caller-authored contact flags.
 * Four slats, two reinforced ladder rungs per slat, two pads per rung.
 * The exact binary dimensions keep every spacer pickup a shared closed face.
 */
type Band = readonly [number, number];
type V = readonly [number, number, number];
type E = number | { d: number } | { lash: number } |
  { op: "axis"; local: 1; axis: 1 | 2; frame: number } |
  { op: "+" | "-" | "*" | "/"; a: E; b: E };
type Row = { id: string; value: E; relation: ">" | ">=" | "<="; limit: number };
type Joint = { id: string; parent: number; at: V; kind: "P" | "R"; axis: 0 | 2; q: E[] };
type Body = { id: string; frame: number; shape: { kind: "box"; center: V; half: V } };
export type Blind051 = {
  liftM: number;
  tiltDeg: number;
  /** Outward folding room of each captured tape, net of width allowance. */
  pocketM: number;
  padMu: Band;
  slatWeightN: Band;
  /** Maximum allowed tensile reading per vertical ribbon; slack has T=0. */
  tapeN: Band;
  detentCapN: number;
  cordFreeM: Band;
  cordRateNPerM: Band;
  cordN: Band;
  holdCapN: number;
  glassYM: number;
  maxDepth: number;
};

const P = 1/32, H = 1/128, step = P-H, Z = 1/4;
const depth = 1/64, half = 1/1024, pad = 1/512, arm = 1/128;
const eye = 5/256, tapeX = 5/16, blockX = 11/32, cordX = 3/8;
export const M051_DIMS = { P, H, step, Z, depth, half, pad, arm, eye, tapeX, blockX, cordX } as const;
const fit = (v: number, a: number, b: number) => Number.isFinite(v) && a <= v && v <= b;
const band = (v: Band, lo: number, hi: number) => Array.isArray(v) && v.length === 2 &&
  fit(v[0], lo, hi) && fit(v[1], v[0], hi);
function valid(f: Blind051) {
  return f && Object.keys(f).length === 13 && fit(f.liftM, .001, 4.75*step) &&
    fit(f.tiltDeg, 0, 55) && fit(f.pocketM, 0, .025) && band(f.padMu, 0, 3) &&
    band(f.slatWeightN, .01, 20) && band(f.tapeN, 0, 100) && f.tapeN[0] === 0 && f.tapeN[1] > 0 &&
    fit(f.detentCapN, .01, 100) && band(f.cordFreeM, .5, 1.5) && band(f.cordRateNPerM, 1, 500) &&
    band(f.cordN, 0, 500) && f.cordN[1] > 0 && fit(f.holdCapN, 0, 1000) &&
    fit(f.glassYM, .01, .2) && Number.isInteger(f.maxDepth) && fit(f.maxDepth, 0, 6);
}
const binary = (op: "+" | "-" | "*" | "/") => (a: E, b: E): E => ({ op, a, b });
const add = binary("+"), sub = binary("-"), mul = binary("*"), div = binary("/");
const row = (id: string, value: E, relation: Row["relation"], limit: number): Row => ({ id, value, relation, limit });

/** At height u the i-th centre is Z+max(iP,u+iH). End blocks at ±blockX
 * stay plumb and have height H. Gap to next centre is:
 * H below the stack top, P above it, or (k+1)P-kH-u across the transition.
 * So no block overlap; exactly k interfaces bear. At u=i(P-H) both branches
 * meet, checking both full transfers (all convex load shares follow).
 */
export function blind051Stages(f: Blind051) {
  if (!valid(f)) throw Error("M051 invalid physical band, stroke or depth");
  return Array.from({length: 5}, (_, k) => k).filter(k => k*step <= f.liftM)
    .map(k => stage(f, k, [k*step, Math.min((k+1)*step, f.liftM)]));
}
function stage(f: Blind051, k: number, bounds: Band) {
  const joints: Joint[] = [], bodies: Body[] = [], guards: Row[] = [], rows: Row[] = [];
  const pairs: [number, number][] = [];
  const box = (id: string, frame: number, center: V, size: V) =>
    bodies.push({ id, frame, shape: { kind: "box", center, half: size } }) - 1;
  const glass = box("Glazing", -1, [0,f.glassYM,.375], [.5,1/512,.25]);
  const u: E = { d: 0 }, theta: E = { d: 1 }, weight: E = { lash: 0 }, mu: E = { lash: 1 };
  const c: E = { op: "axis", frame: 1, local: 1, axis: 1 };
  const s: E = { op: "axis", frame: 1, local: 1, axis: 2 };
  const eyes: { frame:number; point:V }[][] = [];
  const attachments: { slat: number; from: number; to: number; gapM: E; loadN: E }[] = [];
  for (let j = 0; j <= 5; j++) {
    const base = joints.length, deck = base + 1;
    joints.push({ id: "Hub "+j, parent:-1, at:[0,0,Z+j*(j<=k?H:P)], kind:"P", axis:2, q:[j<=k?u:0] },
      { id: "Rung "+j, parent:base, at:[0,0,0], kind:"R", axis:0, q:[theta] });
    const slat = j > 0 && j < 5;
    const plate = box(slat?"Slat "+j:j===0?"Lift rail":"Header", deck, [0,0,0],
      [slat?9/32:j===0?3/8:11/32,depth,half]);
    pairs.push([glass,plate]);
    const gap: E = j < k ? H : j === k ? sub(P+k*step,u) : P;
    // All cassettes share a rigid tilt shaft. Projection on the common
    // thickness normal is exact even when the world AABBs interleave.
    if (j < 5) rows.push(row("Layer "+j+" normal reserve m", sub(mul(gap,c), 2*half+pad), ">", 0));
    if (j > 0) {
      // Pin lines in independent guide lanes outside the slat tips.
      const pins = [-1,1].flatMap(sign => [-1,1].map(face => ({
        frame:deck, point:[sign*tapeX,face*eye,0] as V,
      })));
      eyes.push(pins);
    }
    if (j === 5) continue;
    for (const sign of [-1,1]) {
      const name = (sign<0?"L":"R")+j;
      // The rail block is integral; upper blocks touch flat, level faces.
      box(name+" detent",base,[sign*blockX,0,0],[1/256,1/256,H/2]);
      if (!slat) continue;
      for (const face of [-1,1]) {
        // A pad's upper face (-half) is identically the slat underside.
        // Both full footprints lie inside the slat in its own frame.
        box(name+(face<0?" back":" front"),deck,[sign*.25,face*arm,-half-pad/2],[1/128,1/512,pad/2]);
      }
    }
    if (!slat) continue;
    // Identical moving eye offsets on every deck: the two front and two
    // back spans are vertical until the inextensible P-length ribbon folds
    // outward into its own guide. In the compressed region the ribbon is
    // unloaded. At an exact pickup the old and new supports both exist.
    const load: E = mul((j-k > 0 ? j-k : 0)/4, weight);
    attachments.push({ slat:j, from:deck, to:deck+2, gapM:gap, loadN:load });
    if (j <= k) {
      // Two equal straight halves, depth²=(P²-gap²)/4. A guide overlap
      // requires an unmodelled contact law, not a witnessed penetration.
      guards.push(row("Fold "+j+" outside supported pocket", add(mul(4,mul(f.pocketM,f.pocketM)),mul(gap,gap)), ">=", P*P));
    } else rows.push(row("Span "+j+" taut N",load,">",0));
    rows.push(row("Span "+j+" per tape N",load,"<=",f.tapeN[1]));
    if (j<=k) rows.push(row("Seat "+j+" per detent N",mul((k-j+1)/2,weight),"<=",f.detentCapN));
  }
  // Clearance of both finite-width (x) tapes and all folds to glass.
  guards.push(row("Ladder outside supported guide", sub(sub(f.glassYM,1/512),add(eye,f.pocketM)),">",0));
  // Equal left/right reactions. Two vertical resultants at ±arm along the
  // underside must balance weight and its moment; the offset of their
  // midpoint is half*sin(theta). Convert to normal and tangential tractions.
  const shift = div(mul(half,s),mul(arm,c));
  for (const sign of [-1,1]) {
    const force = mul(mul(.25,weight),sub(1,mul(sign,shift)));
    const normal = mul(force,c);
    rows.push(row((sign<0?"Back":"Front")+" pad normal N",normal,">",0));
  }
  // Positive vertical pad reactions permit exact cancellation of the same
  // positive factor on both sides of |F sin(theta)| <= mu F cos(theta).
  rows.push(row("Downhill grip",sub(mul(mu,c),s),">=",0),
    row("Uphill grip",add(mul(mu,c),s),">=",0));
  const members = [-1,1].map(sign => {
    const id = sign < 0 ? "Left cord" : "Right cord";
    const x = sign*cordX;
    const pin = (y:number,z:number,frame=-1) => ({ frame, point:[x,y,z] as V });
    return { id, route:{ kind:"eyes", anchors:[pin(0,0,0),pin(0,1),pin(-.125,1),pin(-.125,.875)] },
      freeM:f.cordFreeM, stiffnessNPerM:f.cordRateNPerM, takeUp:{baseM:0,driver:0,mPerUnit:1},
      takeUpLimitsM:[-.005,.125], capN:f.cordN[1], mode:"taut" } as const;
  });
  // Same routed law as the native checks. Here L=1-u and paid free
  // length=free-u exactly. A centred 4 N carrier and captured side guides
  // with bidirectional manual holds balance each side independently.
  const support = mul(.5,add(4,mul(k,weight)));
  for (let i=0;i<2;i++) {
    const tension = mul(sub(1,{lash:2+2*i}),{lash:3+2*i});
    const id = members[i]!.id;
    guards.push(row(id+" slack support unsupported",tension,">",0));
    rows.push(row(id+" preload N",tension,">=",f.cordN[0]),
      row(id+" upward hold N",sub(support,tension),"<=",f.holdCapN),
      row(id+" downward hold N",sub(tension,support),"<=",f.holdCapN));
  }
  const fixture = { graph:{ drivers:[{ id:"Rail lift m",range:bounds },{ id:"Common tilt deg",range:[-f.tiltDeg,f.tiltDeg] as Band }],
    joints,bodies,pairs,guards,rows:[],lash:[f.slatWeightN,f.padMu],seed:[],constraints:[],excludeAdjacent:false,
    hooks:{ require:rows,inflate:[] },maxDepth:f.maxDepth,maxLeaves:64 },members };
  return { count:k, bounds, fixture, eyes, attachments };
}

export function sameBlind051(a: unknown,b: unknown): boolean {
  if (typeof a==="number") return Number.isFinite(a) && a===b;
  if (typeof a!=="object" || a===null) return a===b;
  if (!b || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (Array.isArray(a) && (a.length!==keys.length || a.length!==(b as unknown[]).length)) return false;
  return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key) &&
    sameBlind051((a as Record<string,unknown>)[key],(b as Record<string,unknown>)[key]));
}
