// SPDX-License-Identifier: Apache-2.0
/** Independent closed-form replay for M053. No graph, solver, digest or math
 * library imports. A separate native G5 replay binds the actual route and
 * partition. This reader uses exact dyadics and the two vertical leg lengths
 * instead of evaluating the G5 sum of 3D norms. */
type Band = readonly [number, number];
export type ShadeBox = readonly [Band, Band];
export interface ShadeRail {
  weightN: Band;
  /** Opposed brake pads, total face normal per unit of interference. */
  padRateNPerM: Band;
  interferenceM: number;
  mu: Band;
}
export interface M053Fixture {
  upperM: Band; lowerM: Band;
  freeM: Band; springNPerM: Band; workingN: Band;
  pleatNPerM: Band; webWeightN: Band; relaxedGapM: number;
  packedGapM: number; maxGapM: number; chartEndM: number;
  upper: ShadeRail; lower: ShadeRail;
  maxDepth: number;
}
function ok(x: unknown): asserts x { if (!x) throw Error("invalid shade fixture or equilibrium"); }
function keys(x: object, names: string) {
  ok(x && typeof x === "object" && !Array.isArray(x) &&
    Object.keys(x).sort().join(" ") === names.split(" ").sort().join(" "));
}
const within = (x:number, a:number, b:number) => Number.isFinite(x) && a <= x && x <= b;
function band(x:Band, a:number, b:number) {
  ok(Array.isArray(x) && x.length === 2 && Object.hasOwn(x,0) && Object.hasOwn(x,1) &&
    within(x[0],a,b) && within(x[1],x[0],b));
}
export function validateM053(f:M053Fixture) {
  keys(f,"upperM lowerM freeM springNPerM workingN pleatNPerM webWeightN relaxedGapM packedGapM maxGapM chartEndM upper lower maxDepth");
  for (const b of [f.upperM, f.lowerM]) band(b,.01,1.19); // both legs below the fixed eyes
  band(f.freeM,.01,4);
  band(f.springNPerM,.001,1e5);
  band(f.workingN,.001,1e5);
  band(f.pleatNPerM,0,1e5);
  band(f.webWeightN,0,1e4);
  ok(within(f.packedGapM,.001,1) && within(f.maxGapM,f.packedGapM,2) &&
    within(f.relaxedGapM,f.packedGapM,f.maxGapM) && within(f.chartEndM,.001,2) &&
    Number.isInteger(f.maxDepth) && within(f.maxDepth,0,9));
  for (const rail of [f.upper,f.lower]) {
    keys(rail,"weightN padRateNPerM interferenceM mu");
    band(rail.weightN,.001,1e4);
    band(rail.padRateNPerM,.001,1e6);
    band(rail.mu,0,2);
    ok(within(rail.interferenceM,-.1,.1));
  }
}
export function sameM053(a:unknown,b:unknown): boolean {
  if (typeof a === "number") return Number.isFinite(a) && a === b;
  if (typeof a === "boolean" || typeof a === "string" || a === null) return a === b;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  if (Array.isArray(a) && (a.length !== k.length || a.length !== (b as unknown[]).length)) return false;
  return k.length === Object.keys(b).length &&
    k.every(key => Object.hasOwn(b,key) && sameM053((a as Record<string,unknown>)[key],(b as Record<string,unknown>)[key]));
}

// 2^-1075 leaves one extra bit for halving the web weight. All transmitted
// forces below use units of S^-3, enough for the degree-three brake product.
const S = 1n << 1075n;
function q(x:number) {
  const bits = new DataView(new ArrayBuffer(8));
  bits.setFloat64(0,x);
  const word = bits.getBigUint64(0);
  const exponent = Number((word >> 52n) & 2047n);
  const fraction = word & ((1n << 52n) - 1n);
  ok(exponent < 2047);
  const raw = exponent ? (fraction + (1n << 52n)) << BigInt(exponent) : fraction << 1n;
  return x < 0 ? -raw : raw;
}
type Exact = readonly [bigint,bigint];
const min = (a:bigint,b:bigint) => a < b ? a : b;
const max = (a:bigint,b:bigint) => a > b ? a : b;

/** Independent universal proof on one Cartesian leaf. Affine gap and length;
 * products are multi-affine. Enclosing their extrema separately is safe even
 * when a shared rail coordinate occurs with opposite signs in the two laws. */
export function auditM053Cell(f:M053Fixture, box:ShadeBox, failure:string|null) {
  validateM053(f);
  const [u,l] = box;
  band(u,...f.upperM); band(l,...f.lowerM);
  const H = q(1.2) * 2n + q(.2);
  const gap = [q(u[0])-q(l[1]),q(u[1])-q(l[0])] as const;
  ok(gap[1] <= q(f.chartEndM));
  const ext = [H-q(u[1])-q(l[1])-q(f.freeM[1]), H-q(u[0])-q(l[0])-q(f.freeM[0])] as const;
  const force = (x:Exact,k:Band):Exact => [
    x[0]*q(k[x[0]<0n ? 1 : 0])*S, x[1]*q(k[x[1]<0n ? 0 : 1])*S,
  ];
  const spring = force(ext,f.springNPerM);
  const tension = [max(0n,spring[0]),max(0n,spring[1])] as const;
  const web = force([gap[0]-q(f.relaxedGapM),gap[1]-q(f.relaxedGapM)],f.pleatNPerM);
  const N = (x:number) => q(x)*S*S;
  const margins: Record<string,Exact> = {
    "Spring cord: tension minimum N": spring,
    "Spring cord: tension cap N": [N(f.workingN[1])-tension[1],N(f.workingN[1])-tension[0]],
    "working preload N": [tension[0]-N(f.workingN[0]),tension[1]-N(f.workingN[0])],
    "packed gap m": [gap[0]-q(f.packedGapM),gap[1]-q(f.packedGapM)],
    "deployed gap m": [q(f.maxGapM)-gap[1],q(f.maxGapM)-gap[0]],
  };
  for (const [name,r] of [["upper",f.upper],["lower",f.lower]] as const) {
    const contact = q(r.interferenceM);
    const capacity = (i:0|1) => max(0n,contact)*q(r.padRateNPerM[i])*q(r.mu[i]);
    const reaction = (i:0|1) => N(r.weightN[i])+N(f.webWeightN[i])/2n +
      (name === "upper" ? web[i] : -web[1-i]!) - tension[1-i]!;
    margins[name+" pad contact m"] = [contact,contact];
    margins[name+" down-slip reserve N"] = [capacity(0)-reaction(1),capacity(1)-reaction(0)];
    margins[name+" up-slip reserve N"] = [capacity(0)+reaction(0),capacity(1)+reaction(1)];
  }
  const strict = (id:string) => id.endsWith("contact m") || id === "Spring cord: tension minimum N";
  if (failure !== null) {
    const v = margins[failure];
    ok(v && (strict(failure) ? v[1] <= 0n : v[1] < 0n));
  } else {
    for (const [id,v] of Object.entries(margins)) ok(min(...v) >= (strict(id) ? 1n : 0n));
  }
}
