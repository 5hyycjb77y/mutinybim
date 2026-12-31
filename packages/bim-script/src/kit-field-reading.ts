// SPDX-License-Identifier: Apache-2.0
import { compareFieldReading, type FieldReadingComparison, type FieldReadingTarget } from "@permitzip/bim-kernel";
import type { Measure } from "@permitzip/bim-units";
import { ScriptRunError, type ScriptContext } from "./context";
import { lengthOptionIn } from "./length-option";
import { assertKnownOptions, knownOptionKeys } from "./option-keys";
import { ScriptReadError, sliceHoldsAll } from "./slice";
import { onWorking, sliceOf } from "./working";

export type { FieldReadingComparison, FieldReadingTarget } from "@permitzip/bim-kernel";

/** What `building.compareReading` checks: one length measured on site, what it was taken between, and how far off it may be. */
export interface FieldReadingSpec {
  readonly target: FieldReadingTarget;
  readonly reading: Measure;
  readonly tolerance: Measure;
}

const OPTIONS = knownOptionKeys<FieldReadingSpec>({ target: true, reading: true, tolerance: true });
const BASES = { wall_length: ["centerline", "face"], opening_width: ["rough_opening", "frame", "leaf", "clear"], opening_height: ["rough_opening", "frame", "leaf", "clear"], level_height: null } as const;

/** Compare one length measured on site with the same length in the model. Read only: nothing is stored. */
export function compareReading(ctx: ScriptContext, spec: FieldReadingSpec): FieldReadingComparison {
  const helper = "building.compareReading";
  assertKnownOptions(spec, OPTIONS, helper);
  const { target } = spec;
  if (!target || !(target.of in BASES)) throw new ScriptRunError(`${helper}: target.of is one of ${Object.keys(BASES).join(", ")}.`);
  const bases: readonly string[] | null = BASES[target.of];
  if (bases && !("basis" in target && bases.includes(target.basis))) throw new ScriptRunError(`${helper}: say what the reading was taken between. target.basis is one of ${bases.join(", ")}.`);
  const reading = { target, readingMm: lengthOptionIn(spec.reading, "mm", `${helper}: reading`), toleranceMm: lengthOptionIn(spec.tolerance, "mm", `${helper}: tolerance`) };
  return onWorking(ctx, helper, (model) => {
    const slice = sliceOf(ctx);
    const [ids, kind] = target.of === "level_height" ? [[target.from, target.to], "level"] : [[target.elementId], target.of === "wall_length" ? "wall" : "opening"];
    const unread = ids.find((id) => !model.elements[id]);
    // Not in the slice isn't the same as not in the model.
    if (slice && unread !== undefined && !sliceHoldsAll(slice, kind)) throw new ScriptReadError(`${helper}: ${unread} was not read. Add it to reads.ids, or "${kind}" to reads.kinds.`);
    const opening = kind === "opening" ? model.elements[ids[0] ?? ""] : undefined;
    if (slice && opening?.kind === "opening" && !model.elements[opening.hostId]) throw new ScriptReadError(`${helper}: the wall of ${opening.id} was not read. Add "wall" to reads.kinds.`);
    try {
      return compareFieldReading(model, reading);
    } catch (error) {
      throw new ScriptRunError(`${helper}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
}
