import { storedMover, type CardInputs, type LeafKey, type Receptacle, type Status } from "./bookcases-card-model";

type Contact = { enterMm: number; exitMm: number };
export interface Slide {
  direction: 1 | -1;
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
  const travelMm = mover?.travelMm, world = mover?.world;
  if (typeof travelMm !== "number" || !Number.isFinite(travelMm) || travelMm <= 0 ||
      !object(world) || world.x !== 0 || world.y !== direction) return;
  const answer = mover?.[receptacle === "recessed" ? "parkedToClosed" : "fix_plug"];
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
  return { direction, travelMm, state, clearBeforeMm, contacts };
}

/** The prefix is open at its end. Gaps between witnesses prove nothing.
 * Compare in the slider domain so an exact interval endpoint stays inclusive. */
export function sampleSlide(slide: Slide | undefined, fraction: number): { dyMm: number; status: Status } {
  if (!slide || !(fraction >= 0 && fraction <= 1)) return { dyMm: 0, status: "not-proven" };
  const hit = slide.contacts.some(c => fraction >= c.enterMm / slide.travelMm && fraction <= c.exitMm / slide.travelMm);
  const certified = slide.state === "clear" || fraction < slide.clearBeforeMm / slide.travelMm;
  return { dyMm: slide.direction * fraction * slide.travelMm, status: hit ? "blocked" : certified ? "clear" : "not-proven" };
}
