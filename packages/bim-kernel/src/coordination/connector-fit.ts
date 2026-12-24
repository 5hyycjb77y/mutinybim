import { angleBetween, dist3, partConnector } from "../routing/geometry";
import type { RunPoint } from "../routing/types";
import type { ModelState } from "../types";

/**
 * How two connectors that meet should face. `opposed`: at each other, as two
 * joined ports do. `same`: the same way, as a plug's mouth and the opening in
 * an enclosure that it comes out through do.
 */
export type ConnectorFacing = "opposed" | "same";

interface ConnectorPose {
  /** Millimetres, z above project zero. */
  readonly atMm: RunPoint;
  readonly direction: RunPoint;
}

/** How far apart two connectors are, and how far one is turned from the way it should face. */
export function connectorGap(a: ConnectorPose, b: ConnectorPose, facing: ConnectorFacing): { readonly offByMm: number; readonly turnedDeg: number } {
  const between = angleBetween(a.direction, b.direction);
  return { offByMm: dist3(a.atMm, b.atMm), turnedDeg: facing === "same" ? between : 180 - between };
}

/** A connector on a placed part. */
interface ConnectorEnd {
  readonly elementId: string;
  readonly port: string;
}

export interface ConnectorFitSpec {
  readonly from: ConnectorEnd;
  readonly to: ConnectorEnd;
  readonly facing: ConnectorFacing;
  readonly toleranceMm: number;
  readonly toleranceDeg: number;
}

export type ConnectorFit =
  | { readonly result: "pass" | "fail" | "unknown"; readonly offByMm: number; readonly turnedDeg: number; readonly from: ConnectorPose; readonly to: ConnectorPose; readonly reason?: string }
  | { readonly result: "unknown"; readonly reason: string };

/**
 * What a placed connector is read to: `partConnector` rounds each coordinate
 * to 0.001 mm and each part of a direction to 0.000001, so the distance between
 * two is good to 0.0018 mm and the angle to 0.0001 degrees.
 */
const READ_TO = { mm: 0.002, deg: 0.0002 };
const rounded = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places + 0;

function poseOf(elements: ModelState["elements"], { elementId, port }: ConnectorEnd): ConnectorPose | string {
  const part = elements[elementId];
  if (part?.kind !== "part") return `${elementId || "A part with no ID"} isn't a placed part in this model.`;
  const name = part.mark || elementId;
  if (part.planned) return `${name} isn't placed yet, so it has no position.`;
  const type = elements[part.typeId], level = elements[part.levelId];
  if (type?.kind !== "part_type") return `${name}'s part type isn't in this model.`;
  if (level?.kind !== "level" || !Number.isFinite(level.elevationMm)) return `${name}'s level isn't in this model or has no height, so its height isn't known.`;
  const found = partConnector(part, type, port);
  if (!found) return `${name} has no connector "${port}".`;
  const { position, direction } = found, numbers = [part.position.x, part.position.y, part.offsetMm, part.rotationDeg, ...Object.values(position), ...Object.values(direction)];
  if (!numbers.every(Number.isFinite) || Math.hypot(direction.x, direction.y, direction.z) === 0) return `Connector "${port}" on ${name} has no usable place or direction.`;
  return { atMm: { x: position.x + 0, y: position.y + 0, z: position.z + level.elevationMm }, direction: { x: direction.x + 0, y: direction.y + 0, z: direction.z + 0 } };
}

/**
 * Does one named connector land on another? Both are read where the model has
 * them: turn, mount, height and level. Too close to a limit to say, or a part,
 * connector or level that isn't there, is `unknown` with the reason and never a
 * pass. `reviewNativeSubsystem` measures its joints the same way, and also
 * checks service, size and the saved join, which this doesn't.
 */
export function connectorFit(model: Pick<ModelState, "elements">, spec: ConnectorFitSpec): ConnectorFit {
  const { toleranceMm, toleranceDeg } = spec;
  if (!(toleranceMm > 0 && toleranceMm < Infinity && toleranceDeg > 0 && toleranceDeg < 180)) return { result: "unknown", reason: "Give a distance above 0 and an angle between 0 and 180 degrees." };
  if (spec.from.elementId === spec.to.elementId) return { result: "unknown", reason: "Give two different parts." };
  const from = poseOf(model.elements, spec.from), to = poseOf(model.elements, spec.to);
  if (typeof from === "string") return { result: "unknown", reason: from };
  if (typeof to === "string") return { result: "unknown", reason: to };
  const gap = connectorGap(from, to, spec.facing), read = { offByMm: rounded(gap.offByMm, 3), turnedDeg: rounded(gap.turnedDeg, 4), from, to };
  if (gap.offByMm > toleranceMm + READ_TO.mm || gap.turnedDeg > toleranceDeg + READ_TO.deg) return { result: "fail", ...read };
  if (gap.offByMm <= toleranceMm - READ_TO.mm && gap.turnedDeg <= toleranceDeg - READ_TO.deg) return { result: "pass", ...read };
  return { result: "unknown", ...read, reason: "Too close to the limit to say." };
}
