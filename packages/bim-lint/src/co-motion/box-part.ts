/**
 * Schema 3 parts made of upright boxes, driven by one parameter through one joint. Used for the truck envelope
 * (one prismatic joint) and for the small synthetic movers the red tests need (a slider, a single turning leaf).
 * Every box is a fixed-corner sketch on the base plane extruded from z0 to z1, the same construction as the BD-02
 * worked examples (BD02-KERNEL/doors.mjs `quad`).
 */
import type { PartTypeDefinition } from "@permitzip/bim-kernel";

export interface BoxBody {
  readonly id: string;
  readonly name: string;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  /** Rides rigidly on this body (a fixed joint); absent: rides on the driven joint (the first body) or is the driven body. */
  readonly on?: string;
}

export type Driver =
  | { readonly kind: "prismatic"; readonly along: "x" | "y" | "z"; /** value = scale * param, millimetres */ readonly scale: number }
  | { readonly kind: "revolute"; readonly at: readonly [number, number]; /** value = scale * param, degrees */ readonly scale: number };

export interface BoxPartSpec {
  readonly id: string;
  readonly name: string;
  readonly param: string;
  readonly paramLabel: string;
  readonly bodies: readonly BoxBody[];
  /** Drives the first body; every other body is fixed to the first unless it names another with `on`. */
  readonly driver: Driver;
  readonly description?: string;
}

function boxFeature(b: BoxBody) {
  const sid = `sk_${b.id}`;
  const pts: Array<[number, number]> = [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]];
  const points = pts.map((p, i) => ({ id: `${sid}_p${i + 1}`, u: p[0], v: p[1] }));
  const entities = points.map((p, i) => ({ kind: "line" as const, id: `${sid}_e${i + 1}`, a: p.id, b: points[(i + 1) % 4]!.id }));
  return {
    sketch: { id: sid, name: `${b.name} plan`, plane: "base" as const, points, entities, constraints: points.map((p) => ({ kind: "fix" as const, point: p.id, u: p.u, v: p.v })) },
    profile: { id: `pr_${b.id}`, name: `${b.name} outline`, sketch: sid, outer: { edges: entities.map((e) => e.id) } },
    feature: { kind: "extrude" as const, id: `f_${b.id}`, name: b.name, operation: "join" as const, profile: `pr_${b.id}`, start: b.min[2], end: b.max[2] },
  };
}

/** The part type definition. The first body carries the driven joint; the rest are fixed to it (or to `on`). */
export function boxPartDefinition(spec: BoxPartSpec): PartTypeDefinition {
  const [first] = spec.bodies;
  if (!first) throw new Error("a box part needs at least one body");
  const built = spec.bodies.map(boxFeature);
  const d = spec.driver;
  const driven = d.kind === "prismatic"
    ? { kind: "prismatic" as const, id: "j_drive", name: "Drive", parent: "ground", child: first.id, axis: { at: { x: 0, y: 0, z: 0 }, along: d.along }, value: { param: spec.param, scale: d.scale } }
    : { kind: "revolute" as const, id: "j_drive", name: "Pivot", parent: "ground", child: first.id, axis: { at: { x: d.at[0], y: d.at[1], z: 0 }, along: "z" as const }, value: { param: spec.param, scale: d.scale } };
  const fixed = spec.bodies.slice(1).map((b) => ({ kind: "fixed" as const, id: `j_${b.id}`, name: `${b.name} mount`, parent: b.on ?? first.id, child: b.id }));
  return {
    familyName: spec.name, typeName: spec.id, category: "generic", hosting: "free",
    description: spec.description ?? spec.name,
    typeParams: [], typeValues: {},
    instanceParams: [{ name: spec.param, label: spec.paramLabel, kind: "number", default: 0 }],
    connectors: [], geometry: [], symbol: [], tagFields: ["mark"], source: { kind: "script" },
    model: {
      schema: 3, id: spec.id, referencePlanes: [],
      sketches: built.map((b) => b.sketch), profiles: built.map((b) => b.profile), features: built.map((b) => b.feature),
      symbols: [], planDisplay: "model", types: [],
      bodies: spec.bodies.map((b) => ({ id: b.id, name: b.name, features: [`f_${b.id}`] })),
      joints: [driven, ...fixed],
      closures: [],
    },
  } as unknown as PartTypeDefinition;
}
