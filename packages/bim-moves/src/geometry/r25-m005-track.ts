// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { capturedTrackRows } from "./captured-track-loaded";
import { add, out, sub, pt, mul, recip, type I } from "./interval";

export interface RollerChart {
  rxMm: number; ryMm: number; entryMm: number; exitMm: number;
  insideMm: number; outsideMm: number; rollerRadiusMm: number; registrationMm: number; throatMm: number;
}
type Goal = "met" | "short" | "not proven";
const sha = (x: unknown) => "sha256:" + sha256HexOf(canonicalJson(x));
const keys = ["rxMm", "ryMm", "entryMm", "exitMm", "insideMm", "outsideMm", "rollerRadiusMm", "registrationMm", "throatMm"] as const;
const labels = ["regular-offset", "inside", "outside", "axle", "lip-overlap", "end-caps"];

/**
 * Equal-parameter points on adjoining pieces are IDENTIFIED, not intersecting
 * AABBs. q=-1..0: (0,entry*q); q=0..1: (a(1-cos), b sin), angle
 * 2 atan(q); q=1..2: (a+exit*(q-1),b). Parameter speed can jump, unit
 * tangent cannot. Offsets use the continuous right unit normal n=(ty,-tx).
 *
 * For any inward distance h below rho_min=min(a,b)^2/max(a,b), the
 * derivative of the offset curve in arclength is (1-h*kappa)T, including
 * both one-sided limits at each join. Its projection on n(s) is minimized
 * at s: T(t)·n(s) changes from nonpositive to nonnegative. So every point
 * of the inner wall is >= h from C(s); every outer wall point at t is
 * >= h from C(s) by the supporting normal at t. The argument includes
 * BOTH line tails, also for a disk straddling a join. Ordered noncrossing
 * offsets follow by the same projection argument. End planes lie another
 * 2R out on the tails. No straight-slot approximation of the bend.
 *
 * Circular keeper head is the roller; coaxial axle radius is the authored
 * binary64 value R/3. A bounded centre error e in the track plane costs
 * at most e on each side, cap and retaining lip (triangle inequality).
 * Retention means positive overlap at both local lip edges, not a strength
 * or bearing load calculation. Error is a registration tolerance, not lash
 * propagated into an assembly. Coordinates are mm; no native trig used.
 */
export function solveRollerChart(source: RollerChart) {
  const chart = structuredClone(source);
  const { rxMm: a, ryMm: b, insideMm: i, outsideMm: o, rollerRadiusMm: r, registrationMm: e, throatMm } = chart;
  const half = throatMm / 2, axle = r / 3;
  const valid = Object.keys(chart).length === keys.length && keys.every(k => Object.hasOwn(chart,k)
    && Number.isFinite(chart[k]) && chart[k] <= 1e6 && chart[k] >= (k === "registrationMm" ? 0 : 1e-4))
    && half < Math.min(i, o);
  const gaps: I[] = [];
  if (valid) {
    const lo = pt(Math.min(a, b)), hi = pt(Math.max(a, b));
    const inner = (w: number) => sub(sub(pt(w), pt(r)), pt(e));
    // Reuse the R24 section law for the coaxial axle and the two lips.
    // Radial symmetry lets us put the adverse registration at +e.
    const sec = capturedTrackRows({ halfWidthMm: half, pinRadiusMm: axle, headRadiusMm:r,
      endsMm: [-2*r,2*r], unloadedOffsetMm: pt(e), normalLoadN: pt(0), lateralStiffnessNPerMm: pt(1) }, pt(0))!;
    gaps.push(sub(mul(mul(lo,lo),recip(hi)),pt(i)), inner(i), inner(o), sec[1]!, sec[4]!, inner(2*r));
  }
  const regular = gaps.length > 0 && gaps[0]![0] > 0;
  const rows = labels.map((id,k) => {
    const marginMm = regular || k === 0 ? gaps[k] ?? null : null;
    const status: Goal = !marginMm ? "not proven" : marginMm[0] > 0 ? "met"
      : k !== 0 && marginMm[1] <= 0 ? "short" : "not proven";
    return { id, marginMm, status, relation: ">" as const, limit: 0 as const };
  });
  const failed = rows.find(x => x.status === "short");
  const unknown = rows.find(x => x.status === "not proven");
  const status: Goal = failed ? "short" : unknown ? "not proven" : "met";
  const stop = !valid ? "unsupported-section" : !regular ? "offset-reach" :
    failed ? failed.id : unknown ? "boundary:"+unknown.id : null;
  const joins = valid ? [{ q: 0, point:[0,0], tangent:[0,1], normal:[1,0] },
    {q: 1, point:[a,b], tangent:[1,0], normal:[0,-1]}] : [];
  const answer = { schema:"mutiny.spatial/3", kind:"quarter-ellipse-roller", chart, status, stop,
    requestedRange:[-1,2], verifiedRange:status === "met" ? [-1,2] : null, rows,
    // Negative section margin is witnessed at the first welded section.
    failure:failed ? {row:failed.id,q:failed.id==="end-caps"?-1:0, errorMm:e} : null };
  // Two closed cells each span a weld. Both coordinates are monotone.
  // q=1/2 is the rational split (2a/5,4b/5), so even the AABB
  // certificate requires no library trig. Include uncertainty and finite R.
  const sx = out(2*a/5,2*a/5), sy = out(4*b/5,4*b/5);
  const inflate = (extent: I):I => add(add(extent,[-r,r]),[-e,e]);
  const spans = valid ? [
    { q:[-1,.5], xMm:inflate([0,sx[1]]), yMm:inflate([-chart.entryMm,sy[1]]) },
    { q:[.5,2], xMm:inflate([sx[0],add(pt(a),pt(chart.exitMm))[1]]), yMm:inflate([sy[0],b]) }
  ] : [];
  const body = {...answer, digest:sha(answer), joins, spans, axleRadiusMm: valid ? axle : null, capReserveMm:valid?2*r:null};
  return {...body, storedDigest:sha(body)};
}
export type RollerReceipt = ReturnType<typeof solveRollerChart>;
