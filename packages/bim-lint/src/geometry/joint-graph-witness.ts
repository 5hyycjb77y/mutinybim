// SPDX-License-Identifier: Apache-2.0
/** Standalone, zero-import checker for mutiny.spatial/3. Metres and degrees.
 * Frames in topological order. -1 is ground. All references are zero-based.
 * An implicit coordinate is local to a declared assembly. Its seed box selects
 * the root at the first corner, not a global uniqueness claim. */
export type Band = readonly [number, number];
export type Triple = readonly [number, number, number];
export type Axis3 = 0 | 1 | 2;
export type Scalar = number | { d: number } | { x: number } | { lash: number }
  | { op: "+" | "-" | "*" | "/"; a: Scalar; b: Scalar }
  | { op: "sin" | "cos" | "sqrt" | "rad" | "square"; a: Scalar }
  | { op: "point"; frame: number; point: Triple; axis: Axis3 }
  | { op: "axis"; frame: number; local: Axis3; axis: Axis3 }
  | { op: "cam"; driver: number; knots: readonly (readonly [number, number, number])[] }
  | { op: "sheaves"; span: Scalar; radius: number; tension: Band };
export interface Joint3 {
  id: string; parent: number; at: Triple; kind: "R" | "P" | "C" | "U" | "S" | "H" | "E" | "plumb" | "fixed";
  axis: Axis3; q: readonly Scalar[]; lead?: number;
}
export type Constraint3 =
  | { kind: "zero"; value: Scalar }
  | { kind: "distance"; a: number; b: number; from: Triple; to: Triple; length: Scalar }
  | { kind: "SE3" | "SO3" | "planar-pack"; a: number; b: number; normal?: Axis3; otherNormal?: Axis3 }
  | { kind: "gear" | "bevel" | "roll" | "screw"; input: Scalar; output: Scalar; factor: number; lash?: number };
export interface Reading3 { id: string; value: Scalar; relation: ">=" | "<=" | ">"; limit: number }
export type Shape3 = { kind: "box"; center: Triple; half: Triple }
  | { kind: "capsule"; a: Triple; b: Triple; radius: number }
  | { kind: "hull"; vertices: readonly Triple[] };
export interface Body3 { id: string; frame: number; shape: Shape3 }
export interface JointGraph {
  drivers: readonly { id: string; range: Band }[];
  joints: readonly Joint3[];
  seed: readonly Band[]; constraints: readonly Constraint3[]; lash?: readonly Band[];
  rows: readonly Reading3[]; bodies: readonly Body3[];
  pairs: readonly (readonly [number, number])[]; excludeAdjacent: boolean;
  hooks?: { inflate: readonly { body: number; radius: Scalar }[]; require: readonly Reading3[] };
  guards?: readonly Reading3[];
  maxDepth: number; maxLeaves: number;
}
/** Each segment is an array of consecutive Bernstein control vectors. */
export type Segment3 = readonly (readonly number[])[];
export type Motion3 = { kind: "box" }
  | { kind: "path"; segments: readonly Segment3[]; tube: readonly number[] }
  | { kind: "reach"; from: readonly number[]; to: readonly number[]; tube: readonly number[]; attempts: number };
export interface GraphRequest { graph: JointGraph; motion: Motion3 }
export type GraphVerdict = "clear" | "blocked" | "not_proven";
export interface GraphSummary {
  verdict: GraphVerdict; stop: string | null; leaves: number; prefix: number;
  verified: readonly Band[] | null; failure: string | null;
}
export interface Inclusion3 { box: readonly Band[]; inverse: readonly (readonly number[])[] }
export interface Leaf3 {
  inclusion: Inclusion3 | null;
  planes: readonly (Triple | null)[];
  contact?: { pair: number; point: Triple };
}
export type GraphTree = Leaf3 | { split: number; cut: number; left: GraphTree; right: GraphTree };
export interface GraphWitness {
  schema: "mutiny.spatial/3"; kind: "joint-graph"; request: GraphRequest;
  route: readonly Segment3[]; proof: readonly GraphTree[]; summary: GraphSummary;
}
