/** Finite event alphabet, with at most one successor per labelled event.
 * A string or finite numeric state is its complete identity. An undefined successor
 * disables the event. Supply pure transition and invariant functions.
 */
export interface AbstractMachine<S extends string | number> {
  readonly initial: S;
  readonly events: readonly string[];
  readonly step: (state: S, event: string) => S | undefined;
  readonly invariants: readonly {
    readonly id: string;
    readonly holds: (state: S, step: AbstractMachine<S>["step"]) => boolean;
  }[];
}

export const MAX_STATES = 50_000;

interface Counts {
  readonly states: number;
  /** Counted (source, label, target) triples whose endpoints have been admitted. */
  readonly labelledEdges: number;
  readonly properties: readonly {
    readonly id: string;
    readonly status: "pass" | "fail" | "unknown";
    readonly violations: number;
  }[];
}
export type Exploration = Counts & ({ readonly complete: true } | { readonly complete: false; readonly reason: "state_limit" });

function uniqueNames(names: readonly string[]): void {
  if (names.some(name => !name.trim()) || new Set(names).size !== names.length) {
    throw new TypeError("Events and property ids must each have unique non-empty names.");
  }
}

function checkState(state: string | number): void {
  if (typeof state !== "string" && !Number.isFinite(state)) throw new TypeError("A state must be a string or a finite number.");
}

/** Deterministic breadth-first enumeration. An additional distinct state is
 * evidence of truncation. Merely reaching the cap can still yield a complete graph.
 */
export function exploreStateCoverage<S extends string | number>(model: AbstractMachine<S>, stateLimit = MAX_STATES): Exploration & { coverage: ExplorationCoverage } {
  if (!Number.isInteger(stateLimit) || stateLimit < 1 || stateLimit > MAX_STATES) {
    throw new RangeError("The state limit must be an integer from 1 through 50,000.");
  }
  const events = [...model.events].sort();
  uniqueNames(events);
  uniqueNames(model.invariants.map(property => property.id));
  const checks = model.invariants.map(property => ({ ...property, violations: 0 }));
  const seen = new Set<S>();
  const queue: S[] = [];
  let labelledEdges = 0;
  let fullyExpanded = 0;
  let attemptedTransitions = 0;
  const enabled = new Set<string>();
  function coverage(): ExplorationCoverage {
    return { limit: stateLimit, fullyExpanded, remainingSources: seen.size - fullyExpanded,
      attemptedTransitions, alphabetSize: events.length, enabledLabelsSeen: enabled.size };
  }
  function admit(state: S): void {
    seen.add(state);
    queue.push(state);
    for (const property of checks) {
      if (!property.holds(state, model.step)) property.violations++;
    }
  }
  function counts(complete: boolean): Counts {
    return {
      states: seen.size, labelledEdges,
      properties: checks.map(({ id, violations }) => ({
        id, violations, status: violations > 0 ? "fail" : complete ? "pass" : "unknown",
      })),
    };
  }
  checkState(model.initial);
  admit(model.initial);
  for (let i = 0; i < queue.length; i++) {
    for (const event of events) {
      attemptedTransitions++;
      const target = model.step(queue[i]!, event);
      if (target === undefined) continue;
      enabled.add(event);
      checkState(target);
      if (!seen.has(target)) {
        if (seen.size === stateLimit) return { ...counts(false), coverage: coverage(), complete: false, reason: "state_limit" };
        admit(target);
      }
      labelledEdges++;
    }
    fullyExpanded++;
  }
  return { ...counts(true), coverage: coverage(), complete: true };
}
export interface ExplorationCoverage {
  readonly limit: number;
  readonly fullyExpanded: number;
  /** Includes a partially expanded source when a limit interrupts its event loop. */
  readonly remainingSources: number;
  readonly attemptedTransitions: number;
  readonly alphabetSize: number;
  readonly enabledLabelsSeen: number;
}
/** Preserves the original summary shape for existing consumers. */
export function exploreStates<S extends string | number>(model: AbstractMachine<S>, stateLimit = MAX_STATES): Exploration {
  const { coverage: _coverage, ...summary } = exploreStateCoverage(model, stateLimit);
  return summary;
}
