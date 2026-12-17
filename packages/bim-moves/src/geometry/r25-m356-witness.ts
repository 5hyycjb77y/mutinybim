// SPDX-License-Identifier: Apache-2.0
/**
 * The Tidal Ring · M356. Zero-import question binder and second balance.
 * Two independent reads are mandatory: this module, then the zero-import
 * mutiny.spatial/3 reader for interval Jacobians, inclusion and G4/G5.
 *
 * Quasi-static Ritz ring, co-rotating coordinates x = cos(2θ). Units mm,N.
 * u=a+b x is free: neither coordinate, nor the support edge, is prescribed.
 * Mean hoop extension h=a+b²/R includes the small-slope length correction
 * mean(u'²)/(2R); this is a declared energy, not exact shell kinematics.
 * V=kh h²/2+kb b²/2+ks z²/2−F z + kt [c]+²
 *     + kg/2 ∫[-1,1] [p(x)−u(x)]+² dx.
 * Two opposed equivalent flank pads have normal closure
 * c=(3(u(1)−gap)+4z)/5. z is the tangential compliance coordinate at
 * pitch radius R; F=torque/R. Opposite forces cancel translation but their
 * torques add. The co-indexed return spring ks takes the remaining torque.
 *
 * Cam: exact polar ellipse R±w, plus radial shim δ (not perimeter fit).
 * p=(R²−w²)/sqrt(R²+w²−2Rw x)−R+δ. Foundation stiffness kg is specified
 * per dx for the whole rim, NOT per radian. Let e=w/R and 1−e s =
 * sqrt(1+e²−2e x), so x=s+e(1−s²)/2, dx=(1−es)ds. No truncated ellipse:
 * (p−u)dx = H(s)ds with H=w(s−e)+(1−es)(δ−a−bx).
 * Since min p'(x)=w(1−e)/(1+e)² > b (checked), the unique zero t of H
 * in (−1,1) proves strict separation below t and strict pressure above.
 * Integrate H and xH analytically, not by sampling. Their endpoint terms
 * vanish when varying the free boundary. At h>0 stationarity implies the
 * unique global minimum: after subtracting the tangent plane the hoop term
 * contributes kh·(Δh²/2+h·Δb²/R), and the remaining terms are convex
 * with strict positive bending and shaft stiffness. No chosen seed can
 * select a different physical solution. No real cup or flank rating.
 */
export type RingBand = readonly [number, number];
export interface RingData {
  waveMm: number; shimMm: number; gapMm: number; limitN: number;
  torqueNmm: RingBand;
  hoopNmm: RingBand; bendingNmm: RingBand; supportNmm: RingBand;
  toothNmm: RingBand; shaftNmm: RingBand;
}
export interface RingAnswer {
  status: "met" | "short" | "not proven";
  stop: string | null;
  load: null | {
    meanMm: RingBand; ovalMm: RingBand; supportCos2: RingBand;
    flank: "loaded" | "free"; normalEachN: RingBand; shaftMm: RingBand;
    minorGapMm: RingBand; padCompressionMm: RingBand; supportResultantN: RingBand;
  };
}
type B = RingBand;
type E = number | { x: number } | { lash: number } |
  { op: "+" | "-" | "*" | "/"; a: E; b: E };
const plus = (a: E, b: E): E => ({ op: "+", a, b });
const sub = (a: E, b: E): E => ({ op: "-", a, b });
const mul = (a: E, b: E): E => ({ op: "*", a, b });
const div = (a: E, b: E): E => ({ op: "/", a, b });
const R = 16;
const inRange = (x: number, l: number, h: number) => Number.isFinite(x) && x >= l && x <= h;
const pair = (x: B) => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) &&
  Number.isFinite(x[1]) && x[0] <= x[1];
const band = (a: B, l: number, h: number) => pair(a) && a[0] >= l && a[1] <= h;
export function validRing(f: RingData) {
  return Object.keys(f).sort().join(" ") === "bendingNmm gapMm hoopNmm limitN shaftNmm shimMm supportNmm toothNmm torqueNmm waveMm" &&
    inRange(f.waveMm, 0.1, 0.5) && inRange(f.shimMm, -0.1, 0.1) &&
    inRange(f.gapMm, 0, 0.5) && inRange(f.limitN, 0, 30) &&
    band(f.hoopNmm, 100, 5000) && band(f.bendingNmm, 1, 500) &&
    band(f.supportNmm, 1, 1000) && band(f.toothNmm, 1, 500) &&
    band(f.shaftNmm, 1, 500) && band(f.torqueNmm, 1, 200);
}
/** Compose the four balances and the nominal index. Elastic coordinates are
 * mm-valued scalar unknowns, never metre-valued spatial translations. */
export function ringQuestion(f: RingData, loaded: boolean, seed: readonly B[]) {
  if (!validRing(f)) throw Error("Unsupported ring fixture");
  const a = { x: 0 }, b = { x: 1 }, t = { x: 2 }, z = { x: 3 }, index = { x: 4 };
  const [kh, kb, kg, kt, ks, torque] = [{ lash: 0 }, { lash: 1 }, { lash: 2 }, { lash: 3 }, { lash: 4 }, { lash: 5 }] as const;
  const w = f.waveMm, e = div(w, R), half = div(e, 2);
  const base = sub(sub(f.shimMm, a), mul(b, half));
  const H = [sub(base, mul(w, e)), sub(sub(w, b), mul(e, base)),
    mul(3, mul(half, b)), mul(-1, mul(e, mul(half, b)))];
  const edge = plus(H[0]!, mul(t, plus(H[1]!, mul(t, plus(H[2]!, mul(t, H[3]!))))));
  function moment(k: number) {
    let sum: E = 0;
    for (const [i, c] of H.entries()) {
      const n = i + k + 1;
      let power: E = t;
      for (let j = 1; j < n; j++) power = mul(power, t);
      sum = plus(sum, div(mul(c, sub(1, power)), n));
    }
    return mul(kg, sum);
  }
  const q0 = moment(0), q1 = plus(moment(1), mul(half, sub(q0, moment(2))));
  const hoop = plus(a, div(mul(b, b), R)), pull = mul(kh, hoop);
  const closure = div(plus(mul(3, sub(plus(a, b), f.gapMm)), mul(4, z)), 5);
  const normal = loaded ? mul(kt, closure) : 0;
  const radial = div(mul(6, normal), 5);
  const balances = [
    sub(plus(pull, radial), q0),
    sub(plus(plus(mul(kb, b), div(mul(mul(2, b), pull), R)), radial), q1),
    edge, sub(plus(mul(ks, z), div(mul(8, normal), 5)), div(torque, R)),
  ];
  const positive = (id: string, value: E) => ({ id, value, relation: ">" as const, limit: 0 });
  return {
    motion: { kind: "box" },
    graph: {
      drivers: [{ id: "generator deg", range: [0, 360] }],
      joints: [
        { id: "cam", parent: -1, kind: "R", at: [0, 0, 0], axis: 2, q: [{ d: 0 }] },
        { id: "64:66 reference only", parent: -1, kind: "R", at: [0, 0, 0], axis: 2, q: [index] },
      ],
      constraints: [
        ...balances.map(value => ({ kind: "zero" as const, value })),
        { kind: "gear", input: { d: 0 }, output: index, factor: -1 / 32 },
      ],
      seed, lash: [f.hoopNmm, f.bendingNmm, f.supportNmm, f.toothNmm, f.shaftNmm, f.torqueNmm],
      rows: [], bodies: [], pairs: [], excludeAdjacent: false, maxDepth: 0, maxLeaves: 1,
      guards: [
        positive("extension", hoop), positive("oval", b),
        positive("separated minor arc", plus(1, t)), positive("support arc", sub(1, t)),
        positive("single boundary", sub(mul(w, sub(1, e)), mul(b, mul(plus(1, e), plus(1, e))))),
        positive("tooth branch", loaded ? closure : mul(-1, closure)),
      ],
      hooks: { inflate: [], require: [
        positive("mesh unloaded", normal),
        { id: "tooth overload", value: normal, relation: "<=", limit: f.limitN },
      ] },
    },
  } as const;
}

/** Independent physical reductions from the enclosing box, not the search
 * estimate. The native reader must additionally certify existence inside it. */
const up = (x: number) => x + (Math.abs(x) * Number.EPSILON + Number.MIN_VALUE);
const out = (a: number, b: number): B => [-up(-a), up(b)];
const point = (x: number): B => [x, x];
const add = (x: B, y: B): B => out(x[0] + y[0], x[1] + y[1]);
const minus = (x: B, y: B): B => out(x[0] - y[1], x[1] - y[0]);
function product(x: B, y: B): B {
  const q = [x[0]*y[0], x[1]*y[0], x[0]*y[1], x[1]*y[1]];
  return out(Math.min(...q), Math.max(...q));
}
const scale = (n: number, x: B) => product(point(n), x);
function meet(a: B, b: B): B {
  const c: B = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
  if (!pair(c)) throw Error("inconsistent radial and tangential reactions");
  return c;
}
type Attempt = {
  request: { graph: { seed: readonly B[] } };
  proof: readonly ({ inclusion: { box: readonly B[] } | null } | { split: number })[];
  summary: { verdict: string; stop: string | null; failure: string | null };
};
export function ringAnswer(f: RingData, trials: readonly Attempt[]): RingAnswer {
  const failed = (stop: string): RingAnswer => ({ status: "not proven", stop, load: null });
  const picks = trials.filter(w => w.summary.verdict !== "not_proven");
  if (picks.length !== 1) {
    if (picks.length) throw Error("incompatible support sets");
    return failed(trials.map((w,i) => (i ? "free: " : "loaded: ") + w.summary.stop).join("; "));
  }
  const g = picks[0]!, loaded = g === trials[0];
  const leaf = g.proof[0]!;
  if (!("inclusion" in leaf) || !leaf.inclusion) throw Error("missing equilibrium");
  const box = leaf.inclusion.box;
  const a = box[0]!, b = box[1]!, t = box[2]!, z = box[3]!;
  const edge = add(t, scale(f.waveMm / (2*R), minus(point(1), product(t, t))));
  const u = add(a,b);
  const pad = minus(add(point(f.shimMm),point(f.waveMm)),u);
  const gap = minus(minus(a,b),minus(point(f.shimMm),point(f.waveMm)));
  const hoop = product(f.hoopNmm, add(a, scale(1/R,product(b,b))));
  const closure5 = add(scale(3, minus(u, point(f.gapMm))), scale(4,z));
  const shaft = minus(scale(1/R,f.torqueNmm), product(f.shaftNmm,z));
  const normal = meet(loaded ? product(product(f.toothNmm,closure5),out(1/5,1/5)) : point(0), scale(5/8,shaft));
  const support = add(hoop,product(out(6/5,6/5),normal));
  if (!(pad[0] > 0 && gap[0] > 0 && hoop[0] > 0 && edge[0] > -1 && edge[1] < 1 &&
    (loaded ? closure5[0] > 0 && normal[0] > 0 : closure5[1] < 0)))
    return failed("strict sign not isolated on outer inclusion");
  if (loaded && !(normal[0] > f.limitN || normal[1] <= f.limitN))
    return failed("reaction spans limit on outer inclusion");
  const stop = !loaded ? "mesh unloaded" : normal[0] > f.limitN ? "tooth overload" : null;
  if (g.summary.failure !== stop || g.summary.verdict !== (stop ? "blocked" : "clear"))
    throw Error("inconsistent load check");
  return { status: stop ? "short" : "met", stop,
    load: { meanMm: a, ovalMm: b, supportCos2: edge, flank: loaded ? "loaded" : "free",
      normalEachN: normal, shaftMm: z, minorGapMm: gap, padCompressionMm: pad, supportResultantN: support } };
}
function same(a: unknown, b: unknown): boolean {
  if (typeof a === "number") return Number.isFinite(a) && a === b;
  if (!a || typeof a !== "object") return a !== undefined && a === b;
  if (!b || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && (a.length !== (b as unknown[]).length || Object.keys(a).length !== a.length)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(i => Object.hasOwn(b,i) &&
    same((a as Record<string,unknown>)[i],(b as Record<string,unknown>)[i]));
}
/** Never accept this binding alone; readRing also runs readGraph on each tree. */
export function ringBinding(raw: unknown, expected?: RingData): boolean {
  try {
    const w = raw as { fixture: RingData; trials: Attempt[]; answer: RingAnswer; model: string };
    if (Object.keys(w).sort().join(" ") !== "answer fixture model trials" || w.model !== "r25-m356/1" ||
      !validRing(w.fixture) || (expected && !same(w.fixture,expected)) ||
      !Array.isArray(w.trials) || w.trials.length !== 2) return false;
    for (const [i,g] of w.trials.entries()) {
      const seed = g.request.graph.seed;
      if (seed.length !== 5 || !same(g.request,ringQuestion(w.fixture,i === 0,seed))) return false;
      if (g.proof.length !== 1 || !("inclusion" in g.proof[0]!)) return false;
      const cert = g.proof[0].inclusion;
      if (cert && !same(cert.box,seed)) return false;
    }
    return same(w.answer,ringAnswer(w.fixture,w.trials));
  } catch { return false; }
}
