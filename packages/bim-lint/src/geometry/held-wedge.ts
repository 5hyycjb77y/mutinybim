// SPDX-License-Identifier: Apache-2.0
/**
 * A synthetic quasistatic friction-cone benchmark, not a clutch or safety-gear rating.
 * OpenStax University Physics Vol. 1 §6.2, "Friction and the Inclined Plane":
 * https://openstax.org/books/university-physics-volume-1/pages/6-2-friction
 *
 * One rigid, non-tipping slider, one planar contact and constant gravity. Weight W
 * acts vertically; an additional demand D and a commanded pull P both act parallel
 * to the plane, downhill. No other contacts, impact, rolling loss, deformation,
 * drive limits or post-breakaway motion. P is absent from both hold checks.
 * With N = W cos(a), static resistance <= mu N:
 *   self-lock:    mu - tan(a) >= 0   (weight only),
 *   holds-load:   W(mu cos(a) - sin(a)) - D >= 0,
 *   releases:     P + D - W(mu cos(a) - sin(a)) > 0 (strict static breakaway).
 *
 * Over the authored Cartesian box, all three margins are monotone in a and mu
 * (cos positive, sin nonnegative); for fixed a, mu they are affine separately in
 * W, D and P. Their exact extrema therefore occur at corners. Checked intervals
 * contain both extrema over ALL specimens; a short carries an actual corner.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, out, pt, recip, sub, type I } from "./interval";
import { SPATIAL_SCHEMA } from "./spatial-schema";

export interface HeldWedgeInput {
  readonly angleRad: I;
  readonly mu: I;
  readonly weightN: I;
  readonly downhillLoadN: I;
  readonly releasePullN: I;
}
const axes = ["angleRad", "mu", "weightN", "downhillLoadN", "releasePullN"] as const;
const specs = [
  { id: "self-lock", relation: ">=", unit: "ratio" },
  { id: "holds-load", relation: ">=", unit: "N" },
  { id: "releases", relation: ">", unit: "N" },
] as const;
type Grade = "met" | "short" | "not_proven";
type Specimen = readonly [number, number, number, number, number];
interface Row {
  readonly id: (typeof specs)[number]["id"];
  readonly relation: ">=" | ">";
  readonly unit: "ratio" | "N";
  readonly status: Grade;
  readonly limit: 0;
  readonly stored: I | null;
  readonly witness: { readonly specimen: Specimen; readonly stored: I } | null;
}
export const heldWedgeAssumptions = [
  "Rigid non-tipping slider with one planar Coulomb static contact.",
  "Independent specimen bands; the complete Cartesian box is checked.",
  "Demand and commanded pull act downhill tangent to the plane; pull is absent during hold.",
  "Release means onset of sliding only, not travel or dynamic braking.",
] as const;
type Stop = "done" | "unsupported-domain" | "margin-unresolved";
type Verdict = "met" | "short" | "not_proven";
function digest(o: unknown): string { return `sha256:${sha256HexOf(canonicalJson(o))}`; }

function band(a: unknown): a is I {
  return Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) && a[0] <= a[1];
}
function supported(i: HeldWedgeInput): boolean {
  return i.angleRad[0] >= 0 && i.angleRad[1] <= 0.5
    && i.mu[0] >= 0 && i.mu[0] < i.mu[1] && i.mu[1] <= 4
    && i.weightN[0] > 0 && i.weightN[1] <= 1e8
    && i.downhillLoadN[0] >= 0 && i.downhillLoadN[1] <= 1e8
    && i.releasePullN[0] >= 0 && i.releasePullN[1] <= 1e8;
}

/** Portable radians series. Each first omitted term bounds the alternating
 * remainder on [0,.5]; both term recurrence and final additions round outward.
 */
function sineCosine(x: number): readonly [I, I] {
  if (x === 0) return [pt(0), pt(1)];
  const xx = mul(pt(x), pt(x));
  const series = (parity: 0 | 1): I => {
    let t = pt(parity ? x : 1), sum = t;
    for (let k = 1; k <= 5; k++) {
      const n = 2 * k + parity;
      t = mul(mul(t, xx), recip(pt(n * (n - 1))));
      if (k < 5) sum = k % 2 ? sub(sum, t) : add(sum, t);
    }
    return sub(sum, [0, Math.max(0, t[1])]);
  };
  return [series(1), series(0)];
}
function margins([a, mu, w, demand, pull]: Specimen): readonly [I, I, I] {
  const [s, c] = sineCosine(a);
  const friction = mul(pt(mu), c);
  const hold = sub(mul(pt(w), sub(friction, s)), pt(demand));
  return [sub(pt(mu), mul(s, recip(c))), hold, sub(pt(pull), hold)];
}
const met = (r: ">=" | ">", a: I) => r === ">=" ? a[0] >= 0 : a[0] > 0;
const short = (r: ">=" | ">", a: I) => r === ">=" ? a[1] < 0 : a[1] <= 0;

export function solveHeldWedge(input: HeldWedgeInput) {
  if (!input || !axes.every((k) => band(input[k]))) throw new TypeError("Held wedge requires five finite, ordered bands.");
  // Copy the authored bands: neither fixture mutation nor metadata may alter a signed receipt.
  const travel = Object.fromEntries(axes.map((k) => [k, [...input[k]]])) as unknown as HeldWedgeInput;
  const requested = travel.angleRad;
  const inRange = supported(travel);
  const samples = inRange ? Array.from({ length: 32 }, (_, mask) => {
    const specimen = axes.map((axis, i) => travel[axis][(mask >> i) & 1]!) as unknown as Specimen;
    return { specimen, margins: margins(specimen) };
  }) : [];
  const rows: Row[] = specs.map((spec, i) => {
    if (!inRange) return { ...spec, limit: 0, status: "not_proven", stored: null, witness: null };
    const all = samples.map((s) => s.margins[i]!);
    const bounds: I = [Math.min(...all.map((x) => x[0])), Math.max(...all.map((x) => x[1]))];
    // Decimal display/code can round, but proof comparisons never use those rounded values.
    if (met(spec.relation, bounds)) return { ...spec, limit: 0, status: "met", stored: bounds, witness: null };
    const j = all.findIndex((a) => short(spec.relation, a));
    if (j === -1) return { ...spec, limit: 0, status: "not_proven", stored: bounds, witness: null };
    return { ...spec, limit: 0, status: "short", stored: bounds,
      witness: { specimen: samples[j]!.specimen, stored: out(all[j]![0], all[j]![1]) } };
  });
  const unresolved = rows.some((r) => r.status === "not_proven");
  const stop: Stop = !inRange ? "unsupported-domain" : unresolved ? "margin-unresolved" : "done";
  const verdict: Verdict = rows.some((r) => r.status === "short") ? "short" : unresolved ? "not_proven" : "met";
  const declared = {
    schema: SPATIAL_SCHEMA,
    kind: "held-wedge" as const,
    travelDigest: digest(travel),
    obstacleDigest: digest([]),
    // This is an atomic box, not a path. An unresolved grade leaves no verified prefix.
    requested, verified: inRange && !unresolved ? requested : null, verdict, stop,
    assumes: heldWedgeAssumptions,
    rows: rows.map(({ id, relation, unit, status, limit, witness }) =>
      ({ id, relation, unit, status, limit, witness: witness?.specimen ?? null })),
  };
  const stored = { ...declared, rows, travel, obstacles: [] as const };
  return { ...stored, digest: digest(declared), storedDigest: digest(stored) };
}
export type HeldWedgeWitness = ReturnType<typeof solveHeldWedge>;
