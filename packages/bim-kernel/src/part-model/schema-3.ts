import { z } from "zod";
import { dimSchema } from "../part-dim";
import { PLANE_AXES, partModelSchema, type PartModel } from "./schema";
import { PART_MODEL_SCHEMA_2, partModelSchema2, type PartModel2 } from "./schema-2";

/**
 * Part model schema 3: a part that moves. Everything schema 2 holds (the
 * solid program), plus:
 *
 * - **Bodies** are named groups of the model's features. Each is one rigid
 *   piece, built by its own features in order, so a cut in one body never
 *   reaches another. A feature in no body belongs to the part's fixed piece
 *   (`ground`).
 * - **Joints** tie a body to the body it rides on, or to ground, with one
 *   axis: `revolute` turns about it, `prismatic` slides along it, `fixed`
 *   holds it still. The axis is a point and a direction in the part's frame
 *   as drawn. The joint's `value` is a dimension (a number, a parameter or a
 *   formula): degrees for a turn, millimetres for a slide, 0 where the body
 *   was drawn. A body's value is relative to the body it rides on.
 * - **Closures** say what the joints alone don't hold: two points that stay
 *   together, or a point that stays on a line (a pin in a track). Each is
 *   checked: when the joint values leave one open by more than its tolerance
 *   the model says so and isn't drawn. A closure can also **solve** the
 *   turning joints it holds, so they need no formula: a point on a line sets
 *   one, two points held together set two in a row (a shoulder and an elbow).
 *   Each such loop has two answers; the closure names its `branch` once, and
 *   the value comes from a closed formula on that branch, so it never
 *   switches. A loop the links can't close is refused in words.
 *
 * Schemas 1 and 2 read exactly as before through `anyPartModelSchema`;
 * nothing upgrades a stored part. A schema 3 part is written only to peers
 * that advertise the feature.
 */
export const GEOMETRY_PART_MECHANISM_1_FEATURE = "geometry:part_mechanism_1";

export const PART_MODEL_SCHEMA_3 = 3;

/** The part's fixed piece: the parent of a joint that holds a body to the part itself, and the home of every feature no body lists. */
export const GROUND_BODY = "ground";

/** How far a closure may be open before the model says so (millimetres), unless it names its own. */
export const DEFAULT_CLOSURE_TOLERANCE_MM = 0.01;

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,47}$/;
const idSchema = z.string().regex(ID, "starts with a letter; letters, digits, - and _ (48 at most)");
const nameSchema = z.string().trim().min(1).max(80);
const point3Schema = z.object({ x: dimSchema, y: dimSchema, z: dimSchema });

export const partBodySchema = z.object({
  id: idSchema,
  name: nameSchema,
  /** The features that make this body, built in the model's feature order. */
  features: z.array(idSchema).min(1).max(400),
});
export type PartBody = z.infer<typeof partBodySchema>;

/** A line through `at` along one of the part's axes, in the part's frame as drawn (every joint at 0). */
export const jointAxisSchema = z.object({ at: point3Schema, along: z.enum(PLANE_AXES) });
export type JointAxis = z.infer<typeof jointAxisSchema>;

const jointBase = {
  id: idSchema,
  name: nameSchema,
  /** The body this one rides on, or `ground`. */
  parent: idSchema,
  /** The body the joint moves. A body has at most one joint; a body with none stays where it was drawn. */
  child: idSchema,
};

/** The least and most a joint's value may be. Past either, the model says so and isn't drawn. */
const jointLimitsSchema = z.object({ min: dimSchema, max: dimSchema });

export const JOINT_KINDS = ["revolute", "prismatic", "fixed"] as const;
export type JointKind = (typeof JOINT_KINDS)[number];

export const partJointSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("revolute"),
    ...jointBase,
    axis: jointAxisSchema,
    /** Degrees about the axis (right-handed), from where the body was drawn. Absent: a closure's `solve` names this joint and sets it. */
    value: dimSchema.optional(),
    limits: jointLimitsSchema.optional(),
  }),
  z.object({
    kind: z.literal("prismatic"),
    ...jointBase,
    axis: jointAxisSchema,
    /** Millimetres along the axis, from where the body was drawn. A slide always has one: closures solve turning joints only (the type is optional so a joint reads the same either way; a slide without a value is refused in words). */
    value: dimSchema.optional(),
    limits: jointLimitsSchema.optional(),
  }),
  z.object({ kind: z.literal("fixed"), ...jointBase }),
]);
export type PartJoint = z.infer<typeof partJointSchema>;

/** A point that moves with a body (or stays with `ground`), given in the part's frame as drawn. */
export const bodyPointSchema = z.object({ body: idSchema, at: point3Schema });
export type BodyPoint = z.infer<typeof bodyPointSchema>;

/** A line's direction: one of the part's axes, or any direction in the part's frame as drawn (a track set at an angle). Its length doesn't matter. */
export const lineDirectionSchema = z.union([z.enum(PLANE_AXES), point3Schema]);
export type LineDirection = z.infer<typeof lineDirectionSchema>;

/**
 * The turning joints a closure sets, in place of a value on each.
 *
 * - On a point-on-a-line closure: one joint, the one that moves the point's
 *   body. `branch` 1 takes, of the two places the point can meet the line,
 *   the one further along the line's direction; -1 the other.
 * - On a two-points-together closure: two joints in a row, the shoulder then
 *   the elbow, turning about the same direction; one point is on the body
 *   the elbow moves. `branch` 1 puts the elbow to the left of the line from
 *   the shoulder to the other point, seen with the axis pointing at the eye;
 *   -1 to the right. (Two equal links can bring that point onto the
 *   shoulder's axis, where the line has no direction: refused there.)
 *
 * The branch is said once, here, so two joints can't disagree about it.
 */
export const closureSolveSchema = z.object({
  joints: z.array(idSchema).min(1).max(2),
  branch: z.union([z.literal(1), z.literal(-1)]),
});
export type ClosureSolve = z.infer<typeof closureSolveSchema>;

const closureBase = {
  id: idSchema,
  name: nameSchema,
  /** How far open it may be, millimetres; absent: `DEFAULT_CLOSURE_TOLERANCE_MM`. */
  toleranceMm: z.number().positive().max(1000).optional(),
  /** The joints this closure sets by a closed formula; absent: it only checks. */
  solve: closureSolveSchema.optional(),
};

export const partClosureSchema = z.discriminatedUnion("kind", [
  /** The two points stay together (a pin through two links). */
  z.object({ kind: z.literal("coincident"), ...closureBase, a: bodyPointSchema, b: bodyPointSchema }),
  /** The point stays on a line that moves with a body or stays with ground (a roller in a track). */
  z.object({ kind: z.literal("on_line"), ...closureBase, point: bodyPointSchema, line: z.object({ body: idSchema, at: point3Schema, along: lineDirectionSchema }) }),
]);
export type PartClosure = z.infer<typeof partClosureSchema>;

export const partModelSchema3 = partModelSchema2.extend({
  schema: z.literal(PART_MODEL_SCHEMA_3),
  bodies: z.array(partBodySchema).max(100),
  joints: z.array(partJointSchema).max(100),
  closures: z.array(partClosureSchema).max(100),
});
export type PartModel3 = z.infer<typeof partModelSchema3>;

/**
 * Any stored part model: schema 3 or 2, or schema 1 read exactly as before.
 * Schema 1 names no version, so only a model that names none is read as one:
 * a model that says `schema: 3` (or 2) and doesn't parse as that is refused,
 * never read as a still part with its bodies and joints dropped.
 */
export const anyPartModelSchema = z.union([partModelSchema3, partModelSchema2, partModelSchema.extend({ schema: z.never().optional() })]);
export type AnyPartModel = PartModel | PartModel2 | PartModel3;

export function isPartModel2(model: AnyPartModel): model is PartModel2 {
  return "schema" in model && model.schema === PART_MODEL_SCHEMA_2;
}

export function isPartModel3(model: AnyPartModel): model is PartModel3 {
  return "schema" in model && model.schema === PART_MODEL_SCHEMA_3;
}

/** A model whose body is a solid program (schema 2 or 3): profiles, body and repeat features, symbols. */
export function isSolidProgramModel(model: AnyPartModel): model is PartModel2 | PartModel3 {
  return "schema" in model && (model.schema === PART_MODEL_SCHEMA_2 || model.schema === PART_MODEL_SCHEMA_3);
}

/** Which schema a stored part model is written in. */
export function partModelSchemaVersion(model: AnyPartModel): 1 | 2 | 3 {
  return isPartModel3(model) ? 3 : isSolidProgramModel(model) ? 2 : 1;
}
