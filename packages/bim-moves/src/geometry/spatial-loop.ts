// SPDX-License-Identifier: Apache-2.0
/**
 * Five spatial loop closures. Each question is about one measured travel window
 * (both stops inclusive) on ONE assembly, with ideal rigid parts, ball centres,
 * zero backlash and no body collision, force, material or joint-cone claim.
 *
 *   M333 Sarrus. Two orthogonal 3R chains of equal arms with opposite second
 *   reaches cancel their horizontal displacement. Each chain's three parallel
 *   hinge axes constrain the deck rotation to its own axis, hence the common
 *   deck cannot rotate. The common translation is vertical. On the outward
 *   elbow branch 0 < θ < 90°, H=2a sin θ is one-to-one, so both packs close
 *   at the same θ. Either singular end refuses the whole request.
 *
 *   M184 Miura vertex, four panels. Lattice edges u=(W,±V,0), v=(0,L,±H)
 *   alternate with column and row respectively. Opposite paths to the fourth
 *   corner coincide by addition. W²+V²=b², L²+H²=a², u·v=±ab cos α fix the
 *   rigid facets on nonparallel creases. Positive W,L and H=a sin α sin θ
 *   select the folded branch. H is projection out of the facade plane.
 *
 *   M347 Rzeppa. The cage holds six ball centres on a pitch circle R in the
 *   bisecting plane z=0. For shafts (±sin h,0,cos h) with h=bend/2, the two
 *   oriented radial groove planes at phase φ both require (x cos h,y) to be
 *   a positive multiple of (cos φ,sin φ). Thus the phases agree (continuous
 *   lift, zero initial offset), and normalizing gives one centre per groove.
 *   The row bounds each ball's signed plunge on the input shaft. The opposite
 *   plunge is its negative. No claim about the actual cage drive or boot.
 *
 *   M249 Delta. The three forearm parallelograms hold the platform parallel.
 *   Subtract its radial anchor offsets from the three elbow centres. The tool
 *   point x must lie on three spheres centred there, all with radius rod.
 *   The angles increase downwards from the outward horizontal, in degrees.
 *
 *   M250 Stewart. Unknowns t and r represent translation and the rotation of
 *   the quaternion (1,r)/sqrt(1+r·r), excluding half turns. For upper anchor a,
 *   lower anchor b, v=t−b, and leg length d, multiply |v+Ra|²−d² by 1+r·r.
 *   Orthogonality of R cancels the rotated square, leaving exactly
 *     F = (|v+a|²−d²)(1+r·r) + 4 v·[r×(a+r×a)].
 *
 * For the parallel robots a parametric Krawczyk inclusion on the ENTIRE box
 * of independent actuators D pins one assembly X. A checked ||I−YJ||∞ < 1
 * and K ⊂ int X give a strict contraction of x−YF(x,d) into X for every d,
 * hence nonsingular Y, existence, uniqueness in X and one continuous branch.
 * Subdivision for the reading only tightens this same branch. If the initial
 * box fails we never patch together potentially disjoint assembly modes.
 * Reference: R. Krawczyk (1969), Numerische Mathematik 13, 392–398.
 */
import { add, inside, mid, mul, neg, ONE, pt, recip, scale, sqr, sqrtI, sub, ZERO, type I } from "./interval";
import {
  sealSpatialLoop, spatialLoopShape, type SpatialLoopCell, type SpatialLoopModel, type SpatialLoopMove,
  type SpatialLoopRecord, type SpatialLoopRow, type SpatialLoopWitness,
} from "./spatial-loop-witness";
export type { SpatialLoopCell, SpatialLoopModel, SpatialLoopMove, SpatialLoopRecord, SpatialLoopRow, SpatialLoopWitness };

type Box = readonly I[];
type Parallel = Extract<SpatialLoopModel, { assembly: Box }>;
type Analytic = Exclude<SpatialLoopModel, Parallel>;
type Halt = SpatialLoopRecord["travel"]["halt"];
type Matrix = readonly (readonly number[])[];
export interface SpatialLoopAnswer {
  readonly verdict: SpatialLoopRecord["obstacles"]["verdict"];
  readonly stop: SpatialLoopRecord["obstacles"]["stop"];
  readonly requested: Box;
  readonly verified: Box | null;
  readonly row: SpatialLoopRow;
  readonly witness: SpatialLoopWitness;
}

// In degrees the quarter-turn boundaries are exact integers. Reduce before
// conversion to radians. For |x| ≤ 0.8, the sin and cos tails after degree
// 21 and 20 are bounded by 0.8^22/22! < 1e-22 (alternating series).
const rad = mul([3.141592653589793, 3.1415926535897936], recip(pt(180)));
function endpoint(deg: number): [I, I] {
  const k = Math.round(deg / 90);
  const x = mul(sub(pt(deg), pt(90 * k)), rad), x2 = sqr(x);
  let s = ONE, c = ONE;
  for (let i = 20; i >= 2; i -= 2) {
    s = sub(ONE, mul(mul(x2, s), recip(pt(i * (i + 1)))));
    c = sub(ONE, mul(mul(x2, c), recip(pt(i * (i - 1)))));
  }
  const err: I = [-1e-22, 1e-22];
  s = add(mul(x, s), err); c = add(c, err);
  switch ((k % 4 + 4) % 4) {
    case 0: return [s, c];
    case 1: return [c, neg(s)];
    case 2: return [neg(s), neg(c)];
    default: return [neg(c), s];
  }
}
const hull = (a: I, b: I): I => [Math.max(-1, Math.min(a[0], b[0])), Math.min(1, Math.max(a[1], b[1]))];
function trig(t: I): [I, I] {
  const a = endpoint(t[0]), b = endpoint(t[1]);
  let s = hull(a[0], b[0]), c = hull(a[1], b[1]);
  for (let k = Math.floor(t[0] / 90) - 1; k <= Math.ceil(t[1] / 90) + 1; k++) {
    if (90 * k < t[0] || 90 * k > t[1]) continue;
    const sign = k % 4 === 0 || ((k % 4 + 4) % 4) === 1 ? 1 : -1;
    if (k % 2) s = hull(s, pt(sign));
    else c = hull(c, pt(sign));
  }
  return [s, c];
}

function analytic(m: Analytic, angle: I): I[] {
  switch (m.kind) {
    case "sarrus": {
      const [s, c] = trig(angle);
      return [scale(m.arm, c), scale(2 * m.arm, s)];
    }
    case "origami": {
      const [sa, ca] = trig(pt(m.sector)), [s, c] = trig(angle);
      const h = mul(sa, s), l = sqrtI(sub(ONE, sqr(h)));
      const b = scale(m.edge, recip(l));
      return [mul(b, mul(sa, c)), mul(b, ca), scale(m.panel, l), scale(m.panel, h)];
    }
    case "rzeppa": {
      const [sh, ch] = trig(scale(0.5, pt(m.bend)));
      const balls: I[] = [];
      for (let i = 0; i < 6; i++) {
        const [s, c] = trig(add(angle, pt(60 * i)));
        const f = scale(m.radius, recip(sqrtI(sub(ONE, sqr(mul(sh, s))))));
        const x = mul(f, c);
        balls.push(x, mul(mul(f, ch), s), mul(sh, x));
      }
      return balls;
    }
  }
}

const dot = (a: Box, b: Box) => a.map((v, i) => mul(v, b[i]!)).reduce(add);
const cross = (a: Box, b: Box) => [0, 1, 2].map((i) => {
  const j = (i + 1) % 3, k = (i + 2) % 3;
  return sub(mul(a[j]!, b[k]!), mul(a[k]!, b[j]!));
});
const plus = (a: Box, b: Box) => a.map((v, i) => add(v, b[i]!));
const norm2 = (a: Box) => a.map(sqr).reduce(add);
const axes = [[ONE, ZERO, ZERO], [ZERO, ONE, ZERO], [ZERO, ZERO, ONE]];
const radii = [axes[0]!, [pt(-0.5), scale(0.5, sqrtI(pt(3)))], [pt(-0.5), scale(-0.5, sqrtI(pt(3)))]];

/** Squared length residual and its analytic Jacobian in the pose coordinates. */
function equations(m: Parallel, x: Box, d: Box) {
  if (m.kind === "delta") {
    return d.map((q, i) => {
      const [s, c] = trig(q), u = radii[i]!, radius = add(pt(m.offset), scale(m.crank, c));
      const delta = [sub(x[0]!, mul(radius, u[0]!)), sub(x[1]!, mul(radius, u[1]!)), add(x[2]!, scale(m.crank, s))];
      return { f: sub(norm2(delta), sqr(pt(m.rod))), j: delta.map((v) => scale(2, v)) };
    });
  }
  const r = x.slice(3), den = add(ONE, norm2(r));
  return m.base.map((b, i) => {
    const a = m.top[i]!.map(pt), v = b.map((q, k) => sub(x[k]!, pt(q)));
    const t = plus(a, cross(r, a)), z = cross(r, t), u = plus(v, a);
    const e = sub(norm2(u), sqr(d[i]!));
    const translation = u.map((p, k) => add(mul(scale(2, p), den), scale(4, z[k]!)));
    const rotation = axes.map((axis, k) => {
      const dz = plus(cross(axis, t), cross(r, cross(axis, a)));
      return add(mul(scale(2, r[k]!), e), scale(4, dot(v, dz)));
    });
    return { f: add(mul(e, den), scale(4, dot(v, z))), j: [...translation, ...rotation] };
  });
}

/** Float Gauss–Jordan only proposes Y. Even roundoff in a pivot choice is harmless. */
function precondition(m: Parallel, d: Box): Matrix | null {
  const n = d.length;
  const a = equations(m, m.assembly.map((v) => pt(mid(v))), d.map((v) => pt(mid(v))))
    .map(({ j }, i) => [...j.map(mid), ...j.map((_, k) => Number(k === i))]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j]![i]!) > Math.abs(a[pivot]![i]!)) pivot = j;
    const div = a[pivot]![i]!;
    if (!Number.isFinite(div) || div === 0) return null;
    [a[i], a[pivot]] = [a[pivot]!, a[i]!];
    a[i] = a[i]!.map((v) => v / div);
    for (let k = 0; k < n; k++) if (k !== i) {
      const f = a[k]![i]!;
      a[k] = a[k]!.map((v, l) => v - f * a[i]![l]!);
    }
  }
  return a.every((row) => row.every(Number.isFinite)) ? a.map((row) => row.slice(n)) : null;
}

/** Stored hull only. The reader can reject a proof if its own bounds are
 * wider, but cannot use this extra room to establish a positive answer. */
const pad = ([lo, hi]: I): I => [lo - 1e-10 * Math.max(1, Math.abs(lo)), hi + 1e-10 * Math.max(1, Math.abs(hi))];
function krawczyk(m: Parallel, d: Box, y: Matrix) {
  const x = m.assembly, center = x.map((v) => pt(mid(v)));
  const f = equations(m, center, d).map((r) => r.f);
  const j = equations(m, x, d).map((r) => r.j);
  let contracts = true;
  const pose = y.map((row, i) => {
    const yi = row.map(pt);
    const rem = x.map((_, k) => sub(i === k ? ONE : ZERO, dot(yi, j.map((r) => r[k]!))));
    const norm = rem.map(([a, b]) => pt(Math.max(Math.abs(a), Math.abs(b)))).reduce(add);
    let k = sub(center[i]!, dot(yi, f));
    for (const [l, v] of rem.entries()) k = add(k, mul(v, sub(x[l]!, center[l]!)));
    if (!(norm[1] < 1 - 1e-10 && inside(pad(k), x[i]!))) contracts = false;
    return k;
  });
  return { pose, contracts };
}

function gate(m: SpatialLoopModel, d: Box): Halt {
  const length = (v: number) => 0 < v && v <= 1e4;
  const coord = (v: number) => Math.abs(v) <= 1e4;
  if (m.kind !== "stewart" && d.some((r) => r[0] < -720 || r[1] > 720)) return "outside-domain";
  if ("assembly" in m && !m.assembly.every((r) => r[0] < r[1] && r.every(coord))) return "outside-domain";
  switch (m.kind) {
    case "stewart":
      return d.every((r) => r.every(length)) && [...m.top, ...m.base].every((p) => p.every(coord)) ? null : "outside-domain";
    case "delta":
      return coord(m.offset) && length(m.crank) && length(m.rod) ? null : "outside-domain";
    case "rzeppa":
      return length(m.radius) && m.bend >= 0 && m.bend <= 120 ? null : "outside-domain";
    case "sarrus":
      if (!length(m.arm)) return "outside-domain";
      break;
    case "origami":
      if (!length(m.panel) || !length(m.edge) || m.sector < 5 || m.sector > 85) return "outside-domain";
      break;
  }
  return d[0]![0] <= 0 || d[0]![1] >= 90 ? "singular-branch" : null;
}

const quantity = { sarrus: "height", origami: "fold-depth", rzeppa: "ball-plunge", delta: "platform-z", stewart: "platform-z" } as const;

/** Prove one declared coordinate band throughout a box. "verified" describes
 * kinematic closure ONLY. The row says separately whether the limits hold.
 * A malformed wire shape is an error. Out-of-domain geometry and unresolved
 * assembly/limit checks return witnessed, named not-proven answers. */
export function checkSpatialLoop(move: SpatialLoopMove): SpatialLoopAnswer {
  if (!spatialLoopShape(move)) throw new TypeError("Expected a spatial loop model, ordered driver and limit bands and integer depth 0–8.");
  const { model, drivers, limits, depth } = move;
  let halt = gate(model, drivers);
  let Y: Matrix | null = null;
  let root: Box | undefined;
  if (!halt && "assembly" in model) {
    const proposal = precondition(model, drivers);
    const trial = proposal && krawczyk(model, drivers, proposal);
    if (trial?.contracts) { Y = proposal; root = trial.pose; }
    else halt = "assembly-not-certified";
  }

  const cells: SpatialLoopCell[] = [];
  const failed: Box[] = [];
  let uncertain = false;
  function pave(box: Box, level: number, known?: Box): void {
    const raw = known ?? ("assembly" in model ? krawczyk(model, box, Y!).pose : analytic(model, box[0]!));
    const pose = raw.map(pad);
    const values = model.kind === "rzeppa" ? pose.filter((_, i) => i % 3 === 2)
      : [pose[model.kind === "sarrus" ? 1 : model.kind === "origami" ? 3 : 2]!];
    const bad = values.some(([lo, hi]) => hi < limits[0] || lo > limits[1]);
    const good = values.every(([lo, hi]) => lo >= limits[0] && hi <= limits[1]);
    if (!bad && !good && level < depth) {
      const axis = level % box.length, span = box[axis]!, cut = mid(span);
      if (span[0] < cut && cut < span[1]) {
        for (const range of [[span[0], cut], [cut, span[1]]] as const) {
          const subbox = box.slice();
          subbox[axis] = range;
          pave(subbox, level + 1);
        }
        return;
      }
    }
    cells.push({ box, pose });
    if (bad) failed.push(box);
    else if (!good) uncertain = true;
  }
  if (halt === null) pave(drivers, 0, root);
  const verified = halt ? null : drivers;
  const at = failed[0] ?? null;
  const row: SpatialLoopRow = {
    quantity: quantity[model.kind], unit: "m", limits, at,
    status: at ? "short" : halt || uncertain ? "not_proven" : "met",
  };
  const verdict = at ? "blocked" : row.status === "met" ? "clear" : "not_proven";
  const stop = halt ?? (at ? "limit-violated" : uncertain ? "limit-unresolved" : null);
  const witness = sealSpatialLoop({
    schema: "mutiny.spatial/2", kind: "spatial-loop",
    assumes: ["rigid-ideal-joints", "specified-assembly-only", "reading-limits-only"],
    travel: { model, drivers, depth, verified, halt, Y, cells },
    obstacles: { row, verdict, stop },
  });
  return { verdict, stop, requested: drivers, verified, row, witness };
}

/** Small synthetic questions with independent driver boxes. No equality
 * between actuator settings is assumed, even for the symmetric Delta. */
export function spatialLoopFixture(kind: SpatialLoopModel["kind"]): SpatialLoopMove {
  switch (kind) {
    case "sarrus":
      return { model: { kind, arm: 0.5 }, drivers: [[30, 60]], limits: [0.4, 0.95], depth: 6 };
    case "origami":
      return { model: { kind, panel: 0.6, edge: 0.8, sector: 60 }, drivers: [[15, 70]], limits: [0.1, 0.5], depth: 6 };
    case "rzeppa":
      return { model: { kind, radius: 0.05, bend: 40 }, drivers: [[0, 360]], limits: [-0.02, 0.02], depth: 7 };
    case "delta":
      return {
        model: { kind, offset: 0.4, crank: 0.35, rod: 1.25, assembly: [[-0.04, 0.04], [-0.04, 0.04], [-1.04, -0.96]] },
        drivers: [[-1, 1], [-1, 1], [-1, 1]], limits: [-1.02, -0.98], depth: 4,
      };
    case "stewart":
      return {
        model: {
          kind,
          // At the reference pose three legs are vertical. Three nonconcurrent
          // inclined legs determine x, y and yaw. All six upper anchors are distinct.
          base: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [-0.75, -1, 0], [-1, -0.75, 0], [1, -0.25, 0]],
          top: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0], [-1, 0, 0], [1, -1, 0]],
          assembly: [[-0.003, 0.003], [-0.003, 0.003], [0.997, 1.003], [-0.003, 0.003], [-0.003, 0.003], [-0.003, 0.003]],
        },
        drivers: [[0.9999, 1.0001], [0.9999, 1.0001], [0.9999, 1.0001], [1.2499, 1.2501], [1.2499, 1.2501], [1.2499, 1.2501]],
        limits: [0.999, 1.001], depth: 6,
      };
  }
}
