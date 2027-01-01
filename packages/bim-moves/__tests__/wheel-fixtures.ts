// SPDX-License-Identifier: Apache-2.0
/** A four-wheel cart drawn from simple solids, for the checks that read wheels from a part's own model. */
import { anyPartModelSchema, partDefinition, type ModelState, type PartModel3 } from "@permitzip/bim-kernel";

type Feature = PartModel3["features"][number];
export type Drawn = Pick<PartModel3, "sketches" | "profiles" | "features">;
export type Spot = readonly [number, number];
export const join = (...all: readonly Drawn[]): Drawn => ({ sketches: all.flatMap(d => d.sketches), profiles: all.flatMap(d => d.profiles), features: all.flatMap(d => d.features) });
export const R = 400, WHEELS: readonly Spot[] = [[-780, 900], [780, 900], [-780, -1000], [780, -1000]];

/** Loops seen from the side, extruded across. A number is a circle's radius. */
export function across(id: string, loops: readonly (readonly Spot[] | { readonly at: Spot; readonly r: number })[], [start, end]: Spot, operation: "join" | "cut" | "intersect" = "join"): Drawn {
  const points: PartModel3["sketches"][number]["points"] = [], entities: PartModel3["sketches"][number]["entities"] = [];
  loops.forEach((loop, i) => {
    if ("r" in loop) {
      points.push({ id: `${id}_c${i}`, u: loop.at[0], v: loop.at[1] });
      entities.push({ kind: "circle", id: `${id}_e${i}`, center: `${id}_c${i}`, radius: loop.r });
    } else {
      const ids = loop.map((_, k) => `${id}_p${i}_${k}`);
      loop.forEach(([u, v], k) => points.push({ id: ids[k] ?? "", u, v }));
      entities.push({ kind: "polyline", id: `${id}_e${i}`, points: ids, closed: true });
    }
  });
  return {
    sketches: [{ id, name: id, plane: "center_lr", points, entities, constraints: points.map(({ id: point, u, v }) => ({ kind: "fix" as const, point, u, v })) }],
    profiles: [{ id: `${id}_o`, name: id, sketch: id, outer: { edges: [`${id}_e0`] }, holes: loops.slice(1).map((_, i) => ({ edges: [`${id}_e${i + 1}`] })) }],
    features: [{ kind: "extrude", id: `${id}_f`, name: id, operation, profile: `${id}_o`, start, end }],
  };
}
/** An outline of [across, radius] turned about the first wheel's axle, or a line `off` it. */
export function turned(id: string, outline: readonly Spot[], { sweep = 360, off = 0, operation = "join" as "join" | "cut" } = {}): Drawn {
  const all = [...outline.map(([u, r]) => [u, R + off + r] as const), [-2000, R + off], [2000, R + off]] as const;
  const points = all.map(([u = 0, v = 0], k) => ({ id: `${id}_p${k}`, u, v })), n = outline.length;
  return {
    sketches: [{
      id, name: id, plane: "front_axle", points, constraints: points.map(({ id: point, u, v }) => ({ kind: "fix" as const, point, u, v })),
      entities: [{ kind: "polyline", id: `${id}_e`, points: points.slice(0, n).map(p => p.id), closed: true }, { kind: "line", id: `${id}_a`, a: `${id}_p${n}`, b: `${id}_p${n + 1}`, construction: true }],
    }],
    profiles: [{ id: `${id}_o`, name: id, sketch: id, outer: { edges: [`${id}_e`] } }],
    features: [{ kind: "revolve", id: `${id}_f`, name: id, operation, profile: `${id}_o`, axis: `${id}_a`, startAngle: 0, endAngle: sweep }],
  };
}
export const disc = (id: string, [x, y]: Spot, r = R, half = 150) => across(id, [{ at: [y, R], r }], [x - half, x + half]);
export const ring = (id: string, of: string, count: number): Drawn => ({ sketches: [], profiles: [], features: [{ kind: "pattern", id, name: id, features: [of], arrangement: { kind: "circular", axis: "x", center: { x: 0, y: 900, z: R }, count, angle: 360 } }] });
/** A block seen from the side, beside the first wheel's axle, from one radius to another and `wide` degrees long. */
export const lug = (id: string, from: number, to: number, wide: number, span: Spot = [-930, -630]) => across(id, [[[from, -wide / 2], [to, -wide / 2], [to, wide / 2], [from, wide / 2]].map(([r = 0, a = 0]) => [900 + r * Math.cos(a * Math.PI / 180), R + r * Math.sin(a * Math.PI / 180)] as const)], span);

/** Four wheels on level axles. `first` draws the front left one, `all` every one, and `ground` what is fixed to the frame. */
export function vehicle(first: Drawn, { turn = 0, ground = join(), all = (i: number) => (i === 0 ? first : disc(`w${i}`, WHEELS[i] ?? [0, 0])) }: { turn?: number; ground?: Drawn; all?: (i: number) => Drawn } = {}): ModelState {
  const wheels = WHEELS.map((_, i) => all(i)), { sketches, profiles, features } = join(...wheels, ground);
  const definition = partDefinition("Test", {
    typeName: "Test cart", category: "generic", typeParams: [], typeValues: {}, instanceParams: [], connectors: [], geometry: [], symbol: [], tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "test" },
    model: {
      schema: 3, id: "cart", referencePlanes: [{ id: "front_axle", name: "Front axle", axis: "y", offset: 900 }], symbols: [], planDisplay: "model", types: [], closures: [], sketches, profiles, features: features as Feature[],
      bodies: wheels.map((w, i) => ({ id: `w${i}`, name: `w${i}`, features: w.features.map(f => f.id) })),
      joints: WHEELS.map(([x, y], i) => ({ kind: "revolute", id: `w${i}_axle`, name: `w${i}`, parent: "ground", child: `w${i}`, axis: { at: { x, y, z: R }, along: "x" }, value: i === 0 ? turn : 0 })),
    },
  });
  expect(anyPartModelSchema.safeParse(definition.model).success).toBe(true);
  return { elements: { part: { id: "part", kind: "part", typeId: "type", values: {}, position: { x: 0, y: 0 }, rotationDeg: 0 }, type: { id: "type", kind: "part_type", definition } } } as unknown as ModelState;
}
