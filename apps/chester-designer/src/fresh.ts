// A newer house: the build stamps the baked model (scripts/build.mjs), and every copy kept in her browser carries the
// stamp of the house it was made from. When the site ships a newer house, a returning visitor keeps her own copy until
// she chooses: load the new house (keeping a copy of hers first, or not), or carry on with hers. Nothing is dropped
// without her say. Pure, tested.
import type { ModelState } from "@permitzip/bim-kernel";
import type { Saved } from "./store";

export type Slot = "A" | "B" | "C";

/** Her saved copy was made from an older baked house than the one the site serves now. A copy kept before the stamps
 * existed counts as older; a site built without a stamp (a dev build) never asks. */
export function isStale(saved: Pick<Saved, "baked"> | null | undefined, baked: string | undefined): boolean {
  return !!saved && !!baked && saved.baked !== baked;
}

/** Where "keep a copy" puts her house in the browser: the first free option, else none (the file still goes). */
export function freeSlot(options: Saved["options"]): Slot | undefined {
  return (["A", "B", "C"] as Slot[]).find(s => !options[s]);
}

/** Her options with her house kept as one of them, if a slot is free; and which slot took it. */
export function keepCopy(options: Saved["options"], state: ModelState, now = new Date()): { options: Saved["options"]; slot?: Slot } {
  const slot = freeSlot(options);
  if (!slot) return { options };
  return { options: { ...options, [slot]: { state, note: "Mine, before the house was updated", savedAt: now.toISOString() } }, slot };
}

export const UPDATE_WORDS = {
  head: "The house was updated",
  body: "There's a newer version of the house. You're still looking at the one your changes were made on.",
  keep: "Keep a copy, load the new house",
  discard: "Discard my changes, load the new house",
  later: "Not now",
} as const;
