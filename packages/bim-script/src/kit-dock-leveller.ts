// SPDX-License-Identifier: Apache-2.0
import type { DockLevellerFixture } from "@permitzip/bim-moves";
import { replayField } from "./replay-field";

/** Declared synthetic support transfer only; no equipment or site capacity claim. */
export async function dockLeveller(fixture: DockLevellerFixture, replay?: { receipt: unknown }) {
  const field = replayField(replay, "receipt");
  if (field === null) return { receipt: null, verdict: "rejected" as const, reason: "invalid dock-leveller receipt" };
  try {
    const { solveDockLeveller, readDockLeveller } = await import("@permitzip/bim-moves");
    const receipt = field ? field.value : solveDockLeveller(fixture);
    const result = readDockLeveller(receipt, fixture);
    return result.status === "ok"
      ? { receipt, verdict: result.answer.verdict, reason: result.answer.stop }
      : { receipt: null, verdict: "rejected" as const, reason: result.reason };
  } catch {
    return { receipt: null, verdict: "rejected" as const, reason: "invalid dock-leveller fixture" };
  }
}
