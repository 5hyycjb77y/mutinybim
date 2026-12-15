// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { sealCompressionRow, solveSealCompression, type SealCompressionInput } from "../src/geometry/seal-compression";
import { verifySealCompression } from "../src/geometry/seal-compression-witness";

const x: SealCompressionInput = {
  leadMmPerTurn: 2,
  stopsMm: [-1, 10],
  turns: [2, 2.25],
  seals: [
    { gapMm: [1, 1.25], stiffnessNPerMm: [9, 11], requiredCompressionMm: [2.5, 3.75], maxLinearCompressionMm: 5, requiredPreloadN: [24, 40] },
    { gapMm: [2, 2.25], stiffnessNPerMm: [18, 20], requiredCompressionMm: [1.5, 2.75], maxLinearCompressionMm: 4, requiredPreloadN: [30, 51] },
  ],
};
const withA = (edit: Partial<SealCompressionInput["seals"][0]>): SealCompressionInput =>
  ({ ...x, seals: [{ ...x.seals[0], ...edit }, x.seals[1]] });
const digest = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;

it("bounds both reactions across the same screw turns (closed-form monotone extremes)", () => {
  const out = solveSealCompression(x);
  expect(out.answer.state).toBe("met");
  expect(verifySealCompression(out, x)).toBe(true);
  expect(out.answer.verifiedTurns).toEqual([2, 2.25]);
  for (const [i, minC, maxC, minF, maxF] of [[0, 2.75, 3.5, 24.75, 38.5], [1, 1.75, 2.5, 31.5, 50]] as const) {
    const row = out.answer.rows[i]!;
    expect(row.compressionMm![0]).toBeCloseTo(minC, 12);
    expect(row.compressionMm![1]).toBeCloseTo(maxC, 12);
    expect(row.preloadN![0]).toBeLessThanOrEqual(minF);
    expect(row.preloadN![1]).toBeGreaterThanOrEqual(maxF);
    expect(row.preloadN![0]).toBeCloseTo(minF, 12);
    expect(row.preloadN![1]).toBeCloseTo(maxF, 12);
  }
  expect(sealCompressionRow(x, [2.1, 2.2], 0).state).toBe("met");
});
it("names the bottoming seal, leaves its force unknown, and does not erase a passing second seal", () => {
  const input = withA({ maxLinearCompressionMm: 3, requiredCompressionMm: [2.5, 3] });
  const out = solveSealCompression(input);
  expect(out.answer.state).toBe("short");
  expect(out.answer.rows[0]).toMatchObject({ witness: { turns: 2.25, reason: "bottomed" }, preloadN: null });
  expect(out.answer.rows[1]!.state).toBe("met");
  expect(verifySealCompression(out, input)).toBe(true);
});
it("distinguishes insufficient preload, uncertainty, and a screw stop", () => {
  const short = solveSealCompression(withA({ requiredPreloadN: [100, 140] }));
  expect(short.answer.rows[0]!.stop).toBe("preload-limit");
  const unknown = solveSealCompression(withA({ requiredPreloadN: [28, 39] }));
  expect(unknown.answer.rows[0]!.state).toBe("not-proven");
  expect(unknown.answer.verifiedTurns).toBeNull();
  expect(verifySealCompression(unknown)).toBe(true);
  const stopped = solveSealCompression({ ...x, stopsMm: [-1, 4.3] });
  expect(stopped.answer.rows[0]!.witness).toEqual({ turns: 2.25, reason: "screw-stop" });
  expect(verifySealCompression(stopped)).toBe(true);
});
it("refuses possible bottoming and non-finite propagated numbers", () => {
  const uncertain = solveSealCompression(withA({ maxLinearCompressionMm: 3.3, requiredCompressionMm: [2.5, 3.3] }));
  expect(uncertain.answer.rows[0]!).toMatchObject({ state: "not-proven", stop: "law-out-of-domain", preloadN: null });
  const overflow = solveSealCompression({ ...x, leadMmPerTurn: Number.MAX_VALUE });
  expect(overflow.answer.rows[0]!.stop).toBe("numeric-range");
  expect(verifySealCompression(overflow)).toBe(true);
});
type Receipt = ReturnType<typeof solveSealCompression>;
const tamper = [
  (v: Receipt) => ({ ...v, input: { ...v.input, leadMmPerTurn: 3 } }),
  (v: Receipt) => ({ ...v, input: { ...v.input, stopsMm: [-1, 3] } }),
  (v: Receipt) => ({ ...v, input: { ...v.input, turns: [2, 2.5] } }),
  (v: Receipt) => ({ ...v, input: withA({ gapMm: [0, 0] }) }),
  (v: Receipt) => ({ ...v, input: withA({ stiffnessNPerMm: [1, 2] }) }),
  (v: Receipt) => ({ ...v, input: withA({ requiredCompressionMm: [4, 4.5] }) }),
  (v: Receipt) => ({ ...v, input: withA({ maxLinearCompressionMm: 2 }) }),
  (v: Receipt) => ({ ...v, input: withA({ requiredPreloadN: [10, 12] }) }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, rows: v.answer.rows.slice().reverse() } }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, rows: v.answer.rows.slice(0, 1) } }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, rows: [{ ...v.answer.rows[0], compressionMm: [3, 3] }, v.answer.rows[1]] } }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, rows: [{ ...v.answer.rows[0], preloadN: [30, 31] }, v.answer.rows[1]] } }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, verifiedTurns: [2, 9] } }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, state: "short" } }),
  (v: Receipt) => ({ ...v, answer: { ...v.answer, rows: [{ ...v.answer.rows[0], witness: { turns: 12, reason: "screw-stop" } }, v.answer.rows[1]] } }),
];
it.each(tamper.map((rewrite, i) => [i, rewrite] as const))("rejects re-sealed physical forgery %i", (_, rewrite) => {
  const { schema, kind, input, answer } = rewrite(solveSealCompression(x));
  const claim = { schema, kind, input, answer };
  const semantic = { ...claim, answer: { ...answer, rows: answer.rows.map(r => r ?
    { state: "state" in r ? r.state : undefined, stop: "stop" in r ? r.stop : undefined, witness: "witness" in r ? r.witness : undefined } : r) } };
  const body = { ...claim, digest: digest(semantic) };
  expect(verifySealCompression({ ...body, storedDigest: digest(body) })).toBe(false);
});

it("snapshots caller input and keeps the semantic digest separate from stored evidence", () => {
  const original = structuredClone(x);
  const out = solveSealCompression(original);
  (original.turns as [number, number])[1] = 40;
  expect(out.input.turns).toEqual([2, 2.25]);
  expect(verifySealCompression(out, x)).toBe(true);
  expect(verifySealCompression(out, original)).toBe(false);
  const { schema, kind, input, answer } = out;
  const changed = { schema, kind, input,
    answer: { ...answer, rows: [{ ...answer.rows[0], compressionMm: [3, 3] }, answer.rows[1]] }, digest: out.digest };
  expect(verifySealCompression({ ...changed, storedDigest: digest(changed) })).toBe(false);
});
