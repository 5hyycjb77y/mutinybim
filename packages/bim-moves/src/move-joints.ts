import { applyMat4, elementsOfKind, IDENTITY_MAT4, inFrame, mulMat4, partPoser, rideOn, rideSettings, type LoadPlace, type ModelState, type PartInstance } from "@permitzip/bim-kernel";
import { aabbOfPoints, loftConvex, p3 } from "@permitzip/bim-lint";
import { isConvexQuad, savedMechanism } from "./move-parked-part";
import type { DriveStop } from "./move-drive";
import { moveHeldPieces } from "./move-held-part";
import { boxed, firstInto, moved, placeOf, unmove, type Solid } from "./move-load";
import { bodyReader, nonphysical } from "./moves";

/** An optional walk-only query. All transforms are in model millimetres. */
export interface JointStep {
  readonly others?: readonly Omit<JointStep, "others" | "near">[];
  readonly id: string;
  valuesAt(share: number): PartInstance["values"];
  readonly carry?: LoadPlace["at"];
  near(x: number, y: number, radiusMm: number): Iterable<string>;
}
export type JointCheck = (step: JointStep) => DriveStop | null;

type Matrix = LoadPlace["at"];

function mechanism(model: ModelState, id: string, riders: readonly PartInstance[], standing: (id: string) => readonly Solid[]) {
  const part = model.elements[id], type = part?.kind === "part" && model.elements[part.typeId];
  if (part?.kind !== "part" || !type || type.kind !== "part_type") return null;
  const pose = partPoser(type.definition, "fine", part.values), home = pose?.(part.values);
  if (!pose || !home) return null;
  const base = placeOf(model, part);
  const source = savedMechanism(model, part, type.definition);
  if (!source) return null;
  // One additive prism proves contact even if another feature is a loft.
  // A cut can remove that witness, so never use a mixed-operation body.
  const straight = new Set(source.features.flatMap(f => {
    if (f.kind !== "extrude" || f.operation !== "join") return [];
    const profile = source.profiles.find(p => p.id === f.profile);
    const sketch = source.sketches.find(s => s.id === profile?.sketch);
    return profile && !profile.holes?.length && profile.outer.edges.every(edge => {
      const kind = sketch?.entities.find(e => e.id === edge)?.kind;
      return kind === "line" || kind === "rectangle" || kind === "polyline";
    }) ? [f.id] : [];
  }));
  const bodies = home.flatMap(({ id, name, transform, program }) => {
    const inverse = unmove(mulMat4(base, transform));
    const own = program.steps.some(s => s.operation !== "join") ? [] : program.steps.flatMap(step => {
      const { op } = step;
      if (!straight.has(step.id) || op.kind !== "extrude" || op.loops.length !== 1 || !(op.end > op.start)) return [];
      const loop = op.loops[0];
      if (!loop || !(isConvexQuad(loop) || convexOutline(loop))) return [];
      const end = (z: number) => loop.map(([x, y]) => p3(...applyMat4(step.transform ?? IDENTITY_MAT4, inFrame(op.frame, x, y, z))));
      return [loftConvex(end(op.start), end(op.end), { preserveDirections: true })];
    });
    const pieces = own?.length ? [{ id, name, own, loadId: "" }] : [];
    for (const rider of riders) {
      const ride = rideOn(model.elements, part.id, rider.id), kind = model.elements[rider.typeId];
      if (!ride || kind?.kind !== "part_type") continue;
      const attached = moveHeldPieces(model, rider, kind.definition, undefined, true)?.filter(p => {
        const on = ride.of(p.body, p.feature);
        return !p.round && on && on !== "stays" && on.piece === id;
      });
      if (attached?.length) pieces.push({ id, name, own: attached.map(p => moved(p.solid, inverse)), loadId: rider.id });
      else if (!attached && rideSettings(rider, model.elements).piece === id) {
        const whole = standing(rider.id);
        if (whole.length) pieces.push({ id, name, own: whole.map(p => moved(p.solid, inverse)), loadId: rider.id });
      }
    }
    return pieces;
  });
  return { bodies, pose, base };
}

/** Every vertex must lie on the same side of every edge. Never fill a notch. */
function convexOutline(loop: readonly (readonly [number, number])[]): boolean {
  if (loop.length < 3 || loop.length > 128) return false;
  let sign = 0;
  return loop.every(([x, y], i) => {
    const b = loop[(i + 1) % loop.length];
    if (!b) return false;
    return loop.every(([u, v], j) => {
      if (i === j || j === (i + 1) % loop.length) return true;
      const side = (b[0] - x) * (v - y) - (b[1] - y) * (u - x);
      if (!sign) sign = Math.sign(side);
      return sign * side > 1e-8;
    });
  });
}

/** Cache the authored solids for this model. Only the walk supplies the poses. */
export function openJoints(model: ModelState): JointCheck {
  const read = bodyReader(model, elementsOfKind(model.elements, "level"));
  const fixed = new Map<string, readonly Solid[]>();
  const riders = new Map<string, PartInstance[]>();
  for (const part of elementsOfKind(model.elements, "part")) {
    const { on, rides } = rideSettings(part, model.elements);
    if (on && rides !== false) riders.set(on, [...riders.get(on) ?? [], part]);
  }
  const machines = new Map<string, ReturnType<typeof mechanism>>();
  function standing(id: string) {
    let own = fixed.get(id);
    if (!own) {
      const e = model.elements[id], body = e && !nonphysical.has(e.kind) ? read(e, true) : null;
      const type = e?.kind === "part" ? model.elements[e.typeId] : undefined;
      const held = e?.kind === "part" && type?.kind === "part_type" ? moveHeldPieces(model, e, type.definition, undefined, true) : null;
      own = body?.grade === "exact" ? body.pieces.map(boxed) : held?.filter(p => !p.round).map(p => boxed(p.solid)) ?? [];
      fixed.set(id, own);
    }
    return own;
  }
  function tracks({ id, valuesAt, carry = IDENTITY_MAT4 }: Omit<JointStep, "others" | "near">) {
    const riding = riders.get(id) ?? [];
    if (!machines.has(id)) machines.set(id, mechanism(model, id, riding, standing));
    const machine = machines.get(id);
    if (!machine) return [];
    const base = mulMat4(carry, machine.base);
    const poses = new Map<number, Map<string, Matrix>>();
    const at = (t: number) => {
      let known = poses.get(t);
      if (!known) {
        known = new Map(machine.pose(valuesAt(t))?.map(b => [b.id, mulMat4(base, b.transform)]));
        poses.set(t, known);
      }
      return known;
    };
    return machine.bodies.flatMap(body => {
      const start = at(0).get(body.id), end = at(1).get(body.id);
      if (!start || !end) return [];
      const back = unmove(start);
      const own = body.own.map(s => boxed(moved(s, start)));
      const box = aabbOfPoints(own.flatMap(({ solid }) => solid.points).concat(body.own.flatMap(s => moved(s, end).points)));
      const by = (t: number) => {
        const there = at(t).get(body.id);
        return there ? mulMat4(there, back) : null;
      };
      return [{ id, body, own, box, by }];
    });
  }
  return step => {
    const { id, near, others = [] } = step;
    const live = others.filter(p => p.id !== id).flatMap(tracks);
    const away = new Set([id, ...others.map(p => p.id)]);
    for (const key of [...away]) for (const load of riders.get(key) ?? []) away.add(load.id);
    let first: DriveStop | null = null;
    for (const { body, own, box: { min, max }, by } of tracks(step)) {
      const nearby = near((min.x + max.x) / 2, (min.y + max.y) / 2, Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) + 1);
      const obstacles = [...new Set(nearby)].filter(other => !away.has(other)).map(other => [other, standing(other)] as const).filter(([, solids]) => solids.length);
      const test = (targets: readonly (readonly [string, readonly Solid[]])[], relative?: typeof by) => {
        if (!targets.length) return;
        let valid = true;
        const met = firstInto(own, targets, t => {
          const a = by(t), b = relative ? relative(t) : IDENTITY_MAT4;
          if (!a || !b) { valid = false; return null; }
          // In B's moving frame it stays still. Both poses use the same clock.
          return relative ? mulMat4(unmove(b), a) : a;
        });
        if (valid && met?.id && met.share < (first?.share ?? 1)) first = { share: met.share, obstacleId: met.id, piece: body.name, ...(body.loadId ? { loadId: body.loadId } : {}) };
      };
      test(obstacles);
      for (const other of live) test([[other.body.loadId || other.id, other.own]], other.by);
    }
    return first;
  };
}
