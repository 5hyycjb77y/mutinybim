// SPDX-License-Identifier: Apache-2.0
import {
  HOLLOW_METAL_DEFAULT, hollowMetalApartType, hollowMetalDetail, hollowMetalOpeningType, hollowMetalPieceTypes,
  type FaceId, type HollowMetalHand, type HollowMetalOpening, type HollowMetalPrep,
} from "@permitzip/bim-pack-architecture";
import { canonicalJson, unitSystemOf, type ModelState, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { measureIn, type Measure } from "@permitzip/bim-units";
import { ScriptRunError, type ScriptContext } from "./context";
import { assertKnownOptions, knownOptionKeys } from "./option-keys";
import { onWorkingIfAny } from "./working";

/**
 * building.hollowMetalFrame: one pressed-steel door frame and its leaf from one set of inputs, as part types: the
 * opening that swings, the same frame drawn apart, and each piece of steel flat. The Architecture add-on does the
 * sheet-metal maths (`hollow-metal.ts`); this file reads the script's measures.
 */

export interface HollowMetalFrameSpec {
  readonly mark: string;
  /** From the pull side, hinges are on the left for `LHR` and `RH`, on the right for `RHR` and `LH`. `LHR` and `RHR` have the key on the pull side, `LH` and `RH` on the push side. Default `LHR`. */
  readonly hand?: HollowMetalHand;
  /** The wall's whole thickness, boards included. Default 124 mm. */
  readonly wall?: Measure;
  /** Default `steel_stud`. */
  readonly wallKind?: "steel_stud" | "masonry" | "existing";
  /** How wide the frame looks from the front. Default 50 mm. */
  readonly face?: Measure;
  /** The frame's steel. It is bent to an inside radius of its own thickness. Default 1.6 mm. */
  readonly steel?: Measure;
  /** The jamb's whole depth. Leave out this and `throat` to work it out from the wall. */
  readonly depth?: Measure;
  /** Between the jamb's two returns, where the wall goes. */
  readonly throat?: Measure;
  /** False leaves out the plate a closer screws to, for a frame too shallow to hold one. Default true. */
  readonly closer?: boolean;
  /** Use it again to change this frame: every one placed follows. Sizes left out go back to their defaults. */
  readonly id?: string;
}

export interface HollowMetalFramePiece {
  readonly mark: string;
  readonly name: string;
  /** How many one frame needs. */
  readonly qty: number;
  /** The piece's part type: a flat plate, its length along x and its width along y. */
  readonly type: string;
  readonly length: Measure;
  readonly width: Measure;
}

/** One hole or seat for a hinge, strike, silencer or lock. */
export interface HollowMetalFramePrep {
  /** Such as `HJ-hinge-1`, lowest first. The leaf's start with `LEAF`. */
  readonly id: string;
  readonly on: "hinge_jamb" | "strike_jamb" | "head" | "leaf";
  readonly what: string;
  /** Its center, up from the floor. */
  readonly fromFloor: Measure;
  readonly height: Measure;
  /** Across the flat blank, from the free edge of the pull-side return: where it starts and ends. None on the leaf. */
  readonly flat?: readonly [Measure, Measure];
}

export interface HollowMetalFrameInfo {
  /** The frame with its leaf in it. Its origin is mid-opening, at the floor, on the pull face; the wall is toward +y. */
  readonly opening: string;
  /** The same frame drawn apart. */
  readonly apart: string;
  readonly pieces: readonly HollowMetalFramePiece[];
  /** The folded section, face by face from the pull side to the push side, outside sizes. */
  readonly profile: readonly { readonly name: string; readonly size: Measure }[];
  /** Every hole and seat, the frame's then the leaf's. */
  readonly preps: readonly HollowMetalFramePrep[];
  /** Across the flat sheet each member is folded from. */
  readonly blankWidth: Measure;
  readonly depth: Measure;
  readonly throat: Measure;
  /** The hole to leave in the wall. */
  readonly holeWidth: Measure;
  readonly holeHeight: Measure;
  /** From the pull face to the middle of the wall. */
  readonly wallCenter: Measure;
  readonly notes: readonly string[];
}

const OPTIONS = knownOptionKeys<HollowMetalFrameSpec>({ mark: true, hand: true, wall: true, wallKind: true, face: true, steel: true, depth: true, throat: true, closer: true, id: true });
const HELPER = "building.hollowMetalFrame";
const FACE_NAMES: Readonly<Record<FaceId, string>> = {
  B1: "Return, pull side", F1: "Face, pull side", R1: "Rabbet, leaf side", S1: "Stop, leaf side", W: "Soffit",
  S2: "Stop, far side", R2: "Rabbet, far side", F2: "Face, push side", B2: "Return, push side",
};
const PREP_ON = { HJ: "hinge_jamb", SJ: "strike_jamb", HD: "head", LEAF: "leaf" } as const;
const length = (mm: number): Measure => ({ kind: "length", value: mm / 1000 });

function lengthMm(measure: Measure, what: string): number {
  if (measure.kind !== "length") throw new ScriptRunError(`${HELPER}: ${what} is a length such as units.mm(124); the value given is a ${measure.kind.replace(/_/g, " ")}.`);
  // A measure is kept in meters. Rounding here gives back the size that was typed.
  return Math.round(measureIn(measure, "mm") * 1e6) / 1e6;
}

function openingOf(spec: HollowMetalFrameSpec): HollowMetalOpening {
  const base = HOLLOW_METAL_DEFAULT;
  if (spec.depth && spec.throat) throw new ScriptRunError(`${HELPER}: give the frame's \`depth\` or its \`throat\`, not both. Each sets the other.`);
  const steel = spec.steel ? lengthMm(spec.steel, "steel") : undefined;
  return {
    ...base,
    mark: spec.mark,
    hand: spec.hand ?? base.hand,
    wall: { kind: spec.wallKind ?? base.wall.kind, thicknessMm: spec.wall ? lengthMm(spec.wall, "wall") : base.wall.thicknessMm },
    jamb: spec.depth ? { by: "depth", depthMm: lengthMm(spec.depth, "depth") } : spec.throat ? { by: "throat", throatMm: lengthMm(spec.throat, "throat") } : base.jamb,
    steel: steel === undefined ? base.steel : { ...base.steel, thicknessMm: steel, insideRadiusMm: steel },
    closer: spec.closer === false ? null : base.closer,
    profile: spec.face ? { ...base.profile, faceMm: lengthMm(spec.face, "face") } : base.profile,
  };
}

function prepInfo({ id, on, what, centreFromFloor, height, hole }: HollowMetalPrep): HollowMetalFramePrep {
  const across = hole === null ? undefined : hole.kind === "rect" ? hole.u : [hole.u - hole.r, hole.u + hole.r] as const;
  return { id, on: PREP_ON[on], what, fromFloor: length(centreFromFloor), height: length(height), ...(across ? { flat: [length(across[0]), length(across[1])] as const } : {}) };
}

export function hollowMetalFrame(ctx: ScriptContext, spec: HollowMetalFrameSpec): HollowMetalFrameInfo {
  assertKnownOptions(spec, OPTIONS, HELPER);
  const result = hollowMetalDetail(openingOf(spec), onWorkingIfAny(ctx, unitSystemOf));
  if (!result.ok) throw new ScriptRunError(`${HELPER}: ${spec.mark} can't be made. ${result.problems.join(" ")}`);
  const { detail } = result;
  const { mark } = detail.opening;
  const id = spec.id ?? ctx.id("hollow-metal");
  const apart = `${id}-apart`;
  const flats = hollowMetalPieceTypes(detail).map((flat) => ({ ...flat, type: `${id}-${flat.mark.slice(mark.length + 1).toLowerCase()}` }));
  const types: { readonly typeId: string; readonly definition: PartTypeDefinition }[] = [
    { typeId: id, definition: hollowMetalOpeningType(detail) },
    { typeId: apart, definition: hollowMetalApartType(detail) },
    ...flats.map(({ type, definition }) => ({ typeId: type, definition })),
  ];
  // Saving the same frame again is no change.
  const saved = (typeId: string): PartTypeDefinition | undefined => {
    const element = onWorkingIfAny(ctx, (model: ModelState) => model.elements[typeId]) ?? ctx.model.find(typeId);
    return element?.kind === "part_type" ? element.definition : undefined;
  };
  const changed = types.filter(({ typeId, definition }) => {
    const before = saved(typeId);
    return !before || canonicalJson(before) !== canonicalJson(definition);
  });
  if (changed.length) ctx.edit({ type: "save_part_types", label: `Hollow metal frame ${mark}`, types: changed });
  const { size } = detail;
  return {
    opening: id, apart,
    pieces: detail.pieces.map((piece) => {
      const flat = flats.find((one) => one.mark === piece.mark);
      if (!flat) throw new ScriptRunError(`${HELPER}: ${piece.mark} has no part type.`);
      return { mark: piece.mark, name: piece.name, qty: piece.qty, type: flat.type, length: length(piece.lengthMm), width: length(piece.widthMm) };
    }),
    profile: detail.profile.faces.map(({ id: face, visible }) => ({ name: FACE_NAMES[face], size: length(visible) })),
    preps: [...detail.members.HJ.preps, ...detail.members.SJ.preps, ...detail.members.HD.preps, ...detail.leafPreps].map(prepInfo),
    blankWidth: length(detail.profile.blankWidth), depth: length(size.depth), throat: length(size.throat),
    holeWidth: length(size.holeWidth), holeHeight: length(size.holeHeight), wallCenter: length(size.wallY),
    notes: detail.notes,
  };
}
