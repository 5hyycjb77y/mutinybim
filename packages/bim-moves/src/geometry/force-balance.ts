// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, sub, mul, scale, sqr, recip, pt, ONE, type I } from "./interval";

export type BalanceCell = readonly [I, I];
export interface ForceBalanceInput {
  readonly driver: BalanceCell;
  readonly deckLengthM: number;
  readonly deckComM: number;
  readonly lipComM: number;
  readonly payloadOffsetM: number;
  readonly deckWeightN: I;
  readonly lipWeightN: I;
  readonly payloadN: I;
  readonly preloadNm: I;
  readonly stiffnessNmPerRad: I;
  readonly resistanceNm: I;
  readonly limitNm: number;
  readonly maxDepth: number;
}
type Grade = "met" | "short" | "not_proven";
export interface ForceBalanceCellRow {
  readonly status: Grade;
  readonly availableNm: I;
  readonly demandNm: I;
  readonly netNm: I;
}

const numberOk = (x: number, lo: number, hi: number) => Number.isFinite(x) && x >= lo && x <= hi;
const bandOk = (x: I, lo: number, hi: number) => Array.isArray(x) && x.length === 2
  && numberOk(x[0], lo, hi) && numberOk(x[1], x[0], hi);
function goodCell(c: BalanceCell) {
  return Array.isArray(c) && c.length === 2 && c.every((b) => bandOk(b, 0, 1.25))
    && add(c[0], c[1])[1] <= 1.25;
}
function goodInput(i: ForceBalanceInput) {
  return goodCell(i.driver) && numberOk(i.deckLengthM, 0.01, 10) && numberOk(i.deckComM, 0, i.deckLengthM)
    && numberOk(i.payloadOffsetM, 0, i.deckLengthM) && numberOk(i.lipComM, 0, 10)
    && [i.deckWeightN, i.lipWeightN, i.payloadN, i.preloadNm, i.stiffnessNmPerRad, i.resistanceNm].every((b) => bandOk(b, 0, 1e6))
    && numberOk(i.limitNm, 0, 1e6) && Number.isInteger(i.maxDepth) && numberOk(i.maxDepth, 0, 8);
}

// Consecutive alternating Taylor partial sums enclose cos for |x| ≤ 1.25.
// The first omitted term after degree 20 is < 2e-19. No host libm.
function cosPoint(x: number): I {
  const x2 = sqr(pt(x));
  let p = ONE;
  for (let k = 10; k >= 1; k--) p = sub(ONE, mul(mul(x2, p), recip(pt(2 * k * (2 * k - 1)))));
  return add(p, [-2e-19, 2e-19]);
}
const cosBand = (x: I): I => [cosPoint(x[1])[0], cosPoint(Math.max(0, x[0]))[1]];

/** Signed virtual work about the deck hinge, with lip-relative angle held fixed.
 * Spring assists opening; vertical dead loads and declared resistance oppose it.
 * The lip is externally constrained: no claim about its actuator or hinge reaction. */
export function evaluateForceBalanceCell(i: ForceBalanceInput, cell: BalanceCell): ForceBalanceCellRow | null {
  if (!goodInput(i) || !goodCell(cell) || cell.some((b, k) => b[0] < i.driver[k]![0] || b[1] > i.driver[k]![1])) return null;
  const [q, l] = cell;
  const availableNm = sub(i.preloadNm, mul(i.stiffnessNmPerRad, q));
  const baseMoment = add(add(scale(i.deckComM, i.deckWeightN), scale(i.deckLengthM, i.lipWeightN)), scale(i.payloadOffsetM, i.payloadN));
  const lipMoment = scale(i.lipComM, i.lipWeightN);
  const demandNm = add(add(mul(baseMoment, cosBand(q)), mul(lipMoment, cosBand(add(q, l)))), i.resistanceNm);
  // Additional 1 µNm storage padding leaves room for a distinct reader enclosure.
  const netNm = add(sub(availableNm, demandNm), [-1e-6, 1e-6]);
  return { availableNm, demandNm, netNm, status: netNm[0] >= i.limitNm ? "met" : netNm[1] < i.limitNm ? "short" : "not_proven" };
}
type Leaf = { readonly cell: BalanceCell; readonly netNm: I; readonly status: Grade };
const sha = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;
export function sealForceBalance<T, O extends { verdict: unknown; stop: unknown; rows: unknown; failure: { cell: unknown } | null }>(travel: T, obstacles: O) {
  const schema = "mutiny.spatial/2", kind = "force-balance-deck-lip";
  const { verdict, stop, rows, failure } = obstacles;
  const travelDigest = sha(travel), obstacleDigest = sha({ verdict, stop, rows, witnessCell: failure?.cell ?? null });
  const body = { schema, kind, travel, obstacles, travelDigest, obstacleDigest };
  return { ...body, digest: sha({ schema, kind, travelDigest, obstacleDigest }), storedDigest: sha(body) };
}

export function proveForceBalance(authored: ForceBalanceInput) {
  const input = JSON.parse(JSON.stringify(authored)) as ForceBalanceInput;
  const leaves: Leaf[] = [];
  const state: { failure: Leaf | null } = { failure: null };
  const valid = goodInput(input);
  function visit(cell: BalanceCell, depth: number) {
    const row = evaluateForceBalanceCell(input, cell)!;
    if (row.status !== "met") {
      for (const q of cell[0]) for (const l of cell[1]) {
        const point: BalanceCell = [pt(q), pt(l)];
        const r = evaluateForceBalanceCell(input, point)!;
        if (r.status === "short") {
          state.failure = { cell: point, netNm: r.netNm, status: "short" };
          return;
        }
      }
    }
    if (row.status !== "met" && depth < input.maxDepth) {
      const axis = cell[0][1] - cell[0][0] >= cell[1][1] - cell[1][0] ? 0 : 1;
      const [a, b] = cell[axis];
      const m = (a + b) / 2;
      if (a < m && m < b) {
        const left: [I, I] = [...cell], right: [I, I] = [...cell];
        left[axis] = [a, m]; right[axis] = [m, b];
        visit(left, depth + 1);
        if (!state.failure) visit(right, depth + 1);
        return;
      }
    }
    leaves.push({ cell, netNm: row.netNm, status: row.status });
  }
  if (valid) visit(input.driver, 0);
  const { failure } = state;
  const status: Grade = failure ? "short" : valid && leaves.every((leaf) => leaf.status === "met") ? "met" : "not_proven";
  const stop = !valid ? "unsupported_input" : status === "not_proven" ? "unresolved_margin" : null;
  const travel = { input, requested: input.driver, verified: status === "met" ? input.driver : null };
  const rows = [{ key: "deck-opening-torque-margin", status, relation: ">=", limit: input.limitNm, units: "N*m" }];
  return sealForceBalance(travel, { verdict: status, stop, rows, leaves: failure ? [] : leaves, failure });
}

const fixture: ForceBalanceInput = {
  driver: [[0.04, 0.14], [0.82, 0.95]],
  deckLengthM: 1.2, deckComM: 0.55, lipComM: 0.23, payloadOffsetM: 0.72,
  deckWeightN: [1000, 1002], lipWeightN: [420, 422], payloadN: [180, 182],
  preloadNm: [1265, 1268], stiffnessNmPerRad: [100, 130], resistanceNm: [0, 2],
  limitNm: 0, maxDepth: 5,
};
export const FORCE_BALANCE_PRESETS: Record<"met" | "short" | "unknown", ForceBalanceInput> = {
  met: fixture,
  short: { ...fixture, driver: [fixture.driver[0], [0, 0.1]] },
  unknown: { ...fixture, driver: [fixture.driver[0], [0.55, 0.60]], maxDepth: 0 },
};
