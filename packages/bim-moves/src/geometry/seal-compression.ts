// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";

type Iv = readonly [number, number];
// In this fixture the declared end of each linear band is its physical backing stop.
// Past that stop the constitutive law does not predict a force.
type Seal = { gapMm: Iv; stiffnessNPerMm: Iv; requiredCompressionMm: Iv; maxLinearCompressionMm: number; requiredPreloadN: Iv };
export type SealCompressionInput = {
  // Rigid symmetric opposed guidance: each jaw advances lead*q towards its own seal.
  // q is turns from datum; stops constrain signed nut travel, not the proof domain.
  leadMmPerTurn: number;
  stopsMm: Iv;
  turns: Iv;
  seals: readonly [Seal, Seal];
};
type State = "met" | "short" | "not-proven";
const bits = new DataView(new ArrayBuffer(8));
const up = (x: number) => {
  if (!Number.isFinite(x)) return x;
  if (x === 0) return Number.MIN_VALUE;
  bits.setFloat64(0, x);
  bits.setBigUint64(0, bits.getBigUint64(0) + (x > 0 ? 1n : -1n));
  return bits.getFloat64(0);
};
const down = (x: number) => -up(-x);
const interval = (x: Iv) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[0] <= x[1];
const positive = (x: Iv) => interval(x) && x[0] >= 0;
const inside = (x: Iv, lim: Iv) => lim[0] <= x[0] && x[1] <= lim[1];
const outside = (x: Iv, lim: Iv) => x[1] < lim[0] || lim[1] < x[0];
const digest = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;

function valid(x: SealCompressionInput) {
  return Number.isFinite(x.leadMmPerTurn) && x.leadMmPerTurn > 0 && interval(x.stopsMm) && interval(x.turns)
    && x.seals.length === 2 && x.seals.every(s => positive(s.gapMm) && positive(s.stiffnessNPerMm)
      && positive(s.requiredCompressionMm) && positive(s.requiredPreloadN)
      && Number.isFinite(s.maxLinearCompressionMm) && s.maxLinearCompressionMm >= s.requiredCompressionMm[1]);
}
function travel(x: SealCompressionInput, cell: Iv): Iv {
  return [down(cell[0] * x.leadMmPerTurn), up(cell[1] * x.leadMmPerTurn)];
}
function quantities(s: Seal, advance: Iv) {
  const compressionMm: Iv = [
    Math.max(0, down(advance[0] - s.gapMm[1])),
    Math.max(0, up(advance[1] - s.gapMm[0])),
  ];
  const preloadN: Iv | null = compressionMm[1] <= s.maxLinearCompressionMm
    ? [Math.max(0, down(compressionMm[0] * s.stiffnessNPerMm[0])), up(compressionMm[1] * s.stiffnessNPerMm[1])]
    : null;
  return { compressionMm, preloadN };
}
function reason(s: Seal, advance: Iv) {
  const { compressionMm, preloadN } = quantities(s, advance);
  if (compressionMm[0] > s.maxLinearCompressionMm) return "bottomed";
  if (outside(compressionMm, s.requiredCompressionMm)) return "compression-limit";
  if (preloadN && outside(preloadN, s.requiredPreloadN)) return "preload-limit";
  return null;
}
/** Per-cell requirement, inclusive compression and preload bounds.
 * Only the declared rigid guide, screw geometry and independent static springs
 * are represented. This does not check drive torque, support strength, leakage,
 * material hysteresis or any installed assembly rating.
 */
export function sealCompressionRow(x: SealCompressionInput, cell: Iv, i: 0 | 1) {
  const unavailable = { compressionMm: null, preloadN: null, witness: null };
  if (!valid(x) || !interval(cell) || !inside(cell, x.turns)) return { ...unavailable, state: "not-proven" as State, stop: "invalid-input" };
  const advance = travel(x, cell);
  if (!interval(advance)) return { ...unavailable, state: "not-proven" as State, stop: "numeric-range" };
  for (const turns of cell) {
    if (outside(travel(x, [turns, turns]), x.stopsMm)) return {
      ...unavailable, state: "short" as State, stop: "screw-stop", witness: { turns, reason: "screw-stop" },
    };
  }
  if (!inside(advance, x.stopsMm)) return { ...unavailable, state: "not-proven" as State, stop: "screw-stop-uncertain" };
  const s = x.seals[i];
  const data = quantities(s, advance);
  if (!interval(data.compressionMm) || (data.preloadN !== null && !interval(data.preloadN))) {
    return { ...unavailable, state: "not-proven" as State, stop: "numeric-range" };
  }
  for (const turns of cell) {
    const fail = reason(s, travel(x, [turns, turns]));
    if (fail) return { ...data, state: "short" as State, stop: fail, witness: { turns, reason: fail } };
  }
  if (data.preloadN && inside(data.compressionMm, s.requiredCompressionMm) && inside(data.preloadN, s.requiredPreloadN)) {
    return { ...data, state: "met" as State, stop: null, witness: null };
  }
  return { ...data, state: "not-proven" as State, stop: data.preloadN ? "limit-straddled" : "law-out-of-domain", witness: null };
}
export function solveSealCompression(source: SealCompressionInput) {
  const input = structuredClone(source);
  const rows = [sealCompressionRow(input, input.turns, 0), sealCompressionRow(input, input.turns, 1)];
  const state: State = rows.some(r => r.state === "short") ? "short" : rows.every(r => r.state === "met") ? "met" : "not-proven";
  const declared = { schema: "mutiny.spatial/2", kind: "dual-seal-screw", input, answer: { state, rows, verifiedTurns: state === "met" ? input.turns : null } };
  const semantic = { ...declared, answer: { state, verifiedTurns: declared.answer.verifiedTurns,
    rows: rows.map(({ state, stop, witness }) => ({ state, stop, witness })) } };
  const body = { ...declared, digest: digest(semantic) };
  return { ...body, storedDigest: digest(body) };
}
