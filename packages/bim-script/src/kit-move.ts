import type { MoveAnswer, StraightMove, TurnMove, TurnMoveAnswer, VehicleMove, VehicleMoveAnswer } from "@permitzip/bim-moves";
import { measureIn, type Measure } from "@permitzip/bim-units";
import type { ScriptContext } from "./context";
import { assertKnownOptions, knownOptionKeys } from "./option-keys";
import { onCompleteWorking, onUneditedInput, ScriptBuildError } from "./working";

export type SlideCheckSpec = Omit<StraightMove, "fromMm" | "toMm"> & { from: Measure; to: Measure };
/** A hinged part: angles about an axis through a pivot, both in the part's own frame. Without a pivot it turns about its insertion point. */
export type TurnCheckSpec = Omit<TurnMove, "fromDeg" | "toDeg" | "localPivotMm"> & { from: Measure; to: Measure; localPivot?: readonly [Measure, Measure, Measure] };
type LengthSpan = readonly [from: Measure, to: Measure];
/** An upright box of the vehicle: x ahead (+) and y left (+) of the middle of the axle that doesn't steer, z above the floor. */
export interface VehiclePieceSpec { id: string; x: LengthSpan; y: LengthSpan; z: LengthSpan }
/** Negative lengths and angles reverse. `side` is where the centre of the turn lies, looking ahead (+x). */
export type DriveSegmentSpec = { kind: "straight"; length: Measure } | { kind: "arc"; radius: Measure; side: "left" | "right"; deg: number };
/** Something in the way that isn't modelled, in world x and y, with z above the level. */
export type ObstacleSpec = { id: string; z: LengthSpan } & (
  { kind: "box"; x: LengthSpan; y: LengthSpan; rotDeg?: number } | { kind: "post"; at: { x: Measure; y: Measure }; radius: Measure });
export interface VehicleCheckSpec {
  kind: "vehicle";
  vehicle: { wheelbase: Measure; maxSteerDeg: number; pieces: readonly VehiclePieceSpec[] };
  /** The level whose floor it drives on. */
  levelId: string;
  /** The placed part this vehicle stands for, so it isn't an obstacle to itself. */
  partId?: string;
  start: { x: Measure; y: Measure; headingDeg: number };
  segments: readonly DriveSegmentSpec[];
  obstacles?: readonly ObstacleSpec[];
}
export type MoveCheckSpec = SlideCheckSpec | TurnCheckSpec | VehicleCheckSpec;

const mm = (length: Measure) => measureIn(length, "mm");
const span = ([from, to]: LengthSpan) => [mm(from), mm(to)] as const;

function vehicleMove({ vehicle, levelId, partId, start, segments, obstacles = [] }: VehicleCheckSpec): VehicleMove {
  return {
    kind: "vehicle", levelId, ...(partId === undefined ? {} : { partId }),
    vehicle: {
      wheelbaseMm: mm(vehicle.wheelbase), maxSteerDeg: vehicle.maxSteerDeg,
      pieces: vehicle.pieces.map(({ id, x, y, z }) => ({ id, x: span(x), y: span(y), z: span(z) })),
    },
    start: { x: mm(start.x), y: mm(start.y), headingDeg: start.headingDeg },
    segments: segments.map((s) => (s.kind === "straight" ? { kind: s.kind, lengthMm: mm(s.length) } : { kind: s.kind, radiusMm: mm(s.radius), side: s.side, deg: s.deg })),
    obstacles: obstacles.map((o) => (o.kind === "box"
      ? { id: o.id, kind: o.kind, x: span(o.x), y: span(o.y), z: span(o.z), rotDeg: o.rotDeg ?? 0 }
      : { id: o.id, kind: o.kind, at: [mm(o.at.x), mm(o.at.y)], radiusMm: mm(o.radius), z: span(o.z) })),
  };
}

const TURN_OPTIONS = knownOptionKeys<TurnCheckSpec>({ partId: true, kind: true, localAxis: true, localPivot: true, from: true, to: true });

/** Left out, the pivot is the insertion point. One given but unreadable, even undefined, must stop the check: the wrong pivot could read clear. */
function pivotMm(spec: TurnCheckSpec): TurnMove["localPivotMm"] {
  if (!("localPivot" in spec)) return [0, 0, 0];
  const pivot = spec.localPivot;
  if (!Array.isArray(pivot) || pivot.length !== 3 || pivot.some(v => v?.kind !== "length"))
    throw new ScriptBuildError("Give localPivot as three lengths in checks.move, such as [units.mm(-450), units.mm(0), units.mm(0)]. Leave it out to turn the part about its insertion point.");
  const [x, y, z] = pivot;
  return [measureIn(x, "mm"), measureIn(y, "mm"), measureIn(z, "mm")];
}

export async function move(ctx: ScriptContext, spec: SlideCheckSpec): Promise<MoveAnswer>;
export async function move(ctx: ScriptContext, spec: TurnCheckSpec): Promise<TurnMoveAnswer>;
export async function move(ctx: ScriptContext, spec: VehicleCheckSpec): Promise<VehicleMoveAnswer>;
export async function move(ctx: ScriptContext, spec: MoveCheckSpec): Promise<MoveAnswer | TurnMoveAnswer | VehicleMoveAnswer> {
  const { checkStraightMove, checkTurnMove, checkVehicleMove, linkedMoveBounds } = await import("@permitzip/bim-moves");
  return onCompleteWorking(ctx, "checks.move", model => {
    const links = onUneditedInput(ctx, "checks.move", (_, slice) =>
      linkedMoveBounds(slice?.linkedSources ?? [], slice?.moveLinkInventoryComplete));
    if (spec.kind === "vehicle") return checkVehicleMove(model, vehicleMove(spec), links);
    const { partId, localAxis } = spec;
    if (spec.kind !== "turn") return checkStraightMove(model, { partId, kind: spec.kind, localAxis,
      fromMm: measureIn(spec.from, "mm"), toMm: measureIn(spec.to, "mm") }, links);
    assertKnownOptions(spec, TURN_OPTIONS, "checks.move turn");
    return checkTurnMove(model, { partId, kind: "turn", localAxis, localPivotMm: pivotMm(spec),
      fromDeg: measureIn(spec.from, "deg"), toDeg: measureIn(spec.to, "deg") }, links);
  });
}
