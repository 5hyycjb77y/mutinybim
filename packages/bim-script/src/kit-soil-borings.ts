// SPDX-License-Identifier: Apache-2.0
import type { PackCommand } from "@permitzip/bim-kernel";
import { measureIn, type Measure } from "@permitzip/bim-units";
import { ScriptRunError, type ScriptContext } from "./context";
import type { PlanPoint } from "./kit-building";
import { levelOf } from "./levels";
import { assertKnownOptions, knownOptionKeys } from "./option-keys";

/** `civil.soilBoring` and `civil.reviseSoilBoring`: commands of the opt-in `@permitzip/bim-pack-geotech` add-on. */

/** The unit a figure was logged in. "ftUS" is the US survey foot. */
export type SoilLogUnit = "m" | "ft" | "ftUS";

/** A boring as it was logged. Lengths stay plain numbers in the log's own unit, so nothing is rounded on the way in. */
export interface SoilBoringLog {
  readonly name: string;
  /** Degrees from vertical. Only 0 is handled. */
  readonly tiltDeg: number;
  readonly collar: {
    readonly elevation: number;
    readonly unit: SoilLogUnit;
    /** The datum of the elevation, or "project" for heights above project zero. */
    readonly datum: string;
    /** Needed when the site is in another datum: what to add, and where the figure came from. */
    readonly conversion?: { readonly to: string; readonly add: number; readonly unit: SoilLogUnit; readonly source: string };
  };
  /** The unit of every depth below. Depths run down from the collar. */
  readonly depthUnit: SoilLogUnit;
  readonly totalDepth: number;
  /** A stretch no layer covers stays a gap. */
  readonly layers: readonly { readonly top: number; readonly bottom: number; readonly description: string; readonly code?: string }[];
  readonly samples: readonly { readonly id: string; readonly type?: string; readonly top: number; readonly bottom?: number; readonly result?: string }[];
  /** Every reading. A null depth means the hole was checked and no water was seen. */
  readonly water: readonly { readonly depth: number | null; readonly date: string; readonly method: string; readonly note?: string }[];
  readonly stopped: { readonly reason: "target_depth" | "refusal" | "obstruction" | "other" | "not_recorded"; readonly note?: string };
  readonly source: { readonly document: string; readonly page?: string; readonly loggedBy?: string };
}

/** One boring, for civil.soilBoring. */
export interface SoilBoringSpec {
  readonly id?: string;
  readonly level: string;
  /** The collar in plan. */
  readonly at: PlanPoint;
  readonly log: SoilBoringLog;
}

/** A corrected log, for civil.reviseSoilBoring. */
export interface ReviseSoilBoringSpec {
  /** The boring's id. */
  readonly boring: string;
  /** The whole log, which takes the place of the old one. */
  readonly log: SoilBoringLog;
}

const PLACE_KEYS = knownOptionKeys<SoilBoringSpec>({ id: true, level: true, at: true, log: true });
const REVISE_KEYS = knownOptionKeys<ReviseSoilBoringSpec>({ boring: true, log: true });

function mm(value: Measure, what: string): number {
  if (value?.kind !== "length") throw new ScriptRunError(`civil.soilBoring: ${what} must be a length, such as units.ft(4).`);
  return measureIn(value, "mm");
}

function requireAddOn(ctx: ScriptContext, helper: string): void {
  if (!ctx.reads().some((read) => read.id === "geotech.borings")) throw new ScriptRunError(`${helper}: this model doesn't have the geotechnical add-on, @permitzip/bim-pack-geotech. Turn it on first.`);
}

/** The add-on checks the log itself, and names the part at fault. */
export function placeSoilBoring(ctx: ScriptContext, spec: SoilBoringSpec): string {
  assertKnownOptions(spec, PLACE_KEYS, "civil.soilBoring");
  requireAddOn(ctx, "civil.soilBoring");
  if (!spec.at) throw new ScriptRunError("civil.soilBoring: give at, the collar's place in plan.");
  const id = spec.id ?? ctx.id("soil-boring");
  ctx.edit({ type: "geotech.place_boring", id, levelId: levelOf(ctx, spec.level), position: { x: mm(spec.at.x, "at x"), y: mm(spec.at.y, "at y") }, log: spec.log } as PackCommand);
  return id;
}

export function reviseSoilBoring(ctx: ScriptContext, spec: ReviseSoilBoringSpec): void {
  assertKnownOptions(spec, REVISE_KEYS, "civil.reviseSoilBoring");
  requireAddOn(ctx, "civil.reviseSoilBoring");
  ctx.edit({ type: "geotech.revise_boring", id: spec.boring, log: spec.log } as PackCommand);
}
