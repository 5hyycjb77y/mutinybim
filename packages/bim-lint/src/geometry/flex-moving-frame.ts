// SPDX-License-Identifier: Apache-2.0
/**
 * An origin-to-origin synthetic moving canopy on the five drivers used by the
 * M146 rigid template. The declared BAND is the line segment joining the two
 * anchors, inflated by a declared world radius in all three coordinates. This
 * is an outer shape for coordination only, not a flexible body/contact solver.
 */
import { add, DEG_TO_RAD, mul, out, pt, scale, sqr, sqrtI, sub, type I } from "./interval";
import { steerCos, steerSin } from "./steer-sweep";
import {
  isMovingFlexFixture, MOVING_FLEX_DOMAIN, sealMovingFlex,
  type MovingFlexBox, type MovingFlexDrivers, type MovingFlexFixture, type MovingFlexReceipt, type MovingFlexRow,
} from "./flex-moving-frame-witness";

const jackM = (screw: I): I => mul(screw, out(1 / 36000, 1 / 36000));
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
// A decimal-scale cushion reconciles the solver's reduced-angle interval
// trigonometry and the reader's independent direct Taylor evaluation.
const extra: I = [-1e-9, 1e-9];

export function movingFlexAnchors(cell: MovingFlexDrivers): readonly [MovingFlexBox, MovingFlexBox] {
  const [wheel, ring, tilt, e, screw] = cell;
  const x = scale(1 / 4, mul(wheel, DEG_TO_RAD)), z = pt(1.5);
  const t = mul(tilt, DEG_TO_RAD), r = mul(scale(1 / 2, ring), DEG_TO_RAD), j = jackM(screw);
  const reach = add(mul(e, steerCos(t)), mul(j, steerSin(t)));
  return [[x, pt(0), z], [
    add(x, mul(reach, steerCos(r))),
    mul(reach, steerSin(r)),
    add(z, sub(mul(j, steerCos(t)), mul(e, steerSin(t)))),
  ]];
}

/** G5-shaped pure inflation hook, over anchor coordinate enclosures. The
 * witness reader NEVER accepts caller-supplied anchor boxes in a receipt. */
export function movingFlexEnvelope(a: MovingFlexBox, b: MovingFlexBox, allowanceM: number): MovingFlexBox {
  if (!Number.isFinite(allowanceM) || allowanceM < 0 || allowanceM > 10) throw new RangeError("Invalid BAND allowance");
  const spread: I = [-allowanceM, allowanceM];
  return [add(hull(a[0], b[0]), spread), add(hull(a[1], b[1]), spread), add(hull(a[2], b[2]), spread)];
}
const spanM = (extension: I, screw: I) => sqrtI(add(sqr(extension), sqr(jackM(screw))));
function classify(
  id: MovingFlexRow["id"], relation: ">=" | "<=", limit: number, all: I, low: I, high: I,
): MovingFlexRow {
  const row = { id, relation, limit };
  if (relation === ">=" ? all[0] >= limit : all[1] <= limit) return { ...row, band: all, grade: "met", edge: null };
  if (relation === ">=" ? low[1] < limit : high[0] > limit) {
    return { ...row, band: relation === ">=" ? low : high, grade: "short", edge: relation === ">=" ? "low" : "high" };
  }
  return { ...row, band: null, grade: "not proven", edge: null };
}
/** G5-shaped requirement hook, separate from the outer envelope. Only the
 * explicitly declared linear axial-force model is supported. */
export function movingFlexRequirements(f: MovingFlexFixture): readonly MovingFlexRow[] {
  const [, , , e, screw] = f.drivers;
  const span = spanM(e, screw), lo = spanM(pt(e[0]), pt(screw[0])), hi = spanM(pt(e[1]), pt(screw[1]));
  const rows: MovingFlexRow[] = [
    classify("minimum stroke", ">=", f.strokeM[0], add(span, extra), add(lo, extra), add(hi, extra)),
    classify("maximum stroke", "<=", f.strokeM[1], add(span, extra), add(lo, extra), add(hi, extra)),
  ];
  if (f.force) {
    const { stiffnessNPerM, restM, bandN } = f.force;
    const n = (d: I) => add(mul(stiffnessNPerM, sub(d, pt(restM))), extra);
    rows.push(classify("minimum force", ">=", bandN[0], n(span), n(lo), n(hi)),
      classify("maximum force", "<=", bandN[1], n(span), n(lo), n(hi)));
  }
  return rows;
}
function clearance(box: MovingFlexBox, obstacle: MovingFlexBox | null): MovingFlexRow {
  const basis = { id: "clearance", relation: ">", limit: 0, edge: null } as const;
  if (obstacle) {
    const axes = box.flatMap(([lo, hi], i) => [sub(pt(lo), pt(obstacle[i]![1])), sub(pt(obstacle[i]![0]), pt(hi))]);
    const band = add([Math.max(...axes.map(r => r[0])), Math.max(...axes.map(r => r[1]))], extra);
    if (band[0] > 0) return { ...basis, grade: "met", band };
  }
  return { ...basis, grade: "not proven", band: null };
}

export function proveMovingFlex(fixture: MovingFlexFixture): MovingFlexReceipt {
  if (!isMovingFlexFixture(fixture)) throw new TypeError("Invalid synthetic moving canopy fixture");
  // Detach from UI/fixture mutations so an old proof remains an old proof.
  const f: MovingFlexFixture = JSON.parse(JSON.stringify(fixture));
  const [a, b] = movingFlexAnchors(f.drivers);
  const env = movingFlexEnvelope(a, b, f.allowanceM);
  const envelopeM: MovingFlexBox = [add(env[0], extra), add(env[1], extra), add(env[2], extra)];
  const clearanceRow = clearance(envelopeM, f.obstacle);
  const rows = [clearanceRow, ...movingFlexRequirements(f)];
  const accepted = rows.every(r => r.grade === "met"), clear = clearanceRow.grade === "met";
  return sealMovingFlex({
    schema: "mutiny.spatial/2", model: "synthetic-m146-origin-band/v1",
    fixture: f, requested: f.drivers, verified: accepted ? f.drivers : null, envelopeM, rows,
    verdict: clear ? "Clear" : "Not proven",
    stop: accepted ? null : !f.obstacle ? "missing declared obstacle" :
      !clear ? "outer BAND overlap or boundary" : "axial requirement not met",
  });
}
const anyPose = { drivers: MOVING_FLEX_DOMAIN, allowanceM: 0.1, strokeM: [0.8, 3.1] } as const;
const overhead: MovingFlexBox = [[-10, 10], [-5, 5], [3, 4]];
export const MOVING_FLEX_PRESETS = {
  met: { ...anyPose, obstacle: overhead },
  short: { ...anyPose, strokeM: [0.8, 2.5], obstacle: overhead },
  unknown: { ...anyPose, obstacle: [[1.2, 1.4], [0.05, 0.15], [1.6, 1.7]] },
  missing: { ...anyPose, obstacle: null },
} as const satisfies Record<string, MovingFlexFixture>;
