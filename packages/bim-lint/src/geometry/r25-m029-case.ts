// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphWitness } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { lockCaseProjection, lockCaseQuestion, readLockCaseBinding, sameLockCase, type LockKit } from "./r25-m029-case-witness";
export { lockKit, lockCaseParts, type LockKit, type LockPart } from "./r25-m029-case-witness";

const schema = "mutiny.spatial/2";
const model = "lock-bench/carrier-case/v1";

function resultOf(kit: LockKit, witness: GraphWitness) {
  const receipt = readGraph(witness, lockCaseQuestion(kit));
  if (receipt.status !== "ok") throw Error(receipt.reason);
  const { verdict: status, stop, failure } = receipt.summary;
  const verdict = status === "clear" ? "met" as const : status === "blocked" ? "short" as const : "not proven" as const;
  if (!lockCaseProjection(kit, verdict)) throw Error("independent quarter-mm carrier check disagrees");
  return { verdict, reason: failure ?? stop ?? "all carrier slots, journals and hulls clear" };
}
export function sealLockCase(kit: LockKit, witness: GraphWitness, answer: ReturnType<typeof resultOf>) {
  const declared = { schema, model, kit, ...answer };
  return { ...declared, witness, declaredDigest: paveNdSha(declared), storedDigest: paveNdSha(witness) };
}
export type LockCaseReceipt = ReturnType<typeof sealLockCase>;

export function solveLockCase(input: LockKit): LockCaseReceipt {
  const kit = { ...input };
  const witness = solveGraph(lockCaseQuestion(kit));
  return sealLockCase(kit, witness, resultOf(kit, witness));
}

/** Compose two zero-import readers. Binding rejects substituted geometry;
 * readGraph redoes the entire interval proof without running search. */
export function readLockCase(raw: unknown, expected: LockKit): boolean {
  try {
    const w = raw as LockCaseReceipt;
    if (!readLockCaseBinding(expected, w.kit, w.witness.request)) return false;
    const answer = resultOf(expected, w.witness);
    return sameLockCase(sealLockCase(expected, w.witness, answer), raw);
  } catch { return false; }
}
