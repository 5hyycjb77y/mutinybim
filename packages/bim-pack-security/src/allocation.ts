import type { AbstractMachine } from "./explorer";

/** Neutral allocation of one abstract resource between two claimants. */
const observations = {
  idle: {
    grant: 0,
    a: false,
    b: false
  },
  selectedA: {
    grant: 1,
    a: false,
    b: false
  },
  selectedB: {
    grant: 2,
    a: false,
    b: false
  },
  heldA: {
    grant: 1,
    a: true,
    b: false
  },
  heldB: {
    grant: 2,
    a: false,
    b: true
  }
} as const;
type State = keyof typeof observations;
export const abstractAllocation: AbstractMachine<State> = {
  initial: "idle",
  events: ["hold", "select_a", "select_b", "take", "return", "clear"],
  step(state, event) {
    switch (event) {
      case "hold":
        return state;
      case "select_a":
        return state === "idle" ? "selectedA" : undefined;
      case "select_b":
        return state === "idle" ? "selectedB" : undefined;
      case "take":
        return state === "selectedA" ? "heldA" : state === "selectedB" ? "heldB" : undefined;
      case "return":
        return state === "heldA" || state === "heldB" ? "idle" : undefined;
      case "clear":
        return state === "selectedA" || state === "selectedB" ? "idle" : undefined;
      default:
        return undefined;
    }
  },
  invariants: [{
    id: "mutual_exclusion",
    holds: s => !(observations[s].a && observations[s].b)
  }, {
    id: "authorized_state",
    holds: s => {
      const {
        grant,
        a,
        b
      } = observations[s];
      return (!a || grant === 1) && (!b || grant === 2);
    }
  }]
};
