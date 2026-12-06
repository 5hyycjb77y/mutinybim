/**
 * Qualification checks: properties an opening's category, or a product behaviour nobody has established, fails
 * whatever the settings. DLY-1 has two. Its FreeEgress fails in the starting state, because a delayed-egress door is
 * held at rest by design; its ManualResetRequired fails because the controller's behaviour on power return is unknown
 * and modelled as arming, so a power cycle can relock a released door without a manual reset. LE-1 has two from
 * LE1LibraryOpening: NoMotorAgainstHeldLatchAcrossPowerStates, the unconditional form of NoMotorAgainstLockedStrike,
 * fails because a security-supply loss mid-cycle relocks the strike under a moving operator (the design exempts that
 * fault); AllPowerExit holds. None is a wiring or setting fault, so they are checked apart from design.cfg's checks and
 * reported by their own rule (door_detailer.qualification), never as egress_model errors. Design intent only, never an
 * approval.
 */
import { explore, type State, type Violation } from "./explore";
import type { OpeningId } from "./ids";
import { OPENING_MODELS, type ModelConstants } from "./models";

const CACHE_LIMIT = 64;
const cache = new Map<string, readonly Violation<State>[]>();

/** Every qualification check the opening fails under `c`, shortest counterexample first (ties in the model's order). */
export function qualificationViolations(opening: OpeningId, c: ModelConstants): readonly Violation<State>[] {
  const model = OPENING_MODELS[opening];
  const names = model.qualificationInvariants ?? [];
  if (names.length === 0) return [];
  const key = `${opening} ${JSON.stringify(c)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const x = explore(model.spec(c, { invariants: names, properties: [] }), { maxStates: model.maxStates });
  const out = [...x.violations].sort((a, b) => a.trace.length - b.trace.length || names.indexOf(a.property) - names.indexOf(b.property));
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, out);
  return out;
}
