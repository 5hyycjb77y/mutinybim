// SPDX-License-Identifier: Apache-2.0
import { KernelError } from "@permitzip/bim-kernel";
import { UnitError } from "@permitzip/bim-units";
import { excavate } from "./bucket-mesh";
import { bucketReceipts, LEGACY_BUCKET_WARNING, type SavedBucketCut } from "./bucket-receipts";
import { MAX_TIN_FACES } from "./landxml";
import { decodeGradingRecord, type GradingSurface } from "./surfaces";

export type BucketReplayResult =
  | { readonly ok: true; readonly surface: GradingSurface }
  | { readonly ok: false; readonly reason: string; readonly legacy: boolean };

function failed(reason: string, legacy = false): BucketReplayResult {
  return { ok: false, reason, legacy };
}

/**
 * Rebuild the proposed TIN from its original stored record and saved receipts.
 * A cut only lowers the current surface. Repeat the original split sequence
 * even when a file lists the rows in another order, since split order affects
 * triangle count and whether the mesh fits. No model edits or authorizations.
 */
export function replayBucketCuts(uncut: object, rawRows: unknown): BucketReplayResult {
  if (!uncut || typeof uncut !== "object") return failed("Supply the original grading surface.");
  const base = decodeGradingRecord(uncut);
  if (!base.ok) return failed(base.reason);
  if (base.surface.role !== "proposed" || bucketReceipts(uncut)?.length !== 0 || ("deleted" in uncut && uncut.deleted)) {
    return failed("Start with the original proposed surface before any bucket cuts.");
  }
  if (base.surface.faces.length > MAX_TIN_FACES) return failed(`Keep each surface to ${MAX_TIN_FACES} triangles.`);

  const rows = bucketReceipts({ bucketReceipts: rawRows });
  if (!rows) return failed("The saved bucket receipts are damaged. Check for missing or repeated cuts, incorrect sizes and inconsistent haul figures.");
  const cuts: SavedBucketCut[] = [];
  for (const row of rows) {
    if (!row.replay) return failed(LEGACY_BUCKET_WARNING, true);
    if (row.replay.surfaceId !== base.surface.id) return failed("Use receipts from this surface only.");
    cuts.push(row.replay);
  }
  cuts.sort((a, b) => a.ordinal - b.ordinal);

  let surface = base.surface;
  try {
    for (const cut of cuts) {
      const { points, faces } = excavate(surface, cut);
      const next = decodeGradingRecord({ ...surface, points, faces });
      if (!next.ok) return failed(next.reason);
      surface = next.surface;
    }
  } catch (error) {
    if (error instanceof KernelError || error instanceof UnitError) return failed(error.message);
    throw error;
  }
  return { ok: true, surface };
}
