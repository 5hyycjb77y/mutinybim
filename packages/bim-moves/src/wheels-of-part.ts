// SPDX-License-Identifier: Apache-2.0
import { applyMat4, DEFAULT_DRIVE_FORWARD_DEG, driveOf, GROUND_BODY, isPartModel3, partBodyPoses, resolveDim, type ModelState, type PartModel3 } from "@permitzip/bim-kernel";
import { listed, wheelLoads, type WheelContact, type WheelLoadAnswer, type WheelLoadInput } from "./geometry/wheel-load";
import { exactly, mul, reciprocal, sub, type Interval } from "./interval";
import { lowest, roundWheel, SAME_MM } from "./round-wheel";

/** A wheel as it is modeled and posed: where it touches, in the part's own frame, and its drawn radius. */
export interface ModeledWheel extends WheelContact { readonly radiusMm: number }
export interface PartWheelLoads extends Omit<WheelLoadAnswer, "wheels"> {
  readonly wheels: readonly (WheelLoadAnswer["wheels"][number] & Pick<ModeledWheel, "xMm" | "yMm" | "radiusMm">)[];
  readonly partId: string;
  /** Which way is ahead in the part's own frame, as its drive says it. */
  readonly forwardDeg: number;
}
/** What the part itself can't say. Heights are above the part's own origin. */
export interface PartWheelLoadAsk extends Omit<WheelLoadInput, "wheels" | "forwardDeg"> {
  readonly partId: string;
  readonly axles: readonly { readonly id: string; readonly wheels: readonly string[] }[];
}

type Refused = { readonly refused: string };
interface Wheels { readonly wheels: readonly ModeledWheel[]; readonly groundMm: readonly [number, number]; readonly forwardDeg: number }
type Turning = Extract<PartModel3["joints"][number], { kind: "revolute" }>;

/**
 * The wheels of a placed part, from its own model: each one's middle and radius are its drawn solid's, carried to where
 * the joints now put it. Refused when a wheel can't be shown to be round, or when anything else may stand on the ground:
 * what that carries isn't known, so neither is what the wheels do. Reads that one part and its type, whatever else the
 * model holds.
 */
export function readWheels(model: ModelState, partId: string, axles: PartWheelLoadAsk["axles"]): Wheels | Refused {
  const part = model.elements[partId], type = part?.kind === "part" ? model.elements[part.typeId] : undefined;
  if (part?.kind !== "part" || type?.kind !== "part_type") return { refused: `"${partId}" isn't a placed part this run can read.` };
  const def = type.definition, mechanism = def.model;
  if (!mechanism || !isPartModel3(mechanism) || !mechanism.bodies.length) return { refused: `${def.typeName} has no moving pieces, so it has no wheels to read.` };
  let bodies: ReturnType<typeof partBodyPoses>;
  try { bodies = partBodyPoses(def, part.values); } catch (e) { return { refused: `${def.typeName} can't be posed: ${e instanceof Error ? e.message : String(e)}` }; }

  const turning = new Map(mechanism.joints.flatMap(j => (j.kind === "revolute" ? [[j.child, j] as const] : [])));
  /** A body round about a level axle through its middle. */
  const wheelOf = (body: (typeof bodies)[number], joint: Turning): { x: number; y: number; z: number; r: number; dip: number } | string => {
    const along = ({ x: 0, y: 1, z: 2 } as const)[joint.axis.along], { at } = joint.axis;
    if (!(Math.abs(body.transform[([0, 4, 8] as const)[along] + 2] ?? NaN) <= 1e-6)) return "its axle isn't level";
    const pin = (["x", "y", "z"] as const).map(k => resolveDim(def, part.values, at[k])), wheel = roundWheel(mechanism, body, { at: [pin[0] ?? NaN, pin[1] ?? NaN, pin[2] ?? NaN], along });
    if (typeof wheel === "string") return wheel;
    const [x, y, z] = applyMat4(body.transform, wheel.middle);
    return [x, y, z].every(Number.isFinite) ? { x, y, z, r: wheel.radiusMm, dip: wheel.dipMm } : "its size can't be read";
  };

  const wheels: ModeledWheel[] = [], bottoms: number[] = [];
  let dip = 0;
  for (const axle of axles) for (const id of axle.wheels) {
    const body = bodies.find(b => b.id === id), joint = turning.get(id);
    if (!body) return { refused: `${def.typeName} has no piece "${id}". It has ${mechanism.bodies.map(b => b.id).join(", ")}.` };
    const wheel = joint ? wheelOf(body, joint) : "it doesn't turn on an axle";
    if (typeof wheel === "string") return { refused: `"${id}" can't be read as a wheel: ${wheel}.` };
    wheels.push({ id, axle: axle.id, xMm: wheel.x, yMm: wheel.y, radiusMm: wheel.r });
    bottoms.push(wheel.z - wheel.r);
    dip = Math.max(dip, wheel.dip);
  }
  const low = Math.min(...bottoms), high = Math.max(...bottoms);
  if (high - low > SAME_MM) return { refused: `The named wheels don't stand on one level: ${wheels[bottoms.indexOf(high)]?.id ?? ""} is ${(high - low).toFixed(1)} mm higher than ${wheels[bottoms.indexOf(low)]?.id ?? ""}.` };

  const named = new Set(wheels.map(w => w.id)), ground = high + dip, alsoDown: string[] = [];
  for (const body of bodies) {
    if (named.has(body.id)) continue;
    const joint = turning.get(body.id), wheel = joint && wheelOf(body, joint);
    if ((wheel && typeof wheel !== "string" ? wheel.z - wheel.r : lowest(mechanism, body)) > ground + SAME_MM) continue;
    if (wheel && typeof wheel !== "string") return { refused: `"${body.id}" stands on the ground too. Put it on an axle.` };
    alsoDown.push(body.id === GROUND_BODY ? "the fixed part of this model" : `"${body.id}"`);
  }
  if (alsoDown.length) return { refused: `${listed(alsoDown).replace(/^t/, "T")} may reach the ground too and carry some of this, so what the wheels carry isn't known.` };
  return { wheels, groundMm: [low, ground], forwardDeg: driveOf(def)?.forwardDeg ?? DEFAULT_DRIVE_FORWARD_DEG };
}

/** Heights above the ground instead of the part's origin. What is on the ground can round to a hair under it. */
export function aboveGround([low, high]: readonly [number, number]): (z: Interval) => Interval {
  const ground = mul([low, high], reciprocal(exactly(1000)));
  return z => { const [from, to] = sub(z, ground); return [from > -SAME_MM / 1000 ? Math.max(0, from) : from, to]; };
}

/** `wheelLoads` for a placed part, from its own modeled wheels. Nothing is assumed for what the part doesn't hold: its weight and center of mass are asked for. */
export function checkWheelLoads(model: ModelState, ask: PartWheelLoadAsk): PartWheelLoads | Refused {
  const { partId, axles, ...rest } = ask, read = readWheels(model, partId, axles);
  if ("refused" in read) return read;
  const { wheels, groundMm, forwardDeg } = read, above = aboveGround(groundMm);
  const answer = wheelLoads({
    ...rest, wheels, forwardDeg, center: { ...rest.center, z: above(rest.center.z) },
    ...(rest.drawbar ? { drawbar: { ...rest.drawbar, at: { ...rest.drawbar.at, z: above(rest.drawbar.at.z) } } } : {}),
  });
  if ("refused" in answer) return answer;
  const places = new Map(wheels.map(w => [w.id, w]));
  return {
    ...answer, partId, forwardDeg,
    wheels: answer.wheels.map(w => { const { xMm, yMm, radiusMm } = places.get(w.id) ?? { xMm: NaN, yMm: NaN, radiusMm: NaN }; return { ...w, xMm, yMm, radiusMm }; }),
  };
}
