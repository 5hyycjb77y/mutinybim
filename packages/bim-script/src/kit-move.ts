import type { MoveAnswer, StraightMove, TurnMove, TurnMoveAnswer } from "@permitzip/bim-moves";
import { measureIn, type Measure } from "@permitzip/bim-units";
import type { ScriptContext } from "./context";
import { onCompleteWorking, onUneditedInput } from "./working";

export type SlideCheckSpec = Omit<StraightMove, "fromMm" | "toMm"> & { from: Measure; to: Measure };
/** A hinged part: angles about an axis through a pivot, both in the part's own frame. Without a pivot it turns about its insertion point. */
export type TurnCheckSpec = Omit<TurnMove, "fromDeg" | "toDeg" | "localPivotMm"> & { from: Measure; to: Measure; localPivot?: readonly [Measure, Measure, Measure] };
export type MoveCheckSpec = SlideCheckSpec | TurnCheckSpec;

export async function move(ctx: ScriptContext, spec: SlideCheckSpec): Promise<MoveAnswer>;
export async function move(ctx: ScriptContext, spec: TurnCheckSpec): Promise<TurnMoveAnswer>;
export async function move(ctx: ScriptContext, spec: MoveCheckSpec): Promise<MoveAnswer | TurnMoveAnswer> {
  const { checkStraightMove, checkTurnMove, linkedMoveBounds } = await import("@permitzip/bim-moves");
  return onCompleteWorking(ctx, "checks.move", model => {
    const links = onUneditedInput(ctx, "checks.move", (_, slice) =>
      linkedMoveBounds(slice?.linkedSources ?? [], slice?.moveLinkInventoryComplete));
    const { partId, localAxis } = spec;
    if (spec.kind !== "turn") return checkStraightMove(model, { partId, kind: spec.kind, localAxis,
      fromMm: measureIn(spec.from, "mm"), toMm: measureIn(spec.to, "mm") }, links);
    const [x, y, z] = spec.localPivot ?? [];
    return checkTurnMove(model, { partId, kind: "turn", localAxis,
      localPivotMm: x && y && z ? [measureIn(x, "mm"), measureIn(y, "mm"), measureIn(z, "mm")] : [0, 0, 0],
      fromDeg: measureIn(spec.from, "deg"), toDeg: measureIn(spec.to, "deg") }, links);
  });
}
