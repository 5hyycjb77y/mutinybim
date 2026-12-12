import { storedMover, type CardInputs, type LeafKey, type Receptacle, type Status } from "./bookcases-card-model";

type Contact = { enterMm: number; exitMm: number };
export interface Slide {
  direction: 1 | -1;
  roundedTravelMm?: number;
  travelMm: number;
  state: Status;
  clearBeforeMm: number;
  contacts: Contact[];
}
function object(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && !!v && !Array.isArray(v);
}

/** The A2 video frames suppress the book leaf (animate: false) and their contact flags
 * are for the recessed case only. Read each leaf's own signed slide and variant instead. */
export function readSlide(report: unknown, input: CardInputs, leaf: LeafKey, receptacle: Receptacle): Slide | undefined {
  const mover = storedMover(report, input, leaf);
  const direction = leaf === "tv" ? 1 : -1;
  if (!mover) return;
  const { travelMm, world } = mover.record;
  if (typeof travelMm !== "number" || !Number.isFinite(travelMm) || travelMm <= 0 ||
      !object(world) || world.x !== 0 || world.y !== direction) return;
  const answer = mover.record[receptacle === "recessed" ? "parkedToClosed" : "fix_plug"];
  if (!object(answer)) return;
  const { state, clearBeforeMm, firstContactMm, unresolved } = answer;
  const onStroke = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= travelMm;
  if (!onStroke(clearBeforeMm) || !Array.isArray(answer.contacts) || !Array.isArray(unresolved) ||
      !unresolved.every(id => typeof id === "string" && id.length > 0)) return;
  const contacts: Contact[] = [];
  let first = Infinity;
  for (const hit of answer.contacts) {
    if (!object(hit) || !onStroke(hit.enterMm) || !onStroke(hit.exitMm) || hit.exitMm < hit.enterMm ||
        typeof hit.obstacleId !== "string" || !hit.obstacleId) return;
    first = Math.min(first, hit.enterMm);
    contacts.push({ enterMm: hit.enterMm, exitMm: hit.exitMm });
  }
  if (state !== "clear" && state !== "blocked" && state !== "not-proven") return;
  if ((state === "blocked") !== !!contacts.length || clearBeforeMm > first) return;
  if (firstContactMm !== null && (firstContactMm !== first || firstContactMm !== clearBeforeMm)) return;
  if (state === "clear" && (unresolved.length || clearBeforeMm !== travelMm)) return;
  if (state === "not-proven" && !unresolved.length) return;
  if (state === "blocked" && !unresolved.length && firstContactMm === null) return;
  return { direction, travelMm: mover.travelMm, roundedTravelMm: mover.legacy ? travelMm : undefined,
    state, clearBeforeMm, contacts };
}

/** Interpolate the actual A2 pose. Legacy reports rounded the stroke, prefix
 * and both interval ends independently. Only assert a point if every possible
 * reported position is inside the inward-adjusted witness or open prefix. */
export function sampleSlide(slide: Slide | undefined, fraction: number): { dyMm: number; status: Status } {
  if (!slide || !(fraction >= 0 && fraction <= 1)) return { dyMm: 0, status: "not-proven" };
  const position = fraction * slide.travelMm, dyMm = slide.direction * position;
  if (slide.state === "clear") return { dyMm, status: "clear" };
  const rounded = slide.roundedTravelMm;
  // Guard floating-point half-step ties as well as the +/-0.05 mm display bin.
  const pad = rounded === undefined ? 0 : 0.05 + 8 * Number.EPSILON * Math.max(1, rounded);
  const lo = rounded === undefined ? position : fraction * (rounded - pad);
  const hi = rounded === undefined ? position : fraction * (rounded + pad);
  const hit = slide.contacts.some(c => lo >= c.enterMm + pad && hi <= c.exitMm - pad);
  return { dyMm, status: hit ? "blocked" : hi < slide.clearBeforeMm - pad ? "clear" : "not-proven" };
}
